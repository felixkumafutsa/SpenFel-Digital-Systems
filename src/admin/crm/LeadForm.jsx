import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { createLead, findDuplicateKeyMatches, updateLead } from './crmService';
import { DEFAULT_CURRENCY, LEAD_PRIORITIES, LEAD_SOURCES, LEAD_STATUSES } from './crmConstants';
import { EMPTY_LEAD, flattenDuplicateMatches, leadToFormValues, validateLead } from './crmUtils';
import { useCrmDialog } from './CrmUi';

export default function LeadForm({ lead = null, onClose, onSaved }) {
  const isEdit = Boolean(lead?.id);
  const [values, setValues] = useState(() => leadToFormValues(lead || EMPTY_LEAD));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [checkingDuplicates, setCheckingDuplicates] = useState(false);
  const [notice, setNotice] = useState('');
  const [duplicates, setDuplicates] = useState([]);
  const [duplicateConfirmed, setDuplicateConfirmed] = useState(false);

  const leadKey = lead?.id || '';
  useEffect(() => {
    setValues(leadToFormValues(lead || EMPTY_LEAD));
    setErrors({});
    setNotice('');
    setDuplicates([]);
    setDuplicateConfirmed(false);
    // Live snapshot updates must not discard in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [leadKey]);

  const title = isEdit ? 'Edit lead' : 'Add lead';

  const setField = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: '' }));
    if (['organisationName', 'email', 'phone', 'whatsapp'].includes(name)) {
      setDuplicateConfirmed(false);
      setDuplicates([]);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validateLead(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setNotice('Please correct the highlighted fields.');
      return;
    }

    setNotice('');
    if (!duplicateConfirmed) {
      setCheckingDuplicates(true);
      try {
        const keyMatches = await findDuplicateKeyMatches([values]);
        const found = flattenDuplicateMatches(keyMatches, lead?.id);
        if (found.length > 0) {
          setDuplicates(found);
          setNotice('Potential duplicate leads were found. Review them below before saving.');
          return;
        }
      } catch (error) {
        console.error('Failed to check for duplicates:', error);
        setNotice('Could not check for duplicates. Please try again before saving.');
        return;
      } finally {
        setCheckingDuplicates(false);
      }
    }

    setSaving(true);
    try {
      const userId = auth.currentUser?.uid || null;
      if (isEdit) {
        await updateLead(lead.id, values, userId, lead);
        onSaved?.('Lead updated successfully.');
      } else {
        await createLead(values, userId);
        onSaved?.('Lead created successfully.');
      }
      onClose();
    } catch (error) {
      console.error('Failed to save lead:', error);
      setNotice(error?.code === 'permission-denied' ? 'You do not have permission to save CRM leads.' : 'Could not save the lead. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const busy = saving || checkingDuplicates;
  const dialogRef = useCrmDialog({ onClose, disabled: busy });

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section ref={dialogRef} className="admin-dialog admin-dialog--wide crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-lead-form-title">
        <div className="admin-dialog__heading">
          <div>
            <p className="admin-kicker">{isEdit ? 'UPDATE LEAD' : 'NEW LEAD'}</p>
            <h2 id="crm-lead-form-title">{title}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close lead form" onClick={onClose} disabled={busy}><X size={19} /></button>
        </div>

        {notice && <div className={`admin-alert ${Object.keys(errors).length || duplicates.length ? 'admin-alert--error' : ''}`} role="alert"><AlertCircle size={17} />{notice}</div>}

        {duplicates.length > 0 && (
          <div className="crm-duplicate-warning">
            <strong>Possible duplicates</strong>
            <p>These existing leads match the organisation name, email, phone, or WhatsApp. You can cancel and review them, or confirm and save anyway.</p>
            <ul>
              {duplicates.slice(0, 5).map((item) => (
                <li key={item.id}>
                  <span>{item.organisationName}</span>
                  <small>{[item.email, item.phone, item.whatsapp].filter(Boolean).join(' · ') || 'No contact details'}</small>
                </li>
              ))}
            </ul>
            <label className="admin-checkbox-field">
              <input type="checkbox" checked={duplicateConfirmed} onChange={(e) => setDuplicateConfirmed(e.target.checked)} />
              <span><strong>I have reviewed the possible duplicates</strong><small>Save this lead anyway.</small></span>
            </label>
          </div>
        )}

        <form className="admin-editor-form crm-form" onSubmit={submit}>
          <div className="crm-form__section">
            <h3>Organisation details</h3>
            <label className="admin-field"><span>Organisation name <i>*</i></span><input data-dialog-autofocus value={values.organisationName} maxLength={160} onChange={(e) => setField('organisationName', e.target.value)} required />{errors.organisationName && <small className="crm-field-error">{errors.organisationName}</small>}</label>
            <div className="admin-field-row">
              <label className="admin-field"><span>Industry</span><input value={values.industry} maxLength={120} onChange={(e) => setField('industry', e.target.value)} /></label>
              <label className="admin-field"><span>Website</span><input value={values.website} maxLength={200} onChange={(e) => setField('website', e.target.value)} placeholder="https://" />{errors.website && <small className="crm-field-error">{errors.website}</small>}</label>
            </div>
          </div>

          <div className="crm-form__section">
            <h3>Contact information</h3>
            <div className="admin-field-row">
              <label className="admin-field"><span>Contact person</span><input value={values.contactPerson} maxLength={120} onChange={(e) => setField('contactPerson', e.target.value)} /></label>
              <label className="admin-field"><span>Position</span><input value={values.contactPosition} maxLength={120} onChange={(e) => setField('contactPosition', e.target.value)} /></label>
            </div>
            <div className="admin-field-row">
              <label className="admin-field"><span>Email</span><input type="email" value={values.email} maxLength={254} onChange={(e) => setField('email', e.target.value)} />{errors.email && <small className="crm-field-error">{errors.email}</small>}</label>
              <label className="admin-field"><span>Phone</span><input value={values.phone} maxLength={24} onChange={(e) => setField('phone', e.target.value)} />{errors.phone && <small className="crm-field-error">{errors.phone}</small>}</label>
            </div>
            <label className="admin-field"><span>WhatsApp</span><input value={values.whatsapp} maxLength={24} onChange={(e) => setField('whatsapp', e.target.value)} />{errors.whatsapp && <small className="crm-field-error">{errors.whatsapp}</small>}</label>
          </div>

          <div className="crm-form__section">
            <h3>Opportunity information</h3>
            <label className="admin-field"><span>Product or service of interest</span><input value={values.productService} maxLength={160} onChange={(e) => setField('productService', e.target.value)} /></label>
            <label className="admin-field"><span>Opportunity description</span><textarea rows={3} maxLength={2000} value={values.opportunityDescription} onChange={(e) => setField('opportunityDescription', e.target.value)} /></label>
            <div className="admin-field-row">
              <label className="admin-field"><span>Estimated value</span><input type="number" min="0" step="0.01" value={values.estimatedValue} onChange={(e) => setField('estimatedValue', e.target.value)} />{errors.estimatedValue && <small className="crm-field-error">{errors.estimatedValue}</small>}</label>
              <label className="admin-field"><span>Currency</span><input value={values.currency} maxLength={8} onChange={(e) => setField('currency', e.target.value)} placeholder={DEFAULT_CURRENCY} /></label>
            </div>
          </div>

          <div className="crm-form__section">
            <h3>Lead tracking</h3>
            <div className="admin-field-row">
              <label className="admin-field"><span>Lead source</span><select value={values.leadSource} onChange={(e) => setField('leadSource', e.target.value)}><option value="">Select source</option>{LEAD_SOURCES.map((s) => <option key={s} value={s}>{s}</option>)}</select>{errors.leadSource && <small className="crm-field-error">{errors.leadSource}</small>}</label>
              <label className="admin-field"><span>Status</span><select value={values.status} onChange={(e) => setField('status', e.target.value)}>{LEAD_STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}</select>{errors.status && <small className="crm-field-error">{errors.status}</small>}</label>
            </div>
            <div className="admin-field-row">
              <label className="admin-field"><span>Priority</span><select value={values.priority} onChange={(e) => setField('priority', e.target.value)}>{LEAD_PRIORITIES.map((p) => <option key={p} value={p}>{p}</option>)}</select>{errors.priority && <small className="crm-field-error">{errors.priority}</small>}</label>
              <label className="admin-field"><span>Next follow-up date</span><input type="date" value={values.nextFollowUpDate} onChange={(e) => setField('nextFollowUpDate', e.target.value)} />{errors.nextFollowUpDate && <small className="crm-field-error">{errors.nextFollowUpDate}</small>}</label>
            </div>
            <label className="admin-field"><span>Next action</span><input value={values.nextAction} maxLength={240} onChange={(e) => setField('nextAction', e.target.value)} /></label>
            {values.status === 'Lost' && (
              <label className="admin-field"><span>Loss reason <small>(optional)</small></span><input value={values.lossReason} maxLength={240} onChange={(e) => setField('lossReason', e.target.value)} placeholder="Why was this opportunity lost?" /></label>
            )}
            <label className="admin-field"><span>General notes</span><textarea rows={4} maxLength={4000} value={values.generalNotes} onChange={(e) => setField('generalNotes', e.target.value)} /></label>
          </div>

          <div className="admin-dialog__actions">
            <button type="button" className="admin-button admin-button--quiet" onClick={onClose} disabled={busy}>Cancel</button>
            <button type="submit" className="admin-button admin-button--primary" disabled={busy}>
              {busy ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}
              {checkingDuplicates ? 'Checking…' : saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create lead'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
