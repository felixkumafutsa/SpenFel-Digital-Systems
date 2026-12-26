import assert from 'node:assert/strict';
import test from 'node:test';
import { isValidFinanceDate, validateTransaction } from '../../src/admin/finance/financeUtils.js';

test('validates calendar dates for reconciliation and backdating', () => {
  assert.equal(isValidFinanceDate('2026-02-28'), true);
  assert.equal(isValidFinanceDate('2024-02-29'), true);
  assert.equal(isValidFinanceDate('2026-02-29'), false);
  assert.equal(isValidFinanceDate('2026-13-01'), false);
  assert.equal(isValidFinanceDate('29/02/2026'), false);
  assert.equal(isValidFinanceDate(''), false);
});

test('transaction validation rejects impossible dates', () => {
  const base = { type: 'Expense', accountId: 'book-1', fundId: 'Upkeep', amount: 100 };
  assert.equal(validateTransaction({ ...base, date: '2026-02-28' }).date, undefined);
  assert.ok(validateTransaction({ ...base, date: '2026-02-30' }).date);
});
