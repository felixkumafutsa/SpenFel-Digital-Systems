import { DEFAULT_BASE_CURRENCY, DEFAULT_FUNDS } from './financeConstants';

export function normalizeText(value) { return String(value ?? '').trim(); }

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

export function formatMoney(amount, currency = DEFAULT_BASE_CURRENCY) {
  const value = Number(amount);
  if (!Number.isFinite(value)) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: currency || DEFAULT_BASE_CURRENCY, maximumFractionDigits: 2 }).format(value);
  } catch {
    return `${currency || DEFAULT_BASE_CURRENCY} ${value.toLocaleString()}`;
  }
}

export function toNumber(value) {
  const raw = normalizeText(value);
  if (!raw) return null;
  const n = Number(raw);
  return Number.isFinite(n) ? n : NaN;
}

export function roundMoney(value) {
  return Math.round((Number(value) + Number.EPSILON) * 100) / 100;
}

export function parseAllocationsText(text) {
  // format: "Savings:10, Sustainability:20, Upkeep:70"
  const parts = String(text || '').split(',').map((p) => p.trim()).filter(Boolean);
  return parts.map((part) => {
    const [name, percent] = part.split(':').map((s) => s.trim());
    return { name: name || '', percent: Number(percent) };
  }).filter((item) => item.name);
}

export function allocationsToText(allocations = []) {
  return allocations.map((item) => `${item.name}:${item.percent}`).join(', ');
}

export function validateAllocationRows(rows) {
  if (!rows.length) return 'At least one fund allocation is required.';
  const total = rows.reduce((sum, row) => sum + (Number(row.percent) || 0), 0);
  if (Math.abs(total - 100) > 0.001) return `Allocation percentages must total 100%. Current total: ${total}.`;
  for (const row of rows) {
    if (!normalizeText(row.name)) return 'Each allocation row needs a fund name.';
    if (!Number.isFinite(Number(row.percent)) || Number(row.percent) < 0) return 'Allocation percentages must be non-negative numbers.';
  }
  return '';
}

export function computeFundShares(amount, allocations = []) {
  const total = Number(amount) || 0;
  const shares = allocations.map((row) => ({
    fundName: row.name,
    percent: Number(row.percent) || 0,
    amount: roundMoney((total * (Number(row.percent) || 0)) / 100),
  }));
  // fix rounding drift on last item
  const sum = roundMoney(shares.reduce((s, item) => s + item.amount, 0));
  const drift = roundMoney(total - sum);
  if (shares.length > 0 && drift !== 0) {
    shares[shares.length - 1].amount = roundMoney(shares[shares.length - 1].amount + drift);
  }
  return shares;
}

export function defaultPolicyForm() {
  return {
    name: 'Default income allocation',
    effectiveDate: toDateInputValue(new Date()),
    baseCurrency: DEFAULT_BASE_CURRENCY,
    allocations: DEFAULT_FUNDS.map((f) => ({ name: f.name, percent: f.allocationPercent })),
  };
}

export function isValidFinanceDate(value) {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

export function validateTransaction(values) {
  const errors = {};
  if (!isValidFinanceDate(values.date)) errors.date = 'A valid date is required.';
  if (!normalizeText(values.type)) errors.type = 'Transaction type is required.';
  if (!normalizeText(values.accountId)) errors.accountId = 'Account is required.';
  const amount = toNumber(values.amount);
  if (!Number.isFinite(amount) || amount <= 0) errors.amount = 'Amount must be a positive number.';
  if (values.type === 'Income' && !normalizeText(values.allocationPolicyId)) errors.allocationPolicyId = 'Select an allocation policy for income.';
  if (values.type === 'Income' && (Number(values.feeAmount) || 0) > 0 && !normalizeText(values.feeFundId)) {
    errors.feeFundId = 'Select the fund to deduct the income fee from.';
  }
  if (values.type === 'Expense' && !normalizeText(values.fundId)) errors.fundId = 'Select a fund for the expense.';
  if (values.type === 'Transfer') {
    if (!normalizeText(values.fromFundId)) errors.fromFundId = 'Select source fund.';
    if (!normalizeText(values.toFundId)) errors.toFundId = 'Select destination fund.';
    if (values.fromFundId && values.fromFundId === values.toFundId) errors.toFundId = 'Source and destination funds must differ.';
  }
  return errors;
}

export function sum(values = []) {
  return roundMoney(values.reduce((total, value) => total + (Number(value) || 0), 0));
}
