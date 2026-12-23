import React, { useEffect, useState } from 'react';
import { ArrowUpRight, Tag } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import { db } from '../firebase';

function dateMillis(value) {
  if (value?.toMillis) return value.toMillis();
  if (value instanceof Date) return value.getTime();
  return 0;
}

function amountLabel(promotion) {
  const value = Number(promotion.discountValue);
  if (promotion.discountType === 'percent' && Number.isFinite(value)) return `${value}% off`;
  if (promotion.discountType === 'fixed' && Number.isFinite(value)) return `MWK ${value.toLocaleString()} off`;
  return 'Special service offer';
}

export default function FeaturedPromotionBanner() {
  const [promotion, setPromotion] = useState(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (!db) return undefined;
    return onSnapshot(query(collection(db, 'promotions'), where('published', '==', true)), (snapshot) => {
      const active = snapshot.docs
        .map((item) => ({ ...item.data(), id: item.id }))
        .filter((record) => record.featured === true && dateMillis(record.startsAt) <= Date.now() && dateMillis(record.endsAt) > Date.now())
        .sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
      setPromotion(active[0] || null);
    }, () => setPromotion(null));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  if (!promotion || dateMillis(promotion.startsAt) > now || dateMillis(promotion.endsAt) <= now) return null;

  return (
    <aside className="sds-featured-promotion" aria-label="Featured service promotion">
      <div className="sds-container sds-featured-promotion__inner">
        <span className="sds-featured-promotion__label"><Tag size={15} aria-hidden="true" /> Featured offer</span>
        <div className="sds-featured-promotion__copy"><strong>{promotion.title}</strong><span>{amountLabel(promotion)}</span></div>
        <Link to={`/deals#offer-${promotion.id}`} className="sds-featured-promotion__link">View deal <ArrowUpRight size={15} aria-hidden="true" /></Link>
      </div>
    </aside>
  );
}
