import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildCorrectionSummary,
  buildMonthlySeries,
  buildProjectCosts,
  buildReversalEntries,
  isPostedFinanceStatus,
} from '../../src/admin/finance/financeCorrectionUtils.js';
import { validateTransaction } from '../../src/admin/finance/financeUtils.js';

test('reversal entries mirror directions and keep amounts', () => {
  const entries = [
    { fundName: 'Savings', direction: 'in', amount: 100, memo: 'Income allocation 10%' },
    { fundName: 'Upkeep', direction: 'out', amount: 40, memo: 'Fee' },
  ];
  const reversal = buildReversalEntries(entries, { reference: 'TX-1', description: 'Workshop' });
  assert.deepEqual(reversal.map((e) => e.direction), ['out', 'in']);
  assert.deepEqual(reversal.map((e) => e.amount), [100, 40]);
  assert.match(reversal[0].memo, /Reversal of TX-1/);
});

test('monthly series ignores drafts/voids and groups by month', () => {
  const now = new Date(2026, 11, 18);
  const transactions = [
    { date: '2026-12-02', status: 'Posted', type: 'Income', baseAmount: 1000, feeAmount: 0 },
    { date: '2026-12-05', status: 'Reconciled', type: 'Expense', baseAmount: 200, feeAmount: 10 },
    { date: '2026-11-20', status: 'Posted', type: 'Income', baseAmount: 500, feeAmount: 0 },
    { date: '2026-12-06', status: 'Draft', type: 'Income', baseAmount: 9999, feeAmount: 0 },
    { date: '2026-12-07', status: 'Void', type: 'Income', baseAmount: 8888, feeAmount: 0 },
  ];
  const series = buildMonthlySeries(transactions, { months: 2, now });
  assert.deepEqual(series.map((m) => m.key), ['2026-11', '2026-12']);
  assert.equal(series[1].in, 1000);
  assert.equal(series[1].out, 200);
  assert.equal(series[1].fees, 10);
  assert.equal(series[1].net, 790);
});

test('project costs count only posted expenses and adjustments, with fees', () => {
  const transactions = [
    { projectId: 'p1', status: 'Posted', type: 'Expense', baseAmount: 300, feeAmount: 5 },
    { projectId: 'p1', status: 'Posted', type: 'Adjustment', baseAmount: 50, feeAmount: 0 },
    { projectId: 'p1', status: 'Posted', type: 'Income', baseAmount: 900, feeAmount: 0 },
    { projectId: 'p1', status: 'Draft', type: 'Expense', baseAmount: 700, feeAmount: 0 },
    { projectId: 'p2', status: 'Posted', type: 'Expense', baseAmount: 400, feeAmount: 0 },
  ];
  const costs = buildProjectCosts(transactions, 'p1');
  assert.equal(costs.actual, 355);
  assert.equal(costs.costCount, 2);
  assert.equal(costs.transactionCount, 3);
});

test('correction summary reports original net effect', () => {
  const original = { id: 'tx1', reference: 'REF', type: 'Income', baseAmount: 1000, feeAmount: 20, description: 'Income' };
  const entries = [
    { fundName: 'Savings', direction: 'in', amount: 100 },
    { fundName: 'Upkeep', direction: 'in', amount: 900 },
    { fundName: 'Upkeep', direction: 'out', amount: 20 },
  ];
  const summary = buildCorrectionSummary(original, entries);
  assert.equal(summary.amount, 1000);
  assert.equal(summary.net, 980);
  assert.equal(isPostedFinanceStatus('Reconciled'), true);
  assert.equal(isPostedFinanceStatus('Void'), false);
});

test('income fees require an explicit funding source', () => {
  const values = {
    date: '2026-12-21',
    type: 'Income',
    accountId: 'account-1',
    amount: '1000',
    allocationPolicyId: 'policy-1',
    feeAmount: '20',
  };
  assert.equal(validateTransaction(values).feeFundId, 'Select the fund to deduct the income fee from.');
  assert.equal(validateTransaction({ ...values, feeFundId: 'Savings' }).feeFundId, undefined);
});
