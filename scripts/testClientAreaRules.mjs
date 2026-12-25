import assert from 'node:assert/strict';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { addDoc, collection, deleteDoc, getDoc, getDocs, serverTimestamp, updateDoc, doc } from 'firebase/firestore';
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
import { STARTER_CATALOGUE } from '../src/admin/clients/clientConstants.js';
import { importStarterCatalogue, setClientAreaDb } from '../src/admin/clients/clientAreaService.js';

const results = [];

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
    assert.ok(isPermissionDenied(error), `${label}: expected permission-denied, received ${error.code || error.message}`);
    return;
  }
  assert.fail(`${label}: expected permission-denied, but the operation succeeded`);
}

function accountPayload(overrides = {}) {
  return {
    name: 'Tsogolo Lathu Foundation',
    clientType: 'NGO',
    status: 'Active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function servicePayload(clientId, overrides = {}) {
  return {
    clientId,
    serviceName: 'example.org hosting',
    serviceLine: 'infrastructure',
    category: 'Hosting',
    billingType: 'Recurring',
    billingCycle: 'Annual',
    amount: 180000,
    currency: 'MWK',
    startDate: '2026-12-25',
    expiryDate: '2027-12-25',
    status: 'Active',
    autoRenew: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function cataloguePayload(overrides = {}) {
  return {
    name: 'Annual domain renewal',
    serviceLine: 'infrastructure',
    category: 'Domain',
    billingType: 'Recurring',
    billingCycle: 'Annual',
    defaultAmount: 45000,
    currency: 'MWK',
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

async function main() {
  await ensureEmulators();

  const adminUid = await ensureAuthUser(ADMIN_EMAIL, ADMIN_PASSWORD);
  await setAdminGrant(adminUid);
  const nonAdminUid = await ensureAuthUser(NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);
  await deleteAdminGrant(nonAdminUid);

  const adminContext = initEmulatorApp('client-area-rules-admin');
  const nonAdminContext = initEmulatorApp('client-area-rules-non-admin');
  await signInWithEmailAndPassword(adminContext.auth, ADMIN_EMAIL, ADMIN_PASSWORD);
  await signInWithEmailAndPassword(nonAdminContext.auth, NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);

  const created = { clientAccounts: [], clientServices: [], clientServiceCatalogue: [] };
  const track = (collectionName, ref) => { created[collectionName].push(ref.id); return ref; };

  try {
    await test('admin can create and update a client account', async () => {
      const ref = track('clientAccounts', await addDoc(collection(adminContext.db, 'clientAccounts'), accountPayload()));
      await updateDoc(ref, { status: 'Onboarding', updatedAt: serverTimestamp() });
      const snap = await getDoc(ref);
      assert.equal(snap.data().status, 'Onboarding');
    });

    await test('client account rejects invalid client type and unknown fields', async () => {
      await expectDenied('invalid client type', () => addDoc(
        collection(adminContext.db, 'clientAccounts'),
        accountPayload({ clientType: 'Alien' }),
      ));
      await expectDenied('unknown field', () => addDoc(
        collection(adminContext.db, 'clientAccounts'),
        accountPayload({ password: 'secret' }),
      ));
    });

    await test('admin can create and renew a recurring service but not delete it', async () => {
      const accountRef = track('clientAccounts', await addDoc(collection(adminContext.db, 'clientAccounts'), accountPayload()));
      const ref = track('clientServices', await addDoc(
        collection(adminContext.db, 'clientServices'),
        servicePayload(accountRef.id),
      ));
      await updateDoc(ref, { expiryDate: '2028-12-25', lastRenewedAt: '2026-12-25', updatedAt: serverTimestamp() });
      await expectDenied('delete client service', () => deleteDoc(ref));
    });

    await test('recurring service requires an expiry date and valid billing cycle', async () => {
      const accountRef = track('clientAccounts', await addDoc(collection(adminContext.db, 'clientAccounts'), accountPayload()));
      await expectDenied('active recurring without expiry', () => addDoc(
        collection(adminContext.db, 'clientServices'),
        servicePayload(accountRef.id, { expiryDate: '' }),
      ));
      await expectDenied('recurring with None cycle', () => addDoc(
        collection(adminContext.db, 'clientServices'),
        servicePayload(accountRef.id, { billingCycle: 'None' }),
      ));
      await expectDenied('one-off with auto-renew', () => addDoc(
        collection(adminContext.db, 'clientServices'),
        servicePayload(accountRef.id, { billingType: 'One-off', billingCycle: 'None', expiryDate: '', autoRenew: true }),
      ));
    });

    await test('admin can manage catalogue items and cannot delete them', async () => {
      const ref = track('clientServiceCatalogue', await addDoc(collection(adminContext.db, 'clientServiceCatalogue'), cataloguePayload()));
      await updateDoc(doc(adminContext.db, 'clientServiceCatalogue', ref.id), { active: false, updatedAt: serverTimestamp() });
      await expectDenied('delete catalogue item', () => deleteDoc(doc(adminContext.db, 'clientServiceCatalogue', ref.id)));
      await expectDenied('invalid catalogue billing type', () => addDoc(
        collection(adminContext.db, 'clientServiceCatalogue'),
        cataloguePayload({ billingType: 'Bartern' }),
      ));
    });

    await test('starter catalogue import writes schema-valid offerings', async () => {
      const existing = await getDocs(collection(adminContext.db, 'clientServiceCatalogue'));
      for (const item of existing.docs) await deleteDocument('clientServiceCatalogue', item.id);
      setClientAreaDb(adminContext.db);
      const imported = await importStarterCatalogue(adminUid);
      assert.equal(imported, STARTER_CATALOGUE.length);
      const after = await getDocs(collection(adminContext.db, 'clientServiceCatalogue'));
      assert.equal(after.size, STARTER_CATALOGUE.length);
      after.docs.forEach((item) => track('clientServiceCatalogue', item));
    });

    await test('non-admin users cannot read or write client area data', async () => {
      await expectDenied('non-admin read accounts', () => getDocs(collection(nonAdminContext.db, 'clientAccounts')));
      await expectDenied('non-admin read services', () => getDocs(collection(nonAdminContext.db, 'clientServices')));
      await expectDenied('non-admin read catalogue', () => getDocs(collection(nonAdminContext.db, 'clientServiceCatalogue')));
      await expectDenied('non-admin create service', () => addDoc(
        collection(nonAdminContext.db, 'clientServices'),
        servicePayload('client-1'),
      ));
    });
  } finally {
    for (const [collectionName, ids] of Object.entries(created)) {
      for (const id of ids) await deleteDocument(collectionName, id);
    }
    await deleteApp(nonAdminContext.app);
    await deleteApp(adminContext.app);
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error('\nClient area rules test suite failed to run:', error.stack || error.message);
  process.exit(1);
});
