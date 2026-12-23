import { readFile } from 'node:fs/promises';
import { blogData } from '../src/portfolio/data/blogData.js';
import { STATIC_ROUTES } from '../src/seo/seoContent.js';

export async function resolveFirebaseProjectId(configuredProjectId = '') {
  if (configuredProjectId) return configuredProjectId;
  try {
    const firebaseConfig = JSON.parse(await readFile(new URL('../.firebaserc', import.meta.url), 'utf8'));
    return firebaseConfig.projects?.default || '';
  } catch {
    return '';
  }
}

async function getPublishedProgrammeRoutes(projectId) {
  if (!projectId) return [];

  try {
    const endpoint = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(projectId)}/databases/(default)/documents:runQuery`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({
        structuredQuery: {
          from: [{ collectionId: 'trainingAnnouncements' }],
          where: {
            fieldFilter: {
              field: { fieldPath: 'published' },
              op: 'EQUAL',
              value: { booleanValue: true },
            },
          },
        },
      }),
    });
    if (!response.ok) throw new Error(`Firestore returned ${response.status}`);

    const rows = await response.json();
    return rows.flatMap((row) => {
      const document = row.document;
      if (!document?.name) return [];
      const id = document.name.split('/').pop();
      const programArea = document.fields?.programArea?.stringValue || 'digital-skills';
      const path = programArea === 'stem-robotics'
        ? `/academy/stem-robotics/programmes/${encodeURIComponent(id)}`
        : `/academy/digital-skills/courses/${encodeURIComponent(id)}`;
      return [{ path, priority: '0.7', changefreq: 'weekly', lastmod: '' }];
    });
  } catch (error) {
    console.warn(`Could not load published Academy programmes for the SEO sitemap: ${error?.message || error}`);
    return [];
  }
}

export async function getPublicSeoRoutes({ projectId = '' } = {}) {
  const staticRoutes = STATIC_ROUTES.map(({ path, priority, changefreq }) => ({
    path,
    priority,
    changefreq,
    lastmod: '',
  }));

  const programmeRoutes = await getPublishedProgrammeRoutes(projectId);

  const blogRoutes = (Array.isArray(blogData?.posts) ? blogData.posts : [])
    .filter((post) => post.status === 'published' && post.slug)
    .map((post) => ({
      path: `/portfolio/blog/${post.slug}`,
      priority: '0.6',
      changefreq: 'monthly',
      lastmod: String(post.updatedAt || post.publishedAt || '').slice(0, 10),
    }));

  return [...staticRoutes, ...programmeRoutes, ...blogRoutes];
}
