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
import { createClientAccountFromLead, importStarterCatalogue, setClientAreaDb } from '../src/admin/clients/clientAreaService.js';
import { EMPTY_LEAD, sanitizeLead } from '../src/admin/crm/crmUtils.js';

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

function leadPayload(overrides = {}) {
  return {
    ...sanitizeLead({
      ...EMPTY_LEAD,
      organisationName: 'Tsogolo Lathu Foundation',
      status: 'Won',
      email: 'info@tsogolo.example',
      phone: '+265 999 000 111',
    }, 'admin'),
    archived: false,
    archivedAt: null,
    archivedBy: null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: 'admin',
    updatedBy: 'admin',
    ...overrides,
  };
}

function transactionPayload(overrides = {}) {
  return {
    date: '2026-12-26',
    reference: 'INV-001',
    description: 'Annual hosting',
    type: 'Income',
    status: 'Posted',
    currency: 'MWK',
    baseAmount: 180000,
    accountId: 'account-1',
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

  const created = { clientAccounts: [], clientServices: [], clientServiceCatalogue: [], crmLeads: [], financeTransactions: [] };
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

    await test('Won lead converts idempotently to a linked client account', async () => {
      setClientAreaDb(adminContext.db);
      const leadRef = track('crmLeads', await addDoc(collection(adminContext.db, 'crmLeads'), leadPayload()));
      const lead = { id: leadRef.id, ...(await getDoc(leadRef)).data() };
      const first = await createClientAccountFromLead(lead, adminUid);
      assert.equal(first.created, true);
      track('clientAccounts', doc(adminContext.db, 'clientAccounts', first.id));
      const account = await getDoc(doc(adminContext.db, 'clientAccounts', first.id));
      assert.equal(account.data().leadId, lead.id);
      assert.equal(account.data().name, 'Tsogolo Lathu Foundation');
      const linkedLead = await getDoc(leadRef);
      assert.equal(linkedLead.data().convertedClientAccountId, first.id);

      const second = await createClientAccountFromLead({ id: leadRef.id, ...linkedLead.data() }, adminUid);
      assert.equal(second.created, false);
      assert.equal(second.id, first.id);
    });

    await test('cross-module link fields are valid and type-checked across collections', async () => {
      const leadRef = track('crmLeads', await addDoc(collection(adminContext.db, 'crmLeads'), leadPayload({ convertedClientAccountId: 'account-1', convertedProjectId: 'project-1' })));
      assert.equal((await getDoc(leadRef)).data().convertedClientAccountId, 'account-1');

      const accountRef = track('clientAccounts', await addDoc(collection(adminContext.db, 'clientAccounts'), accountPayload({ leadId: leadRef.id, convertedFromLeadAt: '2026-12-26' })));
      const serviceRef = track('clientServices', await addDoc(collection(adminContext.db, 'clientServices'), servicePayload(accountRef.id, {
        leadId: leadRef.id,
        projectId: 'project-1',
        financeTransactionId: 'tx-1',
        renewalId: 'renewal-1',
      })));
      const txRef = track('financeTransactions', await addDoc(collection(adminContext.db, 'financeTransactions'), transactionPayload({
        clientAccountId: accountRef.id,
        clientServiceId: serviceRef.id,
        renewalId: 'renewal-1',
      })));
      const savedTx = await getDoc(txRef);
      assert.equal(savedTx.data().clientAccountId, accountRef.id);
      assert.equal(savedTx.data().clientServiceId, serviceRef.id);

      await expectDenied('invalid lead back-link', () => addDoc(
        collection(adminContext.db, 'clientAccounts'),
        accountPayload({ leadId: 123 }),
      ));
      await expectDenied('invalid service link', () => addDoc(
        collection(adminContext.db, 'clientServices'),
        servicePayload(accountRef.id, { projectId: 123 }),
      ));
      await expectDenied('invalid finance client link', () => addDoc(
        collection(adminContext.db, 'financeTransactions'),
        transactionPayload({ clientAccountId: 123 }),
      ));
      await expectDenied('invalid lead conversion link', () => updateDoc(leadRef, { convertedClientAccountId: 123, updatedAt: serverTimestamp() }));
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
