import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { loadEnv, preview } from 'vite';
import { getPublicSeoRoutes, resolveFirebaseProjectId } from './seoRoutes.mjs';
import { DEFAULT_SITE_URL, normalizeSiteUrl } from '../src/seo/seoContent.js';

const env = loadEnv('production', process.cwd(), 'VITE_');
const siteUrl = normalizeSiteUrl(env.VITE_SITE_URL || process.env.VITE_SITE_URL || DEFAULT_SITE_URL);
const projectId = await resolveFirebaseProjectId(env.VITE_FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID || '');
const routes = await getPublicSeoRoutes({ projectId });
const port = Number(process.env.PRERENDER_PORT || 4178);
const baseUrl = `http://127.0.0.1:${port}`;
const distDir = path.resolve(process.cwd(), 'dist');
const configuredChromePath = process.env.CHROME_PATH;

function findChrome() {
  const candidates = [
    configuredChromePath,
    '/usr/bin/google-chrome',
    '/usr/bin/google-chrome-stable',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
  ].filter(Boolean);
  return candidates.find((candidate) => existsSync(candidate)) || '';
}

async function launchBrowser() {
  const puppeteer = await import('puppeteer-core');
  const chromePath = findChrome();
  if (!chromePath) {
    throw new Error('No Chrome/Chromium binary found. Set CHROME_PATH to a Chrome/Chromium executable.');
  }

  return puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: ['--no-sandbox', '--disable-dev-shm-usage', '--disable-gpu'],
  });
}

const server = await preview({
  preview: { host: '127.0.0.1', port, strictPort: true },
});

let browser;
const failures = [];

try {
  browser = await launchBrowser();

  for (const route of routes) {
    const expectedCanonical = `${siteUrl}${route.path}`;
    const page = await browser.newPage();
    try {
      await page.goto(`${baseUrl}${route.path}`, { waitUntil: 'domcontentloaded', timeout: 30000 });
      await page.waitForFunction(
        (canonical) => document.querySelector('link[rel="canonical"]')?.getAttribute('href') === canonical,
        { timeout: 15000 },
        expectedCanonical,
      );
      await page.waitForFunction(
        () => Boolean(document.querySelector('#root')?.children.length),
        { timeout: 15000 },
      );
      // Allow route-specific data effects to settle before capturing HTML.
      await new Promise((resolve) => setTimeout(resolve, 1200));

      const html = await page.content();
      const outputPath = route.path === '/'
        ? path.join(distDir, 'index.html')
        : path.join(distDir, `${route.path.replace(/^\/+/, '')}/index.html`);
      await mkdir(path.dirname(outputPath), { recursive: true });
      await writeFile(outputPath, html, 'utf8');
      console.log(`Prerendered ${route.path}`);
    } catch (error) {
      failures.push(`${route.path}: ${error?.message || error}`);
    } finally {
      await page.close();
    }
  }
} finally {
  if (browser) await browser.close();
  await new Promise((resolve) => server.httpServer.close(resolve));
}

if (failures.length) {
  console.error('Prerender failures:\n' + failures.join('\n'));
  process.exitCode = 1;
} else {
  console.log('Prerender complete.');
}
