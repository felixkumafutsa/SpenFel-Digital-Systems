import { useEffect } from 'react';
import {
  DEFAULT_IMAGE,
  DEFAULT_SEO,
  DEFAULT_SITE_URL,
  absoluteUrl,
  formatSeoTitle,
  normalizeSiteUrl,
} from './seoContent';

export const SITE_URL = normalizeSiteUrl(import.meta.env.VITE_SITE_URL || DEFAULT_SITE_URL);

function setMeta(attribute, key, content) {
  if (!content) return;
  let element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (!element) {
    element = document.createElement('meta');
    element.setAttribute(attribute, key);
    document.head.appendChild(element);
  }
  element.setAttribute('content', String(content));
}

function removeMeta(attribute, key) {
  const element = document.head.querySelector(`meta[${attribute}="${key}"]`);
  if (element) element.remove();
}

function setCanonical(href) {
  let element = document.head.querySelector('link[rel="canonical"]');
  if (!element) {
    element = document.createElement('link');
    element.setAttribute('rel', 'canonical');
    document.head.appendChild(element);
  }
  element.setAttribute('href', href);
}

function setJsonLd(items = []) {
  document.head.querySelectorAll('script[data-seo-jsonld]').forEach((node) => node.remove());
  items.filter(Boolean).forEach((item, index) => {
    const script = document.createElement('script');
    script.type = 'application/ld+json';
    script.setAttribute('data-seo-jsonld', String(index));
    script.textContent = JSON.stringify(item).replace(/</g, '\\u003c');
    document.head.appendChild(script);
  });
  return () => document.head.querySelectorAll('script[data-seo-jsonld]').forEach((node) => node.remove());
}

export default function Seo({
  title = '',
  description = '',
  path = '/',
  image = DEFAULT_IMAGE,
  type = 'website',
  noindex = false,
  publishedTime = '',
  modifiedTime = '',
  jsonLd = [],
}) {
  useEffect(() => {
    const pageTitle = formatSeoTitle(title);
    const pageDescription = String(description || DEFAULT_SEO.description);
    const pageUrl = absoluteUrl(SITE_URL, path);
    const pageImage = absoluteUrl(SITE_URL, image || DEFAULT_IMAGE);

    document.title = pageTitle;
    setMeta('name', 'description', pageDescription);
    setMeta('name', 'robots', noindex ? 'noindex, nofollow' : 'index, follow');
    setMeta('property', 'og:type', type);
    setMeta('property', 'og:site_name', 'SpenFel Digital Systems');
    setMeta('property', 'og:title', pageTitle);
    setMeta('property', 'og:description', pageDescription);
    setMeta('property', 'og:url', pageUrl);
    setMeta('property', 'og:image', pageImage);
    setMeta('name', 'twitter:card', 'summary_large_image');
    setMeta('name', 'twitter:title', pageTitle);
    setMeta('name', 'twitter:description', pageDescription);
    setMeta('name', 'twitter:image', pageImage);

    if (publishedTime) setMeta('property', 'article:published_time', publishedTime);
    else removeMeta('property', 'article:published_time');
    if (modifiedTime) setMeta('property', 'article:modified_time', modifiedTime);
    else removeMeta('property', 'article:modified_time');

    setCanonical(pageUrl);
    const cleanupJsonLd = setJsonLd(jsonLd);
    return cleanupJsonLd;
  }, [title, description, path, image, type, noindex, publishedTime, modifiedTime, jsonLd]);

  return null;
}
