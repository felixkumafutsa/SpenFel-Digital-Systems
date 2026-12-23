import React, { useState, useEffect, useRef, useCallback } from 'react';
import { BrowserRouter as Router, Routes, Route, useLocation, useNavigate, useParams, Navigate } from 'react-router-dom';
import { recordPageView } from './analytics';
import Seo, { SITE_URL } from './seo/Seo';
import { getCorporateSeo, getStaticSeo } from './seo/seoContent';
import Hero from './components/Hero';
import About from './components/About';
import Services from './components/Services';
import TrainingPage from './components/TrainingPage';
import CourseDetailPage from './components/CourseDetailPage';
import StemRoboticsPage from './components/StemRoboticsPage';
import PartnershipsPage from './components/PartnershipsPage';
import Portfolio from './components/Portfolio';
import Contact, { FloatingWhatsApp } from './components/Contact';
import Footer from './components/Footer';
import Navigation from './components/Navigation';
import RegistrationModal from './components/RegistrationModal';
import Industries from './components/Industries';
import Approach from './components/Approach';
import Newsletter from './components/Newsletter';
import NewsletterModal from './components/NewsletterModal';
import DealsPage from './components/DealsPage';
import PromotionCouponModal from './components/PromotionCouponModal';
import NewsletterUnsubscribePage from './components/NewsletterUnsubscribePage';
import FeaturedPromotionBanner from './components/FeaturedPromotionBanner';
import AcademyPage from './components/AcademyPage';

// Portfolio imports
import PortfolioNav from './portfolio/components/Navigation';
import ProfileSheet from './portfolio/sections/ProfileSheet';
import PortfolioFooter from './portfolio/components/Footer';
import Blog from './portfolio/sections/Blog';
import BlogPost from './portfolio/components/BlogPost';
import AdminApp from './admin/AdminApp';

function AnalyticsTracker() {
  const { pathname } = useLocation();

  useEffect(() => {
    const timer = window.setTimeout(() => recordPageView(pathname), 0);
    return () => window.clearTimeout(timer);
  }, [pathname]);

  return null;
}

function AdminShortcut() {
  const navigate = useNavigate();

  useEffect(() => {
    const handleShortcut = (event) => {
      const target = event.target;
      const isEditing = target instanceof HTMLElement && (
        target.isContentEditable || target.matches('input, textarea, select, [contenteditable="true"]')
      );
      if (isEditing || !event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || event.key.toLowerCase() !== 'a') return;
      event.preventDefault();
      navigate('/admin');
    };

    window.addEventListener('keydown', handleShortcut);
    return () => window.removeEventListener('keydown', handleShortcut);
  }, [navigate]);

  return null;
}

function CorporateSite({ page = 'home' }) {
  const { pathname, hash, search } = useLocation();
  const seo = getCorporateSeo(page, SITE_URL);
  const [activeModal, setActiveModal] = useState(null);
  const [dealRequest, setDealRequest] = useState({ serviceId: '', code: '' });
  const activeModalRef = useRef(activeModal);
  activeModalRef.current = activeModal;

  const handleGetStarted = useCallback(() => setActiveModal('project'), []);
  const handleNewsletterOpen = useCallback(() => setActiveModal('newsletter'), []);
  const handleDealOpen = useCallback((serviceId = '', code = '') => {
    setDealRequest({ serviceId, code });
    setActiveModal('deal');
  }, []);
  const handleModalClose = useCallback(() => setActiveModal(null), []);

  useEffect(() => {
    if (hash) {
      const element = document.getElementById(decodeURIComponent(hash.slice(1)));
      if (element) {
        const timer = setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth' });
        }, 70);
        return () => clearTimeout(timer);
      }
    } else {
      window.scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [pathname, hash]);

  useEffect(() => {
    if (page !== 'home') return;
    const params = new URLSearchParams(search);
    const serviceId = params.get('service') || '';
    const code = params.get('promo') || '';
    if (serviceId && code) {
      setDealRequest({ serviceId, code });
      setActiveModal('deal');
    }
  }, [page, search]);

  useEffect(() => {
    if (page !== 'home') return undefined;

    const timer = window.setTimeout(() => {
      if (activeModalRef.current === null) setActiveModal('newsletter');
    }, 120000);

    return () => window.clearTimeout(timer);
  }, [page]);

  return (
    <div className="sds-site">
      {seo && <Seo {...seo} />}
      {page === 'newsletter-unsubscribe' && <Seo title="Newsletter preferences" description="Manage newsletter preferences for SpenFel Digital Systems updates." path="/newsletter/unsubscribe" noindex />}
      <Navigation onGetStarted={handleGetStarted} />
      <RegistrationModal isOpen={activeModal === 'project'} onClose={handleModalClose} />
      {activeModal === 'deal' && <PromotionCouponModal
        isOpen={activeModal === 'deal'}
        onClose={handleModalClose}
        initialServiceId={dealRequest.serviceId}
        initialCode={dealRequest.code}
      />}
      <NewsletterModal isOpen={activeModal === 'newsletter'} onClose={handleModalClose} />
      <main>
        {page === 'newsletter-unsubscribe' ? (
          <NewsletterUnsubscribePage />
        ) : page === 'academy' ? (
          <AcademyPage />
        ) : page === 'stem' ? (
          <StemRoboticsPage />
        ) : page === 'course-detail' || page === 'stem-program-detail' ? (
          <CourseDetailPage programArea={page === 'stem-program-detail' ? 'stem-robotics' : 'digital-skills'} />
        ) : page === 'partnerships' ? (
          <PartnershipsPage />
        ) : page === 'training' || page === 'skills-lab' ? (
          <TrainingPage />
        ) : page === 'deals' ? (
          <DealsPage onApplyDeal={handleDealOpen} />
        ) : (
          <>
            <Hero onGetStarted={handleGetStarted} />
            <FeaturedPromotionBanner />
            <About />
            <Services />
            <Industries />
            <Portfolio />
            <Approach />
            <Contact />
            <Newsletter onSubscribe={handleNewsletterOpen} />
          </>
        )}
      </main>
      <Footer />
      <FloatingWhatsApp />
    </div>
  );
}

function PortfolioSite() {
  const location = useLocation();
  const isBlogRoute = /^\/portfolio\/blog(\/|$)/.test(location.pathname);
  const portfolioSeo = getStaticSeo('/portfolio', SITE_URL);

  useEffect(() => {
    if (/^\/portfolio\/?$/.test(location.pathname) && location.hash) {
      const element = document.getElementById(decodeURIComponent(location.hash.slice(1)));
      if (element) {
        setTimeout(() => {
          element.scrollIntoView({ behavior: 'smooth' });
        }, 100);
      }
    }
  }, [location]);

  if (/^\/portfolio\/?$/.test(location.pathname)) {
    return (
      <>
        {portfolioSeo && <Seo {...portfolioSeo} />}
        <ProfileSheet />
      </>
    );
  }

  return (
    <div className="min-h-screen bg-dark flex flex-col">
      {!isBlogRoute && portfolioSeo && <Seo {...portfolioSeo} />}
      <PortfolioNav />
      <main className="flex-grow">
        <Routes>
          <Route path="/blog" element={<Blog />} />
          <Route path="/blog/:slug" element={<BlogPost />} />
        </Routes>
      </main>
      <PortfolioFooter />
    </div>
  );
}

function CourseRedirect() {
  const { search, hash } = useLocation();
  return <Navigate to={`/academy/digital-skills${search}${hash}`} replace />;
}

function LegacyAcademyRedirect({ to }) {
  const { search, hash } = useLocation();
  return <Navigate to={`${to}${search}${hash}`} replace />;
}

function LegacyStemRedirect() {
  const { search, hash } = useLocation();
  const isPartnershipAnchor = hash === '#partnership-enquiry';
  const destination = isPartnershipAnchor ? '/partnerships' : '/academy/stem-robotics';
  return <Navigate to={`${destination}${search}${isPartnershipAnchor ? '' : hash}`} replace />;
}

function BlogRedirect() {
  const { slug } = useParams();
  return <Navigate to={slug ? `/portfolio/blog/${slug}` : '/portfolio/blog'} replace />;
}

function AdminRoute() {
  const { pathname } = useLocation();
  return (
    <>
      <Seo
        title="Admin workspace"
        description="Private administration area for SpenFel Digital Systems."
        path={pathname}
        noindex
      />
      <AdminApp />
    </>
  );
}

function App() {
  return (
    <Router>
      <AnalyticsTracker />
      <AdminShortcut />
      <Routes>
        <Route path="/" element={<CorporateSite page="home" />} />
        <Route path="/academy" element={<CorporateSite page="academy" />} />
        <Route path="/academy/stem-robotics" element={<CorporateSite page="stem" />} />
        <Route path="/academy/digital-skills" element={<CorporateSite page="skills-lab" />} />
        <Route path="/academy/digital-skills/courses/:slug" element={<CorporateSite page="course-detail" />} />
        <Route path="/academy/stem-robotics/programmes/:slug" element={<CorporateSite page="stem-program-detail" />} />
        <Route path="/stem-robotics-education" element={<LegacyStemRedirect />} />
        <Route path="/stem-robotics-academy" element={<LegacyStemRedirect />} />
        <Route path="/partnerships" element={<CorporateSite page="partnerships" />} />
        <Route path="/deals" element={<CorporateSite page="deals" />} />
        <Route path="/newsletter/unsubscribe" element={<CorporateSite page="newsletter-unsubscribe" />} />
        <Route path="/skills-lab" element={<LegacyAcademyRedirect to="/academy/digital-skills" />} />
        <Route path="/skills-lab/courses/:slug" element={<CourseRedirect />} />
        <Route path="/training" element={<LegacyAcademyRedirect to="/academy/digital-skills" />} />
        <Route path="/training/courses/:slug" element={<CourseRedirect />} />
        <Route path="/digital-skills-lab" element={<LegacyAcademyRedirect to="/academy/digital-skills" />} />
        <Route path="/blog" element={<Navigate to="/portfolio/blog" replace />} />
        <Route path="/blog/:slug" element={<BlogRedirect />} />
        <Route path="/portfolio/*" element={<PortfolioSite />} />
        <Route path="/admin/*" element={<AdminRoute />} />
      </Routes>
    </Router>
  );
}

export default App;
