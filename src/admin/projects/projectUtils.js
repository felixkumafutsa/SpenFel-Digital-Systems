import { DEFAULT_CURRENCY, DELIVERY_PROJECT_STATUSES, MILESTONE_STATUSES, TASK_PRIORITIES, TASK_STATUSES } from './projectConstants';

export const EMPTY_PROJECT = {
  name: '',
  clientName: '',
  projectCode: '',
  status: 'Proposed',
  ownerId: '',
  teamMemberIds: '',
  startDate: '',
  targetEndDate: '',
  completedAt: '',
  scope: '',
  deliverables: '',
  notes: '',
  contractValue: '',
  currency: DEFAULT_CURRENCY,
  budgetAmount: '',
  originatingLeadId: '',
};

export function normalizeText(value) {
  return String(value ?? '').trim();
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
  return date.toLocaleString(undefined, { year: 'numeric', month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
}

export function formatCurrency(amount, currency = DEFAULT_CURRENCY) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || DEFAULT_CURRENCY, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency || DEFAULT_CURRENCY} ${value.toLocaleString()}`;
  }
}

export function parseMoney(value) {
  const raw = normalizeText(value);
  if (!raw) return null;
  const num = Number(raw);
  return Number.isFinite(num) && num >= 0 ? num : NaN;
}

export function isValidDateInput(value) {
  const text = normalizeText(value);
  if (!text) return true;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00`);
  return !Number.isNaN(date.getTime()) && toDateInputValue(date) === text;
}

export function validateProject(values) {
  const errors = {};
  if (!normalizeText(values.name)) errors.name = 'Project name is required.';
  if (!normalizeText(values.clientName)) errors.clientName = 'Client name is required.';
  const status = normalizeText(values.status);
  if (!DELIVERY_PROJECT_STATUSES.includes(status)) errors.status = 'Select a valid status.';
  const contractValue = parseMoney(values.contractValue);
  if (Number.isNaN(contractValue)) errors.contractValue = 'Contract value must be a non-negative number.';
  const budgetAmount = parseMoney(values.budgetAmount);
  if (Number.isNaN(budgetAmount)) errors.budgetAmount = 'Budget must be a non-negative number.';
  const start = normalizeText(values.startDate);
  const target = normalizeText(values.targetEndDate);
  const completed = normalizeText(values.completedAt);
  if (!isValidDateInput(start)) errors.startDate = 'Enter a valid start date.';
  if (!isValidDateInput(target)) errors.targetEndDate = 'Enter a valid target end date.';
  if (!isValidDateInput(completed)) errors.completedAt = 'Enter a valid completion date.';
  if (start && target && start > target) errors.targetEndDate = 'Target end date cannot be before the start date.';
  if (start && completed && start > completed) errors.completedAt = 'Completion date cannot be before the start date.';
  return errors;
}

export function sanitizeProject(values, userId) {
  const status = normalizeText(values.status);
  const teamMemberIds = Array.isArray(values.teamMemberIds)
    ? values.teamMemberIds.map((id) => normalizeText(id)).filter(Boolean)
    : String(values.teamMemberIds || '').split(',').map((id) => normalizeText(id)).filter(Boolean);
  return {
    name: normalizeText(values.name),
    clientName: normalizeText(values.clientName),
    projectCode: normalizeText(values.projectCode),
    status: DELIVERY_PROJECT_STATUSES.includes(status) ? status : 'Proposed',
    ownerId: normalizeText(values.ownerId),
    teamMemberIds,
    startDate: normalizeText(values.startDate),
    targetEndDate: normalizeText(values.targetEndDate),
    completedAt: status === 'Completed' ? normalizeText(values.completedAt) : '',
    scope: normalizeText(values.scope),
    deliverables: normalizeText(values.deliverables),
    notes: normalizeText(values.notes),
    contractValue: parseMoney(values.contractValue),
    currency: normalizeText(values.currency) || DEFAULT_CURRENCY,
    budgetAmount: parseMoney(values.budgetAmount),
    originatingLeadId: normalizeText(values.originatingLeadId) || null,
    updatedBy: userId || null,
  };
}

export function projectToFormValues(project = {}) {
  return {
    ...EMPTY_PROJECT,
    ...project,
    teamMemberIds: Array.isArray(project.teamMemberIds) ? project.teamMemberIds.join(', ') : (project.teamMemberIds || ''),
    contractValue: project.contractValue == null ? '' : String(project.contractValue),
    budgetAmount: project.budgetAmount == null ? '' : String(project.budgetAmount),
    startDate: toDateInputValue(project.startDate),
    targetEndDate: toDateInputValue(project.targetEndDate),
    completedAt: toDateInputValue(project.completedAt),
    originatingLeadId: project.originatingLeadId || '',
  };
}

export function projectFromLead(lead) {
  if (!lead) return { ...EMPTY_PROJECT };
  return {
    ...EMPTY_PROJECT,
    name: normalizeText(lead.organisationName) ? `${normalizeText(lead.organisationName)} project` : '',
    clientName: normalizeText(lead.organisationName),
    status: 'Proposed',
    scope: normalizeText(lead.opportunityDescription),
    notes: [lead.productService ? `Service: ${lead.productService}` : '', lead.generalNotes ? `Lead notes: ${lead.generalNotes}` : ''].filter(Boolean).join('\n'),
    contractValue: lead.estimatedValue == null ? '' : String(lead.estimatedValue),
    currency: normalizeText(lead.currency) || DEFAULT_CURRENCY,
    originatingLeadId: lead.id || '',
  };
}

export function validateTask(values) {
  const errors = {};
  if (!normalizeText(values.title)) errors.title = 'Task title is required.';
  else if (normalizeText(values.title).length > 200) errors.title = 'Task title must be 200 characters or fewer.';
  if (normalizeText(values.description).length > 4000) errors.description = 'Task description must be 4000 characters or fewer.';
  if (values.status && !TASK_STATUSES.includes(values.status)) errors.status = 'Select a valid task status.';
  if (values.priority && !TASK_PRIORITIES.includes(values.priority)) errors.priority = 'Select a valid priority.';
  return errors;
}

export function validateMilestone(values) {
  const errors = {};
  if (!normalizeText(values.title)) errors.title = 'Milestone title is required.';
  else if (normalizeText(values.title).length > 200) errors.title = 'Milestone title must be 200 characters or fewer.';
  if (normalizeText(values.deliverable).length > 2000) errors.deliverable = 'Deliverable must be 2000 characters or fewer.';
  if (normalizeText(values.acceptanceNotes).length > 2000) errors.acceptanceNotes = 'Acceptance notes must be 2000 characters or fewer.';
  if (values.status && !MILESTONE_STATUSES.includes(values.status)) errors.status = 'Select a valid milestone status.';
  return errors;
}

export function formatMoneyOrDash(amount, currency) {
  if (amount == null || amount === '') return '—';
  return formatCurrency(amount, currency);
}
