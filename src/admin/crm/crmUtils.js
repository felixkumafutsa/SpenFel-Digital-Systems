import {
  DEFAULT_CURRENCY,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
} from './crmConstants';

export const EMPTY_LEAD = {
  organisationName: '',
  industry: '',
  website: '',
  contactPerson: '',
  contactPosition: '',
  email: '',
  phone: '',
  whatsapp: '',
  productService: '',
  opportunityDescription: '',
  estimatedValue: '',
  currency: DEFAULT_CURRENCY,
  leadSource: '',
  status: 'New',
  priority: 'Medium',
  nextAction: '',
  nextFollowUpDate: '',
  generalNotes: '',
  lossReason: '',
};

export function normalizeText(value) {
  return String(value ?? '').trim();
}

export function normalizeEmail(value) {
  return normalizeText(value).toLowerCase();
}

export function normalizePhone(value) {
  const raw = normalizeText(value);
  if (!raw) return '';
  const hasPlus = raw.startsWith('+');
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  return hasPlus ? `+${digits}` : digits;
}

export function normalizeWebsite(value) {
  const raw = normalizeText(value);
  if (!raw) return '';
  if (/^https?:\/\//i.test(raw)) return raw;
  return `https://${raw}`;
}

export function isValidEmail(value) {
  const email = normalizeEmail(value);
  if (!email) return true;
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

export function isValidPhone(value) {
  const raw = normalizeText(value);
  if (!raw) return true;
  return /^[0-9+().\-\s]{7,24}$/.test(raw) && /\d/.test(raw);
}

export function isValidUrl(value) {
  const raw = normalizeText(value);
  if (!raw) return true;
  try {
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
    return Boolean(url.hostname);
  } catch {
    return false;
  }
}

export function toDateInputValue(value) {
  if (!value) return '';
  if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function formatDate(value) {
  if (!value) return '—';
  const date = value?.toDate ? value.toDate() : new Date(typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value}T00:00:00` : value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' });
}

export function formatDateTime(value) {
  if (!value) return '—';
  const date = value?.toDate ? value.toDate() : new Date(value);
  if (Number.isNaN(date.getTime())) return '—';
  return date.toLocaleString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit',
  });
}

export function startOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}

export function endOfDay(date = new Date()) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}

export function isOverdue(dateValue, referenceDate = new Date()) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  const today = toDateInputValue(referenceDate);
  return input < today;
}

export function isDueToday(dateValue, referenceDate = new Date()) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  return input === toDateInputValue(referenceDate);
}

export function isUpcoming(dateValue, days = 7, referenceDate = new Date()) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  const today = startOfDay(referenceDate);
  const target = startOfDay(new Date(`${input}T00:00:00`));
  const limit = startOfDay(new Date(today));
  limit.setDate(limit.getDate() + days);
  return target > today && target <= limit;
}

export function categorizeFollowUp(dateValue, { horizonDays = 14, referenceDate = new Date() } = {}) {
  const input = toDateInputValue(dateValue);
  if (!input) return 'none';
  if (isOverdue(input, referenceDate)) return 'overdue';
  if (isDueToday(input, referenceDate)) return 'today';
  if (isUpcoming(input, horizonDays, referenceDate)) return 'upcoming';
  return 'later';
}

export function addDaysToDateInput(dateValue, days) {
  const input = toDateInputValue(dateValue);
  if (!input) return '';
  const date = new Date(`${input}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + days);
  return toDateInputValue(date);
}

export function phoneLookupKey(value) {
  return normalizePhone(value).replace(/[^\d]/g, '');
}

/**
 * Tokens used for server-side prefix search. We store prefixes per word so
 * typing "acm" finds "Acme Corporation" without loading the collection.
 */
export function buildSearchTokens(values = {}) {
  const tokens = new Set();
  const addWord = (raw) => {
    const text = normalizeText(raw).toLowerCase();
    if (!text) return;
    for (const word of text.split(/[^a-z0-9@.+]+/i)) {
      if (word.length < 2) continue;
      const max = Math.min(word.length, 24);
      for (let i = 2; i <= max; i += 1) tokens.add(word.slice(0, i));
    }
  };

  addWord(values.organisationName);
  addWord(values.contactPerson);
  addWord(values.productService);
  addWord(values.email);
  addWord(values.phone);
  addWord(values.whatsapp);

  const email = normalizeEmail(values.email);
  if (email) tokens.add(email);
  for (const phone of [values.phone, values.whatsapp]) {
    const key = phoneLookupKey(phone);
    if (key) tokens.add(key);
  }

  return Array.from(tokens).slice(0, 160);
}

export function buildSearchQueryTokens(term) {
  const text = normalizeText(term).toLowerCase();
  if (!text) return [];
  const words = text.split(/[^a-z0-9@.+]+/i).filter((word) => word.length >= 2);
  return Array.from(new Set(words)).slice(0, 10);
}

const DEDUPE_KEY_LIMIT = 8;

/** Stable keys used to detect duplicates without scanning the whole register. */
export function collectDedupeKeys(record = {}) {
  const keys = new Set();
  const name = normalizeText(record.organisationName).toLowerCase().replace(/\s+/g, ' ');
  if (name) keys.add(`name:${name}`);

  const email = normalizeEmail(record.email);
  if (email) keys.add(`email:${email}`);

  for (const phone of [record.phone, record.whatsapp]) {
    const key = phoneLookupKey(phone);
    if (key) keys.add(`phone:${key}`);
  }

  return Array.from(keys).slice(0, DEDUPE_KEY_LIMIT);
}

/**
 * Archive metadata is additive; restoring clears it while retaining history.
 * `archivedAt` is supplied by the service (server timestamp) so this stays pure.
 */
export function buildArchiveUpdate({ archived, userId = null, archivedAt = null }) {
  return {
    archived: Boolean(archived),
    archivedAt: archived ? archivedAt : null,
    archivedBy: archived ? userId : null,
    updatedBy: userId,
  };
}

export function dateInRange(value, from, to) {
  if (!from && !to) return true;
  const date = value?.toDate ? value.toDate() : (value ? new Date(value) : null);
  if (!date || Number.isNaN(date.getTime())) return false;
  if (from && date < new Date(`${from}T00:00:00`)) return false;
  if (to && date > new Date(`${to}T23:59:59.999`)) return false;
  return true;
}

export function followUpInRange(value, from, to) {
  if (!from && !to) return true;
  const input = toDateInputValue(value);
  if (!input) return false;
  if (from && input < from) return false;
  if (to && input > to) return false;
  return true;
}

export function matchesLeadSearch(lead, term) {
  const needle = normalizeText(term).toLowerCase();
  if (!needle) return true;
  return [lead.organisationName, lead.contactPerson, lead.email, lead.phone, lead.whatsapp, lead.productService]
    .map((value) => String(value || '').toLowerCase())
    .some((value) => value.includes(needle));
}

export function matchesLeadFilters(lead, filters = {}) {
  if (filters.archived === 'active' && lead.archived) return false;
  if (filters.archived === 'archived' && !lead.archived) return false;
  if (filters.status && lead.status !== filters.status) return false;
  if (filters.product) {
    const needle = normalizeText(filters.product).toLowerCase();
    if (!needle || !String(lead.productService || '').toLowerCase().includes(needle)) return false;
  }
  if (filters.source && lead.leadSource !== filters.source) return false;
  if (filters.priority && lead.priority !== filters.priority) return false;
  if (!dateInRange(lead.createdAt, filters.createdFrom, filters.createdTo)) return false;
  if (!followUpInRange(lead.nextFollowUpDate, filters.followUpFrom, filters.followUpTo)) return false;
  return true;
}

export function sortLeads(leads, sort = 'updated-desc') {
  return [...leads].sort((a, b) => {
    switch (sort) {
      case 'org-asc': return String(a.organisationName || '').localeCompare(String(b.organisationName || ''));
      case 'org-desc': return String(b.organisationName || '').localeCompare(String(a.organisationName || ''));
      case 'created-desc': return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
      case 'created-asc': return (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0);
      case 'followup-asc': return String(a.nextFollowUpDate || '9999-99-99').localeCompare(String(b.nextFollowUpDate || '9999-99-99'));
      case 'followup-desc': return String(b.nextFollowUpDate || '').localeCompare(String(a.nextFollowUpDate || ''));
      case 'updated-asc': return (a.updatedAt?.toMillis?.() || 0) - (b.updatedAt?.toMillis?.() || 0);
      case 'updated-desc':
      default: return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
    }
  });
}

export function filterAndSortLeads(leads, filters = {}, search = '', sort = 'updated-desc') {
  return sortLeads(
    leads.filter((lead) => matchesLeadFilters(lead, filters) && matchesLeadSearch(lead, search)),
    sort,
  );
}

export function formatCurrency(amount, currency = DEFAULT_CURRENCY) {
  const value = Number(amount);
  if (!Number.isFinite(value) || value < 0) return '—';
  try {
    return new Intl.NumberFormat(undefined, {
      style: 'currency',
      currency: currency || DEFAULT_CURRENCY,
      maximumFractionDigits: 2,
    }).format(value);
  } catch {
    return `${currency || DEFAULT_CURRENCY} ${value.toLocaleString()}`;
  }
}

export function isValidDateInput(value) {
  const text = normalizeText(value);
  if (!text) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00`);
  return !Number.isNaN(date.getTime()) && toDateInputValue(date) === text;
}

export function validateLead(values) {
  const errors = {};
  const organisationName = normalizeText(values.organisationName);
  if (!organisationName) errors.organisationName = 'Organisation name is required.';

  const email = normalizeEmail(values.email);
  if (email && !isValidEmail(email)) errors.email = 'Enter a valid email address.';

  const phone = normalizeText(values.phone);
  if (phone && !isValidPhone(phone)) errors.phone = 'Enter a valid phone number.';

  const whatsapp = normalizeText(values.whatsapp);
  if (whatsapp && !isValidPhone(whatsapp)) errors.whatsapp = 'Enter a valid WhatsApp number.';

  const website = normalizeText(values.website);
  if (website && !isValidUrl(website)) errors.website = 'Enter a valid website URL.';

  const status = normalizeText(values.status);
  if (!LEAD_STATUSES.includes(status)) errors.status = 'Select a valid status.';

  const priority = normalizeText(values.priority);
  if (!LEAD_PRIORITIES.includes(priority)) errors.priority = 'Select a valid priority.';

  const leadSource = normalizeText(values.leadSource);
  if (leadSource && !LEAD_SOURCES.includes(leadSource)) errors.leadSource = 'Select a valid lead source.';

  const estimatedValue = normalizeText(values.estimatedValue);
  if (estimatedValue) {
    const num = Number(estimatedValue);
    if (!Number.isFinite(num) || num < 0) errors.estimatedValue = 'Estimated value must be a non-negative number.';
  }

  const nextFollowUpDate = normalizeText(values.nextFollowUpDate);
  if (!isValidDateInput(nextFollowUpDate)) {
    errors.nextFollowUpDate = 'Enter a valid follow-up date.';
  }

  return errors;
}

export function sanitizeLead(values, userId) {
  const status = normalizeText(values.status) || 'New';
  const priority = normalizeText(values.priority) || 'Medium';
  const leadSource = normalizeText(values.leadSource);
  const estimatedRaw = normalizeText(values.estimatedValue);
  const estimatedValue = estimatedRaw === '' ? null : Number(estimatedRaw);
  const sanitized = {
    organisationName: normalizeText(values.organisationName),
    industry: normalizeText(values.industry),
    website: normalizeWebsite(values.website),
    contactPerson: normalizeText(values.contactPerson),
    contactPosition: normalizeText(values.contactPosition),
    email: normalizeEmail(values.email),
    phone: normalizePhone(values.phone),
    whatsapp: normalizePhone(values.whatsapp),
    productService: normalizeText(values.productService),
    opportunityDescription: normalizeText(values.opportunityDescription),
    estimatedValue: Number.isFinite(estimatedValue) ? estimatedValue : null,
    currency: normalizeText(values.currency) || DEFAULT_CURRENCY,
    leadSource: LEAD_SOURCES.includes(leadSource) ? leadSource : '',
    status: LEAD_STATUSES.includes(status) ? status : 'New',
    priority: LEAD_PRIORITIES.includes(priority) ? priority : 'Medium',
    nextAction: normalizeText(values.nextAction),
    nextFollowUpDate: normalizeText(values.nextFollowUpDate),
    generalNotes: normalizeText(values.generalNotes),
    lossReason: status === 'Lost' ? normalizeText(values.lossReason) : '',
    archived: Boolean(values.archived),
    updatedBy: userId || null,
  };
  // Preserve explicit cross-module links when present (not user-editable in the lead form).
  if (values.convertedProjectId) sanitized.convertedProjectId = String(values.convertedProjectId);
  if (values.convertedClientAccountId) sanitized.convertedClientAccountId = String(values.convertedClientAccountId);
  return {
    ...sanitized,
    searchTokens: buildSearchTokens(sanitized),
    dedupeKeys: collectDedupeKeys(sanitized),
  };
}

export function leadToFormValues(lead = {}) {
  return {
    ...EMPTY_LEAD,
    ...lead,
    estimatedValue: lead.estimatedValue == null ? '' : String(lead.estimatedValue),
    nextFollowUpDate: toDateInputValue(lead.nextFollowUpDate),
    website: normalizeText(lead.website),
    email: normalizeText(lead.email),
    phone: normalizeText(lead.phone),
    whatsapp: normalizeText(lead.whatsapp),
  };
}

export function findPotentialDuplicates(candidate, leads, { ignoreId } = {}) {
  const candidateKeys = new Set(collectDedupeKeys(candidate));
  if (candidateKeys.size === 0) return [];
  return leads.filter((lead) => {
    if (ignoreId && lead.id === ignoreId) return false;
    if (lead.archived) return false;
    return collectDedupeKeys(lead).some((key) => candidateKeys.has(key));
  });
}

export function flattenDuplicateMatches(matches, ignoreId = null) {
  const unique = new Map();
  if (!matches) return [];
  for (const list of matches.values()) {
    for (const item of list) {
      if (!item?.id || item.id === ignoreId || unique.has(item.id)) continue;
      unique.set(item.id, item);
    }
  }
  return Array.from(unique.values());
}

export function csvEscape(value) {
  const str = String(value ?? '');
  if (/[",\n]/.test(str)) return `"${str.replace(/"/g, '""')}"`;
  return str;
}

export function leadsToCsv(leads) {
  const headers = [
    'Organisation', 'Industry', 'Website', 'Contact person', 'Contact position', 'Email', 'Phone', 'WhatsApp',
    'Product/Service', 'Opportunity description', 'Estimated value', 'Currency', 'Lead source', 'Status',
    'Priority', 'Next action', 'Next follow-up date', 'General notes', 'Loss reason', 'Created at', 'Updated at',
  ];
  const rows = leads.map((lead) => [
    lead.organisationName, lead.industry, lead.website, lead.contactPerson, lead.contactPosition, lead.email,
    lead.phone, lead.whatsapp, lead.productService, lead.opportunityDescription,
    lead.estimatedValue ?? '', lead.currency || DEFAULT_CURRENCY, lead.leadSource, lead.status, lead.priority,
    lead.nextAction, toDateInputValue(lead.nextFollowUpDate), lead.generalNotes, lead.lossReason,
    formatDateTime(lead.createdAt), formatDateTime(lead.updatedAt),
  ]);
  return [headers, ...rows].map((row) => row.map(csvEscape).join(',')).join('\n');
}

export function downloadCsv(filename, csv) {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}
