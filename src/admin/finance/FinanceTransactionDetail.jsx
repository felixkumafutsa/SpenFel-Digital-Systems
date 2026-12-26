import React, { useState } from 'react';
import { AlertCircle, Check, FileText, Loader2, Paperclip, RotateCcw, X } from 'lucide-react';
import { FINANCE_TRANSACTION_TYPES } from './financeConstants';
import {
  formatDate,
  formatDateTime,
  formatMoney,
  toDateInputValue,
  validateTransaction,
} from './financeUtils';
import { buildCorrectionSummary } from './financeCorrectionUtils';

const EMPTY_CORRECTION = {
  date: toDateInputValue(new Date()),
  reference: '',
  description: '',
  type: 'Expense',
  amount: '',
  feeAmount: '',
  feeFundId: '',
  accountId: '',
  categoryId: '',
  fundId: '',
  fromFundId: '',
  toFundId: '',
  allocationPolicyId: '',
  notes: '',
};

function tone(type) {
  if (type === 'Income') return 'green';
  if (type === 'Expense') return 'red';
  if (type === 'Transfer') return 'blue';
  if (type === 'Adjustment') return 'amber';
  return 'slate';
}

export default function FinanceTransactionDetail({
  transaction,
  entries = [],
  accounts = [],
  categories = [],
  funds = [],
  policies = [],
  onClose,
  onPost,
  onReconcile,
  onVoid,
  onCorrect,
}) {
  const [mode, setMode] = useState('view');
  const [reason, setReason] = useState('');
  const [correction, setCorrection] = useState(() => ({
    ...EMPTY_CORRECTION,
    date: transaction.date || toDateInputValue(new Date()),
    reference: transaction.reference ? `COR-${transaction.reference}` : '',
    description: transaction.description || '',
    type: transaction.type === 'Income' ? 'Expense' : (transaction.type || 'Expense'),
    amount: transaction.baseAmount != null ? String(transaction.baseAmount) : '',
    feeAmount: transaction.feeAmount != null ? String(transaction.feeAmount) : '',
    feeFundId: transaction.feeFundId || '',
    accountId: transaction.accountId || '',
    fundId: transaction.fundId || '',
    fromFundId: transaction.fromFundId || '',
    toFundId: transaction.toFundId || '',
    allocationPolicyId: transaction.allocationPolicyId || '',
  }));
  const [errors, setErrors] = useState({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [reconcileDate, setReconcileDate] = useState(toDateInputValue(new Date()));
  const [backdateTransaction, setBackdateTransaction] = useState(false);
  const [backdateDate, setBackdateDate] = useState(transaction.date || toDateInputValue(new Date()));

  const summary = buildCorrectionSummary(transaction, entries);
  const accountName = (id) => accounts.find((item) => item.id === id)?.name || '—';
  const canCorrect = ['Posted', 'Reconciled'].includes(transaction.status) && !transaction.reversalOf && !transaction.replacesTransactionId;

  const setField = (name, value) => {
    setCorrection((current) => {
      const next = { ...current, [name]: value };
      if (name === 'type') {
        const keepFund = ['Expense', 'Adjustment', 'Opening balance'].includes(value);
        next.fundId = keepFund ? current.fundId : '';
        next.fromFundId = value === 'Transfer' ? current.fromFundId : '';
        next.toFundId = value === 'Transfer' ? current.toFundId : '';
        if (value !== 'Income') next.allocationPolicyId = '';
      }
      return next;
    });
    if (errors[name]) setErrors((current) => ({ ...current, [name]: '' }));
  };

  const runAction = async (action, successMessage) => {
    setBusy(true);
    setMessage('');
    try {
      await action();
      if (successMessage) onClose();
    } catch (error) {
      console.error(error);
      setMessage(error?.message || 'Could not complete this action.');
    } finally {
      setBusy(false);
    }
  };

  const submitCorrection = (event) => {
    event.preventDefault();
    const nextErrors = validateTransaction(correction);
    if (!reason.trim()) nextErrors.reason = 'A reason is required for a correction.';
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length) return;
    runAction(() => onCorrect(transaction, { ...correction, feeAmount: correction.feeAmount || 0 }, reason.trim()), true);
  };

  return (
    <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !busy) onClose(); }}>
      <section className="admin-dialog admin-dialog--wide finance-detail" role="dialog" aria-modal="true" aria-labelledby="finance-detail-title">
        <div className="admin-dialog__heading">
          <div>
            <p className="admin-kicker">TRANSACTION DETAIL</p>
            <h2 id="finance-detail-title">{transaction.description || transaction.reference || 'Transaction'}</h2>
          </div>
          <button type="button" className="admin-icon-button" aria-label="Close transaction detail" onClick={onClose} disabled={busy}><X size={19} /></button>
        </div>

        {message && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={17} />{message}</div>}

        {mode === 'view' && (
          <>
            <dl className="crm-detail-list finance-detail__meta">
              <div><dt>Status</dt><dd><span className={`crm-badge crm-badge--${transaction.status === 'Draft' ? 'amber' : transaction.status === 'Void' ? 'red' : transaction.status === 'Reconciled' ? 'blue' : 'green'}`}>{transaction.status}</span></dd></div>
              <div><dt>Type</dt><dd><span className={`crm-badge crm-badge--${tone(transaction.type)}`}>{transaction.type}</span></dd></div>
              <div><dt>Date</dt><dd>{formatDate(transaction.date) || '—'}</dd></div>
              {transaction.reconciledAt && <div><dt>Reconciled on</dt><dd>{formatDate(transaction.reconciledAt)}</dd></div>}
              <div><dt>Reference</dt><dd>{transaction.reference || <span className="crm-muted">Missing / TBC</span>}</dd></div>
              <div><dt>Account</dt><dd>{accountName(transaction.accountId)}</dd></div>
              <div><dt>Amount</dt><dd><strong>{formatMoney(transaction.baseAmount, transaction.currency)}</strong></dd></div>
              {transaction.feeAmount != null && <div><dt>Fee</dt><dd>{formatMoney(transaction.feeAmount, transaction.currency)}</dd></div>}
              {transaction.projectId && <div><dt>Project</dt><dd className="crm-muted">{transaction.projectId}</dd></div>}
              {transaction.clientAccountId && <div><dt>Client account</dt><dd><a className="crm-link" href={`/admin/clients/accounts/${transaction.clientAccountId}`}>Open client account</a></dd></div>}
              {transaction.clientServiceId && <div><dt>Client service</dt><dd className="crm-muted">{transaction.clientServiceId}</dd></div>}
              {transaction.renewalId && <div><dt>Renewal</dt><dd className="crm-muted">{transaction.renewalId}</dd></div>}
              {transaction.reversalOf && <div><dt>Reversal of</dt><dd className="crm-muted">{transaction.reversalOf}</dd></div>}
              {transaction.replacesTransactionId && <div><dt>Replaces</dt><dd className="crm-muted">{transaction.replacesTransactionId}</dd></div>}
              {transaction.correctionReason && <div><dt>Correction reason</dt><dd>{transaction.correctionReason}</dd></div>}
              <div><dt>Source</dt><dd className="crm-muted">{transaction.source || 'manual'}</dd></div>
              <div><dt>Recorded</dt><dd className="crm-muted">{formatDateTime(transaction.createdAt)}</dd></div>
              <div><dt>Last updated</dt><dd className="crm-muted">{formatDateTime(transaction.updatedAt)}</dd></div>
            </dl>

            {transaction.notes && <div className="finance-detail__notes"><p className="admin-kicker">NOTES</p><p>{transaction.notes}</p></div>}

            <div className="finance-detail__section">
              <p className="admin-kicker">LEDGER ENTRIES</p>
              {entries.length === 0 ? (
                <div className="admin-empty admin-empty--compact"><FileText size={20} /><strong>No journal entries</strong><span>This transaction has no balanced lines.</span></div>
              ) : (
                <div className="admin-table-scroll">
                  <table className="admin-table finance-table">
                    <thead><tr><th>Fund</th><th>Direction</th><th>Amount</th><th>Memo</th></tr></thead>
                    <tbody>
                      {entries.map((entry) => (
                        <tr key={entry.id}>
                          <td>{entry.fundName || 'Unallocated'}</td>
                          <td><span className={`crm-badge crm-badge--${entry.direction === 'in' ? 'green' : 'red'}`}>{entry.direction === 'in' ? 'In' : 'Out'}</span></td>
                          <td className={entry.direction === 'in' ? 'finance-amount is-positive' : 'finance-amount is-negative'}>{formatMoney(entry.amount, transaction.currency)}</td>
                          <td className="crm-muted">{entry.memo || '—'}</td>
                        </tr>
                      ))}
                    </tbody>
                    <tfoot><tr><th colSpan={2}>Net effect</th><th>{formatMoney(summary.net, transaction.currency)}</th><th /></tr></tfoot>
                  </table>
                </div>
              )}
            </div>

            {transaction.attachment?.url && (
              <div className="finance-detail__section">
                <p className="admin-kicker">ATTACHMENT</p>
                <a className="crm-link" href={transaction.attachment.url} target="_blank" rel="noreferrer"><Paperclip size={14} /> {transaction.attachmentName || transaction.attachment.name || 'Open receipt'}</a>
              </div>
            )}

            <div className="admin-dialog__actions finance-detail__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={onClose} disabled={busy}>Close</button>
              {transaction.status === 'Draft' && (
                <button type="button" className="admin-button admin-button--primary" disabled={busy} onClick={() => runAction(() => onPost(transaction), true)}>
                  {busy ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />} Post draft
                </button>
              )}
              {canCorrect && transaction.status !== 'Reconciled' && (
                <button type="button" className="admin-button admin-button--quiet" disabled={busy} onClick={() => setMode('reconcile')}><Check size={16} /> Mark reconciled</button>
              )}
              {canCorrect && (
                <>
                  <button type="button" className="admin-button admin-button--quiet" disabled={busy} onClick={() => setMode('void')}><X size={16} /> Void</button>
                  <button type="button" className="admin-button admin-button--primary" disabled={busy} onClick={() => setMode('correct')}><RotateCcw size={16} /> Reverse &amp; replace</button>
                </>
              )}
            </div>
          </>
        )}

        {mode === 'reconcile' && (
          <form
            className="admin-editor-form crm-form"
            onSubmit={(event) => {
              event.preventDefault();
              const nextErrors = {};
              if (!/^\d{4}-\d{2}-\d{2}$/.test(reconcileDate)) nextErrors.reconcileDate = 'Choose a valid reconciliation date.';
              if (backdateTransaction && !/^\d{4}-\d{2}-\d{2}$/.test(backdateDate)) nextErrors.backdateDate = 'Choose a valid transaction date.';
              setErrors(nextErrors);
              if (Object.keys(nextErrors).length) return;
              runAction(() => onReconcile(transaction, {
                notes: reason,
                reconciledAt: reconcileDate,
                date: backdateTransaction ? backdateDate : '',
              }), true);
            }}
          >
            <div className="crm-form__section">
              <h3>Mark as reconciled</h3>
              <label className="admin-field">
                <span>Reconciliation date <i>*</i></span>
                <input type="date" value={reconcileDate} onChange={(e) => setReconcileDate(e.target.value)} />
                {errors.reconcileDate && <small className="crm-field-error">{errors.reconcileDate}</small>}
                <small className="crm-muted">Use the bank or statement date, including past dates.</small>
              </label>
              <label className="client-area__checkbox">
                <input type="checkbox" checked={backdateTransaction} onChange={(e) => setBackdateTransaction(e.target.checked)} />
                Backdate the posted transaction date to match the statement
              </label>
              {backdateTransaction && (
                <label className="admin-field">
                  <span>Backdated transaction date <i>*</i></span>
                  <input type="date" value={backdateDate} onChange={(e) => setBackdateDate(e.target.value)} />
                  {errors.backdateDate && <small className="crm-field-error">{errors.backdateDate}</small>}
                </label>
              )}
              <label className="admin-field"><span>Reconciliation note <small>(optional)</small></span><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Statement reference or matched batch" /></label>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => { setMode('view'); setReason(''); }} disabled={busy}>Cancel</button>
              <button type="submit" className="admin-button admin-button--primary" disabled={busy}>{busy ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />} Mark reconciled</button>
            </div>
          </form>
        )}

        {mode === 'void' && (
          <form className="admin-editor-form crm-form" onSubmit={(event) => { event.preventDefault(); if (!reason.trim()) { setErrors({ reason: 'A reason is required.' }); return; } runAction(() => onVoid(transaction, reason.trim()), true); }}>
            <div className="crm-form__section">
              <h3>Void transaction</h3>
              <p className="crm-muted">The original stays in the audit trail but no longer affects balances. Use this only when the transaction should not be replaced.</p>
              <label className="admin-field"><span>Reason <i>*</i></span><textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />{errors.reason && <small className="crm-field-error">{errors.reason}</small>}</label>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => { setMode('view'); setReason(''); }} disabled={busy}>Cancel</button>
              <button type="submit" className="admin-button admin-button--primary" disabled={busy}>{busy ? <Loader2 className="admin-spin" size={16} /> : <X size={16} />} Void transaction</button>
            </div>
          </form>
        )}

        {mode === 'correct' && (
          <form className="admin-editor-form crm-form" onSubmit={submitCorrection}>
            <div className="crm-form__section">
              <h3>Reversal and replacement</h3>
              <p className="crm-muted">The original is voided, an equal reversal is posted, and a replacement is posted with the corrected details below. All three stay linked.</p>
              <label className="admin-field"><span>Reason <i>*</i></span><textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />{errors.reason && <small className="crm-field-error">{errors.reason}</small>}</label>
            </div>
            <div className="crm-form__section">
              <h3>Corrected transaction</h3>
              <div className="admin-field-row">
                <label className="admin-field"><span>Date <i>*</i></span><input type="date" value={correction.date} onChange={(e) => setField('date', e.target.value)} />{errors.date && <small className="crm-field-error">{errors.date}</small>}</label>
                <label className="admin-field"><span>Type <i>*</i></span><select value={correction.type} onChange={(e) => setField('type', e.target.value)}>{FINANCE_TRANSACTION_TYPES.map((type) => <option key={type} value={type}>{type}</option>)}</select></label>
                <label className="admin-field"><span>Amount <i>*</i></span><input type="number" min="0" step="0.01" value={correction.amount} onChange={(e) => setField('amount', e.target.value)} />{errors.amount && <small className="crm-field-error">{errors.amount}</small>}</label>
              </div>
              <div className="admin-field-row">
                <label className="admin-field"><span>Account <i>*</i></span><select value={correction.accountId} onChange={(e) => setField('accountId', e.target.value)}><option value="">Select account</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select>{errors.accountId && <small className="crm-field-error">{errors.accountId}</small>}</label>
                <label className="admin-field"><span>Reference</span><input value={correction.reference} onChange={(e) => setField('reference', e.target.value)} /></label>
                <label className="admin-field"><span>Fee</span><input type="number" min="0" step="0.01" value={correction.feeAmount} onChange={(e) => setField('feeAmount', e.target.value)} /></label>
                {Number(correction.feeAmount) > 0 && (
                  <label className="admin-field"><span>Fee fund {correction.type === 'Income' && <i>*</i>}</span>
                    <select value={correction.feeFundId} onChange={(e) => setField('feeFundId', e.target.value)}>
                      <option value="">{correction.type === 'Income' ? 'Select fund' : 'Use primary fund'}</option>
                      {funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}
                    </select>
                    {errors.feeFundId && <small className="crm-field-error">{errors.feeFundId}</small>}
                  </label>
                )}
              </div>
              <label className="admin-field"><span>Description</span><input value={correction.description} onChange={(e) => setField('description', e.target.value)} /></label>
              {correction.type === 'Income' && (
                <label className="admin-field"><span>Allocation policy <i>*</i></span><select value={correction.allocationPolicyId} onChange={(e) => setField('allocationPolicyId', e.target.value)}><option value="">Select policy</option>{policies.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>{errors.allocationPolicyId && <small className="crm-field-error">{errors.allocationPolicyId}</small>}</label>
              )}
              {correction.type === 'Expense' && (
                <label className="admin-field"><span>Fund <i>*</i></span><select value={correction.fundId} onChange={(e) => setField('fundId', e.target.value)}><option value="">Select fund</option>{funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</select>{errors.fundId && <small className="crm-field-error">{errors.fundId}</small>}</label>
              )}
              {correction.type === 'Transfer' && (
                <div className="admin-field-row">
                  <label className="admin-field"><span>From fund <i>*</i></span><select value={correction.fromFundId} onChange={(e) => setField('fromFundId', e.target.value)}><option value="">Select fund</option>{funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</select>{errors.fromFundId && <small className="crm-field-error">{errors.fromFundId}</small>}</label>
                  <label className="admin-field"><span>To fund <i>*</i></span><select value={correction.toFundId} onChange={(e) => setField('toFundId', e.target.value)}><option value="">Select fund</option>{funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</select>{errors.toFundId && <small className="crm-field-error">{errors.toFundId}</small>}</label>
                </div>
              )}
              {(correction.type === 'Adjustment' || correction.type === 'Opening balance') && (
                <label className="admin-field"><span>Fund</span><select value={correction.fundId} onChange={(e) => setField('fundId', e.target.value)}><option value="">Unallocated</option>{funds.map((f) => <option key={f.id} value={f.name}>{f.name}</option>)}</select></label>
              )}
              <label className="admin-field"><span>Notes</span><textarea rows={2} value={correction.notes} onChange={(e) => setField('notes', e.target.value)} /></label>
            </div>
            <div className="admin-dialog__actions">
              <button type="button" className="admin-button admin-button--quiet" onClick={() => { setMode('view'); setErrors({}); }} disabled={busy}>Cancel</button>
              <button type="submit" className="admin-button admin-button--primary" disabled={busy}>{busy ? <Loader2 className="admin-spin" size={16} /> : <RotateCcw size={16} />} Post reversal &amp; replacement</button>
            </div>
          </form>
        )}
      </section>
    </div>
  );
}
