import { defaultCourses } from '../src/data/coursesData.js';
import { blogData } from '../src/portfolio/data/blogData.js';
import { STATIC_ROUTES } from '../src/seo/seoContent.js';

export function getPublicSeoRoutes() {
  const staticRoutes = STATIC_ROUTES.map(({ path, priority, changefreq }) => ({
    path,
    priority,
    changefreq,
    lastmod: '',
  }));

  const courseRoutes = defaultCourses
    .filter((course) => course.published !== false && course.slug)
    .map((course) => ({
      path: `/skills-lab/courses/${course.slug}`,
      priority: '0.7',
      changefreq: 'monthly',
      lastmod: '',
    }));

  const blogRoutes = (Array.isArray(blogData?.posts) ? blogData.posts : [])
    .filter((post) => post.status === 'published' && post.slug)
    .map((post) => ({
      path: `/portfolio/blog/${post.slug}`,
      priority: '0.6',
      changefreq: 'monthly',
      lastmod: String(post.updatedAt || post.publishedAt || '').slice(0, 10),
    }));

  return [...staticRoutes, ...courseRoutes, ...blogRoutes];
}
