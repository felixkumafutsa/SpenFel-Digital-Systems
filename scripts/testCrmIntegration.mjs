import assert from 'node:assert/strict';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  collection,
  getDocs,
  query,
  where,
} from 'firebase/firestore';
import {
  ADMIN_EMAIL,
  ADMIN_PASSWORD,
  NON_ADMIN_EMAIL,
  NON_ADMIN_PASSWORD,
  deleteAdminGrant,
  deleteDocument,
  ensureAuthUser,
  ensureEmulators,
  initEmulatorApp,
  isPermissionDenied,
  setAdminGrant,
} from './crmEmulatorHelpers.mjs';
import {
  addDaysToDateInput,
  toDateInputValue,
} from '../src/admin/crm/crmUtils.js';
import {
  archiveLead,
  createLead,
  fetchBoardLeads,
  fetchFollowUpBuckets,
  fetchLeadsPage,
  findDuplicateKeyMatches,
  getDashboardMetrics,
  getLead,
  importLeads,
  setCrmDb,
  setLeadPriority,
  setLeadStatus,
  updateLead,
  updateLeadFollowUp,
} from '../src/admin/crm/crmService.js';

const results = [];
let adminUid = '';
let adminContext = null;
let nonAdminContext = null;
const createdLeadIds = [];

async function test(name, fn) {
  try {
    await fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}`);
  } catch (error) {
    results.push({ name, ok: false, error });
    console.error(`FAIL  ${name}\n      ${error.stack || error.message}`);
  }
}

async function expectDenied(label, fn) {
  try {
    await fn();
  } catch (error) {
    assert.ok(
      isPermissionDenied(error),
      `${label}: expected permission-denied, received ${error.code || error.message}`,
    );
    return;
  }
  assert.fail(`${label}: expected permission-denied, but the operation succeeded`);
}

function uniqueMarker() {
  return `it${Date.now().toString(36).slice(-7)}`;
}

async function collectActivities(leadId) {
  const snapshot = await getDocs(query(
    collection(adminContext.db, 'crmActivities'),
    where('leadId', '==', leadId),
  ));
  return snapshot.docs.map((item) => ({ id: item.id, ...item.data() }));
}

async function cleanup() {
  for (const leadId of createdLeadIds) {
    try {
      const activities = await collectActivities(leadId);
      for (const activity of activities) {
        await deleteDocument('crmActivities', activity.id);
      }
      await deleteDocument('crmLeads', leadId);
    } catch (error) {
      console.warn(`Cleanup warning for lead ${leadId}: ${error.message}`);
    }
  }
}

async function main() {
  await ensureEmulators();

  adminUid = await ensureAuthUser(ADMIN_EMAIL, ADMIN_PASSWORD);
  await setAdminGrant(adminUid);
  const nonAdminUid = await ensureAuthUser(NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);
  await deleteAdminGrant(nonAdminUid);

  adminContext = initEmulatorApp('crm-integration-admin');
  nonAdminContext = initEmulatorApp('crm-integration-non-admin');
  await signInWithEmailAndPassword(adminContext.auth, ADMIN_EMAIL, ADMIN_PASSWORD);
  await signInWithEmailAndPassword(nonAdminContext.auth, NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);
  setCrmDb(adminContext.db);

  const marker = uniqueMarker();
  const today = toDateInputValue(new Date());

  async function addLead(overrides) {
    const id = await createLead({
      organisationName: `${marker} Lead`,
      email: `${marker}@example.com`,
      productService: 'CRM',
      status: 'New',
      priority: 'Medium',
      leadSource: 'Website',
      nextAction: '',
      nextFollowUpDate: '',
      ...overrides,
    }, adminUid);
    createdLeadIds.push(id);
    return id;
  }

  try {
    await test('createLead stores search tokens, dedupe keys, and archive metadata', async () => {
      const id = await addLead({ organisationName: `${marker} Alpha`, email: `${marker}.alpha@example.com` });
      const lead = await getLead(id);
      assert.ok(lead);
      assert.equal(lead.organisationName, `${marker} Alpha`);
      assert.equal(lead.archived, false);
      assert.equal(lead.archivedAt, null);
      assert.equal(lead.archivedBy, null);
      assert.ok(Array.isArray(lead.searchTokens) && lead.searchTokens.length > 0);
      assert.ok(lead.dedupeKeys.includes(`email:${marker}.alpha@example.com`));
      assert.ok(lead.createdAt?.toDate);
    });

    await test('updateLead persists edits and records follow-up history', async () => {
      const id = await addLead({ nextAction: 'Initial call', nextFollowUpDate: today });
      const before = await getLead(id);
      await updateLead(id, {
        ...before,
        nextAction: 'Updated call',
        nextFollowUpDate: addDaysToDateInput(today, 2),
      }, adminUid, before);
      const after = await getLead(id);
      assert.equal(after.nextAction, 'Updated call');
      assert.equal(after.nextFollowUpDate, addDaysToDateInput(today, 2));
      const activities = await collectActivities(id);
      assert.ok(activities.some((activity) => (
        activity.activityType === 'Follow-up'
        && activity.subject === 'Follow-up updated'
        && activity.description.includes('Next action: Updated call')
      )));
      // Follow-up-only edits get one engagement activity, not a duplicate generic update.
      assert.equal(activities.some((activity) => activity.subject === 'Lead updated' && /Next action:/.test(activity.description)), false);
    });

    await test('updateLeadFollowUp updates the next action and records history', async () => {
      const id = await addLead();
      const before = await getLead(id);
      await updateLeadFollowUp(id, {
        nextAction: 'Send revised proposal',
        nextFollowUpDate: addDaysToDateInput(today, 5),
      }, adminUid, before);
      const after = await getLead(id);
      assert.equal(after.nextAction, 'Send revised proposal');
      assert.equal(after.nextFollowUpDate, addDaysToDateInput(today, 5));
      const activities = await collectActivities(id);
      assert.ok(activities.some((activity) => activity.activityType === 'Follow-up'));
    });

    await test('setLeadStatus records and clears the loss reason', async () => {
      const id = await addLead();
      await setLeadStatus(id, 'Lost', adminUid, { lossReason: 'Budget frozen', previousStatus: 'New' });
      assert.equal((await getLead(id)).lossReason, 'Budget frozen');
      await setLeadStatus(id, 'Contacted', adminUid, { previousStatus: 'Lost' });
      assert.equal((await getLead(id)).lossReason, '');
      const activities = await collectActivities(id);
      assert.ok(activities.some((activity) => activity.subject === 'Status changed' && activity.description.includes('New → Lost')));
      assert.ok(activities.some((activity) => activity.subject === 'Status changed' && activity.description.includes('Loss reason: Budget frozen')));
    });

    await test('setLeadPriority updates the priority inline', async () => {
      const id = await addLead();
      await setLeadPriority(id, 'High', adminUid, 'Medium');
      const after = await getLead(id);
      assert.equal(after.priority, 'High');
      assert.equal(after.updatedBy, adminUid);
      assert.ok((await collectActivities(id)).some((activity) => activity.subject === 'Priority changed' && activity.description === 'Medium → High'));
    });

    await test('archive stores audit metadata and restore clears it', async () => {
      const id = await addLead({ organisationName: `${marker} Archive` });
      await archiveLead(id, adminUid, true);
      const archived = await getLead(id);
      assert.equal(archived.archived, true);
      assert.equal(archived.archivedBy, adminUid);
      assert.ok(archived.archivedAt?.toDate);
      assert.ok((await collectActivities(id)).some((activity) => activity.subject === 'Lead archived'));

      const activePage = await fetchLeadsPage({ search: marker, pageSize: 50 });
      assert.ok(!activePage.leads.some((lead) => lead.id === id));

      const archivedPage = await fetchLeadsPage({ archived: 'archived', search: marker, pageSize: 50 });
      assert.ok(archivedPage.leads.some((lead) => lead.id === id));

      await archiveLead(id, adminUid, false);
      const restored = await getLead(id);
      assert.equal(restored.archived, false);
      assert.equal(restored.archivedAt, null);
      assert.equal(restored.archivedBy, null);
      assert.ok((await collectActivities(id)).some((activity) => activity.subject === 'Lead restored'));
    });

    await test('server pagination returns every matching lead exactly once', async () => {
      const pageMarker = `${uniqueMarker()}pg`;
      const ids = new Set();
      for (let index = 0; index < 5; index += 1) {
        ids.add(await addLead({
          organisationName: `${pageMarker} Company ${index + 1}`,
          email: `${pageMarker}.${index + 1}@example.com`,
          updatedAt: null,
        }));
      }

      const seen = [];
      let cursor = null;
      let hasMore = true;
      let pages = 0;
      while (hasMore && pages < 10) {
        const page = await fetchLeadsPage({ search: pageMarker, pageSize: 2, cursor });
        seen.push(...page.leads.map((lead) => lead.id));
        cursor = page.cursor;
        hasMore = page.hasMore;
        pages += 1;
      }
      assert.equal(seen.length, 5);
      assert.equal(new Set(seen).size, 5);
      ids.forEach((id) => assert.ok(seen.includes(id)));
      assert.equal(pages, 3);
    });

    await test('filters combine with search and status without breaking pagination', async () => {
      const filterMarker = `${uniqueMarker()}fl`;
      const high = await addLead({ organisationName: `${filterMarker} High Co`, email: `${filterMarker}.high@example.com`, priority: 'High', status: 'Contacted' });
      const low = await addLead({ organisationName: `${filterMarker} Low Co`, email: `${filterMarker}.low@example.com`, priority: 'Low', status: 'Contacted' });
      const otherStatus = await addLead({ organisationName: `${filterMarker} Other Co`, email: `${filterMarker}.other@example.com`, priority: 'High', status: 'New' });

      const highOnly = await fetchLeadsPage({
        search: filterMarker,
        filters: { status: 'Contacted', priority: 'High' },
        pageSize: 10,
      });
      assert.deepEqual(highOnly.leads.map((lead) => lead.id), [high]);

      const contacted = await fetchLeadsPage({
        search: filterMarker,
        filters: { status: 'Contacted' },
        pageSize: 10,
      });
      assert.deepEqual(contacted.leads.map((lead) => lead.id).sort(), [high, low].sort());
      assert.ok(!contacted.leads.some((lead) => lead.id === otherStatus));
    });

    await test('board view is bounded per pipeline column', async () => {
      const board = await fetchBoardLeads({ search: marker, perColumn: 2 });
      assert.ok(board.New.length <= 2);
      assert.ok(board.Contacted.length <= 2);
      assert.ok(Object.keys(board).length >= 7);
    });

    await test('follow-up buckets classify overdue, today, and upcoming leads', async () => {
      const followMarker = `${uniqueMarker()}fu`;
      const overdueId = await addLead({ organisationName: `${followMarker} Overdue`, email: `${followMarker}.overdue@example.com`, nextFollowUpDate: addDaysToDateInput(today, -2) });
      const todayId = await addLead({ organisationName: `${followMarker} Today`, email: `${followMarker}.today@example.com`, nextFollowUpDate: today });
      const upcomingId = await addLead({ organisationName: `${followMarker} Upcoming`, email: `${followMarker}.upcoming@example.com`, nextFollowUpDate: addDaysToDateInput(today, 3) });

      const buckets = await fetchFollowUpBuckets({ perBucket: 100 });
      assert.ok(buckets.overdue.some((lead) => lead.id === overdueId));
      assert.ok(buckets.today.some((lead) => lead.id === todayId));
      assert.ok(buckets.upcoming.some((lead) => lead.id === upcomingId));
      assert.equal(buckets.horizon, addDaysToDateInput(today, 14));

      const pastHorizon = await addLead({
        organisationName: `${followMarker} Later`,
        email: `${followMarker}.later@example.com`,
        nextFollowUpDate: addDaysToDateInput(today, 40),
      });
      const refreshed = await fetchFollowUpBuckets({ perBucket: 100 });
      assert.ok(!refreshed.upcoming.some((lead) => lead.id === pastHorizon));
    });

    await test('dashboard metrics scale with new leads', async () => {
      const before = await getDashboardMetrics();
      await addLead({
        organisationName: `${marker} Dashboard`,
        email: `${marker}.dashboard@example.com`,
        status: 'New',
      });
      const after = await getDashboardMetrics();
      assert.equal(after.total, before.total + 1);
      assert.equal(after.byStatus.New, before.byStatus.New + 1);
      assert.ok(after.recent.length <= 8);
      assert.ok(after.recent.some((lead) => lead.organisationName === `${marker} Dashboard`));
    });

    await test('duplicate lookup finds active leads and ignores archived ones', async () => {
      const duplicateMarker = `${uniqueMarker()}dup`;
      const id = await addLead({
        organisationName: `${duplicateMarker} Existing`,
        email: `${duplicateMarker}@example.com`,
        phone: '+265 999 777 888',
      });

      const matches = await findDuplicateKeyMatches([{
        organisationName: `${duplicateMarker} Existing`,
        email: `${duplicateMarker}@example.com`,
        phone: '+265 999 777 888',
      }]);
      const flattened = Array.from(matches.values()).flat();
      assert.ok(flattened.some((lead) => lead.id === id));

      await archiveLead(id, adminUid, true);
      const archivedMatches = await findDuplicateKeyMatches([{
        organisationName: `${duplicateMarker} Existing`,
        email: `${duplicateMarker}@example.com`,
        phone: '+265 999 777 888',
      }]);
      const archivedFlattened = Array.from(archivedMatches.values()).flat();
      assert.ok(!archivedFlattened.some((lead) => lead.id === id));
    });

    await test('import creates only new records and never overwrites existing leads', async () => {
      const importMarker = `${uniqueMarker()}imp`;
      const existingId = await addLead({
        organisationName: `${importMarker} Existing`,
        email: `${importMarker}.existing@example.com`,
      });
      const before = await getLead(existingId);

      const records = [
        {
          organisationName: `${importMarker} Imported One`,
          email: `${importMarker}.one@example.com`,
          status: 'New',
          priority: 'High',
          leadSource: 'Referral',
        },
        {
          organisationName: `${importMarker} Imported Two`,
          email: `${importMarker}.two@example.com`,
          status: 'Contacted',
          priority: 'Medium',
          leadSource: 'Website',
        },
      ];

      const imported = await importLeads(records, adminUid);
      assert.equal(imported.total, 2);
      assert.equal(imported.imported, 2);
      assert.equal(imported.failed, 0);

      const page = await fetchLeadsPage({ search: importMarker, pageSize: 20 });
      const names = page.leads.map((lead) => lead.organisationName);
      assert.ok(names.includes(`${importMarker} Imported One`));
      assert.ok(names.includes(`${importMarker} Imported Two`));
      page.leads.forEach((lead) => createdLeadIds.push(lead.id));

      const unchanged = await getLead(existingId);
      assert.equal(unchanged.organisationName, before.organisationName);
      assert.equal(unchanged.updatedAt?.toMillis(), before.updatedAt?.toMillis());
    });

    await test('non-admin users cannot read CRM collections', async () => {
      setCrmDb(nonAdminContext.db);
      try {
        await expectDenied('non-admin read leads', () => getDocs(collection(nonAdminContext.db, 'crmLeads')));
        await expectDenied('non-admin read activities', () => getDocs(collection(nonAdminContext.db, 'crmActivities')));
      } finally {
        setCrmDb(adminContext.db);
      }
    });
  } finally {
    await cleanup();
    await deleteApp(nonAdminContext.app);
    await deleteApp(adminContext.app);
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    console.error('\nIntegration test suite failed to run:', error.stack || error.message);
    process.exit(1);
  });
