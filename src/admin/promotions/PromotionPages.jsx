import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  addDoc,
  collection,
  doc,
  onSnapshot,
  serverTimestamp,
  Timestamp,
  updateDoc,
} from 'firebase/firestore';
import {
  AlertCircle,
  Check,
  ClipboardList,
  Clock3,
  Eye,
  EyeOff,
  Loader2,
  Plus,
  RefreshCw,
  Tag,
  X,
} from 'lucide-react';
import { auth, db } from '../../firebase';
import { defaultServices } from '../../data/siteContent';

const EMPTY_PROMOTION = {
  title: '',
  description: '',
  terms: '',
  paymentInstructions: '',
  serviceIds: [],
  code: '',
  discountType: 'percent',
  discountValue: '',
  startsAt: '',
  endsAt: '',
  featured: false,
  order: '0',
};

const toDateTimeInput = (value) => {
  const date = value?.toDate ? value.toDate() : value instanceof Date ? value : null;
  if (!date || Number.isNaN(date.getTime())) return '';
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 16);
};

const fromDateTimeInput = (value) => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) throw new Error('Enter valid start and end times.');
  return Timestamp.fromDate(date);
};

const promotionStatus = (record, now = Date.now()) => {
  if (!record.published) return record.expiredAt ? 'Expired' : 'Draft';
  const start = record.startsAt?.toMillis?.() || 0;
  const end = record.endsAt?.toMillis?.() || 0;
  if (start > now) return 'Scheduled';
  if (!end || end <= now) return 'Expired';
  return 'Active';
};

const formatDate = (value) => {
  const date = value?.toDate?.();
  return date ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Not set';
};

const formatOffer = (record) => {
  if (record.discountType === 'percent') return `${record.discountValue}% off eligible work`;
  if (record.discountType === 'fixed') return `MWK ${Number(record.discountValue).toLocaleString()} off eligible work`;
  return 'Custom offer';
};

function AdminNotice({ notice }) {
  if (!notice.message) return null;
  return (
    <div className={`admin-alert ${notice.type === 'error' ? 'admin-alert--error' : 'admin-alert--success'}`} role={notice.type === 'error' ? 'alert' : 'status'}>
      {notice.type === 'error' ? <AlertCircle size={18} /> : <Check size={18} />}{notice.message}
    </div>
  );
}

export function PromotionsPage() {
  const titleRef = useRef(null);
  const savingRef = useRef(false);
  const [state, setState] = useState({ status: 'loading', records: [], services: defaultServices, error: '' });
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState('');
  const [notice, setNotice] = useState({ type: '', message: '' });
  const [now, setNow] = useState(Date.now());
  const [search, setSearch] = useState('');
  const isEditing = editing !== null;
  savingRef.current = saving;

  useEffect(() => {
    if (!isEditing) return undefined;
    const timer = window.setTimeout(() => titleRef.current?.focus(), 0);
    const handleKeyDown = (event) => {
      if (event.key === 'Escape') {
        if (!savingRef.current) setEditing(null);
        return;
      }
      if (event.key !== 'Tab') return;
      const dialog = document.getElementById('promotion-editor-dialog');
      const focusable = dialog?.querySelectorAll('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled])');
      if (!focusable?.length) return;
      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      window.clearTimeout(timer);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, [isEditing]);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!db) {
      setState((current) => ({ ...current, status: 'error', error: 'Firebase is not configured.' }));
      return undefined;
    }

    const stopPromotions = onSnapshot(collection(db, 'promotions'), (snapshot) => {
      const records = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => (a.startsAt?.toMillis?.() || 0) - (b.startsAt?.toMillis?.() || 0));
      setState((current) => ({ ...current, records, status: records.length ? 'ready' : 'empty', error: '' }));
    }, (error) => setState((current) => ({ ...current, status: 'error', error: error.message || 'Could not load promotions.' })));

    const stopServices = onSnapshot(collection(db, 'services'), (snapshot) => {
      const services = snapshot.docs.map((item) => ({ ...item.data(), id: item.id }));
      setState((current) => ({ ...current, services: services.length ? services : defaultServices }));
    }, () => {});

    return () => {
      stopPromotions();
      stopServices();
    };
  }, []);

  const filteredRecords = useMemo(() => {
    const term = search.trim().toLowerCase();
    if (!term) return state.records;
    return state.records.filter((record) => [record.title, record.code, record.description]
      .some((value) => String(value || '').toLowerCase().includes(term)));
  }, [search, state.records]);

  const openEditor = (record = null) => {
    setNotice({ type: '', message: '' });
    setEditing(record ? {
      id: record.id,
      createdAt: record.createdAt || null,
      published: record.published === true,
      values: {
        title: record.title || '',
        description: record.description || '',
        terms: record.terms || '',
        paymentInstructions: record.paymentInstructions || '',
        serviceIds: Array.isArray(record.serviceIds) ? record.serviceIds : [],
        code: record.code || '',
        discountType: record.discountType || 'percent',
        discountValue: record.discountValue == null ? '' : String(record.discountValue),
        startsAt: toDateTimeInput(record.startsAt),
        endsAt: toDateTimeInput(record.endsAt),
        featured: record.featured === true,
        order: String(record.order ?? 0),
      },
    } : { id: '', createdAt: null, published: false, values: { ...EMPTY_PROMOTION, startsAt: toDateTimeInput(new Date()) } });
  };

  const updateValue = (key, value) => setEditing((current) => ({
    ...current,
    values: { ...current.values, [key]: value },
  }));

  const savePromotion = async (event) => {
    event.preventDefault();
    if (!editing || !db) return;
    const values = editing.values;
    const code = values.code.trim().toUpperCase().replace(/\s+/g, '');
    const order = Number(values.order);
    const discountValue = values.discountType === 'custom' ? null : Number(values.discountValue);

    if (!values.title.trim() || values.title.trim().length > 120) {
      setNotice({ type: 'error', message: 'Enter a promotion title of 1–120 characters.' });
      return;
    }
    if (!values.description.trim() || values.description.trim().length > 1200) {
      setNotice({ type: 'error', message: 'Enter a description of 1–1,200 characters.' });
      return;
    }
    if (!/^[A-Z0-9_-]{3,48}$/.test(code)) {
      setNotice({ type: 'error', message: 'Use 3–48 letters, numbers, underscores, or hyphens for the code.' });
      return;
    }
    const duplicateCode = state.records.some((record) => record.id !== editing.id
      && String(record.codeNormalized || record.code || '').toUpperCase().replace(/\s+/g, '') === code);
    if (duplicateCode) {
      setNotice({ type: 'error', message: 'That promo code is already assigned to another promotion. Use a unique code.' });
      return;
    }
    if (!values.serviceIds.length) {
      setNotice({ type: 'error', message: 'Choose at least one service for this promotion.' });
      return;
    }
    if (values.discountType !== 'custom' && (!Number.isFinite(discountValue) || discountValue <= 0 || (values.discountType === 'percent' && discountValue > 100))) {
      setNotice({ type: 'error', message: values.discountType === 'percent' ? 'Enter a percentage between 1 and 100.' : 'Enter a fixed discount greater than zero.' });
      return;
    }
    if (!Number.isInteger(order) || order < 0 || order > 9999) {
      setNotice({ type: 'error', message: 'Display order must be a whole number between 0 and 9999.' });
      return;
    }
    if (!values.startsAt || !values.endsAt || new Date(values.endsAt) <= new Date(values.startsAt)) {
      setNotice({ type: 'error', message: 'Set an end time after the start time.' });
      return;
    }
    if (values.terms.length > 2000) {
      setNotice({ type: 'error', message: 'Terms must be 2,000 characters or fewer.' });
      return;
    }
    if (values.paymentInstructions.length > 500) {
      setNotice({ type: 'error', message: 'Mobile Money instructions must be 500 characters or fewer.' });
      return;
    }

    const payload = {
      title: values.title.trim(),
      description: values.description.trim(),
      terms: values.terms.trim(),
      paymentInstructions: values.paymentInstructions.trim(),
      serviceIds: values.serviceIds,
      code,
      codeNormalized: code,
      discountType: values.discountType,
      discountValue,
      published: editing.published,
      startsAt: fromDateTimeInput(values.startsAt),
      endsAt: fromDateTimeInput(values.endsAt),
      featured: values.featured === true,
      order,
      updatedAt: serverTimestamp(),
      ...(editing.published ? { expiredAt: null } : {}),
    };

    setSaving(true);
    setNotice({ type: '', message: '' });
    try {
      if (editing.id) {
        await updateDoc(doc(db, 'promotions', editing.id), payload);
      } else {
        await addDoc(collection(db, 'promotions'), { ...payload, createdAt: serverTimestamp() });
      }
      setEditing(null);
      setNotice({
        type: 'success',
        message: editing.id ? 'Promotion updated.' : editing.published ? 'Promotion created and published.' : 'Promotion saved as a draft.',
      });
    } catch (error) {
      setNotice({ type: 'error', message: error.message || 'Could not save this promotion.' });
    } finally {
      setSaving(false);
    }
  };

  const togglePublished = async (record) => {
    setBusyId(record.id);
    setNotice({ type: '', message: '' });
    try {
      await updateDoc(doc(db, 'promotions', record.id), {
        published: !record.published,
        expiredAt: record.published ? record.expiredAt || null : null,
        updatedAt: serverTimestamp(),
      });
      setNotice({ type: 'success', message: `“${record.title}” ${record.published ? 'unpublished' : 'published'}.` });
    } catch (error) {
      setNotice({ type: 'error', message: error.message || 'Could not update publication status.' });
    } finally {
      setBusyId('');
    }
  };

  const retryAnnouncement = async (record) => {
    setBusyId(record.id);
    setNotice({ type: '', message: '' });
    try {
      await updateDoc(doc(db, 'promotions', record.id), { announcementRetryAt: serverTimestamp() });
      setNotice({ type: 'success', message: `A subscriber email retry was queued for “${record.title}”.` });
    } catch (error) {
      setNotice({ type: 'error', message: error.message || 'Could not queue the subscriber email retry.' });
    } finally {
      setBusyId('');
    }
  };

  return (
    <>
      <div className="admin-page-heading">
        <div><p className="admin-kicker">PUBLIC CONTENT</p><h1>Promotions</h1><p>Create service offers, control publication, and announce newly published deals to newsletter subscribers.</p></div>
        <button className="admin-button admin-button--primary" type="button" onClick={() => openEditor()}><Plus size={17} />Add promotion</button>
      </div>
      <AdminNotice notice={notice} />
      <section className="admin-panel admin-manager" aria-label="Promotions">
        <div className="admin-manager__toolbar">
          <div><p className="admin-kicker">OFFERS</p><h2>{state.records.length} {state.records.length === 1 ? 'promotion' : 'promotions'}</h2></div>
          <label className="admin-search"><span className="sr-only">Search promotions</span><input type="search" placeholder="Search offers or codes…" value={search} onChange={(event) => setSearch(event.target.value)} /><span aria-hidden="true">⌕</span></label>
        </div>
        {state.status === 'loading' && <div className="admin-alert" role="status"><Loader2 className="admin-spin" size={18} />Loading promotions…</div>}
        {state.status === 'error' && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={18} />{state.error}</div>}
        {state.status === 'empty' && <div className="admin-empty admin-empty--compact"><Tag size={24} /><strong>No promotions yet</strong><span>Create a draft and publish it when the offer is ready.</span></div>}
        {state.status === 'ready' && filteredRecords.length === 0 && <div className="admin-empty admin-empty--compact"><Tag size={22} /><strong>No matches</strong><span>Try a different title or code.</span></div>}
        {state.status === 'ready' && filteredRecords.length > 0 && (
          <div className="admin-promotion-list">
            {filteredRecords.map((record) => {
              const status = promotionStatus(record, now);
              const serviceNames = (record.serviceIds || []).map((id) => state.services.find((service) => service.id === id)?.title).filter(Boolean);
              return (
                <article className="admin-promotion" key={record.id}>
                  <div className="admin-promotion__main">
                    <div className="admin-promotion__title"><h3>{record.title}</h3><span className={`admin-promotion__status is-${status.toLowerCase()}`}>{status}</span>{record.featured && <span className="admin-promotion__featured">Featured</span>}</div>
                    <p>{record.description}</p>
                    <div className="admin-promotion__meta"><span><strong>{record.code}</strong></span><span>{formatOffer(record)}</span><span>{serviceNames.length ? serviceNames.join(' · ') : 'No linked service found'}</span></div>
                    <small><Clock3 size={13} /> {formatDate(record.startsAt)} – {formatDate(record.endsAt)}</small>
                    {record.published && <small className={`admin-promotion__announcement is-${record.announcementStatus || 'pending'}`}>Subscriber email: {record.announcementStatus || 'pending publication event'}</small>}
                  </div>
                  <div className="admin-promotion__actions">
                    <button className="admin-button admin-button--small" type="button" onClick={() => openEditor(record)}>Edit</button>
                    {record.published && ['setup_required', 'failed'].includes(record.announcementStatus) && <button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => retryAnnouncement(record)} disabled={busyId === record.id}>{busyId === record.id ? <Loader2 className="admin-spin" size={14} /> : <RefreshCw size={14} />}Retry email</button>}
                    <button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => togglePublished(record)} disabled={busyId === record.id}>
                      {busyId === record.id ? <Loader2 className="admin-spin" size={14} /> : record.published ? <EyeOff size={14} /> : <Eye size={14} />}
                      {record.published ? 'Unpublish' : 'Publish'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
      <p className="admin-data-footnote"><span><i />Active published promotions are public</span> Offers disappear and codes stop validating after their end time, even if the publish switch remains on.</p>

      {editing && (
        <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setEditing(null); }}>
          <section id="promotion-editor-dialog" className="admin-dialog admin-dialog--wide" role="dialog" aria-modal="true" aria-labelledby="promotion-editor-heading">
            <div className="admin-dialog__heading"><div><p className="admin-kicker">PROMOTION</p><h2 id="promotion-editor-heading">{editing.id ? 'Edit promotion' : 'Create promotion'}</h2></div><button className="admin-icon-button" type="button" aria-label="Close promotion editor" onClick={() => setEditing(null)} disabled={saving}><X size={19} /></button></div>
            <form className="admin-editor-form" onSubmit={savePromotion}>
              <label className="admin-field"><span>Promotion title <i>*</i></span><input ref={titleRef} maxLength={120} value={editing.values.title} onChange={(event) => updateValue('title', event.target.value)} required /></label>
              <label className="admin-field"><span>Offer description <i>*</i></span><textarea rows={3} maxLength={1200} value={editing.values.description} onChange={(event) => updateValue('description', event.target.value)} required /></label>
              <div className="admin-field-row">
                <label className="admin-field"><span>Promo code <i>*</i></span><input value={editing.values.code} maxLength={48} onChange={(event) => updateValue('code', event.target.value.toUpperCase())} autoCapitalize="characters" required /></label>
                <label className="admin-field"><span>Offer type <i>*</i></span><select value={editing.values.discountType} onChange={(event) => updateValue('discountType', event.target.value)}><option value="percent">Percentage off</option><option value="fixed">Fixed MWK amount</option><option value="custom">Custom offer</option></select></label>
              </div>
              {editing.values.discountType !== 'custom' && <label className="admin-field"><span>{editing.values.discountType === 'percent' ? 'Discount percentage' : 'Discount amount (MWK)'} <i>*</i></span><input type="number" min="0.01" max={editing.values.discountType === 'percent' ? '100' : undefined} step="0.01" value={editing.values.discountValue} onChange={(event) => updateValue('discountValue', event.target.value)} required /></label>}
              <fieldset className="admin-promotion-services"><legend>Services this offer applies to <i>*</i></legend><div>{state.services.map((service) => <label key={service.id}><input type="checkbox" checked={editing.values.serviceIds.includes(service.id)} onChange={(event) => updateValue('serviceIds', event.target.checked ? [...editing.values.serviceIds, service.id] : editing.values.serviceIds.filter((id) => id !== service.id))} /><span>{service.title}</span></label>)}</div></fieldset>
              <label className="admin-field"><span>Terms and conditions</span><textarea rows={3} maxLength={2000} value={editing.values.terms} onChange={(event) => updateValue('terms', event.target.value)} placeholder="Eligibility, exclusions, and how the offer is applied to the final quote." /></label>
              <label className="admin-field"><span>Mobile Money payment instructions</span><textarea rows={3} maxLength={500} value={editing.values.paymentInstructions} onChange={(event) => updateValue('paymentInstructions', event.target.value)} placeholder="Optional public payment destination and transfer instructions for this offer." /></label>
              <div className="admin-field-row">
                <label className="admin-field"><span>Starts at <i>*</i></span><input type="datetime-local" value={editing.values.startsAt} onChange={(event) => updateValue('startsAt', event.target.value)} required /></label>
                <label className="admin-field"><span>Ends at <i>*</i></span><input type="datetime-local" min={editing.values.startsAt || undefined} value={editing.values.endsAt} onChange={(event) => updateValue('endsAt', event.target.value)} required /></label>
              </div>
              <div className="admin-field-row">
                <label className="admin-field"><span>Display order</span><input type="number" min="0" max="9999" step="1" value={editing.values.order} onChange={(event) => updateValue('order', event.target.value)} /></label>
                <label className="admin-checkbox-field"><input type="checkbox" checked={editing.values.featured} onChange={(event) => updateValue('featured', event.target.checked)} /><span>Feature this promotion in the Deals page hero</span></label>
              </div>
              <label className="admin-checkbox-field"><input type="checkbox" checked={editing.published} onChange={(event) => setEditing((current) => ({ ...current, published: event.target.checked }))} /><span>Published when saved</span></label>
              <div className="admin-dialog__actions"><button className="admin-button admin-button--quiet" type="button" onClick={() => setEditing(null)} disabled={saving}>Cancel</button><button className="admin-button admin-button--primary" type="submit" disabled={saving}>{saving ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}{saving ? 'Saving…' : 'Save promotion'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}

export function PromotionEnquiriesPage() {
  const [state, setState] = useState({ status: 'loading', records: [], error: '' });

  useEffect(() => {
    if (!db) {
      setState({ status: 'error', records: [], error: 'Firebase is not configured.' });
      return undefined;
    }
    return onSnapshot(collection(db, 'serviceEnquiries'), (snapshot) => {
      const records = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setState({ status: records.length ? 'ready' : 'empty', records, error: '' });
    }, (error) => setState({ status: 'error', records: [], error: error.message || 'Could not load offer enquiries.' }));
  }, []);

  return (
    <>
      <div className="admin-page-heading"><div><p className="admin-kicker">LEAD FOLLOW-UP</p><h1>Offer enquiries</h1><p>Quote requests submitted with a server-validated promotion code.</p></div></div>
      <section className="admin-panel admin-subscribers" aria-labelledby="offer-enquiries-heading">
        <div className="admin-panel__heading"><div><p className="admin-kicker">PROMOTIONS</p><h2 id="offer-enquiries-heading">Recent enquiries</h2></div><span className="admin-count">{state.records.length} {state.records.length === 1 ? 'enquiry' : 'enquiries'}</span></div>
        {state.status === 'loading' && <div className="admin-alert" role="status"><Loader2 className="admin-spin" size={18} />Loading enquiries…</div>}
        {state.status === 'error' && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={18} />{state.error}</div>}
        {state.status === 'empty' && <div className="admin-empty"><ClipboardList size={24} /><strong>No offer enquiries yet</strong><span>Verified quote requests will appear here after submission.</span></div>}
        {state.status === 'ready' && <div className="admin-table-scroll"><table className="admin-table admin-promotion-enquiries-table"><thead><tr><th>From</th><th>Service</th><th>Promotion</th><th>Message</th><th>Received</th></tr></thead><tbody>{state.records.map((record) => <tr key={record.id}><td><strong>{record.name}</strong><br /><a href={`mailto:${record.email}`}>{record.email}</a>{record.phone && <><br /><a href={`tel:${record.phone.replace(/[^\d+]/g, '')}`}>{record.phone}</a></>}</td><td>{record.serviceTitle}{record.organization && <small>{record.organization}</small>}</td><td><strong>{record.promotionSnapshot?.title || 'Promotion'}</strong><small>{record.promotionSnapshot?.code || '—'}</small></td><td className="admin-messages-table__message">{record.message || 'No additional details'}</td><td>{record.createdAt?.toDate ? record.createdAt.toDate().toLocaleString() : 'Pending timestamp'}</td></tr>)}</tbody></table></div>}
        <p className="admin-table__privacy"><ClipboardList size={15} /> Code validity is checked again when an enquiry is submitted. Final quote pricing is confirmed by the team.</p>
      </section>
    </>
  );
}

const formatMwk = (amount) => `MWK ${new Intl.NumberFormat('en-MW', { maximumFractionDigits: 0 }).format(Number(amount) || 0)}`;

const formatApplicationDate = (value) => {
  const date = value?.toDate?.();
  return date ? date.toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : 'Pending timestamp';
};

export function CouponApplicationsPage() {
  const [state, setState] = useState({ status: 'loading', records: [], error: '' });
  const [reviewing, setReviewing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState({ type: '', message: '' });

  useEffect(() => {
    if (!db) {
      setState({ status: 'error', records: [], error: 'Firebase is not configured.' });
      return undefined;
    }
    return onSnapshot(collection(db, 'couponApplications'), (snapshot) => {
      const records = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => (b.createdAt?.toMillis?.() || 0) - (a.createdAt?.toMillis?.() || 0));
      setState({ status: records.length ? 'ready' : 'empty', records, error: '' });
    }, (error) => setState({ status: 'error', records: [], error: error.message || 'Could not load coupon applications.' }));
  }, []);

  const openReview = (record) => {
    setNotice({ type: '', message: '' });
    setReviewing({
      record,
      status: ['verified', 'rejected'].includes(record.status) ? record.status : 'verified',
      reviewedAmount: String(record.reviewedAmount ?? record.amountPaid ?? ''),
      adminNotes: record.adminNotes || '',
    });
  };

  const saveReview = async (event) => {
    event.preventDefault();
    if (!reviewing || !db) return;
    const reviewedAmount = Number(reviewing.reviewedAmount);
    if (reviewing.status === 'verified' && (!Number.isSafeInteger(reviewedAmount) || reviewedAmount < 1)) {
      setNotice({ type: 'error', message: 'Enter the whole-MWK amount confirmed in the Mobile Money record.' });
      return;
    }
    if (reviewing.adminNotes.trim().length > 1200) {
      setNotice({ type: 'error', message: 'Admin notes must be 1,200 characters or fewer.' });
      return;
    }
    setSaving(true);
    setNotice({ type: '', message: '' });
    try {
      await updateDoc(doc(db, 'couponApplications', reviewing.record.id), {
        status: reviewing.status,
        reviewedAmount: reviewing.status === 'verified' ? reviewedAmount : null,
        adminNotes: reviewing.adminNotes.trim(),
        reviewedAt: serverTimestamp(),
        reviewedBy: auth?.currentUser?.uid || '',
        updatedAt: serverTimestamp(),
      });
      setReviewing(null);
      setNotice({ type: 'success', message: `Coupon application marked ${reviewing.status}.` });
    } catch (error) {
      setNotice({ type: 'error', message: error.message || 'Could not save the manual payment review.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <div className="admin-page-heading"><div><p className="admin-kicker">MANUAL PAYMENT REVIEW</p><h1>Coupon applications</h1><p>Match each applied coupon with its Mobile Money reference, amount, and buyer email.</p></div></div>
      {notice.message && <div className={`admin-alert ${notice.type === 'error' ? 'admin-alert--error' : 'admin-alert--success'}`} role={notice.type === 'error' ? 'alert' : 'status'}>{notice.type === 'error' ? <AlertCircle size={18} /> : <Check size={18} />}{notice.message}</div>}
      <section className="admin-panel admin-subscribers" aria-labelledby="coupon-applications-heading">
        <div className="admin-panel__heading"><div><p className="admin-kicker">PROMOTION REDEMPTIONS</p><h2 id="coupon-applications-heading">Payment verification queue</h2></div><span className="admin-count">{state.records.length} {state.records.length === 1 ? 'application' : 'applications'}</span></div>
        {state.status === 'loading' && <div className="admin-alert" role="status"><Loader2 className="admin-spin" size={18} />Loading coupon applications…</div>}
        {state.status === 'error' && <div className="admin-alert admin-alert--error" role="alert"><AlertCircle size={18} />{state.error}</div>}
        {state.status === 'empty' && <div className="admin-empty"><ClipboardList size={24} /><strong>No coupon applications yet</strong><span>Applications and Mobile Money references submitted from deal cards will appear here.</span></div>}
        {state.status === 'ready' && (
          <div className="admin-table-scroll">
            <table className="admin-table admin-coupon-applications-table">
              <thead><tr><th>Buyer</th><th>Service / offer</th><th>Discount calculation</th><th>Mobile Money</th><th>Status</th><th>Review</th></tr></thead>
              <tbody>{state.records.map((record) => (
                <tr key={record.id}>
                  <td><strong>{record.name}</strong><br /><a href={`mailto:${record.email}`}>{record.email}</a>{record.phone && <><br /><a href={`tel:${record.phone.replace(/[^\d+]/g, '')}`}>{record.phone}</a></>}<small>Applied {formatApplicationDate(record.createdAt)}</small></td>
                  <td><strong>{record.serviceTitle || 'Service'}</strong><small>{record.promotionTitle || 'Promotion'} · {record.code}</small></td>
                  <td>{formatMwk(record.quoteAmount)} quote<small>{formatMwk(record.discountAmount)} off</small><strong>{formatMwk(record.expectedAmount)} expected</strong></td>
                  <td><strong>{record.paymentMethod || 'Provider not recorded'}</strong><small>Ref: {record.paymentReference || 'Not recorded'}</small>Sent: {formatMwk(record.amountPaid)}{record.reviewedAmount != null && <small>Admin confirmed: {formatMwk(record.reviewedAmount)}</small>}{record.attempts?.length > 0 && <details className="admin-coupon-attempts"><summary>{record.attempts.length} previous attempt{record.attempts.length === 1 ? '' : 's'}</summary>{record.attempts.map((attempt, index) => <small key={`${record.id}-attempt-${index}`}>{attempt.paymentMethod} · {attempt.paymentReference} · {formatMwk(attempt.amountPaid)} · {attempt.status}</small>)}</details>}</td>
                  <td><span className={`admin-coupon-status is-${String(record.status || 'payment_submitted').replace(/[^a-z-]/gi, '').toLowerCase()}`}>{String(record.status || 'payment_submitted').replaceAll('_', ' ')}</span>{record.adminNotes && <small>{record.adminNotes}</small>}</td>
                  <td><button className="admin-button admin-button--small admin-button--quiet" type="button" onClick={() => openReview(record)}>Review</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        )}
        <p className="admin-table__privacy"><ClipboardList size={15} /> Coupon use is limited by the buyer email and promotion pair. A submitted reference remains unverified until an admin records a decision.</p>
      </section>

      {reviewing && (
        <div className="admin-dialog-backdrop" onMouseDown={(event) => { if (event.target === event.currentTarget && !saving) setReviewing(null); }}>
          <section id="coupon-review-dialog" className="admin-dialog" role="dialog" aria-modal="true" aria-labelledby="coupon-review-heading">
            <div className="admin-dialog__heading"><div><p className="admin-kicker">MOBILE MONEY</p><h2 id="coupon-review-heading">Review coupon payment</h2></div><button className="admin-icon-button" type="button" aria-label="Close payment review" onClick={() => setReviewing(null)} disabled={saving}><X size={19} /></button></div>
            <div className="admin-coupon-review-summary"><strong>{reviewing.record.name}</strong><span>{reviewing.record.email}</span><span>{reviewing.record.promotionTitle} · {reviewing.record.code}</span><span>Expected {formatMwk(reviewing.record.expectedAmount)} · Submitted {formatMwk(reviewing.record.amountPaid)}</span><span>{reviewing.record.paymentMethod} reference: {reviewing.record.paymentReference}</span></div>
            <form className="admin-editor-form" onSubmit={saveReview}>
              <label className="admin-field"><span>Decision <i>*</i></span><select value={reviewing.status} onChange={(event) => setReviewing((current) => ({ ...current, status: event.target.value }))}><option value="verified">Payment verified</option><option value="rejected">Payment rejected</option></select></label>
              {reviewing.status === 'verified' && <label className="admin-field"><span>Amount confirmed in Mobile Money (MWK) <i>*</i></span><input type="number" min="1" step="1" value={reviewing.reviewedAmount} onChange={(event) => setReviewing((current) => ({ ...current, reviewedAmount: event.target.value }))} required /></label>}
              <label className="admin-field"><span>Admin notes</span><textarea rows={4} maxLength={1200} value={reviewing.adminNotes} onChange={(event) => setReviewing((current) => ({ ...current, adminNotes: event.target.value }))} placeholder="Record payment matching details or a reason for rejection." /></label>
              <div className="admin-dialog__actions"><button className="admin-button admin-button--quiet" type="button" onClick={() => setReviewing(null)} disabled={saving}>Cancel</button><button className="admin-button admin-button--primary" type="submit" disabled={saving}>{saving ? <Loader2 className="admin-spin" size={16} /> : <Check size={16} />}{saving ? 'Saving…' : 'Save review'}</button></div>
            </form>
          </section>
        </div>
      )}
    </>
  );
}
