import React from 'react';
import { ArrowRight, MessageCircle } from 'lucide-react';

const deliveryLabels = {
  in_person: 'In person',
  online: 'Online',
  hybrid: 'Hybrid',
};

export default function CourseCard({ course, onEnquire, programArea = 'digital-skills' }) {
  const detailsPath = programArea === 'stem-robotics'
    ? `/academy/stem-robotics/programmes/${course.id}`
    : `/academy/digital-skills/courses/${course.id}`;
  const deliveryLabel = deliveryLabels[course.deliveryMode] || course.deliveryMode || 'Flexible';
  const cardSummary = String(course.summary || course.description || '').trim();
  const shortenedSummary = cardSummary.length > 190 ? `${cardSummary.slice(0, 187).trimEnd()}…` : cardSummary;

  return (
    <article className="sds-course-card sds-skills-card">
      {course.imageUrl && (
        <div className="sds-course-card__program-image">
          <img src={course.imageUrl} alt={course.title ? `${course.title} programme cover` : ''} loading="lazy" />
        </div>
      )}
      <div className="sds-course-card__body">
        <div className="sds-course-card__badges">
          <span className="sds-course-badge sds-course-badge--mode">{deliveryLabel}</span>
        </div>
        <h3 className="sds-course-card__title">
          <a href={detailsPath}>{course.title}</a>
        </h3>
        <p className="sds-course-card__description">{shortenedSummary}</p>
        <div className="sds-course-card__actions">
          <a href={detailsPath} className="sds-button sds-course-card__btn-view">
            Programme details <ArrowRight size={14} aria-hidden="true" />
          </a>
          <button type="button" className="sds-button sds-course-card__btn-enquire" onClick={() => onEnquire(course)}>
            <MessageCircle size={14} aria-hidden="true" /> Enquire
          </button>
        </div>
      </div>
    </article>
  );
}
