import type { Pool } from 'pg';
import type { OrderEmailFormKey } from '../orderEmailCatalog';
import { isAffiliateCommissionServicePath } from '../affiliateLandingPages';

const orderServicePaths: Record<OrderEmailFormKey, string> = {
  'openserve-fibre': '/connectivity/fiber-internet',
  'ipt-pbx': '/services/hosted-pbx',
  'hosted-extensions': '/services/hosted-pbx/ipt-hosted-extensions',
  'bicom-pbx': '/services/hosted-pbx/bicom-pbx',
  'mobile-cli': '/services/mobile-cli',
  'vodia-pbx': '/services/hosted-pbx/vodia',
  vitalpbx: '/services/hosted-pbx/vitalpbx',
  'ucx-pbx': '/services/hosted-pbx/ucx',
  'uxc-pbx': '/services/hosted-pbx/ucx',
  'yeastar-pbx': '/services/hosted-pbx/yeastar',
  vpbx: '/services/hosted-pbx',
  'landline-numbers': '/services/landline-numbers',
  'number-porting': '/services/number-porting',
  mobicontact: '/services/call-center-solutions',
  'sip-trunks': '/services/sip-trunks',
  'telkom-one': '/connectivity/lte-5g/telkom-one',
  'telkom-data-sim': '/connectivity/lte-5g/telkom-data-sim',
  'mtn-data-sim': '/connectivity/data-sim/mtn',
  'mtn-fixed-lte': '/connectivity/lte-5g/mtn-fixed',
  'mtn-mobile-lte': '/connectivity/lte-5g/mtn-mobile',
};

export type VerifiedAffiliateOrder = {
  profileId: number;
  referralCode: string;
  name: string;
  email: string;
  company: string;
  phone: string;
  servicePath: string;
  campaign: string;
  landingPath: string;
};

const cleanTrackingValue = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

export const affiliateOrderServicePathFor = (formKey: OrderEmailFormKey) => {
  const servicePath = orderServicePaths[formKey];
  if (!isAffiliateCommissionServicePath(servicePath)) {
    throw new Error(`No affiliate commission service is configured for ${formKey}.`);
  }
  return servicePath;
};

export const stripClientAffiliateFields = (fields: Record<string, string>) =>
  Object.fromEntries(Object.entries(fields).filter(([key]) => !/^(affiliate|agent|partner)(?:_|$)/i.test(key) && key.toLowerCase() !== 'ref'));

export const customerNameFromOrderFields = (fields: Record<string, string>) => {
  const directName = [
    fields.name,
    fields.fullName,
    fields.full_name,
    fields.yourName,
    fields.customer_name,
    fields.contactName,
    fields.contact_name,
  ].find((value) => typeof value === 'string' && value.trim());
  if (directName) return directName.trim().slice(0, 180);

  const firstName = fields.firstName || fields.first_name || '';
  const lastName = fields.lastName || fields.last_name || '';
  return `${firstName} ${lastName}`.trim().slice(0, 180) || 'Customer name not provided';
};

export async function resolveVerifiedAffiliateOrder(
  pool: Pool,
  formKey: OrderEmailFormKey,
  fields: Record<string, string>,
): Promise<VerifiedAffiliateOrder | null> {
  const referralCode = cleanTrackingValue(fields.affiliate_ref || fields.ref, 40).toUpperCase();
  if (!/^[A-Z0-9-]{1,40}$/.test(referralCode)) return null;

  const result = await pool.query<{
    id: number;
    referral_code: string;
    display_name: string;
    email: string | null;
    company_name: string | null;
    phone: string | null;
  }>(
    `SELECT id, referral_code, display_name, email, company_name, phone
     FROM referral_profiles
     WHERE referral_code = $1 AND is_active = TRUE`,
    [referralCode],
  );
  const profile = result.rows[0];
  if (!profile) return null;

  const landingPath = cleanTrackingValue(fields.affiliate_landing_path, 300);
  return {
    profileId: Number(profile.id),
    referralCode: profile.referral_code,
    name: profile.display_name,
    email: profile.email || '',
    company: profile.company_name || '',
    phone: profile.phone || '',
    servicePath: affiliateOrderServicePathFor(formKey),
    campaign: cleanTrackingValue(fields.affiliate_campaign, 120),
    landingPath: landingPath.startsWith('/') && !landingPath.startsWith('//') ? landingPath : '',
  };
}

export const verifiedAffiliateOrderFields = (affiliate: VerifiedAffiliateOrder) => ({
  affiliate_status: 'Verified affiliate referral',
  affiliate_ref: affiliate.referralCode,
  affiliate_name: affiliate.name,
  affiliate_email: affiliate.email,
  affiliate_company: affiliate.company,
  affiliate_phone: affiliate.phone,
  affiliate_campaign: affiliate.campaign,
  affiliate_landing_path: affiliate.landingPath,
});

export async function recordAffiliateOrderAttribution(
  pool: Pool,
  input: {
    submissionId: number;
    profileId: number;
    referralCode: string;
    affiliateName: string;
    affiliateEmail: string;
    affiliateCompany: string;
    affiliatePhone: string;
    customerName: string;
    orderReference: string;
    servicePath: string;
    sourcePath: string;
  },
) {
  await pool.query(
    `INSERT INTO referral_order_attributions
       (order_submission_id, profile_id, referral_code, affiliate_name, affiliate_email,
        affiliate_company, affiliate_phone, customer_name, order_reference, service_path, source_path)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     ON CONFLICT (order_submission_id) DO NOTHING`,
    [
      input.submissionId,
      input.profileId,
      input.referralCode,
      input.affiliateName,
      input.affiliateEmail,
      input.affiliateCompany,
      input.affiliatePhone,
      input.customerName,
      input.orderReference,
      input.servicePath,
      input.sourcePath,
    ],
  );
}
