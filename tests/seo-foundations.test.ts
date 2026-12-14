import assert from 'node:assert/strict';
import { readFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { before, test } from 'node:test';
import { pageMetadata, routeComponents } from '../App';
import { locationEntries, locationSource, provinces } from '../locationDirectoryData';
import { provinceRoutes } from '../provinceRouteInfo';

const baseUrl = (process.env.SSR_TEST_BASE_URL || 'http://127.0.0.1:5000').replace(/\/+$/, '');
const canonicalOrigin = 'https://iptone.co.za';
const nonIndexablePaths = new Set([
  '/admin',
  '/admin/profiles',
  '/admin/commissions',
  '/admin/affiliate-emails',
  '/admin/order-emails',
  '/admin/website-emails',
  '/admin/submissions',
  '/admin/smtp-settings',
  '/admin/keyword-explorer',
  '/admin/members',
  '/admin/customer-applications',
  '/referral/dashboard',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/pbx-signup-confirmation',
  '/customer-application',
]);

const fetchResponse = async (pathname: string) => {
  try {
    return await fetch(`${baseUrl}${pathname}`);
  } catch (error) {
    throw new Error(
      `Could not reach ${baseUrl}. Start the application or set SSR_TEST_BASE_URL before running test:seo.`,
      { cause: error },
    );
  }
};

const extractRootMarkup = (html: string) => {
  const rootOpen = /<div\b(?=[^>]*\bid=["']root["'])[^>]*>/i.exec(html);
  assert.ok(rootOpen, 'HTML response should contain the React root');

  const contentStart = rootOpen.index + rootOpen[0].length;
  const divTags = /<\/?div\b[^>]*>/gi;
  divTags.lastIndex = contentStart;
  let depth = 1;
  let match: RegExpExecArray | null;

  while ((match = divTags.exec(html))) {
    if (/^<\/div/i.test(match[0])) depth -= 1;
    else if (!/\/>$/.test(match[0])) depth += 1;
    if (depth === 0) return html.slice(contentStart, match.index);
  }

  assert.fail('React root should have a closing div');
};

const getSitemapPaths = async () => {
  const response = await fetchResponse('/sitemap.xml');
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/xml/i);
  const xml = await response.text();
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  const locations = [...xml.matchAll(/<loc>([^<]+)<\/loc>/g)].map((match) => match[1]);
  assert.ok(locations.length > 0, 'sitemap should list public pages');
  assert.equal(new Set(locations).size, locations.length, 'sitemap should not contain duplicate URLs');

  const paths = locations.map((location) => {
    const url = new URL(location);
    assert.equal(url.origin, canonicalOrigin, 'sitemap URLs should use the public canonical domain');
    assert.equal(url.search, '', 'sitemap URLs should not include query strings');
    assert.equal(url.hash, '', 'sitemap URLs should not include fragments');
    return url.pathname;
  });

  return { paths, xml };
};

before(async () => {
  const response = await fetchResponse('/');
  assert.equal(response.status, 200);
});

test('location data covers all provinces and links only verified city pages', () => {
  assert.equal(provinces.length, 9, 'the directory should include every South African province');
  assert.ok(locationEntries.length >= 900, 'the directory should contain a broad populated-place dataset');
  assert.equal(new Set(locationEntries.map((entry) => entry.geonameId)).size, locationEntries.length);
  assert.deepEqual(
    new Set(locationEntries.map((entry) => entry.provinceCode)),
    new Set(provinces.map((province) => province.code)),
  );
  assert.deepEqual(
    provinceRoutes.map(({ code, name }) => ({ code, name })),
    provinces,
    'province pages should stay aligned with the authoritative province list',
  );
  assert.match(locationSource.dataLicense, /Creative Commons Attribution 4\.0/i);
  assert.ok(locationSource.retrievedAt);
  assert.ok(locationEntries.find((entry) => entry.name === 'Gqeberha')?.aliases.includes('Port Elizabeth'));
  assert.ok(locationEntries.find((entry) => entry.name === 'Mbombela')?.aliases.includes('Nelspruit'));

  const linkedPages = new Set(locationEntries.flatMap((entry) => entry.landlinePath ? [entry.landlinePath] : []));
  assert.equal(linkedPages.size, 10, 'only the existing ten city landline pages should receive directory links');
  assert.ok([...linkedPages].every((pathname) => pathname.startsWith('/services/landline-numbers/')));
});

test('province pages list their towns and link to available city guides', async () => {
  const responses = await Promise.all(provinceRoutes.map(async (province) => ({
    province,
    response: await fetchResponse(province.path),
  })));

  for (const { province, response } of responses) {
    assert.equal(response.status, 200, `${province.name} should have a live province page`);
    const html = await response.text();
    assert.match(html, new RegExp(`<h1[^>]*>Cities and towns in (?:<!-- -->)*${province.name}</h1>`));
    const expectedPlaces = locationEntries.filter((entry) => entry.provinceCode === province.code);
    const renderedPlaceIds = [...html.matchAll(/id="place-(\d+)"/g)].map((match) => match[1]);
    assert.equal(renderedPlaceIds.length, expectedPlaces.length, `${province.name} should list every recorded place`);
    assert.equal(new Set(renderedPlaceIds).size, renderedPlaceIds.length, `${province.name} should not duplicate place entries`);
    for (const city of province.cityGuides) {
      assert.ok(html.includes(`href="${city.path}"`), `${province.name} should link to ${city.name}'s live landline page`);
    }
    assert.match(html, /does not confirm IPT One service, a number inventory, or porting eligibility/i);
    assert.match(html, /"@type":"AdministrativeArea"/);
    assert.match(html, new RegExp(`"name":"${province.name}"`));
  }
});

test('dynamic sitemap contains unique canonical URLs and no stale dates', async () => {
  const { paths, xml } = await getSitemapPaths();
  const [rootSitemap, publicSitemap] = await Promise.all([
    readFile(new URL('../sitemap.xml', import.meta.url), 'utf8'),
    readFile(new URL('../public/sitemap.xml', import.meta.url), 'utf8'),
  ]);
  assert.equal(rootSitemap, xml, 'the root sitemap file should match the live route-generated sitemap');
  assert.equal(publicSitemap, xml, 'the public sitemap file should match the live route-generated sitemap');
  const cityFiles = (await readdir(new URL('../public/services/landline-numbers/', import.meta.url)))
    .filter((filename) => filename.endsWith('.html'))
    .map((filename) => `/services/landline-numbers/${path.basename(filename, '.html')}`);
  const expectedPaths = new Set([
    ...Object.keys(routeComponents).filter((pathname) => (
      Boolean(pageMetadata[pathname]) && !nonIndexablePaths.has(pathname)
    )),
    ...cityFiles,
  ]);
  assert.deepEqual(
    [...paths].sort(),
    [...expectedPaths].sort(),
    'sitemap should include every indexable route and no private or unknown route',
  );
  assert.doesNotMatch(xml, /<lastmod>\s*202[0-4]-/i, 'sitemap should not publish stale modification dates');
  assert.doesNotMatch(xml, /replit\.dev|www\.iptone\.co\.za/i);

  const routeResponses = await Promise.all(paths.map(async (pathname) => {
    const response = await fetchResponse(pathname);
    assert.equal(response.status, 200, `${pathname} should be a live public page`);
    assert.match(response.headers.get('content-type') || '', /text\/html/i);
    return { pathname, html: await response.text() };
  }));

  const titles = new Map<string, string>();
  const descriptions = new Map<string, string>();
  for (const { pathname, html } of routeResponses) {
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1]?.trim();
    const description = html.match(/<meta\b(?=[^>]*\bname=["']description["'])[^>]*\bcontent=["']([^"']*)["'][^>]*>/i)?.[1];
    const canonical = html.match(/<link\b(?=[^>]*\brel=["']canonical["'])[^>]*\bhref=["']([^"']+)["'][^>]*>/i)?.[1];
    const openGraphUrl = html.match(/<meta\b(?=[^>]*\bproperty=["']og:url["'])[^>]*\bcontent=["']([^"']+)["']/i)?.[1];
    assert.ok(title, `${pathname} should have a title`);
    assert.ok(description, `${pathname} should have a description`);
    assert.match(html, /<link\b(?=[^>]*\brel=["']icon["'])(?=[^>]*\bhref=["']\/images\/favicon\.png["'])[^>]*>/i, `${pathname} should use the IPT One favicon`);
    assert.ok(canonical, `${pathname} should have a canonical`);
    assert.equal(canonical, `${canonicalOrigin}${pathname === '/' ? '/' : pathname}`, `${pathname} should canonicalize to itself`);
    assert.equal(openGraphUrl, canonical, `${pathname} Open Graph URL should match its canonical`);
    assert.match(html, /<meta\b(?=[^>]*\bname=["']robots["'])[^>]*\bcontent=["']index, follow/i, `${pathname} should be indexable`);
    const keywords = html.match(/<meta\b(?=[^>]*\bname=["']keywords["'])[^>]*\bcontent=["']([^"']+)["']/i)?.[1]?.trim();
    assert.ok(keywords, `${pathname} should have non-empty page-specific keyword metadata`);
    assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:title["'])/i, `${pathname} should have Open Graph title metadata`);
    assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:description["'])/i, `${pathname} should have Open Graph description metadata`);
    assert.match(html, /<meta\b(?=[^>]*\bproperty=["']og:url["'])[^>]*\bcontent=["']([^"']+)["']/i, `${pathname} should have an Open Graph URL`);
    assert.match(html, /<meta\b(?=[^>]*\bname=["']twitter:title["'])/i, `${pathname} should have Twitter title metadata`);
    assert.match(html, /<meta\b(?=[^>]*\bname=["']twitter:description["'])/i, `${pathname} should have Twitter description metadata`);

    const priorTitle = titles.get(title);
    assert.ok(!priorTitle, `title should be unique; duplicate on ${priorTitle} and ${pathname}`);
    titles.set(title, pathname);
    const priorDescription = descriptions.get(description);
    assert.ok(!priorDescription, `description should be unique; duplicate on ${priorDescription} and ${pathname}`);
    descriptions.set(description, pathname);

    const staticCityPage = pathname.startsWith('/services/landline-numbers/') && !html.includes('id="root"');
    if (!staticCityPage) {
      const rootMarkup = extractRootMarkup(html);
      assert.match(rootMarkup, /<h1\b/i, `${pathname} should server-render its page heading`);
      assert.doesNotMatch(html, /<noscript><main>/i, `${pathname} should not fall back to generic noscript copy`);
      assert.match(html, /hreflang="en-ZA"[^>]*href=["']https:\/\/iptone\.co\.za/i, `${pathname} should have a page-specific en-ZA alternate`);
      assert.match(html, /hreflang="x-default"[^>]*href=["']https:\/\/iptone\.co\.za/i, `${pathname} should have a page-specific x-default alternate`);
    } else {
      assert.match(html, /<main\b[\s\S]*?<h1\b/i, `${pathname} should include server-rendered city content`);
      assert.match(html, /href=["']\/city-landline\.css["']/, `${pathname} should link to the working city page stylesheet`);
      assert.match(html, /href="\/locations"/, `${pathname} should link to the location directory`);
      assert.match(html, /hreflang="en-ZA"[^>]*href=["']https:\/\/iptone\.co\.za/i, `${pathname} should have an en-ZA alternate`);
      assert.match(html, /hreflang="x-default"[^>]*href=["']https:\/\/iptone\.co\.za/i, `${pathname} should have an x-default alternate`);
      assert.match(html, /class=["']city-header["']/, `${pathname} should use the IPT One city-page header`);
      assert.match(html, /src=["']\/images\/Logo2\.png["']/, `${pathname} should show the IPT One logo`);
      assert.match(html, /class=["']city-hero["']/, `${pathname} should render its branded city hero`);
       assert.match(html, /Business voice, made practical\./, `${pathname} should use the approved local-service band`);
       assert.match(html, /A credible local presence/, `${pathname} should use the approved city-page copy`);
       assert.doesNotMatch(html, /class=["']city-mobile-nav["']/, `${pathname} should match the approved compact mobile header`);
       assert.match(html, /class=["']city-order-card["']/, `${pathname} should show the online order card`);
       assert.match(html, /Order a landline number/, `${pathname} should label the order button clearly`);
       assert.equal(
         (html.match(/href=["']https:\/\/iptone\.co\.za\/services\/landline-numbers["']/g) || []).length,
         2,
         `${pathname} should link both order calls to action to the requested order page`,
       );
       assert.doesNotMatch(html, /<form\b|name=["']phone["']|id=["']enquiry["']/i, `${pathname} should not contain an enquiry form`);
      assert.doesNotMatch(
        html,
        /Source: ICASA Numbering Plan Amendment Regulations|Amendment-of-the-Numbering-Plan-Regulations-2016\.pdf/i,
        `${pathname} should not display or link to the ICASA source`,
      );
      assert.doesNotMatch(html, /Why .* businesses trust IPT One|load-shedding resilient|Popular with teams|Ideal for teams|Trusted by teams/i);
    }

    const schemaScripts = [...html.matchAll(/<script\b(?=[^>]*\btype=["']application\/ld\+json["'])[^>]*>([\s\S]*?)<\/script>/gi)];
    assert.ok(schemaScripts.length >= 1, `${pathname} should include structured data`);
    for (const script of schemaScripts) {
      const schema = JSON.parse(script[1]);
      assert.equal(schema['@context'], 'https://schema.org', `${pathname} schema should use Schema.org`);
      if (staticCityPage) {
        const cityService = schema['@graph']?.find((item: { '@type'?: string }) => item['@type'] === 'Service');
        assert.ok(cityService?.about, `${pathname} service schema should identify its subject city`);
        assert.equal(cityService?.areaServed, undefined, `${pathname} should not assert city-wide service availability`);
      }
    }
  }

  const cityStyles = await fetchResponse('/city-landline.css');
  assert.equal(cityStyles.status, 200, 'city landing-page stylesheet should be available');
  const cityStyleText = await cityStyles.text();
  assert.match(cityStyleText, /\.city-hero/);
  assert.match(cityStyleText, /data:image\/svg\+xml/, 'city hero should use the approved wave illustration');
  assert.match(cityStyleText, /\.city-hero::after/, 'city hero should retain the layered ring detail');
  assert.match(cityStyleText, /@media \(max-width: 800px\)/);
  const favicon = await fetchResponse('/images/favicon.png');
  assert.equal(favicon.status, 200, 'the saved site favicon should be served');
  assert.match(favicon.headers.get('content-type') || '', /image\/png/i);
  assert.ok((await favicon.arrayBuffer()).byteLength > 0, 'the saved favicon should contain image data');
});

test('retired VitalPBX URLs redirect and the brand is absent from public discovery pages', async () => {
  const retiredRoutes = [
    ['/services/hosted-pbx/vitalpbx', '/services/hosted-pbx'],
    ['/partners/wholesale/vitalpbx-multi-tenant', '/partners/wholesale'],
  ] as const;

  for (const [retiredPath, destination] of retiredRoutes) {
    const response = await fetch(`${baseUrl}${retiredPath}?ref=IPT-TEST`, { redirect: 'manual' });
    assert.equal(response.status, 308, `${retiredPath} should permanently redirect`);
    assert.equal(response.headers.get('location'), `${destination}?ref=IPT-TEST`);
  }

  const { paths, xml } = await getSitemapPaths();
  assert.ok(paths.every((pathname) => !/vitalpbx/i.test(pathname)));
  assert.doesNotMatch(xml, /vitalpbx/i);

  const publicPages = await Promise.all([
    fetchResponse('/services/hosted-pbx'),
    fetchResponse('/services'),
    fetchResponse('/partners/wholesale'),
    fetchResponse('/services/sip-trunks'),
    fetchResponse('/about'),
    fetchResponse('/faq'),
    fetchResponse('/llms.txt'),
    fetchResponse('/metadata.json'),
  ]);
  for (const response of publicPages) {
    assert.equal(response.status, 200);
    assert.doesNotMatch(await response.text(), /vitalpbx/i);
  }
});

test('metadata.json stays synchronized with every live indexable route', async () => {
  const [{ paths }, response] = await Promise.all([
    getSitemapPaths(),
    fetchResponse('/metadata.json'),
  ]);
  assert.equal(response.status, 200);
  assert.match(response.headers.get('content-type') || '', /application\/json/i);
  const metadata = await response.json() as {
    siteUrl: string;
    language: string;
    locations: string[];
    routes: Array<{
      path: string;
      loc: string;
      title: string;
      description: string;
      keywords: string;
      indexable: boolean;
    }>;
    locationDirectory: Array<{ name: string; province: string; alternateNames: string[] }>;
  };
  assert.equal(metadata.siteUrl, canonicalOrigin);
  assert.equal(metadata.language, 'en-ZA');
  assert.deepEqual(
    [...metadata.routes.map((route) => route.path)].sort(),
    [...paths].sort(),
    'metadata.json should contain exactly the live sitemap routes',
  );
  assert.ok(provinces.every((province) => metadata.locations.includes(province.name)));
  assert.equal(metadata.locationDirectory.length, locationEntries.length);
  assert.ok(metadata.locationDirectory.every((place) => place.province && place.name));
  assert.ok(metadata.locationDirectory.some((place) => place.name === 'Gqeberha' && place.alternateNames.includes('Port Elizabeth')));
  assert.ok(metadata.locationDirectory.some((place) => place.name === 'Mbombela' && place.alternateNames.includes('Nelspruit')));
  for (const route of metadata.routes) {
    assert.equal(route.loc, `${canonicalOrigin}${route.path === '/' ? '/' : route.path}`);
    assert.ok(route.title.trim(), `${route.path} should have a title in metadata.json`);
    assert.ok(route.description.trim(), `${route.path} should have a description in metadata.json`);
    assert.ok(route.keywords.trim(), `${route.path} should have keywords in metadata.json`);
    assert.equal(route.indexable, true);
  }
  assert.ok(!metadata.routes.some((route) => /\/vpbx$|\/iptone-pbx$|web-hosting|\/lte-5g\/mtn$|\/lte-5g\/telkom$/.test(route.path)));
});

test('locations page renders searchable place data, canonical schema and safe invalid paths', async () => {
  const [page, missingLocation] = await Promise.all([
    fetchResponse('/locations'),
    fetchResponse('/locations/not-a-real-place'),
  ]);
  assert.equal(page.status, 200);
  const html = await page.text();
  const rootMarkup = extractRootMarkup(html);
  assert.match(rootMarkup, /Browse places by province/);
  assert.match(rootMarkup, /Search place names and alternate names/);
  assert.match(rootMarkup, /South Africa · Place directory/);
  assert.match(rootMarkup, /Gqeberha/);
  assert.match(rootMarkup, /Port Elizabeth/);
  assert.match(rootMarkup, /Nelspruit/);
  assert.match(rootMarkup, /KwaZulu-Natal/);
  assert.match(rootMarkup, /does not confirm IPT One service availability/);
  assert.match(html, /"@type":"CollectionPage"/);
  assert.match(html, /https:\/\/iptone\.co\.za\/locations#breadcrumb/);
  assert.match(html, /https:\/\/download\.geonames\.org\/export\/dump\/ZA\.zip/);
  assert.equal(missingLocation.status, 404, 'the directory should not create individual pages for unsupported locations');
  assert.match(missingLocation.headers.get('x-robots-tag') || '', /noindex, nofollow/i);
});

test('landline locations hub lists the city guides and appears as an indexable page', async () => {
  const { paths } = await getSitemapPaths();
  const response = await fetchResponse('/services/landline-numbers/locations');
  assert.equal(response.status, 200);
  assert.ok(paths.includes('/services/landline-numbers/locations'));
  const html = await response.text();
  const rootMarkup = extractRootMarkup(html);
  assert.match(rootMarkup, /Business Landline Numbers by City, Town &amp; Province|Business Landline Numbers by City, Town & Province/);
  assert.match(rootMarkup, /Choose a city or area code/);
  assert.match(rootMarkup, /Search South African cities and towns/);
  assert.match(rootMarkup, /aria-label="Landline number information for Johannesburg, Gauteng, area code 010 and 011"/);
  assert.match(rootMarkup, /Gqeberha/);
  assert.match(rootMarkup, /Nelspruit/);
  assert.match(rootMarkup, /area code is a geographic reference and does not guarantee/i);
  assert.equal((rootMarkup.match(/id="place-\d+"/g) || []).length, locationEntries.length);
  for (const province of provinces) assert.ok(rootMarkup.includes(province.name), `${province.name} should be listed`);
  for (const province of provinceRoutes) {
    assert.ok(rootMarkup.includes(`href="${province.path}"`), `${province.name} should link to its province page`);
  }
  for (const city of [
    'bloemfontein', 'cape-town', 'durban', 'east-london', 'george',
    'gqeberha', 'johannesburg', 'nelspruit', 'polokwane', 'pretoria',
  ]) {
    assert.match(rootMarkup, new RegExp(`/services/landline-numbers/${city}`));
  }
  for (const province of provinceRoutes) {
    assert.ok(rootMarkup.includes(`href="${province.path}"`), `${province.name} should link to its province page`);
  }
  assert.match(html, /https:\/\/iptone\.co\.za\/services\/landline-numbers\/locations/);
  assert.match(html, /"@type":"CollectionPage"/);
  assert.match(html, /"@type":"ItemList"/);
});

test('robots and llms.txt point only to live canonical content', async () => {
  const [robotsResponse, llmsResponse, { paths }] = await Promise.all([
    fetchResponse('/robots.txt'),
    fetchResponse('/llms.txt'),
    getSitemapPaths(),
  ]);
  const [rootRobots, publicRobots, rootLlms, publicLlms] = await Promise.all([
    readFile(new URL('../robots.txt', import.meta.url), 'utf8'),
    readFile(new URL('../public/robots.txt', import.meta.url), 'utf8'),
    readFile(new URL('../llms.txt', import.meta.url), 'utf8'),
    readFile(new URL('../public/llms.txt', import.meta.url), 'utf8'),
  ]);
  assert.equal(rootRobots, publicRobots, 'root and public robots.txt files should stay synchronized');
  assert.equal(rootLlms, publicLlms, 'root and public llms.txt files should stay synchronized');

  assert.equal(robotsResponse.status, 200);
  assert.match(robotsResponse.headers.get('content-type') || '', /text\/plain/i);
  const robots = await robotsResponse.text();
  assert.match(robots, /User-agent:\s*\*/i);
  assert.match(robots, /Allow:\s*\//i);
  assert.match(robots, /Sitemap:\s*https:\/\/iptone\.co\.za\/sitemap\.xml/i);
  for (const bot of ['GPTBot', 'OAI-SearchBot', 'Google-Extended', 'PerplexityBot', 'ClaudeBot']) {
    assert.match(robots, new RegExp(`User-agent:\\s*${bot}`, 'i'), `${bot} should be explicitly allowed`);
  }
  assert.doesNotMatch(robots, /replit\.dev|www\.iptone\.co\.za/i);

  assert.equal(llmsResponse.status, 200);
  assert.match(llmsResponse.headers.get('content-type') || '', /text\/plain/i);
  const llms = await llmsResponse.text();
  assert.match(llms, /https:\/\/iptone\.co\.za/);
  assert.match(llms, /South Africa locations directory/);
  assert.match(llms, /metadata directory/);
  assert.match(llms, /does not confirm service availability/);
  assert.doesNotMatch(llms, /replit\.dev|www\.iptone\.co\.za/i);

  const references = [...new Set(
    [...llms.matchAll(/\]\((https:\/\/iptone\.co\.za[^)]+)\)/g)].map((match) => new URL(match[1]).pathname),
  )];
  assert.ok(references.length > 0, 'llms.txt should link to useful public resources');
  assert.deepEqual(
    [...paths].filter((pathname) => !references.includes(pathname)),
    [],
    'llms.txt should link to every live indexable route',
  );
  const responses = await Promise.all(references.map(async (pathname) => ({
    pathname,
    response: await fetchResponse(pathname),
  })));
  for (const { pathname, response } of responses) {
    assert.equal(response.status, 200, `${pathname} linked from llms.txt should be live`);
    if (paths.includes(pathname)) {
      const html = await response.text();
      assert.match(html, new RegExp(`rel=["']canonical["'][^>]*href=["']https://iptone\\.co\\.za${pathname.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}["']`, 'i'));
    }
  }
});

test('private pages stay noindex and legacy paths redirect', async () => {
  const citySlugs = [
    'bloemfontein', 'cape-town', 'durban', 'east-london', 'george',
    'gqeberha', 'johannesburg', 'nelspruit', 'polokwane', 'pretoria',
  ];
  const [admin, keywordExplorer, customerApplication, login, trailingSlash, missing] = await Promise.all([
    fetchResponse('/admin'),
    fetchResponse('/admin/keyword-explorer'),
    fetchResponse('/customer-application'),
    fetch(`${baseUrl}/login`, { redirect: 'manual' }),
    fetch(`${baseUrl}/services/`, { redirect: 'manual' }),
    fetchResponse('/this-page-does-not-exist'),
  ]);
  assert.equal(admin.status, 200);
  assert.match(admin.headers.get('x-robots-tag') || '', /noindex, nofollow/i);
  assert.match(await admin.text(), /name="robots" content="noindex, nofollow"/);
  assert.equal(keywordExplorer.status, 200);
  assert.match(keywordExplorer.headers.get('x-robots-tag') || '', /noindex, nofollow/i);
  assert.match(await keywordExplorer.text(), /name="robots" content="noindex, nofollow"/);
  assert.equal(customerApplication.status, 200);
  assert.match(customerApplication.headers.get('x-robots-tag') || '', /noindex, nofollow/i);
  assert.match(customerApplication.headers.get('cache-control') || '', /no-store/i);
  assert.equal(customerApplication.headers.get('referrer-policy'), 'no-referrer');
  assert.match(await customerApplication.text(), /name="robots" content="noindex, nofollow"/);
  assert.equal(login.status, 308);
  assert.equal(login.headers.get('location'), '/sign-in');
  assert.equal(trailingSlash.status, 308);
  assert.equal(trailingSlash.headers.get('location'), '/services');
  assert.equal(missing.status, 404);
  assert.match(missing.headers.get('x-robots-tag') || '', /noindex, nofollow/i);

  const legacyCityRedirects = await Promise.all(citySlugs.map(async (city) => ({
    city,
    response: await fetch(`${baseUrl}/services/landline-numbers/${city}.html`, { redirect: 'manual' }),
  })));
  for (const { city, response } of legacyCityRedirects) {
    assert.equal(response.status, 308, `${city} HTML alias should redirect to its clean city URL`);
    assert.equal(response.headers.get('location'), `/services/landline-numbers/${city}`);
  }
});
