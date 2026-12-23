import React, { useEffect, useMemo, useState } from 'react';
import { ArrowDownRight, ArrowUpRight, Check, Clock3, Copy, ShieldCheck, Tag } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../firebase';
import { defaultServices } from '../data/siteContent';
import usePublicCollection from '../hooks/usePublicCollection';
import useCardReveal from './useCardReveal';
import './DealsPage.css';

const asDate = (value) => {
  if (!value) return null;
  if (typeof value.toDate === 'function') return value.toDate();
  if (value instanceof Date) return value;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
};

const isActivePromotion = (promotion, now) => {
  if (promotion.published !== true) return false;
  const startsAt = asDate(promotion.startsAt);
  const endsAt = asDate(promotion.endsAt);
  return Boolean(startsAt && endsAt && startsAt.getTime() <= now && endsAt.getTime() > now);
};

const formatExpiry = (value) => {
  const date = asDate(value);
  if (!date) return 'Expiry date unavailable';
  return new Intl.DateTimeFormat('en-MW', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: 'Africa/Blantyre',
  }).format(date);
};

const offerLabel = (promotion) => {
  const value = Number(promotion.discountValue);
  if (promotion.discountType === 'percent' && Number.isFinite(value)) {
    return `${new Intl.NumberFormat('en-MW', { maximumFractionDigits: 2 }).format(value)}% off`;
  }
  if (promotion.discountType === 'fixed' && Number.isFinite(value)) {
    const currency = promotion.currency || 'MWK';
    try {
      return `${new Intl.NumberFormat('en-MW', { style: 'currency', currency, maximumFractionDigits: 0 }).format(value)} off`;
    } catch {
      return `${currency} ${new Intl.NumberFormat('en-MW', { maximumFractionDigits: 0 }).format(value)} off`;
    }
  }
  return 'Special service offer';
};

function PromoCode({ code, promotionId, copied, onCopy }) {
  if (!code) return null;
  return (
    <div className="sds-deals-code">
      <div>
        <span className="sds-deals-code__label">Promo code</span>
        <code>{code}</code>
      </div>
      <button
        className="sds-deals-code__copy"
        type="button"
        onClick={() => onCopy(code, promotionId)}
        aria-label={copied ? `Promo code ${code} copied` : `Copy promo code ${code}`}
      >
        {copied ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
        <span>{copied ? 'Copied' : 'Copy'}</span>
      </button>
    </div>
  );
}

export default function DealsPage({ onApplyDeal = () => {} }) {
  const revealRef = useCardReveal();
  const { records: services, status: servicesStatus, error: servicesError } = usePublicCollection('services', defaultServices);
  const [promotionsState, setPromotionsState] = useState({ status: 'loading', records: [], error: null });
  const [now, setNow] = useState(() => Date.now());
  const [copiedId, setCopiedId] = useState('');

  useEffect(() => {
    if (!db) {
      setPromotionsState({ status: 'error', records: [], error: new Error('Firebase is not configured.') });
      return undefined;
    }

    setPromotionsState({ status: 'loading', records: [], error: null });
    const publishedPromotions = query(collection(db, 'promotions'), where('published', '==', true));
    return onSnapshot(publishedPromotions, (snapshot) => {
      const records = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      setPromotionsState({ status: records.length ? 'ready' : 'empty', records, error: null });
    }, (error) => {
      setPromotionsState({ status: 'error', records: [], error });
    });
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!copiedId) return undefined;
    const timer = window.setTimeout(() => setCopiedId(''), 2200);
    return () => window.clearTimeout(timer);
  }, [copiedId]);

  const activePromotions = useMemo(
    () => promotionsState.records.filter((promotion) => isActivePromotion(promotion, now)),
    [now, promotionsState.records],
  );
  const featuredPromotion = activePromotions.find((promotion) => promotion.featured === true) || null;
  const additionalPromotions = activePromotions.filter((promotion) => promotion.id !== featuredPromotion?.id);
  const serviceById = useMemo(() => new Map(services.map((service) => [service.id, service])), [services]);
  const isLoading = promotionsState.status === 'loading' || servicesStatus === 'loading';
  const hasError = promotionsState.status === 'error';

  const handleCopy = async (code, id) => {
    try {
      if (!navigator.clipboard?.writeText) throw new Error('Clipboard access is unavailable.');
      await navigator.clipboard.writeText(code);
      setCopiedId(id);
    } catch {
      setCopiedId('');
    }
  };

  const serviceNamesFor = (promotion) => (promotion.serviceIds || [])
    .map((id) => serviceById.get(id)?.title)
    .filter(Boolean);

  const renderOfferCard = (promotion, index) => {
    const serviceIds = Array.isArray(promotion.serviceIds) ? promotion.serviceIds : [];
    const serviceNames = serviceNamesFor(promotion);
    const primaryServiceId = serviceIds[0] || '';
    return (
      <article id={`offer-${promotion.id}`} className="sds-deals-card" key={promotion.id} data-card-reveal style={{ '--deal-index': index }}>
        <div className="sds-deals-card__topline">
          <span className="sds-deals-card__tag"><Tag size={14} aria-hidden="true" /> Service offer</span>
          <strong className="sds-deals-card__amount">{offerLabel(promotion)}</strong>
        </div>
        <h3>{promotion.title}</h3>
        {promotion.description && <p className="sds-deals-card__description">{promotion.description}</p>}
        {serviceNames.length > 0 && (
          <div className="sds-deals-card__services">
            <span>Applies to</span>
            <ul>{serviceNames.map((name) => <li key={name}>{name}</li>)}</ul>
          </div>
        )}
        {promotion.terms && <p className="sds-deals-card__terms">{promotion.terms}</p>}
        <div className="sds-deals-card__meta"><Clock3 size={15} aria-hidden="true" /><span>Available until {formatExpiry(promotion.endsAt)}</span></div>
        <PromoCode code={promotion.code} promotionId={promotion.id} copied={copiedId === promotion.id} onCopy={handleCopy} />
        {promotion.discountType === 'custom' ? (
          <Link className="sds-button sds-button--green sds-deals-card__cta" to="/#contact">
            Discuss this offer <ArrowUpRight size={16} aria-hidden="true" />
          </Link>
        ) : (
          <button className="sds-button sds-button--green sds-deals-card__cta" type="button" onClick={() => onApplyDeal(primaryServiceId, promotion.code)}>
            <ShieldCheck size={16} aria-hidden="true" /> Apply this offer <ArrowUpRight size={16} aria-hidden="true" />
          </button>
        )}
      </article>
    );
  };

  return (
    <div className="sds-deals" ref={revealRef}>
      <section className="sds-deals-hero" aria-labelledby="sds-deals-title">
        <div className="sds-container sds-deals-hero__layout">
          <div className="sds-deals-hero__copy">
            <p className="sds-eyebrow sds-deals-hero__eyebrow">Offers for your next step</p>
            <h1 id="sds-deals-title">Current service offers<span>.</span></h1>
            <p className="sds-deals-hero__lead">Explore current offers on selected SpenFel services. Each promotion has its own service scope and terms.</p>
            {featuredPromotion ? (
              <div id={`offer-${featuredPromotion.id}`} className="sds-deals-featured" aria-label="Featured offer">
                <div className="sds-deals-featured__label"><span /> Featured offer</div>
                <h2>{featuredPromotion.title}</h2>
                {featuredPromotion.description && <p>{featuredPromotion.description}</p>}
                <strong className="sds-deals-featured__amount">{offerLabel(featuredPromotion)}</strong>
                {featuredPromotion.code && <PromoCode code={featuredPromotion.code} promotionId={featuredPromotion.id} copied={copiedId === featuredPromotion.id} onCopy={handleCopy} />}
                <span className="sds-deals-featured__expiry">Available until {formatExpiry(featuredPromotion.endsAt)}</span>
                {featuredPromotion.discountType === 'custom' ? (
                  <Link className="sds-button sds-button--green" to="/#contact">Discuss this offer <ArrowUpRight size={16} aria-hidden="true" /></Link>
                ) : (
                  <button className="sds-button sds-button--green" type="button" onClick={() => onApplyDeal(featuredPromotion.serviceIds?.[0] || '', featuredPromotion.code)}>
                    <ShieldCheck size={16} aria-hidden="true" /> Apply this offer <ArrowUpRight size={16} aria-hidden="true" />
                  </button>
                )}
              </div>
            ) : (
              <a className="sds-button sds-button--green sds-deals-hero__browse" href="#current-offers">
                Browse current offers <ArrowDownRight size={16} aria-hidden="true" />
              </a>
            )}
          </div>
          <div className="sds-deals-hero__visual" aria-hidden="true">
            <div className="sds-deals-orbit sds-deals-orbit--outer" />
            <div className="sds-deals-orbit sds-deals-orbit--inner" />
            <div className="sds-deals-hero__visual-card">
              <span className="sds-deals-hero__visual-kicker">SPENFEL / SERVICE OFFERS</span>
              <span className="sds-deals-hero__visual-mark">S<span>.</span></span>
              <span className="sds-deals-hero__visual-rule" />
              <strong>{featuredPromotion ? offerLabel(featuredPromotion) : 'Built for what comes next'}</strong>
              <span className="sds-deals-hero__visual-footer">Technology with practical impact</span>
            </div>
            <span className="sds-deals-hero__visual-accent sds-deals-hero__visual-accent--one" />
            <span className="sds-deals-hero__visual-accent sds-deals-hero__visual-accent--two" />
            <span className="sds-deals-hero__visual-dot-grid" />
          </div>
        </div>
      </section>

      <section className="sds-deals-list sds-section" id="current-offers" aria-labelledby="sds-deals-list-title">
        <div className="sds-container">
          <div className="sds-section-heading sds-section-heading--split sds-deals-list__heading">
            <div>
              <p className="sds-eyebrow sds-eyebrow--dark">CURRENTLY AVAILABLE</p>
              <h2 id="sds-deals-list-title">Offers on selected<br /><em>services.</em></h2>
            </div>
            <p>Open an offer to calculate its discount against your agreed service quote, then submit your Mobile Money reference for manual verification.</p>
          </div>

          {isLoading && (
            <div className="sds-deals-state" role="status">
              <span className="sds-deals-state__spinner" aria-hidden="true" />
              <strong>Loading current offers</strong>
              <p>Checking which service promotions are available now.</p>
            </div>
          )}

          {!isLoading && hasError && (
            <div className="sds-deals-state sds-deals-state--error" role="alert">
              <strong>Offers are temporarily unavailable</strong>
              <p>We could not load promotions right now. Please check back shortly or contact our team about a service.</p>
              {servicesError && <span className="sds-deals-state__detail">Service information is also using the built-in catalogue.</span>}
            </div>
          )}

          {!isLoading && !hasError && activePromotions.length === 0 && (
            <div className="sds-deals-state sds-deals-state--empty">
              <span className="sds-deals-state__symbol" aria-hidden="true">01</span>
              <div>
                <strong>No current offers</strong>
                <p>There are no active service promotions at the moment. Browse our services or get in touch to discuss your project.</p>
              </div>
              <Link to="/#services" className="sds-button sds-button--green">Explore services <ArrowUpRight size={16} aria-hidden="true" /></Link>
            </div>
          )}

          {!isLoading && !hasError && additionalPromotions.length > 0 && (
            <div className="sds-deals-grid">
              {additionalPromotions.map(renderOfferCard)}
            </div>
          )}
        </div>
      </section>
    </div>
  );
}
