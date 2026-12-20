import { initializeApp } from 'firebase/app';
import { connectAuthEmulator, getAuth } from 'firebase/auth';
import { connectFirestoreEmulator, getFirestore } from 'firebase/firestore';

export const PROJECT_ID = process.env.CRM_EMULATOR_PROJECT_ID || 'spenfel-5b47c';
export const AUTH_EMULATOR = 'http://127.0.0.1:9099';
export const FIRESTORE_EMULATOR = 'http://127.0.0.1:8080';
export const STORAGE_EMULATOR = 'http://127.0.0.1:9199';

export const ADMIN_EMAIL = process.env.CRM_ADMIN_EMAIL || 'admin@spenfel.local';
export const ADMIN_PASSWORD = process.env.CRM_ADMIN_PASSWORD || 'Admin123!';
export const NON_ADMIN_EMAIL = process.env.CRM_TEST_EMAIL || 'non-admin@spenfel.local';
export const NON_ADMIN_PASSWORD = process.env.CRM_TEST_PASSWORD || 'Test1234!';

const AUTH_API = `${AUTH_EMULATOR}/identitytoolkit.googleapis.com/v1`;
const FIRESTORE_API = `${FIRESTORE_EMULATOR}/v1/projects/${PROJECT_ID}/databases/(default)/documents`;

export function firebaseTestConfig() {
  return {
    apiKey: 'demo-api-key',
    authDomain: 'demo-spenfel.firebaseapp.com',
    projectId: PROJECT_ID,
    appId: '1:000000000000:web:demo',
  };
}

export async function ensureEmulators() {
  const checks = [
    ['Auth', `${AUTH_EMULATOR}/`],
    ['Firestore', `${FIRESTORE_EMULATOR}/`],
  ];
  for (const [name, url] of checks) {
    try {
      const response = await fetch(url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
    } catch (error) {
      throw new Error(
        `${name} emulator is not reachable at ${url}. Start it with "npm run emulators" and retry. (${error.message})`,
      );
    }
  }
}

async function authRequest(path, body) {
  const response = await fetch(`${AUTH_API}/${path}?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
  const payload = await response.json().catch(() => ({}));
  return { ok: response.ok, status: response.status, payload };
}

/**
 * Creates the Auth emulator user if needed, then signs in so the account and
 * password are known. Returns the emulator UID.
 */
export async function ensureAuthUser(email, password) {
  const signUp = await authRequest('accounts:signUp', {
    email,
    password,
    returnSecureToken: true,
  });
  if (signUp.ok && signUp.payload.localId) return signUp.payload.localId;

  const signIn = await authRequest('accounts:signInWithPassword', {
    email,
    password,
    returnSecureToken: true,
  });
  if (signIn.ok && signIn.payload.localId) return signIn.payload.localId;

  const message = signIn.payload?.error?.message || signUp.payload?.error?.message || 'unknown error';
  throw new Error(`Could not create or sign in the emulator user ${email}: ${message}`);
}

async function adminFirestoreRequest(path, options = {}) {
  const response = await fetch(`${FIRESTORE_API}/${path}`, {
    ...options,
    headers: {
      Authorization: 'Bearer owner',
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
  });
  if (!response.ok) {
    const text = await response.text();
    throw new Error(`Emulator admin request failed (${response.status}): ${text.slice(0, 300)}`);
  }
  return response;
}

export async function setAdminGrant(uid, { active = true, role = 'admin' } = {}) {
  const mask = 'updateMask.fieldPaths=active&updateMask.fieldPaths=role';
  await adminFirestoreRequest(`admins/${encodeURIComponent(uid)}?${mask}`, {
    method: 'PATCH',
    body: JSON.stringify({
      fields: {
        active: { booleanValue: Boolean(active) },
        role: { stringValue: role },
      },
    }),
  });
}

export async function deleteAdminGrant(uid) {
  const response = await fetch(`${FIRESTORE_API}/admins/${encodeURIComponent(uid)}`, {
    method: 'DELETE',
    headers: { Authorization: 'Bearer owner' },
  });
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not delete admin grant for ${uid}: HTTP ${response.status}`);
  }
}

export async function deleteDocument(collectionName, id) {
  const response = await fetch(
    `${FIRESTORE_API}/${collectionName}/${encodeURIComponent(id)}`,
    { method: 'DELETE', headers: { Authorization: 'Bearer owner' } },
  );
  if (!response.ok && response.status !== 404) {
    throw new Error(`Could not delete ${collectionName}/${id}: HTTP ${response.status}`);
  }
}

/**
 * Creates an isolated Firebase app connected to the local emulators. A unique
 * name avoids clashing with the browser app or other test suites.
 */
export function initEmulatorApp(name = `crm-test-${Date.now()}`) {
  const app = initializeApp(firebaseTestConfig(), name);
  const auth = getAuth(app);
  connectAuthEmulator(auth, AUTH_EMULATOR, { disableWarnings: true });
  const db = getFirestore(app);
  connectFirestoreEmulator(db, '127.0.0.1', 8080);
  return { app, auth, db };
}

export function isPermissionDenied(error) {
  return error?.code === 'permission-denied' || /permission|insufficient/i.test(String(error?.message || ''));
}
