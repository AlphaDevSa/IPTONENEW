import { landlineCityPages } from './landlineCityPages';

const slugifyProvince = (name: string) => name
  .toLocaleLowerCase('en-ZA')
  .replace(/[^a-z0-9]+/g, '-')
  .replace(/^-+|-+$/g, '');

const provinceDefinitions = [
  { code: '05', name: 'Eastern Cape' },
  { code: '03', name: 'Free State' },
  { code: '06', name: 'Gauteng' },
  { code: '02', name: 'KwaZulu-Natal' },
  { code: '09', name: 'Limpopo' },
  { code: '07', name: 'Mpumalanga' },
  { code: '08', name: 'Northern Cape' },
  { code: '10', name: 'North West' },
  { code: '11', name: 'Western Cape' },
] as const;

export const provinceRoutes = provinceDefinitions.map((province) => {
  const slug = slugifyProvince(province.name);
  const path = `/locations/${slug}`;
  const cityGuides = landlineCityPages
    .filter((city) => city.province === province.name)
    .map((city) => ({
      ...city,
      path: `/services/landline-numbers/${city.slug}`,
    }));
  const guideNames = cityGuides.map((city) => city.name);

  return {
    ...province,
    slug,
    path,
    cityGuides,
    title: `${province.name} Cities & Towns | IPT One`,
    description: [
      `Browse cities and towns in ${province.name}, South Africa.`,
      guideNames.length
        ? `Open business landline guides for ${guideNames.join(' and ')}.`
        : 'Explore listed places; service availability must be confirmed.',
      'Place listings do not guarantee service availability.',
    ].join(' '),
    keywords: [
      `${province.name} cities and towns`,
      `cities in ${province.name}`,
      `towns in ${province.name}`,
      `places in ${province.name}`,
      ...cityGuides.map((city) => `${city.name} ${city.areaCode} landline numbers`),
      'South Africa locations directory',
      'IPT One Telecoms',
    ].join(', '),
  };
});

export type ProvinceRouteInfo = (typeof provinceRoutes)[number];
