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
  updateDoc,
  where,
} from 'firebase/firestore';
import { db as appDb } from '../../firebase';
import { DELIVERY_PROJECTS_PAGE_SIZE } from './projectConstants';
import { normalizeText, sanitizeProject } from './projectUtils';

export const DELIVERY_PROJECTS_COLLECTION = 'deliveryProjects';
export const PROJECT_TASKS_COLLECTION = 'projectTasks';
export const PROJECT_MILESTONES_COLLECTION = 'projectMilestones';
export const CRM_LEADS_COLLECTION = 'crmLeads';

let projectDb = appDb;
export function setProjectDb(instance) { projectDb = instance; }

function mapDoc(item) { return { id: item.id, ...item.data() }; }

export function subscribeDeliveryProjects(onData, onError, { pageSize = DELIVERY_PROJECTS_PAGE_SIZE } = {}) {
  const q = query(collection(projectDb, DELIVERY_PROJECTS_COLLECTION), orderBy('updatedAt', 'desc'), limit(pageSize));
  return onSnapshot(q, (snapshot) => onData(snapshot.docs.map(mapDoc)), onError);
}

export function subscribeDeliveryProject(projectId, onData, onError) {
  return onSnapshot(doc(projectDb, DELIVERY_PROJECTS_COLLECTION, projectId), (snapshot) => {
    onData(snapshot.exists() ? mapDoc(snapshot) : null);
  }, onError);
}

export function subscribeProjectTasks(projectId, onData, onError) {
  const q = query(collection(projectDb, PROJECT_TASKS_COLLECTION), where('projectId', '==', projectId), orderBy('updatedAt', 'desc'));
  return onSnapshot(q, (snapshot) => onData(snapshot.docs.map(mapDoc)), onError);
}

export function subscribeProjectMilestones(projectId, onData, onError) {
  const q = query(collection(projectDb, PROJECT_MILESTONES_COLLECTION), where('projectId', '==', projectId), orderBy('dueDate', 'asc'));
  return onSnapshot(q, (snapshot) => onData(snapshot.docs.map(mapDoc)), onError);
}

export async function getDeliveryProject(projectId) {
  const snapshot = await getDoc(doc(projectDb, DELIVERY_PROJECTS_COLLECTION, projectId));
  return snapshot.exists() ? mapDoc(snapshot) : null;
}

export async function getProjectByOriginatingLead(leadId) {
  if (!leadId) return null;
  const snapshot = await getDocs(query(collection(projectDb, DELIVERY_PROJECTS_COLLECTION), where('originatingLeadId', '==', leadId), limit(1)));
  if (snapshot.empty) return null;
  return mapDoc(snapshot.docs[0]);
}

/** Readiness must not depend on the visible page of the projects list. */
export async function findTsogoloProject() {
  const snapshot = await getDocs(collection(projectDb, DELIVERY_PROJECTS_COLLECTION));
  return snapshot.docs.map(mapDoc).find((item) => /tsogolo\s+lathu/i.test(`${item.name || ''} ${item.clientName || ''}`)) || null;
}

export async function createDeliveryProject(values, userId) {
  const payload = sanitizeProject(values, userId);
  const ref = await addDoc(collection(projectDb, DELIVERY_PROJECTS_COLLECTION), {
    ...payload,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
  });
  return ref.id;
}

export async function updateDeliveryProject(projectId, values, userId) {
  const payload = sanitizeProject(values, userId);
  await updateDoc(doc(projectDb, DELIVERY_PROJECTS_COLLECTION, projectId), {
    ...payload,
    updatedAt: serverTimestamp(),
  });
}

/**
 * Idempotent conversion: one won lead -> one delivery project.
 * Uses a deterministic project document ID and a transaction.
 */
export async function createProjectFromLead(lead, userId, overrides = {}) {
  if (!lead?.id) throw new Error('A lead is required to create a project.');
  const projectId = `lead_${lead.id}`;
  const projectRef = doc(projectDb, DELIVERY_PROJECTS_COLLECTION, projectId);
  const leadRef = doc(projectDb, CRM_LEADS_COLLECTION, lead.id);

  const result = await runTransaction(projectDb, async (tx) => {
    // Firestore requires every read to happen before the first write.
    const existing = await tx.get(projectRef);
    const leadSnap = await tx.get(leadRef);
    if (existing.exists()) {
      return { id: existing.id, created: false };
    }
    // Defensive fallback for older/manual records: if the lead already points to a
    // converted project, do not create a duplicate.
    const linkedProjectId = leadSnap.exists() ? normalizeText(leadSnap.data()?.convertedProjectId) : '';
    if (linkedProjectId && linkedProjectId !== projectId) {
      const linkedRef = doc(projectDb, DELIVERY_PROJECTS_COLLECTION, linkedProjectId);
      const linkedSnap = await tx.get(linkedRef);
      if (linkedSnap.exists()) {
        return { id: linkedSnap.id, created: false };
      }
    }

    const estimatedValue = Number(lead.estimatedValue);
    const payload = sanitizeProject({
      name: `${normalizeText(lead.organisationName) || 'Client'} project`,
      clientName: normalizeText(lead.organisationName),
      status: 'Proposed',
      scope: normalizeText(lead.opportunityDescription),
      notes: [lead.productService ? `Service: ${lead.productService}` : '', lead.generalNotes ? `Lead notes: ${lead.generalNotes}` : ''].filter(Boolean).join('\n'),
      contractValue: Number.isFinite(estimatedValue) && estimatedValue >= 0 ? estimatedValue : '',
      currency: normalizeText(lead.currency) || 'MWK',
      originatingLeadId: lead.id,
      ...overrides,
    }, userId);

    tx.set(projectRef, {
      ...payload,
      originatingLeadId: lead.id,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
      createdBy: userId || null,
    });

    // Best-effort link marker on the lead (non-authoritative; project.originatingLeadId is authoritative).
    if (leadSnap.exists()) {
      tx.update(leadRef, {
        convertedProjectId: projectId,
        updatedAt: serverTimestamp(),
        updatedBy: userId || null,
      });
    }
    return { id: projectId, created: true };
  });

  return result;
}

export async function createProjectTask(projectId, values, userId) {
  const payload = {
    projectId,
    title: normalizeText(values.title),
    description: normalizeText(values.description),
    assignee: normalizeText(values.assignee),
    status: normalizeText(values.status) || 'To do',
    priority: normalizeText(values.priority) || 'Medium',
    startDate: normalizeText(values.startDate),
    dueDate: normalizeText(values.dueDate),
    completedAt: values.status === 'Done' ? (normalizeText(values.completedAt) || new Date().toISOString()) : null,
    sortOrder: Number.isFinite(Number(values.sortOrder)) ? Number(values.sortOrder) : 0,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
    updatedBy: userId || null,
  };
  const ref = await addDoc(collection(projectDb, PROJECT_TASKS_COLLECTION), payload);
  return ref.id;
}

export async function updateProjectTask(taskId, values, userId) {
  const payload = {
    title: normalizeText(values.title),
    description: normalizeText(values.description),
    assignee: normalizeText(values.assignee),
    status: normalizeText(values.status) || 'To do',
    priority: normalizeText(values.priority) || 'Medium',
    startDate: normalizeText(values.startDate),
    dueDate: normalizeText(values.dueDate),
    completedAt: values.status === 'Done' ? (normalizeText(values.completedAt) || new Date().toISOString()) : null,
    sortOrder: Number.isFinite(Number(values.sortOrder)) ? Number(values.sortOrder) : 0,
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  };
  await updateDoc(doc(projectDb, PROJECT_TASKS_COLLECTION, taskId), payload);
}

export async function createProjectMilestone(projectId, values, userId) {
  const ref = await addDoc(collection(projectDb, PROJECT_MILESTONES_COLLECTION), {
    projectId,
    title: normalizeText(values.title),
    dueDate: normalizeText(values.dueDate),
    status: normalizeText(values.status) || 'Planned',
    deliverable: normalizeText(values.deliverable),
    acceptanceNotes: normalizeText(values.acceptanceNotes),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    createdBy: userId || null,
    updatedBy: userId || null,
  });
  return ref.id;
}

export async function updateProjectMilestone(milestoneId, values, userId) {
  await updateDoc(doc(projectDb, PROJECT_MILESTONES_COLLECTION, milestoneId), {
    title: normalizeText(values.title),
    dueDate: normalizeText(values.dueDate),
    status: normalizeText(values.status) || 'Planned',
    deliverable: normalizeText(values.deliverable),
    acceptanceNotes: normalizeText(values.acceptanceNotes),
    updatedAt: serverTimestamp(),
    updatedBy: userId || null,
  });
}
