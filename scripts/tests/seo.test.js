import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_SEO,
  absoluteUrl,
  formatSeoTitle,
  getBlogSeo,
  getCorporateSeo,
  getCourseSeo,
  getStaticSeo,
  normalizeSiteUrl,
} from '../../src/seo/seoContent.js';
import { getPublicSeoRoutes } from '../seoRoutes.mjs';

const site = 'https://example.test';

test('normalizes site URL and builds absolute canonical URLs', () => {
  assert.equal(normalizeSiteUrl(`${site}///`), site);
  assert.equal(absoluteUrl(site, '/skills-lab/courses/ai'), `${site}/skills-lab/courses/ai`);
  assert.equal(absoluteUrl(`${site}/`, '/'), `${site}/`);
});

test('formats titles without duplicating the brand', () => {
  assert.equal(formatSeoTitle(''), DEFAULT_SEO.title);
  assert.equal(formatSeoTitle('Blog & Insights'), 'Blog & Insights | SpenFel Digital Systems');
  assert.equal(formatSeoTitle(DEFAULT_SEO.title), DEFAULT_SEO.title);
});

test('maps static and corporate routes to SEO metadata', () => {
  const home = getStaticSeo('/', site);
  assert.equal(home.path, '/');
  assert.equal(home.jsonLd.length, 2);
  assert.equal(home.jsonLd[0]['@type'], 'Organization');
  assert.equal(getCorporateSeo('skills-lab', site).path, '/skills-lab');
  assert.equal(getCorporateSeo('course-detail', site), null);
});

test('builds course metadata with Course and BreadcrumbList schema', () => {
  const seo = getCourseSeo({
    id: 'ai',
    slug: 'artificial-intelligence-automation',
    title: 'Artificial Intelligence & Automation',
    shortDescription: 'Learn practical AI automation.',
    targetAudience: ['Professionals'],
  }, site);
  assert.equal(seo.path, '/skills-lab/courses/artificial-intelligence-automation');
  assert.equal(seo.jsonLd[0]['@type'], 'Course');
  assert.equal(seo.jsonLd[0].provider.name, 'SpenFel Digital Systems');
  assert.equal(seo.jsonLd[1]['@type'], 'BreadcrumbList');
});

test('builds blog metadata and replaces placeholder images', () => {
  const seo = getBlogSeo({
    slug: 'iot-guide',
    title: 'IoT Guide',
    excerpt: 'Getting started with IoT.',
    author: 'Felix Kumafutsa',
    publishedAt: '2024-01-15T10:00:00Z',
    featuredImage: '/api/placeholder/800/400',
    tags: ['IoT'],
  }, site);
  assert.equal(seo.type, 'article');
  assert.equal(seo.path, '/portfolio/blog/iot-guide');
  assert.match(seo.jsonLd[0].image, /Hero%20Banner1\.png/);
  assert.equal(seo.jsonLd[0].author.name, 'Felix Kumafutsa');
});

test('public SEO routes exclude draft or untitled content', () => {
  const paths = getPublicSeoRoutes().map((route) => route.path);
  assert.ok(paths.includes('/'));
  assert.ok(paths.includes('/skills-lab'));
  assert.ok(paths.includes('/skills-lab/courses/professional-office-and-digital-productivity'));
  assert.ok(paths.includes('/portfolio/blog/getting-started-with-iot-development'));
  assert.ok(!paths.includes('/admin'));
  assert.ok(!paths.some((item) => item === '/portfolio/blog/undefined'));
});
