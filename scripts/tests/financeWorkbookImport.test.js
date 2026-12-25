import assert from 'node:assert/strict';
import test from 'node:test';
import * as XLSX from 'xlsx';
import { analyzeWorkbookRows, buildImportTransactions, parseWorkbookFile } from '../../src/admin/finance/financeWorkbookImport.js';

const headers = [
  'Date', 'Ref', 'Description', 'Cash In', 'Cash Out', 'Fee',
  'Savings +/-', 'Sustainability +/-', 'Upkeep +/-',
  'Savings Bal', 'Sustainability Bal', 'Upkeep Bal', 'Total Cash',
];

const rows = [
  headers,
  ['—', '—', 'Opening/unallocated assigned to Upkeep', 0, 0, 0, 0, 0, 5.43, 0, 0, 5.43, 5.43],
  ['02/12/2026', 'DL213G5CI93', 'THUNES income — 10/20/70', 261000, 0, 0, 26100, 52200, 182700, 26100, 52200, 182705.43, 261005.43],
  ['05/12/2026', 'DL573GES88F', 'USD card + SpenFel.com — Savings', 0, 43962.46, 703.4, -44665.86, 0, 0, -18565.86, 52200, 182705.43, 216339.57],
  ['Adjustment', 'ADJ-001', 'Sustainability → Savings to cover shortfall', 0, 0, 0, 4335.06, -4335.06, 0, -14230.8, 47864.94, 182705.43, 216339.57],
  ['Total / Closing Balance', '', '', 261000, 43962.46, 703.4, -14230.8, 47864.94, 182705.43, -14230.8, 47864.94, 182705.43, 216339.57],
];

function makeWorkbook(worksheetRows) {
  const workbook = XLSX.utils.book_new();
  const sheet = XLSX.utils.aoa_to_sheet(worksheetRows);
  XLSX.utils.book_append_sheet(workbook, sheet, 'Cashbook');
  return XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });
}

test('parses workbook shape, consolidates rows, and maps transaction types', () => {
  const parsed = parseWorkbookFile(makeWorkbook(rows), 'books.xlsx');
  assert.equal(parsed.rows.length, 4);
  assert.deepEqual(parsed.rows.map((r) => r.type), ['Opening balance', 'Income', 'Expense', 'Transfer']);
  assert.equal(parsed.rows[1].date, '2026-12-02');
  assert.equal(parsed.rows[2].fundId, 'Savings');
  assert.equal(parsed.rows[3].fromFundId, 'Sustainability');
  assert.equal(parsed.rows[3].toFundId, 'Savings');
});

test('smart checks reconcile balances and flag unresolved TBC refs/dates', () => {
  const parsed = parseWorkbookFile(makeWorkbook(rows), 'books.xlsx');
  const analysis = analyzeWorkbookRows(parsed.rows, { existingTransactions: [], accountId: 'acc1', selectedPolicy: { allocations: [{ name: 'Savings', percent: 10 }, { name: 'Sustainability', percent: 20 }, { name: 'Upkeep', percent: 70 }] } });
  assert.equal(analysis.summary.errors, 0);
  for (const row of analysis.rows) {
    assert.equal(row.balanceCheck?.ok, true, `balance mismatch on row ${row.sourceRowNumber}`);
  }
  assert.equal(analysis.rows[0].warnings.some((w) => /Reference is missing\/TBC/.test(w)), true);
});

test('detects duplicates within a file and skips them by default', () => {
  const duplicated = [...rows.slice(0, 3), rows[2], ...rows.slice(3)];
  const parsed = parseWorkbookFile(makeWorkbook(duplicated), 'dupes.xlsx');
  const analysis = analyzeWorkbookRows(parsed.rows, { existingTransactions: [], accountId: 'acc1' });
  assert.ok(analysis.rows.some((r) => r.duplicate?.level === 'exact' || r.duplicate?.level === 'probable'));
  assert.equal(analysis.rows.some((r) => r.action === 'skip'), true);
});

test('builds import payloads only for selected rows', () => {
  const parsed = parseWorkbookFile(makeWorkbook(rows), 'books.xlsx');
  const policy = { id: 'policy1', name: '10/20/70', allocations: [{ name: 'Savings', percent: 10 }, { name: 'Sustainability', percent: 20 }, { name: 'Upkeep', percent: 70 }] };
  const analysis = analyzeWorkbookRows(parsed.rows, { existingTransactions: [], accountId: 'acc1', selectedPolicy: policy });
  const imports = buildImportTransactions(analysis.rows, { accountId: 'acc1', allocationPolicyId: 'policy1', allocationPolicyName: '10/20/70' });
  assert.equal(imports.length, analysis.summary.ready + analysis.summary.warnings);
  assert.equal(imports[0].source, 'workbook-import');
  assert.equal(imports[1].allocationPolicyId, 'policy1');
  assert.match(imports[1].importKey, /^[a-f0-9]{8}$/);
  const repeated = buildImportTransactions(analysis.rows, { accountId: 'acc1', allocationPolicyId: 'policy1', allocationPolicyName: '10/20/70' });
  assert.deepEqual(repeated.map((row) => row.importKey), imports.map((row) => row.importKey));
});

test('selects the cashbook sheet and header row, preserving real row numbers', () => {
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Finance notes'],
    ['Ask client for confirmed opening balances'],
  ]), 'Notes');
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.aoa_to_sheet([
    ['Cashbook 2026'],
    [''],
    headers,
    rows[1],
    ['', '', '', '', '', '', '', '', '', '', '', '', ''],
    rows[2],
    rows[5],
  ]), 'Cashbook');
  const buffer = XLSX.write(workbook, { type: 'array', bookType: 'xlsx' });

  const parsed = parseWorkbookFile(buffer, 'books.xlsx');
  assert.equal(parsed.sheetName, 'Cashbook');
  assert.equal(parsed.headerRowNumber, 3);
  assert.deepEqual(parsed.rows.map((row) => row.sourceRowNumber), [4, 6]);
});

test('flags income rows without an allocation policy or fee fund', () => {
  const parsed = parseWorkbookFile(makeWorkbook(rows), 'books.xlsx');
  const policy = { id: 'policy1', name: '10/20/70', allocations: [{ name: 'Savings', percent: 10 }, { name: 'Sustainability', percent: 20 }, { name: 'Upkeep', percent: 70 }] };
  const noPolicy = analyzeWorkbookRows(parsed.rows, { existingTransactions: [], accountId: 'acc1' });
  const income = noPolicy.rows.find((row) => row.type === 'Income');
  assert.ok(income.issues.some((issue) => /allocation policy/i.test(issue)));

  const incomeWithFee = { ...income, fee: 20 };
  const noFeeFund = analyzeWorkbookRows([incomeWithFee], { existingTransactions: [], accountId: 'acc1', selectedPolicy: policy });
  assert.ok(noFeeFund.rows[0].issues.some((issue) => /fee fund/i.test(issue)));

  const funded = analyzeWorkbookRows([incomeWithFee], { existingTransactions: [], accountId: 'acc1', selectedPolicy: policy, feeFundId: 'Savings' });
  assert.equal(funded.rows[0].issues.some((issue) => /fee fund/i.test(issue)), false);
});
