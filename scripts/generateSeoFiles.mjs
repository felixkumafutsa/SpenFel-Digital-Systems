import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv } from 'vite';
import { getPublicSeoRoutes } from './seoRoutes.mjs';
import { DEFAULT_SITE_URL, normalizeSiteUrl } from '../src/seo/seoContent.js';

const env = loadEnv('production', process.cwd(), 'VITE_');
const siteUrl = normalizeSiteUrl(env.VITE_SITE_URL || process.env.VITE_SITE_URL || DEFAULT_SITE_URL);
const distDir = path.resolve(process.cwd(), 'dist');

function xmlEscape(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

const routes = getPublicSeoRoutes();
const today = new Date().toISOString().slice(0, 10);

const sitemap = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${routes.map((route) => `  <url>
    <loc>${xmlEscape(`${siteUrl}${route.path}`)}</loc>
    <lastmod>${xmlEscape(route.lastmod || today)}</lastmod>
    <changefreq>${xmlEscape(route.changefreq || 'monthly')}</changefreq>
    <priority>${xmlEscape(route.priority || '0.5')}</priority>
  </url>`).join('\n')}
</urlset>
`;

const robots = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /admin$

Sitemap: ${siteUrl}/sitemap.xml
`;

await mkdir(distDir, { recursive: true });
await Promise.all([
  writeFile(path.join(distDir, 'sitemap.xml'), sitemap, 'utf8'),
  writeFile(path.join(distDir, 'robots.txt'), robots, 'utf8'),
]);

console.log(`Generated sitemap.xml and robots.txt for ${siteUrl} (${routes.length} URLs).`);
