import React, { useEffect, useMemo, useState } from 'react';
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
  TrendingDown,
  TrendingUp,
  Users,
} from 'lucide-react';
import { subscribeLeads } from './crmService';
import { LEAD_STATUSES } from './crmConstants';
import { formatDate, isDueToday, isOverdue } from './crmUtils';
import LeadForm from './LeadForm';
import LeadImport from './LeadImport';

function startOfMonth(date = new Date()) {
  return new Date(date.getFullYear(), date.getMonth(), 1);
}

export default function CrmDashboard() {
  const [state, setState] = useState({ status: 'loading', leads: [], error: '' });
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);

  useEffect(() => {
    return subscribeLeads({ includeArchived: false }, (leads) => {
      setState({ status: 'ready', leads, error: '' });
    }, (error) => {
      console.error('Failed to load CRM dashboard leads:', error);
      setState({ status: 'error', leads: [], error: 'Could not load CRM data. Check your connection and permissions.' });
    });
  }, []);

  const stats = useMemo(() => {
    const leads = state.leads;
    const monthStart = startOfMonth();
    const byStatus = Object.fromEntries(LEAD_STATUSES.map((status) => [status, 0]));
    let createdThisMonth = 0;
    let dueToday = 0;
    let overdue = 0;
    for (const lead of leads) {
      byStatus[lead.status] = (byStatus[lead.status] || 0) + 1;
      const createdAt = lead.createdAt?.toDate ? lead.createdAt.toDate() : null;
      if (createdAt && createdAt >= monthStart) createdThisMonth += 1;
      if (isDueToday(lead.nextFollowUpDate)) dueToday += 1;
      if (isOverdue(lead.nextFollowUpDate)) overdue += 1;
    }
    const recent = [...leads].sort((a, b) => {
      const ad = a.updatedAt?.toDate?.()?.getTime?.() || a.createdAt?.toDate?.()?.getTime?.() || 0;
      const bd = b.updatedAt?.toDate?.()?.getTime?.() || b.createdAt?.toDate?.()?.getTime?.() || 0;
      return bd - ad;
    }).slice(0, 8);
    return {
      total: leads.length,
      createdThisMonth,
      byStatus,
      dueToday,
      overdue,
      won: byStatus.Won || 0,
      lost: byStatus.Lost || 0,
      recent,
    };
  }, [state.leads]);

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">CRM</p>
          <h1>Business development overview</h1>
          <p>Track active leads, follow-ups, and pipeline movement from live Firestore data.</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setShowImport(true)}>
            <FileUp size={16} /> Import leads
          </button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => setShowForm(true)}>
            <Plus size={16} /> Add lead
          </button>
        </div>
      </div>

      {state.status === 'error' && (
        <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{state.error}</div>
      )}

      <div className="crm-stat-grid">
        <article className="crm-stat-card"><div className="crm-stat-card__icon"><Users size={18} /></div><div><p>Total active leads</p><strong>{state.status === 'ready' ? stats.total : '—'}</strong></div></article>
        <article className="crm-stat-card"><div className="crm-stat-card__icon"><TrendingUp size={18} /></div><div><p>Created this month</p><strong>{state.status === 'ready' ? stats.createdThisMonth : '—'}</strong></div></article>
        <article className="crm-stat-card"><div className="crm-stat-card__icon"><Clock3 size={18} /></div><div><p>Follow-ups due today</p><strong>{state.status === 'ready' ? stats.dueToday : '—'}</strong></div></article>
        <article className="crm-stat-card crm-stat-card--danger"><div className="crm-stat-card__icon"><CalendarClock size={18} /></div><div><p>Overdue follow-ups</p><strong>{state.status === 'ready' ? stats.overdue : '—'}</strong></div></article>
        <article className="crm-stat-card crm-stat-card--success"><div className="crm-stat-card__icon"><CheckCircle2 size={18} /></div><div><p>Won opportunities</p><strong>{state.status === 'ready' ? stats.won : '—'}</strong></div></article>
        <article className="crm-stat-card"><div className="crm-stat-card__icon"><TrendingDown size={18} /></div><div><p>Lost opportunities</p><strong>{state.status === 'ready' ? stats.lost : '—'}</strong></div></article>
      </div>

      <div className="crm-dashboard-grid">
        <section className="admin-card">
          <div className="admin-card__heading">
            <div><p className="admin-kicker">PIPELINE</p><h2>Leads by status</h2></div>
          </div>
          {state.status === 'loading' ? (
            <div className="admin-empty"><Loader2 className="admin-spin" size={22} /><strong>Loading pipeline</strong></div>
          ) : state.leads.length === 0 ? (
            <div className="admin-empty"><Users size={22} /><strong>No CRM records yet</strong><span>Add your first lead or import the existing register to start tracking opportunities.</span></div>
          ) : (
            <div className="crm-status-bars">
              {LEAD_STATUSES.map((status) => {
                const count = stats.byStatus[status] || 0;
                const width = stats.total ? Math.max((count / stats.total) * 100, count > 0 ? 6 : 0) : 0;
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
          {state.status === 'loading' ? (
            <div className="admin-empty"><Loader2 className="admin-spin" size={22} /><strong>Loading recent leads</strong></div>
          ) : stats.recent.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><Users size={21} /><strong>No recent leads</strong><span>New and updated leads will appear here.</span></div>
          ) : (
            <div className="crm-recent-list">
              {stats.recent.map((lead) => (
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

      {showForm && <LeadForm onClose={() => setShowForm(false)} />}
      {showImport && <LeadImport onClose={() => setShowImport(false)} />}
    </>
  );
}
