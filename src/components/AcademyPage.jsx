import React from 'react';
import { ArrowRight, ArrowUpRight, BrainCircuit, Code2, GraduationCap, Users } from 'lucide-react';
import useCardReveal from './useCardReveal';

const pathways = [
  {
    title: 'STEM & Robotics',
    audience: 'Children, schools and community partners',
    icon: BrainCircuit,
    description: "An introduction to SpenFel's hands-on STEM, coding and robotics programmes for young learners and institutions.",
    topics: ['Coding and computational thinking', 'Robotics and electronics', 'School programmes and partnerships'],
    href: '/academy/stem-robotics',
    cta: 'Explore STEM & Robotics',
    theme: 'stem',
  },
  {
    title: 'Digital Skills Lab',
    audience: 'Students, professionals and organisations',
    icon: Code2,
    description: 'Practical digital courses that help people and teams build useful skills for work, business and the digital economy.',
    topics: ['Software development and IT', 'AI, data and digital productivity', 'Individual and institutional training'],
    href: '/academy/digital-skills',
    cta: 'Explore Digital Skills',
    theme: 'skills',
  },
];

export default function AcademyPage() {
  const revealRef = useCardReveal();

  return (
    <div className="sds-academy-page" ref={revealRef}>
      <section className="sds-academy-hero">
        <div className="sds-container sds-academy-hero__inner">
          <div className="sds-academy-hero__copy" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--academy"><span aria-hidden="true" /> SPENFEL ACADEMY · A LEARNING DIVISION OF SPENFEL DIGITAL SYSTEMS</p>
            <h1>Technology learning for <em>every stage.</em></h1>
            <p className="sds-academy-hero__lead">
              SpenFel Academy brings our STEM &amp; Robotics programmes and Digital Skills Lab together under one clear learning destination, with a pathway for young learners and another for people building practical digital skills.
            </p>
            <div className="sds-academy-hero__actions">
              <a className="sds-button sds-button--green" href="#academy-pathways">Explore learning pathways <ArrowRight size={16} aria-hidden="true" /></a>
              <a className="sds-button sds-button--outline" href="/#services">Explore Digital Solutions <ArrowUpRight size={15} aria-hidden="true" /></a>
            </div>
          </div>
          <div className="sds-academy-hero__mark" aria-hidden="true">
            <div className="sds-academy-hero__mark-icon"><GraduationCap size={34} /></div>
            <span>SPENFEL</span>
            <strong>LEARN<br />BUILD<br />GROW</strong>
            <div className="sds-academy-hero__mark-line" />
            <small>LEARNING &amp; INNOVATION</small>
          </div>
        </div>
      </section>

      <section id="academy-pathways" className="sds-academy-pathways sds-section" aria-labelledby="academy-pathways-title">
        <div className="sds-container">
          <div className="sds-section-heading" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--dark">Choose your pathway</p>
            <h2 id="academy-pathways-title">Two learning pathways. <em>One Academy.</em></h2>
            <p>Each pathway has its own audience and programme details, while sharing the SpenFel Academy identity.</p>
          </div>
          <div className="sds-academy-grid">
            {pathways.map(({ title, audience, icon: Icon, description, topics, href, cta, theme }) => (
              <article className={`sds-academy-card sds-academy-card--${theme}`} key={title} data-card-reveal>
                <div className="sds-academy-card__icon"><Icon size={23} aria-hidden="true" /></div>
                <p className="sds-academy-card__audience"><Users size={14} aria-hidden="true" /> {audience}</p>
                <h3>{title}</h3>
                <p className="sds-academy-card__description">{description}</p>
                <ul>{topics.map((topic) => <li key={topic}>{topic}</li>)}</ul>
                <a className="sds-academy-card__link" href={href}>{cta} <ArrowRight size={16} aria-hidden="true" /></a>
              </article>
            ))}
          </div>
          <aside className="sds-academy-external" aria-label="Separate technical learning platform">
            <div>
              <span>SEPARATE LEARNING PLATFORM</span>
              <h3>Technical Skills &amp; Innovations Lab</h3>
              <p>
                The separate Lab manages its own workshop-based technical training and programme catalogue for learners, instructors, lab technicians and administrators. Visit the platform for its current course list and registration details.
              </p>
            </div>
            <a href="https://iil-iota.vercel.app/" target="_blank" rel="noopener noreferrer">
              Open the Technical Skills &amp; Innovations Lab <ArrowUpRight size={15} aria-hidden="true" />
            </a>
          </aside>
        </div>
      </section>

      <section className="sds-academy-endorsement">
        <div className="sds-container sds-academy-endorsement__inner">
          <span className="sds-academy-endorsement__badge"><GraduationCap size={17} aria-hidden="true" /> SPENFEL DIGITAL SYSTEMS</span>
          <p>SpenFel Academy is part of SpenFel Digital Systems. Explore our software, systems and technology services for organisations.</p>
          <a href="/#services">View Digital Solutions <ArrowUpRight size={15} aria-hidden="true" /></a>
        </div>
      </section>
    </div>
  );
}
