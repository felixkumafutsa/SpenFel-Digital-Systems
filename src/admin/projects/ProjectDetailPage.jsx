import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, ArrowLeft, Check, Loader2, Pencil, Plus } from 'lucide-react';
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

function DetailItem({ label, value, children }) {
  return <div className="crm-detail-item"><dt>{label}</dt><dd>{children || value || '—'}</dd></div>;
}

const EMPTY_TASK = { title: '', description: '', assignee: '', status: 'To do', priority: 'Medium', startDate: '', dueDate: '' };
const EMPTY_MILESTONE = { title: '', dueDate: '', status: 'Planned', deliverable: '', acceptanceNotes: '' };

export default function ProjectDetailPage({ projectId: projectIdProp }) {
  const { projectId: routeProjectId } = useParams();
  const projectId = projectIdProp || routeProjectId;
  const navigate = useNavigate();
  const notify = useCrmToast();
  const [projectState, setProjectState] = useState({ status: 'loading', project: null });
  const [tasks, setTasks] = useState([]);
  const [milestones, setMilestones] = useState([]);
  const [showEdit, setShowEdit] = useState(false);
  const [taskForm, setTaskForm] = useState(EMPTY_TASK);
  const [milestoneForm, setMilestoneForm] = useState(EMPTY_MILESTONE);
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
    return () => { unsubTasks(); unsubMilestones(); };
  }, [projectId]);

  const project = projectState.project;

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
    } catch (error) {
      console.error(error);
      notify('Could not update task.', 'error');
    }
  };

  const quickUpdateMilestone = async (milestone, patch) => {
    try {
      await updateProjectMilestone(milestone.id, { ...milestone, ...patch }, auth.currentUser?.uid || null);
    } catch (error) {
      console.error(error);
      notify('Could not update milestone.', 'error');
    }
  };

  if (projectState.status === 'loading') return <CrmSkeleton variant="detail" count={4} />;
  if (projectState.status === 'missing') {
    return <div className="admin-empty"><AlertCircle size={22} /><strong>Project not found</strong><span>This delivery project may not exist or you may not have access.</span><button type="button" className="admin-button admin-button--quiet" onClick={() => navigate('/admin/projects')}>Back to projects</button></div>;
  }
  if (projectState.status === 'error' || !project) {
    return <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />Could not load this project.</div>;
  }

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

      <div className="crm-detail-grid">
        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">PROJECT</p><h2>Overview</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Status"><span className={`crm-badge crm-badge--${String(project.status || 'proposed').toLowerCase().replace(/[^a-z]+/g, '-')}`}>{project.status || 'Proposed'}</span></DetailItem>
            <DetailItem label="Client" value={project.clientName} />
            <DetailItem label="Owner" value={project.ownerId} />
            <DetailItem label="Team" value={(project.teamMemberIds || []).join(', ')} />
            <DetailItem label="Start date" value={formatDate(project.startDate)} />
            <DetailItem label="Target end" value={formatDate(project.targetEndDate)} />
          </dl>
        </section>

        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">COMMERCIALS</p><h2>Budget and value</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Contract value" value={project.contractValue != null ? formatCurrency(project.contractValue, project.currency) : '—'} />
            <DetailItem label="Budget" value={project.budgetAmount != null ? formatCurrency(project.budgetAmount, project.currency) : '—'} />
            <DetailItem label="Currency" value={project.currency || 'MWK'} />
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
          <div className="admin-card__heading"><div><p className="admin-kicker">MILESTONES</p><h2>Milestones</h2></div></div>
          <form className="crm-inline-form" onSubmit={submitMilestone}>
            <input className="admin-input" placeholder="Milestone title" value={milestoneForm.title} onChange={(e) => setMilestoneForm((c) => ({ ...c, title: e.target.value }))} />
            <input className="admin-input" type="date" value={milestoneForm.dueDate} onChange={(e) => setMilestoneForm((c) => ({ ...c, dueDate: e.target.value }))} />
            <select className="admin-input" value={milestoneForm.status} onChange={(e) => setMilestoneForm((c) => ({ ...c, status: e.target.value }))}>{MILESTONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <button type="submit" className="admin-button admin-button--quiet" disabled={savingMilestone}>{savingMilestone ? <Loader2 className="admin-spin" size={15} /> : <Plus size={15} />} Add</button>
          </form>
          {milestoneError && <div className="crm-field-error">{milestoneError}</div>}
          {milestones.length === 0 ? <div className="admin-empty admin-empty--compact"><strong>No milestones yet</strong><span>Add key delivery milestones.</span></div> : (
            <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Milestone</th><th>Due</th><th>Status</th><th>Deliverable</th></tr></thead><tbody>
              {milestones.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.title}</strong></td>
                  <td>{formatDate(m.dueDate)}</td>
                  <td><select className="crm-inline-select" value={m.status || 'Planned'} onChange={(e) => quickUpdateMilestone(m, { status: e.target.value })}>{MILESTONE_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                  <td>{m.deliverable || '—'}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </section>

        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">TASKS</p><h2>Tasks</h2></div></div>
          <form className="crm-inline-form" onSubmit={submitTask}>
            <input className="admin-input" placeholder="Task title" value={taskForm.title} onChange={(e) => setTaskForm((c) => ({ ...c, title: e.target.value }))} />
            <input className="admin-input" placeholder="Assignee" value={taskForm.assignee} onChange={(e) => setTaskForm((c) => ({ ...c, assignee: e.target.value }))} />
            <select className="admin-input" value={taskForm.status} onChange={(e) => setTaskForm((c) => ({ ...c, status: e.target.value }))}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <select className="admin-input" value={taskForm.priority} onChange={(e) => setTaskForm((c) => ({ ...c, priority: e.target.value }))}>{TASK_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
            <input className="admin-input" type="date" value={taskForm.dueDate} onChange={(e) => setTaskForm((c) => ({ ...c, dueDate: e.target.value }))} />
            <button type="submit" className="admin-button admin-button--quiet" disabled={savingTask}>{savingTask ? <Loader2 className="admin-spin" size={15} /> : <Plus size={15} />} Add</button>
          </form>
          {taskError && <div className="crm-field-error">{taskError}</div>}
          {tasks.length === 0 ? <div className="admin-empty admin-empty--compact"><strong>No tasks yet</strong><span>Add delivery tasks and assign owners.</span></div> : (
            <div className="admin-table-scroll"><table className="admin-table"><thead><tr><th>Task</th><th>Assignee</th><th>Status</th><th>Priority</th><th>Due</th></tr></thead><tbody>
              {tasks.map((task) => (
                <tr key={task.id}>
                  <td><strong>{task.title}</strong>{task.description && <div className="crm-muted">{task.description}</div>}</td>
                  <td>{task.assignee || '—'}</td>
                  <td><select className="crm-inline-select" value={task.status || 'To do'} onChange={(e) => quickUpdateTask(task, { status: e.target.value })}>{TASK_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                  <td><select className="crm-inline-select" value={task.priority || 'Medium'} onChange={(e) => quickUpdateTask(task, { priority: e.target.value })}>{TASK_PRIORITIES.map((s) => <option key={s} value={s}>{s}</option>)}</select></td>
                  <td>{formatDate(task.dueDate)}</td>
                </tr>
              ))}
            </tbody></table></div>
          )}
        </section>

        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">METADATA</p><h2>Record metadata</h2></div></div>
          <dl className="crm-detail-list crm-detail-list--meta">
            <DetailItem label="Created" value={formatDateTime(project.createdAt)} />
            <DetailItem label="Updated" value={formatDateTime(project.updatedAt)} />
            <DetailItem label="Created by" value={project.createdBy || '—'} />
            <DetailItem label="Updated by" value={project.updatedBy || '—'} />
            <DetailItem label="Record ID" value={project.id} />
          </dl>
        </section>
      </div>

      {showEdit && <ProjectForm project={project} onClose={() => setShowEdit(false)} onSaved={(message) => notify(message, 'success')} />}
    </>
  );
}
