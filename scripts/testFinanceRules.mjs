import assert from 'node:assert/strict';
import { deleteApp } from 'firebase/app';
import { signInWithEmailAndPassword } from 'firebase/auth';
import { addDoc, collection, doc, getDoc, getDocs, serverTimestamp, updateDoc } from 'firebase/firestore';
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

function txPayload(overrides = {}) {
  return {
    date: '2026-12-18',
    type: 'Income',
    status: 'Posted',
    currency: 'MWK',
    baseAmount: 1000,
    accountId: 'rules-account',
    reference: `RULES-${Date.now()}`,
    description: 'Finance rules test',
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

  const adminContext = initEmulatorApp('finance-rules-admin');
  const nonAdminContext = initEmulatorApp('finance-rules-non-admin');
  await signInWithEmailAndPassword(adminContext.auth, ADMIN_EMAIL, ADMIN_PASSWORD);
  await signInWithEmailAndPassword(nonAdminContext.auth, NON_ADMIN_EMAIL, NON_ADMIN_PASSWORD);

  const createdTxIds = [];
  const createdEntryIds = [];

  try {
    await test('admin can post a dated transaction and attach a balanced entry', async () => {
      const ref = await addDoc(collection(adminContext.db, 'financeTransactions'), txPayload());
      createdTxIds.push(ref.id);
      const entryRef = await addDoc(collection(adminContext.db, 'financeEntries'), {
        transactionId: ref.id,
        date: '2026-12-18',
        type: 'Income',
        status: 'Posted',
        accountId: 'rules-account',
        fundName: 'Upkeep',
        direction: 'in',
        amount: 1000,
        createdAt: serverTimestamp(),
      });
      createdEntryIds.push(entryRef.id);
    });

    await test('unresolved workbook rows can be saved as Draft with a blank date', async () => {
      const ref = await addDoc(collection(adminContext.db, 'financeTransactions'), txPayload({
        date: '',
        status: 'Draft',
        description: 'TBC date from workbook import',
        notes: 'Original date: TBC',
      }));
      createdTxIds.push(ref.id);
    });

    await test('a posted transaction cannot have a blank date', async () => {
      await expectDenied('blank-date posted transaction', () => addDoc(
        collection(adminContext.db, 'financeTransactions'),
        txPayload({ date: '', status: 'Posted' }),
      ));
    });

    await test('admin can backdate a posted transaction and set a past reconciliation date', async () => {
      const ref = await addDoc(collection(adminContext.db, 'financeTransactions'), txPayload());
      createdTxIds.push(ref.id);
      await updateDoc(doc(adminContext.db, 'financeTransactions', ref.id), {
        date: '2026-11-03',
        status: 'Reconciled',
        reconciledAt: '2026-11-05',
        notes: 'Matched to November statement',
        updatedAt: serverTimestamp(),
      });
      const snap = await getDoc(doc(adminContext.db, 'financeTransactions', ref.id));
      assert.equal(snap.data().date, '2026-11-03');
      assert.equal(snap.data().reconciledAt, '2026-11-05');
    });

    await test('invalid reconciliation and backdated transaction dates are rejected', async () => {
      const ref = await addDoc(collection(adminContext.db, 'financeTransactions'), txPayload());
      createdTxIds.push(ref.id);
      await expectDenied('invalid reconciledAt', () => updateDoc(doc(adminContext.db, 'financeTransactions', ref.id), {
        status: 'Reconciled',
        reconciledAt: '05/11/2026',
        updatedAt: serverTimestamp(),
      }));
      await expectDenied('invalid backdated date', () => updateDoc(doc(adminContext.db, 'financeTransactions', ref.id), {
        date: 'not-a-date',
        updatedAt: serverTimestamp(),
      }));
    });

    await test('non-admin users cannot read or write finance data', async () => {
      await expectDenied('non-admin read transactions', () => getDocs(collection(nonAdminContext.db, 'financeTransactions')));
      await expectDenied('non-admin create transaction', () => addDoc(
        collection(nonAdminContext.db, 'financeTransactions'),
        txPayload(),
      ));
      await expectDenied('non-admin read entries', () => getDocs(collection(nonAdminContext.db, 'financeEntries')));
    });
  } finally {
    for (const id of createdEntryIds) await deleteDocument('financeEntries', id);
    for (const id of createdTxIds) await deleteDocument('financeTransactions', id);
    await deleteApp(nonAdminContext.app);
    await deleteApp(adminContext.app);
  }

  const failed = results.filter((result) => !result.ok);
  console.log(`\n${results.length - failed.length} passed, ${failed.length} failed.`);
  if (failed.length > 0) process.exit(1);
}

main().catch((error) => {
  console.error('\nFinance rules test suite failed to run:', error.stack || error.message);
  process.exit(1);
});
