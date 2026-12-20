import React, { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  FileUp,
  Loader2,
  Plus,
  RefreshCw,
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { getDashboardMetrics } from './crmService';
import { LEAD_STATUSES } from './crmConstants';
import { formatDate } from './crmUtils';
import LeadForm from './LeadForm';
import LeadImport from './LeadImport';
import { CrmSkeleton, useCrmToast } from './CrmUi';

const EMPTY_METRICS = {
  total: 0,
  createdThisMonth: 0,
  dueToday: 0,
  overdue: 0,
  won: 0,
  lost: 0,
  byStatus: Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0])),
  recent: [],
};

export default function CrmDashboard() {
  const notify = useCrmToast();
  const [state, setState] = useState({ status: 'loading', metrics: null, error: '' });
  const [refreshing, setRefreshing] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);

  const loadMetrics = useCallback(async ({ background = false } = {}) => {
    if (background) setRefreshing(true);
    else setState((current) => ({ ...current, status: current.metrics ? 'ready' : 'loading', error: '' }));
    try {
      const metrics = await getDashboardMetrics();
      setState({ status: 'ready', metrics, error: '' });
    } catch (error) {
      console.error('Failed to load CRM dashboard metrics:', error);
      setState((current) => ({
        status: current.metrics ? 'ready' : 'error',
        metrics: current.metrics || EMPTY_METRICS,
        error: 'Could not load CRM metrics. Check your connection and permissions.',
      }));
    } finally {
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    loadMetrics();
    const onFocus = () => loadMetrics({ background: true });
    window.addEventListener('focus', onFocus);
    return () => window.removeEventListener('focus', onFocus);
  }, [loadMetrics]);

  const metrics = state.metrics || EMPTY_METRICS;
  const loading = state.status === 'loading';

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">CRM</p>
          <h1>Business development overview</h1>
          <p>Track active leads, follow-ups, and pipeline movement from live Firestore data.</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={() => loadMetrics({ background: true })} disabled={refreshing}>
            {refreshing ? <Loader2 className="admin-spin" size={16} /> : <RefreshCw size={16} />} Refresh
          </button>
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setShowImport(true)}>
            <FileUp size={16} /> Import leads
          </button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Add lead
          </button>
        </div>
      </div>

      {state.error && (
        <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{state.error}</div>
      )}

      {loading ? (
        <CrmSkeleton variant="stat" count={6} />
      ) : (
        <div className="crm-stat-grid">
          <article className="crm-stat-card"><div className="crm-stat-card__icon"><Users size={18} /></div><div><p>Total active leads</p><strong>{metrics.total}</strong></div></article>
          <article className="crm-stat-card"><div className="crm-stat-card__icon"><TrendingUp size={18} /></div><div><p>Created this month</p><strong>{metrics.createdThisMonth}</strong></div></article>
          <Link to="/admin/crm/follow-ups" className="crm-stat-card crm-stat-card--link"><div className="crm-stat-card__icon"><Clock3 size={18} /></div><div><p>Follow-ups due today</p><strong>{metrics.dueToday}</strong></div></Link>
          <Link to="/admin/crm/follow-ups" className="crm-stat-card crm-stat-card--danger crm-stat-card--link"><div className="crm-stat-card__icon"><CalendarClock size={18} /></div><div><p>Overdue follow-ups</p><strong>{metrics.overdue}</strong></div></Link>
          <article className="crm-stat-card crm-stat-card--success"><div className="crm-stat-card__icon"><CheckCircle2 size={18} /></div><div><p>Won opportunities</p><strong>{metrics.won}</strong></div></article>
          <article className="crm-stat-card"><div className="crm-stat-card__icon"><TrendingDown size={18} /></div><div><p>Lost opportunities</p><strong>{metrics.lost}</strong></div></article>
        </div>
      )}

      <div className="crm-dashboard-grid">
        <section className="admin-card">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">PIPELINE</p><h2>Leads by status</h2></div>
          </div>
          {loading ? (
            <CrmSkeleton variant="line" count={5} />
          ) : metrics.total === 0 ? (
            <div className="admin-empty"><Users size={22} /><strong>No CRM records yet</strong><span>Add your first lead or import the existing register to start tracking opportunities.</span></div>
          ) : (
            <div className="crm-status-bars">
              {LEAD_STATUSES.map((status) => {
                const count = metrics.byStatus[status] || 0;
                const width = metrics.total ? Math.max((count / metrics.total) * 100, count > 0 ? 6 : 0) : 0;
                return (
                  <div key={status} className="crm-status-bar">
                    <div className="crm-status-bar__label"><span>{status}</span><strong>{count}</strong></div>
                    <div className="crm-status-bar__track"><div className={`crm-status-bar__fill crm-status-bar__fill--${status.toLowerCase().replace(/[^a-z]+/g, '-')}`} style={{ width: `${width}%` }} /></div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="admin-card">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">ACTIVITY</p><h2>Recent leads</h2></div>
            <Link to="/admin/crm/leads" className="admin-button admin-button--quiet admin-button--small">View all <ArrowUpRight size={14} /></Link>
          </div>
          {loading ? (
            <CrmSkeleton variant="followup" count={4} />
          ) : metrics.recent.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><Users size={21} /><strong>No recent leads</strong><span>New and updated leads will appear here.</span></div>
          ) : (
            <div className="crm-recent-list">
              {metrics.recent.map((lead) => (
                <Link key={lead.id} to={`/admin/crm/leads/${lead.id}`} className="crm-recent-item">
                  <div>
                    <strong>{lead.organisationName}</strong>
                    <span>{lead.productService || lead.contactPerson || 'No product/service specified'}</span>
                  </div>
                  <div className="crm-recent-item__meta">
                    <span className={`crm-badge crm-badge--${(lead.status || 'new').toLowerCase().replace(/[^a-z]+/g, '-')}`}>{lead.status || 'New'}</span>
                    <small>{formatDate(lead.updatedAt || lead.createdAt)}</small>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </section>
      </div>

      {showForm && <LeadForm onClose={() => setShowForm(false)} onSaved={(message) => { notify(message, 'success'); loadMetrics({ background: true }); }} />}
      {showImport && <LeadImport onClose={() => setShowImport(false)} onImported={(message) => { notify(message, 'success'); loadMetrics({ background: true }); }} />}
    </>
  );
}
