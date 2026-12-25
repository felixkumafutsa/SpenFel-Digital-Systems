import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, Briefcase, Plus, RefreshCw, Search } from 'lucide-react';
import { findTsogoloProject, subscribeDeliveryProjects } from './projectService';
import { DELIVERY_PROJECTS_PAGE_SIZE, DELIVERY_PROJECT_STATUSES } from './projectConstants';
import { formatDate, formatMoneyOrDash } from './projectUtils';
import { getTsogoloReadiness } from '../finance/financeSetupNotes';
import ProjectForm from './ProjectForm';
import { CrmSkeleton, useCrmToast } from '../crm/CrmUi';

export default function ProjectsPage() {
  const notify = useCrmToast();
  const [state, setState] = useState({ status: 'loading', records: [], error: '' });
  const [queryText, setQueryText] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [showForm, setShowForm] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [pageSize, setPageSize] = useState(DELIVERY_PROJECTS_PAGE_SIZE);
  const [tsogoloProject, setTsogoloProject] = useState(null);

  useEffect(() => {
    setState((current) => ({ ...current, status: 'loading', error: '' }));
    const unsubscribe = subscribeDeliveryProjects((records) => {
      setState({ status: 'ready', records, error: '' });
    }, (error) => {
      console.error('Failed to load delivery projects:', error);
      setState({ status: 'error', records: [], error: 'Could not load delivery projects. Check your connection and permissions.' });
    }, { pageSize });
    return unsubscribe;
  }, [refreshKey, pageSize]);

  useEffect(() => {
    let cancelled = false;
    findTsogoloProject().then((project) => {
      if (!cancelled) setTsogoloProject(project);
    }).catch((error) => {
      console.warn('Could not check Tsogolo readiness:', error);
      if (!cancelled) setTsogoloProject(null);
    });
    return () => { cancelled = true; };
  }, [refreshKey]);

  const filtered = useMemo(() => {
    const needle = queryText.trim().toLowerCase();
    return state.records.filter((record) => {
      if (statusFilter && record.status !== statusFilter) return false;
      if (!needle) return true;
      return [record.name, record.clientName, record.projectCode, record.ownerId, record.status]
        .some((value) => String(value || '').toLowerCase().includes(needle));
    });
  }, [state.records, queryText, statusFilter]);

  const tsogoloReadiness = useMemo(
    () => getTsogoloReadiness(tsogoloProject ? [tsogoloProject] : state.records),
    [tsogoloProject, state.records],
  );

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">DELIVERY</p>
          <h1>Delivery projects</h1>
          <p>Internal project delivery records, separate from the public portfolio.</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setRefreshKey((key) => key + 1)}><RefreshCw size={16} /> Refresh</button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => setShowForm(true)}><Plus size={16} /> New project</button>
        </div>
      </div>

      {state.error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{state.error}</div>}

      <section className="admin-card">
        <div className="admin-card__heading">
          <div><p className="admin-kicker">SETUP NOTE</p><h2>Tsogolo Lathu Foundation</h2></div>
          <span className={`crm-badge crm-badge--${tsogoloReadiness.exists && tsogoloReadiness.missing.length === 0 ? 'active' : 'new'}`}>
            {tsogoloReadiness.exists ? (tsogoloReadiness.missing.length ? 'Incomplete' : 'Ready') : 'Not created'}
          </span>
        </div>
        <p className="crm-muted">{tsogoloReadiness.note}</p>
        <div className="project-readiness">
          {tsogoloReadiness.missing.map((label) => <span key={label} className="project-readiness__chip">{label}</span>)}
          {tsogoloReadiness.missing.length === 0 && <span className="project-readiness__chip is-done">All confirmed fields captured</span>}
        </div>
      </section>

      <section className="admin-card">
        <div className="crm-toolbar">
          <label className="crm-search"><Search size={16} /><input value={queryText} onChange={(e) => setQueryText(e.target.value)} placeholder="Search projects, clients, code…" /></label>
          <label className="admin-field crm-filter-field"><span>Status</span>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="">All statuses</option>
              {DELIVERY_PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
        </div>

        {state.status === 'loading' ? (
          <CrmSkeleton variant="table" count={6} />
        ) : filtered.length === 0 ? (
          <div className="admin-empty"><Briefcase size={24} /><strong>No delivery projects yet</strong><span>Create a project manually, or convert a won CRM lead from its detail page.</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Project</th><th>Client</th><th>Status</th><th>Owner</th><th>Target end</th><th>Budget</th></tr></thead>
              <tbody>
                {filtered.map((project) => (
                  <tr key={project.id}>
                    <td>
                      <Link to={`/admin/projects/${project.id}`} className="crm-link"><strong>{project.name || 'Untitled project'}</strong></Link>
                      {project.projectCode && <div className="crm-muted">{project.projectCode}</div>}
                    </td>
                    <td>{project.clientName || '—'}</td>
                    <td><span className={`crm-badge crm-badge--${String(project.status || 'proposed').toLowerCase().replace(/[^a-z]+/g, '-')}`}>{project.status || 'Proposed'}</span></td>
                    <td>{project.ownerId || '—'}</td>
                    <td>{formatDate(project.targetEndDate)}</td>
                    <td>{formatMoneyOrDash(project.budgetAmount, project.currency)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {state.status === 'ready' && state.records.length >= pageSize && (
          <div className="crm-list-footer">
            <button type="button" className="admin-button admin-button--quiet" onClick={() => setPageSize((size) => size + DELIVERY_PROJECTS_PAGE_SIZE)}>Load more projects</button>
          </div>
        )}
      </section>

      {showForm && <ProjectForm onClose={() => setShowForm(false)} onSaved={(message) => notify(message, 'success')} />}
    </>
  );
}
