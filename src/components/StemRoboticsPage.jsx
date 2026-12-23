import React, { useState } from 'react';
import {
  ArrowRight,
  ArrowUpRight,
  Bot,
  BrainCircuit,
  Building2,
  CheckCircle2,
  ChevronDown,
  Cpu,
  HeartHandshake,
  Lightbulb,
  CircuitBoard,
  Rocket,
  School,
  Sparkles,
  Sprout,
  Users,
  Palette,
} from 'lucide-react';
import useCardReveal from './useCardReveal';
import CourseCard from './CourseCard';
import CourseEnquiryModal from './CourseEnquiryModal';
import usePublishedPrograms from '../hooks/usePublishedPrograms';
import { LabHeroArtisticCanvas } from './StemIllustrations';

const stakeholderPartnerships = [
  {
    type: 'Private Schools',
    icon: School,
    headline: 'Turnkey STEM Department Without the Overhead',
    description: 'Private schools gain an immediate competitive advantage by offering cutting-edge robotics and coding. SpenFel provides trained instructors, structured curriculum, hardware kits, and student project supervision without requiring the school to build a department from scratch.',
    benefits: [
      'Ready-to-deploy curriculum aligned with international STEM frameworks',
      'All robotics kits, microcontrollers, and electronic components provided',
      'Termly student showcases and progress reporting for parents',
      'Enhances institutional prestige and STEM enrolment appeal',
    ],
    ctaText: 'Request a School Partnership Proposal',
  },
  {
    type: 'Education Authorities',
    icon: Building2,
    headline: 'Complementary Initiatives for National Digital Readiness',
    description: 'We welcome collaborative discussions with district education managers, inspectors, and education policy stakeholders on complementary STEM initiatives that strengthen computational thinking, teacher capacity, and practical science in schools.',
    benefits: [
      'Practical complement to secondary science and computer studies syllabi',
      'Capacity development workshops for school science & ICT educators',
      'Evidence-based methodologies for low-resource classroom innovation',
      'Support for district-level science competitions and exhibitions',
    ],
    ctaText: 'Discuss Education Partnerships',
  },
  {
    type: 'NGOs & Development Organisations',
    icon: HeartHandshake,
    headline: 'High-Impact Digital Inclusion & Youth Empowerment',
    description: 'SpenFel designs and delivers measurable technology interventions targeting digital literacy, girls in STEM, underserved communities, and youth livelihood readiness across Malawi.',
    benefits: [
      'Customized project design aligned with donor funding mandates',
      'Focus on digital inclusion, girls in STEM, and rural access',
      'Rigorous monitoring, attendance tracking, and competency evaluation',
      'Detailed quantitative and qualitative impact reports for stakeholders',
    ],
    ctaText: 'Explore NGO Partnerships',
  },
  {
    type: 'Corporate Organisations',
    icon: Lightbulb,
    headline: 'Meaningful CSR & Investing in Africa’s Tech Future',
    description: 'Partner with SpenFel to sponsor STEM equipment kits, fund holiday bootcamps for talented students, or host corporate innovation challenges that nurture Malawi’s next generation of engineers.',
    benefits: [
      'High-visibility CSR impact directly linked to technological education',
      'Brand alignment with youth innovation, AI, and digital readiness',
      'Opportunities for corporate staff mentorship and guest sessions',
      'Transparent reporting and tangible community outcomes',
    ],
    ctaText: 'Discuss Corporate Sponsorship',
  },
];

const programmeOutcomes = [
  {
    title: 'Critical Thinking & Analytical Logic',
    icon: BrainCircuit,
    description: 'Students break down ambiguous, complex problems into structured, computable steps.',
  },
  {
    title: 'Hands-On Engineering Design',
    icon: CircuitBoard,
    description: 'Moving beyond textbooks to understand circuits, schematics, power supplies, and mechanisms.',
  },
  {
    title: 'Professional Programming Habits',
    icon: Rocket,
    description: 'Gaining fluency in syntax, logic flow, modular functions, debugging, and clean code principles.',
  },
  {
    title: 'Collaborative Problem-Solving',
    icon: Users,
    description: 'Working in peer teams where different roles (coder, builder, documenter, tester) combine to ship projects.',
  },
  {
    title: 'Curiosity & Creative Confidence',
    icon: Palette,
    description: 'Demystifying technology so youth view everyday systems as things they can analyze, repair, and reinvent.',
  },
  {
    title: 'Innovation & Entrepreneurship Mindset',
    icon: Lightbulb,
    description: 'Encouraging learners to identify community challenges in Malawi and engineer practical digital solutions.',
  },
];

export default function StemRoboticsPage() {
  const revealRef = useCardReveal();
  const { status, records, error } = usePublishedPrograms('stem-robotics');
  const [activeEnquiry, setActiveEnquiry] = useState(null);
  const showcaseProjects = records.flatMap((program) => (
    Array.isArray(program.projects)
      ? program.projects.map((project, index) => ({
        ...project,
        key: `${program.id}-${index}`,
        programmeTitle: program.title,
      }))
      : []
  ));

  return (
    <div className="sds-stem-page sds-creative-mode" ref={revealRef}>
      {/* Top Creativity Ribbon */}
      <div className="sds-creative-ribbon" role="region" aria-label="Creativity Mode Indicator">
        <div className="sds-container sds-creative-ribbon__inner">
          <div className="sds-creative-ribbon__left">
            <span className="sds-creative-pulsar" aria-hidden="true" />
            <Sparkles size={14} className="sds-creative-ribbon__icon" aria-hidden="true" />
            <strong>CREATIVITY &amp; INNOVATION MODE ACTIVE</strong>
          </div>
          <span className="sds-creative-ribbon__right">
            SpenFel Academy • STEM &amp; Robotics
          </span>
        </div>
      </div>

      {/* Hero Section */}
      <section className="sds-stem-hero sds-creative-hero">
        <div className="sds-creative-hero__bg-grid" aria-hidden="true" />
        <div className="sds-container sds-stem-hero__inner">
          <div className="sds-stem-hero__copy" data-card-reveal>
            <div className="sds-stem-badge sds-stem-badge--creative">
              <span className="sds-stem-badge__dot sds-stem-badge__dot--pulse" aria-hidden="true" />
              <span>FLAGSHIP EDUCATION INITIATIVE</span>
            </div>
            <h1 className="sds-creative-hero__title">
              Empowering the Next Generation of <span className="sds-gradient-text">African Innovators.</span>
            </h1>
            <p className="sds-stem-hero__lead">
              We bring practical STEM education, coding, robotics and emerging technologies directly to schools and communities, helping young people develop the technical skills and creativity needed to shape the future.
            </p>
            <div className="sds-stem-hero__actions">
              <a href="/academy/digital-skills" className="sds-button sds-button--stem">
                Explore Digital Skills Lab <ArrowUpRight size={17} aria-hidden="true" />
              </a>
              <a href="#learning-pathways" className="sds-button sds-button--stem-outline">
                Explore Our Programmes <ArrowRight size={16} aria-hidden="true" />
              </a>
            </div>
            <div className="sds-stem-hero__meta sds-stem-hero__meta--creative">
              <div>
                <strong>{status === 'ready' ? records.length : '—'}</strong>
                <span>Published Programmes</span>
              </div>
              <div className="sds-stem-hero__divider" aria-hidden="true" />
              <div>
                <strong>Hands-On</strong>
                <span>Robotics, Coding, AI &amp; IoT</span>
              </div>
              <div className="sds-stem-hero__divider" aria-hidden="true" />
              <div>
                <strong>Turnkey</strong>
                <span>For Schools &amp; Institutions</span>
              </div>
            </div>
          </div>

          <div className="sds-stem-hero__visual" data-card-reveal aria-hidden="true">
            <LabHeroArtisticCanvas />
          </div>
        </div>
      </section>

      {/* Programme Introduction */}
      <section className="sds-stem-intro sds-section sds-creative-intro">
        <div className="sds-container">
          <div className="sds-section-heading sds-section-heading--split" data-card-reveal>
            <div>
              <p className="sds-eyebrow sds-eyebrow--creative">The Education Challenge</p>
              <h2>
                Beyond Technology Consumption.<br />
                <em className="sds-creative-em">Empowering Creators &amp; Builders.</em>
              </h2>
            </div>
            <p>
              Around the world and across Africa, young people interact with digital devices daily. Yet true digital empowerment requires shifting from simply consuming digital media to understanding how systems work and learning to engineer solutions that solve real community challenges.
            </p>
          </div>

          <div className="sds-stem-intro__grid">
            <details className="sds-stem-intro__card sds-creative-card sds-creative-card--amber" data-card-reveal>
              <summary className="sds-stem-intro__summary">
                <span className="sds-stem-intro__icon sds-cicon--amber"><Lightbulb size={22} /></span>
                <h3>Why Practical STEM Matters in Malawi</h3>
                <ChevronDown className="sds-stem-intro__toggle" size={19} aria-hidden="true" />
              </summary>
              <p>
                As digital transformation reshapes economies, foundational skills in programming, hardware, and automation provide learners with timeless problem-solving agility. Early STEM exposure builds critical analytical thinking applicable across all academic fields.
              </p>
            </details>

            <details className="sds-stem-intro__card sds-creative-card sds-creative-card--cyan" data-card-reveal>
              <summary className="sds-stem-intro__summary">
                <span className="sds-stem-intro__icon sds-cicon--cyan"><School size={22} /></span>
                <h3>How SpenFel Solves Institutional Gaps</h3>
                <ChevronDown className="sds-stem-intro__toggle" size={19} aria-hidden="true" />
              </summary>
              <p>
                Many forward-thinking private schools and institutions wish to introduce robotics and coding but encounter high hurdles: sourcing specialized hardware kits, finding vetted instructors, and structuring progressive curricula. SpenFel provides this as a reliable, fully managed partnership.
              </p>
            </details>

            <details className="sds-stem-intro__card sds-creative-card sds-creative-card--indigo" data-card-reveal>
              <summary className="sds-stem-intro__summary">
                <span className="sds-stem-intro__icon sds-cicon--indigo"><Cpu size={22} /></span>
                <h3>Grounding Innovation in Local Relevance</h3>
                <ChevronDown className="sds-stem-intro__toggle" size={19} aria-hidden="true" />
              </summary>
              <p>
                Our projects are grounded in local needs. Learners build smart irrigation prototypes for Malawian agriculture, automated environmental sensors for climate awareness, and security mechanisms that solve tangible problems.
              </p>
            </details>
          </div>
        </div>
      </section>
      {/* Published STEM & Robotics Programmes */}
      <section id="learning-pathways" className="sds-stem-pathways sds-section sds-creative-pathways">
        <div className="sds-container">
          <div className="sds-section-heading" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--creative">Current Catalogue</p>
            <h2>Published <em className="sds-creative-em">STEM &amp; Robotics Programmes.</em></h2>
            <p>Programme details are maintained by SpenFel Academy administrators. Only published programmes appear here.</p>
          </div>

          {status === 'loading' && <p className="sds-training-state" role="status">Loading published programmes…</p>}
          {status === 'error' && <div className="sds-catalogue-empty" role="alert"><h3>Programmes unavailable</h3><p>{error}</p></div>}
          {status === 'empty' && <div className="sds-catalogue-empty" role="status"><h3>No published programmes yet</h3><p>Contact SpenFel to discuss upcoming STEM and Robotics opportunities.</p><a href="/#contact" className="sds-button sds-button--stem">Contact SpenFel <ArrowUpRight size={16} /></a></div>}
          {status === 'ready' && (
            <div className="sds-courses-grid">
              {records.map((program) => <CourseCard key={program.id} course={program} programArea="stem-robotics" onEnquire={setActiveEnquiry} />)}
            </div>
          )}
        </div>
      </section>
      {/* Administrator-managed project showcase */}
      <section className="sds-stem-showcase sds-section sds-creative-showcase">
        <div className="sds-container">
          <div className="sds-section-heading sds-section-heading--split" data-card-reveal>
            <div>
              <p className="sds-eyebrow sds-eyebrow--creative">Project-Based Learning</p>
              <h2>
                Prototypes &amp; Projects <em className="sds-creative-em">Learners Build.</em>
              </h2>
            </div>
            <p>
              Explore project examples attached to currently published STEM &amp; Robotics programmes.
            </p>
          </div>

          {status === 'loading' && <p className="sds-training-state" role="status">Loading project examples…</p>}
          {status === 'error' && <div className="sds-catalogue-empty" role="alert"><h3>Project examples unavailable</h3><p>{error}</p></div>}
          {status === 'empty' && <div className="sds-catalogue-empty" role="status"><h3>Project examples are being prepared</h3><p>Published projects will appear here with their STEM &amp; Robotics programmes.</p></div>}
          {status === 'ready' && showcaseProjects.length === 0 && <div className="sds-catalogue-empty" role="status"><h3>Project examples are being prepared</h3><p>Published projects will appear here with their STEM &amp; Robotics programmes.</p></div>}
          {status === 'ready' && showcaseProjects.length > 0 && (
            <div className="sds-stem-showcase__grid">
              {showcaseProjects.map((project) => (
                <article className="sds-stem-project-card sds-cproject-card" key={project.key} data-card-reveal>
                  <div className="sds-cproject-card__art-container">
                    {project.imageUrl
                      ? <img className="sds-cproject-card__image" src={project.imageUrl} alt={`${project.title} project`} loading="lazy" />
                      : <CircuitBoard size={52} className="sds-cproject-card__placeholder" aria-hidden="true" />}
                  </div>
                  <div className="sds-cproject-card__body">
                    <div className="sds-stem-project-card__top">
                      <span className="sds-stem-project-card__cat">{project.category || 'STEM & Robotics'}</span>
                      <CircuitBoard size={20} className="sds-cproject-icon" aria-hidden="true" />
                    </div>
                    <h3>{project.title}</h3>
                    {project.description && <p>{project.description}</p>}
                    {project.technologies?.length > 0 && (
                      <div className="sds-stem-project-card__tech">
                        {project.technologies.map((technology, index) => <span key={`${project.key}-${index}`} className="sds-stem-chip">{technology}</span>)}
                      </div>
                    )}
                    <p className="sds-cproject-card__programme">Programme: {project.programmeTitle}</p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Institutional Partnership Stakeholder Section */}
      <section className="sds-stem-stakeholders sds-section sds-creative-stakeholders">
        <div className="sds-container">
          <div className="sds-section-heading" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--creative">Collaborate With SpenFel</p>
            <h2>
              Tailored Collaboration for <em className="sds-creative-em">Every Stakeholder.</em>
            </h2>
            <p>
              Discover how SpenFel structures partnerships with private institutions, public authorities, non-profits, and corporate sponsors.
            </p>
          </div>

          <div className="sds-stem-stakeholders__grid">
            {stakeholderPartnerships.map((item) => {
              const Icon = item.icon;
              return (
                <details className="sds-stem-stakeholder sds-cstakeholder" key={item.type} data-card-reveal>
                  <summary className="sds-stem-stakeholder__banner sds-cstakeholder__banner">
                    <div className="sds-stem-stakeholder__icon-box sds-cstakeholder__icon-box">
                      <Icon size={24} aria-hidden="true" />
                    </div>
                    <div>
                      <span className="sds-stem-stakeholder__label">PARTNER PROFILE</span>
                      <h3>{item.type}</h3>
                    </div>
                    <ChevronDown className="sds-stem-stakeholder__toggle" size={20} aria-hidden="true" />
                  </summary>

                  <div className="sds-stem-stakeholder__content">
                    <h4>{item.headline}</h4>
                    <p>{item.description}</p>

                    <div className="sds-stem-stakeholder__benefits">
                      <h5>Strategic Value to Your Institution:</h5>
                      <ul>
                        {item.benefits.map((b) => (
                          <li key={b}>
                            <CheckCircle2 size={16} aria-hidden="true" />
                            <span>{b}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <a
                      href="/#contact"
                      className="sds-button sds-button--stem-outline sds-stem-stakeholder__btn"
                    >
                      {item.ctaText} <ArrowUpRight size={16} aria-hidden="true" />
                    </a>
                  </div>
                </details>
              );
            })}
          </div>
        </div>
      </section>

      {/* Programme Outcomes */}
      <section className="sds-stem-outcomes sds-section sds-creative-outcomes">
        <div className="sds-container">
          <div className="sds-section-heading" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--creative">Measurable Growth</p>
            <h2>
              Core Competencies Developed in <em className="sds-creative-em">Every Student.</em>
            </h2>
            <p>
              Our educational framework balances technical mastery with cognitive and collaborative problem-solving skills that serve learners for life.
            </p>
          </div>

          <div className="sds-stem-outcomes__grid">
            {programmeOutcomes.map((outcome, idx) => {
              const Icon = outcome.icon;
              return (
                <div className="sds-stem-outcome sds-coutcome-card" key={outcome.title} data-card-reveal>
                  <div className="sds-coutcome-header">
                    <span className="sds-stem-outcome__index">0{idx + 1}</span>
                    <Icon size={18} className="sds-coutcome-icon" aria-hidden="true" />
                  </div>
                  <h3>{outcome.title}</h3>
                  <p>{outcome.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Call to Action Section */}
      <section id="stem-cta" className="sds-stem-cta-section sds-section sds-creative-cta">
        <div className="sds-container">
          <div className="sds-stem-cta-header" data-card-reveal>
            <p className="sds-eyebrow sds-eyebrow--creative">Start the Conversation</p>
            <h2>Bring STEM, Robotics and Innovation to <em className="sds-creative-em">Your Institution.</em></h2>
            <p>
              Whether you are a private school head seeking a flagship robotics club, an education official discussing district collaboration, or an NGO planning a funded digital inclusion project, we invite you to connect directly with our leadership team.
            </p>
            <div className="sds-stem-cta-actions" style={{ display: 'flex', gap: '14px', justifyContent: 'center', marginTop: '28px', flexWrap: 'wrap' }}>
              <a href="/#contact" className="sds-button sds-button--stem">
                Contact SpenFel Team <ArrowRight size={16} aria-hidden="true" />
              </a>
              <a href="/academy" className="sds-button sds-button--stem-outline">
                Visit SpenFel Academy <ArrowUpRight size={16} aria-hidden="true" />
              </a>
            </div>
          </div>
        </div>
      </section>
      {activeEnquiry && <CourseEnquiryModal course={activeEnquiry} isOpen onClose={() => setActiveEnquiry(null)} />}
    </div>
  );
}
