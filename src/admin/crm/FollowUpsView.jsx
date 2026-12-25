import React from 'react';
import { Link } from 'react-router-dom';
import {
  AlertCircle,
  ArrowUpRight,
  CalendarClock,
  CheckCircle2,
  Clock3,
  Loader2,
  Pencil,
  RefreshCw,
  Target,
  User,
  Users,
} from 'lucide-react';
import { formatDate, startOfDay, toDateInputValue } from './crmUtils';
import { CrmSkeleton } from './CrmUi';

const BUCKET_META = {
  overdue: {
    label: 'Overdue',
    hint: 'Past the scheduled date',
    statHint: 'Needs attention now',
    icon: AlertCircle,
    emptyTitle: 'Nothing overdue',
    emptyHint: 'Every scheduled follow-up is still on time.',
  },
  today: {
    label: 'Due today',
    hint: 'Action needed today',
    statHint: 'Scheduled for today',
    icon: Clock3,
    emptyTitle: 'Nothing due today',
    emptyHint: 'No follow-ups are scheduled for today.',
  },
  upcoming: {
    label: 'Upcoming',
    hint: 'Coming up next',
    statHint: 'Scheduled soon',
    icon: CalendarClock,
    emptyTitle: 'No upcoming follow-ups',
    emptyHint: 'Follow-ups within the horizon will appear here.',
  },
};

function dateParts(value) {
  const input = toDateInputValue(value);
  if (!input) return { day: '—', month: '' };
  const date = new Date(`${input}T00:00:00`);
  if (Number.isNaN(date.getTime())) return { day: '—', month: '' };
  return {
    day: date.toLocaleDateString(undefined, { day: '2-digit' }),
    month: date.toLocaleDateString(undefined, { month: 'short' }),
  };
}

function daysFromToday(value) {
  const input = toDateInputValue(value);
  if (!input) return null;
  const target = startOfDay(new Date(`${input}T00:00:00`));
  if (Number.isNaN(target.getTime())) return null;
  return Math.round((target - startOfDay(new Date())) / 86400000);
}

function urgencyLabel(value) {
  const days = daysFromToday(value);
  if (days === null) return 'No date set';
  if (days < 0) return `${Math.abs(days)} day${Math.abs(days) === 1 ? '' : 's'} overdue`;
  if (days === 0) return 'Due today';
  return `In ${days} day${days === 1 ? '' : 's'}`;
}

function jumpToBucket(tone) {
  const target = document.getElementById(`crm-followups-${tone}`);
  if (!target) return;
  const reducedMotion = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'start' });
  target.focus?.({ preventScroll: true });
}

function FollowUpStat({ tone, count, hint, onJump }) {
  const meta = BUCKET_META[tone];
  const Icon = meta.icon;
  return (
    <button type="button" className={`crm-followup-stat crm-followup-stat--${tone}`} onClick={onJump}>
      <span className="crm-followup-stat__icon"><Icon size={18} aria-hidden="true" /></span>
      <span className="crm-followup-stat__body">
        <strong>{count}</strong>
        <span className="crm-followup-stat__label">{meta.label}</span>
        <small>{hint}</small>
      </span>
      <ArrowUpRight size={15} className="crm-followup-stat__jump" aria-hidden="true" />
    </button>
  );
}

function FollowUpItem({ lead, tone, busyId, onEdit }) {
  const parts = dateParts(lead.nextFollowUpDate);
  const priority = lead.priority || 'Medium';
  const contact = lead.contactPerson || lead.email || 'No contact person';
  return (
    <article className={`crm-followup-item crm-followup-item--${tone}`}>
      <div className="crm-followup-item__top">
        <div className="crm-followup-item__date" title={formatDate(lead.nextFollowUpDate)}>
          <strong>{parts.day}</strong>
          <span>{parts.month}</span>
        </div>
        <div className="crm-followup-item__main">
          <div className="crm-followup-item__title">
            <Link to={`/admin/crm/leads/${lead.id}`}>{lead.organisationName}</Link>
            <span className={`crm-badge crm-badge--priority-${priority.toLowerCase()}`}>{priority}</span>
          </div>
          <p className="crm-followup-item__product">{lead.productService || 'No product/service'}</p>
          <p className="crm-followup-item__action">
            <Target size={13} aria-hidden="true" />
            <span>{lead.nextAction || 'No next action set'}</span>
          </p>
          {lead.generalNotes && <p className="crm-followup-item__notes">{lead.generalNotes}</p>}
          <p className="crm-followup-item__contact">
            <User size={13} aria-hidden="true" />
            <span>{contact}</span>
          </p>
        </div>
      </div>
      <div className="crm-followup-item__footer">
        <span className={`crm-followup-item__due crm-followup-item__due--${tone}`}>
          {urgencyLabel(lead.nextFollowUpDate)}
        </span>
        <div className="crm-followup-item__actions">
          <button
            type="button"
            className="admin-button admin-button--quiet admin-button--small"
            onClick={() => onEdit(lead)}
            disabled={busyId === lead.id}
          >
            <Pencil size={13} /> Update
          </button>
          <Link
            to={`/admin/crm/leads/${lead.id}`}
            className="admin-button admin-button--primary admin-button--small"
            aria-label={`Open ${lead.organisationName}`}
          >
            Open <ArrowUpRight size={13} />
          </Link>
        </div>
      </div>
    </article>
  );
}

function BucketSection({ tone, leads, busyId, onEdit, horizon }) {
  const meta = BUCKET_META[tone];
  const Icon = meta.icon;
  const title = tone === 'upcoming' ? `Upcoming (${horizon} days)` : meta.label;
  return (
    <section
      id={`crm-followups-${tone}`}
      className={`crm-followup-bucket crm-followup-bucket--${tone}`}
      aria-labelledby={`crm-followups-${tone}-title`}
      tabIndex={-1}
    >
      <header className="crm-followup-bucket__heading">
        <span className="crm-followup-bucket__icon"><Icon size={17} aria-hidden="true" /></span>
        <div className="crm-followup-bucket__titles">
          <h3 id={`crm-followups-${tone}-title`}>{title}</h3>
          <p>{meta.hint}</p>
        </div>
        <span className={`crm-followup-bucket__count crm-followup-bucket__count--${tone}`}>{leads.length}</span>
      </header>

      {leads.length === 0 ? (
        <div className="crm-followup-bucket__empty">
          <CheckCircle2 size={20} aria-hidden="true" />
          <strong>{meta.emptyTitle}</strong>
          <span>{meta.emptyHint}</span>
        </div>
      ) : (
        <div className="crm-followup-list">
          {leads.map((lead) => (
            <FollowUpItem key={lead.id} lead={lead} tone={tone} busyId={busyId} onEdit={onEdit} />
          ))}
        </div>
      )}
    </section>
  );
}

export default function FollowUpsView({ buckets, loading, error, horizon, onRefresh, onEdit, busyId = '', refreshing = false }) {
  const overdue = buckets?.overdue || [];
  const dueToday = buckets?.today || [];
  const upcoming = buckets?.upcoming || [];
  const total = overdue.length + dueToday.length + upcoming.length;

  return (
    <div className="crm-followups">
      <section className="crm-followups__hero">
        <div className="crm-followups__hero-copy">
          <span className="crm-followups__hero-icon"><CalendarClock size={22} aria-hidden="true" /></span>
          <div>
            <p className="admin-kicker">FOLLOW-UPS</p>
            <h2 id="crm-followups-heading">Follow-up queue</h2>
            <p className="crm-followups__subtitle">
              {total === 0
                ? 'No follow-ups need attention right now.'
                : `${total} follow-up${total === 1 ? '' : 's'} are overdue or due within the next ${horizon} days.`}
            </p>
          </div>
        </div>
        <div className="crm-followups__hero-actions">
          <span className="crm-followups__horizon"><CalendarClock size={14} aria-hidden="true" /> Next {horizon} days</span>
          <button type="button" className="admin-button admin-button--quiet admin-button--small" onClick={onRefresh} disabled={refreshing}>
            {refreshing ? <Loader2 className="admin-spin" size={14} /> : <RefreshCw size={14} />} Refresh
          </button>
        </div>
      </section>

      <div className="crm-followup-stats" aria-label="Follow-up summary">
        <FollowUpStat tone="overdue" count={overdue.length} hint={BUCKET_META.overdue.statHint} onJump={() => jumpToBucket('overdue')} />
        <FollowUpStat tone="today" count={dueToday.length} hint={BUCKET_META.today.statHint} onJump={() => jumpToBucket('today')} />
        <FollowUpStat tone="upcoming" count={upcoming.length} hint={`Within ${horizon} days`} onJump={() => jumpToBucket('upcoming')} />
      </div>

      {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}

      {loading ? (
        <CrmSkeleton variant="followup" count={3} />
      ) : total === 0 ? (
        <div className="admin-card crm-followups__empty">
          <div className="crm-followups__empty-icon"><CheckCircle2 size={26} aria-hidden="true" /></div>
          <strong>You are all caught up</strong>
          <span>No follow-ups are overdue or scheduled within the next {horizon} days.</span>
          <Link to="/admin/crm/leads" className="admin-button admin-button--quiet admin-button--small">
            <Users size={14} /> Go to leads
          </Link>
        </div>
      ) : (
        <div className="crm-followup-buckets">
          <BucketSection tone="overdue" leads={overdue} busyId={busyId} onEdit={onEdit} horizon={horizon} />
          <BucketSection tone="today" leads={dueToday} busyId={busyId} onEdit={onEdit} horizon={horizon} />
          <BucketSection tone="upcoming" leads={upcoming} busyId={busyId} onEdit={onEdit} horizon={horizon} />
        </div>
      )}
    </div>
  );
}
