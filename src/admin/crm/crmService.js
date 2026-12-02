import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from '../../firebase';
import { sanitizeLead, normalizeText } from './crmUtils';

export const CRM_LEADS_COLLECTION = 'crmLeads';
export const CRM_ACTIVITIES_COLLECTION = 'crmActivities';

export function subscribeLeads({ includeArchived = false } = {}, onData, onError) {
  const constraints = [orderBy('updatedAt', 'desc')];
  if (!includeArchived) constraints.unshift(where('archived', '==', false));
  const q = query(collection(db, CRM_LEADS_COLLECTION), ...constraints);
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, onError);
}

export function subscribeLead(leadId, onData, onError) {
  return onSnapshot(doc(db, CRM_LEADS_COLLECTION, leadId), (snapshot) => {
    if (!snapshot.exists()) {
      onData(null);
      return;
    }
    onData({ id: snapshot.id, ...snapshot.data() });
  }, onError);
}

export function subscribeLeadActivities(leadId, onData, onError) {
  const q = query(
    collection(db, CRM_ACTIVITIES_COLLECTION),
    where('leadId', '==', leadId),
    orderBy('activityDate', 'desc'),
  );
  return onSnapshot(q, (snapshot) => {
    onData(snapshot.docs.map((item) => ({ id: item.id, ...item.data() })));
  }, onError);
}

export async function getLead(leadId) {
  const snapshot = await getDoc(doc(db, CRM_LEADS_COLLECTION, leadId));
  if (!snapshot.exists()) return null;
  return { id: snapshot.id, ...snapshot.data() };
}

export async function getAllLeads() {
  const snapshot = await getDocs(query(collection(db, CRM_LEADS_COLLECTION), orderBy('updatedAt', 'desc')));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

function buildFollowUpActivity(leadId, before, after, userId) {
  const beforeAction = normalizeText(before?.nextAction);
  const afterAction = normalizeText(after.nextAction);
  const beforeDate = normalizeText(before?.nextFollowUpDate);
  const afterDate = normalizeText(after.nextFollowUpDate);
  const changed = beforeAction !== afterAction || beforeDate !== afterDate;
  if (!changed || (!afterAction && !afterDate)) return null;
  return {
    leadId,
    activityType: 'Follow-up',
    subject: 'Follow-up updated',
    description: `Next action: ${afterAction || '—'}\nNext follow-up date: ${afterDate || '—'}`,
    activityDate: new Date().toISOString(),
    createdAt: serverTimestamp(),
    createdBy: userId || null,
  };
}

export async function createLead(values, userId) {
  const payload = sanitizeLead(values, userId);
  const docRef = await addDoc(collection(db, CRM_LEADS_COLLECTION), {
    ...payload,
    archived: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
  });
  return docRef.id;
}

export async function updateLead(leadId, values, userId, previousLead = null) {
  const payload = sanitizeLead(values, userId);
  const { archived: _archived, createdAt: _createdAt, createdBy: _createdBy, ...safePayload } = payload;
  const refDoc = doc(db, CRM_LEADS_COLLECTION, leadId);
  await updateDoc(refDoc, {
    ...safePayload,
    updatedAt: serverTimestamp(),
  });
  const followUpActivity = buildFollowUpActivity(leadId, previousLead, safePayload, userId);
  if (followUpActivity) {
    await addDoc(collection(db, CRM_ACTIVITIES_COLLECTION), followUpActivity);
  }
}

export async function setLeadStatus(leadId, status, userId, extra = {}) {
  const refDoc = doc(db, CRM_LEADS_COLLECTION, leadId);
  const payload = {
    status,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  };
  if (status === 'Lost') payload.lossReason = normalizeText(extra.lossReason);
  if (status !== 'Lost') payload.lossReason = '';
  await updateDoc(refDoc, payload);
}

export async function archiveLead(leadId, userId, archived = true) {
  await updateDoc(doc(db, CRM_LEADS_COLLECTION, leadId), {
    archived,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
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
  await addDoc(collection(db, CRM_ACTIVITIES_COLLECTION), payload);
}

export async function importLeads(records, userId, { chunkSize = 400 } = {}) {
  const results = { imported: 0, failed: 0, errors: [] };
  for (let i = 0; i < records.length; i += chunkSize) {
    const chunk = records.slice(i, i + chunkSize);
    const batch = writeBatch(db);
    chunk.forEach((record) => {
      const payload = sanitizeLead(record, userId);
      const refDoc = doc(collection(db, CRM_LEADS_COLLECTION));
      batch.set(refDoc, {
        ...payload,
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: userId || null,
      });
    });
    try {
      await batch.commit();
      results.imported += chunk.length;
    } catch (error) {
      // Fallback to per-record writes so partial failures are reported accurately.
      for (const record of chunk) {
        try {
          await createLead(record, userId);
          results.imported += 1;
        } catch (innerError) {
          results.failed += 1;
          results.errors.push({
            organisationName: record.organisationName || 'Unknown',
            message: innerError?.message || 'Failed to import record.',
          });
        }
      }
      if (results.errors.length === 0) {
        results.failed += chunk.length;
        results.errors.push({ organisationName: 'Batch', message: error?.message || 'Batch import failed.' });
      }
    }
  }
  return results;
}

export async function findRecentLeads(limitCount = 8) {
  const snapshot = await getDocs(query(collection(db, CRM_LEADS_COLLECTION), orderBy('updatedAt', 'desc'), limit(limitCount)));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}
