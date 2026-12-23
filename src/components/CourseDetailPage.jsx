import React, { useEffect, useState } from 'react';
import { useLocation, useParams } from 'react-router-dom';
import { doc, onSnapshot } from 'firebase/firestore';
import { ArrowLeft, ArrowRight, BookOpen, CalendarDays, Clock3, GraduationCap, MapPin, MessageCircle } from 'lucide-react';
import { db } from '../firebase';
import CourseEnquiryModal from './CourseEnquiryModal';
import useCardReveal from './useCardReveal';
import Seo, { SITE_URL } from '../seo/Seo';
import { getCourseSeo } from '../seo/seoContent';

const deliveryLabels = { in_person: 'In person', online: 'Online', hybrid: 'Hybrid' };

function formatDate(value) {
  if (!value) return '';
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
}

export default function CourseDetailPage({ programArea = 'digital-skills' }) {
  const { slug: programId } = useParams();
  const location = useLocation();
  const [program, setProgram] = useState(null);
  const [status, setStatus] = useState('loading');
  const [enquiryOpen, setEnquiryOpen] = useState(false);
  const revealRef = useCardReveal();

  useEffect(() => {
    if (!db || !programId) {
      setProgram(null);
      setStatus('not-found');
      return undefined;
    }

    setProgram(null);
    setStatus('loading');
    return onSnapshot(doc(db, 'trainingAnnouncements', programId), (snapshot) => {
      const data = snapshot.data();
      if (!snapshot.exists() || data?.published !== true || (data.programArea && data.programArea !== programArea)) {
        setProgram(null);
        setStatus('not-found');
        return;
      }
      setProgram({ ...data, id: snapshot.id, slug: snapshot.id });
      setStatus('ready');
    }, () => {
      setProgram(null);
      setStatus('not-found');
    });
  }, [programArea, programId]);

  if (status !== 'ready' || !program) {
    return (
      <div className="sds-site sds-skills-page sds-program-detail" style={{ minHeight: '70vh', padding: '120px 0 60px' }}>
        {status === 'not-found' && <Seo title="Programme unavailable" description="This programme is not currently published by SpenFel Academy." path={location.pathname} noindex />}
        <div className="sds-container sds-program-detail__state" role={status === 'not-found' ? 'status' : 'status'}>
          {status === 'loading' ? <><div className="sds-training-spin" /><p>Loading programme…</p></> : <><BookOpen size={42} aria-hidden="true" /><h1>Programme unavailable</h1><p>This programme may have been unpublished or removed.</p><a href={programArea === 'stem-robotics' ? '/academy/stem-robotics' : '/academy/digital-skills'} className="sds-button sds-button--skills"><ArrowLeft size={16} /> Return to {programArea === 'stem-robotics' ? 'STEM & Robotics' : 'Digital Skills'}</a></>}
        </div>
      </div>
    );
  }

  const courseSeo = getCourseSeo(program, SITE_URL, programArea);
  const startDate = formatDate(program.startDate);
  const endDate = formatDate(program.endDate);
  const dateRange = [startDate, endDate].filter(Boolean).join(' – ');
  const deliveryLabel = deliveryLabels[program.deliveryMode] || program.deliveryMode || 'Flexible';

  return (
    <div className="sds-site sds-skills-page sds-program-detail" ref={revealRef}>
      {courseSeo && <Seo {...courseSeo} />}
      <div className="sds-skills-ribbon" role="region" aria-label={programArea === 'stem-robotics' ? 'SpenFel Academy STEM and Robotics' : 'SpenFel Academy Digital Skills Lab'}>
        <div className="sds-container sds-skills-ribbon__inner"><div className="sds-skills-ribbon__left"><GraduationCap size={15} aria-hidden="true" /><strong>{programArea === 'stem-robotics' ? 'SPENFEL ACADEMY · STEM & ROBOTICS' : 'SPENFEL ACADEMY · DIGITAL SKILLS LAB'}</strong></div><span className="sds-skills-ribbon__right">Published programme</span></div>
      </div>
      <section className="sds-program-detail__hero">
        <div className="sds-container sds-program-detail__hero-inner">
          <div className="sds-program-detail__copy" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--skills">{programArea === 'stem-robotics' ? 'STEM & ROBOTICS PROGRAMME' : 'DIGITAL SKILLS PROGRAMME'}</p>
            <h1>{program.title}</h1>
            <div className="sds-program-detail__actions">
              <button type="button" className="sds-button sds-button--skills" onClick={() => setEnquiryOpen(true)}>Enquire about this programme <ArrowRight size={16} aria-hidden="true" /></button>
              <a href="https://wa.me/265997473256" target="_blank" rel="noopener noreferrer" className="sds-button sds-button--skills-outline"><MessageCircle size={15} aria-hidden="true" /> WhatsApp SpenFel</a>
            </div>
          </div>
          {program.imageUrl && <div className="sds-program-detail__image" data-card-reveal><img src={program.imageUrl} alt={`${program.title} programme cover`} /></div>}
        </div>
      </section>
      <section className="sds-section sds-program-detail__body">
        <div className="sds-container">
          <div className="sds-program-facts" aria-label="Programme information">
            {dateRange && <div><CalendarDays size={18} aria-hidden="true" /><span><small>Dates</small><strong>{dateRange}</strong></span></div>}
            {program.schedule && <div><Clock3 size={18} aria-hidden="true" /><span><small>Schedule</small><strong>{program.schedule}</strong></span></div>}
            {program.location && <div><MapPin size={18} aria-hidden="true" /><span><small>Location</small><strong>{program.location}</strong></span></div>}
            <div><BookOpen size={18} aria-hidden="true" /><span><small>Delivery</small><strong>{deliveryLabel}</strong></span></div>
            {program.fee && <div><GraduationCap size={18} aria-hidden="true" /><span><small>Fee</small><strong>{program.fee}</strong></span></div>}
          </div>
          {program.description && (
            <section className="sds-program-detail__overview" aria-labelledby="programme-overview-heading">
              <p className="sds-eyebrow sds-eyebrow--skills">PROGRAMME OVERVIEW</p>
              <h2 id="programme-overview-heading">What this programme covers</h2>
              <p>{program.description}</p>
            </section>
          )}
          <div className="sds-program-detail__enquiry" data-card-reveal>
            <div><p className="sds-eyebrow sds-eyebrow--skills">NEXT STEP</p><h2>Ask about availability and enrolment</h2><p>Send an enquiry to the SpenFel Academy team for current cohort and registration details.</p></div>
            <button type="button" className="sds-button sds-button--skills" onClick={() => setEnquiryOpen(true)}>Send an enquiry <ArrowRight size={16} aria-hidden="true" /></button>
          </div>
          <a href={programArea === 'stem-robotics' ? '/academy/stem-robotics' : '/academy/digital-skills'} className="sds-program-detail__back"><ArrowLeft size={15} aria-hidden="true" /> Back to all {programArea === 'stem-robotics' ? 'STEM & Robotics' : 'Digital Skills'} programmes</a>
        </div>
      </section>
      <CourseEnquiryModal course={program} isOpen={enquiryOpen} onClose={() => setEnquiryOpen(false)} />
    </div>
  );
}
