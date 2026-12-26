import {
  addDoc,
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  runTransaction,
  serverTimestamp,
  where,
} from 'firebase/firestore';
import { deleteObject, getDownloadURL, ref, uploadBytesResumable } from 'firebase/storage';
import { db as appDb, storage as appStorage } from '../../firebase';
import { DEFAULT_BASE_CURRENCY, DEFAULT_CATEGORIES, DEFAULT_FUNDS } from './financeConstants';
import { computeFundShares, isValidFinanceDate, normalizeText, roundMoney, sum, toDateInputValue, validateTransaction } from './financeUtils';
import { buildReversalEntries, isPostedFinanceStatus } from './financeCorrectionUtils';

export const FINANCE_ACCOUNTS_COLLECTION = 'financeAccounts';
export const FINANCE_FUNDS_COLLECTION = 'financeFunds';
export const FINANCE_CATEGORIES_COLLECTION = 'financeCategories';
export const FINANCE_POLICIES_COLLECTION = 'financeAllocationPolicies';
export const FINANCE_TRANSACTIONS_COLLECTION = 'financeTransactions';
export const FINANCE_ENTRIES_COLLECTION = 'financeEntries';

let financeDb = appDb;
let financeStorage = appStorage;
export function setFinanceDb(instance) { financeDb = instance; }
export function setFinanceStorage(instance) { financeStorage = instance; }

function mapDoc(item) { return { id: item.id, ...item.data() }; }

export function subscribeFinanceAccounts(onData, onError) {
  return onSnapshot(query(collection(financeDb, FINANCE_ACCOUNTS_COLLECTION), orderBy('name', 'asc')), (s) => onData(s.docs.map(mapDoc)), onError);
}
export function subscribeFinanceFunds(onData, onError) {
  return onSnapshot(query(collection(financeDb, FINANCE_FUNDS_COLLECTION), orderBy('name', 'asc')), (s) => onData(s.docs.map(mapDoc)), onError);
}
export function subscribeFinanceCategories(onData, onError) {
  return onSnapshot(query(collection(financeDb, FINANCE_CATEGORIES_COLLECTION), orderBy('name', 'asc')), (s) => onData(s.docs.map(mapDoc)), onError);
}
export function subscribeFinancePolicies(onData, onError) {
  return onSnapshot(query(collection(financeDb, FINANCE_POLICIES_COLLECTION), orderBy('effectiveDate', 'desc')), (s) => onData(s.docs.map(mapDoc)), onError);
}
export function subscribeFinanceTransactions(onData, onError, { max = 200, projectId = '' } = {}) {
  const q = projectId
    ? query(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION), where('projectId', '==', projectId), limit(max))
    : query(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION), orderBy('date', 'desc'), limit(max));
  return onSnapshot(q, (s) => {
    const rows = s.docs.map(mapDoc);
    if (projectId) rows.sort((a, b) => String(b.date || '').localeCompare(String(a.date || '')));
    onData(rows);
  }, onError);
}
export function subscribeFinanceEntries(onData, onError, { max = 500 } = {}) {
  return onSnapshot(query(collection(financeDb, FINANCE_ENTRIES_COLLECTION), orderBy('createdAt', 'desc'), limit(max)), (s) => onData(s.docs.map(mapDoc)), onError);
}

export async function ensureFinanceDefaults(userId) {
  const [fundsSnap, categoriesSnap] = await Promise.all([
    getDocs(query(collection(financeDb, FINANCE_FUNDS_COLLECTION), limit(1))),
    getDocs(query(collection(financeDb, FINANCE_CATEGORIES_COLLECTION), limit(1))),
  ]);

  const tasks = [];
  if (fundsSnap.empty) {
    for (const fund of DEFAULT_FUNDS) {
      tasks.push(addDoc(collection(financeDb, FINANCE_FUNDS_COLLECTION), {
        name: fund.name,
        code: fund.code,
        allocationPercent: fund.allocationPercent,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: userId || null,
        updatedBy: userId || null,
      }));
    }
  }
  if (categoriesSnap.empty) {
    for (const category of DEFAULT_CATEGORIES) {
      tasks.push(addDoc(collection(financeDb, FINANCE_CATEGORIES_COLLECTION), {
        name: category.name,
        type: category.type,
        active: true,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: userId || null,
        updatedBy: userId || null,
      }));
    }
  }
  await Promise.all(tasks);
}

export async function createFinanceAccount(values, userId) {
  const payload = {
    name: normalizeText(values.name),
    type: normalizeText(values.type) || 'Cash',
    currency: normalizeText(values.currency) || DEFAULT_BASE_CURRENCY,
    openingBalance: Number(values.openingBalance) || 0,
    openingDate: toDateInputValue(values.openingDate) || '',
    active: values.active !== false,
    notes: normalizeText(values.notes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
    updatedBy: userId || null,
  };
  const ref = await addDoc(collection(financeDb, FINANCE_ACCOUNTS_COLLECTION), payload);
  return ref.id;
}

export async function createAllocationPolicy(values, userId) {
  const allocations = Array.isArray(values.allocations) ? values.allocations.map((row) => ({
    name: normalizeText(row.name),
    percent: Number(row.percent) || 0,
  })).filter((row) => row.name) : [];
  const ref = await addDoc(collection(financeDb, FINANCE_POLICIES_COLLECTION), {
    name: normalizeText(values.name) || 'Income allocation policy',
    effectiveDate: toDateInputValue(values.effectiveDate) || '',
    baseCurrency: normalizeText(values.baseCurrency) || DEFAULT_BASE_CURRENCY,
    allocations,
    active: values.active !== false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
    updatedBy: userId || null,
  });
  return ref.id;
}

export function buildTransactionEntries({ type, amount, accountId, fundId, fromFundId, toFundId, categoryId, policy, description, feeAmount = 0, feeFundId = '' }) {
  const amt = roundMoney(Number(amount) || 0);
  const fee = roundMoney(Number(feeAmount) || 0);
  if (type === 'Income') {
    const shares = computeFundShares(amt, policy?.allocations || []);
    const entries = shares.map((share) => ({
      accountId,
      fundName: share.fundName,
      categoryId: categoryId || null,
      direction: 'in',
      amount: share.amount,
      memo: `Income allocation ${share.percent}%`,
    }));
    // Income fees must be deducted from an explicitly chosen fund so header and ledger agree.
    if (fee > 0 && feeFundId) {
      entries.push({ accountId, fundName: feeFundId, categoryId: categoryId || null, direction: 'out', amount: fee, memo: 'Fee' });
    }
    return entries;
  }
  if (type === 'Expense') {
    const entries = [{ accountId, fundName: fundId, categoryId: categoryId || null, direction: 'out', amount: amt, memo: description || 'Expense' }];
    if (fee > 0) {
      entries.push({ accountId, fundName: feeFundId || fundId, categoryId: categoryId || null, direction: 'out', amount: fee, memo: `Fee: ${description || 'Expense'}`.slice(0, 160) });
    }
    return entries;
  }
  if (type === 'Transfer') {
    const entries = [
      { accountId, fundName: fromFundId, categoryId: categoryId || null, direction: 'out', amount: amt, memo: `Transfer to ${toFundId}` },
      { accountId, fundName: toFundId, categoryId: categoryId || null, direction: 'in', amount: amt, memo: `Transfer from ${fromFundId}` },
    ];
    if (fee > 0) {
      entries.push({ accountId, fundName: feeFundId || fromFundId, categoryId: categoryId || null, direction: 'out', amount: fee, memo: 'Transfer fee' });
    }
    return entries;
  }
  // Adjustment / Opening balance (positive amount = in; negative amount = out)
  const direction = amt < 0 ? 'out' : 'in';
  return [{ accountId, fundName: fundId || 'Unallocated', categoryId: categoryId || null, direction, amount: Math.abs(amt), memo: description || type }];
}

export async function importFinanceTransactions(rows, { userId, accountId, currency = DEFAULT_BASE_CURRENCY, policies = [], funds = [] } = {}) {
  const validPolicies = Array.isArray(policies) ? policies : [];
  const validFunds = Array.isArray(funds) ? funds : [];
  const importedIds = [];
  const skippedIds = [];
  const rowList = Array.isArray(rows) ? rows : [];

  // Validate every row before writing so a bad row cannot leave a half-imported workbook.
  rowList.forEach((values, index) => {
    const label = normalizeText(values?.importMeta?.sourceRowNumber)
      || String(index + 1);
    const type = normalizeText(values?.type) || 'Income';
    const amount = roundMoney(Number(values?.amount) || 0);
    const fee = roundMoney(Number(values?.feeAmount) || 0);
    const policy = validPolicies.find((item) => item.id === values?.allocationPolicyId) || null;
    const problem = [];
    if (!normalizeText(accountId)) problem.push('an account');
    if (!normalizeText(values?.description)) problem.push('a description');
    if (amount <= 0) problem.push('a positive amount');
    if (type === 'Income' && !policy) problem.push('a valid income allocation policy');
    if (type === 'Income' && fee > 0 && !normalizeText(values?.feeFundId)) problem.push('an income fee fund');
    if (type === 'Expense' && !normalizeText(values?.fundId)) problem.push('an expense fund');
    if (type === 'Transfer' && (!normalizeText(values?.fromFundId) || !normalizeText(values?.toFundId) || values.fromFundId === values.toFundId)) problem.push('distinct transfer funds');
    if (problem.length) throw new Error(`Workbook row ${label} could not be imported: missing ${problem.join(', ')}.`);
  });

  for (const [index, values] of rowList.entries()) {
    const type = normalizeText(values.type) || 'Income';
    const amount = roundMoney(Number(values.amount) || 0);
    const fee = roundMoney(Number(values.feeAmount) || 0);
    const policy = validPolicies.find((item) => item.id === values.allocationPolicyId) || null;
    const fundName = normalizeText(values.fundId);
    const feeFundId = normalizeText(values.feeFundId) || fundName || (validFunds.find((f) => f.name === fundName)?.name || '');
    const fundId = validFunds.find((f) => f.name === fundName)?.name || fundName || null;
    const fromFundId = normalizeText(values.fromFundId) || null;
    const toFundId = normalizeText(values.toFundId) || null;
    const entries = buildTransactionEntries({
      type,
      amount,
      accountId,
      fundId,
      fromFundId,
      toFundId,
      categoryId: values.categoryId || null,
      policy,
      description: normalizeText(values.description),
      feeAmount: fee,
      feeFundId,
    });

    // Deterministic IDs make retries of the same workbook row idempotent, including
    // rows with TBC references where normal duplicate keys cannot be calculated.
    const fallbackKey = `${normalizeText(values?.importMeta?.sourceFileName) || 'workbook'}-${normalizeText(values?.importMeta?.sourceRowNumber) || index + 1}`;
    const importKey = (normalizeText(values?.importKey) || fallbackKey).replace(/[^a-zA-Z0-9_-]+/g, '-').slice(0, 120);
    const txRef = doc(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION), `import_${importKey}`);
    const entryRefs = entries.map(() => doc(collection(financeDb, FINANCE_ENTRIES_COLLECTION)));
    let written = false;
    await runTransaction(financeDb, async (tx) => {
      const existing = await tx.get(txRef);
      if (existing.exists()) return;
      tx.set(txRef, {
        date: toDateInputValue(values.date),
        reference: normalizeText(values.reference),
        description: normalizeText(values.description),
        type,
        status: normalizeText(values.status) || 'Posted',
        currency: normalizeText(values.currency) || currency,
        baseAmount: amount,
        accountId,
        categoryId: values.categoryId || null,
        projectId: values.projectId || null,
        leadId: values.leadId || null,
        clientAccountId: values.clientAccountId || null,
        clientServiceId: values.clientServiceId || null,
        renewalId: values.renewalId || null,
        allocationPolicyId: policy?.id || null,
        allocationPolicyName: policy?.name || values.allocationPolicyName || null,
        allocationSnapshot: type === 'Income' ? computeFundShares(amount, policy?.allocations || []) : null,
        feeAmount: roundMoney(fee) || null,
        feeFundId: fee > 0 ? normalizeText(values.feeFundId) || null : null,
        fundId,
        fromFundId,
        toFundId,
        receiptRefs: normalizeText(values.receiptRefs || values.reference),
        notes: normalizeText(values.notes),
        source: normalizeText(values.source) || 'workbook-import',
        importMeta: values.importMeta || null,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
        createdBy: userId || null,
        updatedBy: userId || null,
      });
      entryRefs.forEach((entryRef, entryIndex) => {
        tx.set(entryRef, {
          transactionId: txRef.id,
          date: toDateInputValue(values.date),
          type,
          status: normalizeText(values.status) || 'Posted',
          ...entries[entryIndex],
          createdAt: serverTimestamp(),
          createdBy: userId || null,
        });
      });
      written = true;
    });
    if (written) importedIds.push(txRef.id);
    else skippedIds.push(txRef.id);
  }
  return { importedIds, skippedIds };
}

function safeFileName(name) {
  return String(name || 'receipt').replace(/[^a-zA-Z0-9._-]+/g, '-').replace(/-+/g, '-').slice(-120) || 'receipt';
}

export async function uploadFinanceReceipt(file, { userId } = {}) {
  if (!file) return null;
  if (!financeStorage) throw new Error('Firebase Storage is not configured.');
  const receiptId = doc(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION)).id;
  const path = `finance-receipts/${receiptId}/${Date.now()}-${safeFileName(file.name)}`;
  const storageRef = ref(financeStorage, path);
  const task = uploadBytesResumable(storageRef, file, { contentType: file.type || undefined });

  await new Promise((resolve, reject) => {
    task.on('state_changed', undefined, reject, resolve);
  });

  const url = await getDownloadURL(task.snapshot.ref);
  return {
    name: file.name || 'receipt',
    path,
    url,
    contentType: file.type || '',
    size: Number(file.size) || 0,
    uploadedAt: new Date().toISOString(),
    uploadedBy: userId || null,
  };
}

export async function deleteFinanceReceipt(path) {
  if (!path || !financeStorage) return;
  try {
    await deleteObject(ref(financeStorage, path));
  } catch (error) {
    console.warn('Could not delete finance receipt:', error);
  }
}

function buildTransactionHeader(values, { userId, policy = null, attachment = null, extraFields = {} } = {}) {
  const type = normalizeText(values.type) || 'Income';
  const amount = roundMoney(Number(values.amount) || 0);
  return {
    date: toDateInputValue(values.date),
    reference: normalizeText(values.reference),
    description: normalizeText(values.description),
    type,
    status: normalizeText(values.status) || 'Posted',
    currency: normalizeText(values.currency) || DEFAULT_BASE_CURRENCY,
    exchangeRate: values.exchangeRate === '' || values.exchangeRate == null ? null : Number(values.exchangeRate),
    baseAmount: amount,
    accountId: values.accountId,
    categoryId: values.categoryId || null,
    projectId: values.projectId || null,
    leadId: values.leadId || null,
    clientAccountId: values.clientAccountId || null,
    clientServiceId: values.clientServiceId || null,
    renewalId: values.renewalId || null,
    allocationPolicyId: values.allocationPolicyId || null,
    allocationPolicyName: policy?.name || values.allocationPolicyName || null,
    allocationSnapshot: type === 'Income' ? computeFundShares(amount, policy?.allocations || []) : null,
    feeAmount: values.feeAmount === '' || values.feeAmount == null ? null : roundMoney(Number(values.feeAmount) || 0) || null,
    feeFundId: (roundMoney(Number(values.feeAmount) || 0) > 0 ? (normalizeText(values.feeFundId) || null) : null),
    // Keep type-specific fields clean when a form switches transaction type.
    fundId: ['Expense', 'Adjustment', 'Opening balance'].includes(type) ? (values.fundId || null) : null,
    fromFundId: type === 'Transfer' ? (values.fromFundId || null) : null,
    toFundId: type === 'Transfer' ? (values.toFundId || null) : null,
    receiptRefs: normalizeText(values.receiptRefs || values.reference),
    notes: normalizeText(values.notes),
    source: normalizeText(values.source) || 'manual',
    attachment,
    attachmentName: attachment?.name || '',
    attachmentUrl: attachment?.url || '',
    extraction: values.extraction || null,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
    updatedBy: userId || null,
    ...extraFields,
  };
}

function writeTransactionSet(tx, { headerRef, header, entries, values, userId }) {
  tx.set(headerRef, header);
  entries.forEach((entry) => {
    const entryRef = doc(collection(financeDb, FINANCE_ENTRIES_COLLECTION));
    tx.set(entryRef, {
      transactionId: headerRef.id,
      date: toDateInputValue(values.date),
      type: header.type,
      status: header.status,
      ...entry,
      createdAt: serverTimestamp(),
      createdBy: userId || null,
    });
  });
}

export async function createFinanceTransaction(values, userId, { policies = [], funds = [] } = {}) {
  const type = normalizeText(values.type) || 'Income';
  const amount = roundMoney(Number(values.amount) || 0);
  const policy = (Array.isArray(policies) ? policies : []).find((item) => item.id === values.allocationPolicyId) || null;
  const entries = buildTransactionEntries({
    type,
    amount,
    accountId: values.accountId,
    fundId: values.fundId,
    fromFundId: values.fromFundId,
    toFundId: values.toFundId,
    categoryId: values.categoryId || null,
    policy,
    description: normalizeText(values.description),
    feeAmount: values.feeAmount,
    feeFundId: values.feeFundId || values.fundId,
  });

  const attachment = values.attachment && values.attachment.url ? {
    name: normalizeText(values.attachment.name),
    path: normalizeText(values.attachment.path),
    url: normalizeText(values.attachment.url),
    contentType: normalizeText(values.attachment.contentType),
    size: Number(values.attachment.size) || 0,
    uploadedAt: values.attachment.uploadedAt || null,
    uploadedBy: values.attachment.uploadedBy || userId || null,
  } : null;

  const txRef = doc(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION));
  const header = buildTransactionHeader(values, { userId, policy, attachment });
  await runTransaction(financeDb, (tx) => writeTransactionSet(tx, { headerRef: txRef, header, entries, values, userId }));

  // funds param reserved for future validation; keep signature stable
  void funds;
  return txRef.id;
}

export async function postFinanceDraft(txId, userId) {
  const ref = doc(financeDb, FINANCE_TRANSACTIONS_COLLECTION, txId);
  await runTransaction(financeDb, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Transaction not found.');
    if (snap.data().status !== 'Draft') throw new Error('Only draft transactions can be posted.');
    tx.update(ref, { status: 'Posted', updatedAt: serverTimestamp(), updatedBy: userId || null });
  });
  return ref.id;
}

export async function reconcileFinanceTransaction(txId, { notes = '', reconciledAt = '', date = '' } = {}, userId) {
  const resolvedReconciledAt = reconciledAt || toDateInputValue(new Date());
  if (!isValidFinanceDate(resolvedReconciledAt)) throw new Error('Enter a valid reconciliation date.');
  if (date && !isValidFinanceDate(date)) throw new Error('Enter a valid backdated transaction date.');
  const ref = doc(financeDb, FINANCE_TRANSACTIONS_COLLECTION, txId);
  await runTransaction(financeDb, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Transaction not found.');
    const current = snap.data();
    if (!isPostedFinanceStatus(current.status)) throw new Error('Only posted transactions can be reconciled.');
    const nextDate = date || current.date;
    const existingNotes = normalizeText(notes) || normalizeText(current.notes);
    const auditNote = nextDate !== current.date
      ? `[Backdated from ${current.date} to ${nextDate} on reconciliation]`
      : '';
    tx.update(ref, {
      status: 'Reconciled',
      date: nextDate,
      reconciledAt: resolvedReconciledAt,
      reconciledBy: userId || null,
      notes: [existingNotes, auditNote].filter(Boolean).join(' '),
      updatedAt: serverTimestamp(),
      updatedBy: userId || null,
    });
  });
  return ref.id;
}

export async function voidFinanceTransaction(txId, { reason = '' } = {}, userId) {
  const normalizedReason = normalizeText(reason);
  if (!normalizedReason) throw new Error('A reason is required to void a transaction.');
  const ref = doc(financeDb, FINANCE_TRANSACTIONS_COLLECTION, txId);
  await runTransaction(financeDb, async (tx) => {
    const snap = await tx.get(ref);
    if (!snap.exists()) throw new Error('Transaction not found.');
    if (!isPostedFinanceStatus(snap.data().status)) throw new Error('Only posted transactions can be voided.');
    const previous = normalizeText(snap.data().notes);
    tx.update(ref, {
      status: 'Void',
      notes: `${previous ? `${previous} · ` : ''}Voided: ${normalizedReason}`.slice(0, 2000),
      updatedAt: serverTimestamp(),
      updatedBy: userId || null,
    });
  });
  return ref.id;
}

/** Corrects a posted transaction atomically: voids the original, writes a reversal and a replacement. */
export async function reverseAndReplaceFinanceTransaction(original, replacementValues, { userId, policies = [], funds = [], reason = '' } = {}) {
  if (!original?.id) throw new Error('Original transaction is required.');
  if (!isPostedFinanceStatus(original.status)) throw new Error('Only posted transactions can be corrected.');
  if (normalizeText(original.reversalOf) || normalizeText(original.replacesTransactionId)) {
    throw new Error('Reversals and replacements cannot be corrected again.');
  }
  if (!normalizeText(reason)) throw new Error('A reason is required to correct a transaction.');
  const entriesSnap = await getDocs(query(
    collection(financeDb, FINANCE_ENTRIES_COLLECTION),
    where('transactionId', '==', original.id),
  ));
  const reversalEntries = buildReversalEntries(entriesSnap.docs.map(mapDoc), {
    reference: original.reference,
    description: original.description,
  });
  if (!reversalEntries.length) throw new Error('The original transaction has no ledger entries to reverse.');

  const correctionDate = toDateInputValue(new Date());
  const sourceType = normalizeText(replacementValues.type) || original.type || 'Expense';
  const policyList = Array.isArray(policies) ? policies : [];
  const policy = sourceType === 'Income'
    ? (policyList.find((item) => item.id === replacementValues.allocationPolicyId) || null)
    : null;
  const replacementEntries = buildTransactionEntries({
    type: sourceType,
    amount: roundMoney(Number(replacementValues.amount) || 0),
    accountId: replacementValues.accountId || original.accountId,
    fundId: replacementValues.fundId || original.fundId,
    fromFundId: replacementValues.fromFundId || original.fromFundId,
    toFundId: replacementValues.toFundId || original.toFundId,
    categoryId: replacementValues.categoryId ?? original.categoryId ?? null,
    policy,
    description: normalizeText(replacementValues.description),
    feeAmount: replacementValues.feeAmount,
    feeFundId: replacementValues.feeFundId || replacementValues.fundId || original.fundId,
  });

  const reversalValues = {
    date: correctionDate,
    reference: `REV-${normalizeText(original.reference) || original.id}`.slice(0, 120),
    description: `Reversal of ${normalizeText(original.description) || normalizeText(original.reference) || original.id}`,
    type: 'Adjustment',
    status: 'Posted',
    currency: original.currency || DEFAULT_BASE_CURRENCY,
    baseAmount: roundMoney(original.baseAmount || 0),
    // Reversal entries already mirror the original fee lines; the header must not
    // count the fee a second time in fee summaries.
    feeAmount: null,
    accountId: original.accountId,
    notes: `Reversal of ${original.id}${reason ? `. Reason: ${reason}` : ''}`,
    source: 'reversal',
  };
  const correctedValues = {
    ...replacementValues,
    type: sourceType,
    date: replacementValues.date || correctionDate,
    status: 'Posted',
    reference: normalizeText(replacementValues.reference) || normalizeText(original.reference),
    accountId: replacementValues.accountId || original.accountId,
    currency: replacementValues.currency || original.currency || DEFAULT_BASE_CURRENCY,
    exchangeRate: replacementValues.exchangeRate ?? original.exchangeRate ?? null,
    categoryId: replacementValues.categoryId ?? original.categoryId ?? null,
    projectId: replacementValues.projectId ?? original.projectId ?? null,
    leadId: replacementValues.leadId ?? original.leadId ?? null,
    clientAccountId: replacementValues.clientAccountId ?? original.clientAccountId ?? null,
    clientServiceId: replacementValues.clientServiceId ?? original.clientServiceId ?? null,
    renewalId: replacementValues.renewalId ?? original.renewalId ?? null,
    allocationPolicyId: policy?.id || replacementValues.allocationPolicyId || null,
    feeFundId: replacementValues.feeFundId || replacementValues.fundId || original.fundId || '',
    receiptRefs: replacementValues.receiptRefs || original.receiptRefs || normalizeText(original.reference),
    attachment: replacementValues.attachment || original.attachment || null,
    extraction: replacementValues.extraction || original.extraction || null,
    source: 'replacement',
    notes: [
      normalizeText(replacementValues.notes),
      `Replaces ${original.id}${reason ? `. Reason: ${reason}` : ''}`,
    ].filter(Boolean).join(' · '),
  };
  const validationErrors = validateTransaction(correctedValues);
  if (Object.keys(validationErrors).length) {
    throw new Error(`Corrected transaction is invalid: ${Object.values(validationErrors).join(' ')}`);
  }

  const originalRef = doc(financeDb, FINANCE_TRANSACTIONS_COLLECTION, original.id);
  const reversalRef = doc(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION));
  const replacementRef = doc(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION));
  await runTransaction(financeDb, async (tx) => {
    // Re-check status and correction links inside the transaction so two admins
    // cannot correct or void the same record concurrently.
    const fresh = await tx.get(originalRef);
    if (!fresh.exists()) throw new Error('The original transaction no longer exists.');
    const freshData = fresh.data();
    if (!isPostedFinanceStatus(freshData.status) || normalizeText(freshData.reversalOf) || normalizeText(freshData.replacesTransactionId)) {
      throw new Error('The transaction changed before this correction could be posted. Reload and review it.');
    }
    const previousNotes = normalizeText(freshData.notes);
    tx.update(originalRef, {
      status: 'Void',
      notes: `${previousNotes ? `${previousNotes} · ` : ''}Corrected by ${reversalRef.id} and ${replacementRef.id}${reason ? `. Reason: ${reason}` : ''}`.slice(0, 2000),
      updatedAt: serverTimestamp(),
      updatedBy: userId || null,
    });
    writeTransactionSet(tx, {
      headerRef: reversalRef,
      header: buildTransactionHeader(reversalValues, { userId, extraFields: { reversalOf: original.id, correctionReason: normalizeText(reason) } }),
      entries: reversalEntries,
      values: reversalValues,
      userId,
    });
    writeTransactionSet(tx, {
      headerRef: replacementRef,
      header: buildTransactionHeader(correctedValues, {
        userId,
        policy,
        attachment: correctedValues.attachment,
        extraFields: { replacesTransactionId: original.id, correctionReason: normalizeText(reason) },
      }),
      entries: replacementEntries,
      values: correctedValues,
      userId,
    });
  });

  void funds;
  return { reversalId: reversalRef.id, replacementId: replacementRef.id };
}

export function computeFinanceSummary({ accounts = [], funds = [], transactions = [], entries = [] }) {
  const postedTx = transactions.filter((tx) => isPostedFinanceStatus(tx.status));
  const postedTxIds = new Set(postedTx.map((tx) => tx.id));
  // Journal lines are immutable; their parent transaction status is authoritative.
  const postedEntries = entries.filter((entry) => postedTxIds.has(entry.transactionId));

  const accountBalances = accounts.map((account) => {
    const opening = Number(account.openingBalance) || 0;
    const movement = sum(postedEntries.filter((e) => e.accountId === account.id).map((e) => e.direction === 'in' ? e.amount : -e.amount));
    return { ...account, balance: roundMoney(opening + movement) };
  });

  const knownFundNames = funds.map((f) => f.name);
  const fundNames = Array.from(new Set([...knownFundNames, ...postedEntries.map((e) => e.fundName).filter(Boolean)]));
  const fundBalances = fundNames.map((name) => {
    const balance = sum(postedEntries.filter((e) => e.fundName === name).map((e) => e.direction === 'in' ? e.amount : -e.amount));
    return { name, balance };
  });

  const cashIn = sum(postedTx.filter((tx) => tx.type === 'Income').map((tx) => tx.baseAmount));
  const cashOut = sum(postedTx.filter((tx) => tx.type === 'Expense').map((tx) => tx.baseAmount));
  const fees = sum(postedTx.map((tx) => tx.feeAmount || 0));
  const totalCash = sum(accountBalances.map((a) => a.balance));

  return { accountBalances, fundBalances, cashIn, cashOut, fees, totalCash, postedCount: postedTx.length };
}

export async function getFinanceBootstrap() {
  const [accounts, funds, categories, policies, transactions] = await Promise.all([
    getDocs(query(collection(financeDb, FINANCE_ACCOUNTS_COLLECTION), orderBy('name', 'asc'))),
    getDocs(query(collection(financeDb, FINANCE_FUNDS_COLLECTION), orderBy('name', 'asc'))),
    getDocs(query(collection(financeDb, FINANCE_CATEGORIES_COLLECTION), orderBy('name', 'asc'))),
    getDocs(query(collection(financeDb, FINANCE_POLICIES_COLLECTION), orderBy('effectiveDate', 'desc'))),
    getDocs(query(collection(financeDb, FINANCE_TRANSACTIONS_COLLECTION), orderBy('date', 'desc'), limit(50))),
  ]);
  return {
    accounts: accounts.docs.map(mapDoc),
    funds: funds.docs.map(mapDoc),
    categories: categories.docs.map(mapDoc),
    policies: policies.docs.map(mapDoc),
    transactions: transactions.docs.map(mapDoc),
  };
}

export async function getAllocationPolicy(policyId) {
  if (!policyId) return null;
  const snap = await getDoc(doc(financeDb, FINANCE_POLICIES_COLLECTION, policyId));
  return snap.exists() ? mapDoc(snap) : null;
}
