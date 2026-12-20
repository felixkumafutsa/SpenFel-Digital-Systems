import React, { useState } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { createActivity } from './crmService';
import { ACTIVITY_TYPES } from './crmConstants';
import { useCrmDialog } from './CrmUi';

function todayDate() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

function nowTime() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export default function ActivityForm({ leadId, onClose, onSaved }) {
  const [values, setValues] = useState({
    activityType: 'Note',
    subject: '',
    description: '',
    activityDate: todayDate(),
    activityTime: nowTime(),
  });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const dialogRef = useCrmDialog({ onClose, disabled: saving });

  const setField = (name, value) => setValues((current) => ({ ...current, [name]: value }));

  const submit = async (event) => {
    event.preventDefault();
    if (!values.subject.trim()) {
      setError('Subject is required.');
      return;
    }
    if (!leadId) {
      setError('Missing lead reference.');
      return;
    }
    setSaving(true);
    setError('');
    try {
      await createActivity(leadId, values, auth.currentUser?.uid || null);
      onSaved?.('Activity recorded.');
      onClose();
    } catch (err) {
      console.error('Failed to create activity:', err);
      setError(err?.code === 'permission-denied' ? 'You do not have permission to record activities.' : 'Could not record the activity. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section ref={dialogRef} className="admin-dialog crm-dialog" role="dialog" aria-modal="true" aria-labelledby="crm-activity-form-title">
        <div className="admin-dialog__heading">
          <div><p className="admin-kicker">LEAD ACTIVITY</p><h2 id="crm-activity-form-title">Record activity</h2></div>
          <button type="button" className="admin-icon-button" aria-label="Close activity form" onClick={onClose} disabled={saving}><X size={19} /></button>
        </div>
        {error && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{error}</div>}
        <form className="admin-editor-form" onSubmit={submit}>
          <div className="admin-field-row">
            <label className="admin-field"><span>Activity type</span><select value={values.activityType} onChange={(e) => setField('activityType', e.target.value)}>{ACTIVITY_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
            <label className="admin-field"><span>Date</span><input type="date" value={values.activityDate} onChange={(e) => setField('activityDate', e.target.value)} required /></label>
          </div>
          <label className="admin-field"><span>Time</span><input type="time" value={values.activityTime} onChange={(e) => setField('activityTime', e.target.value)} /></label>
          <label className="admin-field"><span>Subject <i>*</i></span><input data-dialog-autofocus value={values.subject} maxLength={160} onChange={(e) => setField('subject', e.target.value)} required /></label>
          <label className="admin-field"><span>Description</span><textarea rows={4} maxLength={4000} value={values.description} onChange={(e) => setField('description', e.target.value)} /></label>
          <div className="admin-dialog__actions">
            <button type="button" className="admin-button admin-button--quiet" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-button admin-button--primary" disabled={saving}>{saving ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}{saving ? 'Saving…' : 'Save activity'}</button>
          </div>
        </form>
      </section>
    </div>
  );
}
