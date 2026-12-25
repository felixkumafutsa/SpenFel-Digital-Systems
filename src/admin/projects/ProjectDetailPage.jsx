import React, { useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Loader2, Pencil, Plus, Wallet, X } from 'lucide-react';
import { auth } from '../../firebase';
import {
  createProjectMilestone,
  createProjectTask,
  subscribeDeliveryProject,
  subscribeProjectMilestones,
  subscribeProjectTasks,
  updateProjectMilestone,
  updateProjectTask,
} from './projectService';
import { MILESTONE_STATUSES, TASK_PRIORITIES, TASK_STATUSES } from './projectConstants';
import { formatCurrency, formatDate, formatDateTime, validateMilestone, validateTask } from './projectUtils';
import ProjectForm from './ProjectForm';
import { CrmSkeleton, useCrmToast } from '../crm/CrmUi';
import { subscribeFinanceTransactions } from '../finance/financeService';
import { formatMoney } from '../finance/financeUtils';
import { buildProjectCosts } from '../finance/financeCorrectionUtils';

function DetailItem({ label, value, children }) {
  const content = children !== undefined && children !== null && children !== false ? children : value;
  return <div className="crm-detail-item"><dt>{label}</dt><dd>{content ?? '—'}</dd></div>;
}

const EMPTY_TASK = { title: '', description: '', assignee: '', status: 'To do', priority: 'Medium', startDate: '', dueDate: '' };
const EMPTY_MILESTONE = { title: '', dueDate: '', status: 'Planned', deliverable: '', acceptanceNotes: '' };
const TABS = ['overview', 'tasks', 'milestones', 'finance', 'activity'];

function tone(status) {
  const value = String(status || '').toLowerCase();
  if (['done', 'completed', 'active', 'posted', 'reconciled'].includes(value)) return 'green';
  if (['blocked', 'missed', 'cancelled', 'void'].includes(value)) return 'red';
  if (['in progress', 'proposed', 'planned'].includes(value)) return 'blue';
  return 'amber';
}

function dueLabel(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  const days = Math.round((date - new Date(new Date().toDateString())) / 86400000);
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`;
  if (days === 0) return 'Due today';
  if (days <= 7) return `Due in ${days} day${days === 1 ? '' : 's'}`;
  return '';
}

export default function ProjectDetailPage({ projectId: projectIdProp }) {
  const { projectId: routeProjectId } = useParams();
  const projectId = projectIdProp || routeProjectId;
  const navigate = useNavigate();
  const notify = useCrmToast();
  const [projectState, setProjectState] = useState({ status: 'loading', project: null });
  const [tasks, setTasks] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [transactions, setTransactions] = useState([]);
  const [activeTab, setActiveTab] = useState('overview');
  const [showEdit, setShowEdit] = useState(false);
  const [taskForm, setTaskForm] = useState(EMPTY_TASK);
  const [milestoneForm, setMilestoneForm] = useState(EMPTY_MILESTONE);
  const [editingTaskId, setEditingTaskId] = useState('');
  const [editingMilestoneId, setEditingMilestoneId] = useState('');
  const [taskDraft, setTaskDraft] = useState(EMPTY_TASK);
  const [milestoneDraft, setMilestoneDraft] = useState(EMPTY_MILESTONE);
  const [savingTask, setSavingTask] = useState(false);
  const [savingMilestone, setSavingMilestone] = useState(false);
  const [taskError, setTaskError] = useState('');
  const [milestoneError, setMilestoneError] = useState('');

  useEffect(() => {
    if (!projectId) return undefined;
    return subscribeDeliveryProject(projectId, (project) => setProjectState({ status: project ? 'ready' : 'missing', project }), () => {
      setProjectState({ status: 'error', project: null });
    });
  }, [projectId]);

  useEffect(() => {
    if (!projectId) return undefined;
    const unsubTasks = subscribeProjectTasks(projectId, setTasks, (error) => console.error(error));
    const unsubMilestones = subscribeProjectMilestones(projectId, setMilestones, (error) => console.error(error));
    const unsubTx = subscribeFinanceTransactions(setTransactions, (error) => console.error(error), { projectId, max: 500 });
    return () => { unsubTasks(); unsubMilestones(); unsubTx(); };
  }, [projectId]);

  const project = projectState.project;
  const linkedTransactions = useMemo(() => transactions.filter((tx) => tx.projectId === projectId), [transactions, projectId]);
  const costSummary = useMemo(() => buildProjectCosts(transactions, projectId), [transactions, projectId]);
  const hasBudget = project?.budgetAmount != null && project.budgetAmount !== '';
  const budget = hasBudget ? Number(project.budgetAmount) : NaN;
  const remaining = Number.isFinite(budget) ? budget - costSummary.actual : null;

  const activity = useMemo(() => {
    const items = [];
    if (project?.createdAt) items.push({ id: 'project-created', when: project.createdAt, title: 'Project created', detail: project.name });
    if (project?.updatedAt) items.push({ id: 'project-updated', when: project.updatedAt, title: 'Project updated', detail: `Status: ${project.status || 'Proposed'}` });
    tasks.forEach((task) => {
      if (task.updatedAt || task.createdAt) items.push({ id: `task-${task.id}`, when: task.updatedAt || task.createdAt, title: `Task: ${task.title}`, detail: `${task.status || 'To do'}${task.assignee ? ` · ${task.assignee}` : ''}` });
    });
    milestones.forEach((milestone) => {
      if (milestone.updatedAt || milestone.createdAt) items.push({ id: `ms-${milestone.id}`, when: milestone.updatedAt || milestone.createdAt, title: `Milestone: ${milestone.title}`, detail: `${milestone.status || 'Planned'}${milestone.dueDate ? ` · due ${formatDate(milestone.dueDate)}` : ''}` });
    });
    linkedTransactions.forEach((tx) => {
      items.push({ id: `tx-${tx.id}`, when: tx.updatedAt || tx.createdAt, title: `Finance: ${tx.description || tx.reference || tx.type}`, detail: `${tx.status} · ${formatMoney(tx.baseAmount, tx.currency)}` });
    });
    return items.sort((a, b) => {
      const av = a.when?.toDate ? a.when.toDate().getTime() : new Date(a.when || 0).getTime();
      const bv = b.when?.toDate ? b.when.toDate().getTime() : new Date(b.when || 0).getTime();
      return bv - av;
    }).slice(0, 20);
  }, [project, tasks, milestones, linkedTransactions]);

  const submitTask = async (event) => {
    event.preventDefault();
    const errors = validateTask(taskForm);
    if (Object.keys(errors).length) { setTaskError(Object.values(errors)[0]); return; }
    setSavingTask(true);
    setTaskError('');
    try {
      await createProjectTask(projectId, taskForm, auth.currentUser?.uid || null);
      setTaskForm(EMPTY_TASK);
      notify('Task added.', 'success');
    } catch (error) {
      console.error(error);
      setTaskError('Could not add task.');
    } finally {
      setSavingTask(false);
    }
  };

  const submitMilestone = async (event) => {
    event.preventDefault();
    const errors = validateMilestone(milestoneForm);
    if (Object.keys(errors).length) { setMilestoneError(Object.values(errors)[0]); return; }
    setSavingMilestone(true);
    setMilestoneError('');
    try {
      await createProjectMilestone(projectId, milestoneForm, auth.currentUser?.uid || null);
      setMilestoneForm(EMPTY_MILESTONE);
      notify('Milestone added.', 'success');
    } catch (error) {
      console.error(error);
      setMilestoneError('Could not add milestone.');
    } finally {
      setSavingMilestone(false);
    }
  };

  const quickUpdateTask = async (task, patch) => {
    try {
      await updateProjectTask(task.id, { ...task, ...patch }, auth.currentUser?.uid || null);
      return true;
    } catch (error) {
      console.error(error);
      notify('Could not update task. Your changes were kept in the editor.', 'error');
      return false;
    }
  };
  const quickUpdateMilestone = async (milestone, patch) => {
    try {
      await updateProjectMilestone(milestone.id, { ...milestone, ...patch }, auth.currentUser?.uid || null);
      return true;
    } catch (error) {
      console.error(error);
      notify('Could not update milestone. Your changes were kept in the editor.', 'error');
      return false;
    }
  };

  const startTaskEdit = (task) => {
    setEditingTaskId(task.id);
    setTaskDraft({ title: task.title || '', description: task.description || '', assignee: task.assignee || '', status: task.status || 'To do', priority: task.priority || 'Medium', startDate: task.startDate || '', dueDate: task.dueDate || '' });
  };
  const saveTaskEdit = async (task) => {
    const errors = validateTask(taskDraft);
    if (Object.keys(errors).length) return notify(Object.values(errors)[0], 'error');
    if (await quickUpdateTask(task, taskDraft)) {
      setEditingTaskId('');
      notify('Task updated.', 'success');
    }
  };
  const startMilestoneEdit = (milestone) => {
    setEditingMilestoneId(milestone.id);
    setMilestoneDraft({ title: milestone.title || '', dueDate: milestone.dueDate || '', status: milestone.status || 'Planned', deliverable: milestone.deliverable || '', acceptanceNotes: milestone.acceptanceNotes || '' });
  };
  const saveMilestoneEdit = async (milestone) => {
    const errors = validateMilestone(milestoneDraft);
    if (Object.keys(errors).length) return notify(Object.values(errors)[0], 'error');
    if (await quickUpdateMilestone(milestone, milestoneDraft)) {
      setEditingMilestoneId('');
      notify('Milestone updated.', 'success');
    }
  };

  if (projectState.status === 'loading') return <CrmSkeleton variant="detail" count={4} />;
  if (projectState.status === 'missing') {
    return <div className="admin-empty"><AlertCircle size={22} /><strong>Project not found</strong><span>This delivery project may not exist or you may not have access.</span><button type="button" className="admin-button admin-button--quiet" onClick={() => navigate('/admin/projects')}>Back to projects</button></div>;
  }
  if (projectState.status === 'error' || !project) {
    return <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />Could not load this project.</div>;
  }

  const taskDone = tasks.filter((t) => t.status === 'Done').length;
  const milestoneDone = milestones.filter((m) => m.status === 'Completed').length;

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker"><Link to="/admin/projects" className="crm-breadcrumb"><ArrowLeft size={14} /> Delivery projects</Link></p>
          <h1>{project.name}</h1>
          <p>{project.clientName || 'No client'}{project.projectCode ? ` · ${project.projectCode}` : ''}</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setShowEdit(true)}><Pencil size={16} /> Edit project</button>
        </div>
      </div>

      <div className="finance-tabs" role="tablist" aria-label="Project sections">
        {TABS.map((tab) => (
          <button key={tab} type="button" role="tab" aria-selected={activeTab === tab} className={`finance-tab${activeTab === tab ? ' is-active' : ''}`} onClick={() => setActiveTab(tab)}>
            {tab.charAt(0).toUpperCase() + tab.slice(1)}
            {tab === 'tasks' ? <span className="finance-tab__count">{tasks.length}</span> : null}
            {tab === 'milestones' ? <span className="finance-tab__count">{milestones.length}</span> : null}
          </button>
        ))}
      </div>

      {activeTab === 'overview' && (
        <div className="crm-detail-grid">
          <section className="admin-card">
            <div className="admin-card__heading"><div><p className="admin-kicker">PROJECT</p><h2>Overview</h2></div></div>
            <dl className="crm-detail-list">
              <DetailItem label="Status"><span className={`crm-badge crm-badge--${tone(project.status)}`}>{project.status || 'Proposed'}</span></DetailItem>
              <DetailItem label="Client" value={project.clientName} />
              <DetailItem label="Owner" value={project.ownerId} />
              <DetailItem label="Team" value={Array.isArray(project.teamMemberIds) ? project.teamMemberIds.join(', ') : String(project.teamMemberIds || '')} />
              <DetailItem label="Start date" value={formatDate(project.startDate)} />
              <DetailItem label="Target end" value={formatDate(project.targetEndDate)} />
            </dl>
          </section>

          <section className="admin-card">
            <div className="admin-card__heading"><div><p className="admin-kicker">COMMERCIALS</p><h2>Budget and value</h2></div></div>
            <dl className="crm-detail-list">
              <DetailItem label="Contract value" value={project.contractValue != null ? formatCurrency(project.contractValue, project.currency) : '—'} />
              <DetailItem label="Budget" value={hasBudget ? formatCurrency(budget, project.currency) : '—'} />
              <DetailItem label="Actual cost (posted)">{formatMoney(costSummary.actual, project.currency || 'MWK')}</DetailItem>
              <DetailItem label="Remaining budget">{remaining == null ? '—' : <span className={remaining < 0 ? 'finance-amount is-negative' : 'finance-amount is-positive'}>{formatMoney(remaining, project.currency || 'MWK')}</span>}</DetailItem>
              <DetailItem label="Originating lead">{project.originatingLeadId ? <Link className="crm-link" to={`/admin/crm/leads/${project.originatingLeadId}`}>{project.originatingLeadId}</Link> : '—'}</DetailItem>
            </dl>
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading"><div><p className="admin-kicker">SCOPE</p><h2>Scope and deliverables</h2></div></div>
            <dl className="crm-detail-list">
              <DetailItem label="Scope" value={project.scope} />
              <DetailItem label="Deliverables" value={project.deliverables} />
              <DetailItem label="Notes" value={project.notes} />
            </dl>
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading"><div><p className="admin-kicker">PROGRESS</p><h2>Delivery snapshot</h2></div></div>
            <div className="finance-stat-grid project-snapshot-grid">
              <article className="crm-stat-card finance-stat-card"><div><p>Tasks done</p><strong>{taskDone}/{tasks.length}</strong><span className="finance-stat-card__meta">Delivery tasks</span></div></article>
              <article className="crm-stat-card finance-stat-card"><div><p>Milestones done</p><strong>{milestoneDone}/{milestones.length}</strong><span className="finance-stat-card__meta">Key checkpoints</span></div></article>
              <article className="crm-stat-card finance-stat-card"><div><p>Linked finance records</p><strong>{linkedTransactions.length}</strong><span className="finance-stat-card__meta">Posted + draft records</span></div></article>
            </div>
          </section>
        </div>
      )}

      {activeTab === 'tasks' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">TASKS</p><h2>Tasks</h2></div><span className="admin-count">{tasks.length}</span></div>
          <form className="crm-inline-form" onSubmit={submitTask}>
            <input className="admin-input" placeholder="Task title" maxLength={200} value={taskForm.title} onChange={(e) => setTaskForm((c) => ({ ...c, title: e.target.value }))} />
            <input className="admin-input" placeholder="Assignee" value={taskForm.assignee} onChange={(e) => setTaskForm((c) => ({ ...c, assignee: e.target.value }))} />
            <select className="admin-input" value={taskForm.status} onChange={(e) => setTaskForm((c) => ({ ...c, status: e.target.value }))}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <select className="admin-input" value={taskForm.priority} onChange={(e) => setTaskForm((c) => ({ ...c, priority: e.target.value }))}>{TASK_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <input className="admin-input" type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm((c) => ({ ...c, dueDate: e.target.value }))} />
            <button type="submit" className="admin-button admin-button--quiet" disabled={savingTask}>{savingTask ? <Loader2 className="admin-spin" size={15} /> : <Plus size={15} />} Add</button>
          </form>
          {taskError && <div className="crm-field-error">{taskError}</div>}
          {tasks.length === 0 ? <div className="admin-empty admin-empty--compact"><strong>No tasks yet</strong><span>Add delivery tasks and assign owners.</span></div> : (
            <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Task</th><th>Assignee</th><th>Status</th><th>Priority</th><th>Due</th><th></th></tr></thead><tbody>
              {tasks.map((task) => (
                editingTaskId === task.id ? (
                  <tr key={task.id}>
                    <td><input className="admin-input" maxLength={200} value={taskDraft.title} onChange={(e) => setTaskDraft((c) => ({ ...c, title: e.target.value }))} /><input className="admin-input" style={{ marginTop: 8 }} placeholder="Description" maxLength={4000} value={taskDraft.description} onChange={(e) => setTaskDraft((c) => ({ ...c, description: e.target.value }))} /></td>
                    <td><input className="admin-input" value={taskDraft.assignee} onChange={(e) => setTaskDraft((c) => ({ ...c, assignee: e.target.value }))} /></td>
                    <td><select className="crm-inline-select" value={taskDraft.status} onChange={(e) => setTaskDraft((c) => ({ ...c, status: e.target.value }))}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td><select className="crm-inline-select" value={taskDraft.priority} onChange={(e) => setTaskDraft((c) => ({ ...c, priority: e.target.value }))}>{TASK_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td><input className="admin-input" type="date" value={taskDraft.dueDate} onChange={(e) => setTaskDraft((c) => ({ ...c, dueDate: e.target.value }))} /></td>
                    <td className="finance-row-actions"><button type="button" className="admin-icon-button" aria-label="Save task" onClick={() => saveTaskEdit(task)}><Check size={15} /></button><button type="button" className="admin-icon-button" aria-label="Cancel task edit" onClick={() => setEditingTaskId('')}><X size={15} /></button></td>
                  </tr>
                ) : (
                  <tr key={task.id}>
                    <td><strong>{task.title}</strong>{task.description && <div className="crm-muted">{task.description}</div>}</td>
                    <td>{task.assignee || '—'}</td>
                    <td><select className="crm-inline-select" value={task.status || 'To do'} onChange={(e) => quickUpdateTask(task, { status: e.target.value })}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td><select className="crm-inline-select" value={task.priority || 'Medium'} onChange={(e) => quickUpdateTask(task, { priority: e.target.value })}>{TASK_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td>{formatDate(task.dueDate)}{dueLabel(task.dueDate) && task.status !== 'Done' ? <div className="crm-field-error">{dueLabel(task.dueDate)}</div> : null}</td>
                    <td><button type="button" className="admin-icon-button" aria-label="Edit task" onClick={() => startTaskEdit(task)}><Pencil size={15} /></button></td>
                  </tr>
                )
              ))}
            </tbody></table></div>
          )}
        </section>
      )}

      {activeTab === 'milestones' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">MILESTONES</p><h2>Milestones</h2></div><span className="admin-count">{milestones.length}</span></div>
          <form className="crm-inline-form" onSubmit={submitMilestone}>
            <input className="admin-input" placeholder="Milestone title" maxLength={200} value={milestoneForm.title} onChange={(e) => setMilestoneForm((c) => ({ ...c, title: e.target.value }))} />
            <input className="admin-input" type="date" value={milestoneForm.dueDate} onChange={(e) => setMilestoneForm((c) => ({ ...c, dueDate: e.target.value }))} />
            <select className="admin-input" value={milestoneForm.status} onChange={(e) => setMilestoneForm((c) => ({ ...c, status: e.target.value }))}>{MILESTONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <input className="admin-input" placeholder="Deliverable" maxLength={2000} value={milestoneForm.deliverable} onChange={(e) => setMilestoneForm((c) => ({ ...c, deliverable: e.target.value }))} />
            <button type="submit" className="admin-button admin-button--quiet" disabled={savingMilestone}>{savingMilestone ? <Loader2 className="admin-spin" size={15} /> : <Plus size={15} />} Add</button>
          </form>
          {milestoneError && <div className="crm-field-error">{milestoneError}</div>}
          {milestones.length === 0 ? <div className="admin-empty admin-empty--compact"><strong>No milestones yet</strong><span>Add key delivery milestones.</span></div> : (
            <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Milestone</th><th>Due</th><th>Status</th><th>Deliverable</th><th></th></tr></thead><tbody>
              {milestones.map((m) => (
                editingMilestoneId === m.id ? (
                  <tr key={m.id}>
                    <td><input className="admin-input" maxLength={200} value={milestoneDraft.title} onChange={(e) => setMilestoneDraft((c) => ({ ...c, title: e.target.value }))} /></td>
                    <td><input className="admin-input" type="date" value={milestoneDraft.dueDate} onChange={(e) => setMilestoneDraft((c) => ({ ...c, dueDate: e.target.value }))} /></td>
                    <td><select className="crm-inline-select" value={milestoneDraft.status} onChange={(e) => setMilestoneDraft((c) => ({ ...c, status: e.target.value }))}>{MILESTONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td><input className="admin-input" maxLength={2000} value={milestoneDraft.deliverable} onChange={(e) => setMilestoneDraft((c) => ({ ...c, deliverable: e.target.value }))} /></td>
                    <td className="finance-row-actions"><button type="button" className="admin-icon-button" aria-label="Save milestone" onClick={() => saveMilestoneEdit(m)}><Check size={15} /></button><button type="button" className="admin-icon-button" aria-label="Cancel milestone edit" onClick={() => setEditingMilestoneId('')}><X size={15} /></button></td>
                  </tr>
                ) : (
                  <tr key={m.id}>
                    <td><strong>{m.title}</strong>{m.acceptanceNotes ? <div className="crm-muted">{m.acceptanceNotes}</div> : null}</td>
                    <td>{formatDate(m.dueDate)}{dueLabel(m.dueDate) && m.status !== 'Completed' ? <div className="crm-field-error">{dueLabel(m.dueDate)}</div> : null}</td>
                    <td><select className="crm-inline-select" value={m.status || 'Planned'} onChange={(e) => quickUpdateMilestone(m, { status: e.target.value })}>{MILESTONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                    <td>{m.deliverable || '—'}</td>
                    <td><button type="button" className="admin-icon-button" aria-label="Edit milestone" onClick={() => startMilestoneEdit(m)}><Pencil size={15} /></button></td>
                  </tr>
                )
              ))}
            </tbody></table></div>
          )}
        </section>
      )}

      {activeTab === 'finance' && (
        <div className="crm-detail-grid">
          <section className="admin-card">
            <div className="admin-card__heading"><div><p className="admin-kicker">BUDGET</p><h2>Budget vs actual</h2></div></div>
            <dl className="crm-detail-list">
              <DetailItem label="Budget">{hasBudget ? formatCurrency(budget, project.currency) : '—'}</DetailItem>
              <DetailItem label="Actual cost (posted)">{formatMoney(costSummary.actual, project.currency || 'MWK')}</DetailItem>
              <DetailItem label="Remaining">{remaining == null ? '—' : <span className={remaining < 0 ? 'finance-amount is-negative' : 'finance-amount is-positive'}>{formatMoney(remaining, project.currency || 'MWK')}</span>}</DetailItem>
              <DetailItem label="Cost records">{costSummary.costCount}</DetailItem>
            </dl>
            {Number.isFinite(budget) && budget > 0 && (
              <div className="finance-fund-row" style={{ marginTop: 16 }}>
                <div className="finance-fund-row__top"><span>Budget used</span><strong>{Math.min(999, Math.round((costSummary.actual / budget) * 100))}%</strong></div>
                <div className="finance-fund-row__track"><div className={`finance-fund-row__fill ${costSummary.actual > budget ? 'is-negative' : ''}`} style={{ width: `${Math.min(100, (costSummary.actual / budget) * 100)}%` }} /></div>
              </div>
            )}
          </section>

          <section className="admin-card crm-detail-full">
            <div className="admin-card__heading"><div><p className="admin-kicker">LINKED TRANSACTIONS</p><h2>Finance records for this project</h2></div><Link className="admin-button admin-button--quiet admin-button--small" to="/admin/finance"><Wallet size={14} /> Open finance</Link></div>
            {linkedTransactions.length === 0 ? (
              <div className="admin-empty admin-empty--compact"><Wallet size={24} /><strong>No linked finance records</strong><span>Record a transaction in Finance and set its Project field to this project ID ({project.id}).</span></div>
            ) : (
              <div className="admin-table-scroll"><table className="admin-table finance-table"><thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Amount</th><th>Status</th></tr></thead><tbody>
                {linkedTransactions.map((tx) => (
                  <tr key={tx.id}>
                    <td>{formatDate(tx.date)}</td>
                    <td><strong>{tx.description || tx.reference || 'Transaction'}</strong><div className="crm-muted">{tx.reference || 'No reference'}</div></td>
                    <td><span className={`crm-badge crm-badge--${tone(tx.type)}`}>{tx.type}</span></td>
                    <td className={tx.type === 'Expense' ? 'finance-amount is-negative' : tx.type === 'Income' ? 'finance-amount is-positive' : ''}>{formatMoney((Number(tx.baseAmount) || 0) + (Number(tx.feeAmount) || 0), tx.currency || project.currency || 'MWK')}</td>
                    <td><span className={`crm-badge crm-badge--${tone(tx.status)}`}>{tx.status}</span></td>
                  </tr>
                ))}
              </tbody></table></div>
            )}
          </section>
        </div>
      )}

      {activeTab === 'activity' && (
        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">ACTIVITY</p><h2>Recent activity</h2></div></div>
          {activity.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><strong>No activity yet</strong><span>Project, task, milestone, and linked finance updates will appear here.</span></div>
          ) : (
            <div className="project-activity-list">
              {activity.map((item) => (
                <div key={item.id} className="project-activity-item">
                  <div className="project-activity-item__dot" />
                  <div>
                    <strong>{item.title}</strong>
                    <div className="crm-muted">{item.detail}</div>
                  </div>
                  <span className="crm-muted project-activity-item__time">{formatDateTime(item.when)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {showEdit && <ProjectForm project={project} onClose={() => setShowEdit(false)} onSaved={(message) => notify(message, 'success')} />}
    </>
  );
}
