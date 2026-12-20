export const DEFAULT_SITE_URL = 'https://spenfel-digital-systems.vercel.app';

export const DEFAULT_IMAGE = '/portfolio/images/projects/SpenFel Digital Systems Hero Banner1.png';
export const LOGO_IMAGE = '/portfolio/images/projects/SpenFel Digital Systems Logo.png';
export const STEM_IMAGE = '/portfolio/images/projects/SpenFel Technical Skills Lab.png';

export const DEFAULT_SEO = {
  title: 'SpenFel Digital Systems | Digital Solutions, STEM & Robotics Academy | Malawi',
  description: 'SpenFel Digital Systems designs intelligent software, IoT systems, and delivers SpenFel STEM & Robotics Academy—bringing practical coding, robotics, and AI education to schools and institutions across Malawi.',
  image: DEFAULT_IMAGE,
};

export function normalizeSiteUrl(value = DEFAULT_SITE_URL) {
  const raw = String(value || DEFAULT_SITE_URL).trim();
  return raw.replace(/\/+$/, '') || DEFAULT_SITE_URL;
}

export function absoluteUrl(siteUrl, path = '/') {
  const base = normalizeSiteUrl(siteUrl);
  const cleanPath = String(path || '/').replace(/^\/+/, '');
  return encodeURI(`${base}/${cleanPath}`);
}

export function formatSeoTitle(title) {
  const clean = String(title || '').trim();
  if (!clean) return DEFAULT_SEO.title;
  if (/spenfel/i.test(clean)) return clean;
  return `${clean} | SpenFel Digital Systems`;
}

function organizationSchema(siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: 'SpenFel Digital Systems',
    url: absoluteUrl(siteUrl, '/'),
    logo: absoluteUrl(siteUrl, LOGO_IMAGE),
    description: DEFAULT_SEO.description,
  };
}

function webSiteSchema(siteUrl) {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: 'SpenFel Digital Systems',
    url: absoluteUrl(siteUrl, '/'),
    inLanguage: 'en',
    publisher: organizationSchema(siteUrl),
  };
}

function breadcrumbSchema(siteUrl, crumbs) {
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: crumbs.map((crumb, index) => ({
      '@type': 'ListItem',
      position: index + 1,
      name: crumb.name,
      item: absoluteUrl(siteUrl, crumb.path || '/'),
    })),
  };
}

export const STATIC_ROUTES = [
  {
    path: '/',
    title: DEFAULT_SEO.title,
    description: DEFAULT_SEO.description,
    image: DEFAULT_IMAGE,
    priority: '1.0',
    changefreq: 'weekly',
    jsonLd: (siteUrl) => [organizationSchema(siteUrl), webSiteSchema(siteUrl)],
  },
  {
    path: '/stem-robotics-education',
    title: 'STEM & Robotics Education in Malawi',
    description: 'Practical STEM, coding, robotics, and AI education for schools and institutions in Malawi, delivered by SpenFel Digital Systems.',
    image: STEM_IMAGE,
    priority: '0.9',
    changefreq: 'monthly',
  },
  {
    path: '/skills-lab',
    title: 'Digital Skills Lab | Professional Training in Malawi',
    description: 'Explore professional digital skills courses in AI, data analytics, software development, cybersecurity, GIS, and workplace productivity at SpenFel Digital Skills Lab.',
    image: DEFAULT_IMAGE,
    priority: '0.9',
    changefreq: 'weekly',
  },
  {
    path: '/portfolio',
    title: 'Portfolio | Felix Kumafutsa',
    description: 'Selected software, IoT, robotics, and digital education projects by Felix Kumafutsa and SpenFel Digital Systems.',
    image: DEFAULT_IMAGE,
    priority: '0.6',
    changefreq: 'monthly',
  },
  {
    path: '/portfolio/blog',
    title: 'Blog & Insights',
    description: 'Practical articles on IoT development, software engineering, React, APIs, robotics, and digital skills from the SpenFel team.',
    image: DEFAULT_IMAGE,
    priority: '0.6',
    changefreq: 'weekly',
    jsonLd: (siteUrl) => [breadcrumbSchema(siteUrl, [{ name: 'Home', path: '/' }, { name: 'Blog', path: '/portfolio/blog' }])],
  },
];

export function getStaticSeo(path, siteUrl) {
  const route = STATIC_ROUTES.find((item) => item.path === path);
  if (!route) return null;
  return {
    title: route.title,
    description: route.description,
    image: route.image,
    path: route.path,
    type: 'website',
    jsonLd: typeof route.jsonLd === 'function' ? route.jsonLd(siteUrl) : [],
  };
}

export function getCorporateSeo(page, siteUrl) {
  const routeMap = {
    home: '/',
    stem: '/stem-robotics-education',
    'skills-lab': '/skills-lab',
    training: '/skills-lab',
  };
  const path = routeMap[page];
  return path ? getStaticSeo(path, siteUrl) : null;
}

export function getCourseSeo(course, siteUrl) {
  if (!course?.slug) return null;
  const path = `/skills-lab/courses/${course.slug}`;
  const description = String(course.shortDescription || course.fullDescription || '').slice(0, 300);
  return {
    title: course.title || 'Course Details',
    description: description || DEFAULT_SEO.description,
    image: course.image || course.coverImage || DEFAULT_IMAGE,
    path,
    type: 'website',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'Course',
        name: course.title || 'Course',
        description,
        url: absoluteUrl(siteUrl, path),
        courseCode: course.id || course.slug,
        inLanguage: 'en',
        provider: organizationSchema(siteUrl),
        audience: (Array.isArray(course.targetAudience) ? course.targetAudience : []).map((name) => ({
          '@type': 'Audience',
          audienceType: name,
        })),
      },
      breadcrumbSchema(siteUrl, [
        { name: 'Home', path: '/' },
        { name: 'Skills Lab', path: '/skills-lab' },
        { name: course.title || 'Course', path },
      ]),
    ],
  };
}

export function getBlogSeo(post, siteUrl) {
  if (!post?.slug) return null;
  const path = `/portfolio/blog/${post.slug}`;
  const placeholderImage = !post.featuredImage || /placeholder/i.test(post.featuredImage);
  const image = placeholderImage ? DEFAULT_IMAGE : post.featuredImage;
  return {
    title: post.title || 'Blog Post',
    description: String(post.excerpt || '').slice(0, 300) || DEFAULT_SEO.description,
    image,
    path,
    type: 'article',
    publishedTime: post.publishedAt || '',
    modifiedTime: post.updatedAt || post.publishedAt || '',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'BlogPosting',
        headline: post.title || 'Blog Post',
        description: post.excerpt || '',
        datePublished: post.publishedAt || undefined,
        dateModified: post.updatedAt || post.publishedAt || undefined,
        image: absoluteUrl(siteUrl, image),
        url: absoluteUrl(siteUrl, path),
        author: post.author ? { '@type': 'Person', name: post.author } : undefined,
        publisher: organizationSchema(siteUrl),
        articleSection: post.category || undefined,
        keywords: Array.isArray(post.tags) ? post.tags.join(', ') : undefined,
        mainEntityOfPage: absoluteUrl(siteUrl, path),
      },
      breadcrumbSchema(siteUrl, [
        { name: 'Home', path: '/' },
        { name: 'Blog', path: '/portfolio/blog' },
        { name: post.title || 'Blog Post', path },
      ]),
    ],
  };
}
