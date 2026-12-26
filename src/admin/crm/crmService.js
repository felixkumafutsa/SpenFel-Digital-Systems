import {
  addDoc,
  collection,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db as appDb } from '../../firebase';
import {
  addDaysToDateInput,
  buildArchiveUpdate,
  buildSearchQueryTokens,
  collectDedupeKeys,
  matchesLeadFilters,
  matchesLeadSearch,
  normalizeText,
  sanitizeLead,
  toDateInputValue,
} from './crmUtils';
import { buildFollowUpPayload, describeFollowUpChange, hasFollowUpChange } from './crmFollowUpUtils';
import { createClientAccountFromLead as createClientAccountRecord } from '../clients/clientAreaService.js';
import {
  BOARD_COLUMN_LIMIT,
  FOLLOW_UP_BUCKET_LIMIT,
  FOLLOW_UP_HORIZON_DAYS,
  LEADS_PAGE_SIZE,
  LEAD_STATUSES,
} from './crmConstants';

export const CRM_LEADS_COLLECTION = 'crmLeads';

let crmDb = appDb;

/** Allows tests to inject an emulator-backed Firestore instance. */
export function setCrmDb(instance) {
  crmDb = instance;
}
export const CRM_ACTIVITIES_COLLECTION = 'crmActivities';

const SCAN_BATCH_SIZE = 100;
const MAX_SCAN_PER_PAGE = 600;
const MAX_BOARD_SCAN = 120;
const MAX_EXPORT_ROWS = 5000;
const DUPLICATE_QUERY_CHUNK = 30;

function mapDocument(item) {
  return { id: item.id, ...item.data() };
}

function sortConfig(sort = 'updated-desc') {
  switch (sort) {
    case 'org-asc': return { field: 'organisationName', direction: 'asc' };
    case 'org-desc': return { field: 'organisationName', direction: 'desc' };
    case 'created-asc': return { field: 'createdAt', direction: 'asc' };
    case 'created-desc': return { field: 'createdAt', direction: 'desc' };
    case 'followup-asc': return { field: 'nextFollowUpDate', direction: 'asc' };
    case 'followup-desc': return { field: 'nextFollowUpDate', direction: 'desc' };
    case 'updated-asc': return { field: 'updatedAt', direction: 'asc' };
    case 'updated-desc':
    default: return { field: 'updatedAt', direction: 'desc' };
  }
}

function archivedWhere(archived) {
  if (archived === 'all') return where('archived', 'in', [false, true]);
  return where('archived', '==', archived === 'archived');
}

function buildLeadConstraints({ archived = 'active', status = '', search = '', sort = 'updated-desc' }) {
  const constraints = [];
  const archivedConstraint = archivedWhere(archived);
  if (archivedConstraint) constraints.push(archivedConstraint);
  if (status) constraints.push(where('status', '==', status));

  const tokens = buildSearchQueryTokens(search);
  if (tokens.length > 0) constraints.push(where('searchTokens', 'array-contains-any', tokens));

  const { field, direction } = sortConfig(sort);
  constraints.push(orderBy(field, direction));
  constraints.push(orderBy('__name__', direction));
  return constraints;
}

export function subscribeLead(leadId, onData, onError) {
  return onSnapshot(doc(crmDb, CRM_LEADS_COLLECTION, leadId), (snapshot) => {
    if (!snapshot.exists()) {
      onData(null);
      return;
    }
    onData(mapDocument(snapshot));
  }, onError);
}

export function subscribeLeadActivities(leadId, onData, onError, { pageSize = 100 } = {}) {
  const q = query(
    collection(crmDb, CRM_ACTIVITIES_COLLECTION),
    where('leadId', '==', leadId),
    orderBy('activityDate', 'desc'),
    limit(pageSize),
  );
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map(mapDocument));
  }, onError);
}

export async function getLead(leadId) {
  const snapshot = await getDoc(doc(crmDb, CRM_LEADS_COLLECTION, leadId));
  if (!snapshot.exists()) return null;
  return mapDocument(snapshot);
}

/**
 * Cursor-based page fetch. Firestore performs the archived/status/search and
 * ordering work; the remaining filters are applied while scanning sorted
 * batches so no matching rows are skipped. Scans are capped to avoid ever
 * loading the whole register.
 */
export async function fetchLeadsPage({
  archived = 'active',
  filters = {},
  search = '',
  sort = 'updated-desc',
  pageSize = LEADS_PAGE_SIZE,
  cursor = null,
} = {}) {
  const effectiveFilters = { ...filters, archived };
  const constraints = buildLeadConstraints({ archived, status: filters.status || '', search, sort });
  const leads = [];
  let lastDoc = cursor || null;
  let scanned = 0;
  let exhausted = false;

  while (leads.length < pageSize && scanned < MAX_SCAN_PER_PAGE) {
    const batchLimit = Math.min(SCAN_BATCH_SIZE, MAX_SCAN_PER_PAGE - scanned);
    const pageQuery = query(
      collection(crmDb, CRM_LEADS_COLLECTION),
      ...constraints,
      ...(lastDoc ? [startAfter(lastDoc)] : []),
      limit(batchLimit),
    );
    const snapshot = await getDocs(pageQuery);
    if (snapshot.empty) {
      exhausted = true;
      break;
    }
    const batchExhausted = snapshot.size < batchLimit;
    let stoppedOnLastDoc = false;
    for (let index = 0; index < snapshot.docs.length; index += 1) {
      const item = snapshot.docs[index];
      lastDoc = item;
      scanned += 1;
      const lead = mapDocument(item);
      if (matchesLeadFilters(lead, effectiveFilters) && matchesLeadSearch(lead, search)) {
        leads.push(lead);
        if (leads.length >= pageSize) {
          stoppedOnLastDoc = index === snapshot.docs.length - 1;
          break;
        }
      }
    }
    if (leads.length >= pageSize) {
      // If we stopped before the end of this batch, or the batch may have more
      // pages, another page exists.
      exhausted = stoppedOnLastDoc && batchExhausted;
      break;
    }
    if (batchExhausted) {
      exhausted = true;
      break;
    }
  }

  return {
    leads,
    cursor: lastDoc,
    hasMore: !exhausted && Boolean(lastDoc),
    truncated: scanned >= MAX_SCAN_PER_PAGE && leads.length < pageSize,
    scanned,
  };
}

/** Fetch a bounded number of leads for each pipeline column. */
export async function fetchBoardLeads({
  archived = 'active',
  filters = {},
  search = '',
  sort = 'updated-desc',
  perColumn = BOARD_COLUMN_LIMIT,
} = {}) {
  const statuses = filters.status ? [filters.status] : LEAD_STATUSES;
  const scanLimit = Math.min(Math.max(perColumn * 4, perColumn), MAX_BOARD_SCAN);

  const entries = await Promise.all(statuses.map(async (status) => {
    const constraints = buildLeadConstraints({ archived, status, search, sort });
    const snapshot = await getDocs(query(
      collection(crmDb, CRM_LEADS_COLLECTION),
      ...constraints,
      limit(scanLimit),
    ));
    const leads = snapshot.docs
      .map(mapDocument)
      .filter((lead) => matchesLeadFilters(lead, { ...filters, status, archived }) && matchesLeadSearch(lead, search))
      .slice(0, perColumn);
    return [status, leads];
  }));

  const result = Object.fromEntries(LEAD_STATUSES.map((status) => [status, []]));
  entries.forEach(([status, leads]) => { result[status] = leads; });
  return result;
}

/** Follow-ups are split into contiguous date ranges so each query is indexed. */
export async function fetchFollowUpBuckets({
  horizonDays = FOLLOW_UP_HORIZON_DAYS,
  perBucket = FOLLOW_UP_BUCKET_LIMIT,
} = {}) {
  const today = toDateInputValue(new Date());
  const horizon = addDaysToDateInput(today, horizonDays);

  const bucketQuery = (extra) => query(
    collection(crmDb, CRM_LEADS_COLLECTION),
    where('archived', '==', false),
    ...extra,
    orderBy('nextFollowUpDate', 'asc'),
    orderBy('__name__', 'asc'),
    limit(perBucket),
  );

  const [overdue, dueToday, upcoming] = await Promise.all([
    getDocs(bucketQuery([
      where('nextFollowUpDate', '>=', '0000-01-01'),
      where('nextFollowUpDate', '<', today),
    ])),
    getDocs(bucketQuery([where('nextFollowUpDate', '==', today)])),
    getDocs(bucketQuery([
      where('nextFollowUpDate', '>', today),
      where('nextFollowUpDate', '<=', horizon),
    ])),
  ]);

  return {
    overdue: overdue.docs.map(mapDocument),
    today: dueToday.docs.map(mapDocument),
    upcoming: upcoming.docs.map(mapDocument),
    horizon,
    fetchedAt: new Date().toISOString(),
  };
}

async function countLeads(constraints) {
  const snapshot = await getCountFromServer(query(collection(crmDb, CRM_LEADS_COLLECTION), ...constraints));
  return snapshot.data().count;
}

/** Dashboard counts are aggregation queries rather than a full collection read. */
export async function getDashboardMetrics() {
  const monthStart = new Date();
  monthStart.setDate(1);
  monthStart.setHours(0, 0, 0, 0);
  const today = toDateInputValue(new Date());
  const active = where('archived', '==', false);

  const [total, createdThisMonth, dueToday, overdue, won, lost, ...statusCounts] = await Promise.all([
    countLeads([active]),
    countLeads([active, where('createdAt', '>=', Timestamp.fromDate(monthStart))]),
    countLeads([active, where('nextFollowUpDate', '==', today)]),
    countLeads([active, where('nextFollowUpDate', '>=', '0000-01-01'), where('nextFollowUpDate', '<', today)]),
    countLeads([active, where('status', '==', 'Won')]),
    countLeads([active, where('status', '==', 'Lost')]),
    ...LEAD_STATUSES.map((status) => countLeads([active, where('status', '==', status)])),
  ]);

  const byStatus = Object.fromEntries(LEAD_STATUSES.map((status, index) => [status, statusCounts[index]]));
  const recent = await findRecentLeads(8);

  return {
    total,
    createdThisMonth,
    dueToday,
    overdue,
    won,
    lost,
    byStatus,
    recent,
  };
}

export async function findRecentLeads(limitCount = 8) {
  const snapshot = await getDocs(query(
    collection(crmDb, CRM_LEADS_COLLECTION),
    where('archived', '==', false),
    orderBy('updatedAt', 'desc'),
    limit(limitCount),
  ));
  return snapshot.docs.map(mapDocument);
}

function buildFollowUpActivity(leadId, before, after, userId) {
  if (!hasFollowUpChange(before, after)) return null;
  const { nextAction, nextFollowUpDate, generalNotes } = buildFollowUpPayload(after);
  if (!nextAction && !nextFollowUpDate && !generalNotes) return null;
  return {
    leadId,
    activityType: 'Follow-up',
    subject: 'Follow-up updated',
    description: describeFollowUpChange(before, { nextAction, nextFollowUpDate, generalNotes }),
    activityDate: new Date().toISOString(),
    createdAt: serverTimestamp(),
    createdBy: userId || null,
  };
}

function changedLeadFields(before = {}, after = {}) {
  const labels = {
    organisationName: 'Organisation', industry: 'Industry', website: 'Website',
    contactPerson: 'Contact person', contactPosition: 'Position', email: 'Email', phone: 'Phone',
    whatsapp: 'WhatsApp', productService: 'Product/service', opportunityDescription: 'Opportunity description',
    estimatedValue: 'Estimated value', currency: 'Currency', leadSource: 'Lead source',
    status: 'Status', priority: 'Priority', lossReason: 'Loss reason',
  };
  return Object.entries(labels)
    .filter(([key]) => normalizeText(before[key]) !== normalizeText(after[key]))
    .map(([key, label]) => `${label}: ${normalizeText(before[key]) || '—'} → ${normalizeText(after[key]) || '—'}`);
}

function buildChangeActivity(leadId, subject, description, userId) {
  return {
    leadId,
    activityType: 'Note',
    subject,
    description,
    activityDate: new Date().toISOString(),
    createdAt: serverTimestamp(),
    createdBy: userId || null,
  };
}

// A stalled write must never leave the lead save dialog stuck on "Saving".
const ACTIVITY_WRITE_TIMEOUT_MS = 8000;

function withTimeout(promise, ms, message) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(message)), ms);
    promise.then(
      (value) => { clearTimeout(timer); resolve(value); },
      (error) => { clearTimeout(timer); reject(error); },
    );
  });
}

async function recordFollowUpActivity(leadId, before, after, userId) {
  const activity = buildFollowUpActivity(leadId, before, after, userId);
  if (!activity) return;
  try {
    await withTimeout(
      addDoc(collection(crmDb, CRM_ACTIVITIES_COLLECTION), activity),
      ACTIVITY_WRITE_TIMEOUT_MS,
      'Follow-up history write timed out',
    );
  } catch (error) {
    // The lead update has already succeeded; history is best-effort.
    console.warn('Could not record follow-up activity:', error);
  }
}

export async function createLead(values, userId) {
  const payload = sanitizeLead(values, userId);
  const docRef = await addDoc(collection(crmDb, CRM_LEADS_COLLECTION), {
    ...payload,
    archived: false,
    archivedAt: null,
    archivedBy: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
  });
  return docRef.id;
}

/** Idempotently creates a client account from a Won lead and links both records. */
export async function createClientAccountFromLead(lead, userId) {
  const result = await createClientAccountRecord(lead, userId);
  if (result.created) {
    await recordChangeActivity(lead.id, 'Client account created', `Created client account ${result.id} from this lead.`, userId).catch(() => {});
  }
  return result;
}

export async function updateLead(leadId, values, userId, previousLead = null) {
  const payload = sanitizeLead(values, userId);
  const { archived: _archived, createdAt: _createdAt, createdBy: _createdBy, ...safePayload } = payload;
  // Preserve cross-module links established by explicit actions.
  if (!safePayload.convertedProjectId && previousLead?.convertedProjectId) safePayload.convertedProjectId = previousLead.convertedProjectId;
  if (!safePayload.convertedClientAccountId && previousLead?.convertedClientAccountId) safePayload.convertedClientAccountId = previousLead.convertedClientAccountId;
  const refDoc = doc(crmDb, CRM_LEADS_COLLECTION, leadId);
  await updateDoc(refDoc, {
    ...safePayload,
    updatedAt: serverTimestamp(),
  });
  if (previousLead) {
    const changes = changedLeadFields(previousLead, safePayload);
    if (changes.length) await recordChangeActivity(leadId, 'Lead updated', changes.join('\n'), userId);
  }
  // History is best-effort and bounded so it cannot block the user-facing save.
  await recordFollowUpActivity(leadId, previousLead, safePayload, userId);
}

export async function updateLeadFollowUp(leadId, values, userId, previousLead = null) {
  const payload = buildFollowUpPayload(values);
  await updateDoc(doc(crmDb, CRM_LEADS_COLLECTION, leadId), {
    ...payload,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
  // History is best-effort and bounded so it cannot block the user-facing save.
  await recordFollowUpActivity(leadId, previousLead, payload, userId);
}

export async function setLeadStatus(leadId, status, userId, extra = {}) {
  const refDoc = doc(crmDb, CRM_LEADS_COLLECTION, leadId);
  const payload = {
    status,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  };
  if (status === 'Lost') payload.lossReason = normalizeText(extra.lossReason);
  if (status !== 'Lost') payload.lossReason = '';
  await updateDoc(refDoc, payload);
  const priorStatus = normalizeText(extra.previousStatus);
  if (priorStatus && priorStatus !== status) {
    const lossReason = status === 'Lost' && extra.lossReason ? `\nLoss reason: ${normalizeText(extra.lossReason)}` : '';
    await recordChangeActivity(leadId, 'Status changed', `${priorStatus} → ${status}${lossReason}`, userId);
  }
}

export async function setLeadPriority(leadId, priority, userId, previousPriority = '') {
  const refDoc = doc(crmDb, CRM_LEADS_COLLECTION, leadId);
  await updateDoc(refDoc, {
    priority,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
  const prior = normalizeText(previousPriority);
  if (prior && prior !== priority) {
    await recordChangeActivity(leadId, 'Priority changed', `${prior} → ${priority}`, userId);
  }
}

async function recordChangeActivity(leadId, subject, description, userId) {
  try {
    await withTimeout(
      addDoc(collection(crmDb, CRM_ACTIVITIES_COLLECTION), buildChangeActivity(leadId, subject, description, userId)),
      ACTIVITY_WRITE_TIMEOUT_MS,
      'CRM history write timed out',
    );
  } catch (error) {
    console.warn('Could not record CRM history:', error);
  }
}

export async function archiveLead(leadId, userId, archived = true) {
  const payload = buildArchiveUpdate({
    archived,
    userId,
    archivedAt: archived ? serverTimestamp() : null,
  });
  await updateDoc(doc(crmDb, CRM_LEADS_COLLECTION, leadId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
  await recordChangeActivity(leadId, archived ? 'Lead archived' : 'Lead restored', archived ? 'Record moved to the archive.' : 'Record restored to the active register.', userId);
}

export async function createActivity(leadId, values, userId) {
  const activityDate = values.activityDate ? new Date(`${values.activityDate}T${values.activityTime || '09:00'}:00`) : new Date();
  const payload = {
    leadId,
    activityType: normalizeText(values.activityType) || 'Note',
    subject: normalizeText(values.subject),
    description: normalizeText(values.description),
    activityDate: Number.isNaN(activityDate.getTime()) ? new Date().toISOString() : activityDate.toISOString(),
    createdAt: serverTimestamp(),
    createdBy: userId || null,
  };
  await addDoc(collection(crmDb, CRM_ACTIVITIES_COLLECTION), payload);
}

/**
 * Look up existing duplicates by stable denormalised keys. Only active leads
 * are considered, matching the behaviour of the lead form.
 */
export async function findDuplicateKeyMatches(records = []) {
  const keys = Array.from(new Set(records.flatMap((record) => collectDedupeKeys(record))));
  const matches = new Map();
  if (keys.length === 0) return matches;

  for (let index = 0; index < keys.length; index += DUPLICATE_QUERY_CHUNK) {
    const chunk = keys.slice(index, index + DUPLICATE_QUERY_CHUNK);
    const snapshot = await getDocs(query(
      collection(crmDb, CRM_LEADS_COLLECTION),
      where('dedupeKeys', 'array-contains-any', chunk),
    ));
    snapshot.docs.forEach((item) => {
      const lead = mapDocument(item);
      if (lead.archived) return;
      collectDedupeKeys(lead).forEach((key) => {
        if (!matches.has(key)) matches.set(key, []);
        const list = matches.get(key);
        if (!list.some((entry) => entry.id === lead.id)) {
          list.push({
            id: lead.id,
            organisationName: lead.organisationName,
            email: lead.email,
            phone: lead.phone,
            whatsapp: lead.whatsapp,
          });
        }
      });
    });
  }
  return matches;
}

/** Import creates new documents only; it never overwrites existing leads. */
export async function importLeads(records, userId, { chunkSize = 400 } = {}) {
  const results = { imported: 0, failed: 0, errors: [], total: records.length };

  for (let index = 0; index < records.length; index += chunkSize) {
    const chunk = records.slice(index, index + chunkSize);
    const items = chunk.map((record) => {
      const payload = sanitizeLead(record, userId);
      return { record, payload, ref: doc(collection(crmDb, CRM_LEADS_COLLECTION)) };
    });

    const batch = writeBatch(crmDb);
    items.forEach(({ ref, payload }) => {
      batch.set(ref, {
        ...payload,
        archived: false,
        archivedAt: null,
        archivedBy: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: userId || null,
      });
    });

    try {
      await batch.commit();
      results.imported += chunk.length;
    } catch (batchError) {
      // Batches are atomic, so fall back to per-record writes to report failures
      // against the correct rows. Each record is still counted exactly once.
      for (const item of items) {
        try {
          await createLead(item.record, userId);
          results.imported += 1;
        } catch (innerError) {
          results.failed += 1;
          results.errors.push({
            organisationName: item.record.organisationName || 'Unknown',
            message: innerError?.message || 'Failed to import record.',
          });
        }
      }
    }
  }

  return results;
}

/** User-initiated CSV export, bounded so it can never read the whole register. */
export async function fetchLeadsForExport({
  archived = 'active',
  filters = {},
  search = '',
  sort = 'updated-desc',
  maxRecords = MAX_EXPORT_ROWS,
} = {}) {
  const collected = [];
  let cursor = null;
  let truncated = false;

  while (collected.length < maxRecords) {
    const page = await fetchLeadsPage({
      archived,
      filters,
      search,
      sort,
      pageSize: Math.min(200, maxRecords - collected.length),
      cursor,
    });
    collected.push(...page.leads);
    if (!page.hasMore || !page.cursor) break;
    cursor = page.cursor;
    if (page.truncated) {
      truncated = true;
      break;
    }
  }

  return { leads: collected.slice(0, maxRecords), truncated: truncated || collected.length >= maxRecords };
}
