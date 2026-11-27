import { Router } from 'express';
import { pageMetadata, routeComponents } from '../App';
import { faqData, serviceFaqData } from '../faqData';
import { locationEntries, provinces } from '../locationDirectoryData';

export type SiteSearchType = 'page' | 'faq' | 'location';
export type SiteSearchFilter = 'all' | 'pages' | 'faqs' | 'locations';

export interface SiteSearchResult {
  id: string;
  type: SiteSearchType;
  title: string;
  description: string;
  url: string;
  category: string;
}

export interface SearchDestination {
  path: string;
  title: string;
}

const privatePaths = new Set([
  '/admin',
  '/admin/profiles',
  '/admin/commissions',
  '/admin/affiliate-emails',
  '/admin/order-emails',
  '/admin/website-emails',
  '/admin/submissions',
  '/admin/smtp-settings',
  '/referral/dashboard',
  '/sign-in',
  '/sign-up',
  '/forgot-password',
  '/reset-password',
  '/pbx-signup-confirmation',
]);

const cityLandingPages = [
  { path: '/services/landline-numbers/bloemfontein', title: 'Bloemfontein landline numbers' },
  { path: '/services/landline-numbers/cape-town', title: 'Cape Town landline numbers' },
  { path: '/services/landline-numbers/durban', title: 'Durban landline numbers' },
  { path: '/services/landline-numbers/east-london', title: 'East London landline numbers' },
  { path: '/services/landline-numbers/george', title: 'George landline numbers' },
  { path: '/services/landline-numbers/gqeberha', title: 'Gqeberha landline numbers' },
  { path: '/services/landline-numbers/johannesburg', title: 'Johannesburg landline numbers' },
  { path: '/services/landline-numbers/nelspruit', title: 'Nelspruit landline numbers' },
  { path: '/services/landline-numbers/polokwane', title: 'Polokwane landline numbers' },
  { path: '/services/landline-numbers/pretoria', title: 'Pretoria landline numbers' },
];

const getPageCategory = (path: string) => {
  if (path.startsWith('/services/hosted-pbx')) return 'Hosted PBX';
  if (path.startsWith('/services/call-center')) return 'Call centre';
  if (path.startsWith('/services')) return 'Voice services';
  if (path.startsWith('/connectivity')) return 'Connectivity';
  if (path.startsWith('/partners')) return 'Partners';
  if (path === '/locations') return 'Locations';
  if (path === '/faq') return 'Help and explanations';
  return 'IPT One';
};

export const searchDestinations: SearchDestination[] = [
  ...Object.keys(routeComponents)
    .filter((path) => Boolean(pageMetadata[path]) && !privatePaths.has(path) && !path.startsWith('/admin/'))
    .map((path) => ({
      path,
      title: pageMetadata[path].title.split('|')[0].trim(),
    })),
  ...cityLandingPages,
].filter((destination, index, all) =>
  all.findIndex((item) => item.path === destination.path) === index,
).sort((a, b) => a.title.localeCompare(b.title, 'en'));

const allowedDestinations = new Set(searchDestinations.map((destination) => destination.path));
export const isSearchDestination = (path: string) => allowedDestinations.has(path);

const normalize = (value: string) => value
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toLocaleLowerCase('en-ZA')
  .replace(/[^\p{L}\p{N}]+/gu, ' ')
  .trim();

interface SearchRecord extends SiteSearchResult {
  searchText: string;
}

const records: SearchRecord[] = [];

for (const destination of searchDestinations) {
  const metadata = pageMetadata[destination.path];
  if (!metadata || !routeComponents[destination.path]) continue;
  records.push({
    id: `page:${destination.path}`,
    type: 'page',
    title: metadata.title.split('|')[0].trim(),
    description: metadata.description,
    url: destination.path,
    category: getPageCategory(destination.path),
    searchText: normalize(`${metadata.title} ${metadata.description} ${metadata.keywords}`),
  });
}

faqData.forEach((group) => {
  group.questions.forEach((question, index) => {
    records.push({
      id: `faq:general:${index}`,
      type: 'faq',
      title: question.q,
      description: question.a,
      url: '/faq',
      category: group.category,
      searchText: normalize(`${question.q} ${question.a} ${group.category}`),
    });
  });
});

for (const [path, group] of Object.entries(serviceFaqData)) {
  group.questions.forEach((question, index) => {
    records.push({
      id: `faq:${path}:${index}`,
      type: 'faq',
      title: question.q,
      description: question.a,
      url: path,
      category: group.title,
      searchText: normalize(`${question.q} ${question.a} ${group.title}`),
    });
  });
}

const provinceNameByCode = new Map(provinces.map((province) => [province.code, province.name]));
for (const place of locationEntries) {
  const province = provinceNameByCode.get(place.provinceCode) || 'South Africa';
  const aliases = place.aliases.join(' ');
  records.push({
    id: `location:${place.geonameId}`,
    type: 'location',
    title: place.name,
    description: `${province}. A place-name listing only; service availability must be checked for the specific address.`,
    url: place.landlinePath || `/locations#place-${place.geonameId}`,
    category: province,
    searchText: normalize(`${place.name} ${aliases} ${province}`),
  });
}

const filterToType: Record<Exclude<SiteSearchFilter, 'all'>, SiteSearchType> = {
  pages: 'page',
  faqs: 'faq',
  locations: 'location',
};

const scoreRecord = (record: SearchRecord, query: string, tokens: string[]) => {
  const normalizedTitle = normalize(record.title);
  const normalizedText = record.searchText;
  let score = 0;
  if (normalizedTitle === query) score += 120;
  else if (normalizedTitle.startsWith(query)) score += 90;
  else if (normalizedTitle.includes(query)) score += 65;
  else if (normalizedText.includes(query)) score += 32;
  if (tokens.every((token) => normalizedText.includes(token))) score += 24;
  if (normalizedText.includes(query)) score += Math.max(0, 10 - normalizedText.indexOf(query) / 80);
  return score;
};

export const searchSiteContent = (query: string, filter: SiteSearchFilter = 'all'): SiteSearchResult[] => {
  const normalizedQuery = normalize(query.slice(0, 120));
  if (normalizedQuery.length < 2) return [];
  const tokens = normalizedQuery.split(/\s+/).filter(Boolean);
  const targetType = filter === 'all' ? null : filterToType[filter];
  return records
    .filter((record) => (!targetType || record.type === targetType)
      && (record.searchText.includes(normalizedQuery) || tokens.every((token) => record.searchText.includes(token))))
    .map((record) => ({ record, score: scoreRecord(record, normalizedQuery, tokens) }))
    .sort((a, b) => b.score - a.score || a.record.title.localeCompare(b.record.title, 'en'))
    .slice(0, 20)
    .map(({ record }) => ({
      id: record.id,
      type: record.type,
      title: record.title,
      description: record.description,
      url: record.url,
      category: record.category,
    }));
};

export const createSiteSearchRouter = () => {
  const router = Router();
  router.use((_request, response, next) => {
    response.setHeader('X-Robots-Tag', 'noindex, nofollow');
    next();
  });
  router.post('/', (request, response) => {
    const rawQuery = request.body?.query;
    const query = typeof rawQuery === 'string' ? rawQuery.trim().slice(0, 120) : '';
    const rawFilter = request.body?.type;
    const filter: SiteSearchFilter = typeof rawFilter === 'string'
      && ['all', 'pages', 'faqs', 'locations'].includes(rawFilter)
      ? rawFilter as SiteSearchFilter
      : 'all';
    if (query.length < 2) return response.json({ results: [] });
    response.setHeader('Cache-Control', 'no-store');
    return response.json({ results: searchSiteContent(query, filter) });
  });
  return router;
};
