import React, { useMemo, useState } from 'react';
import { BookOpen, Edit3, Eye, EyeOff, Plus, RefreshCw } from 'lucide-react';
import { auth } from '../../firebase';
import { useCrmToast } from '../crm/CrmUi';
import {
  BILLING_CYCLES,
  BILLING_TYPES,
  DEFAULT_CURRENCY,
  SERVICE_CATEGORIES,
  SERVICE_LINE_LABELS,
  SERVICE_LINES,
} from './clientConstants.js';
import {
  buildCataloguePayload,
  emptyCatalogueForm,
  formatMoney,
  validateCatalogueItem,
} from './clientAreaUtils.js';
import {
  createCatalogueItem,
  importStarterCatalogue,
  setCatalogueActive,
  updateCatalogueItem,
} from './clientAreaService.js';
import { ClientAlert, ClientBadge, ClientDialog, ClientField, ClientFormErrors, ClientLoading } from './ClientAreaUi.jsx';

function CatalogueForm({ record, onClose, onSaved }) {
  const [values, setValues] = useState(() => record
    ? { ...emptyCatalogueForm(), ...buildCataloguePayload(record, null), defaultAmount: String(record.defaultAmount ?? '') }
    : emptyCatalogueForm());
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const setField = (field) => (event) => {
    const value = event.target.type === 'checkbox' ? event.target.checked : event.target.value;
    setValues((current) => {
      const next = { ...current, [field]: value };
      if (field === 'billingType' && value === 'One-off') next.billingCycle = 'None';
      if (field === 'billingType' && value === 'Recurring' && current.billingCycle === 'None') next.billingCycle = 'Annual';
      return next;
    });
  };

  const submit = async (event) => {
    event.preventDefault();
    const validationErrors = validateCatalogueItem(values);
    if (Object.keys(validationErrors).length) {
      setErrors(validationErrors);
      return;
    }
    setErrors({});
    setNotice('');
    setSaving(true);
    try {
      const userId = auth?.currentUser?.uid || null;
      if (record) await updateCatalogueItem(record.id, values, userId);
      else await createCatalogueItem(values, userId);
      onSaved();
    } catch (error) {
      setNotice(error?.message || 'Could not save this offering. Check your connection and Firestore rules.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <ClientDialog eyebrow={record ? 'EDIT OFFERING' : 'NEW OFFERING'} title={record ? 'Edit offering' : 'Add catalogue offering'} onClose={onClose} saving={saving}>
      <form className="admin-editor-form" onSubmit={submit}>
        {notice && <ClientAlert>{notice}</ClientAlert>}
        <ClientFormErrors errors={errors} />
        <ClientField label="Offering name" required>
          <input data-dialog-autofocus value={values.name} onChange={setField('name')} maxLength={160} required placeholder="e.g. Annual .mw domain renewal" />
        </ClientField>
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
        <div className="client-area__grid-2">
          <ClientField label="Default amount"><input type="number" min="0" step="0.01" value={values.defaultAmount} onChange={setField('defaultAmount')} /></ClientField>
          <ClientField label="Currency" required><input value={values.currency} onChange={setField('currency')} maxLength={8} required placeholder={DEFAULT_CURRENCY} /></ClientField>
        </div>
        <ClientField label="Description"><textarea rows={3} maxLength={2000} value={values.description} onChange={setField('description')} /></ClientField>
        <label className="client-area__checkbox"><input type="checkbox" checked={values.active !== false} onChange={setField('active')} /> Available when adding a service</label>
        <div className="admin-dialog__actions">
          <button className="admin-button admin-button--quiet" type="button" onClick={onClose} disabled={saving}>Cancel</button>
          <button className="admin-button admin-button--primary" type="submit" disabled={saving}>{saving ? 'Saving…' : record ? 'Save changes' : 'Add offering'}</button>
        </div>
      </form>
    </ClientDialog>
  );
}

export default function ClientCatalogue({ data }) {
  const notify = useCrmToast();
  const [editing, setEditing] = useState(null);
  const [importing, setImporting] = useState(false);
  const [notice, setNotice] = useState('');

  const sorted = useMemo(
    () => [...data.catalogue].sort((a, b) => String(a.name).localeCompare(String(b.name))),
    [data.catalogue],
  );

  const importDefaults = async () => {
    if (!window.confirm('Import the starter service offerings? Existing catalogue items are kept untouched.')) return;
    setImporting(true);
    try {
      const count = await importStarterCatalogue(auth?.currentUser?.uid || null);
      notify(count ? `Imported ${count} starter offerings.` : 'Catalogue already has offerings; nothing was imported.');
    } catch (error) {
      setNotice(error?.message || 'Could not import starter offerings.');
    } finally {
      setImporting(false);
    }
  };

  const toggleActive = async (item) => {
    try {
      await setCatalogueActive(item.id, item.active === false, auth?.currentUser?.uid || null);
      notify(`“${item.name}” ${item.active === false ? 'enabled' : 'disabled'}.`);
    } catch (error) {
      setNotice(error?.message || 'Could not update this offering.');
    }
  };

  return (
    <>
      <div className="admin-page-heading">
        <div>
          <p className="admin-kicker">REPEATABLE OFFERINGS</p>
          <h1>Service catalogue</h1>
          <p>Standardise the services you sell repeatedly — hosting, domains, subscriptions, cohorts and licences.</p>
        </div>
        <div className="crm-heading-actions">
          {data.catalogue.length === 0 && (
            <button className="admin-button admin-button--quiet" type="button" onClick={importDefaults} disabled={importing}>
              <RefreshCw size={16} /> {importing ? 'Importing…' : 'Import starter offerings'}
            </button>
          )}
          <button className="admin-button admin-button--primary" type="button" onClick={() => setEditing({})}><Plus size={16} /> Add offering</button>
        </div>
      </div>

      {notice && <ClientAlert>{notice}</ClientAlert>}
      {data.status === 'error' && <ClientAlert>{data.error}</ClientAlert>}
      {data.status === 'loading' && <ClientLoading message="Loading catalogue…" />}

      <section className="admin-card">
        <div className="admin-card__heading">
          <div><p className="admin-kicker">CATALOGUE</p><h2>{sorted.length} {sorted.length === 1 ? 'offering' : 'offerings'}</h2></div>
        </div>
        {data.status === 'ready' && sorted.length === 0 ? (
          <div className="admin-empty"><BookOpen size={24} /><strong>No catalogue offerings yet</strong><span>Add your own offering or import the starter catalogue covering the six service lines.</span></div>
        ) : (
          <div className="admin-table-scroll">
            <table className="admin-table">
              <thead><tr><th>Offering</th><th>Service line</th><th>Category</th><th>Billing</th><th>Default price</th><th>Available</th><th>Actions</th></tr></thead>
              <tbody>
                {sorted.map((item) => (
                  <tr key={item.id}>
                    <td><strong>{item.name}</strong>{item.description && <div className="crm-muted">{item.description}</div>}</td>
                    <td>{SERVICE_LINE_LABELS[item.serviceLine] || item.serviceLine}</td>
                    <td>{item.category}</td>
                    <td>{item.billingType}{item.billingType === 'Recurring' && <div className="crm-muted">{item.billingCycle}</div>}</td>
                    <td>{Number(item.defaultAmount) > 0 ? formatMoney(item.defaultAmount, item.currency) : 'Quote'}</td>
                    <td><ClientBadge tone={item.active === false ? 'slate' : 'green'}>{item.active === false ? 'Disabled' : 'Active'}</ClientBadge></td>
                    <td className="client-area__actions">
                      <button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => setEditing(item)}><Edit3 size={13} /> Edit</button>
                      <button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => toggleActive(item)} aria-label={item.active === false ? `Enable ${item.name}` : `Disable ${item.name}`}>
                        {item.active === false ? <Eye size={13} /> : <EyeOff size={13} />} {item.active === false ? 'Enable' : 'Disable'}
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
      <p className="admin-data-footnote"><span><i />Live from Firestore</span> Catalogue items pre-fill the service form; recorded services keep their own values even if the catalogue changes later.</p>

      {editing && (
        <CatalogueForm
          record={editing.id ? editing : null}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); notify(editing.id ? 'Offering updated.' : 'Offering added.'); }}
        />
      )}
    </>
  );
}
