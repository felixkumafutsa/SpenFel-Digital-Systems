import React, { useEffect, useMemo, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Edit3, Plus, RefreshCw, Search, Server } from 'lucide-react';
import { auth } from '../../firebase';
import { useCrmToast } from '../crm/CrmUi';
import {
  BILLING_CYCLES,
  BILLING_TYPES,
  CLIENT_SERVICE_STATUSES,
  DEFAULT_CURRENCY,
  SERVICE_CATEGORIES,
  SERVICE_LINE_LABELS,
  SERVICE_LINES,
} from './clientConstants.js';
import {
  addBillingCycle,
  buildServicePayload,
  daysUntilExpiry,
  emptyServiceForm,
  formatDate,
  formatMoney,
  getRenewalState,
  serviceFromCatalogue,
  validateClientService,
} from './clientAreaUtils.js';
import { createClientService, renewClientService, updateClientService } from './clientAreaService.js';
import { ClientAlert, ClientBadge, ClientDialog, ClientField, ClientFormErrors, ClientLoading } from './ClientAreaUi.jsx';

function ServiceForm({ record, accounts, catalogue, initialClientId, onClose, onSaved }) {
  const [values, setValues] = useState(() => {
    if (record) return { ...emptyServiceForm(), ...buildServicePayload(record, null), amount: String(record.amount ?? ''), autoRenew: record.autoRenew === true };
    return emptyServiceForm(initialClientId || accounts[0]?.id || '');
  });
  const [catalogueId, setCatalogueId] = useState('');
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const setField = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === 'billingType' && value === 'One-off') {
        next.billingCycle = 'None';
        next.expiryDate = '';
        next.autoRenew = false;
      } else if (field === 'billingType' && value === 'Recurring') {
        next.billingCycle = current.billingCycle === 'None' ? 'Annual' : current.billingCycle;
        next.expiryDate = next.startDate ? addBillingCycle(next.startDate, next.billingCycle) : '';
      } else if (field === 'billingCycle' && next.billingType === 'Recurring' && next.startDate) {
        next.expiryDate = addBillingCycle(next.startDate, value);
      } else if (field === 'startDate' && next.billingType === 'Recurring' && value) {
        next.expiryDate = addBillingCycle(value, next.billingCycle);
      }
      return next;
    });
  };

  const chooseCatalogue = (event) => {
    const id = event.target.value;
    setCatalogueId(id);
    const item = catalogue.find((entry) => entry.id === id);
    if (item) {
      setValues((current) => serviceFromCatalogue(item, current.clientId));
      setErrors({});
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const validationErrors = validateClientService(values);
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setNotice('');
    setSaving(true);
    try {
      const userId = auth?.currentUser?.uid || null;
      if (record) await updateClientService(record.id, values, userId);
      else await createClientService(values, userId);
      onSaved();
    } catch (error) {
      setNotice(error?.message || 'Could not save this service. Check your connection and Firestore rules.');
    } finally {
      setSaving(false);
    }
  };

  const activeCatalogue = catalogue.filter((item) => item.active !== false);

  return (
    <ClientDialog
      eyebrow={record ? 'EDIT SERVICE' : 'NEW SERVICE'}
      title={record ? 'Edit service' : 'Record a client service'}
      onClose={onClose}
      saving={saving}
      wide
    >
      <form className="admin-editor-form" onSubmit={submit}>
        {notice && <ClientAlert>{notice}</ClientAlert>}
        <ClientFormErrors errors={errors} />

        {!record && activeCatalogue.length > 0 && (
          <ClientField label="Start from catalogue" hint="Optional — reuse an offering derived from your recorded services to pre-fill billing, price and renewal.">
            <select value={catalogueId} onChange={chooseCatalogue}>
              <option value="">Custom / one-off entry</option>
              {activeCatalogue.map((item) => <option key={item.id} value={item.id}>{item.name} ({item.billingType} · {item.billingCycle})</option>)}
            </select>
          </ClientField>
        )}

        <div className="client-area__grid-2">
          <ClientField label="Client" required>
            <select data-dialog-autofocus value={values.clientId} onChange={setField('clientId')} required>
              <option value="">Select a client…</option>
              {accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </ClientField>
          <ClientField label="Service name" required>
            <input value={values.serviceName} onChange={setField('serviceName')} maxLength={160} required placeholder="e.g. example.org annual hosting" />
          </ClientField>
        </div>

        <div className="client-area__grid-2">
          <ClientField label="Service line" required>
            <select value={values.serviceLine} onChange={setField('serviceLine')}>
              {SERVICE_LINES.map((line) => <option key={line.id} value={line.id}>{line.label}</option>)}
            </select>
          </ClientField>
          <ClientField label="Category" required>
            <select value={values.category} onChange={setField('category')}>
              {SERVICE_CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
            </select>
          </ClientField>
        </div>

        <div className="client-area__grid-2">
          <ClientField label="Billing type" required>
            <select value={values.billingType} onChange={setField('billingType')}>
              {BILLING_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </ClientField>
          <ClientField label="Billing cycle" required>
            <select value={values.billingCycle} onChange={setField('billingCycle')} disabled={values.billingType === 'One-off'}>
              {BILLING_CYCLES.map((cycle) => <option key={cycle} value={cycle} disabled={values.billingType === 'Recurring' && cycle === 'None'}>{cycle}</option>)}
            </select>
          </ClientField>
        </div>

        <div className="client-area__grid-3">
          <ClientField label="Amount" required><input type="number" min="0" step="0.01" value={values.amount} onChange={setField('amount')} required /></ClientField>
          <ClientField label="Currency" required><input value={values.currency} onChange={setField('currency')} maxLength={8} required placeholder={DEFAULT_CURRENCY} /></ClientField>
          <ClientField label="Status" required>
            <select value={values.status} onChange={setField('status')}>
              {CLIENT_SERVICE_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </ClientField>
        </div>

        <div className="client-area__grid-2">
          <ClientField label="Start date"><input type="date" value={values.startDate} onChange={setField('startDate')} /></ClientField>
          <ClientField label="Expiry / renewal date" hint={values.billingType === 'Recurring' ? 'Used for renewal alerts.' : 'One-off services do not expire.'}>
            <input type="date" value={values.expiryDate} onChange={setField('expiryDate')} disabled={values.billingType === 'One-off'} />
          </ClientField>
        </div>

        {values.billingType === 'Recurring' && (
          <label className="client-area__checkbox"><input type="checkbox" checked={values.autoRenew === true} onChange={setField('autoRenew')} /> Auto-renew with provider</label>
        )}

        <div className="client-area__grid-3">
          <ClientField label="Provider / registrar"><input value={values.provider} onChange={setField('provider')} maxLength={120} placeholder="Host or registrar" /></ClientField>
          <ClientField label="Domain name"><input value={values.domainName} onChange={setField('domainName')} maxLength={160} placeholder="example.org" /></ClientField>
          <ClientField label="Reference / receipt"><input value={values.externalReference} onChange={setField('externalReference')} maxLength={120} /></ClientField>
        </div>
        <ClientField label="Notes"><textarea rows={3} maxLength={4000} value={values.notes} onChange={setField('notes')} /></ClientField>

        <div className="admin-dialog__actions">
          <button className="admin-button admin-button--quiet" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="admin-button admin-button--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : record ? 'Save changes' : 'Record service'}</button>
        </div>
      </form>
    </ClientDialog>
  );
}

export default function ClientServices({ data }) {
  const notify = useCrmToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const [search, setSearch] = useState('');
  const [clientFilter, setClientFilter] = useState(searchParams.get('client') || '');
  const [billingFilter, setBillingFilter] = useState('');
  const [lineFilter, setLineFilter] = useState('');
  const [windowFilter, setWindowFilter] = useState('');
  const [renewingId, setRenewingId] = useState('');

  const accountNames = useMemo(() => new Map(data.accounts.map((account) => [account.id, account.name])), [data.accounts]);

  const paramClient = searchParams.get('client') || '';
  const paramEdit = searchParams.get('edit') || '';
  const paramNew = searchParams.get('new') === '1';
  const editingRecord = paramEdit ? data.services.find((item) => item.id === paramEdit) || null : null;
  const showForm = Boolean(paramNew || paramEdit);

  const closeForm = () => {
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    next.delete('edit');
    setSearchParams(next, { replace: true });
  };
  const openNew = (clientId = '') => {
    const next = new URLSearchParams(searchParams);
    next.set('new', '1');
    if (clientId) next.set('client', clientId);
    setSearchParams(next, { replace: true });
  };
  const openEdit = (serviceId) => {
    const next = new URLSearchParams(searchParams);
    next.delete('new');
    next.set('edit', serviceId);
    setSearchParams(next, { replace: true });
  };

  useEffect(() => {
    if (paramClient) setClientFilter(paramClient);
  }, [paramClient]);

  const rows = useMemo(() => data.services.map((service) => ({
    ...service,
    clientName: accountNames.get(service.clientId) || 'Unknown client',
    renewal: getRenewalState(service),
    days: daysUntilExpiry(service.expiryDate),
  })), [data.services, accountNames]);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return rows.filter((service) => {
      if (clientFilter && service.clientId !== clientFilter) return false;
      if (billingFilter && service.billingType !== billingFilter) return false;
      if (lineFilter && service.serviceLine !== lineFilter) return false;
      if (windowFilter === 'due30' && !(service.status === 'Active' && service.days != null && service.days >= 0 && service.days <= 30)) return false;
      if (windowFilter === 'due60' && !(service.status === 'Active' && service.days != null && service.days >= 0 && service.days <= 60)) return false;
      if (windowFilter === 'expired' && !(service.status === 'Active' && service.days != null && service.days < 0)) return false;
      if (windowFilter === 'one-off' && service.billingType !== 'One-off') return false;
      if (!needle) return true;
      return [service.clientName, service.serviceName, service.domainName, service.provider, service.category, service.externalReference]
        .some((value) => String(value || '').toLowerCase().includes(needle));
    }).sort((a, b) => String(a.expiryDate || '9999-99-99').localeCompare(String(b.expiryDate || '9999-99-99')));
  }, [rows, search, clientFilter, billingFilter, lineFilter, windowFilter]);

  const renew = async (service) => {
    setRenewingId(service.id);
    try {
      const nextDate = await renewClientService(service, auth?.currentUser?.uid || null);
      notify(`Renewed “${service.serviceName}” until ${formatDate(nextDate)}.`);
    } catch (error) {
      notify(error?.message || 'Could not renew this service.', 'error');
    } finally {
      setRenewingId('');
    }
  };

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">SUBSCRIPTIONS & ASSETS</p>
          <h1>Services & renewals</h1>
          <p>Track who subscribed to which service, when it starts, what it costs, and when it expires.</p>
        </div>
        <button className="admin-button admin-button--primary" type="button" onClick={() => openNew(clientFilter)} disabled={data.accounts.length === 0}><Plus size={16} /> Add service</button>
      </div>

      {data.status === 'error' && <ClientAlert>{data.error}</ClientAlert>}
      {data.status === 'loading' && <ClientLoading message="Loading services…" />}
      {data.status === 'ready' && data.accounts.length === 0 && (
        <ClientAlert>Add a client first before recording a service. <Link className="crm-link" to="/admin/clients/accounts">Go to Clients</Link></ClientAlert>
      )}

      <section className="admin-card">
        <div className="crm-toolbar">
          <label className="crm-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search services, domains, providers…" /></label>
          <label className="admin-field crm-filter-field"><span>Client</span>
            <select value={clientFilter} onChange={(event) => setClientFilter(event.target.value)}>
              <option value="">All clients</option>
              {data.accounts.map((account) => <option key={account.id} value={account.id}>{account.name}</option>)}
            </select>
          </label>
          <label className="admin-field crm-filter-field"><span>Renewal</span>
            <select value={windowFilter} onChange={(event) => setWindowFilter(event.target.value)}>
              <option value="">All</option>
              <option value="due30">Due in 30 days</option>
              <option value="due60">Due in 60 days</option>
              <option value="expired">Expired</option>
              <option value="one-off">One-off</option>
            </select>
          </label>
          <label className="admin-field crm-filter-field"><span>Billing</span>
            <select value={billingFilter} onChange={(event) => setBillingFilter(event.target.value)}>
              <option value="">All</option>
              {BILLING_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
          <label className="admin-field crm-filter-field"><span>Service line</span>
            <select value={lineFilter} onChange={(event) => setLineFilter(event.target.value)}>
              <option value="">All lines</option>
              {SERVICE_LINES.map((line) => <option key={line.id} value={line.id}>{line.label}</option>)}
            </select>
          </label>
        </div>

        {data.status === 'ready' && filtered.length === 0 ? (
          <div className="admin-empty"><Server size={24} /><strong>{data.services.length ? 'No matching services' : 'No services recorded'}</strong><span>{data.services.length ? 'Try adjusting your filters.' : 'Record hosting, a domain, a subscription or a one-off implementation to begin.'}</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Client / service</th><th>Line & category</th><th>Billing</th><th>Amount</th><th>Start → Expiry</th><th>Renewal</th><th>Actions</th></tr></thead>
              <tbody>
                {filtered.map((service) => {
                  const canRenew = service.status === 'Active' && service.billingType === 'Recurring' && service.billingCycle !== 'None';
                  return (
                    <tr key={service.id}>
                      <td>
                        <Link className="crm-link" to={`/admin/clients/accounts/${service.clientId}`}>{service.clientName}</Link>
                        <div><strong>{service.serviceName}</strong></div>
                        {(service.domainName || service.provider) && <div className="crm-muted">{[service.domainName, service.provider].filter(Boolean).join(' · ')}</div>}
                      </td>
                      <td>{SERVICE_LINE_LABELS[service.serviceLine] || service.serviceLine}<div className="crm-muted">{service.category}</div></td>
                      <td>{service.billingType}{service.billingType === 'Recurring' && <div className="crm-muted">{service.billingCycle}{service.autoRenew ? ' · auto' : ''}</div>}</td>
                      <td>{formatMoney(service.amount, service.currency)}</td>
                      <td>{formatDate(service.startDate)}{service.expiryDate && <> → <strong>{formatDate(service.expiryDate)}</strong></>}</td>
                      <td><ClientBadge tone={service.renewal.tone}>{service.renewal.label}</ClientBadge></td>
                      <td className="client-area__actions">
                        {canRenew && <button className="admin-button admin-button--small" type="button" disabled={renewingId === service.id} onClick={() => renew(service)}><RefreshCw size={13} /> Renew</button>}
                        <Link className="admin-button admin-button--small admin-button--quiet" to={`/admin/finance?prefill=1&type=Income&amount=${encodeURIComponent(service.amount || 0)}&currency=${encodeURIComponent(service.currency || '')}&description=${encodeURIComponent(service.serviceName)}&clientAccountId=${encodeURIComponent(service.clientId)}&clientServiceId=${encodeURIComponent(service.id)}`}>Payment</Link>
                        <button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => openEdit(service.id)}><Edit3 size={13} /> Edit</button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <p className="admin-data-footnote"><span><i />Live from Firestore</span> Renewing an active recurring service extends its expiry date by one billing cycle from the later of its current expiry or today.</p>

      {showForm && (paramNew || editingRecord) && (
        <ServiceForm
          record={editingRecord}
          accounts={data.accounts}
          catalogue={data.catalogue}
          initialClientId={paramClient}
          onClose={closeForm}
          onSaved={() => { closeForm(); notify(editingRecord ? 'Service updated.' : 'Service recorded.'); }}
        />
      )}
    </>
  );
}
