import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { RequestHandler } from 'express';
import { pageMetadata, routeComponents } from '../App';
import { faqData, serviceFaqData } from '../faqData';
import { isCrawlablePage, renderCrawlablePage } from './ssr';

const SITE_ORIGIN = 'https://iptone.co.za';
const SERVICE_AREAS = [
  { '@type': 'Country', name: 'South Africa' },
  { '@type': 'City', name: 'Pretoria' },
  { '@type': 'City', name: 'Johannesburg' },
  { '@type': 'City', name: 'Cape Town' },
  { '@type': 'City', name: 'Durban' },
  { '@type': 'City', name: 'Gqeberha' },
  { '@type': 'City', name: 'East London' },
  { '@type': 'City', name: 'George' },
  { '@type': 'City', name: 'Bloemfontein' },
  { '@type': 'City', name: 'Nelspruit' },
  { '@type': 'City', name: 'Polokwane' },
];
const PRIVATE_PATHS = new Set([
  '/admin',
  '/admin/profiles',
  '/admin/commissions',
  '/admin/affiliate-emails',
  '/admin/order-emails',
  '/admin/website-emails',
  '/admin/submissions',
  '/admin/smtp-settings',
  '/admin/keyword-explorer',
  '/admin/affiliate-dashboard',
  '/admin/affiliate-dashboard/profiles',
  '/admin/affiliate-dashboard/commissions',
  '/admin/affiliate-dashboard/affiliate-emails',
  '/admin/affiliate-dashboard/order-emails',
  '/admin/affiliate-dashboard/submissions',
  '/admin/affiliate-dashboard/smtp-settings',
  '/referral/dashboard',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/pbx-signup-confirmation',
]);
const SERVER_RENDERED_NOINDEX_PATHS = new Set(['/pbx-signup-confirmation']);
const REDIRECTS: Record<string, string> = {
  '/login': '/sign-in',
  '/register': '/sign-up',
  '/admin/affiliate-dashboard': '/admin',
  '/admin/affiliate-dashboard/profiles': '/admin/profiles',
  '/admin/affiliate-dashboard/commissions': '/admin/commissions',
  '/admin/affiliate-dashboard/affiliate-emails': '/admin/affiliate-emails',
  '/admin/affiliate-dashboard/order-emails': '/admin/order-emails',
  '/admin/affiliate-dashboard/submissions': '/admin/submissions',
  '/admin/affiliate-dashboard/smtp-settings': '/admin/smtp-settings',
};
const CITY_LANDING_PAGES = [
  'bloemfontein',
  'cape-town',
  'durban',
  'east-london',
  'george',
  'gqeberha',
  'johannesburg',
  'nelspruit',
  'polokwane',
  'pretoria',
];
const CITY_LABELS: Record<string, string> = {
  'bloemfontein': 'Bloemfontein',
  'cape-town': 'Cape Town',
  'durban': 'Durban',
  'east-london': 'East London',
  'george': 'George',
  'gqeberha': 'Gqeberha',
  'johannesburg': 'Johannesburg',
  'nelspruit': 'Nelspruit',
  'polokwane': 'Polokwane',
  'pretoria': 'Pretoria',
};

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

const escapeJsonForHtml = (value: unknown) => JSON.stringify(value)
  .replace(/</g, '\\u003c')
  .replace(/>/g, '\\u003e')
  .replace(/&/g, '\\u0026');

const replaceAttribute = (tag: string, attribute: string, value: string) => {
  const escaped = escapeHtml(value);
  const attributePattern = new RegExp(`\\b${attribute}=(["'])([\\s\\S]*?)\\1`, 'i');
  if (attributePattern.test(tag)) {
    return tag.replace(attributePattern, () => `${attribute}="${escaped}"`);
  }
  return tag.replace(/\/?>$/, (closing) => ` ${attribute}="${escaped}"${closing}`);
};

const updateTag = (
  html: string,
  tagName: 'meta' | 'link',
  identityAttribute: 'name' | 'property' | 'id' | 'rel',
  identityValue: string,
  attributes: Record<string, string>,
) => {
  const escapedIdentity = identityValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(
    `<${tagName}\\b(?=[^>]*\\b${identityAttribute}=(["'])${escapedIdentity}\\1)[^>]*>`,
    'i',
  );
  const found = html.match(pattern);
  if (found) {
    let updated = found[0];
    for (const [attribute, value] of Object.entries(attributes)) {
      updated = replaceAttribute(updated, attribute, value);
    }
    return html.replace(pattern, updated);
  }

  const tagAttributes = Object.entries({ [identityAttribute]: identityValue, ...attributes })
    .map(([attribute, value]) => `${attribute}="${escapeHtml(value)}"`)
    .join(' ');
  return html.replace('</head>', `  <${tagName} ${tagAttributes} />\n</head>`);
};

const updateHreflangTags = (html: string, canonicalUrl: string) => {
  const withoutOldTags = html.replace(
    /<link\b(?=[^>]*\brel=["']alternate["'])(?=[^>]*\bhreflang=["'][^"']+["'])[^>]*>\s*/gi,
    '',
  );
  const tags = [
    `<link rel="alternate" hreflang="en-ZA" href="${escapeHtml(canonicalUrl)}" />`,
    `<link rel="alternate" hreflang="x-default" href="${escapeHtml(canonicalUrl)}" />`,
  ].join('\n  ');
  return withoutOldTags.replace('</head>', `  ${tags}\n</head>`);
};

const humanizePath = (segment: string) => segment
  .split('-')
  .map((word) => word ? word[0].toUpperCase() + word.slice(1) : '')
  .join(' ');

const makeBreadcrumbs = (pathname: string) => {
  const segments = pathname.split('/').filter(Boolean);
  const crumbs = [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` }];
  let currentPath = '';
  for (const [index, segment] of segments.entries()) {
    currentPath += `/${segment}`;
    const name = pageMetadata[currentPath]?.title.split('|')[0].trim() || humanizePath(segment);
    crumbs.push({
      '@type': 'ListItem',
      position: index + 2,
      name,
      item: `${SITE_ORIGIN}${currentPath}`,
    });
  }
  return crumbs;
};

const getPageSchemas = (pathname: string, metadata: { title: string; description: string }) => {
  const url = `${SITE_ORIGIN}${pathname}`;
  const schemas: Record<string, unknown>[] = [{
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: makeBreadcrumbs(pathname),
  }];

  if (pathname === '/faq') {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: faqData.flatMap((category) => category.questions.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      }))),
    });
  } else if (pathname === '/locations') {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${url}#collection`,
      url,
      name: metadata.title,
      description: metadata.description,
      inLanguage: 'en-ZA',
      about: { '@type': 'Country', name: 'South Africa' },
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    });
  } else if (pathname.startsWith('/services/') || pathname.startsWith('/connectivity/') || pathname.startsWith('/partners/')) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'Service',
      '@id': `${url}#service`,
      name: metadata.title.split('|')[0].trim(),
      serviceType: metadata.title.split('|')[0].trim(),
      description: metadata.description,
      url,
      provider: { '@id': `${SITE_ORIGIN}/#organization` },
      areaServed: SERVICE_AREAS,
      audience: { '@type': 'BusinessAudience', audienceType: 'Businesses in South Africa' },
    });
  } else {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: metadata.title,
      description: metadata.description,
      inLanguage: 'en-ZA',
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
    });
  }

  const serviceFaq = serviceFaqData[pathname];
  if (serviceFaq) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: serviceFaq.questions.map((item) => ({
        '@type': 'Question',
        name: item.q,
        acceptedAnswer: { '@type': 'Answer', text: item.a },
      })),
    });
  }
  return schemas;
};

const renderSeoHtml = (
  html: string,
  pathname: string,
  metadata: { title: string; description: string; keywords?: string },
  indexable: boolean,
  renderedPageContent?: string,
) => {
  const canonicalUrl = `${SITE_ORIGIN}${pathname}`;
  const pageMetadata = {
    title: metadata.title,
    description: metadata.description,
    keywords: metadata.keywords || '',
  };

  let result = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(pageMetadata.title)}</title>`);
  result = updateTag(result, 'meta', 'name', 'description', { content: pageMetadata.description });
  result = updateTag(result, 'meta', 'name', 'robots', {
    content: indexable ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1' : 'noindex, nofollow',
  });
  if (pageMetadata.keywords) {
    result = updateTag(result, 'meta', 'name', 'keywords', { content: pageMetadata.keywords });
  }
  result = updateTag(result, 'link', 'rel', 'canonical', { href: canonicalUrl });
  result = updateHreflangTags(result, canonicalUrl);

  const openGraphTags: Array<[string, string]> = [
    ['og:title', pageMetadata.title],
    ['og:description', pageMetadata.description],
    ['og:url', canonicalUrl],
  ];
  for (const [property, content] of openGraphTags) {
    result = updateTag(result, 'meta', 'property', property, { content });
  }
  for (const [name, content] of [
    ['twitter:title', pageMetadata.title],
    ['twitter:description', pageMetadata.description],
    ['twitter:url', canonicalUrl],
  ]) {
    result = updateTag(result, 'meta', 'name', name, { content });
  }
  result = updateTag(result, 'meta', 'name', 'twitter:card', { content: 'summary_large_image' });

  const schemaScripts = getPageSchemas(pathname, pageMetadata)
    .map((schema, index) => `<script id="server-page-schema${index ? `-${index}` : ''}" type="application/ld+json">${escapeJsonForHtml(schema)}</script>`)
    .join('\n  ');
  result = result.replace('</head>', `  ${schemaScripts}\n</head>`);

  if (renderedPageContent !== undefined) {
    const rootElement = /<div\s+id=(["'])root\1\s*>\s*<\/div>/i;
    if (!rootElement.test(result)) {
      throw new Error(`Could not find the React root element for ${pathname}.`);
    }
    result = result.replace(rootElement, `<div id="root">${renderedPageContent}</div>`);
  }

  if (indexable) {
    const heading = pageMetadata.title.split('|')[0].trim();
    const regionalContext = pathname === '/' || pathname === '/about'
      ? '<p>IPT One Telecoms is based in Pretoria, Gauteng and serves organisations across South Africa.</p>'
      : '';
    const faqContent = pathname === '/faq'
      ? `<section><h2>Frequently asked questions</h2>${faqData.map((category) => (
        `<section><h3>${escapeHtml(category.category)}</h3>${category.questions.map((item) => (
          `<article><h4>${escapeHtml(item.q)}</h4><p>${escapeHtml(item.a)}</p></article>`
        )).join('')}</section>`
      )).join('')}</section>`
      : '';
    const noScriptContent = `<noscript><main><h1>${escapeHtml(heading)}</h1><p>${escapeHtml(pageMetadata.description)}</p>${regionalContext}${faqContent}<nav aria-label="Main pages"><a href="/">Home</a> · <a href="/services">Services</a> · <a href="/connectivity">Connectivity</a> · <a href="/contact">Contact IPT One</a></nav></main></noscript>`;
    if (renderedPageContent === undefined) {
      result = result.replace('</body>', `${noScriptContent}\n</body>`);
    }
  }
  return result;
};

const sitemapPaths = () => {
  const paths = Object.keys(routeComponents)
    .filter((pathname) => Boolean(pageMetadata[pathname]) && !PRIVATE_PATHS.has(pathname) && !REDIRECTS[pathname])
    .concat(CITY_LANDING_PAGES.map((city) => `/services/landline-numbers/${city}`));
  return Array.from(new Set(paths)).sort((a, b) => a === '/' ? -1 : b === '/' ? 1 : a.localeCompare(b));
};

export const createSitemapHandler: RequestHandler = (_req, res) => {
  const urls = sitemapPaths()
    .map((pathname) => `  <url><loc>${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}</loc></url>`)
    .join('\n');
  res
    .status(200)
    .type('application/xml')
    .set('Cache-Control', 'public, max-age=3600')
    .send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`);
};

interface SeoMiddlewareOptions {
  root: string;
  loadIndexHtml: () => Promise<string>;
  transformIndexHtml?: (url: string, html: string) => Promise<string>;
}

export const createSeoMiddleware = ({
  root,
  loadIndexHtml,
  transformIndexHtml,
}: SeoMiddlewareOptions): RequestHandler => async (req, res, next) => {
  if (req.method !== 'GET' || req.path.startsWith('/api/') || req.path.startsWith('/@') || path.extname(req.path)) {
    return next();
  }

  let pathname = req.path || '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return res.redirect(308, `${pathname.replace(/\/+$/, '')}${req.url.slice(pathname.length)}`);
  }
  pathname = decodeURIComponent(pathname);

  const redirectTo = REDIRECTS[pathname];
  if (redirectTo) return res.redirect(308, redirectTo);

  const city = pathname.match(/^\/services\/landline-numbers\/([a-z-]+)$/)?.[1];
  if (city && CITY_LANDING_PAGES.includes(city)) {
    try {
      const cityHtml = await readFile(path.join(root, 'public', 'services', 'landline-numbers', `${city}.html`), 'utf8');
      return res.status(200).type('html').send(cityHtml);
    } catch (error) {
      return next(error);
    }
  }

  const metadata = pageMetadata[pathname];
  const knownRoute = Boolean(routeComponents[pathname]);
  const isPrivate = PRIVATE_PATHS.has(pathname);
  const isIndexable = Boolean(metadata && knownRoute && !isPrivate);
  const fallbackMetadata = metadata || (isPrivate ? {
    title: pathname === '/sign-up' ? 'Affiliate Account Registration | IPT One Telecoms' : 'Affiliate Portal | IPT One Telecoms',
    description: 'Access the IPT One Telecoms affiliate portal.',
    keywords: '',
  } : pageMetadata['404']);
  const statusCode = knownRoute ? 200 : 404;

  try {
    let html = await loadIndexHtml();
    if (transformIndexHtml) html = await transformIndexHtml(req.originalUrl, html);
    const shouldServerRender = isIndexable || SERVER_RENDERED_NOINDEX_PATHS.has(pathname);
    const renderedPageContent = shouldServerRender && isCrawlablePage(pathname)
      ? renderCrawlablePage(pathname)
      : undefined;
    const output = renderSeoHtml(html, pathname, fallbackMetadata, isIndexable, renderedPageContent);
    res
      .status(statusCode)
      .type('html')
      .set('X-Robots-Tag', isIndexable ? 'index, follow' : 'noindex, nofollow')
      .send(output);
  } catch (error) {
    next(error);
  }
};
