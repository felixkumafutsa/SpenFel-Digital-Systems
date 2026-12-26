import {
  BILLING_CYCLES,
  BILLING_TYPES,
  CLIENT_SERVICE_STATUSES,
  CLIENT_STATUSES,
  CLIENT_TYPES,
  DEFAULT_CURRENCY,
  RENEWAL_SOON_DAYS,
  SERVICE_CATEGORIES,
  SERVICE_LINE_LABELS,
} from './clientConstants.js';

const CYCLE_MONTHS = {
  Monthly: 1,
  Quarterly: 3,
  Annual: 12,
  'Every 2 years': 24,
};

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_PATTERN = /^[0-9+(). -]{7,40}$/;
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

export function normalizeText(value) {
  return typeof value === 'string' ? value.trim() : '';
}

export function isValidOptionalDateString(value) {
  if (value === '' || value == null) return true;
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function toDateInputValue(date = new Date()) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseAmount(value) {
  const text = normalizeText(value);
  if (text === '') return 0;
  const amount = Number(text);
  return Number.isFinite(amount) && amount >= 0 ? Math.round(amount * 100) / 100 : null;
}

/**
 * Adds a billing cycle in calendar months using UTC dates, clamping the day to
 * the target month's length (e.g. 31 Jan + Monthly -> 28/29 Feb).
 */
export function addBillingCycle(dateString, cycle) {
  const months = CYCLE_MONTHS[cycle];
  if (!months || !isValidOptionalDateString(dateString) || !dateString) return '';
  const [year, month, day] = dateString.split('-').map(Number);
  const targetTotalMonths = year * 12 + (month - 1) + months;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonth = targetTotalMonths % 12;
  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const targetDay = Math.min(day, daysInTargetMonth);
  const date = new Date(Date.UTC(targetYear, targetMonth, targetDay));
  return date.toISOString().slice(0, 10);
}

/** Whole days from the UTC reference date until an expiry date; negative when overdue. */
export function daysUntilExpiry(dateString, referenceDate = new Date()) {
  if (!isValidOptionalDateString(dateString) || !dateString) return null;
  const [year, month, day] = dateString.split('-').map(Number);
  const expiryUtc = Date.UTC(year, month - 1, day);
  const todayUtc = Date.UTC(referenceDate.getFullYear(), referenceDate.getMonth(), referenceDate.getDate());
  return Math.round((expiryUtc - todayUtc) / 86400000);
}

export function getRenewalState(service = {}, referenceDate = new Date()) {
  const status = normalizeText(service.status);
  if (status && status !== 'Active' && status !== 'Pending') {
    const tones = { Paused: 'amber', Cancelled: 'red', Completed: 'slate' };
    return { key: 'inactive', label: status, tone: tones[status] || 'slate', days: null };
  }
  if (service.billingType === 'One-off' || service.billingCycle === 'None' || !service.expiryDate) {
    return { key: 'one-off', label: service.billingType === 'One-off' ? 'One-off' : 'No expiry', tone: 'slate', days: null };
  }
  if (status === 'Pending') {
    return { key: 'pending', label: 'Pending', tone: 'slate', days: daysUntilExpiry(service.expiryDate, referenceDate) };
  }
  const days = daysUntilExpiry(service.expiryDate, referenceDate);
  if (days == null) return { key: 'active', label: 'Active', tone: 'green', days: null };
  if (days < 0) return { key: 'expired', label: `Expired ${Math.abs(days)}d ago`, tone: 'red', days };
  if (days === 0) return { key: 'expiring', label: 'Due today', tone: 'amber', days };
  if (days <= RENEWAL_SOON_DAYS) return { key: 'expiring', label: `Due in ${days}d`, tone: 'amber', days };
  return { key: 'active', label: `Active · ${days}d`, tone: 'green', days };
}

export function formatDate(value) {
  if (!isValidOptionalDateString(value) || !value) return '—';
  const [year, month, day] = value.split('-').map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString(undefined, {
    year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC',
  });
}

export function formatMoney(value, currency = DEFAULT_CURRENCY) {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return '—';
  const code = normalizeText(currency) || DEFAULT_CURRENCY;
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: code, maximumFractionDigits: 2 }).format(amount);
  } catch {
    return `${code} ${amount.toLocaleString(undefined, { maximumFractionDigits: 2 })}`;
  }
}

export function monthlyEquivalent(service) {
  const amount = Number(service.amount);
  if (!Number.isFinite(amount) || amount < 0 || service.billingType !== 'Recurring') return 0;
  const divisor = { Monthly: 1, Quarterly: 3, Annual: 12, 'Every 2 years': 24 }[service.billingCycle];
  return divisor ? amount / divisor : 0;
}

export function isBillableService(service) {
  return CLIENT_SERVICE_STATUSES.includes(service.status) && !['Cancelled', 'Paused'].includes(service.status);
}

export function computeClientAreaMetrics(accounts, services, referenceDate = new Date()) {
  const accountNames = new Map(accounts.map((account) => [account.id, account.name]));
  const activeServices = services.filter((service) => service.status === 'Active');
  const recurringActive = activeServices.filter((service) => service.billingType === 'Recurring' && service.expiryDate);
  const oneOffServices = services.filter((service) => service.billingType === 'One-off' && isBillableService(service));

  const upcoming = recurringActive
    .filter((service) => daysUntilExpiry(service.expiryDate, referenceDate) != null)
    .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate) || String(a.serviceName).localeCompare(String(b.serviceName)))
    .map((service) => ({ ...service, clientName: accountNames.get(service.clientId) || 'Unknown client', renewal: getRenewalState(service, referenceDate) }));

  const byServiceLine = new Map();
  services.forEach((service) => {
    const key = service.serviceLine || 'other';
    byServiceLine.set(key, (byServiceLine.get(key) || 0) + 1);
  });
  const oneOffByCurrency = new Map();
  oneOffServices.forEach((service) => {
    const currency = service.currency || DEFAULT_CURRENCY;
    oneOffByCurrency.set(currency, (oneOffByCurrency.get(currency) || 0) + (Number(service.amount) || 0));
  });
  const recurringByCurrency = new Map();
  recurringActive.forEach((service) => {
    const currency = service.currency || DEFAULT_CURRENCY;
    recurringByCurrency.set(currency, (recurringByCurrency.get(currency) || 0) + monthlyEquivalent(service));
  });

  return {
    totalClients: accounts.length,
    activeClients: accounts.filter((account) => account.status === 'Active').length,
    activeRecurring: recurringActive.length,
    oneOffCount: oneOffServices.length,
    dueWithin30: upcoming.filter((item) => item.renewal.days >= 0 && item.renewal.days <= RENEWAL_SOON_DAYS).length,
    dueWithin60: upcoming.filter((item) => item.renewal.days >= 0 && item.renewal.days <= 60).length,
    expiredCount: upcoming.filter((item) => item.renewal.days < 0).length,
    monthlyRecurring: recurringActive.reduce((sum, service) => sum + monthlyEquivalent(service), 0),
    monthlyRecurringByCurrency: [...recurringByCurrency.entries()],
    oneOffTotal: oneOffServices.reduce((sum, service) => sum + (Number(service.amount) || 0), 0),
    oneOffTotalsByCurrency: [...oneOffByCurrency.entries()],
    upcoming,
    byServiceLine: [...byServiceLine.entries()].map(([id, count]) => ({
      id,
      label: SERVICE_LINE_LABELS[id] || id,
      count,
    })).sort((a, b) => b.count - a.count),
  };
}

export function getClientServices(services, clientId) {
  return services
    .filter((service) => service.clientId === clientId)
    .sort((a, b) => String(a.expiryDate || '9999-99-99').localeCompare(String(b.expiryDate || '9999-99-99')));
}

function validateCommon(values, errors) {
  if (!normalizeText(values.name)) errors.name = 'Enter a name.';
  if (normalizeText(values.name).length > 160) errors.name = 'Use 160 characters or fewer.';
  if (values.email && (normalizeText(values.email).length > 254 || !EMAIL_PATTERN.test(normalizeText(values.email)))) {
    errors.email = 'Enter a valid email address.';
  }
  for (const key of ['phone', 'whatsapp']) {
    const value = normalizeText(values[key]);
    if (value && (value.length > 40 || !PHONE_PATTERN.test(value))) errors[key] = 'Enter a valid phone number.';
  }
  return errors;
}

export function validateClientAccount(values = {}) {
  const errors = validateCommon({ ...values, name: values.name }, {});
  if (!CLIENT_TYPES.includes(values.clientType)) errors.clientType = 'Choose a client type.';
  if (!CLIENT_STATUSES.includes(values.status)) errors.status = 'Choose a status.';
  return errors;
}

export function validateClientService(values = {}) {
  const errors = {};
  if (!normalizeText(values.clientId)) errors.clientId = 'Select a client.';
  if (!normalizeText(values.serviceName)) errors.serviceName = 'Enter a service name.';
  else if (values.serviceName.length > 160) errors.serviceName = 'Use 160 characters or fewer.';
  if (!SERVICE_LINE_LABELS[values.serviceLine]) errors.serviceLine = 'Choose a service line.';
  if (!SERVICE_CATEGORIES.includes(values.category)) errors.category = 'Choose a category.';
  if (!BILLING_TYPES.includes(values.billingType)) errors.billingType = 'Choose a billing type.';
  if (!BILLING_CYCLES.includes(values.billingCycle)) errors.billingCycle = 'Choose a billing cycle.';
  if (!CLIENT_SERVICE_STATUSES.includes(values.status)) errors.status = 'Choose a status.';
  if (values.billingType === 'Recurring' && values.billingCycle === 'None') {
    errors.billingCycle = 'Recurring services need a billing cycle.';
  }
  if (parseAmount(values.amount) == null) errors.amount = 'Enter a non-negative amount.';
  if (!normalizeText(values.currency) || values.currency.length > 8) errors.currency = 'Enter a currency code.';
  if (!isValidOptionalDateString(values.startDate)) errors.startDate = 'Enter a valid start date.';
  if (!isValidOptionalDateString(values.expiryDate)) errors.expiryDate = 'Enter a valid expiry date.';
  if (!errors.startDate && !errors.expiryDate && values.startDate && values.expiryDate && values.expiryDate < values.startDate) {
    errors.expiryDate = 'Expiry date cannot be before the start date.';
  }
  if (values.billingType === 'Recurring' && values.status === 'Active' && !normalizeText(values.expiryDate)) {
    errors.expiryDate = 'An active recurring service needs an expiry or renewal date.';
  }
  return errors;
}

export function validateCatalogueItem(values = {}) {
  const errors = validateCommon(values, {});
  if (!SERVICE_LINE_LABELS[values.serviceLine]) errors.serviceLine = 'Choose a service line.';
  if (!SERVICE_CATEGORIES.includes(values.category)) errors.category = 'Choose a category.';
  if (!BILLING_TYPES.includes(values.billingType)) errors.billingType = 'Choose a billing type.';
  if (!BILLING_CYCLES.includes(values.billingCycle)) errors.billingCycle = 'Choose a billing cycle.';
  if (values.billingType === 'Recurring' && values.billingCycle === 'None') {
    errors.billingCycle = 'Recurring offerings need a billing cycle.';
  }
  if (normalizeText(values.defaultAmount) !== '' && parseAmount(values.defaultAmount) == null) {
    errors.defaultAmount = 'Enter a non-negative amount.';
  }
  if (!normalizeText(values.currency) || values.currency.length > 8) errors.currency = 'Enter a currency code.';
  return errors;
}

export function buildAccountPayload(values, userId) {
  const payload = {
    name: normalizeText(values.name),
    clientType: normalizeText(values.clientType) || 'Other',
    status: normalizeText(values.status) || 'Onboarding',
    createdBy: values.createdBy ?? userId ?? null,
    updatedBy: userId ?? null,
  };
  ['contactName', 'contactEmail', 'contactPhone', 'whatsapp', 'accountOwner', 'notes', 'leadId', 'convertedFromLeadAt'].forEach((key) => {
    const value = normalizeText(values[key]);
    if (value) payload[key] = value;
  });
  return payload;
}

export function buildServicePayload(values, userId, referenceDate = new Date()) {
  const payload = {
    clientId: normalizeText(values.clientId),
    serviceName: normalizeText(values.serviceName),
    serviceLine: normalizeText(values.serviceLine) || 'infrastructure',
    category: normalizeText(values.category) || 'Other',
    billingType: normalizeText(values.billingType) || 'One-off',
    billingCycle: normalizeText(values.billingCycle) || 'None',
    amount: parseAmount(values.amount) ?? 0,
    currency: normalizeText(values.currency) || DEFAULT_CURRENCY,
    startDate: normalizeText(values.startDate),
    expiryDate: normalizeText(values.expiryDate),
    status: normalizeText(values.status) || 'Active',
    autoRenew: values.autoRenew === true,
    createdBy: values.createdBy ?? userId ?? null,
    updatedBy: userId ?? null,
  };
  ['provider', 'domainName', 'externalReference', 'notes', 'lastRenewedAt', 'leadId', 'projectId', 'financeTransactionId', 'renewalId'].forEach((key) => {
    const value = normalizeText(values[key]);
    if (value) payload[key] = value;
  });
  if (payload.billingType === 'One-off' || payload.billingCycle === 'None') {
    payload.expiryDate = '';
    payload.autoRenew = false;
  }
  return payload;
}

export function buildCataloguePayload(values, userId) {
  const payload = {
    name: normalizeText(values.name),
    serviceLine: normalizeText(values.serviceLine) || 'infrastructure',
    category: normalizeText(values.category) || 'Other',
    billingType: normalizeText(values.billingType) || 'Recurring',
    billingCycle: normalizeText(values.billingCycle) || 'None',
    defaultAmount: parseAmount(values.defaultAmount) ?? 0,
    currency: normalizeText(values.currency) || DEFAULT_CURRENCY,
    description: normalizeText(values.description),
    active: values.active !== false,
    createdBy: values.createdBy ?? userId ?? null,
    updatedBy: userId ?? null,
  };
  return payload;
}

export function serviceFromCatalogue(item, clientId) {
  return {
    clientId,
    serviceName: item.name,
    serviceLine: item.serviceLine,
    category: item.category,
    billingType: item.billingType,
    billingCycle: item.billingCycle,
    amount: String(item.defaultAmount ?? ''),
    currency: item.currency || DEFAULT_CURRENCY,
    startDate: toDateInputValue(new Date()),
    expiryDate: item.billingType === 'Recurring' ? addBillingCycle(toDateInputValue(new Date()), item.billingCycle) : '',
    status: 'Active',
    autoRenew: false,
    provider: '',
    domainName: '',
    externalReference: '',
    notes: item.description || '',
  };
}

export function emptyAccountForm() {
  return {
    name: '',
    clientType: 'NGO',
    status: 'Onboarding',
    contactName: '',
    contactEmail: '',
    contactPhone: '',
    whatsapp: '',
    accountOwner: '',
    notes: '',
  };
}

export function emptyServiceForm(clientId = '', catalogueItem = null) {
  if (catalogueItem) return serviceFromCatalogue(catalogueItem, clientId);
  const startDate = toDateInputValue(new Date());
  return {
    clientId,
    serviceName: '',
    serviceLine: 'infrastructure',
    category: 'Hosting',
    billingType: 'Recurring',
    billingCycle: 'Annual',
    amount: '',
    currency: DEFAULT_CURRENCY,
    startDate,
    expiryDate: addBillingCycle(startDate, 'Annual'),
    status: 'Active',
    autoRenew: false,
    provider: '',
    domainName: '',
    externalReference: '',
    notes: '',
  };
}

export function emptyCatalogueForm() {
  return {
    name: '',
    serviceLine: 'infrastructure',
    category: 'Hosting',
    billingType: 'Recurring',
    billingCycle: 'Annual',
    defaultAmount: '',
    currency: DEFAULT_CURRENCY,
    description: '',
    active: true,
  };
}
