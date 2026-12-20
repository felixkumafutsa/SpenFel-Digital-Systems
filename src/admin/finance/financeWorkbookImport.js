import * as XLSX from 'xlsx';
import { DEFAULT_BASE_CURRENCY } from './financeConstants';
import { computeFundShares, normalizeText, roundMoney } from './financeUtils';

const HEADER_ALIASES = {
  row: ['row', '#', 'no', 'no.'],
  date: ['date', 'transactiondate', 'txdate'],
  reference: ['ref', 'reference', 'referenceno', 'reference#', 'refno'],
  description: ['description', 'details', 'narration', 'memo'],
  cashIn: ['cashin', 'in', 'moneyin', 'credit', 'amountin', 'income'],
  cashOut: ['cashout', 'out', 'moneyout', 'debit', 'amountout', 'expense'],
  fee: ['fee', 'fees', 'charge', 'charges', 'bankfee'],
  // normHeader("Savings +/-") becomes "savings" (punctuation is stripped).
  savingsDelta: ['savings', 'savingsdelta', 'savingsmovement', 'savingschange'],
  sustainabilityDelta: ['sustainability', 'sustainabilitydelta', 'sustainabilitymovement', 'sustainabilitychange'],
  upkeepDelta: ['upkeep', 'upkeepdelta', 'upkeepmovement', 'upkeepchange'],
  savingsBal: ['savingsbal', 'savingsbalance', 'savingsbal.'],
  sustainabilityBal: ['sustainabilitybal', 'sustainabilitybalance', 'sustainabilitybal.'],
  upkeepBal: ['upkeepbal', 'upkeepbalance', 'upkeepbal.'],
  totalCash: ['totalcash', 'cashbalance', 'balance', 'totalbalance'],
};

function normHeader(value) {
  return String(value ?? '').trim().toLowerCase().replace(/[^a-z0-9]+/g, '');
}

function detectColumnMap(headers) {
  const map = {};
  headers.forEach((header, index) => {
    const n = normHeader(header);
    if (!n) return;
    for (const [field, aliases] of Object.entries(HEADER_ALIASES)) {
      if (aliases.includes(n) && map[field] == null) map[field] = index;
    }
  });
  // fallback: positional hints for common workbook shape
  const byIncludes = (needle, used = []) => headers.findIndex((h, i) => !used.includes(i) && normHeader(h).includes(needle));
  if (map.date == null) map.date = headers.findIndex((h) => normHeader(h) === 'date');
  if (map.reference == null) map.reference = byIncludes('ref');
  if (map.description == null) map.description = byIncludes('description');
  if (map.cashIn == null) map.cashIn = byIncludes('cashin');
  if (map.cashOut == null) map.cashOut = byIncludes('cashout');
  if (map.fee == null) map.fee = headers.findIndex((h) => normHeader(h) === 'fee');
  return map;
}

export function parseMoney(value) {
  if (value == null || value === '') return 0;
  if (typeof value === 'number') return Number.isFinite(value) ? roundMoney(value) : 0;
  const raw = String(value).trim();
  if (!raw || raw === '—' || raw === '-') return 0;
  const negative = /^\(.*\)$/.test(raw) || /^-/.test(raw);
  const cleaned = raw.replace(/[(),\s]/g, '').replace(/[^0-9.-]/g, '');
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return 0;
  return roundMoney(negative ? -Math.abs(n) : n);
}

export function parseWorkbookDate(value) {
  if (value == null || value === '') return { iso: '', raw: '', unresolved: true };
  if (value instanceof Date && !Number.isNaN(value.getTime())) {
    const y = value.getFullYear();
    const m = String(value.getMonth() + 1).padStart(2, '0');
    const d = String(value.getDate()).padStart(2, '0');
    return { iso: `${y}-${m}-${d}`, raw: `${d}/${m}/${y}`, unresolved: false };
  }
  if (typeof value === 'number' && Number.isFinite(value)) {
    // Excel serial (best-effort)
    const epoch = new Date(Date.UTC(1899, 11, 30));
    const date = new Date(epoch.getTime() + value * 86400000);
    if (!Number.isNaN(date.getTime())) {
      const y = date.getUTCFullYear();
      const m = String(date.getUTCMonth() + 1).padStart(2, '0');
      const d = String(date.getUTCDate()).padStart(2, '0');
      return { iso: `${y}-${m}-${d}`, raw: String(value), unresolved: false };
    }
  }
  const raw = String(value).trim();
  if (!raw) return { iso: '', raw: '', unresolved: true };
  if (/^tbc$/i.test(raw) || /^-+$/.test(raw) || raw === '—') return { iso: '', raw, unresolved: true };
  let m = raw.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) return { iso: raw, raw, unresolved: false };
  m = raw.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const a = Number(m[1]); const b = Number(m[2]); let y = Number(m[3]);
    if (y < 100) y += 2000;
    // prefer day-first
    let day = a; let month = b;
    if (a <= 12 && b > 12) { day = b; month = a; }
    const iso = `${String(y).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const dt = new Date(`${iso}T00:00:00Z`);
    if (!Number.isNaN(dt.getTime())) return { iso, raw, unresolved: false };
  }
  const dt = new Date(raw);
  if (!Number.isNaN(dt.getTime()) && /20\d{2}/.test(raw)) {
    const y = dt.getFullYear(); const mo = String(dt.getMonth() + 1).padStart(2, '0'); const d = String(dt.getDate()).padStart(2, '0');
    return { iso: `${y}-${mo}-${d}`, raw, unresolved: false };
  }
  return { iso: '', raw, unresolved: true };
}

function isTotalsRow(cells) {
  const joined = cells.map((c) => String(c ?? '').toLowerCase()).join(' ');
  return /\b(total|closing balance|closing)\b/.test(joined);
}

function isEmptyRow(cells) {
  return cells.every((c) => String(c ?? '').trim() === '');
}

function fundNameFromDescription(description) {
  const text = String(description || '').toLowerCase();
  if (/\bsavings\b/.test(text)) return 'Savings';
  if (/\bsustainability\b/.test(text)) return 'Sustainability';
  if (/\bupkeep\b/.test(text)) return 'Upkeep';
  return '';
}

function inferFundsFromDeltas(deltas) {
  const entries = Object.entries(deltas).filter(([, v]) => Math.abs(Number(v) || 0) > 0.0001);
  const positive = entries.filter(([, v]) => Number(v) > 0).map(([k]) => k);
  const negative = entries.filter(([, v]) => Number(v) < 0).map(([k]) => k);
  return { positive, negative, entries };
}

function normalizeRef(ref) {
  const value = normalizeText(ref);
  if (!value || /^tbc$/i.test(value) || value === '—' || value === '-') return '';
  return value;
}

function similarityKey(value) {
  return normalizeText(value).toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function looksLikeDuplicate(a, b) {
  const aRef = normalizeRef(a.reference);
  const bRef = normalizeRef(b.reference);
  if (aRef && bRef && aRef.toLowerCase() === bRef.toLowerCase() && a.amount === b.amount && a.type === b.type) {
    return { level: 'exact', reason: 'Same reference, type, and amount' };
  }
  if (a.date && b.date && a.date === b.date && a.amount === b.amount && a.fee === b.fee && a.type === b.type) {
    const da = similarityKey(a.description);
    const db = similarityKey(b.description);
    if (da && db && (da === db || da.includes(db) || db.includes(da))) {
      return { level: 'probable', reason: 'Same date/amount/fee and similar description' };
    }
  }
  if (aRef && bRef && aRef.toLowerCase() === bRef.toLowerCase() && a.amount === b.amount) {
    return { level: 'probable', reason: 'Same reference and amount' };
  }
  return null;
}

export function parseWorkbookFile(fileData, fileName = '') {
  const workbook = XLSX.read(fileData, { type: 'array', cellDates: true, raw: false });
  const sheetName = workbook.SheetNames[0];
  const sheet = workbook.Sheets[sheetName];
  const rows = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '', raw: false });
  if (!rows.length) return { rows: [], headers: [], sheetName, mapping: {}, issues: [{ level: 'error', message: 'The file is empty.' }] };

  // find header row (first row containing date/description/ref)
  let headerIndex = 0;
  for (let i = 0; i < Math.min(rows.length, 10); i += 1) {
    const cells = (rows[i] || []).map((c) => normHeader(c));
    const score = ['date', 'description', 'ref', 'reference', 'cashin', 'cashout'].filter((k) => cells.some((c) => c.includes(k))).length;
    if (score >= 2) { headerIndex = i; break; }
  }
  const headers = (rows[headerIndex] || []).map((h) => String(h ?? '').trim());
  const mapping = detectColumnMap(headers);
  const issues = [];
  if (mapping.description == null) issues.push({ level: 'warning', message: 'Description column was not detected confidently.' });
  if (mapping.date == null) issues.push({ level: 'warning', message: 'Date column was not detected confidently.' });
  if (mapping.cashIn == null && mapping.cashOut == null) issues.push({ level: 'error', message: 'Could not detect Cash In/Cash Out columns.' });

  const parsed = [];
  for (let i = headerIndex + 1; i < rows.length; i += 1) {
    const row = rows[i] || [];
    if (isEmptyRow(row)) continue;
    if (isTotalsRow(row)) continue;
    const get = (key) => (mapping[key] == null ? '' : row[mapping[key]]);
    const dateInfo = parseWorkbookDate(get('date'));
    const reference = String(get('reference') ?? '').trim();
    const description = String(get('description') ?? '').trim();
    const cashIn = Math.max(0, parseMoney(get('cashIn')));
    const cashOut = Math.max(0, parseMoney(get('cashOut')));
    const fee = Math.max(0, parseMoney(get('fee')));
    const deltas = {
      Savings: parseMoney(get('savingsDelta')),
      Sustainability: parseMoney(get('sustainabilityDelta')),
      Upkeep: parseMoney(get('upkeepDelta')),
    };
    const balances = {
      Savings: mapping.savingsBal == null ? null : parseMoney(get('savingsBal')),
      Sustainability: mapping.sustainabilityBal == null ? null : parseMoney(get('sustainabilityBal')),
      Upkeep: mapping.upkeepBal == null ? null : parseMoney(get('upkeepBal')),
      Total: mapping.totalCash == null ? null : parseMoney(get('totalCash')),
    };

    const isOpening = /opening|unallocated|brought forward/i.test(description) || /^0+$/.test(String(get('row') ?? '').trim());
    const inferred = inferFundsFromDeltas(deltas);
    let type = 'Expense';
    if (cashIn > 0 && cashOut === 0) type = 'Income';
    else if (cashOut > 0 && cashIn === 0) type = 'Expense';
    else if (cashIn === 0 && cashOut === 0 && inferred.entries.length > 0) type = 'Transfer';
    if (isOpening) type = 'Opening balance';

    const fundFromText = fundNameFromDescription(description);
    const fundId = type === 'Expense' ? (fundFromText || inferred.negative[0] || inferred.positive[0] || '') : (type === 'Opening balance' ? (inferred.positive[0] || fundFromText || '') : '');
    const fromFundId = type === 'Transfer' ? (inferred.negative[0] || '') : '';
    const toFundId = type === 'Transfer' ? (inferred.positive[0] || '') : '';
    const amount = type === 'Income' ? cashIn : type === 'Expense' ? cashOut : (Math.abs(inferred.entries[0]?.[1] || 0) || 0);
    const rowId = `row_${i + 1}`;

    parsed.push({
      rowId,
      sourceRowNumber: i + 1,
      date: dateInfo.iso,
      dateRaw: dateInfo.raw || String(get('date') ?? ''),
      dateUnresolved: dateInfo.unresolved,
      reference,
      referenceNormalized: normalizeRef(reference),
      description,
      cashIn, cashOut, fee,
      amount,
      type,
      fundId,
      fromFundId,
      toFundId,
      deltas,
      balances,
      isOpening,
      sourceFileName: fileName,
      raw: row,
    });
  }

  return { rows: parsed, headers, sheetName, mapping, issues };
}

function txDedupKey(row, accountId) {
  const ref = row.referenceNormalized ? row.referenceNormalized.toLowerCase() : '';
  if (!ref) return '';
  return [accountId || '', ref, row.date || '', row.type || '', String(roundMoney(row.amount || 0)), String(roundMoney(row.fee || 0))].join('|');
}

export function analyzeWorkbookRows(rows, { existingTransactions = [], accountId = '', selectedPolicy = null } = {}) {
  const existingKeys = new Set();
  for (const tx of existingTransactions) {
    const ref = normalizeRef(tx.reference || tx.receiptRefs || '');
    if (!ref) continue;
    const key = [tx.accountId || '', ref.toLowerCase(), tx.date || '', tx.type || '', String(roundMoney(Number(tx.baseAmount || 0))), String(roundMoney(Number(tx.feeAmount || 0)))].join('|');
    existingKeys.add(key);
  }

  const seenKeys = new Map();
  let prevBalances = null;
  const result = rows.map((row) => {
    const issues = [];
    const warnings = [];
    const dedupKey = txDedupKey(row, accountId);

    if (row.dateUnresolved) warnings.push(`Date is unresolved (${row.dateRaw || 'missing'}).`);
    if (!row.referenceNormalized) warnings.push('Reference is missing/TBC.');
    if (!row.description) issues.push('Description is missing.');
    if (!row.amount || row.amount <= 0) issues.push('Amount must be greater than zero.');
    if (row.type === 'Expense' && !row.fundId) issues.push('Could not determine expense fund.');
    if (row.type === 'Transfer' && (!row.fromFundId || !row.toFundId || row.fromFundId === row.toFundId)) issues.push('Could not determine transfer funds.');
    if (row.type === 'Income' && selectedPolicy && (selectedPolicy.allocations || []).length) {
      const shares = computeFundShares(row.amount, selectedPolicy.allocations || []);
      for (const share of shares) {
        const actual = roundMoney(row.deltas[share.fundName] || 0);
        if (Math.abs(actual - share.amount) > 0.02) warnings.push(`Allocation mismatch for ${share.fundName}: expected ${share.amount}, file has ${actual}.`);
      }
    }
    if (row.type === 'Expense' && row.fundId) {
      const expectedDelta = -roundMoney((row.amount || 0) + (row.fee || 0));
      const actual = roundMoney(row.deltas[row.fundId] || 0);
      if (Math.abs(actual - expectedDelta) > 0.02) warnings.push(`Expense+fee delta mismatch for ${row.fundId}: expected ${expectedDelta}, file has ${actual}.`);
    }
    if (row.type === 'Transfer') {
      const net = roundMoney((row.deltas.Savings || 0) + (row.deltas.Sustainability || 0) + (row.deltas.Upkeep || 0));
      if (Math.abs(net) > 0.02) warnings.push(`Transfer deltas do not net to zero (${net}).`);
      if ((row.cashIn || 0) !== 0 || (row.cashOut || 0) !== 0 || (row.fee || 0) !== 0) warnings.push('Transfer row should not have cash in/out/fee.');
    }

    // balance verification (if balances present)
    const hasBalances = [row.balances.Savings, row.balances.Sustainability, row.balances.Upkeep, row.balances.Total].some((v) => v != null && !Number.isNaN(v));
    let balanceCheck = null;
    if (hasBalances) {
      const computed = prevBalances ? {
        Savings: roundMoney(prevBalances.Savings + (row.deltas.Savings || 0)),
        Sustainability: roundMoney(prevBalances.Sustainability + (row.deltas.Sustainability || 0)),
        Upkeep: roundMoney(prevBalances.Upkeep + (row.deltas.Upkeep || 0)),
        Total: roundMoney(prevBalances.Total + (row.cashIn || 0) - (row.cashOut || 0) - (row.fee || 0)),
      } : {
        Savings: row.balances.Savings ?? 0,
        Sustainability: row.balances.Sustainability ?? 0,
        Upkeep: row.balances.Upkeep ?? 0,
        Total: row.balances.Total ?? 0,
      };
      const diffs = {};
      for (const key of ['Savings', 'Sustainability', 'Upkeep', 'Total']) {
        const expected = row.balances[key];
        if (expected == null || Number.isNaN(expected)) continue;
        const diff = roundMoney(computed[key] - expected);
        if (Math.abs(diff) > 0.02) diffs[key] = { expected, computed: computed[key], diff };
      }
      balanceCheck = { ok: Object.keys(diffs).length === 0, diffs, computed };
      if (!balanceCheck.ok) warnings.push(`Balance mismatch: ${Object.keys(diffs).join(', ')}.`);
      prevBalances = {
        Savings: row.balances.Savings ?? computed.Savings,
        Sustainability: row.balances.Sustainability ?? computed.Sustainability,
        Upkeep: row.balances.Upkeep ?? computed.Upkeep,
        Total: row.balances.Total ?? computed.Total,
      };
    } else if (prevBalances) {
      prevBalances = {
        Savings: roundMoney(prevBalances.Savings + (row.deltas.Savings || 0)),
        Sustainability: roundMoney(prevBalances.Sustainability + (row.deltas.Sustainability || 0)),
        Upkeep: roundMoney(prevBalances.Upkeep + (row.deltas.Upkeep || 0)),
        Total: roundMoney(prevBalances.Total + (row.cashIn || 0) - (row.cashOut || 0) - (row.fee || 0)),
      };
    }

    let duplicate = null;
    if (dedupKey && existingKeys.has(dedupKey)) {
      duplicate = { level: 'exact', reason: 'Matches an existing imported/recorded transaction (same ref/date/type/amount/fee/account).', source: 'existing' };
    } else if (dedupKey && seenKeys.has(dedupKey)) {
      duplicate = { level: 'exact', reason: `Duplicates row ${seenKeys.get(dedupKey)} in this file.`, source: 'file' };
    } else {
      for (const other of rows) {
        if (other.rowId === row.rowId) break;
        const dup = looksLikeDuplicate(row, other);
        if (dup) { duplicate = { ...dup, source: 'file', otherRow: other.sourceRowNumber }; break; }
      }
    }
    if (dedupKey && !seenKeys.has(dedupKey)) seenKeys.set(dedupKey, row.sourceRowNumber);

    const status = issues.length ? 'error' : duplicate?.level === 'exact' ? 'duplicate' : (warnings.length || duplicate ? 'warning' : 'ready');
    return {
      ...row,
      dedupKey,
      issues,
      warnings,
      duplicate,
      balanceCheck,
      status,
      action: (issues.length || duplicate?.level === 'exact') ? 'skip' : 'import',
    };
  });

  const summary = {
    total: result.length,
    ready: result.filter((r) => r.status === 'ready').length,
    warnings: result.filter((r) => r.status === 'warning').length,
    duplicates: result.filter((r) => r.status === 'duplicate').length,
    errors: result.filter((r) => r.status === 'error').length,
    cashIn: roundMoney(result.reduce((s, r) => s + (r.cashIn || 0), 0)),
    cashOut: roundMoney(result.reduce((s, r) => s + (r.cashOut || 0), 0)),
    fees: roundMoney(result.reduce((s, r) => s + (r.fee || 0), 0)),
  };
  return { rows: result, summary };
}

export function buildImportTransactions(analyzedRows, { accountId, currency = DEFAULT_BASE_CURRENCY, allocationPolicyId = '', allocationPolicyName = '' } = {}) {
  return analyzedRows
    .filter((row) => row.action === 'import')
    .map((row) => ({
      date: row.date || '',
      reference: row.reference || '',
      description: row.description || '',
      type: row.type,
      status: row.dateUnresolved ? 'Draft' : 'Posted',
      currency,
      amount: row.amount,
      feeAmount: row.fee || 0,
      accountId,
      categoryId: '',
      fundId: row.fundId || '',
      fromFundId: row.fromFundId || '',
      toFundId: row.toFundId || '',
      allocationPolicyId: row.type === 'Income' ? allocationPolicyId : '',
      allocationPolicyName: row.type === 'Income' ? allocationPolicyName : '',
      projectId: '',
      leadId: '',
      receiptRefs: row.reference || '',
      notes: row.dateUnresolved ? `Imported from workbook row ${row.sourceRowNumber}; original date: ${row.dateRaw || 'TBC'}` : `Imported from workbook row ${row.sourceRowNumber}`,
      source: 'workbook-import',
      importMeta: {
        sourceRowNumber: row.sourceRowNumber,
        sourceFileName: row.sourceFileName || '',
        originalDate: row.dateRaw || '',
        originalReference: row.reference || '',
        dedupKey: row.dedupKey || '',
      },
    }));
}
