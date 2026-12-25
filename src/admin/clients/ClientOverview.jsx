import React, { useMemo } from 'react';
import { Link } from 'react-router-dom';
import { AlertCircle, ArrowUpRight, CalendarClock, Plus, Server, Users } from 'lucide-react';
import { RENEWAL_SOON_DAYS, SERVICE_LINE_LABELS } from './clientConstants.js';
import { computeClientAreaMetrics, formatDate, formatMoney } from './clientAreaUtils.js';
import { ClientAlert, ClientBadge, ClientLoading } from './ClientAreaUi.jsx';

export default function ClientOverview({ data }) {
  const metrics = useMemo(
    () => computeClientAreaMetrics(data.accounts, data.services),
    [data.accounts, data.services],
  );

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">CLIENT AREA</p>
          <h1>Renewal radar</h1>
          <p>Who subscribes to what, when it renews, and what was billed once off.</p>
        </div>
        <div className="crm-heading-actions">
          <Link className="admin-button admin-button--primary" to="/admin/clients/services"><Plus size={16} /> Add service</Link>
        </div>
      </div>

      {data.status === 'error' && <ClientAlert>{data.error}</ClientAlert>}
      {data.status === 'loading' && <ClientLoading />}

      <div className="admin-metric-grid">
        <article className="admin-metric-card admin-metric-card--views">
          <div className="admin-metric-card__top"><span>ACTIVE CLIENTS</span><Users size={18} aria-hidden="true" /></div>
          <strong>{data.status === 'ready' ? metrics.activeClients : '—'}</strong>
          <span className="admin-metric-card__note">{metrics.totalClients} total client records</span>
        </article>
        <article className="admin-metric-card admin-metric-card--visitors">
          <div className="admin-metric-card__top"><span>ACTIVE RECURRING</span><Server size={18} aria-hidden="true" /></div>
          <strong>{data.status === 'ready' ? metrics.activeRecurring : '—'}</strong>
          <span className="admin-metric-card__note">{metrics.oneOffCount} one-off services recorded</span>
        </article>
        <article className="admin-metric-card admin-metric-card--visitors">
          <div className="admin-metric-card__top"><span>DUE IN {RENEWAL_SOON_DAYS} DAYS</span><CalendarClock size={18} aria-hidden="true" /></div>
          <strong>{data.status === 'ready' ? metrics.dueWithin30 : '—'}</strong>
          <span className="admin-metric-card__note">{metrics.dueWithin60} due in 60 days · {metrics.expiredCount} expired</span>
        </article>
        <article className="admin-metric-card admin-metric-card--views">
          <div className="admin-metric-card__top"><span>MONTHLY RECURRING</span><ArrowUpRight size={18} aria-hidden="true" /></div>
          <strong>{data.status === 'ready'
            ? (metrics.monthlyRecurringByCurrency.length
              ? metrics.monthlyRecurringByCurrency.map(([code, total]) => formatMoney(total, code)).join(' + ')
              : formatMoney(0))
            : '—'}</strong>
          <span className="admin-metric-card__note">Normalised monthly equivalent, per currency</span>
        </article>
      </div>

      {(metrics.dueWithin30 > 0 || metrics.expiredCount > 0) && data.status === 'ready' && (
        <div className="admin-alert admin-alert--warning" role="status">
          <AlertCircle size={18} />
          <span>
            {metrics.dueWithin30} service{metrics.dueWithin30 === 1 ? '' : 's'} due within {RENEWAL_SOON_DAYS} days and {metrics.expiredCount} expired.
            Review the renewal list below.
          </span>
        </div>
      )}

      <div className="admin-overview-grid">
        <section className="admin-panel" aria-labelledby="upcoming-renewals-heading">
          <div className="admin-panel__heading">
            <div><p className="admin-kicker">RENEWAL QUEUE</p><h2 id="upcoming-renewals-heading">Upcoming expiries</h2></div>
            <Link className="admin-button admin-button--small admin-button--quiet" to="/admin/clients/services">All services</Link>
          </div>
          {data.status === 'ready' && metrics.upcoming.length === 0 ? (
            <div className="admin-empty admin-empty--compact">
              <Server size={22} />
              <strong>No dated recurring services yet</strong>
              <span>Add hosting, domain or subscription services with an expiry date to see renewals here.</span>
            </div>
          ) : (
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead><tr><th>Client</th><th>Service</th><th>Expiry</th><th>Amount</th><th>Status</th></tr></thead>
                <tbody>
                  {metrics.upcoming.slice(0, 12).map((service) => (
                    <tr key={service.id}>
                      <td><Link className="crm-link" to={`/admin/clients/accounts/${service.clientId}`}>{service.clientName}</Link></td>
                      <td><strong>{service.serviceName}</strong><div className="crm-muted">{service.category} · {service.billingCycle}</div></td>
                      <td>{formatDate(service.expiryDate)}</td>
                      <td>{formatMoney(service.amount, service.currency)}</td>
                      <td><ClientBadge tone={service.renewal.tone}>{service.renewal.label}</ClientBadge></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section className="admin-panel" aria-labelledby="service-lines-heading">
          <div className="admin-panel__heading">
            <div><p className="admin-kicker">OFFERINGS</p><h2 id="service-lines-heading">By service line</h2></div>
          </div>
          {data.status === 'ready' && metrics.byServiceLine.length === 0 ? (
            <div className="admin-empty admin-empty--compact"><Server size={22} /><strong>No services recorded</strong><span>Service lines appear once services are added.</span></div>
          ) : (
            <ol className="admin-path-list">
              {metrics.byServiceLine.map((line, index) => (
                <li key={line.id}>
                  <span className="admin-path-list__index">{String(index + 1).padStart(2, '0')}</span>
                  <span className="admin-path-list__path" title={SERVICE_LINE_LABELS[line.id] || line.label}>{SERVICE_LINE_LABELS[line.id] || line.label}</span>
                  <strong>{line.count}</strong>
                </li>
              ))}
            </ol>
          )}
          <p className="admin-data-footnote">
            <span><i />Live from Firestore</span>{' '}
            {metrics.oneOffTotalsByCurrency.length
              ? `One-off services total ${metrics.oneOffTotalsByCurrency.map(([code, total]) => formatMoney(total, code)).join(' + ')} and are excluded from expiry alerts.`
              : 'One-off services are excluded from expiry alerts.'}
          </p>
        </section>
      </div>
    </>
  );
}
