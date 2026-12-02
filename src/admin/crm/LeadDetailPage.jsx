import React, { useEffect, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  AlertCircle,
  Archive,
  ArchiveRestore,
  ArrowLeft,
  CalendarClock,
  Check,
  Loader2,
  Pencil,
  Plus,
} from 'lucide-react';
import { auth } from '../../firebase';
import { archiveLead, setLeadStatus, subscribeLead, subscribeLeadActivities, subscribeLeads } from './crmService';
import { LEAD_STATUSES } from './crmConstants';
import { formatCurrency, formatDate, formatDateTime, isDueToday, isOverdue } from './crmUtils';
import LeadForm from './LeadForm';
import ActivityForm from './ActivityForm';

function DetailItem({ label, value, children }) {
  return (
    <div className="crm-detail-item">
      <dt>{label}</dt>
      <dd>{children || value || '—'}</dd>
    </div>
  );
}

export default function LeadDetailPage({ leadId: leadIdProp }) {
  const { leadId: routeLeadId } = useParams();
  const leadId = leadIdProp || routeLeadId;
  const navigate = useNavigate();
  const [leadState, setLeadState] = useState({ status: 'loading', lead: null, error: '' });
  const [activityState, setActivityState] = useState({ status: 'loading', activities: [], error: '' });
  const [allLeads, setAllLeads] = useState([]);
  const [showEdit, setShowEdit] = useState(false);
  const [showActivity, setShowActivity] = useState(false);
  const [notice, setNotice] = useState({ type: '', message: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!leadId) return undefined;
    return subscribeLead(leadId, (lead) => {
      setLeadState({ status: lead ? 'ready' : 'missing', lead, error: '' });
    }, (error) => {
      console.error('Failed to load lead:', error);
      setLeadState({ status: 'error', lead: null, error: 'Could not load this lead.' });
    });
  }, [leadId]);

  useEffect(() => {
    if (!leadId) return undefined;
    return subscribeLeadActivities(leadId, (activities) => {
      setActivityState({ status: 'ready', activities, error: '' });
    }, (error) => {
      console.error('Failed to load activities:', error);
      setActivityState({ status: 'error', activities: [], error: 'Could not load activity history.' });
    });
  }, [leadId]);

  useEffect(() => {
    return subscribeLeads({ includeArchived: true }, (leads) => setAllLeads(leads), () => setAllLeads([]));
  }, []);

  const lead = leadState.lead;

  const changeStatus = async (status) => {
    if (!lead || lead.status === status) return;
    let lossReason = lead.lossReason || '';
    if (status === 'Lost') {
      const input = window.prompt('Optional loss reason (leave blank if not applicable):', lossReason);
      if (input === null) return;
      lossReason = input;
    }
    setBusy(true);
    setNotice({ type: '', message: '' });
    try {
      await setLeadStatus(lead.id, status, auth.currentUser?.uid || null, { lossReason });
      setNotice({ type: 'success', message: `Lead status updated to ${status}.` });
    } catch (error) {
      console.error('Failed to update status:', error);
      setNotice({ type: 'error', message: 'Could not update the lead status.' });
    } finally {
      setBusy(false);
    }
  };

  const toggleArchive = async () => {
    if (!lead) return;
    const nextArchived = !lead.archived;
    const confirmed = window.confirm(nextArchived ? `Archive ${lead.organisationName}?` : `Restore ${lead.organisationName}?`);
    if (!confirmed) return;
    setBusy(true);
    setNotice({ type: '', message: '' });
    try {
      await archiveLead(lead.id, auth.currentUser?.uid || null, nextArchived);
      setNotice({ type: 'success', message: nextArchived ? 'Lead archived.' : 'Lead restored.' });
    } catch (error) {
      console.error('Failed to archive lead:', error);
      setNotice({ type: 'error', message: 'Could not update the archive state.' });
    } finally {
      setBusy(false);
    }
  };

  if (leadState.status === 'loading') {
    return <div className="admin-empty"><Loader2 className="admin-spin" size={22} /><strong>Loading lead</strong></div>;
  }

  if (leadState.status === 'missing') {
    return (
      <div className="admin-empty">
        <AlertCircle size={22} /><strong>Lead not found</strong>
        <span>This lead may have been removed or you may not have access.</span>
        <button type="button" className="admin-button admin-button--quiet" onClick={() => navigate('/admin/crm/leads')}>Back to leads</button>
      </div>
    );
  }

  if (leadState.status === 'error' || !lead) {
    return <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{leadState.error || 'Could not load lead.'}</div>;
  }

  const followUpClass = isOverdue(lead.nextFollowUpDate) ? 'crm-followup crm-followup--overdue' : isDueToday(lead.nextFollowUpDate) ? 'crm-followup crm-followup--today' : '';

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker"><Link to="/admin/crm/leads" className="crm-breadcrumb"><ArrowLeft size={14} /> Leads</Link></p>
          <h1>{lead.organisationName}</h1>
          <p>{lead.productService || 'No product/service specified'}{lead.archived ? ' · Archived record' : ''}</p>
        </div>
        <div className="crm-heading-actions">
          <button type="button" className="admin-button admin-button--quiet" onClick={toggleArchive} disabled={busy}>{lead.archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}{lead.archived ? 'Restore' : 'Archive'}</button>
          <button type="button" className="admin-button admin-button--quiet" onClick={() => setShowEdit(true)}><Pencil size={16} /> Edit lead</button>
          <button type="button" className="admin-button admin-button--primary" onClick={() => setShowActivity(true)}><Plus size={16} /> Record activity</button>
        </div>
      </div>

      {notice.message && <div className={`admin-alert ${notice.type === 'error' ? 'admin-alert--error' : ''}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.type === 'error' ? <AlertCircle size={17} /> : <Check size={17} />}{notice.message}</div>}

      <div className="crm-detail-grid">
        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">ORGANISATION</p><h2>Organisation and contact</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Organisation name" value={lead.organisationName} />
            <DetailItem label="Industry" value={lead.industry} />
            <DetailItem label="Website">{lead.website ? <a href={lead.website} target="_blank" rel="noreferrer" className="crm-link">{lead.website}</a> : '—'}</DetailItem>
            <DetailItem label="Contact person" value={lead.contactPerson} />
            <DetailItem label="Position" value={lead.contactPosition} />
            <DetailItem label="Email">{lead.email ? <a href={`mailto:${lead.email}`} className="crm-link">{lead.email}</a> : '—'}</DetailItem>
            <DetailItem label="Phone">{lead.phone ? <a href={`tel:${lead.phone}`} className="crm-link">{lead.phone}</a> : '—'}</DetailItem>
            <DetailItem label="WhatsApp">{lead.whatsapp ? <a href={`https://wa.me/${lead.whatsapp.replace(/[^\d]/g, '')}`} target="_blank" rel="noreferrer" className="crm-link">{lead.whatsapp}</a> : '—'}</DetailItem>
          </dl>
        </section>

        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">OPPORTUNITY</p><h2>Opportunity information</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Product / service" value={lead.productService} />
            <DetailItem label="Description" value={lead.opportunityDescription} />
            <DetailItem label="Estimated value" value={lead.estimatedValue != null ? formatCurrency(lead.estimatedValue, lead.currency) : '—'} />
            <DetailItem label="Lead source" value={lead.leadSource} />
          </dl>
        </section>

        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">STATUS</p><h2>Lead status and priority</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Status"><span className={`crm-badge crm-badge--${String(lead.status || 'new').toLowerCase().replace(/[^a-z]+/g, '-')}`}>{lead.status}</span></DetailItem>
            <DetailItem label="Priority"><span className={`crm-badge crm-badge--priority-${String(lead.priority || 'medium').toLowerCase()}`}>{lead.priority}</span></DetailItem>
            <DetailItem label="Loss reason" value={lead.status === 'Lost' ? lead.lossReason || 'Not specified' : '—'} />
          </dl>
          <label className="admin-field crm-status-field"><span>Change status</span>
            <select value={lead.status} disabled={busy} onChange={(e) => changeStatus(e.target.value)}>
              {LEAD_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
        </section>

        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">FOLLOW-UP</p><h2>Next action and follow-up</h2></div></div>
          <dl className="crm-detail-list">
            <DetailItem label="Next action" value={lead.nextAction} />
            <DetailItem label="Next follow-up date"><span className={followUpClass}>{formatDate(lead.nextFollowUpDate)}{isOverdue(lead.nextFollowUpDate) ? ' (Overdue)' : isDueToday(lead.nextFollowUpDate) ? ' (Today)' : ''}</span></DetailItem>
          </dl>
        </section>

        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">NOTES</p><h2>General notes</h2></div></div>
          <p className="crm-notes">{lead.generalNotes || 'No general notes yet.'}</p>
        </section>

        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">HISTORY</p><h2>Engagement history</h2></div><button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={() => setShowActivity(true)}><Plus size={14} /> Add activity</button></div>
          {activityState.status === 'loading' ? (
            <div className="admin-empty admin-empty--compact"><Loader2 className="admin-spin" size={20} /><strong>Loading activities</strong></div>
          ) : activityState.error ? (
            <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{activityState.error}</div>
          ) : activityState.activities.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><CalendarClock size={20} /><strong>No engagement history yet</strong><span>Record calls, emails, meetings, and follow-ups to build a timeline.</span></div>
          ) : (
            <div className="crm-activity-list">
              {activityState.activities.map((activity) => (
                <article key={activity.id} className="crm-activity-item">
                  <div className="crm-activity-item__meta">
                    <span className="crm-badge crm-badge--slate">{activity.activityType}</span>
                    <time>{formatDateTime(activity.activityDate)}</time>
                  </div>
                  <strong>{activity.subject || activity.activityType}</strong>
                  {activity.description && <p>{activity.description}</p>}
                </article>
              ))}
            </div>
          )}
        </section>

        <section className="admin-card crm-detail-full">
          <div className="admin-card__heading"><div><p className="admin-kicker">METADATA</p><h2>Record metadata</h2></div></div>
          <dl className="crm-detail-list crm-detail-list--meta">
            <DetailItem label="Created" value={formatDateTime(lead.createdAt)} />
            <DetailItem label="Updated" value={formatDateTime(lead.updatedAt)} />
            <DetailItem label="Created by" value={lead.createdBy || '—'} />
            <DetailItem label="Updated by" value={lead.updatedBy || '—'} />
            <DetailItem label="Record ID" value={lead.id} />
          </dl>
        </section>
      </div>

      {showEdit && <LeadForm lead={lead} existingLeads={allLeads} onClose={() => setShowEdit(false)} onSaved={(message) => setNotice({ type: 'success', message })} />}
      {showActivity && <ActivityForm leadId={lead.id} onClose={() => setShowActivity(false)} onSaved={(message) => setNotice({ type: 'success', message })} />}
    </>
  );
}
