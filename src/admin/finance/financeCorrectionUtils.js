import { roundMoney, sum } from './financeUtils';

export const POSTED_FINANCE_STATUSES = ['Posted', 'Reconciled'];

export function isPostedFinanceStatus(status) {
  return POSTED_FINANCE_STATUSES.includes(String(status || ''));
}

/** Entries for a reversal: same amounts, opposite directions, linked by memo. */
export function buildReversalEntries(entries = [], { reference = '', description = '' } = {}) {
  const label = [reference, description].filter(Boolean).join(' — ').slice(0, 120) || 'original transaction';
  return (Array.isArray(entries) ? entries : []).map((entry) => ({
    accountId: entry.accountId || null,
    fundName: entry.fundName || 'Unallocated',
    categoryId: entry.categoryId || null,
    direction: entry.direction === 'in' ? 'out' : 'in',
    amount: roundMoney(entry.amount),
    memo: `Reversal of ${label}: ${entry.memo || entry.fundName || 'ledger entry'}`.slice(0, 200),
  }));
}

/** Monthly cash movement for the dashboard, oldest month first. */
export function buildMonthlySeries(transactions = [], { months = 6, now = new Date() } = {}) {
  const keyOf = (date) => {
    const value = String(date || '');
    return /^\d{4}-\d{2}/.test(value) ? value.slice(0, 7) : '';
  };
  const buckets = new Map();
  for (let offset = months - 1; offset >= 0; offset -= 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
    buckets.set(key, { key, label: date.toLocaleDateString(undefined, { month: 'short', year: '2-digit' }), in: 0, out: 0, fees: 0 });
  }
  for (const tx of transactions) {
    if (!isPostedFinanceStatus(tx.status)) continue;
    const key = keyOf(tx.date);
    const bucket = buckets.get(key);
    if (!bucket) continue;
    if (tx.type === 'Income') bucket.in += Number(tx.baseAmount) || 0;
    if (tx.type === 'Expense') bucket.out += Number(tx.baseAmount) || 0;
    bucket.fees += Number(tx.feeAmount) || 0;
  }
  return Array.from(buckets.values()).map((bucket) => ({
    ...bucket,
    in: roundMoney(bucket.in),
    out: roundMoney(bucket.out),
    fees: roundMoney(bucket.fees),
    net: roundMoney(bucket.in - bucket.out - bucket.fees),
  }));
}

/** Posted project costs only: expenses and their fees, never income or internal transfers. */
export function buildProjectCosts(transactions = [], projectId = '') {
  const linked = transactions.filter((tx) => tx.projectId && tx.projectId === projectId && isPostedFinanceStatus(tx.status));
  const costs = linked.filter((tx) => tx.type === 'Expense' || tx.type === 'Adjustment');
  return {
    actual: roundMoney(sum(costs.map((tx) => (Number(tx.baseAmount) || 0) + (Number(tx.feeAmount) || 0)))),
    transactionCount: linked.length,
    costCount: costs.length,
  };
}

export function buildCorrectionSummary(original = {}, entries = []) {
  return {
    reference: original.reference || original.id || 'transaction',
    description: original.description || '',
    type: original.type || '',
    amount: roundMoney(original.baseAmount || 0),
    fee: roundMoney(original.feeAmount || 0),
    entryCount: entries.length,
    net: roundMoney(entries.reduce((acc, e) => acc + (e.direction === 'in' ? 1 : -1) * (Number(e.amount) || 0), 0)),
  };
}
