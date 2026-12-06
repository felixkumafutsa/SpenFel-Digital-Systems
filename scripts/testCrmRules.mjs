import assert from 'node:assert/strict';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  updateDoc,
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
import { EMPTY_LEAD, sanitizeLead } from '../src/admin/crm/crmUtils.js';

const results = [];
let adminUid = '';
let adminContext = null;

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

async function main() {
  await ensureEmulators();

  adminUid = await ensureAuthUser(ADMIN_EMAIL, ADMIN_PASSWORD);
  await setAdminGrant(adminUid);
  const nonAdminUid = await ensureAuthUser(NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);
  await deleteAdminGrant(nonAdminUid);

  adminContext = initEmulatorApp('crm-rules-admin');
  const nonAdminContext = initEmulatorApp('crm-rules-non-admin');
  const { auth, db } = adminContext;
  await signInWithEmailAndPassword(auth, ADMIN_EMAIL, ADMIN_PASSWORD);
  await signInWithEmailAndPassword(nonAdminContext.auth, NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);

  const runId = `rules${Date.now().toString(36).slice(-6)}`;
  const createdLeadIds = [];
  const createdActivityIds = [];

  try {
    await test('admin can create, read, and update a lead', async () => {
      const payload = sanitizeLead({
        ...EMPTY_LEAD,
        organisationName: `Rules Test ${runId}`,
        email: `rules-${runId}@example.com`,
        phone: '+265 999 000 111',
        productService: 'CRM',
        status: 'New',
        priority: 'High',
        leadSource: 'Website',
        nextAction: 'Initial call',
        nextFollowUpDate: '2026-06-20',
      }, adminUid);

      const ref = await addDoc(collection(db, 'crmLeads'), {
        ...payload,
        archived: false,
        archivedAt: null,
        archivedBy: null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: adminUid,
      });
      createdLeadIds.push(ref.id);

      const created = await getDoc(ref);
      assert.equal(created.exists(), true);
      assert.equal(created.data().organisationName, `Rules Test ${runId}`);
      assert.ok(Array.isArray(created.data().searchTokens));

      await updateDoc(ref, {
        nextAction: 'Updated call',
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      const updated = await getDoc(ref);
      assert.equal(updated.data().nextAction, 'Updated call');
    });

    await test('admin can create and read an activity', async () => {
      const ref = await addDoc(collection(db, 'crmActivities'), {
        leadId: createdLeadIds[0],
        activityType: 'Note',
        subject: 'Rules test note',
        description: 'Created by the rules test.',
        activityDate: new Date().toISOString(),
        createdAt: serverTimestamp(),
        createdBy: adminUid,
      });
      createdActivityIds.push(ref.id);

      const snapshot = await getDocs(query(
        collection(db, 'crmActivities'),
        where('leadId', '==', createdLeadIds[0]),
      ));
      assert.ok(snapshot.docs.some((item) => item.id === ref.id));
    });

    await test('archive records metadata and restore clears it', async () => {
      const ref = doc(db, 'crmLeads', createdLeadIds[0]);
      await updateDoc(ref, {
        archived: true,
        archivedAt: serverTimestamp(),
        archivedBy: adminUid,
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      const archived = await getDoc(ref);
      assert.equal(archived.data().archived, true);
      assert.equal(archived.data().archivedBy, adminUid);
      assert.ok(archived.data().archivedAt?.toDate);

      await updateDoc(ref, {
        archived: false,
        archivedAt: null,
        archivedBy: null,
        updatedAt: serverTimestamp(),
        updatedBy: adminUid,
      });
      const restored = await getDoc(ref);
      assert.equal(restored.data().archived, false);
      assert.equal(restored.data().archivedAt, null);
      assert.equal(restored.data().archivedBy, null);
    });

    await test('non-admin users cannot read or write CRM data', async () => {
      await expectDenied('non-admin read leads', () => getDocs(collection(nonAdminContext.db, 'crmLeads')));
      await expectDenied('non-admin create lead', () => addDoc(collection(nonAdminContext.db, 'crmLeads'), {
        organisationName: 'Denied',
        archived: false,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      }));
      await expectDenied('non-admin read activities', () => getDocs(collection(nonAdminContext.db, 'crmActivities')));
      await expectDenied('non-admin create activity', () => addDoc(collection(nonAdminContext.db, 'crmActivities'), {
        leadId: createdLeadIds[0],
        activityType: 'Note',
        subject: 'Denied',
        description: '',
        activityDate: new Date().toISOString(),
        createdAt: serverTimestamp(),
      }));
    });

    await test('unauthenticated users cannot read leads', async () => {
      const anonymousContext = initEmulatorApp('crm-rules-anonymous');
      try {
        await expectDenied('anonymous read leads', () => getDocs(collection(anonymousContext.db, 'crmLeads')));
        await expectDenied('anonymous read activities', () => getDocs(collection(anonymousContext.db, 'crmActivities')));
      } finally {
        await deleteApp(anonymousContext.app);
      }
    });
  } finally {
    for (const leadId of createdLeadIds) {
      try {
        const activities = await getDocs(query(
          collection(db, 'crmActivities'),
          where('leadId', '==', leadId),
        ));
        for (const activity of activities.docs) {
          await deleteDocument('crmActivities', activity.id);
        }
        await deleteDocument('crmLeads', leadId);
      } catch (error) {
        console.warn(`Rules test cleanup warning for lead ${leadId}: ${error.message}`);
      }
    }
    await deleteApp(nonAdminContext.app);
    await deleteApp(adminContext.app);
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error('\nRules test suite failed to run:', error.stack || error.message);
  process.exit(1);
});
