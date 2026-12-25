import {
  addDoc,
  collection,
  doc,
  getDocs,
  onSnapshot,
  serverTimestamp,
  updateDoc,
  writeBatch,
} from 'firebase/firestore';
import { db as appDb } from '../../firebase';
import { STARTER_CATALOGUE } from './clientConstants.js';
import {
  addBillingCycle,
  buildAccountPayload,
  buildCataloguePayload,
  buildServicePayload,
  toDateInputValue,
} from './clientAreaUtils.js';

export const CLIENT_ACCOUNTS_COLLECTION = 'clientAccounts';
export const CLIENT_SERVICES_COLLECTION = 'clientServices';
export const CLIENT_CATALOGUE_COLLECTION = 'clientServiceCatalogue';

let clientDb = appDb;
export function setClientAreaDb(instance) { clientDb = instance; }

function mapDoc(item) { return { id: item.id, ...item.data() }; }

function orderByUpdated(records) {
  return records.sort((a, b) => (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0));
}

export function subscribeClientAccounts(onData, onError) {
  return onSnapshot(
    collection(clientDb, CLIENT_ACCOUNTS_COLLECTION),
    (snapshot) => onData(orderByUpdated(snapshot.docs.map(mapDoc))),
    onError,
  );
}

export function subscribeClientServices(onData, onError) {
  return onSnapshot(
    collection(clientDb, CLIENT_SERVICES_COLLECTION),
    (snapshot) => onData(orderByUpdated(snapshot.docs.map(mapDoc))),
    onError,
  );
}

export function subscribeClientCatalogue(onData, onError) {
  return onSnapshot(
    collection(clientDb, CLIENT_CATALOGUE_COLLECTION),
    (snapshot) => onData(orderByUpdated(snapshot.docs.map(mapDoc))),
    onError,
  );
}

export async function createClientAccount(values, userId) {
  const payload = buildAccountPayload(values, userId);
  const ref = await addDoc(collection(clientDb, CLIENT_ACCOUNTS_COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateClientAccount(accountId, values, userId) {
  const payload = buildAccountPayload(values, userId);
  delete payload.createdBy;
  await updateDoc(doc(clientDb, CLIENT_ACCOUNTS_COLLECTION, accountId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function createClientService(values, userId) {
  const payload = buildServicePayload(values, userId);
  const ref = await addDoc(collection(clientDb, CLIENT_SERVICES_COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateClientService(serviceId, values, userId) {
  const payload = buildServicePayload(values, userId);
  delete payload.createdBy;
  await updateDoc(doc(clientDb, CLIENT_SERVICES_COLLECTION, serviceId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function renewClientService(service, userId, referenceDate = new Date()) {
  if (!service?.id) throw new Error('A service record is required to renew.');
  if (service.billingType !== 'Recurring' || service.billingCycle === 'None') {
    throw new Error('Only recurring services with a billing cycle can be renewed.');
  }
  const today = toDateInputValue(referenceDate);
  const baseDate = service.expiryDate && service.expiryDate >= today ? service.expiryDate : today;
  const nextExpiryDate = addBillingCycle(baseDate, service.billingCycle);
  if (!nextExpiryDate) throw new Error('Could not calculate the next expiry date.');
  await updateDoc(doc(clientDb, CLIENT_SERVICES_COLLECTION, service.id), {
    expiryDate: nextExpiryDate,
    lastRenewedAt: today,
    status: 'Active',
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
  return nextExpiryDate;
}

export async function createCatalogueItem(values, userId) {
  const payload = buildCataloguePayload(values, userId);
  const ref = await addDoc(collection(clientDb, CLIENT_CATALOGUE_COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  return ref.id;
}

export async function updateCatalogueItem(itemId, values, userId) {
  const payload = buildCataloguePayload(values, userId);
  delete payload.createdBy;
  await updateDoc(doc(clientDb, CLIENT_CATALOGUE_COLLECTION, itemId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

export async function setCatalogueActive(itemId, active, userId) {
  await updateDoc(doc(clientDb, CLIENT_CATALOGUE_COLLECTION, itemId), {
    active: active === true,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
}

/** Explicit, one-time import; never overwrites an existing catalogue. */
export async function importStarterCatalogue(userId) {
  const existing = await getDocs(collection(clientDb, CLIENT_CATALOGUE_COLLECTION));
  if (!existing.empty) return 0;
  const batch = writeBatch(clientDb);
  STARTER_CATALOGUE.forEach((item) => {
    const ref = doc(collection(clientDb, CLIENT_CATALOGUE_COLLECTION));
    batch.set(ref, {
      ...buildCataloguePayload(item, userId),
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  await batch.commit();
  return STARTER_CATALOGUE.length;
}
