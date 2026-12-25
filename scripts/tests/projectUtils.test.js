import assert from 'node:assert/strict';
import test from 'node:test';
import {
  EMPTY_PROJECT,
  sanitizeProject,
  validateMilestone,
  validateProject,
  validateTask,
} from '../../src/admin/projects/projectUtils.js';

test('does not invent a completion date from the target end date', () => {
  const project = sanitizeProject({
    name: 'Tsogolo Lathu Foundation',
    status: 'Completed',
    targetEndDate: '2026-03-01',
  }, 'user-1');
  assert.equal(project.completedAt, '');

  const withActual = sanitizeProject({
    name: 'Tsogolo Lathu Foundation',
    status: 'Completed',
    targetEndDate: '2026-03-01',
    completedAt: '2026-02-24',
  }, 'user-1');
  assert.equal(withActual.completedAt, '2026-02-24');
});

test('rejects impossible calendar dates', () => {
  assert.ok(validateProject({ ...EMPTY_PROJECT, startDate: '2026-02-30' }).startDate);
  assert.ok(validateProject({ ...EMPTY_PROJECT, completedAt: '2026-02-30' }).completedAt);
  assert.equal(validateProject({ ...EMPTY_PROJECT, startDate: '2026-02-28' }).startDate, undefined);
});

test('validates task and milestone lengths before Firestore writes', () => {
  assert.ok(validateTask({ title: 'a'.repeat(201) }).title);
  assert.ok(validateTask({ title: 'Task', description: 'a'.repeat(4001) }).description);
  assert.ok(validateMilestone({ title: 'a'.repeat(201) }).title);
  assert.ok(validateMilestone({ title: 'Milestone', deliverable: 'a'.repeat(2001) }).deliverable);
  assert.deepEqual(validateTask({ title: 'Task' }), {});
});
