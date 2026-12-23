import React, { useEffect, useMemo, useState } from 'react';
import { ArrowUpRight, Bot, ChevronDown, CloudCog, Code2, Cpu, GraduationCap, Tag, Workflow } from 'lucide-react';
import { collection, onSnapshot, query, where } from 'firebase/firestore';
import { Link } from 'react-router-dom';
import useCardReveal from './useCardReveal';
import usePublicCollection from '../hooks/usePublicCollection';
import { defaultServices } from '../data/siteContent';
import { db } from '../firebase';

const serviceIcons = { Bot, CloudCog, Code2, Cpu, GraduationCap, Workflow };

const Services = () => {
  const revealRef = useCardReveal();
  const { records: services, status } = usePublicCollection('services', defaultServices);
  const [promotions, setPromotions] = useState([]);
  const [now, setNow] = useState(() => Date.now());
  const contentNotice = status === 'error'
    ? 'Managed services could not be loaded. Showing built-in content; check Firebase connectivity and Firestore rules.'
    : status === 'empty'
      ? 'No managed services have been added yet. Showing built-in content until an administrator imports or adds services.'
      : null;

  useEffect(() => {
    if (!db) return undefined;
    return onSnapshot(query(collection(db, 'promotions'), where('published', '==', true)), (snapshot) => {
      setPromotions(snapshot.docs.map((item) => ({ ...item.data(), id: item.id })));
    }, () => setPromotions([]));
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => window.clearInterval(timer);
  }, []);

  const activePromotionsByService = useMemo(() => {
    const byService = new Map();
    promotions
      .filter((promotion) => {
        const start = promotion.startsAt?.toMillis?.() || 0;
        const end = promotion.endsAt?.toMillis?.() || 0;
        return start <= now && end > now;
      })
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
      .forEach((promotion) => {
        (promotion.serviceIds || []).forEach((serviceId) => {
          if (!byService.has(serviceId)) byService.set(serviceId, promotion);
        });
      });
    return byService;
  }, [now, promotions]);

  return (
  <section id="services" className="sds-services sds-section" ref={revealRef}>
    <div className="sds-container">
      <div className="sds-section-heading sds-section-heading--split">
        <div>
          <p className="sds-eyebrow sds-eyebrow--dark">What we do</p>
          <h2>Technology that moves<br /><em>businesses forward.</em></h2>
        </div>
        <p>From intelligent applications to connected infrastructure, we build digital systems that solve real-world problems.</p>
      </div>
      {contentNotice && <p className="sds-content-diagnostic" role="status">{contentNotice}</p>}
      <div className="sds-services__grid">
        {services.map(({ icon, id, slug, title, description, detail, capabilities = [] }, index) => {
          const Icon = serviceIcons[icon] || Code2;
          const serviceSlug = slug || id;
          const promotion = activePromotionsByService.get(id);
          return (
          <article className="sds-service" key={title} data-card-reveal>
            <div className="sds-service__top">
              <span className="sds-service__number">0{index + 1}</span>
              <Icon size={21} strokeWidth={1.7} aria-hidden="true" />
            </div>
            <h3>{title}</h3>
            {promotion && <Link className="sds-service__deal-badge" to={`/deals#offer-${promotion.id}`}><Tag size={13} aria-hidden="true" /> Offer available <ArrowUpRight size={13} aria-hidden="true" /></Link>}
            <p className="sds-service__description">{description}</p>
            <details className="sds-service__help" id={`service-detail-${serviceSlug}`}>
              <summary className="sds-service__link">
                Explore service <ChevronDown size={16} aria-hidden="true" />
              </summary>
              <div className="sds-service__help-content">
                <p className="sds-service__help-label">How we can help</p>
                <p className="sds-service__help-detail">{detail || description}</p>
                {capabilities.length > 0 && (
                  <ul className="sds-service__capabilities">
                    {capabilities.map((capability) => <li key={capability}>{capability}</li>)}
                  </ul>
                )}
              </div>
            </details>
          </article>
          );
        })}
      </div>
    </div>
  </section>
  );
};

export default Services;
