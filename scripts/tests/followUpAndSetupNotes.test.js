import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildFollowUpPayload,
  describeFollowUpChange,
  hasFollowUpChange,
} from '../../src/admin/crm/crmFollowUpUtils.js';
import {
  allocationTotal,
  getFinanceReadiness,
  getTsogoloReadiness,
} from '../../src/admin/finance/financeSetupNotes.js';

test('follow-up payload normalizes action, date, and notes', () => {
  const payload = buildFollowUpPayload({
    nextAction: '  Call client  ',
    nextFollowUpDate: '2026-12-24',
    generalNotes: '  Agreed scope  ',
  });
  assert.deepEqual(payload, {
    nextAction: 'Call client',
    nextFollowUpDate: '2026-12-24',
    generalNotes: 'Agreed scope',
  });
  assert.equal(buildFollowUpPayload({ nextFollowUpDate: 'tomorrow' }).nextFollowUpDate, '');
  assert.equal(buildFollowUpPayload({ nextFollowUpDate: '2026-02-30' }).nextFollowUpDate, '');
});

test('follow-up activity detects and describes note-only changes', () => {
  const before = { nextAction: 'Send quote', nextFollowUpDate: '2026-12-21', generalNotes: 'Old note' };
  const after = { ...before, generalNotes: 'New note' };
  assert.equal(hasFollowUpChange(before, after), true);
  assert.match(describeFollowUpChange(before, after), /Notes: New note/);
  assert.equal(hasFollowUpChange(before, { ...before }), false);
});

test('finance readiness checks accounts, funds, and allocation policy', () => {
  const policy = { name: 'Default', active: true, allocations: [{ percent: 10 }, { percent: 20 }, { percent: 70 }] };
  const readiness = getFinanceReadiness({
    accounts: [{ openingBalance: 1000, openingDate: '2026-01-01' }],
    funds: [{ name: 'Savings' }, { name: 'Sustainability' }, { name: 'Upkeep' }],
    policies: [policy],
  });
  assert.equal(allocationTotal(policy), 100);
  assert.ok(readiness.every((item) => item.done));
  assert.equal(getFinanceReadiness({}).every((item) => item.done), false);
});

test('Tsogolo readiness never invents missing details', () => {
  const missing = getTsogoloReadiness([]);
  assert.equal(missing.exists, false);
  assert.ok(missing.missing.includes('Owner'));
  assert.ok(missing.missing.includes('Milestones') === false);
  assert.match(missing.note, /from the client/);

  const partial = getTsogoloReadiness([{ name: 'Tsogolo Lathu Foundation', clientName: 'Tsogolo Lathu Foundation' }]);
  assert.equal(partial.exists, true);
  assert.ok(partial.missing.length > 0);
  assert.match(partial.note, /Do not invent/);
});
