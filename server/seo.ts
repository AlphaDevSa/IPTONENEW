import path from 'node:path';
import { readFile } from 'node:fs/promises';
import type { RequestHandler } from 'express';
import type { Pool } from 'pg';
import { pageMetadata, routeComponents } from '../App';
import { faqData, serviceFaqData } from '../faqData';
import { locationEntries, provinces } from '../locationDirectoryData';
import { landlineCityPages } from '../landlineCityPages';
import { provinceRoutes } from '../provinceRouteInfo';
import { isCrawlablePage, renderCrawlablePage } from './ssr';

const SITE_ORIGIN = 'https://iptone.co.za';
const LANDLINE_ORDER_URL = `${SITE_ORIGIN}/services/landline-numbers`;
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
  '/admin/settings',
  '/admin/smtp-settings',
  '/admin/keyword-explorer',
  '/admin/members',
  '/admin/customer-applications',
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
  '/customer-application',
]);
const SERVER_RENDERED_NOINDEX_PATHS = new Set(['/pbx-signup-confirmation']);
const REDIRECTS: Record<string, string> = {
  '/services/hosted-pbx/vitalpbx': '/services/hosted-pbx',
  '/partners/wholesale/vitalpbx-multi-tenant': '/partners/wholesale',
  '/login': '/sign-in',
  '/register': '/sign-up',
  '/admin/affiliate-dashboard': '/admin',
  '/admin/affiliate-dashboard/profiles': '/admin/profiles',
  '/admin/affiliate-dashboard/commissions': '/admin/commissions',
  '/admin/affiliate-dashboard/affiliate-emails': '/admin/affiliate-emails',
  '/admin/affiliate-dashboard/order-emails': '/admin/order-emails',
  '/admin/affiliate-dashboard/submissions': '/admin/submissions',
  '/admin/smtp-settings': '/admin/settings?tab=smtp',
  '/admin/affiliate-dashboard/smtp-settings': '/admin/settings?tab=smtp',
};
const CITY_LANDING_PAGES = landlineCityPages.map((city) => city.slug);
const CITY_LABELS: Record<string, string> = Object.fromEntries(
  landlineCityPages.map((city) => [city.slug, city.name]),
);
const CITY_AREA_CODES: Record<string, string> = Object.fromEntries(
  landlineCityPages.map((city) => [city.slug, city.areaCode]),
);

export interface SeoMetadataOverride {
  title: string;
  description: string;
  keywords: string;
  updatedAt: string | null;
}

export interface SeoPageCatalogEntry {
  path: string;
  loc: string;
  canonical: string;
  title: string;
  description: string;
  keywords: string;
  defaultTitle: string;
  defaultDescription: string;
  defaultKeywords: string;
  indexable: boolean;
  robots: string;
  socialTitle: string;
  socialDescription: string;
  structuredData: string[];
  hasCustomMetadata: boolean;
  updatedAt: string | null;
}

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

const decodeHtmlEntities = (value: string) => value
  .replace(/&quot;/gi, '"')
  .replace(/&#39;|&apos;/gi, "'")
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&amp;/gi, '&');

const extractMetaContent = (html: string, name: string) => {
  const escapedName = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(
    `<meta\\b(?=[^>]*\\bname=["']${escapedName}["'])[^>]*\\bcontent=["']([^"']*)["'][^>]*>`,
    'i',
  ));
  return decodeHtmlEntities(match?.[1] || '');
};

const cityKeywords = (city: string) => {
  const label = CITY_LABELS[city];
  const areaCode = CITY_AREA_CODES[city];
  return [
    `${label} landline numbers`,
    `business phone numbers ${label}`,
    `${areaCode} geographic number`,
    `virtual landline ${label}`,
    `number porting ${label}`,
    'IPT One Telecoms',
  ].join(', ');
};

const CITY_RANGE_DESCRIPTIONS: Record<string, string> = {
  bloemfontein: 'The 051 geographic code is associated with southern and central Free State, including Bloemfontein, and the far eastern part of Eastern Cape.',
  'cape-town': 'The 021 geographic code is associated with the Cape Town region, including Stellenbosch, Somerset West and Gordon’s Bay.',
  durban: 'The 031 geographic code is associated with the Durban region.',
  'east-london': 'The 043 geographic code is associated with the East London region.',
  george: 'The 044 geographic code is associated with the Garden Route, including George, Oudtshoorn, Knysna, Plettenberg Bay and Mossel Bay.',
  gqeberha: 'The 041 geographic code is associated with the former Port Elizabeth region, including Uitenhage. Port Elizabeth is now named Gqeberha.',
  johannesburg: 'The 010 and 011 geographic codes are associated with the Johannesburg region.',
  nelspruit: 'The 013 geographic code is associated with northern and western Mpumalanga, including Middelburg, Witbank and Nelspruit (now Mbombela).',
  polokwane: 'The 015 geographic code is associated with northern and eastern Limpopo, including Polokwane.',
  pretoria: 'The 012 geographic code is associated with the Tshwane region, including Pretoria.',
};

const renderCityLandingBody = (city: string) => {
  const cityInfo = landlineCityPages.find((entry) => entry.slug === city);
  const name = escapeHtml(CITY_LABELS[city] || city);
  const areaCode = escapeHtml((cityInfo?.areaCode || CITY_AREA_CODES[city] || '').replace(/\s+and\s+/gi, ' / '));
  const province = escapeHtml(cityInfo?.province || 'South Africa');
  const rangeDescription = escapeHtml(CITY_RANGE_DESCRIPTIONS[city] || `The ${areaCode} geographic code serves the ${name} region.`);
  const cityLinks = landlineCityPages.map((entry) => {
    const label = escapeHtml(entry.name);
    const code = escapeHtml(entry.areaCode.replace(/\s+and\s+/gi, ' / '));
    const current = entry.slug === city ? ' aria-current="page"' : '';
    return `<a href="/services/landline-numbers/${entry.slug}"${current}><span>${label}</span><span class="city-list-code">${code}</span></a>`;
  }).join('\n        ');

  return `<body class="city-page">
  <a class="city-skip-link" href="#main-content">Skip to content</a>
  <header class="city-header">
    <a href="/" aria-label="IPT One Telecoms home"><img class="city-logo" src="/images/Logo2.png" alt="IPT One Telecoms" width="480" height="174"></a>
    <nav class="city-nav" aria-label="Main navigation">
      <a href="/services">Services</a>
      <a href="/locations">Locations</a>
      <a href="/about">About IPT One</a>
      <a class="city-nav-cta" href="${LANDLINE_ORDER_URL}">Order a number <span aria-hidden="true">→</span></a>
    </nav>
  </header>
  <main id="main-content">
    <section class="city-hero" aria-labelledby="city-title">
      <div class="city-hero-inner">
        <p class="city-eyebrow">Geographic business numbers · ${province}</p>
        <h1 id="city-title">A local voice for <span>${name}.</span></h1>
        <p class="city-hero-copy">Give your business a credible local phone presence with a ${name} geographic number. Straightforward voice services, backed by a team that understands your business.</p>
        <div class="city-hero-code">
          <span class="city-code-mark" aria-hidden="true">${areaCode}</span>
          <div><strong>${name} area code</strong><br><span>Local identity. Business-ready voice.</span></div>
        </div>
      </div>
    </section>
    <section class="city-content" aria-label="${name} number information and ordering">
      <article class="city-info">
        <span class="city-kicker">The ${areaCode} number range</span>
        <h2>Make it easy for local customers to reach you.</h2>
        <p>${rangeDescription} A geographic number helps customers recognise your local connection while giving your business a dependable point of contact.</p>
        <div class="city-callout">
          <span class="city-callout-mark" aria-hidden="true">i</span>
          <p><strong>Availability and porting.</strong> Contact IPT One to confirm current number availability and porting eligibility for your requirements.</p>
        </div>
      </article>
      <aside class="city-order-card" aria-labelledby="city-order-title">
        <div class="city-order-head">
          <div><h2 id="city-order-title">Ready to order a ${areaCode} number?</h2><p>Choose your landline number and order online.</p></div>
          <span class="city-order-code" aria-hidden="true">${areaCode}</span>
        </div>
        <p class="city-order-copy">Review number setup options, pricing and porting choices on the IPT One landline numbers page.</p>
        <a class="city-order-button" href="${LANDLINE_ORDER_URL}">Order a landline number <svg aria-hidden="true" viewBox="0 0 20 20" fill="none"><path d="M3.75 10h12.5m-5-5 5 5-5 5" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"></path></svg></a>
        <p class="city-order-note">Complete your order securely on the IPT One website.</p>
      </aside>
    </section>
    <section class="city-local-band" aria-label="IPT One service information">
      <strong>Business voice, made practical.</strong><i aria-hidden="true"></i>
      <span>Dependable voice services</span><i aria-hidden="true"></i>
      <span>A credible local presence</span><i aria-hidden="true"></i>
      <span>Guidance from IPT One</span>
    </section>
  </main>
  <footer class="city-footer">
    <div class="city-footer-inner">
      <div class="city-footer-top"><h2>Choose your city</h2><p>Explore geographic business numbers across South Africa.</p></div>
      <nav class="city-list" aria-label="South African landline city pages">
        ${cityLinks}
      </nav>
      <a class="city-directory" href="/locations">Browse all South African locations <span aria-hidden="true">→</span></a>
      <div class="city-footnote"><span>IPT One Telecoms · Business voice services</span><span>${name}, ${province} · ${areaCode}</span></div>
    </div>
  </footer>
</body>`;
};

const renderCitySeoHtml = (
  html: string,
  pathname: string,
  city: string,
  metadata?: Pick<SeoMetadataOverride, 'title' | 'description' | 'keywords'>,
) => {
  const canonicalUrl = `${SITE_ORIGIN}${pathname}`;
  const title = metadata?.title || html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() || `${CITY_LABELS[city]} Landline Numbers | IPT One`;
  const description = metadata?.description || extractMetaContent(html, 'description');
  const keywords = metadata?.keywords || cityKeywords(city);
  let result = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${escapeHtml(title)}</title>`);
  result = updateTag(result, 'meta', 'name', 'description', { content: description });
  result = updateTag(result, 'meta', 'name', 'keywords', { content: keywords });
  result = updateTag(result, 'meta', 'name', 'robots', {
    content: 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1',
  });
  result = updateTag(result, 'meta', 'property', 'og:title', { content: title });
  result = updateTag(result, 'meta', 'property', 'og:description', { content: description });
  result = updateTag(result, 'meta', 'property', 'og:url', { content: canonicalUrl });
  result = updateTag(result, 'meta', 'name', 'twitter:title', { content: title });
  result = updateTag(result, 'meta', 'name', 'twitter:description', { content: description });
  result = updateTag(result, 'meta', 'name', 'twitter:url', { content: canonicalUrl });
  result = updateHreflangTags(result, canonicalUrl);
  result = result.replace(
    /<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi,
    (script, content: string) => {
      try {
        const schema = JSON.parse(content);
        const graph = Array.isArray(schema['@graph']) ? schema['@graph'] : [];
        schema['@graph'] = graph.map((item: Record<string, unknown>) => {
          if (item['@type'] === 'Service') return { ...item, name: title, description, url: canonicalUrl };
          if (item['@type'] === 'BreadcrumbList' && Array.isArray(item.itemListElement)) {
            const elements = [...item.itemListElement];
            const last = elements[elements.length - 1];
            if (last) elements[elements.length - 1] = { ...last, name: title.split('|')[0].trim(), item: canonicalUrl };
            return { ...item, itemListElement: elements };
          }
          return item;
        });
        return script.replace(content, escapeJsonForHtml(schema));
      } catch {
        return script;
      }
    },
  );
  result = result.replace(/<body\b[^>]*>[\s\S]*?<\/body>/i, renderCityLandingBody(city));
  return result;
};

const humanizePath = (segment: string) => segment
  .split('-')
  .map((word) => word ? word[0].toUpperCase() + word.slice(1) : '')
  .join(' ');

const makeBreadcrumbs = (pathname: string, activeMetadata: Record<string, { title: string; description: string; keywords?: string }>) => {
  const segments = pathname.split('/').filter(Boolean);
  const crumbs = [{ '@type': 'ListItem', position: 1, name: 'Home', item: `${SITE_ORIGIN}/` }];
  let currentPath = '';
  for (const [index, segment] of segments.entries()) {
    currentPath += `/${segment}`;
    const name = activeMetadata[currentPath]?.title.split('|')[0].trim() || humanizePath(segment);
    crumbs.push({
      '@type': 'ListItem',
      position: index + 2,
      name,
      item: `${SITE_ORIGIN}${currentPath}`,
    });
  }
  return crumbs;
};

const getPageSchemas = (
  pathname: string,
  metadata: { title: string; description: string },
  activeMetadata: Record<string, { title: string; description: string; keywords?: string }>,
) => {
  const url = `${SITE_ORIGIN}${pathname}`;
  const provincePage = provinceRoutes.find((province) => province.path === pathname);
  const schemas: Record<string, unknown>[] = [{
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    '@id': `${url}#breadcrumb`,
    itemListElement: makeBreadcrumbs(pathname, activeMetadata),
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
  } else if (provincePage) {
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'CollectionPage',
      '@id': `${url}#collection`,
      url,
      name: metadata.title,
      description: metadata.description,
      inLanguage: 'en-ZA',
      about: {
        '@type': 'AdministrativeArea',
        name: provincePage.name,
        containedInPlace: { '@type': 'Country', name: 'South Africa' },
      },
      isPartOf: { '@id': `${SITE_ORIGIN}/#website` },
      publisher: { '@id': `${SITE_ORIGIN}/#organization` },
      ...(provincePage.cityGuides.length ? { mainEntity: { '@id': `${url}#city-guides` } } : {}),
    });
    if (provincePage.cityGuides.length) {
      schemas.push({
        '@context': 'https://schema.org',
        '@type': 'ItemList',
        '@id': `${url}#city-guides`,
        name: `Business landline guides in ${provincePage.name}`,
        itemListElement: provincePage.cityGuides.map((city, index) => ({
          '@type': 'ListItem',
          position: index + 1,
          name: `${city.name} (${city.areaCode})`,
          url: `${SITE_ORIGIN}${city.path}`,
        })),
      });
    }
  } else if (pathname === '/services/landline-numbers/locations') {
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
      mainEntity: { '@id': `${url}#city-pages` },
    });
    schemas.push({
      '@context': 'https://schema.org',
      '@type': 'ItemList',
      '@id': `${url}#city-pages`,
      name: 'South African city landline number guides',
      itemListElement: landlineCityPages.map((city, index) => ({
        '@type': 'ListItem',
        position: index + 1,
        name: `${city.name} (${city.areaCode})`,
        url: `${SITE_ORIGIN}/services/landline-numbers/${city.slug}`,
      })),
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
  activeMetadata: Record<string, { title: string; description: string; keywords?: string }> = pageMetadata,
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

  const schemaScripts = getPageSchemas(pathname, pageMetadata, activeMetadata)
    .map((schema, index) => `<script id="server-page-schema${index ? `-${index}` : ''}" type="application/ld+json">${escapeJsonForHtml(schema)}</script>`)
    .join('\n  ');
  const clientMetadata = Object.fromEntries(Object.entries(activeMetadata)
    .map(([route, value]) => [route, { title: value.title, description: value.description, keywords: value.keywords || '' }]));
  const metadataScript = `<script id="ipt-active-seo-metadata" type="application/json">${escapeJsonForHtml(clientMetadata)}</script>`;
  result = result.replace('</head>', `  ${schemaScripts}\n  ${metadataScript}\n</head>`);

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

const routeSchemaTypes = (pathname: string) => {
  const types = ['BreadcrumbList'];
  const provincePage = provinceRoutes.find((province) => province.path === pathname);
  if (pathname === '/faq' || serviceFaqData[pathname]) types.push('FAQPage');
  if (pathname === '/locations') types.push('CollectionPage');
  else if (provincePage) {
    types.push('CollectionPage');
    if (provincePage.cityGuides.length) types.push('ItemList');
  }
  else if (pathname === '/services/landline-numbers/locations') types.push('CollectionPage', 'ItemList');
  else if (pathname.startsWith('/services/') || pathname.startsWith('/connectivity/') || pathname.startsWith('/partners/')) types.push('Service');
  else if (pathname !== '/faq') types.push('WebPage');
  return types;
};

export const loadSeoMetadataOverrides = async (pool: Pool) => {
  const result = await pool.query<{
    destinationPath: string;
    title: string;
    description: string;
    keywords: string;
    updatedAt: Date | string;
  }>(
    `SELECT destination_path AS "destinationPath", title, description, keywords, updated_at AS "updatedAt"
     FROM seo_page_metadata`,
  );
  return new Map(result.rows.map((row) => [row.destinationPath, {
    title: row.title,
    description: row.description,
    keywords: row.keywords,
    updatedAt: row.updatedAt ? new Date(row.updatedAt).toISOString() : null,
  } satisfies SeoMetadataOverride]));
};

const getDefaultPublicRouteMetadata = async (pathname: string, root: string) => {
  const city = pathname.match(/^\/services\/landline-numbers\/([a-z-]+)$/)?.[1];
  if (city && CITY_LANDING_PAGES.includes(city)) {
    const cityHtml = await readFile(path.join(root, 'public', 'services', 'landline-numbers', `${city}.html`), 'utf8');
    return {
      path: pathname,
      title: decodeHtmlEntities(cityHtml.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim() || `${CITY_LABELS[city]} Landline Numbers | IPT One`),
      description: extractMetaContent(cityHtml, 'description'),
      keywords: cityKeywords(city),
    };
  }
  const metadata = pageMetadata[pathname];
  if (!metadata) throw new Error(`No SEO metadata is configured for public route ${pathname}.`);
  return {
    path: pathname,
    title: metadata.title,
    description: metadata.description,
    keywords: metadata.keywords,
  };
};

const getPublicRouteMetadata = async (
  pathname: string,
  root: string,
  overrides: Map<string, SeoMetadataOverride>,
): Promise<SeoPageCatalogEntry> => {
  const defaults = await getDefaultPublicRouteMetadata(pathname, root);
  const active = overrides.get(pathname);
  const title = active?.title || defaults.title;
  const description = active?.description || defaults.description;
  const keywords = active?.keywords || defaults.keywords;
  return {
    path: pathname,
    loc: `${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}`,
    canonical: `${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}`,
    title,
    description,
    keywords,
    defaultTitle: defaults.title,
    defaultDescription: defaults.description,
    defaultKeywords: defaults.keywords,
    indexable: true,
    robots: 'index, follow',
    socialTitle: title,
    socialDescription: description,
    structuredData: routeSchemaTypes(pathname),
    hasCustomMetadata: Boolean(active),
    updatedAt: active?.updatedAt || null,
  };
};

export const getSeoPageCatalog = async (root: string, pool: Pool) => {
  const overrides = await loadSeoMetadataOverrides(pool);
  return Promise.all(sitemapPaths().map((pathname) => getPublicRouteMetadata(pathname, root, overrides)));
};

export const createMetadataHandler = (root: string, pool: Pool): RequestHandler => async (_req, res, next) => {
  try {
    const routes = await getSeoPageCatalog(root, pool);
    const home = pageMetadata['/'];
    res
      .status(200)
      .type('application/json')
      .set('Cache-Control', 'public, max-age=60')
      .json({
        siteName: 'IPT One Telecoms',
        siteUrl: SITE_ORIGIN,
        language: 'en-ZA',
        defaultTitle: home.title,
        defaultDescription: home.description,
        defaultKeywords: home.keywords,
        llmsUrl: `${SITE_ORIGIN}/llms.txt`,
        sitemap: `${SITE_ORIGIN}/sitemap.xml`,
        locations: [
          'South Africa',
          ...provinces.map((province) => province.name),
          ...CITY_LANDING_PAGES.map((city) => CITY_LABELS[city]),
        ],
        locationDirectory: locationEntries.map((entry) => ({
          name: entry.name,
          province: provinces.find((province) => province.code === entry.provinceCode)?.name || '',
          alternateNames: entry.aliases,
        })),
        serviceAvailability: 'Product, number and address availability must be confirmed with IPT One.',
        routes,
      });
  } catch (error) {
    next(error);
  }
};

export const createLlmsHandler = (root: string, pool: Pool): RequestHandler => async (_req, res, next) => {
  try {
    const existingGuidance = await readFile(path.join(root, 'public', 'llms.txt'), 'utf8');
    const routes = await getSeoPageCatalog(root, pool);
    const routeIndex = [
      '## All current indexable public pages',
      '',
      'The live indexable page list follows. These links are canonical; product and address availability must still be confirmed.',
      '',
      `The [metadata directory](${SITE_ORIGIN}/metadata.json) includes place names and alternate names for ${locationEntries.length} South African populated places across all nine provinces. It is a place-name index, not a service-coverage list.`,
      '',
      ...routes.map((route) => `- [${route.title}](${route.loc}): ${route.description}`),
      '',
    ].join('\n');
    res
      .status(200)
      .type('text/plain')
      .set('Cache-Control', 'public, max-age=60')
      .send(`${existingGuidance.trim()}\n\n${routeIndex}`);
  } catch (error) {
    next(error);
  }
};

export const renderSitemapXml = () => {
  const urls = sitemapPaths()
    .map((pathname) => `  <url><loc>${SITE_ORIGIN}${pathname === '/' ? '/' : pathname}</loc></url>`)
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
};

export const createSitemapHandler: RequestHandler = (_req, res) => {
  res
    .status(200)
    .type('application/xml')
    .set('Cache-Control', 'public, max-age=3600')
    .send(renderSitemapXml());
};

interface SeoMiddlewareOptions {
  root: string;
  pool: Pool;
  loadIndexHtml: () => Promise<string>;
  transformIndexHtml?: (url: string, html: string) => Promise<string>;
}

export const createSeoMiddleware = ({
  root,
  pool,
  loadIndexHtml,
  transformIndexHtml,
}: SeoMiddlewareOptions): RequestHandler => async (req, res, next) => {
  if (!['GET', 'HEAD'].includes(req.method) || req.path.startsWith('/api/') || req.path.startsWith('/@')) {
    return next();
  }

  const legacyCityPage = req.path.match(/^\/services\/landline-numbers\/([a-z-]+)\.html$/)?.[1];
  if (legacyCityPage && CITY_LANDING_PAGES.includes(legacyCityPage)) {
    return res.redirect(308, `/services/landline-numbers/${legacyCityPage}`);
  }
  if (path.extname(req.path)) return next();

  let pathname = req.path || '/';
  if (pathname.length > 1 && pathname.endsWith('/')) {
    return res.redirect(308, `${pathname.replace(/\/+$/, '')}${req.url.slice(pathname.length)}`);
  }
  pathname = decodeURIComponent(pathname);

  const redirectTo = REDIRECTS[pathname];
  if (redirectTo) return res.redirect(308, `${redirectTo}${req.url.slice(pathname.length)}`);

  const city = pathname.match(/^\/services\/landline-numbers\/([a-z-]+)$/)?.[1];
  if (city && CITY_LANDING_PAGES.includes(city)) {
    try {
      const cityHtml = await readFile(path.join(root, 'public', 'services', 'landline-numbers', `${city}.html`), 'utf8');
      const overrides = await loadSeoMetadataOverrides(pool);
      const defaults = await getDefaultPublicRouteMetadata(pathname, root);
      const active = overrides.get(pathname) || defaults;
      return res.status(200).type('html').send(renderCitySeoHtml(cityHtml, pathname, city, active));
    } catch (error) {
      return next(error);
    }
  }

  const knownRoute = Boolean(routeComponents[pathname]);
  const isPrivate = PRIVATE_PATHS.has(pathname);
  let activeMetadata: Record<string, { title: string; description: string; keywords?: string }> = pageMetadata;
  let metadataOverrides = new Map<string, SeoMetadataOverride>();
  if (!isPrivate) {
    try {
      metadataOverrides = await loadSeoMetadataOverrides(pool);
      activeMetadata = Object.fromEntries(Object.entries(pageMetadata).map(([route, metadata]) => [
        route,
        metadataOverrides.has(route) ? { ...metadata, ...metadataOverrides.get(route) } : metadata,
      ]));
    } catch (error) {
      return next(error);
    }
  }

  const metadata = activeMetadata[pathname];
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
    const output = renderSeoHtml(html, pathname, fallbackMetadata, isIndexable, renderedPageContent, activeMetadata);
    res
      .status(statusCode)
      .type('html')
      .set('X-Robots-Tag', isIndexable ? 'index, follow' : 'noindex, nofollow')
      .send(output);
  } catch (error) {
    next(error);
  }
};
