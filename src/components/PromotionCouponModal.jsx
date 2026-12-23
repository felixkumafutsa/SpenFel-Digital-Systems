import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { collection, deleteField, doc, getDocs, query, serverTimestamp, setDoc, updateDoc, where } from 'firebase/firestore';
import { AlertCircle, ArrowUpRight, CheckCircle2, Loader2, ShieldCheck, X } from 'lucide-react';
import { defaultServices } from '../data/siteContent';
import { db } from '../firebase';
import usePublicCollection from '../hooks/usePublicCollection';

const emptyForm = {
  name: '',
  email: '',
  phone: '',
  serviceId: '',
  code: '',
  quoteAmount: '',
  paymentMethod: '',
  amountPaid: '',
  paymentReference: '',
};

const formatMwk = (amount) => `MWK ${new Intl.NumberFormat('en-MW', { maximumFractionDigits: 0 }).format(amount || 0)}`;

const normalizePromoCode = (value) => String(value || '').trim().toUpperCase().replace(/\s+/g, '');

const dateMillis = (value) => {
  if (typeof value?.toMillis === 'function') return value.toMillis();
  if (value instanceof Date) return value.getTime();
  if (typeof value === 'number') return value;
  return 0;
};

const discountFor = (promotion, amount) => {
  const quoteAmount = Number(amount);
  if (!promotion || !Number.isSafeInteger(quoteAmount) || quoteAmount <= 0) return null;
  if (promotion.discountType === 'percent') return Math.min(quoteAmount, Math.round(quoteAmount * Number(promotion.discountValue) / 100));
  if (promotion.discountType === 'fixed') return Math.min(quoteAmount, Math.round(Number(promotion.discountValue)));
  return null;
};

export default function PromotionCouponModal({ isOpen, onClose, initialServiceId = '', initialCode = '' }) {
  const firstFieldRef = useRef(null);
  const busyRef = useRef(false);
  const previousFocusRef = useRef(null);
  const reduceMotion = useReducedMotion();
  const { records: services } = usePublicCollection('services', defaultServices);
  const [form, setForm] = useState({ ...emptyForm, serviceId: initialServiceId, code: initialCode });
  const [promotion, setPromotion] = useState(null);
  const [status, setStatus] = useState({ type: '', message: '' });
  const [checking, setChecking] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [applicationSubmitted, setApplicationSubmitted] = useState(false);
  busyRef.current = checking || submitting;
  const service = useMemo(() => services.find((item) => item.id === form.serviceId), [form.serviceId, services]);
  const discountAmount = discountFor(promotion, form.quoteAmount);
  const expectedAmount = discountAmount === null ? null : Number(form.quoteAmount) - discountAmount;

  useEffect(() => {
    if (!isOpen) return undefined;
    previousFocusRef.current = document.activeElement;
    setForm({ ...emptyForm, serviceId: initialServiceId, code: initialCode });
    setPromotion(null);
    setStatus({ type: '', message: '' });
    setApplicationSubmitted(false);
    const focusTimer = window.setTimeout(() => firstFieldRef.current?.focus(), 0);
    const handleKeyDown = (event) => {
      if (event.key === 'Escape' && !busyRef.current) onClose();
      if (event.key !== 'Tab') return;
      const dialog = document.getElementById('promotion-coupon-dialog');
      const focusable = dialog?.querySelectorAll('button:not([disabled]), input:not([disabled]), select:not([disabled])');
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
      window.clearTimeout(focusTimer);
      document.removeEventListener('keydown', handleKeyDown);
      previousFocusRef.current?.focus?.();
    };
  }, [initialCode, initialServiceId, isOpen, onClose]);

  const update = (key, value) => {
    setForm((current) => ({ ...current, [key]: value }));
    if (['serviceId', 'code', 'quoteAmount'].includes(key)) {
      setPromotion(null);
      setStatus({ type: '', message: '' });
    }
  };

  const checkCode = async () => {
    if (!db) {
      setStatus({ type: 'error', message: 'Coupon validation is not configured. Please contact our team.' });
      return;
    }
    if (!form.serviceId || !form.code.trim()) {
      setStatus({ type: 'error', message: 'Choose an eligible service and enter its promo code.' });
      return;
    }
    if (!Number.isSafeInteger(Number(form.quoteAmount)) || Number(form.quoteAmount) <= 0) {
      setStatus({ type: 'error', message: 'Enter the agreed service quote in whole MWK first.' });
      return;
    }
    setChecking(true);
    setStatus({ type: '', message: '' });
    try {
      const normalizedCode = normalizePromoCode(form.code);
      const snapshot = await getDocs(query(collection(db, 'promotions'), where('published', '==', true)));
      const now = Date.now();
      const matches = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .filter((item) => normalizePromoCode(item.codeNormalized || item.code) === normalizedCode
          && dateMillis(item.startsAt) <= now
          && dateMillis(item.endsAt) > now
          && Array.isArray(item.serviceIds)
          && item.serviceIds.includes(form.serviceId));
      if (!matches.length) {
        setPromotion(null);
        setStatus({ type: 'error', message: 'This code is invalid, expired, or unavailable for the selected service.' });
      } else if (matches.length > 1) {
        setPromotion(null);
        setStatus({ type: 'error', message: 'This code matches more than one active offer. Contact SpenFel for help.' });
      } else if (!['percent', 'fixed'].includes(matches[0].discountType)) {
        setPromotion(null);
        setStatus({ type: 'error', message: 'This custom offer needs a quote from our team and cannot be calculated by the coupon form.' });
      } else {
        const selectedPromotion = matches[0];
        setPromotion(selectedPromotion);
        const amount = Number(form.quoteAmount);
        const discount = discountFor(selectedPromotion, amount);
        setForm((current) => ({ ...current, amountPaid: String(amount - discount) }));
        setStatus({ type: 'success', message: `${selectedPromotion.title} is valid. The discount and payable amount are shown below.` });
      }
    } catch (error) {
      setPromotion(null);
      setStatus({ type: 'error', message: error.message || 'Could not check this code. Try again shortly.' });
    } finally {
      setChecking(false);
    }
  };

  const submit = async (event) => {
    event.preventDefault();
    if (!db) {
      setStatus({ type: 'error', message: 'Coupon application is not configured. Please contact support@spenfeldigtal.com.' });
      return;
    }
    if (!service || !promotion) {
      setStatus({ type: 'error', message: 'Check the promo code for the selected service before submitting.' });
      return;
    }
    const email = form.email.trim().toLowerCase();
    const quoteAmount = Number(form.quoteAmount);
    const amountPaid = Number(form.amountPaid);
    const discountAmount = discountFor(promotion, quoteAmount);
    if (!Number.isSafeInteger(quoteAmount) || quoteAmount < 1 || discountAmount === null
      || !Number.isSafeInteger(amountPaid) || amountPaid < 1
      || !form.paymentMethod.trim() || !form.paymentReference.trim()) {
      setStatus({ type: 'error', message: 'Check the agreed quote, calculated amount, and Mobile Money payment details.' });
      return;
    }
    setSubmitting(true);
    setStatus({ type: '', message: '' });
    try {
      const applicationRef = doc(db, 'couponApplications', `${promotion.id}__${email}`);
      const application = {
        promotionId: promotion.id,
        promotionTitle: promotion.title,
        code: promotion.codeNormalized || normalizePromoCode(promotion.code),
        email,
        name: form.name.trim(),
        phone: form.phone.trim(),
        serviceId: service.id,
        serviceTitle: service.title || service.id,
        discountType: promotion.discountType,
        discountValue: Number(promotion.discountValue),
        quoteAmount,
        discountAmount,
        expectedAmount: quoteAmount - discountAmount,
        paymentMethod: form.paymentMethod.trim(),
        paymentReference: form.paymentReference.trim(),
        amountPaid,
        status: 'payment_submitted',
        updatedAt: serverTimestamp(),
      };

      let resubmitted = false;
      try {
        await setDoc(applicationRef, { ...application, createdAt: serverTimestamp() });
      } catch (createError) {
        try {
          // A rejected application can be corrected using the same deterministic
          // promotion/email document. Other existing applications remain locked.
          await updateDoc(applicationRef, {
            ...application,
            reviewedAmount: deleteField(),
            reviewedAt: deleteField(),
            reviewedBy: deleteField(),
            adminNotes: '',
          });
          resubmitted = true;
        } catch {
          throw createError;
        }
      }
      const action = resubmitted ? 'The rejected application was updated' : 'Your application was recorded';
      setStatus({ type: 'success', message: `${action} for ${promotion.title}. Our team will manually check the Mobile Money reference and payment against the discounted amount of ${formatMwk(quoteAmount - discountAmount)}.` });
      setApplicationSubmitted(true);
    } catch (error) {
      const message = error?.code === 'permission-denied'
        ? 'This email may already have applied this offer, or the promotion is no longer eligible. If a payment was rejected, check the details and try again; otherwise contact our team.'
        : error?.message || 'The coupon application could not be submitted. Check your details and try again.';
      setStatus({ type: 'error', message });
    } finally {
      setSubmitting(false);
    }
  };

  const handleClose = () => {
    if (checking || submitting) return;
    setStatus({ type: '', message: '' });
    onClose();
  };

  return (
    <AnimatePresence>
      {isOpen && (
        <>
          <motion.button
            type="button"
            className="sds-modal__backdrop"
            aria-label="Close coupon application"
            onClick={handleClose}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={reduceMotion ? undefined : { opacity: 0 }}
          />
          <div className="sds-modal__position sds-deal-enquiry-layer">
            <motion.section
              id="promotion-coupon-dialog"
              className="sds-modal sds-deal-enquiry-modal sds-coupon-modal"
              role="dialog"
              aria-modal="true"
              aria-labelledby="promotion-coupon-title"
              initial={reduceMotion ? false : { opacity: 0, y: 14, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={reduceMotion ? undefined : { opacity: 0, y: 8, scale: 0.99 }}
            >
              <button type="button" className="sds-modal__close" aria-label="Close coupon application" onClick={handleClose} disabled={checking || submitting}>
                <X size={20} aria-hidden="true" />
              </button>
              <p className="sds-eyebrow sds-eyebrow--dark">Service promotion</p>
              <h2 id="promotion-coupon-title">Apply your offer.</h2>
              <p className="sds-modal__intro">Enter the agreed quote, then submit your Mobile Money reference. SpenFel will manually verify the payment before confirming the discount.</p>

              {status.message && (
                <div className={`sds-deal-form-status is-${status.type}`} role={status.type === 'error' ? 'alert' : 'status'}>
                  {status.type === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
                  <span>{status.message}</span>
                </div>
              )}

              {!applicationSubmitted && (
                <form className="sds-form sds-coupon-form" onSubmit={submit}>
                  <div className="sds-form__row">
                    <label><span>Name <i aria-hidden="true">*</i></span><input ref={firstFieldRef} autoComplete="name" maxLength={120} required value={form.name} onChange={(event) => update('name', event.target.value)} /></label>
                    <label><span>Email <i aria-hidden="true">*</i></span><input type="email" autoComplete="email" maxLength={254} required value={form.email} onChange={(event) => update('email', event.target.value)} /></label>
                  </div>
                  <label><span>Phone <small>(optional)</small></span><input type="tel" autoComplete="tel" maxLength={24} value={form.phone} onChange={(event) => update('phone', event.target.value)} /></label>
                  <label><span>Service <i aria-hidden="true">*</i></span><select required value={form.serviceId} onChange={(event) => update('serviceId', event.target.value)}><option value="">Select a service</option>{services.map((item) => <option key={item.id} value={item.id}>{item.title}</option>)}</select></label>
                  <div className="sds-form__row">
                    <label><span>Promo code <i aria-hidden="true">*</i></span><input maxLength={48} autoCapitalize="characters" required value={form.code} onChange={(event) => update('code', event.target.value.toUpperCase())} /></label>
                    <label><span>Agreed quote (MWK) <i aria-hidden="true">*</i></span><input type="number" min="1" max="1000000000" step="1" inputMode="numeric" required value={form.quoteAmount} onChange={(event) => update('quoteAmount', event.target.value)} /></label>
                  </div>
                  <button type="button" className="sds-button sds-button--outline sds-coupon-check" onClick={checkCode} disabled={checking || submitting}>
                    {checking ? <Loader2 className="sds-spin" size={15} /> : <ShieldCheck size={15} />} Check code and calculate discount
                  </button>
                  {expectedAmount !== null && (
                    <div className="sds-coupon-summary" aria-live="polite">
                      <span>Offer discount <strong>− {formatMwk(discountAmount)}</strong></span>
                      <span>Amount to pay <strong>{formatMwk(expectedAmount)}</strong></span>
                    </div>
                  )}
                  {promotion && <p className="sds-coupon-payment-instructions"><strong>Mobile Money instructions</strong>{promotion.paymentInstructions || 'Contact our team for the current payment destination before transferring funds.'}</p>}
                  <div className="sds-coupon-payment-heading"><span>Mobile Money payment record</span><small>Enter details from your completed transfer</small></div>
                  <div className="sds-form__row">
                    <label><span>Payment provider <i aria-hidden="true">*</i></span><input maxLength={80} placeholder="Airtel Money, TNM Mpamba…" required value={form.paymentMethod} onChange={(event) => update('paymentMethod', event.target.value)} /></label>
                    <label><span>Amount sent (MWK) <i aria-hidden="true">*</i></span><input type="number" min="1" max="1000000000" step="1" inputMode="numeric" required value={form.amountPaid} onChange={(event) => update('amountPaid', event.target.value)} /></label>
                  </div>
                  <label><span>Transaction reference <i aria-hidden="true">*</i></span><input maxLength={120} required value={form.paymentReference} onChange={(event) => update('paymentReference', event.target.value)} /></label>
                  <button className="sds-button sds-button--green sds-form__submit" type="submit" disabled={submitting || checking || !promotion}>
                    {submitting ? <Loader2 className="sds-spin" size={17} /> : <CheckCircle2 size={17} />}
                    {submitting ? 'Submitting for review…' : 'Apply coupon and submit payment'}
                    <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                  <p className="sds-form__note">Firestore allows one application per normalized email and promotion. If an admin rejects the payment, the same application can be corrected and resubmitted; a verified use cannot be repeated. Email ownership is not verified in this form, and no payment gateway is connected.</p>
                </form>
              )}
              {applicationSubmitted && <button type="button" className="sds-button sds-button--green" onClick={handleClose}>Close</button>}
            </motion.section>
          </div>
        </>
      )}
    </AnimatePresence>
  );
}
