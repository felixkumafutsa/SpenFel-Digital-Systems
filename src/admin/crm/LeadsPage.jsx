import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  Download,
  FileUp,
  GripVertical,
  Kanban,
  LayoutList,
  Pencil,
  Plus,
  RefreshCw,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { auth } from '../../firebase';
import {
  archiveLead,
  fetchBoardLeads,
  fetchFollowUpBuckets,
  fetchLeadsForExport,
  fetchLeadsPage,
  setLeadPriority,
  setLeadStatus,
} from './crmService';
import {
  BOARD_COLUMN_LIMIT,
  FOLLOW_UP_HORIZON_DAYS,
  LEAD_PRIORITIES,
  LEAD_SOURCES,
  LEAD_STATUSES,
  LEADS_PAGE_SIZE,
} from './crmConstants';
import { downloadCsv, formatDate, isDueToday, isOverdue, leadsToCsv } from './crmUtils';
import LeadForm from './LeadForm';
import LeadImport from './LeadImport';
import FollowUpsView from './FollowUpsView';
import FollowUpQuickEdit from './FollowUpQuickEdit';
import { CrmSkeleton, useCrmToast } from './CrmUi';

const EMPTY_FILTERS = {
  status: '',
  product: '',
  source: '',
  priority: '',
  createdFrom: '',
  createdTo: '',
  followUpFrom: '',
  followUpTo: '',
  archived: 'active',
};

export default function LeadsPage({ initialView = 'kanban' }) {
  const notify = useCrmToast();
  const searchRef = useRef(null);
  const [view, setView] = useState(initialView);
  const [searchInput, setSearchInput] = useState('');
  const [search, setSearch] = useState('');
  const [filters, setFilters] = useState(EMPTY_FILTERS);
  const [sort, setSort] = useState('updated-desc');
  const [page, setPage] = useState(1);
  const [pageCursors, setPageCursors] = useState([null]);
  const [pageState, setPageState] = useState({ status: 'loading', leads: [], cursor: null, hasMore: false, truncated: false, error: '' });
  const [boardState, setBoardState] = useState({ status: 'loading', columns: {}, error: '' });
  const [followUpState, setFollowUpState] = useState({ status: 'loading', buckets: null, error: '', refreshing: false });
  const [refreshKey, setRefreshKey] = useState(0);
  const [showFilters, setShowFilters] = useState(false);
  const [showForm, setShowForm] = useState(false);
  const [showImport, setShowImport] = useState(false);
  const [editingLead, setEditingLead] = useState(null);
  const [followUpLead, setFollowUpLead] = useState(null);
  const [busyId, setBusyId] = useState('');
  const [exporting, setExporting] = useState(false);
  const [draggingId, setDraggingId] = useState('');
  const [dragOverStatus, setDragOverStatus] = useState('');

  useEffect(() => {
    const text = searchInput.trim();
    const timer = window.setTimeout(() => setSearch(text.length === 1 ? '' : text), 300);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    setPage(1);
    setPageCursors([null]);
  }, [search, filters, sort]);

  useEffect(() => {
    const handleShortcut = (event) => {
      if (showForm || showImport || followUpLead) return;
      const target = event.target;
      const typing = target instanceof HTMLElement
        && (target.matches('input, textarea, select') || target.isContentEditable);
      if (event.key === '/' && !typing) {
        event.preventDefault();
        if (view === 'followups') setView('table');
        window.requestAnimationFrame(() => searchRef.current?.focus());
      } else if ((event.key === 'f' || event.key === 'F') && !typing) {
        event.preventDefault();
        setShowFilters((current) => !current);
      } else if ((event.key === 'n' || event.key === 'N') && !typing) {
        event.preventDefault();
        setEditingLead(null);
        setShowForm(true);
      } else if (event.key === 'Escape' && !typing) {
        if (showFilters) setShowFilters(false);
        else if (searchInput) setSearchInput('');
      }
    };
    document.addEventListener('keydown', handleShortcut);
    return () => document.removeEventListener('keydown', handleShortcut);
  }, [view, showFilters, showForm, showImport, followUpLead, searchInput]);

  const refresh = () => setRefreshKey((key) => key + 1);
  const pageCursor = pageCursors[page - 1] ?? null;

  useEffect(() => {
    if (view !== 'table') return undefined;
    let cancelled = false;
    setPageState((current) => ({ ...current, status: 'loading', error: '' }));
    fetchLeadsPage({
      archived: filters.archived,
      filters,
      search,
      sort,
      pageSize: LEADS_PAGE_SIZE,
      cursor: pageCursor,
    }).then((result) => {
      if (cancelled) return;
      setPageState({ status: 'ready', ...result, error: '' });
    }).catch((error) => {
      if (cancelled) return;
      console.error('Failed to load leads:', error);
      setPageState({ status: 'error', leads: [], cursor: null, hasMore: false, truncated: false, error: 'Could not load leads. Check your connection and permissions.' });
    });
    return () => { cancelled = true; };
  }, [view, filters, search, sort, page, pageCursor, refreshKey]);

  useEffect(() => {
    if (view !== 'kanban') return undefined;
    let cancelled = false;
    setBoardState((current) => ({ ...current, status: 'loading', error: '' }));
    fetchBoardLeads({
      archived: filters.archived,
      filters,
      search,
      sort,
      perColumn: BOARD_COLUMN_LIMIT,
    }).then((columns) => {
      if (cancelled) return;
      setBoardState({ status: 'ready', columns, error: '' });
    }).catch((error) => {
      if (cancelled) return;
      console.error('Failed to load board:', error);
      setBoardState({ status: 'error', columns: {}, error: 'Could not load the pipeline board. Check your connection and permissions.' });
    });
    return () => { cancelled = true; };
  }, [view, filters, search, sort, refreshKey]);

  useEffect(() => {
    if (view !== 'followups') return undefined;
    let cancelled = false;
    setFollowUpState((current) => ({ ...current, status: current.buckets ? 'ready' : 'loading', refreshing: Boolean(current.buckets), error: '' }));
    fetchFollowUpBuckets({ horizonDays: FOLLOW_UP_HORIZON_DAYS }).then((buckets) => {
      if (cancelled) return;
      setFollowUpState({ status: 'ready', buckets, error: '', refreshing: false });
    }).catch((error) => {
      if (cancelled) return;
      console.error('Failed to load follow-ups:', error);
      setFollowUpState({ status: 'error', buckets: null, error: 'Could not load follow-ups. Check your connection and permissions.', refreshing: false });
    });
    return () => { cancelled = true; };
  }, [view, refreshKey]);

  const activeFilterCount = useMemo(() => [
    filters.status, filters.product, filters.source, filters.priority,
    filters.createdFrom, filters.createdTo, filters.followUpFrom, filters.followUpTo,
    filters.archived !== 'active' ? filters.archived : '',
    sort !== 'updated-desc' ? sort : '',
  ].filter(Boolean).length, [filters, sort]);

  const updateFilter = (name, value) => setFilters((current) => ({ ...current, [name]: value }));

  const clearFilters = () => {
    setSearchInput('');
    setSearch('');
    setFilters(EMPTY_FILTERS);
    setSort('updated-desc');
  };

  const handleStatusChange = async (lead, status) => {
    if (lead.status === status) return;
    let lossReason = lead.lossReason || '';
    if (status === 'Lost') {
      const input = window.prompt('Optional loss reason (leave blank if not applicable):', lossReason);
      if (input === null) return;
      lossReason = input;
    }
    setBusyId(lead.id);
    try {
      await setLeadStatus(lead.id, status, auth.currentUser?.uid || null, { lossReason, previousStatus: lead.status });
      notify(`${lead.organisationName} moved to ${status}.`, 'success');
      refresh();
    } catch (error) {
      console.error('Failed to update lead status:', error);
      notify('Could not update lead status.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const handlePriorityChange = async (lead, priority) => {
    if (lead.priority === priority) return;
    setBusyId(lead.id);
    try {
      await setLeadPriority(lead.id, priority, auth.currentUser?.uid || null, lead.priority || 'Medium');
      notify(`${lead.organisationName} priority set to ${priority}.`, 'success');
      refresh();
    } catch (error) {
      console.error('Failed to update lead priority:', error);
      notify('Could not update lead priority.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const handleArchive = async (lead) => {
    const nextArchived = !lead.archived;
    const confirmed = window.confirm(nextArchived
      ? `Archive ${lead.organisationName}? It will be removed from active pipeline statistics.`
      : `Restore ${lead.organisationName} to the active register?`);
    if (!confirmed) return;
    setBusyId(lead.id);
    try {
      await archiveLead(lead.id, auth.currentUser?.uid || null, nextArchived);
      notify(nextArchived ? 'Lead archived.' : 'Lead restored.', 'success');
      refresh();
    } catch (error) {
      console.error('Failed to archive lead:', error);
      notify('Could not update the lead archive state.', 'error');
    } finally {
      setBusyId('');
    }
  };

  const exportCsv = async () => {
    setExporting(true);
    try {
      const result = await fetchLeadsForExport({
        archived: filters.archived,
        filters,
        search,
        sort,
      });
      downloadCsv(`spenfel-crm-leads-${new Date().toISOString().slice(0, 10)}.csv`, leadsToCsv(result.leads));
      notify(
        `Exported ${result.leads.length} lead(s)${result.truncated ? ' (export limit reached; narrow the filters for a smaller set)' : ''}.`,
        result.truncated ? 'info' : 'success',
      );
    } catch (error) {
      console.error('Failed to export leads:', error);
      notify('Could not export leads. Please try again.', 'error');
    } finally {
      setExporting(false);
    }
  };

  const goNextPage = () => {
    if (!pageState.hasMore || !pageState.cursor) return;
    setPageCursors((current) => {
      const next = [...current];
      next[page] = pageState.cursor;
      return next;
    });
    setPage((current) => current + 1);
  };

  const openFollowUp = (lead) => setFollowUpLead(lead);

  const startDrag = (event, lead) => {
    setDraggingId(lead.id);
    event.dataTransfer.effectAllowed = 'move';
    event.dataTransfer.setData('text/plain', lead.id);
  };

  const endDrag = () => {
    setDraggingId('');
    setDragOverStatus('');
  };

  const dropOnStatus = (event, status) => {
    event.preventDefault();
    const id = event.dataTransfer.getData('text/plain') || draggingId;
    endDrag();
    const lead = Object.values(boardState.columns || {}).flat().find((item) => item.id === id);
    if (lead) handleStatusChange(lead, status);
  };

  const renderBoard = () => (
    <div className="crm-kanban" role="region" aria-label="Lead pipeline board">
      {LEAD_STATUSES.map((status) => {
        const items = boardState.columns?.[status] || [];
        const statusSlug = String(status).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        return (
          <div
            key={status}
            className={`crm-kanban__column crm-kanban__column--${statusSlug}${dragOverStatus === status ? ' is-drag-over' : ''}`}
            onDragOver={(event) => { event.preventDefault(); event.dataTransfer.dropEffect = 'move'; }}
            onDragEnter={(event) => { event.preventDefault(); setDragOverStatus(status); }}
            onDragLeave={(event) => { if (!event.currentTarget.contains(event.relatedTarget)) setDragOverStatus(''); }}
            onDrop={(event) => dropOnStatus(event, status)}
          >
            <div className="crm-kanban__column-header">
              <span>{status}</span>
              <span className="crm-kanban__count">{items.length}</span>
            </div>
            <div className="crm-kanban__list">
              {items.map((lead) => (
                <article
                  key={lead.id}
                  className={`crm-kanban__card${draggingId === lead.id ? ' is-dragging' : ''}`}
                  draggable
                  title="Drag to another column to change status"
                  onDragStart={(event) => startDrag(event, lead)}
                  onDragEnd={endDrag}
                >
                  <div className="crm-kanban__card-top">
                    <Link to={`/admin/crm/leads/${lead.id}`} className="crm-kanban__title">{lead.organisationName}</Link>
                    <span className="crm-kanban__card-tools">
                      <span className={`crm-badge crm-badge--priority-${String(lead.priority || 'medium').toLowerCase()}`}>{lead.priority || 'Medium'}</span>
                      <GripVertical size={14} className="crm-kanban__grip" aria-hidden="true" />
                    </span>
                  </div>
                  <p>{lead.productService || 'No product/service'}</p>
                  <div className="crm-kanban__meta">
                    <span>{lead.contactPerson || 'No contact person'}</span>
                    <button type="button" className="crm-followup-button" onClick={() => openFollowUp(lead)} title="Update follow-up">
                      <span className={isOverdue(lead.nextFollowUpDate) ? 'crm-followup crm-followup--overdue' : isDueToday(lead.nextFollowUpDate) ? 'crm-followup crm-followup--today' : 'crm-followup'}>
                        {lead.nextFollowUpDate ? `Follow-up ${formatDate(lead.nextFollowUpDate)}` : 'Set follow-up'}
                      </span>
                      <Pencil size={12} />
                    </button>
                  </div>
                  <div className="crm-kanban__inline-row">
                    <label className="crm-inline-select">
                      <span>Status</span>
                      <select data-status={lead.status} value={lead.status} disabled={busyId === lead.id} onChange={(event) => handleStatusChange(lead, event.target.value)}>
                        {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                      </select>
                    </label>
                    <label className="crm-inline-select crm-inline-select--priority">
                      <span>Priority</span>
                      <select data-priority={lead.priority || 'Medium'} value={lead.priority || 'Medium'} disabled={busyId === lead.id} onChange={(event) => handlePriorityChange(lead, event.target.value)}>
                        {LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                      </select>
                    </label>
                  </div>
                </article>
              ))}
              {items.length === 0 && <div className="crm-kanban__empty">Drop a lead here</div>}
            </div>
          </div>
        );
      })}
    </div>
  );

  const renderTable = () => (
    <>
      <div className="admin-table-wrap">
        <table className="admin-table crm-table">
          <thead><tr><th>Organisation</th><th>Product/Service</th><th>Contact person</th><th>Email</th><th>Phone/WhatsApp</th><th>Status</th><th>Priority</th><th>Next follow-up</th><th>Last updated</th><th>Actions</th></tr></thead>
          <tbody>
            {pageState.leads.map((lead) => (
              <tr key={lead.id}>
                <td><Link to={`/admin/crm/leads/${lead.id}`} className="crm-link"><strong>{lead.organisationName}</strong>{lead.archived && <span className="crm-badge crm-badge--slate">Archived</span>}</Link></td>
                <td>{lead.productService || '—'}</td>
                <td>{lead.contactPerson || '—'}</td>
                <td>{lead.email ? <a href={`mailto:${lead.email}`} className="crm-link">{lead.email}</a> : '—'}</td>
                <td>{lead.phone || lead.whatsapp || '—'}</td>
                <td>
                  <label className="crm-inline-select crm-inline-select--table">
                    <span className="crm-sr-only">Status for {lead.organisationName}</span>
                    <select aria-label={`Status for ${lead.organisationName}`} data-status={lead.status} value={lead.status} disabled={busyId === lead.id} onChange={(event) => handleStatusChange(lead, event.target.value)}>
                      {LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </label>
                </td>
                <td>
                  <label className="crm-inline-select crm-inline-select--table crm-inline-select--priority">
                    <span className="crm-sr-only">Priority for {lead.organisationName}</span>
                    <select aria-label={`Priority for ${lead.organisationName}`} data-priority={lead.priority || 'Medium'} value={lead.priority || 'Medium'} disabled={busyId === lead.id} onChange={(event) => handlePriorityChange(lead, event.target.value)}>
                      {LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}
                    </select>
                  </label>
                </td>
                <td>
                  <button
                    type="button"
                    className="crm-followup-button crm-followup-button--table"
                    aria-label={`Update follow-up for ${lead.organisationName}`}
                    onClick={() => openFollowUp(lead)}
                  >
                    <span className={isOverdue(lead.nextFollowUpDate) ? 'crm-followup crm-followup--overdue' : isDueToday(lead.nextFollowUpDate) ? 'crm-followup crm-followup--today' : ''}>
                      {formatDate(lead.nextFollowUpDate)}
                    </span>
                    <Pencil size={12} />
                  </button>
                </td>
                <td>{formatDate(lead.updatedAt)}</td>
                <td>
                  <div className="crm-row-actions">
                    <button type="button" className="admin-icon-button" aria-label={`Update follow-up for ${lead.organisationName}`} onClick={() => openFollowUp(lead)}><CalendarClock size={15} /></button>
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
        <span>Page {page}{pageState.leads.length ? ` · ${pageState.leads.length} shown` : ''}</span>
        <div className="crm-pagination__actions">
          <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={page <= 1} onClick={() => setPage((current) => Math.max(1, current - 1))}><ChevronLeft size={14} /> Previous</button>
          <button type="button" className="admin-button admin-button--quiet admin-button--small" disabled={!pageState.hasMore} onClick={goNextPage}>Next <ChevronRight size={14} /></button>
        </div>
      </div>
    </>
  );

  const currentStatus = view === 'table' ? pageState.status : view === 'kanban' ? boardState.status : followUpState.status;
  const currentError = view === 'table' ? pageState.error : view === 'kanban' ? boardState.error : followUpState.error;
  const boardCounts = LEAD_STATUSES.reduce((counts, status) => {
    counts[status] = boardState.columns?.[status]?.length || 0;
    return counts;
  }, {});
  const boardTotal = Object.values(boardCounts).reduce((sum, count) => sum + count, 0);
  const scopeLabel = filters.archived === 'active' ? 'Active pipeline' : filters.archived === 'archived' ? 'Archived leads' : 'All records';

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
          <button type="button" className="admin-button admin-button--quiet" onClick={exportCsv} disabled={exporting}><Download size={16} /> {exporting ? 'Exporting…' : 'Export CSV'}</button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => { setEditingLead(null); setShowForm(true); }}><Plus size={16} /> Add lead</button>
        </div>
      </div>

      {currentError && view !== 'followups' && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{currentError}</div>}

      <section className="admin-card crm-toolbar-card crm-toolbar-card--board">
        <div className="crm-toolbar crm-toolbar--board">
          {view !== 'followups' && (
            <>
              <div className="crm-search-wrap">
                <label className="crm-search">
                  <Search size={16} />
                  <input ref={searchRef} value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="Search leads…" aria-label="Search leads" aria-keyshortcuts="Slash" spellCheck={false} />
                  <kbd className="crm-search__kbd" aria-hidden="true">/</kbd>
                </label>
                {searchInput.trim().length === 1 && <small className="crm-field-error">Type at least 2 characters to search.</small>}
              </div>
              <button
                type="button"
                className={`admin-button admin-button--quiet crm-filter-toggle${showFilters ? ' is-active' : ''}`}
                onClick={() => setShowFilters((value) => !value)}
                aria-expanded={showFilters}
                aria-controls="crm-filters-panel"
                aria-keyshortcuts="F"
              >
                <SlidersHorizontal size={15} />
                Filters
                {activeFilterCount > 0 && <span className="crm-filter-toggle__count">{activeFilterCount}</span>}
              </button>
            </>
          )}

          {view !== 'followups' && showFilters && (
            <div id="crm-filters-panel" className="crm-filters-inline" role="region" aria-label="Lead filters">
              <select value={filters.status} onChange={(event) => updateFilter('status', event.target.value)} aria-label="Filter by status"><option value="">Status</option>{LEAD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select>
              <input className="crm-filter-text" value={filters.product} onChange={(event) => updateFilter('product', event.target.value)} placeholder="Product/service" aria-label="Filter by product or service" />
              <select value={filters.source} onChange={(event) => updateFilter('source', event.target.value)} aria-label="Filter by source"><option value="">Source</option>{LEAD_SOURCES.map((source) => <option key={source} value={source}>{source}</option>)}</select>
              <select value={filters.priority} onChange={(event) => updateFilter('priority', event.target.value)} aria-label="Filter by priority"><option value="">Priority</option>{LEAD_PRIORITIES.map((priority) => <option key={priority} value={priority}>{priority}</option>)}</select>
              <select value={filters.archived} onChange={(event) => updateFilter('archived', event.target.value)} aria-label="Archived filter"><option value="active">Active</option><option value="archived">Archived</option><option value="all">All records</option></select>
              <select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="Sort leads">
                <option value="updated-desc">Updated: newest</option>
                <option value="updated-asc">Updated: oldest</option>
                <option value="created-desc">Created: newest</option>
                <option value="created-asc">Created: oldest</option>
                <option value="org-asc">Organisation A-Z</option>
                <option value="org-desc">Organisation Z-A</option>
                <option value="followup-asc">Follow-up: soonest</option>
                <option value="followup-desc">Follow-up: latest</option>
              </select>
              <label className="crm-filter-date crm-filter-date--compact"><span>Created</span><input type="date" value={filters.createdFrom} onChange={(event) => updateFilter('createdFrom', event.target.value)} aria-label="Created from" /><span className="crm-filter-date__sep">–</span><input type="date" value={filters.createdTo} onChange={(event) => updateFilter('createdTo', event.target.value)} aria-label="Created to" /></label>
              <label className="crm-filter-date crm-filter-date--compact"><span>Follow-up</span><input type="date" value={filters.followUpFrom} onChange={(event) => updateFilter('followUpFrom', event.target.value)} aria-label="Follow-up from" /><span className="crm-filter-date__sep">–</span><input type="date" value={filters.followUpTo} onChange={(event) => updateFilter('followUpTo', event.target.value)} aria-label="Follow-up to" /></label>
              {activeFilterCount > 0 && <button type="button" className="admin-button admin-button--quiet admin-button--small crm-filters__clear" onClick={clearFilters}><X size={14} /> Clear</button>}
            </div>
          )}

          <div className="crm-view-toggle" role="group" aria-label="View mode">
            <button type="button" aria-pressed={view === 'table'} className={`crm-view-toggle__btn${view === 'table' ? ' is-active' : ''}`} onClick={() => setView('table')}><LayoutList size={15} /> Table</button>
            <button type="button" aria-pressed={view === 'kanban'} className={`crm-view-toggle__btn${view === 'kanban' ? ' is-active' : ''}`} onClick={() => setView('kanban')}><Kanban size={15} /> Board</button>
            <button type="button" aria-pressed={view === 'followups'} className={`crm-view-toggle__btn${view === 'followups' ? ' is-active' : ''}`} onClick={() => setView('followups')}><CalendarClock size={15} /> Follow-ups</button>
          </div>
          <span className="crm-toolbar__hint"><kbd>/</kbd> search <kbd>N</kbd> new lead</span>
        </div>
      </section>

      {view === 'followups' ? (
        <FollowUpsView
          buckets={followUpState.buckets}
          loading={followUpState.status === 'loading'}
          error={followUpState.error}
          horizon={FOLLOW_UP_HORIZON_DAYS}
          onRefresh={refresh}
          onEdit={openFollowUp}
          busyId={busyId}
          refreshing={followUpState.refreshing}
        />
      ) : (
        <section className={`admin-card${view === 'kanban' ? ' crm-board-section' : ' crm-card--table'}`}>
          <div className={`admin-card__heading${view === 'kanban' ? ' crm-board-heading' : ' crm-register-heading'}`}>
            {view === 'kanban' ? (
              <>
                <div className="crm-board-heading__intro">
                  <span className="crm-board-heading__icon"><Kanban size={19} aria-hidden="true" /></span>
                  <div>
                    <h2>Pipeline board</h2>
                    <p className="crm-board-heading__subtitle">
                      {boardTotal} {boardTotal === 1 ? 'lead' : 'leads'} in {filters.archived === 'active' ? 'the active pipeline' : filters.archived === 'archived' ? 'the archive' : 'this view'}
                      <span className="crm-board-heading__divider" aria-hidden="true">·</span>
                      Drag a card between stages to update status
                    </p>
                  </div>
                </div>
                <div className="crm-card-heading__meta">
                  <span className="crm-scope-chip"><span className="crm-scope-chip__dot" aria-hidden="true" />{scopeLabel}</span>
                  <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={refresh} disabled={currentStatus === 'loading'}>
                    <RefreshCw size={14} className={currentStatus === 'loading' ? 'admin-spin' : undefined} /> Refresh
                  </button>
                </div>
                <div className="crm-board-heading__distribution" role="img" aria-label={`Pipeline distribution across ${LEAD_STATUSES.length} stages`}>
                  {LEAD_STATUSES.map((status) => {
                    const slug = String(status).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                    return (
                      <span
                        key={status}
                        className={`crm-board-heading__segment crm-board-heading__segment--${slug}`}
                        style={{ flexGrow: boardCounts[status] || 0.35 }}
                        title={`${status}: ${boardCounts[status]}`}
                      />
                    );
                  })}
                </div>
              </>
            ) : (
              <>
                <div className="crm-board-heading__intro">
                  <span className="crm-board-heading__icon crm-board-heading__icon--table"><LayoutList size={19} aria-hidden="true" /></span>
                  <div>
                    <h2>Page {page}</h2>
                    <p className="crm-board-heading__subtitle">
                      {pageState.leads.length} {pageState.leads.length === 1 ? 'lead' : 'leads'} shown
                      <span className="crm-board-heading__divider" aria-hidden="true">·</span>
                      Inline status and priority edits save immediately
                    </p>
                  </div>
                </div>
                <div className="crm-card-heading__meta">
                  <span className="crm-scope-chip"><span className="crm-scope-chip__dot" aria-hidden="true" />{scopeLabel}</span>
                  <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={refresh} disabled={currentStatus === 'loading'}>
                    <RefreshCw size={14} className={currentStatus === 'loading' ? 'admin-spin' : undefined} /> Refresh
                  </button>
                </div>
              </>
            )}
          </div>

          {currentStatus === 'loading' ? (
            <CrmSkeleton variant={view === 'kanban' ? 'card' : 'table'} count={view === 'kanban' ? 7 : 6} />
          ) : view === 'kanban' ? (
            renderBoard()
          ) : pageState.leads.length === 0 ? (
            <div className="admin-empty"><AlertCircle size={22} /><strong>No leads found</strong><span>Add a lead, import your register, or adjust the filters.</span></div>
          ) : (
            renderTable()
          )}

          {view === 'kanban' && (
            <p className="crm-board-note">Showing up to {BOARD_COLUMN_LIMIT} leads per column. Drag cards between columns to change status, or use the table view for full pagination.</p>
          )}
          {view === 'table' && pageState.truncated && (
            <p className="crm-board-note">Showing the first matches within the scan limit. Narrow the filters or continue to the next page.</p>
          )}
        </section>
      )}

      {showForm && <LeadForm lead={editingLead} onClose={() => { setShowForm(false); setEditingLead(null); }} onSaved={(message) => { notify(message, 'success'); refresh(); }} />}
      {showImport && <LeadImport onClose={() => setShowImport(false)} onImported={(message) => { notify(message, 'success'); refresh(); }} />}
      {followUpLead && <FollowUpQuickEdit lead={followUpLead} onClose={() => setFollowUpLead(null)} onSaved={(message) => { notify(message, 'success'); refresh(); }} />}
    </>
  );
}
