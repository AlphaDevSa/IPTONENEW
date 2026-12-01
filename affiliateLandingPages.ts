export const affiliateLandingPages = [
  { path: '/', label: 'Home page' },
  { path: '/services', label: 'Services overview' },
  { path: '/connectivity', label: 'Connectivity overview' },
  { path: '/connectivity/fiber-internet', label: 'Fibre internet' },
  { path: '/connectivity/fiber-internet/home', label: 'Home fibre' },
  { path: '/connectivity/fiber-internet/business', label: 'Business fibre' },
  { path: '/connectivity/fiber-internet/corporate', label: 'Corporate fibre' },
  { path: '/connectivity/lte-5g', label: 'LTE & 5G' },
  { path: '/connectivity/tarana-wireless', label: 'Tarana Wireless' },
  { path: '/connectivity/lte-5g/fixed', label: 'Fixed LTE & 5G' },
  { path: '/connectivity/lte-5g/mobile', label: 'Mobile data' },
  { path: '/connectivity/lte-5g/mtn-fixed', label: 'MTN fixed LTE' },
  { path: '/connectivity/lte-5g/mtn-mobile', label: 'MTN mobile data' },
  { path: '/connectivity/lte-5g/telkom-data-sim', label: 'Telkom data SIM' },
  { path: '/connectivity/lte-5g/telkom-one', label: 'Telkom One' },
  { path: '/connectivity/lte-5g/vodacom', label: 'Vodacom LTE' },
  { path: '/connectivity/data-sim', label: 'Data SIMs' },
  { path: '/connectivity/data-sim/mtn', label: 'MTN data SIM' },
  { path: '/services/hosted-pbx', label: 'Hosted PBX' },
  { path: '/services/hosted-pbx/vitalpbx', label: 'VitalPBX' },
  { path: '/services/hosted-pbx/vodia', label: 'Vodia' },
  { path: '/services/hosted-pbx/ucx', label: 'UCX Hosted PBX' },
  { path: '/services/hosted-pbx/yeastar', label: 'Yeastar Hosted PBX' },
  { path: '/services/hosted-pbx/bicom-pbx', label: 'Bicom PBX' },
  { path: '/services/hosted-pbx/ipt-hosted-extensions', label: 'Hosted extensions' },
  { path: '/services/sip-trunks', label: 'SIP trunks' },
  { path: '/services/voip-solutions', label: 'VoIP solutions' },
  { path: '/services/landline-numbers', label: 'Landline numbers' },
  { path: '/services/mobile-cli', label: 'Mobile CLI' },
  { path: '/services/number-rotation', label: 'Number rotation' },
  { path: '/services/number-porting', label: 'Number porting' },
  { path: '/services/call-center', label: 'Call centre solutions' },
  { path: '/services/call-center/bpo', label: 'BPO contact centres' },
  { path: '/services/call-center-solutions', label: 'Contact centre' },
  { path: '/landline-deal', label: 'Landline deal' },
  { path: '/contact', label: 'Contact IPT One' },
] as const;

export const affiliatePublicSiteOrigin = 'https://iptone.co.za';

export const affiliateTrackedUrl = (path: string, referralCode: string) => {
  const url = new URL(path, affiliatePublicSiteOrigin);
  url.searchParams.set('ref', referralCode);
  return url.toString();
};

export type AffiliateLandingPath = typeof affiliateLandingPages[number]['path'];

const nonServiceLandingPaths = new Set<AffiliateLandingPath>([
  '/',
  '/services',
  '/connectivity',
  '/contact',
]);

export const affiliateCommissionServices = affiliateLandingPages.filter(
  ({ path }) => !nonServiceLandingPaths.has(path),
);

export type AffiliateCommissionServicePath = typeof affiliateCommissionServices[number]['path'];

const affiliateLandingPathSet = new Set<string>(
  affiliateLandingPages.map(({ path }) => path),
);

const affiliateCommissionServicePathSet = new Set<string>(
  affiliateCommissionServices.map(({ path }) => path),
);

export const isAffiliateLandingPath = (value: unknown): value is AffiliateLandingPath =>
  typeof value === 'string' && affiliateLandingPathSet.has(value);

export const isAffiliateCommissionServicePath = (value: unknown): value is AffiliateCommissionServicePath =>
  typeof value === 'string' && affiliateCommissionServicePathSet.has(value);

export const affiliateCommissionServiceLabel = (path: string | null | undefined) =>
  affiliateCommissionServices.find((service) => service.path === path)?.label || path || '';
