import React, { useState } from 'react';
import { AlertCircle, CalendarClock, Check, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { updateLeadFollowUp } from './crmService';
import { addDaysToDateInput, toDateInputValue } from './crmUtils';
import { useCrmDialog } from './CrmUi';

export default function FollowUpQuickEdit({ lead, onClose, onSaved }) {
  const [values, setValues] = useState({
    nextAction: lead?.nextAction || '',
    nextFollowUpDate: toDateInputValue(lead?.nextFollowUpDate),
    generalNotes: lead?.generalNotes || '',
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useCrmDialog({ onClose, disabled: saving });

  const setField = (name, value) => setValues((current) => ({ ...current, [name]: value }));
  const today = toDateInputValue(new Date());
  const quickDates = [
    { label: 'Today', value: today },
    { label: 'Tomorrow', value: addDaysToDateInput(today, 1) },
    { label: 'In 1 week', value: addDaysToDateInput(today, 7) },
  ];

  const submit = async (event) => {
    event.preventDefault();
    if (!lead?.id) {
      setError('Missing lead reference.');
      return;
    }
    if (values.nextFollowUpDate && !/^\d{4}-\d{2}-\d{2}$/.test(values.nextFollowUpDate)) {
      setError('Enter a valid follow-up date.');
      return;
    }

    setSaving(true);
    setError('');
    try {
      await updateLeadFollowUp(lead.id, values, auth.currentUser?.uid || null, lead);
      onSaved?.('Follow-up updated.');
      onClose();
    } catch (err) {
      console.error('Failed to update follow-up:', err);
      setError(err?.code === 'permission-denied' ? 'You do not have permission to update this lead.' : 'Could not update the follow-up. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section ref={dialogRef} className="admin-dialog crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-followup-edit-title">
        <div className="admin-dialog__heading">
          <div>
            <p className="admin-kicker">FOLLOW-UP</p>
            <h2 id="crm-followup-edit-title">Update follow-up and notes</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close follow-up form" onClick={onClose} disabled={saving}><X size={19} /></button>
        </div>

        {lead?.organisationName && <p className="crm-followup-edit__lead"><CalendarClock size={15} /> {lead.organisationName}</p>}
        {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}

        <form className="admin-editor-form" onSubmit={submit}>
          <label className="admin-field">
            <span>Next action</span>
            <input data-dialog-autofocus value={values.nextAction} maxLength={240} onChange={(e) => setField('nextAction', e.target.value)} placeholder="Call to discuss the proposal" autoFocus />
          </label>
          <label className="admin-field">
            <span>General notes</span>
            <textarea rows={4} maxLength={4000} value={values.generalNotes} onChange={(e) => setField('generalNotes', e.target.value)} placeholder="Context, decisions, or what was agreed" />
          </label>
          <div className="admin-field">
            <span>Next follow-up date</span>
            <input type="date" aria-label="Next follow-up date" value={values.nextFollowUpDate} onChange={(e) => setField('nextFollowUpDate', e.target.value)} />
            <div className="crm-quick-dates" role="group" aria-label="Quick follow-up dates">
              {quickDates.map((option) => (
                <button
                  key={option.label}
                  type="button"
                  className={`crm-quick-date${values.nextFollowUpDate === option.value ? ' is-active' : ''}`}
                  aria-pressed={values.nextFollowUpDate === option.value}
                  onClick={() => setField('nextFollowUpDate', option.value)}
                >
                  {option.label}
                </button>
              ))}
              {values.nextFollowUpDate && (
                <button type="button" className="crm-quick-date crm-quick-date--clear" onClick={() => setField('nextFollowUpDate', '')}>
                  Clear
                </button>
              )}
            </div>
          </div>
          <p className="crm-followup-edit__hint">Saving records the changes in the lead's engagement history.</p>
          <div className="admin-dialog__actions">
            <button type="button" className="admin-button admin-button--quiet" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-button admin-button--primary" disabled={saving}>
              {saving ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}
              {saving ? 'Saving…' : 'Save follow-up'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
