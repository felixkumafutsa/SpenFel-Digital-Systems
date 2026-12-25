import React, { useEffect, useState } from 'react';
import { AlertCircle, Check, Loader2, X } from 'lucide-react';
import { auth } from '../../firebase';
import { createDeliveryProject, updateDeliveryProject } from './projectService';
import { DEFAULT_CURRENCY, DELIVERY_PROJECT_STATUSES } from './projectConstants';
import { EMPTY_PROJECT, projectToFormValues, validateProject } from './projectUtils';
import { useCrmDialog } from '../crm/CrmUi';

export default function ProjectForm({ project = null, initialValues = null, onClose, onSaved }) {
  const isEdit = Boolean(project?.id);
  const [values, setValues] = useState(() => projectToFormValues(project || initialValues || EMPTY_PROJECT));
  const [errors, setErrors] = useState({});
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState('');

  const projectKey = project?.id || '';
  const initialKey = initialValues ? `${initialValues.id || ''}:${initialValues.organisationName || ''}` : '';
  useEffect(() => {
    setValues(projectToFormValues(project || initialValues || EMPTY_PROJECT));
    setErrors({});
    setNotice('');
    // Live snapshot updates must not discard in-progress edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectKey, initialKey]);

  const setField = (name, value) => {
    setValues((current) => ({ ...current, [name]: value }));
    if (errors[name]) setErrors((current) => ({ ...current, [name]: '' }));
  };

  const submit = async (event) => {
    event.preventDefault();
    const nextErrors = validateProject(values);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setNotice('Please correct the highlighted fields.');
      return;
    }
    setSaving(true);
    setNotice('');
    try {
      const userId = auth.currentUser?.uid || null;
      if (isEdit) {
        await updateDeliveryProject(project.id, values, userId);
        onSaved?.('Project updated successfully.');
      } else {
        const id = await createDeliveryProject(values, userId);
        onSaved?.('Project created successfully.', id);
      }
      onClose();
    } catch (error) {
      console.error('Failed to save project:', error);
      setNotice(error?.code === 'permission-denied' ? 'You do not have permission to save delivery projects.' : 'Could not save the project. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const dialogRef = useCrmDialog({ onClose, disabled: saving });

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}>
      <section ref={dialogRef} className="admin-dialog admin-dialog--wide crm-dialog" role="dialog" aria-modal="true" aria-labelledby="project-form-title">
        <div className="admin-dialog__heading">
          <div>
            <p className="admin-kicker">{isEdit ? 'UPDATE PROJECT' : 'NEW DELIVERY PROJECT'}</p>
            <h2 id="project-form-title">{isEdit ? 'Edit project' : 'Create delivery project'}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close project form" onClick={onClose} disabled={saving}><X size={19} /></button>
        </div>

        {notice && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{notice}</div>}

        <form className="admin-editor-form crm-form" onSubmit={submit}>
          <div className="crm-form__section">
            <h3>Project details</h3>
            <label className="admin-field"><span>Project name <i>*</i></span><input data-dialog-autofocus value={values.name} maxLength={160} onChange={(e) => setField('name', e.target.value)} required />{errors.name && <small className="crm-field-error">{errors.name}</small>}</label>
            <div className="admin-field-row">
              <label className="admin-field"><span>Client name <i>*</i></span><input value={values.clientName} maxLength={160} onChange={(e) => setField('clientName', e.target.value)} required />{errors.clientName && <small className="crm-field-error">{errors.clientName}</small>}</label>
              <label className="admin-field"><span>Project code</span><input value={values.projectCode} maxLength={60} onChange={(e) => setField('projectCode', e.target.value)} placeholder="Optional" /></label>
            </div>
            <div className="admin-field-row">
              <label className="admin-field"><span>Status</span><select value={values.status} onChange={(e) => setField('status', e.target.value)}>{DELIVERY_PROJECT_STATUSES.map((status) => <option key={status} value={status}>{status}</option>)}</select>{errors.status && <small className="crm-field-error">{errors.status}</small>}</label>
              <label className="admin-field"><span>Owner (user id / name)</span><input value={values.ownerId} maxLength={120} onChange={(e) => setField('ownerId', e.target.value)} /></label>
            </div>
            <label className="admin-field"><span>Team member IDs <small>(comma separated)</small></span><input value={values.teamMemberIds} onChange={(e) => setField('teamMemberIds', e.target.value)} placeholder="uid-1, uid-2" /></label>
          </div>

          <div className="crm-form__section">
            <h3>Schedule and scope</h3>
            <div className="admin-field-row">
              <label className="admin-field"><span>Start date</span><input type="date" value={values.startDate} onChange={(e) => setField('startDate', e.target.value)} />{errors.startDate && <small className="crm-field-error">{errors.startDate}</small>}</label>
              <label className="admin-field"><span>Target end date</span><input type="date" value={values.targetEndDate} onChange={(e) => setField('targetEndDate', e.target.value)} />{errors.targetEndDate && <small className="crm-field-error">{errors.targetEndDate}</small>}</label>
              <label className="admin-field"><span>Actual completion date</span><input type="date" value={values.completedAt} onChange={(e) => setField('completedAt', e.target.value)} />{errors.completedAt && <small className="crm-field-error">{errors.completedAt}</small>}</label>
            </div>
            <label className="admin-field"><span>Scope</span><textarea rows={3} maxLength={4000} value={values.scope} onChange={(e) => setField('scope', e.target.value)} /></label>
            <label className="admin-field"><span>Deliverables</span><textarea rows={3} maxLength={4000} value={values.deliverables} onChange={(e) => setField('deliverables', e.target.value)} /></label>
            <label className="admin-field"><span>Notes</span><textarea rows={3} maxLength={4000} value={values.notes} onChange={(e) => setField('notes', e.target.value)} /></label>
          </div>

          <div className="crm-form__section">
            <h3>Commercials</h3>
            <div className="admin-field-row">
              <label className="admin-field"><span>Contract value</span><input type="number" min="0" step="0.01" value={values.contractValue} onChange={(e) => setField('contractValue', e.target.value)} />{errors.contractValue && <small className="crm-field-error">{errors.contractValue}</small>}</label>
              <label className="admin-field"><span>Budget amount</span><input type="number" min="0" step="0.01" value={values.budgetAmount} onChange={(e) => setField('budgetAmount', e.target.value)} />{errors.budgetAmount && <small className="crm-field-error">{errors.budgetAmount}</small>}</label>
            </div>
            <div className="admin-field-row">
              <label className="admin-field"><span>Currency</span><input value={values.currency} maxLength={8} onChange={(e) => setField('currency', e.target.value)} placeholder={DEFAULT_CURRENCY} /></label>
              <label className="admin-field"><span>Originating lead ID <small>(optional)</small></span><input value={values.originatingLeadId} maxLength={120} onChange={(e) => setField('originatingLeadId', e.target.value)} placeholder="crm lead id" /></label>
            </div>
          </div>

          <div className="admin-dialog__actions">
            <button type="button" className="admin-button admin-button--quiet" onClick={onClose} disabled={saving}>Cancel</button>
            <button type="submit" className="admin-button admin-button--primary" disabled={saving}>
              {saving ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}
              {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Create project'}
            </button>
          </div>
        </form>
      </section>
    </div>
  );
}
