import React from 'react';
import { AlertCircle, CheckCircle2, Loader2, X } from 'lucide-react';
import { useCrmDialog } from '../crm/CrmUi';

export function ClientBadge({ tone = 'slate', children }) {
  return <span className={`crm-badge crm-badge--${tone}`}>{children}</span>;
}

export function ClientField({ label, required, hint, children }) {
  return (
    <label className="admin-field">
      <span>{label}{required && <i> *</i>}</span>
      {children}
      {hint && <small className="client-area__hint">{hint}</small>}
    </label>
  );
}

export function ClientDialog({ eyebrow, title, onClose, saving = false, children, wide = false }) {
  const dialogRef = useCrmDialog({ onClose, disabled: saving });
  return (
    <div
      className="admin-dialog-backdrop"
      onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) onClose(); }}
    >
      <section
        ref={dialogRef}
        className={`admin-dialog${wide ? ' admin-dialog--wide' : ''}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="client-area-dialog-heading"
      >
        <div className="admin-dialog__heading">
          <div><p className="admin-kicker">{eyebrow}</p><h2 id="client-area-dialog-heading">{title}</h2></div>
          <button className="admin-icon-button" type="button" aria-label="Close dialog" onClick={onClose} disabled={saving}><X size={19} /></button>
        </div>
        {children}
      </section>
    </div>
  );
}

export function ClientAlert({ type = 'error', children }) {
  return (
    <div className={`admin-alert ${type === 'success' ? 'admin-alert--success' : 'admin-alert--error'}`} role={type === 'success' ? 'status' : 'alert'}>
      {type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
      <span>{children}</span>
    </div>
  );
}

export function ClientLoading({ message = 'Loading client area…' }) {
  return <div className="admin-alert" role="status"><Loader2 className="admin-spin" size={18} />{message}</div>;
}

export function ClientFormErrors({ errors }) {
  const entries = Object.entries(errors || {});
  if (!entries.length) return null;
  return <ClientAlert>{entries.map(([key, message]) => `${key}: ${message}`).join(' · ')}</ClientAlert>;
}
