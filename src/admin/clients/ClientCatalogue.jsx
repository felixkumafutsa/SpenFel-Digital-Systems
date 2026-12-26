import React from 'react';
import { BookOpen } from 'lucide-react';
import {
  SERVICE_LINE_LABELS,
} from './clientConstants.js';
import { formatMoney } from './clientAreaUtils.js';
import { ClientAlert, ClientBadge, ClientLoading } from './ClientAreaUi.jsx';

export default function ClientCatalogue({ data }) {
  const sorted = data.catalogue;

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">DERIVED FROM RECORDED SERVICES</p>
          <h1>Service catalogue</h1>
          <p>Repeatable offerings summarised from your existing client services — no separate catalogue records to maintain.</p>
        </div>
      </div>

      {data.status === 'error' && <ClientAlert>{data.error}</ClientAlert>}
      {data.status === 'loading' && <ClientLoading message="Loading service catalogue…" />}

      <section className="admin-card">
        <div className="admin-card__heading">
          <div><p className="admin-kicker">OFFERINGS</p><h2>{sorted.length} {sorted.length === 1 ? 'offering' : 'offerings'}</h2></div>
        </div>
        {data.status === 'ready' && sorted.length === 0 ? (
          <div className="admin-empty"><BookOpen size={24} /><strong>No offerings yet</strong><span>Record a client service first; its name, billing and price will appear here as a reusable template.</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Offering</th><th>Service line</th><th>Category</th><th>Billing</th><th>Default price</th><th>In use</th></tr></thead>
              <tbody>
                {sorted.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong>{item.description && <div className="crm-muted">{item.description}</div>}</td>
                    <td>{SERVICE_LINE_LABELS[item.serviceLine] || item.serviceLine}</td>
                    <td>{item.category}</td>
                    <td>{item.billingType}{item.billingType === 'Recurring' && <div className="crm-muted">{item.billingCycle}</div>}</td>
                    <td>{Number(item.defaultAmount) > 0 ? formatMoney(item.defaultAmount, item.currency) : 'Quote'}</td>
                    <td><ClientBadge tone="blue">{item.usageCount} {item.usageCount === 1 ? 'service' : 'services'}</ClientBadge></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="admin-data-footnote"><span><i />Derived from client services</span> Choosing an offering when adding a service pre-fills billing, price and renewal; it never creates a catalogue record.</p>
    </>
  );
}
