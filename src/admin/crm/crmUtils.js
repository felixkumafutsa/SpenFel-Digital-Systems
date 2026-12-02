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

export function isOverdue(dateValue) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  const today = toDateInputValue(new Date());
  return input < today;
}

export function isDueToday(dateValue) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  return input === toDateInputValue(new Date());
}

export function isUpcoming(dateValue, days = 7) {
  const input = toDateInputValue(dateValue);
  if (!input) return false;
  const today = startOfDay();
  const target = startOfDay(new Date(`${input}T00:00:00`));
  const limit = startOfDay(new Date(today));
  limit.setDate(limit.getDate() + days);
  return target > today && target <= limit;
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
  if (nextFollowUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(nextFollowUpDate)) {
    errors.nextFollowUpDate = 'Enter a valid follow-up date.';
  }

  if (status === 'Lost' && !normalizeText(values.lossReason) && normalizeText(values.lossReason) !== '') {
    // loss reason is optional
  }

  return errors;
}

export function sanitizeLead(values, userId) {
  const status = normalizeText(values.status) || 'New';
  const priority = normalizeText(values.priority) || 'Medium';
  const leadSource = normalizeText(values.leadSource);
  const estimatedRaw = normalizeText(values.estimatedValue);
  const estimatedValue = estimatedRaw === '' ? null : Number(estimatedRaw);
  return {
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
  const name = normalizeText(candidate.organisationName).toLowerCase();
  const email = normalizeEmail(candidate.email);
  const phone = normalizePhone(candidate.phone);
  const whatsapp = normalizePhone(candidate.whatsapp);
  return leads.filter((lead) => {
    if (ignoreId && lead.id === ignoreId) return false;
    if (lead.archived) return false;
    const leadName = normalizeText(lead.organisationName).toLowerCase();
    const leadEmail = normalizeEmail(lead.email);
    const leadPhone = normalizePhone(lead.phone);
    const leadWhatsapp = normalizePhone(lead.whatsapp);
    const nameMatch = name && leadName && name === leadName;
    const emailMatch = email && leadEmail && email === leadEmail;
    const phoneMatch = phone && [leadPhone, leadWhatsapp].includes(phone);
    const whatsappMatch = whatsapp && [leadPhone, leadWhatsapp].includes(whatsapp);
    return nameMatch || emailMatch || phoneMatch || whatsappMatch;
  });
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
