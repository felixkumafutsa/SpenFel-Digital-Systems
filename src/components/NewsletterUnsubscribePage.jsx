import React, { useEffect, useState } from 'react';
import { httpsCallable } from 'firebase/functions';
import { CheckCircle2, Loader2, Mail, AlertCircle } from 'lucide-react';
import { functions } from '../firebase';

export default function NewsletterUnsubscribePage() {
  const [state, setState] = useState({ status: 'ready', message: 'Confirm to stop receiving newsletter and deal announcement emails.' });
  const [subscription, setSubscription] = useState({ subscriptionId: '', token: '' });
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const subscriptionId = params.get('subscriptionId') || '';
    const token = params.get('token') || '';
    if (!subscriptionId || !token || !functions) {
      setState({ status: 'error', message: 'This unsubscribe link is invalid. Email support@spenfeldigtal.com and we will remove your address.' });
      return undefined;
    }
    setSubscription({ subscriptionId, token });
    return undefined;
  }, []);

  const confirmUnsubscribe = async () => {
    if (!functions || busy || !subscription.subscriptionId) return;
    setBusy(true);
    try {
      const unsubscribe = httpsCallable(functions, 'unsubscribeNewsletter');
      await unsubscribe(subscription);
      setState({ status: 'success', message: 'You have been removed from future newsletter and deal announcement emails.' });
    } catch {
      setState({ status: 'error', message: 'We could not process this link. Email support@spenfeldigtal.com and we will remove your address.' });
    } finally {
      setBusy(false);
    }
  };

  const Icon = state.status === 'loading' ? Loader2 : state.status === 'success' ? CheckCircle2 : AlertCircle;
  return (
    <section className="sds-newsletter-unsubscribe sds-section" aria-labelledby="newsletter-unsubscribe-title">
      <div className="sds-container">
        <div className="sds-newsletter-unsubscribe__card">
          <span className="sds-newsletter-unsubscribe__icon"><Icon className={state.status === 'loading' ? 'sds-spin' : ''} size={24} aria-hidden="true" /></span>
          <p className="sds-eyebrow sds-eyebrow--dark"><Mail size={14} aria-hidden="true" /> Newsletter preferences</p>
          <h1 id="newsletter-unsubscribe-title">Manage your updates.</h1>
          <p role={state.status === 'error' ? 'alert' : 'status'}>{state.message}</p>
          {state.status === 'ready' && <button className="sds-button sds-button--green" type="button" onClick={confirmUnsubscribe} disabled={busy}>{busy ? <Loader2 className="sds-spin" size={17} /> : <Mail size={17} />} Confirm unsubscribe</button>}
        </div>
      </div>
    </section>
  );
}
