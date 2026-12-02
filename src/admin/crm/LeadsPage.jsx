import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  Kanban,
  LayoutList,
  Loader2,
  Pencil,
  Plus,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { auth } from '../../firebase';
import { archiveLead, setLeadStatus, subscribeLeads } from './crmService';
import { LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from './crmConstants';
import { downloadCsv, formatDate, isDueToday, isOverdue, leadsToCsv, normalizeText } from './crmUtils';
import LeadForm from './LeadForm';
import LeadImport from './LeadImport';

const PAGE_SIZE = 12;

function dateInRange(value, from, to) {
  if (!from && !to) return true;
  const date = value?.toDate ? value.toDate() : (value ? new Date(value) : null);
  if (!date || Number.isNaN(date.getTime())) return false;
  if (from && date < new Date(`${from}T00:00:00`)) return false;
  if (to && date > new Date(`${to}T23:59:59.999`)) return false;
  return true;
}

function followUpInRange(value, from, to) {
  if (!from && !to) return true;
  if (!value) return false;
  const date = new Date(`${value}T00:00:00`);
  if (Number.isNaN(date.getTime())) return false;
  if (from && date < new Date(`${from}T00:00:00`)) return false;
  if (to && date > new Date(`${to}T23:59:59.999`)) return false;
  return true;
}

export default function LeadsPage() {
  const [state, setState] = useState({ status: 'loading', leads: [], error: '' });
  const [view, setView] = useState('kanban');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState({ status: '', product: '', source: '', priority: '', createdFrom: '', createdTo: '', followUpFrom: '', followUpTo: '', archived: 'active' });
  const [sort, setSort] = useState('updated-desc');
  const [page, setPage] = useState(1);
  const [showFilters, setShowFilters] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [notice, setNotice] = useState({ type: '', message: '' });
  const [busyId, setBusyId] = useState('');

  useEffect(() => {
    const includeArchived = filters.archived !== 'active';
    return subscribeLeads({ includeArchived }, (leads) => {
      const visible = filters.archived === 'active' ? leads.filter((l) => !l.archived)
        : filters.archived === 'archived' ? leads.filter((l) => l.archived)
        : leads;
      setState({ status: 'ready', leads: visible, error: '' });
    }, (error) => {
      console.error('Failed to load leads:', error);
      setState({ status: 'error', leads: [], error: 'Could not load leads. Check your connection and permissions.' });
    });
  }, [filters.archived]);

  useEffect(() => { setPage(1); }, [search, filters, sort, view]);

  const products = useMemo(() => {
    return Array.from(new Set(state.leads.map((l) => normalizeText(l.productService)).filter(Boolean))).sort();
  }, [state.leads]);

  const filtered = useMemo(() => {
    const term = search.trim().toLowerCase();
    let leads = state.leads.filter((lead) => {
      if (filters.status && lead.status !== filters.status) return false;
      if (filters.product && lead.productService !== filters.product) return false;
      if (filters.source && lead.leadSource !== filters.source) return false;
      if (filters.priority && lead.priority !== filters.priority) return false;
      if (!dateInRange(lead.createdAt, filters.createdFrom, filters.createdTo)) return false;
      if (!followUpInRange(lead.nextFollowUpDate, filters.followUpFrom, filters.followUpTo)) return false;
      if (term) {
        const haystack = [lead.organisationName, lead.contactPerson, lead.email, lead.phone, lead.whatsapp].map((v) => String(v || '').toLowerCase());
        if (!haystack.some((v) => v.includes(term))) return false;
      }
      return true;
    });

    leads.sort((a, b) => {
      switch (sort) {
        case 'org-asc': return String(a.organisationName || '').localeCompare(String(b.organisationName || ''));
        case 'org-desc': return String(b.organisationName || '').localeCompare(String(a.organisationName || ''));
        case 'created-desc': return (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0);
        case 'created-asc': return (a.createdAt?.toMillis?.() || 0) - (b.createdAt?.toMillis?.() || 0);
        case 'followup-asc': return String(a.nextFollowUpDate || '9999-99-99').localeCompare(String(b.nextFollowUpDate || '9999-99-99'));
        case 'followup-desc': return String(b.nextFollowUpDate || '').localeCompare(String(a.nextFollowUpDate || ''));
        case 'updated-asc': return (a.updatedAt?.toMillis?.() || 0) - (b.updatedAt?.toMillis?.() || 0);
        case 'updated-desc':
        default: return (b.updatedAt?.toMillis?.() || 0) - (a.updatedAt?.toMillis?.() || 0);
      }
    });
    return leads;
  }, [state.leads, search, filters, sort]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const pageItems = filtered.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);

  const updateFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }));

  const handleStatusChange = async (lead, status) => {
    if (lead.status === status) return;
    let lossReason = lead.lossReason || '';
    if (status === 'Lost') {
      const input = window.prompt('Optional loss reason (leave blank if not applicable):', lossReason);
      if (input === null) return;
      lossReason = input;
    }
    setBusyId(lead.id);
    setNotice({ type: '', message: '' });
    try {
      await setLeadStatus(lead.id, status, auth.currentUser?.uid || null, { lossReason });
      setNotice({ type: 'success', message: `${lead.organisationName} moved to ${status}.` });
    } catch (error) {
      console.error('Failed to update lead status:', error);
      setNotice({ type: 'error', message: 'Could not update lead status.' });
    } finally {
      setBusyId('');
    }
  };

  const handleArchive = async (lead) => {
    const nextArchived = !lead.archived;
    const confirmed = window.confirm(nextArchived ? `Archive ${lead.organisationName}? It will be removed from active pipeline statistics.` : `Restore ${lead.organisationName} to the active register?`);
    if (!confirmed) return;
    setBusyId(lead.id);
    setNotice({ type: '', message: '' });
    try {
      await archiveLead(lead.id, auth.currentUser?.uid || null, nextArchived);
      setNotice({ type: 'success', message: nextArchived ? 'Lead archived.' : 'Lead restored.' });
    } catch (error) {
      console.error('Failed to archive lead:', error);
      setNotice({ type: 'error', message: 'Could not update the lead archive state.' });
    } finally {
      setBusyId('');
    }
  };

  const exportCsv = () => {
    downloadCsv(`spenfel-crm-leads-${new Date().toISOString().slice(0, 10)}.csv`, leadsToCsv(filtered));
  };

  const activeFilterCount = [
    filters.status, filters.product, filters.source, filters.priority,
    filters.createdFrom, filters.createdTo, filters.followUpFrom, filters.followUpTo,
    filters.archived !== 'active' ? filters.archived : '',
    sort !== 'updated-desc' ? sort : '',
  ].filter(Boolean).length;

  const clearFilters = () => {
    setSearch('');
    setFilters({ status: '', product: '', source: '', priority: '', createdFrom: '', createdTo: '', followUpFrom: '', followUpTo: '', archived: 'active' });
    setSort('updated-desc');
  };

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">CRM / LEADS</p>
          <h1>Lead register</h1>
          <p>Manage prospects, track pipeline status, and keep follow-ups visible.</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setShowImport(true)}><FileUp size={16} /> Import</button>
          <button type="button" className="admin-button admin-button--quiet" onClick={exportCsv} disabled={filtered.length === 0}><Download size={16} /> Export CSV</button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => { setEditingLead(null); setShowForm(true); }}><Plus size={16} /> Add lead</button>
        </div>
      </div>

      {notice.message && <div className={`admin-alert ${notice.type === 'error' ? 'admin-alert--error' : ''}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.type === 'error' ? <AlertCircle size={17} /> : null}{notice.message}</div>}
      {state.error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{state.error}</div>}

      <section className="admin-card crm-toolbar-card crm-toolbar-card--board">
        <div className="crm-toolbar crm-toolbar--board">
          <label className="crm-search"><Search size={16} /><input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search leads..." aria-label="Search leads" /></label>
          <button
            type="button"
            className={`admin-button admin-button--quiet crm-filter-toggle${showFilters ? ' is-active' : ''}`}
            onClick={() => setShowFilters((v) => !v)}
            aria-expanded={showFilters}
            aria-controls="crm-filters-panel"
          >
            <SlidersHorizontal size={15} />
            Filters
            {activeFilterCount > 0 && <span className="crm-filter-toggle__count">{activeFilterCount}</span>}
          </button>

          {showFilters && (
            <div id="crm-filters-panel" className="crm-filters-inline" role="region" aria-label="Lead filters">
              <select value={filters.status} onChange={(e) => updateFilter('status', e.target.value)} aria-label="Filter by status"><option value="">Status</option>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
              <select value={filters.product} onChange={(e) => updateFilter('product', e.target.value)} aria-label="Filter by product or service"><option value="">Product/Service</option>{products.map((p) => <option key={p} value={p}>{p}</option>)}</select>
              <select value={filters.source} onChange={(e) => updateFilter('source', e.target.value)} aria-label="Filter by source"><option value="">Source</option>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select>
              <select value={filters.priority} onChange={(e) => updateFilter('priority', e.target.value)} aria-label="Filter by priority"><option value="">Priority</option>{LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select>
              <select value={filters.archived} onChange={(e) => updateFilter('archived', e.target.value)} aria-label="Archived filter"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option></select>
              <select value={sort} onChange={(e) => setSort(e.target.value)} aria-label="Sort leads">
                <option value="updated-desc">Updated: newest</option>
                <option value="updated-asc">Updated: oldest</option>
                <option value="created-desc">Created: newest</option>
                <option value="created-asc">Created: oldest</option>
                <option value="org-asc">Organisation A-Z</option>
                <option value="org-desc">Organisation Z-A</option>
                <option value="followup-asc">Follow-up: soonest</option>
                <option value="followup-desc">Follow-up: latest</option>
              </select>
              <label className="crm-filter-date crm-filter-date--compact"><span>Created</span><input type="date" value={filters.createdFrom} onChange={(e) => updateFilter('createdFrom', e.target.value)} aria-label="Created from" /><span className="crm-filter-date__sep">–</span><input type="date" value={filters.createdTo} onChange={(e) => updateFilter('createdTo', e.target.value)} aria-label="Created to" /></label>
              <label className="crm-filter-date crm-filter-date--compact"><span>Follow-up</span><input type="date" value={filters.followUpFrom} onChange={(e) => updateFilter('followUpFrom', e.target.value)} aria-label="Follow-up from" /><span className="crm-filter-date__sep">–</span><input type="date" value={filters.followUpTo} onChange={(e) => updateFilter('followUpTo', e.target.value)} aria-label="Follow-up to" /></label>
              {activeFilterCount > 0 && <button type="button" className="admin-button admin-button--quiet admin-button--small crm-filters__clear" onClick={clearFilters}><X size={14} /> Clear</button>}
            </div>
          )}

          <div className="crm-view-toggle" role="group" aria-label="View mode">
            <button type="button" className={`crm-view-toggle__btn${view === 'table' ? ' is-active' : ''}`} onClick={() => setView('table')}><LayoutList size={15} /> Table</button>
            <button type="button" className={`crm-view-toggle__btn${view === 'kanban' ? ' is-active' : ''}`} onClick={() => setView('kanban')}><Kanban size={15} /> Board</button>
          </div>
        </div>
      </section>

      <section className={`admin-card${view === 'kanban' ? ' crm-board-section' : ''}`}>
        <div className="admin-card__heading">
          <div><p className="admin-kicker">{view === 'kanban' ? 'PIPELINE BOARD' : 'REGISTER'}</p><h2>{filtered.length} lead{filtered.length !== 1 ? 's' : ''}</h2></div>
          <span className="admin-chip">{filters.archived === 'active' ? 'Active pipeline' : filters.archived === 'archived' ? 'Archived' : 'All records'}</span>
        </div>

        {state.status === 'loading' ? (
          <div className="admin-empty"><Loader2 className="admin-spin" size={22} /><strong>Loading leads</strong></div>
        ) : filtered.length === 0 ? (
          <div className="admin-empty"><AlertCircle size={22} /><strong>No leads found</strong><span>{state.leads.length === 0 ? 'Add a lead or import your existing register to get started.' : 'Try adjusting your search or filters.'}</span></div>
        ) : view === 'kanban' ? (
          <div className="crm-kanban" role="region" aria-label="Lead pipeline board">
            {LEAD_STATUSES.map((status) => {
              const items = filtered.filter((lead) => lead.status === status);
              const statusSlug = String(status).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
              return (
                <div key={status} className={`crm-kanban__column crm-kanban__column--${statusSlug}`}>
                  <div className="crm-kanban__column-header"><span>{status}</span><span className="crm-kanban__count">{items.length}</span></div>
                  <div className="crm-kanban__list">
                    {items.map((lead) => (
                      <article key={lead.id} className="crm-kanban__card">
                        <div className="crm-kanban__card-top">
                          <Link to={`/admin/crm/leads/${lead.id}`} className="crm-kanban__title">{lead.organisationName}</Link>
                          <span className={`crm-badge crm-badge--priority-${String(lead.priority || 'medium').toLowerCase()}`}>{lead.priority || 'Medium'}</span>
                        </div>
                        <p>{lead.productService || 'No product/service'}</p>
                        <div className="crm-kanban__meta">
                          <span>{lead.contactPerson || 'No contact person'}</span>
                          <span className={isOverdue(lead.nextFollowUpDate) ? 'crm-followup crm-followup--overdue' : isDueToday(lead.nextFollowUpDate) ? 'crm-followup crm-followup--today' : ''}>
                            {lead.nextFollowUpDate ? `Follow-up ${formatDate(lead.nextFollowUpDate)}` : 'No follow-up date'}
                          </span>
                        </div>
                        <label className="crm-inline-select">
                          <span>Status</span>
                          <select value={lead.status} disabled={busyId === lead.id} onChange={(e) => handleStatusChange(lead, e.target.value)}>
                            {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                          </select>
                        </label>
                      </article>
                    ))}
                    {items.length === 0 && <div className="crm-kanban__empty">No leads</div>}
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            <div className="admin-table-wrap">
              <table className="admin-table crm-table">
                <thead><tr><th>Organisation</th><th>Product/Service</th><th>Contact person</th><th>Email</th><th>Phone/WhatsApp</th><th>Status</th><th>Priority</th><th>Next follow-up</th><th>Last updated</th><th>Actions</th></tr></thead>
                <tbody>
                  {pageItems.map((lead) => (
                    <tr key={lead.id}>
                      <td><Link to={`/admin/crm/leads/${lead.id}`} className="crm-link"><strong>{lead.organisationName}</strong>{lead.archived && <span className="crm-badge crm-badge--slate">Archived</span>}</Link></td>
                      <td>{lead.productService || '—'}</td>
                      <td>{lead.contactPerson || '—'}</td>
                      <td>{lead.email ? <a href={`mailto:${lead.email}`} className="crm-link">{lead.email}</a> : '—'}</td>
                      <td>{lead.phone || lead.whatsapp || '—'}</td>
                      <td><span className={`crm-badge crm-badge--${String(lead.status || 'new').toLowerCase().replace(/[^a-z]+/g, '-')}`}>{lead.status}</span></td>
                      <td><span className={`crm-badge crm-badge--priority-${String(lead.priority || 'medium').toLowerCase()}`}>{lead.priority}</span></td>
                      <td><span className={isOverdue(lead.nextFollowUpDate) ? 'crm-followup crm-followup--overdue' : isDueToday(lead.nextFollowUpDate) ? 'crm-followup crm-followup--today' : ''}>{formatDate(lead.nextFollowUpDate)}</span></td>
                      <td>{formatDate(lead.updatedAt)}</td>
                      <td>
                        <div className="crm-row-actions">
                          <button type="button" className="admin-icon-button" aria-label={`Edit ${lead.organisationName}`} onClick={() => { setEditingLead(lead); setShowForm(true); }}><Pencil size={15} /></button>
                          <button type="button" className="admin-icon-button" aria-label={lead.archived ? `Restore ${lead.organisationName}` : `Archive ${lead.organisationName}`} disabled={busyId === lead.id} onClick={() => handleArchive(lead)}>{lead.archived ? <ArchiveRestore size={15} /> : <Archive size={15} />}</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="crm-pagination">
              <span>Page {page} of {totalPages}</span>
              <div className="crm-pagination__actions">
                <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={page <= 1} onClick={() => setPage((p) => Math.max(1, p - 1))}><ChevronLeft size={14} /> Previous</button>
                <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={page >= totalPages} onClick={() => setPage((p) => Math.min(totalPages, p + 1))}>Next <ChevronRight size={14} /></button>
              </div>
            </div>
          </>
        )}
      </section>

      {showForm && <LeadForm lead={editingLead} existingLeads={state.leads} onClose={() => { setShowForm(false); setEditingLead(null); }} onSaved={(message) => setNotice({ type: 'success', message })} />}
      {showImport && <LeadImport existingLeads={state.leads} onClose={() => setShowImport(false)} onImported={(message) => setNotice({ type: 'success', message })} />}
    </>
  );
}
