import React, { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ArrowLeft, Building2, Edit3, Plus, RefreshCw, Search } from 'lucide-react';
import { auth } from '../../firebase';
import { useCrmToast } from '../crm/CrmUi';
import { CLIENT_STATUSES, CLIENT_TYPES, SERVICE_LINE_LABELS } from './clientConstants.js';
import {
  buildAccountPayload,
  emptyAccountForm,
  formatDate,
  formatMoney,
  getClientServices,
  getRenewalState,
  validateClientAccount,
} from './clientAreaUtils.js';
import { createClientAccount, renewClientService, updateClientAccount } from './clientAreaService.js';
import { ClientAlert, ClientBadge, ClientDialog, ClientField, ClientFormErrors, ClientLoading } from './ClientAreaUi.jsx';

const STATUS_TONES = { Active: 'green', Onboarding: 'blue', 'At risk': 'amber', Paused: 'slate', Former: 'slate' };

function AccountForm({ record, onClose, onSaved, accounts }) {
  const [values, setValues] = useState(() => record
    ? { ...emptyAccountForm(), ...buildAccountPayload(record, null) }
    : emptyAccountForm());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const setField = (field) => (event) => setValues((current) => ({ ...current, [field]: event.target.value }));

  const submit = async (event) => {
    event.preventDefault();
    const validationErrors = validateClientAccount(values);
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setNotice('');
    setSaving(true);
    try {
      const userId = auth?.currentUser?.uid || null;
      if (record) {
        await updateClientAccount(record.id, values, userId);
      } else {
        const duplicate = accounts.some((item) => item.name.trim().toLowerCase() === values.name.trim().toLowerCase());
        if (duplicate && !window.confirm(`A client named "${values.name.trim()}" already exists. Save another record anyway?`)) {
          return;
        }
        await createClientAccount(values, userId);
      }
      onSaved();
    } catch (error) {
      setNotice(error?.message || 'Could not save the client. Check your connection and Firestore rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ClientDialog eyebrow={record ? 'EDIT CLIENT' : 'NEW CLIENT'} title={record ? 'Edit client' : 'Add a client'} onClose={onClose} saving={saving}>
      <form className="admin-editor-form" onSubmit={submit}>
        {notice && <ClientAlert>{notice}</ClientAlert>}
        <ClientFormErrors errors={errors} />
        <ClientField label="Organisation / client name" required>
          <input data-dialog-autofocus value={values.name} onChange={setField('name')} maxLength={160} required />
        </ClientField>
        <div className="client-area__grid-2">
          <ClientField label="Client type" required>
            <select value={values.clientType} onChange={setField('clientType')}>
              {CLIENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </ClientField>
          <ClientField label="Relationship status" required>
            <select value={values.status} onChange={setField('status')}>
              {CLIENT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </ClientField>
        </div>
        <div className="client-area__grid-2">
          <ClientField label="Contact person"><input value={values.contactName} onChange={setField('contactName')} maxLength={120} /></ClientField>
          <ClientField label="Contact email"><input type="email" value={values.contactEmail} onChange={setField('contactEmail')} maxLength={254} /></ClientField>
        </div>
        <div className="client-area__grid-2">
          <ClientField label="Phone"><input value={values.contactPhone} onChange={setField('contactPhone')} maxLength={40} /></ClientField>
          <ClientField label="WhatsApp"><input value={values.whatsapp} onChange={setField('whatsapp')} maxLength={40} /></ClientField>
        </div>
        <ClientField label="SpenFel account owner"><input value={values.accountOwner} onChange={setField('accountOwner')} maxLength={120} placeholder="Staff member responsible" /></ClientField>
        <ClientField label="Notes"><textarea rows={3} maxLength={4000} value={values.notes} onChange={setField('notes')} /></ClientField>
        <div className="admin-dialog__actions">
          <button className="admin-button admin-button--quiet" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="admin-button admin-button--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : record ? 'Save changes' : 'Add client'}</button>
        </div>
      </form>
    </ClientDialog>
  );
}

function ClientDetail({ account, services, transactions, onEdit, onBack }) {
  const notify = useCrmToast();
  const [renewingId, setRenewingId] = useState('');
  const clientServices = useMemo(() => getClientServices(services, account.id), [services, account.id]);
  const linkedTransactions = useMemo(() => {
    const serviceIds = new Set(clientServices.map((service) => service.id));
    return transactions.filter((tx) => tx.clientAccountId === account.id || (tx.clientServiceId && serviceIds.has(tx.clientServiceId)));
  }, [transactions, account.id, clientServices]);
  const totalsByCurrency = useMemo(() => {
    const totals = new Map();
    clientServices.forEach((service) => {
      const code = service.currency || 'MWK';
      totals.set(code, (totals.get(code) || 0) + (Number(service.amount) || 0));
    });
    return [...totals.entries()];
  }, [clientServices]);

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
          <p className="admin-kicker">CLIENT RECORD</p>
          <h1>{account.name}</h1>
          <p>{account.clientType || 'Client'} · {account.contactName || 'No contact listed'} {account.accountOwner ? `· Owner: ${account.accountOwner}` : ''}</p>
        </div>
        <div className="crm-heading-actions">
          <button className="admin-button admin-button--quiet" type="button" onClick={onBack}><ArrowLeft size={16} /> All clients</button>
          <button className="admin-button admin-button--quiet" type="button" onClick={() => onEdit(account)}><Edit3 size={16} /> Edit client</button>
          <Link className="admin-button admin-button--quiet" to={`/admin/finance?prefill=1&type=Income&clientAccountId=${encodeURIComponent(account.id)}`}><Plus size={16} /> Record payment</Link>
          <Link className="admin-button admin-button--primary" to={`/admin/clients/services?client=${encodeURIComponent(account.id)}&new=1`}><Plus size={16} /> Add service</Link>
        </div>
      </div>

      <div className="admin-metric-grid">
        <article className="admin-metric-card admin-metric-card--views">
          <div className="admin-metric-card__top"><span>RELATIONSHIP</span><Building2 size={18} /></div>
          <strong>{account.status || '—'}</strong>
          <span className="admin-metric-card__note">{account.contactEmail || 'No email recorded'}</span>
        </article>
        <article className="admin-metric-card admin-metric-card--visitors">
          <div className="admin-metric-card__top"><span>SERVICES</span><RefreshCw size={18} /></div>
          <strong>{clientServices.length}</strong>
          <span className="admin-metric-card__note">{clientServices.filter((s) => s.billingType === 'Recurring').length} recurring</span>
        </article>
        <article className="admin-metric-card admin-metric-card--views">
          <div className="admin-metric-card__top"><span>RECORDED VALUE</span><Plus size={18} /></div>
          <strong>{totalsByCurrency.length ? totalsByCurrency.map(([code, total]) => formatMoney(total, code)).join(' + ') : '—'}</strong>
          <span className="admin-metric-card__note">Sum of listed service amounts per currency</span>
        </article>
      </div>

      <section className="admin-card">
        <div className="admin-card__heading"><div><p className="admin-kicker">PORTFOLIO</p><h2>Services for this client</h2></div><span className="admin-count">{clientServices.length}</span></div>
        {clientServices.length === 0 ? (
          <div className="admin-empty admin-empty--compact"><Building2 size={22} /><strong>No services attached yet</strong><span>Add hosting, a domain or a subscription to start tracking renewals.</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Service</th><th>Line / category</th><th>Billing</th><th>Amount</th><th>Expiry</th><th>Renewal</th><th>Actions</th></tr></thead>
              <tbody>
                {clientServices.map((service) => {
                  const renewal = getRenewalState(service);
                  const canRenew = service.status === 'Active' && service.billingType === 'Recurring' && service.billingCycle !== 'None';
                  return (
                    <tr key={service.id}>
                      <td><strong>{service.serviceName}</strong>{service.domainName && <div className="crm-muted">{service.domainName}</div>}{service.provider && <div className="crm-muted">{service.provider}</div>}</td>
                      <td>{SERVICE_LINE_LABELS[service.serviceLine] || service.serviceLine}<div className="crm-muted">{service.category}</div></td>
                      <td>{service.billingType}{service.billingType === 'Recurring' && <div className="crm-muted">{service.billingCycle}</div>}</td>
                      <td>{formatMoney(service.amount, service.currency)}</td>
                      <td>{service.expiryDate ? formatDate(service.expiryDate) : '—'}</td>
                      <td><ClientBadge tone={renewal.tone}>{renewal.label}</ClientBadge></td>
                      <td className="client-area__actions">
                        {canRenew && <button className="admin-button admin-button--small" type="button" disabled={renewingId === service.id} onClick={() => renew(service)}>Renew</button>}
                        <Link className="admin-button admin-button--small admin-button--quiet" to={`/admin/finance?prefill=1&type=Income&amount=${encodeURIComponent(service.amount || 0)}&currency=${encodeURIComponent(service.currency || '')}&description=${encodeURIComponent(service.serviceName)}&clientAccountId=${encodeURIComponent(account.id)}&clientServiceId=${encodeURIComponent(service.id)}`}>Payment</Link>
                        <Link className="admin-button admin-button--small admin-button--quiet" to={`/admin/clients/services?client=${encodeURIComponent(account.id)}&edit=${encodeURIComponent(service.id)}`}>Edit</Link>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>
      {(account.leadId || linkedTransactions.length > 0) && (
        <section className="admin-card">
          <div className="admin-card__heading"><div><p className="admin-kicker">CROSS-MODULE LINKS</p><h2>CRM & finance activity</h2></div><span className="admin-count">{linkedTransactions.length}</span></div>
          {account.leadId && (
            <p className="client-area__notes">
              Originating CRM lead: <Link className="crm-link" to={`/admin/crm/leads/${account.leadId}`}>{account.leadId}</Link>
              {account.convertedFromLeadAt ? ` · converted ${formatDate(account.convertedFromLeadAt)}` : ''}
            </p>
          )}
          {linkedTransactions.length > 0 && (
            <div className="admin-table-scroll">
              <table className="admin-table">
                <thead><tr><th>Date</th><th>Description</th><th>Type</th><th>Status</th><th>Amount</th></tr></thead>
                <tbody>
                  {linkedTransactions.map((tx) => (
                    <tr key={tx.id}>
                      <td>{formatDate(tx.date) || '—'}</td>
                      <td><strong>{tx.description || tx.reference || 'Transaction'}</strong></td>
                      <td>{tx.type}</td>
                      <td>{tx.status}</td>
                      <td>{formatMoney(tx.baseAmount, tx.currency)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      )}
      {account.notes && (
        <section className="admin-card"><div className="admin-card__heading"><div><p className="admin-kicker">CONTEXT</p><h2>Client notes</h2></div></div><p className="client-area__notes">{account.notes}</p></section>
      )}
    </>
  );
}

export default function ClientAccounts({ data, selectedClientId = '' }) {
  const notify = useCrmToast();
  const navigate = useNavigate();
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [typeFilter, setTypeFilter] = useState('');
  const [editing, setEditing] = useState(null);

  const filtered = useMemo(() => {
    const needle = search.trim().toLowerCase();
    return data.accounts.filter((account) => {
      if (statusFilter && account.status !== statusFilter) return false;
      if (typeFilter && account.clientType !== typeFilter) return false;
      if (!needle) return true;
      return [account.name, account.contactName, account.contactEmail, account.accountOwner, account.clientType]
        .some((value) => String(value || '').toLowerCase().includes(needle));
    });
  }, [data.accounts, search, statusFilter, typeFilter]);

  const selectedAccount = selectedClientId ? data.accounts.find((item) => item.id === selectedClientId) : null;

  if (selectedClientId && data.status === 'ready' && !selectedAccount) {
    return (
      <>
        <ClientAlert>That client record could not be found.</ClientAlert>
        <Link className="admin-button admin-button--quiet" to="/admin/clients/accounts"><ArrowLeft size={16} /> All clients</Link>
      </>
    );
  }

  if (selectedClientId && selectedAccount) {
    return (
      <>
        <ClientDetail
          account={selectedAccount}
          services={data.services}
          transactions={data.transactions || []}
          onEdit={setEditing}
          onBack={() => navigate('/admin/clients/accounts')}
        />
        {editing && (
          <AccountForm
            record={editing}
            accounts={data.accounts}
            onClose={() => setEditing(null)}
            onSaved={() => { setEditing(null); notify('Client updated.'); }}
          />
        )}
      </>
    );
  }

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">RELATIONSHIPS</p>
          <h1>Clients</h1>
          <p>Organisations and institutions with a service, hosting or subscription relationship with SpenFel.</p>
        </div>
        <button className="admin-button admin-button--primary" type="button" onClick={() => setEditing({})}><Plus size={16} /> Add client</button>
      </div>

      {data.status === 'error' && <ClientAlert>{data.error}</ClientAlert>}
      {data.status === 'loading' && <ClientLoading message="Loading clients…" />}

      <section className="admin-card">
        <div className="crm-toolbar">
          <label className="crm-search"><Search size={16} /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search clients, contacts, owners…" /></label>
          <label className="admin-field crm-filter-field"><span>Status</span>
            <select value={statusFilter} onChange={(event) => setStatusFilter(event.target.value)}>
              <option value="">All statuses</option>
              {CLIENT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}
            </select>
          </label>
          <label className="admin-field crm-filter-field"><span>Type</span>
            <select value={typeFilter} onChange={(event) => setTypeFilter(event.target.value)}>
              <option value="">All types</option>
              {CLIENT_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}
            </select>
          </label>
        </div>

        {data.status === 'ready' && filtered.length === 0 ? (
          <div className="admin-empty"><Building2 size={24} /><strong>{data.accounts.length ? 'No matching clients' : 'No clients yet'}</strong><span>{data.accounts.length ? 'Try a different search or filter.' : 'Add your first client to start recording hosting, domains and subscriptions.'}</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Client</th><th>Type</th><th>Contact</th><th>Owner</th><th>Services</th><th>Status</th><th></th></tr></thead>
              <tbody>
                {filtered.map((account) => {
                  const serviceCount = data.services.filter((service) => service.clientId === account.id).length;
                  return (
                    <tr key={account.id}>
                      <td><Link className="crm-link" to={`/admin/clients/accounts/${account.id}`}><strong>{account.name}</strong></Link>{account.notes && <div className="crm-muted">{account.notes.slice(0, 80)}</div>}</td>
                      <td>{account.clientType || '—'}</td>
                      <td>{account.contactName || '—'}{account.contactEmail && <div className="crm-muted">{account.contactEmail}</div>}</td>
                      <td>{account.accountOwner || '—'}</td>
                      <td>{serviceCount}</td>
                      <td><ClientBadge tone={STATUS_TONES[account.status] || 'slate'}>{account.status || '—'}</ClientBadge></td>
                      <td className="client-area__actions"><button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => setEditing(account)}><Edit3 size={14} /> Edit</button></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {editing && (
        <AccountForm
          record={editing.id ? editing : null}
          accounts={data.accounts}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); notify(editing.id ? 'Client updated.' : 'Client added.'); }}
        />
      )}
      <p className="admin-data-footnote"><span><i />Live from Firestore</span> Client records are private and managed by approved administrators.</p>
    </>
  );
}
