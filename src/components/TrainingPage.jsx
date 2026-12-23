import React, { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, BookOpen, Filter, Loader2, MessageCircle, RotateCcw, Search, X } from 'lucide-react';
import CourseCard from './CourseCard';
import CourseEnquiryModal from './CourseEnquiryModal';
import usePublishedPrograms from '../hooks/usePublishedPrograms';
import useCardReveal from './useCardReveal';

const deliveryOptions = [
  { value: 'all', label: 'All delivery formats' },
  { value: 'in_person', label: 'In person' },
  { value: 'online', label: 'Online' },
  { value: 'hybrid', label: 'Hybrid' },
];

export default function TrainingPage() {
  const { status, records, error } = usePublishedPrograms();
  const [search, setSearch] = useState('');
  const [deliveryMode, setDeliveryMode] = useState('all');
  const [activeEnquiry, setActiveEnquiry] = useState(null);
  const revealRef = useCardReveal();

  const filteredPrograms = useMemo(() => {
    const term = search.trim().toLowerCase();
    return records.filter((program) => {
      if (deliveryMode !== 'all' && program.deliveryMode !== deliveryMode) return false;
      if (!term) return true;
      return [program.title, program.description, program.schedule, program.location]
        .some((value) => String(value || '').toLowerCase().includes(term));
    });
  }, [deliveryMode, records, search]);

  const clearFilters = () => {
    setSearch('');
    setDeliveryMode('all');
  };

  return (
    <div className="sds-site sds-skills-page" ref={revealRef}>
      <div className="sds-skills-ribbon" role="region" aria-label="SpenFel Academy Digital Skills Lab">
        <div className="sds-container sds-skills-ribbon__inner">
          <div className="sds-skills-ribbon__left"><BookOpen size={15} aria-hidden="true" /><strong>SPENFEL ACADEMY · DIGITAL SKILLS LAB</strong></div>
          <span className="sds-skills-ribbon__right">Published courses · Practical learning · Individual and organisation enquiries</span>
        </div>
      </div>

      <section className="sds-training-hero sds-skills-hero">
        <div className="sds-container">
          <div className="sds-skills-badge"><span className="sds-skills-badge__dot" aria-hidden="true" /><span>SPENFEL ACADEMY · DIGITAL SKILLS</span></div>
          <h1>Build practical digital skills for the <span className="sds-skills-em">modern world.</span></h1>
          <p className="sds-skills-hero__lead">
            Browse currently published courses and programmes managed by the SpenFel Academy team. New and unpublished programmes stay off the public catalogue.
          </p>
          <div className="sds-training-hero__actions">
            <a href="#course-catalogue" className="sds-button sds-button--skills">View published programmes <ArrowRight size={16} aria-hidden="true" /></a>
            <a href="/academy" className="sds-button sds-button--skills-outline">About SpenFel Academy <ArrowUpRight size={15} aria-hidden="true" /></a>
            <a href="https://wa.me/265997473256?text=Hello%20SpenFel%20Academy%20Digital%20Skills%20Lab,%20I%20would%20like%20to%20enquire%20about%20your%20courses." target="_blank" rel="noopener noreferrer" className="sds-button sds-button--skills-ghost">
              <MessageCircle size={15} aria-hidden="true" /> Chat on WhatsApp
            </a>
          </div>
        </div>
      </section>

      <section id="course-catalogue" className="sds-catalogue-section sds-section" aria-labelledby="catalogue-heading">
        <div className="sds-container">
          <div className="sds-catalogue-header" data-card-reveal>
            <div>
              <p className="sds-eyebrow sds-eyebrow--skills">CURRENT CATALOGUE</p>
              <h2 id="catalogue-heading">Published Digital Skills Programmes</h2>
              <p className="sds-catalogue-header__sub">Programme details are managed by SpenFel administrators and shown here when published.</p>
            </div>
          </div>

          <div className="sds-catalogue-search-bar sds-programme-search" data-card-reveal>
            <div className="sds-search-input-wrap">
              <Search size={18} className="sds-search-icon" aria-hidden="true" />
              <input type="search" className="sds-search-input" placeholder="Search published programmes" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search published programmes" />
              {search && <button type="button" className="sds-search-clear" onClick={() => setSearch('')} aria-label="Clear search"><X size={16} /></button>}
            </div>
            <label className="sds-programme-delivery-filter">
              <Filter size={15} aria-hidden="true" />
              <span className="sr-only">Filter by delivery format</span>
              <select value={deliveryMode} onChange={(event) => setDeliveryMode(event.target.value)}>
                {deliveryOptions.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
              </select>
            </label>
            {(search || deliveryMode !== 'all') && <button type="button" className="sds-clear-all-text" onClick={clearFilters}><RotateCcw size={13} /> Clear filters</button>}
          </div>

          {status === 'loading' && <div className="sds-training-state" role="status"><Loader2 className="sds-training-spin" size={24} /><span>Loading published programmes…</span></div>}
          {status === 'error' && <div className="sds-catalogue-empty" role="alert"><BookOpen size={34} /><h3>Catalogue unavailable</h3><p>{error}</p></div>}
          {status === 'empty' && <div className="sds-catalogue-empty" role="status"><BookOpen size={42} /><h3>No published programmes yet</h3><p>Check back soon or contact SpenFel Academy to ask about upcoming Digital Skills training.</p><a href="/#contact" className="sds-button sds-button--skills-outline">Contact SpenFel <ArrowUpRight size={15} /></a></div>}
          {status === 'ready' && filteredPrograms.length === 0 && <div className="sds-catalogue-empty" role="status"><Search size={38} /><h3>No programmes match those filters</h3><p>Clear the search or choose another delivery format.</p><button type="button" className="sds-button sds-button--skills" onClick={clearFilters}>Clear filters</button></div>}
          {status === 'ready' && filteredPrograms.length > 0 && (
            <>
              <p className="sds-results-count">Showing <strong>{filteredPrograms.length}</strong> of {records.length} published programmes</p>
              <div className="sds-courses-grid">
                {filteredPrograms.map((program) => <CourseCard key={program.id} course={program} onEnquire={setActiveEnquiry} />)}
              </div>
            </>
          )}
        </div>
      </section>

      {activeEnquiry && <CourseEnquiryModal course={activeEnquiry} isOpen onClose={() => setActiveEnquiry(null)} />}
    </div>
  );
}
