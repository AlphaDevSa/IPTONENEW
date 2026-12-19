import crypto from 'node:crypto';
import { Router } from 'express';
import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import { createRateLimiter, requireAdmin, type AuthRequest, type AuthUser } from './auth';
import {
  defaultOrderEmailTemplate,
  buildCustomerOrderEmailSummary,
  ensureCustomerApplicationEmailBlock,
  ensureCustomerOrderEmailFooter,
  ensureCustomerOrderEmailSummary,
  ensureSalesOrderEmailFields,
  customerOrderEmailFooter,
  orderEmailCatalog,
  orderEmailSampleFields,
  type OrderEmailFormKey,
  type OrderEmailRecipient,
} from '../orderEmailCatalog';
import { recordAttributedReferralLead, recordFormSubmission, sourcePathFor, updateFormSubmissionStatus } from './formSubmissions';
import {
  customerNameFromOrderFields,
  recordAffiliateOrderAttribution,
  resolveVerifiedAffiliateOrder,
  stripClientAffiliateFields,
  verifiedAffiliateOrderFields,
} from './affiliateOrderTracking';
import { consumeVerifiedWhatsAppNumber } from './whatsappOtp';
import { isWhatsAppOtpConfiguredInAdmin } from './whatsappSettings';
import {
  createSmtpTransporter,
  emailPattern,
  encryptSmtpSettings,
  getDefaultSubmissionRecipients,
  getSmtpStatus,
  normalizeSubmissionRecipients,
  resolveSmtpConfig,
  type SmtpSettingsPayload,
} from './smtpSettings';
import { isValidTenDigitTelephone } from '../telephoneValidation';
import { calculateAuthoritativeOrderPrice } from './orderPricing';
import {
  calculateNumberPortingFee,
  formatNumberPortingFee,
} from '../numberPortingPricing';
import {
  calculateMobiContactEstimate,
  MOBICONTACT_AREA_CODES,
  MOBICONTACT_MINUTE_BUNDLES,
} from '../mobiContactPricing';
import {
  CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS,
  createCustomerApplicationInvite,
  customerApplicationEmailLink,
  type CustomerApplicationEmailDelivery,
  type CustomerApplicationInvite,
  type CustomerApplicationSubmissionEmail,
} from './customerApplications';
import { buildPayFastEmailOptionHtml } from './payfastPayments';

const publicSiteOrigin = 'https://iptone.co.za';

export const defaultCustomerApplicationCompletionTemplate = {
  subject: 'Order received · {{order_reference}}',
  htmlBody: `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="680" cellspacing="0" cellpadding="0" style="max-width:680px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
          <tr><td style="padding:24px 28px;border-bottom:1px solid #e2e8f0"><img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One"></td></tr>
          <tr><td style="padding:28px">
            <h1 style="margin:0 0 12px;font-size:24px">Thank you for your order, {{customer_name}}</h1>
            <p style="font-size:15px;line-height:1.6">We have received your order.</p>
            <p style="font-size:14px;line-height:1.6">Order Reference: <strong>{{order_reference}}</strong></p>
            <h2 style="margin:24px 0 10px;font-size:18px">Order summary · {{order_name}}</h2>
            {{order_summary_html}}
            <p style="font-size:15px;line-height:1.7"><strong>Amount due now: {{amount_due_now}}</strong><br><strong>Monthly Recurring Amount: {{monthly_recurring}}</strong></p>
            <p style="margin:20px 0 0;font-size:15px;line-height:1.7"><strong>Kindly Note:</strong> Setup/Activation may take up to 24 hours during weekdays Monday to Friday once we received your payment.</p>
            <!-- iptone-payfast-option:start -->
            {{payfast_payment_option_html}}
            <!-- iptone-payfast-option:end -->
            <h2 style="margin:26px 0 12px;font-size:18px">Banking details</h2>
            <p style="font-size:14px;line-height:1.6">Please use your Order Reference as the payment reference. The amount due now is <strong>{{amount_due_now}}</strong>.</p>
            <table data-iptone-bank-details="true" role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">
              <tr><td style="padding:14px 16px;border:1px solid #dbe3ef;border-radius:8px">
                <h3 style="margin:0 0 8px;font-size:16px">Capitec Business</h3>
                <p style="margin:0;font-size:14px;line-height:1.7">Account Holder: IPT One Telecoms<br>Account Type: Current<br>Account Number: 1052989314<br>Branch Code: 450105<br>Ref: {{order_reference}}<br>Amount: {{amount_due_now}}</p>
              </td></tr>
              <tr><td style="height:10px"></td></tr>
              <tr><td style="padding:14px 16px;border:1px solid #dbe3ef;border-radius:8px">
                <h3 style="margin:0 0 8px;font-size:16px">FNB Bank Ipt One Telecom</h3>
                <p style="margin:0;font-size:14px;line-height:1.7">Account Name: Ipt One Telecom<br>Account Number: 63138352024<br>Account Type: Current<br>Branch Code: 250655<br>Ref: {{order_reference}}<br>Amount: {{amount_due_now}}</p>
              </td></tr>
              <tr><td style="height:10px"></td></tr>
              <tr><td style="padding:14px 16px;border:1px solid #dbe3ef;border-radius:8px">
                <h3 style="margin:0 0 8px;font-size:16px">Nedbank</h3>
                <p style="margin:0;font-size:14px;line-height:1.7">Account holder: IPT One Telecoms<br>Account number: 2123255890<br>Account type: Current<br>Branch code: 198765<br>Ref: {{order_reference}}<br>Amount: {{amount_due_now}}</p>
              </td></tr>
            </table>
            <p data-iptone-payment-proof-instructions="true" style="margin:18px 0 0;font-size:14px;line-height:1.7">Send proof of payment to <a href="mailto:admin@iptone.co.za">admin@iptone.co.za</a> or on WhatsApp <a href="https://wa.me/27735491101">0735491101</a>.</p>
          </td></tr>
          ${customerOrderEmailFooter}
        </table>
      </td></tr>
    </table>
  </body>
</html>`,
};

const customerApplicationPaymentProofNote = `<p data-iptone-payment-proof-instructions="true" style="margin:18px 0 0;font-size:14px;line-height:1.7">Send proof of payment to <a href="mailto:admin@iptone.co.za">admin@iptone.co.za</a> or on WhatsApp <a href="https://wa.me/27735491101">0735491101</a>.</p>`;
const customerApplicationPayFastOption = `<!-- iptone-payfast-option:start -->{{payfast_payment_option_html}}<!-- iptone-payfast-option:end -->`;
const normalizeCustomerApplicationCompletionEmailHtml = (html: string) => {
  let normalized = html
    .replace(/<p\b[^>]*data-iptone-payment-proof-instructions=["']true["'][\s\S]*?<\/p>/gi, '')
    .replace(
      /Send proof of payment to\s*(?:<a\b[^>]*>\s*)?admin@iptone\.co\.za\s*(?:<\/a>)?\s*or on WhatsApp\s*(?:<a\b[^>]*>\s*)?0735491101\s*(?:<\/a>)?\.?/gi,
      '',
    )
    .replace(
      /Send proof of payment to\s*(?:<a\b[^>]*>\s*)?admin@iptone\.co\.za\s*(?:<\/a>)?\.?/gi,
      '',
    );

  const payFastSection = /<!--\s*iptone-payfast-option:start\s*-->[\s\S]*?<!--\s*iptone-payfast-option:end\s*-->/i;
  if (payFastSection.test(normalized)) {
    normalized = normalized.replace(payFastSection, customerApplicationPayFastOption);
  } else {
    const bankHeading = /<h[1-6]\b[^>]*>\s*Banking details\s*<\/h[1-6]>/i;
    if (bankHeading.test(normalized)) {
      normalized = normalized.replace(bankHeading, `${customerApplicationPayFastOption}$&`);
    } else {
      const bankTable = /<table\b[^>]*data-iptone-bank-details=["']true["']/i;
      if (bankTable.test(normalized)) normalized = normalized.replace(bankTable, `${customerApplicationPayFastOption}$&`);
      else normalized = `${normalized}${customerApplicationPayFastOption}`;
    }
  }

  const markedBankTable = /<table\b[^>]*data-iptone-bank-details=["']true["'][\s\S]*?<\/table>/i;
  const bankTable = markedBankTable.exec(normalized);
  if (bankTable?.index !== undefined) {
    const insertAt = bankTable.index + bankTable[0].length;
    normalized = `${normalized.slice(0, insertAt)}${customerApplicationPaymentProofNote}${normalized.slice(insertAt)}`;
  } else {
    const bankNameIndex = normalized.lastIndexOf('Nedbank');
    const bankTableStart = bankNameIndex >= 0 ? normalized.lastIndexOf('<table', bankNameIndex) : -1;
    const bankTableEnd = bankNameIndex >= 0 ? normalized.indexOf('</table>', bankNameIndex) : -1;
    if (bankTableStart >= 0 && bankTableEnd >= 0) {
      const insertAt = bankTableEnd + '</table>'.length;
      normalized = `${normalized.slice(0, insertAt)}${customerApplicationPaymentProofNote}${normalized.slice(insertAt)}`;
    } else {
      const footerIndex = normalized.search(/<tr><td[^>]*data-iptone-customer-footer=["']true["']/i);
      const insertAt = footerIndex >= 0 ? footerIndex : normalized.search(/<\/body>/i);
      normalized = insertAt >= 0
        ? `${normalized.slice(0, insertAt)}${customerApplicationPaymentProofNote}${normalized.slice(insertAt)}`
        : `${normalized}${customerApplicationPaymentProofNote}`;
    }
  }
  return ensureCustomerOrderEmailFooter(normalized);
};

type AffiliateEmailTemplate = {
  id: number;
  subject: string;
  html_body: string;
};

type ReferralEmailProfile = {
  referral_code: string;
  landing_path: string;
};

const orderFormKeys = new Set<string>(orderEmailCatalog.map((entry) => entry.key));
const requiredTelephoneFieldsByForm: Record<OrderEmailFormKey, readonly string[]> = {
  'openserve-fibre': ['phone'],
  'ipt-pbx': ['contactNumber', 'whatsappNumber'],
  'hosted-extensions': ['phone'],
  'bicom-pbx': ['phone'],
  'mobile-cli': ['contactNumber'],
  'vodia-pbx': ['phone'],
  'ucx-pbx': ['phone'],
  'uxc-pbx': ['phone'],
  'yeastar-pbx': ['phone'],
  vpbx: ['phone'],
  'landline-numbers': ['contactNumber'],
  'number-porting': ['contactNumber'],
  mobicontact: ['telephone'],
  'sip-trunks': ['phone'],
  'telkom-one': ['phone'],
  'telkom-data-sim': ['phone'],
  'mtn-data-sim': ['phone'],
  'mtn-fixed-lte': ['phone'],
  'mtn-mobile-lte': ['phone'],
};

export type AffiliateWelcomeEmailStatus = 'sent' | 'not_configured' | 'no_template' | 'failed';

const defaultWelcomeHtml = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
          <tr><td style="padding:24px 32px;background:#ffffff">
            <img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One">
          </td></tr>
          <tr><td style="padding:8px 32px 32px">
            <h1 style="font-size:24px;margin:8px 0 20px">Welcome, {{first_name}}</h1>
            <p style="font-size:16px;line-height:1.6">Thank you for joining the IPT One Affiliate Portal. We have received your sign-up.</p>
            <p style="font-size:16px;line-height:1.6">Your profile is awaiting IPT One approval. Once approved, your referral link will track visits and enquiries.</p>
            <p style="margin:28px 0">
              <a href="{{dashboard_url}}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#2052d5;color:#ffffff;text-decoration:none;font-weight:bold">Open your affiliate dashboard</a>
            </p>
            <p style="font-size:14px;line-height:1.6">Your referral link:<br><a href="{{referral_link}}" style="color:#2052d5">{{referral_link}}</a></p>
            <p style="font-size:14px">Referral code: <strong>{{referral_code}}</strong></p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

const defaultAffiliateApprovalHtml = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#0f172a">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
          <tr><td style="padding:24px 32px;background:#ffffff">
            <img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One">
          </td></tr>
          <tr><td style="padding:8px 32px 32px">
            <h1 style="font-size:24px;margin:8px 0 20px">Your affiliate account is approved, {{first_name}}</h1>
            <p style="font-size:16px;line-height:1.6">Thank you for joining IPT One. Your affiliate account is now active, and you can start sharing your referral link.</p>
            <p style="margin:28px 0">
              <a href="{{referral_link}}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#2052d5;color:#ffffff;text-decoration:none;font-weight:bold">Open your affiliate link</a>
            </p>
            <p style="font-size:14px;line-height:1.6">Your affiliate link:<br><a href="{{referral_link}}" style="color:#2052d5;word-break:break-all">{{referral_link}}</a></p>
            <h2 style="font-size:18px;margin:28px 0 10px">Share your link</h2>
            <p style="font-size:15px;line-height:1.6">Join Facebook Groups that welcome relevant business and telecoms posts, then share your affiliate link in line with each group's rules.</p>
            <h3 style="font-size:16px;margin:22px 0 8px">Tips</h3>
            <ol style="font-size:15px;line-height:1.7;padding-left:22px">
              <li>Do not join too many groups in one day; aim for about 5 to 10.</li>
              <li>Do not post to too many groups at once. Repeated posts may be treated as spam and could lead to account restrictions or a ban.</li>
              <li>Share your affiliate link on WhatsApp, WhatsApp Status, your Facebook profile and other social media.</li>
              <li>If you have a website, add your affiliate link there.</li>
            </ol>
            <p style="font-size:16px;line-height:1.6">Thank you for joining.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

export async function seedDefaultAffiliateWelcomeTemplate(pool: Pool) {
  await pool.query(
    `INSERT INTO affiliate_email_templates (name, slug, subject, html_body, is_active, send_on_signup)
     VALUES ($1, 'welcome', $2, $3, TRUE, TRUE)
     ON CONFLICT (slug) DO NOTHING`,
    ['Affiliate welcome', 'Welcome to the IPT One Affiliate Portal, {{first_name}}', defaultWelcomeHtml],
  );
  await pool.query(
    `INSERT INTO affiliate_email_templates
       (name, slug, subject, html_body, is_active, send_on_approval)
     SELECT $1, 'approval-welcome', $2, $3, TRUE, TRUE
     WHERE NOT EXISTS (
       SELECT 1 FROM affiliate_email_templates
       WHERE is_active = TRUE AND send_on_approval = TRUE
     )
     ON CONFLICT (slug) DO NOTHING`,
    ['Affiliate approval welcome', 'Your IPT One affiliate account is approved, {{first_name}}', defaultAffiliateApprovalHtml],
  );
}

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const renderTemplate = (value: string, variables: Record<string, string>, html: boolean) =>
  value.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_match, key: string) => {
    const replacement = variables[key.toLowerCase()] || '';
    return html ? escapeHtml(replacement) : replacement.replace(/[\r\n]+/g, ' ');
  });

const sampleAffiliateEmailVariables: Record<string, string> = {
  first_name: 'Alex',
  last_name: 'Example',
  full_name: 'Alex Example',
  email: 'alex@example.test',
  referral_code: 'IPT-ALEX-7F3A',
  referral_link: 'https://iptone.co.za/?ref=IPT-ALEX-7F3A',
  dashboard_url: 'https://iptone.co.za/referral/dashboard',
};

const renderOrderTemplate = (value: string, variables: Record<string, string>, html: boolean) =>
  value.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_match, rawKey: string) => {
    const key = rawKey.toLowerCase();
    const replacement = variables[key] || '';
    if (html && (key === 'fields_html' || key === 'order_summary_html')) return replacement;
    return html ? escapeHtml(replacement) : replacement.replace(/[\r\n]+/g, ' ');
  });

const ensureSalesOrderReference = (html: string, reference: string) => {
  const block = `<p data-iptone-order-reference="true" style="margin:18px 0 0;padding:12px 14px;border:1px solid #dbeafe;border-radius:8px;background:#f8fbff;color:#172033;font-size:14px"><strong>Order reference:</strong> ${escapeHtml(reference)}</p>`;
  const marker = /<p[^>]*data-iptone-order-reference=["']true["'][\s\S]*?<\/p>/i;
  if (marker.test(html)) return html.replace(marker, block);
  return /<\/body>/i.test(html) ? html.replace(/<\/body>/i, `${block}</body>`) : `${html}${block}`;
};

export async function sendCustomerApplicationInviteEmail(
  pool: Pool,
  email: string,
  invite: CustomerApplicationInvite,
  createTransporter: typeof createSmtpTransporter = createSmtpTransporter,
) {
  const smtp = await resolveSmtpConfig(pool);
  if (!smtp) throw new Error('Email delivery is not configured.');
  const transporter = createTransporter(smtp);
  const applicationUrl = customerApplicationEmailLink(invite);
  const emailType = invite.emailType || 'initial';
  const heading = emailType === 'reminder'
    ? 'Reminder: complete your service application'
    : emailType === 'replacement'
      ? 'Your application link'
      : 'Complete your service application';
  const intro = emailType === 'reminder'
    ? `This is a reminder to complete your service application for order <strong>${escapeHtml(invite.reference)}</strong>.`
    : emailType === 'replacement'
      ? `Here is a replacement link to complete your service application for order <strong>${escapeHtml(invite.reference)}</strong>.`
      : `Use this private link to complete your service application for order <strong>${escapeHtml(invite.reference)}</strong>.`;
  const subjectPrefix = emailType === 'reminder'
    ? 'Reminder: complete your service application'
    : 'Complete your service application';
  const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:32px 12px">
      <tr><td align="center">
        <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="max-width:600px;background:#ffffff;border-radius:16px;overflow:hidden">
          <tr><td style="padding:24px 32px"><img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One"></td></tr>
          <tr><td style="padding:8px 32px 32px">
            <h1 style="font-size:24px;margin:8px 0 16px">${escapeHtml(heading)}</h1>
            <p style="font-size:16px;line-height:1.6">${intro}</p>
            <p style="margin:24px 0"><a href="${escapeHtml(applicationUrl)}" style="display:inline-block;padding:13px 20px;border-radius:10px;background:#07539b;color:#ffffff;text-decoration:none;font-weight:bold">Complete your application</a></p>
            <p style="font-size:14px;line-height:1.6;color:#475569">This private link expires after ${CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS} business days. You can reopen it before submitting; after a successful submission, the application is locked. Any earlier application link for this order is no longer valid.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;

  try {
    await transporter.sendMail({
      from: smtp.fromEmail,
      to: email,
      subject: `${subjectPrefix} · ${invite.reference}`,
      html,
    });
  } finally {
    transporter.close();
  }
}

const normalizeOrderFieldKey = (value: string) => value.toLowerCase().replace(/[_\s-]/g, '');

const customerOrderField = (fields: Record<string, string>, ...keys: string[]) => {
  const normalizedFields = new Map(Object.entries(fields).map(([key, value]) => [
    normalizeOrderFieldKey(key),
    typeof value === 'string' ? value.trim() : String(value ?? '').trim(),
  ]));
  for (const key of keys) {
    const value = normalizedFields.get(normalizeOrderFieldKey(key));
    if (value) return value;
  }
  return 'To be confirmed';
};

const renderCustomerApplicationCompletionTemplate = (
  source: string,
  variables: Record<string, string>,
  html: boolean,
) => source.replace(/\{\{\s*([a-z_]+)\s*\}\}/gi, (_match, rawKey: string) => {
  const key = rawKey.toLowerCase();
  const value = variables[key] || '';
  if (key === 'order_summary_html' || key === 'payfast_payment_option_html') {
    return html ? value : htmlToPlainText(value);
  }
  return html ? escapeHtml(value) : value.replace(/[\r\n]+/g, ' ');
});

const htmlToPlainText = (html: string) => html
  .replace(/<style\b[^>]*>[\s\S]*?<\/style>/gi, '')
  .replace(/<br\s*\/?>/gi, '\n')
  .replace(/<\/(th|td)>/gi, ' ')
  .replace(/<\/(p|h[1-6]|tr|li|div|table)>/gi, '\n')
  .replace(/<[^>]*>/g, '')
  .replace(/&nbsp;/gi, ' ')
  .replace(/&amp;/gi, '&')
  .replace(/&lt;/gi, '<')
  .replace(/&gt;/gi, '>')
  .replace(/&quot;/gi, '"')
  .replace(/&#39;/gi, "'")
  .replace(/\n{3,}/g, '\n\n')
  .trim();

const deliverCustomerApplicationSubmissionEmail = async (
  pool: Pool,
  submission: CustomerApplicationSubmissionEmail,
  createTransporter: typeof createSmtpTransporter,
  includeAdminNotifications: boolean,
): Promise<CustomerApplicationEmailDelivery> => {
  const smtp = await resolveSmtpConfig(pool);
  if (!smtp) {
    return { adminNotificationsSent: false, customerConfirmationSent: false };
  }

  const transporter = createTransporter(smtp);
  const { details } = submission;
  const address = [
    details.addressLine1,
    details.addressLine2,
    details.suburb,
    details.city,
    details.province,
    details.postalCode,
    details.country,
  ].filter(Boolean).join(', ');
  const fields: [string, string][] = [
    ['Application type', details.applicantType === 'company' ? 'Company' : 'Individual'],
    ['Full name', details.fullName],
    ['Email address', details.email],
    ['Phone number', details.phone],
    ['Physical address', address],
    ['ID document type', details.idDocumentType === 'passport' ? 'Passport' : 'South African ID'],
    ['ID or passport number', details.idNumber],
    ['Company name', details.companyName],
    ['Company registration number', details.companyRegistrationNumber],
    ['Terms and Conditions accepted', details.termsAccepted ? 'Yes' : 'No'],
    ['Terms acceptance time', details.termsAcceptedAt],
    ['Terms and Conditions URL', details.termsUrl],
  ];
  const htmlRows = fields.map(([label, value]) => `
    <tr>
      <th align="left" valign="top" style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px">${escapeHtml(label)}</th>
      <td style="padding:10px 12px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:14px;line-height:1.5;white-space:pre-wrap">${escapeHtml(value || '—')}</td>
    </tr>`).join('');
  const text = [
    `Customer application ${submission.reference}`,
    ...fields.map(([label, value]) => `${label}: ${value || '—'}`),
    '',
    'Submitted documents are attached.',
  ].join('\n');
  const html = `<!doctype html>
<html lang="en">
  <head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"></head>
  <body style="margin:0;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="padding:24px 12px">
      <tr><td align="center">
        <table role="presentation" width="680" cellspacing="0" cellpadding="0" style="max-width:680px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;overflow:hidden">
          <tr><td style="padding:22px 24px;border-bottom:1px solid #e2e8f0"><img src="https://iptone.co.za/images/Logo2.png" width="150" alt="IPT One"></td></tr>
          <tr><td style="padding:24px">
            <h1 style="margin:0 0 8px;font-size:22px">Completed customer application</h1>
            <p style="margin:0 0 18px;color:#475569">Reference: <strong>${escapeHtml(submission.reference)}</strong></p>
            <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border:1px solid #e2e8f0;border-collapse:collapse">${htmlRows}</table>
            <p style="margin:18px 0 0;color:#475569;font-size:13px;line-height:1.5">${submission.attachments.length} submitted document${submission.attachments.length === 1 ? '' : 's'} attached.</p>
          </td></tr>
        </table>
      </td></tr>
    </table>
  </body>
</html>`;
  const recipients = ['admin@iptone.co.za', 'info@iptone.co.za'];
  let orderName = 'Service order';
  let orderFormKey = '';
  let orderFields: Record<string, string> = {};
  try {
    const orderResult = await pool.query<{
      form_name: string | null;
      form_key: string | null;
      fields: Record<string, string> | null;
    }>(
      `SELECT fs.form_name, ca.form_key, fs.fields
       FROM customer_applications ca
       LEFT JOIN form_submissions fs ON fs.id = ca.order_submission_id
       WHERE ca.order_reference = $1
       LIMIT 1`,
      [submission.reference],
    );
    if (orderResult.rows[0]?.form_name) orderName = orderResult.rows[0].form_name;
    if (orderResult.rows[0]?.form_key) orderFormKey = orderResult.rows[0].form_key;
    if (orderResult.rows[0]?.fields && typeof orderResult.rows[0].fields === 'object') {
      orderFields = orderResult.rows[0].fields;
    }
  } catch {
    console.warn('Customer application receipt could not load its order summary.');
  }

  let customerTemplate = defaultCustomerApplicationCompletionTemplate;
  try {
    const templateResult = await pool.query<{ subject: string; html_body: string }>(
      `SELECT subject, html_body
       FROM customer_application_email_templates
       WHERE template_key = 'completed'
       LIMIT 1`,
    );
    if (templateResult.rows[0]) {
      customerTemplate = {
        subject: templateResult.rows[0].subject,
        htmlBody: templateResult.rows[0].html_body,
      };
    }
  } catch {
    console.warn('Customer application completion template could not be loaded; using the built-in template.');
  }

  const amountDueNow = customerOrderField(orderFields, 'total_due_now', 'total_signup_cost', 'upfront_payment_due');
  const monthlyRecurring = customerOrderField(orderFields, 'monthly_recurring', 'monthly_cost');
  const payFastOptionHtml = await buildPayFastEmailOptionHtml(pool, submission.reference, orderFormKey, orderFields);
  const customerEmailVariables = {
    customer_name: details.fullName,
    order_reference: submission.reference,
    order_name: orderName,
    order_summary_html: buildCustomerOrderEmailSummary(orderFields, { includePricing: false }),
    amount_due_now: amountDueNow,
    monthly_recurring: monthlyRecurring,
    payfast_payment_option_html: payFastOptionHtml,
  };
  const customerConfirmationHtml = renderCustomerApplicationCompletionTemplate(
    normalizeCustomerApplicationCompletionEmailHtml(customerTemplate.htmlBody),
    customerEmailVariables,
    true,
  );
  const customerConfirmationText = htmlToPlainText(customerConfirmationHtml);
  const customerConfirmationSubject = renderCustomerApplicationCompletionTemplate(
    customerTemplate.subject,
    customerEmailVariables,
    false,
  ).slice(0, 200);

  try {
    const adminDeliveries = includeAdminNotifications
      ? await Promise.allSettled(recipients.map((recipient) => transporter.sendMail({
        from: smtp.fromEmail,
        to: recipient,
        subject: `Completed customer application · ${submission.reference}`,
        text,
        html,
        attachments: submission.attachments.map((attachment) => ({
          filename: attachment.filename,
          content: attachment.content,
          contentType: attachment.contentType,
        })),
      })))
      : [];
    const customerDelivery = await Promise.allSettled([transporter.sendMail({
        from: smtp.fromEmail,
        to: submission.details.email,
        subject: customerConfirmationSubject,
        text: customerConfirmationText,
        html: customerConfirmationHtml,
      })]);
    return {
      adminNotificationsSent: includeAdminNotifications
        && adminDeliveries[0]?.status === 'fulfilled'
        && adminDeliveries[1]?.status === 'fulfilled',
      customerConfirmationSent: customerDelivery[0].status === 'fulfilled',
    };
  } finally {
    transporter.close();
  }
};

export async function sendCustomerApplicationSubmissionEmail(
  pool: Pool,
  submission: CustomerApplicationSubmissionEmail,
  createTransporter: typeof createSmtpTransporter = createSmtpTransporter,
): Promise<CustomerApplicationEmailDelivery> {
  return deliverCustomerApplicationSubmissionEmail(pool, submission, createTransporter, true);
}

export async function sendCustomerApplicationReceiptEmail(
  pool: Pool,
  submission: CustomerApplicationSubmissionEmail,
  createTransporter: typeof createSmtpTransporter = createSmtpTransporter,
): Promise<boolean> {
  const delivery = await deliverCustomerApplicationSubmissionEmail(pool, submission, createTransporter, false);
  return delivery.customerConfirmationSent;
}

const orderFieldLabel = (key: string) => {
  const normalized = key.toLowerCase().replace(/[_\s-]/g, '');
  if (normalized === 'clirange') return 'CLI Range';
  if (normalized === 'areacode') return 'Area Code';
  if (normalized === 'minutebundle') return 'Minute Bundle';
  if (normalized === 'whatsappnumber') return 'WhatsApp Number';
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
};

export const buildOrderEmailVariables = (
  formLabel: string,
  fields: Record<string, string>,
  subject: string,
) => {
  const emailKey = Object.keys(fields).find((key) => ['email', 'emailaddress', 'customeremail'].includes(key.toLowerCase().replace(/[_\s-]/g, '')));
  const customerName = fields.name
    || fields.fullName
    || fields.full_name
    || fields.yourName
    || fields.customer_name
    || 'there';
  const normalizedFieldNames: Record<string, string> = {
    areacode: 'area_code',
    areacodevalue: 'area_code',
    minutebundle: 'minute_bundle',
    clirange: 'cli_range',
    numberrental: 'number_rental',
  };
  const selectedFields = new Map<string, { key: string; value: string; priority: number }>();
  for (const [key, value] of Object.entries(fields)) {
    if (key.startsWith('_') || !value.trim()) continue;
    const normalizedName = key.toLowerCase().replace(/[_\s-]/g, '');
    const canonicalKey = normalizedFieldNames[normalizedName] || key;
    const priority = key.includes('_') ? 1 : 0;
    const previous = selectedFields.get(canonicalKey);
    if (!previous || priority >= previous.priority) selectedFields.set(canonicalKey, { key: canonicalKey, value, priority });
  }
  const rows = [...selectedFields.values()]
    .map(({ key, value }) => `<tr><th align="left" style="width:38%;padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px;font-weight:600">${escapeHtml(orderFieldLabel(key))}</th><td style="padding:10px 8px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap">${escapeHtml(value)}</td></tr>`)
    .join('');
  const variables = Object.fromEntries(Object.entries(fields).map(([key, value]) => [key.toLowerCase(), value]));
  const canonicalValue = (snakeCase: string, camelCase: string) => fields[snakeCase]
    || fields[camelCase]
    || fields[Object.keys(fields).find((key) => key.toLowerCase().replace(/[_\s-]/g, '') === snakeCase.replace(/[_\s-]/g, '')) || '']
    || '';
  variables.area_code = canonicalValue('area_code', 'areaCode');
  variables.minute_bundle = canonicalValue('minute_bundle', 'minuteBundle');
  variables.cli_range = canonicalValue('cli_range', 'cliRange');
  const orderSummaryHtml = buildCustomerOrderEmailSummary(fields);
  return {
    ...variables,
    _subject: subject,
    customer_name: customerName,
    customer_email: emailKey ? fields[emailKey] : '',
    form_label: formLabel,
    fields_html: rows || '<tr><td style="padding:10px 8px;color:#64748b">No order details were provided.</td></tr>',
    order_summary_html: orderSummaryHtml,
  };
};

export const orderEmailInput = (body: Record<string, unknown>) => {
  const formKey = typeof body.formKey === 'string' ? body.formKey : '';
  if (!orderFormKeys.has(formKey)) return null;
  const rawFields = body.fields;
  if (!rawFields || typeof rawFields !== 'object' || Array.isArray(rawFields)) return null;
  const fields: Record<string, string> = {};
  const entries = Object.entries(rawFields as Record<string, unknown>);
  if (!entries.length || entries.length > 80) return null;
  let totalLength = 0;
  for (const [key, value] of entries) {
    if (!/^[A-Za-z0-9_-]{1,80}$/.test(key)) return null;
    if (typeof value !== 'string' && typeof value !== 'number' && typeof value !== 'boolean') continue;
    const text = String(value).trim().slice(0, 2000);
    totalLength += text.length;
    if (totalLength > 24000) return null;
    fields[key] = text;
  }
  const emailKey = Object.keys(fields).find((key) => ['email', 'emailaddress', 'customeremail'].includes(key.toLowerCase().replace(/[_\s-]/g, '')));
  if (!emailKey || !emailPattern.test(fields[emailKey])) return null;
  const normalizedFields = new Map(Object.entries(fields).map(([key, value]) => [key.toLowerCase().replace(/[_\s-]/g, ''), value]));
  const customerName = ['name', 'fullname', 'customername', 'contactname', 'contactperson', 'yourname']
    .map((key) => normalizedFields.get(key)?.trim())
    .find(Boolean);
  if (!customerName) return null;
  const companyKey = ['company', 'companyname', 'organization', 'organizationname']
    .find((key) => normalizedFields.has(key));
  if (companyKey && !normalizedFields.get(companyKey)?.trim()) return null;
  const telephoneFieldNames = new Set([
    'phone', 'phonenumber', 'telephone', 'telephonenumber', 'contactnumber',
    'contactphone', 'contacttelephone', 'mobilenumber', 'mobileno', 'cellnumber',
    'whatsappnumber',
  ]);
  const telephoneFields = Object.entries(fields).filter(([key]) =>
    telephoneFieldNames.has(key.toLowerCase().replace(/[_\s-]/g, '')),
  );
  const whatsappKey = Object.keys(fields).find((key) =>
    key.toLowerCase().replace(/[_\s-]/g, '') === 'whatsappnumber',
  );
  if (!whatsappKey || !isValidTenDigitTelephone(fields[whatsappKey])) return null;
  const whatsappDigits = fields[whatsappKey].replace(/[\s().-]/g, '');
  if (!whatsappDigits.startsWith('0')) return null;
  fields.whatsapp_number = whatsappDigits;
  const requiredTelephoneFields = requiredTelephoneFieldsByForm[formKey as OrderEmailFormKey];
  if (
    requiredTelephoneFields.some((key) => !isValidTenDigitTelephone(fields[key] || ''))
    || telephoneFields.some(([, value]) => value.length > 0 && !isValidTenDigitTelephone(value))
  ) return null;
  if (fields.number_setup_type !== undefined) {
    const numberSetup = fields.number_setup_type;
    const portedNumbers = (fields.ported_numbers || '').split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    if (numberSetup !== 'new' && numberSetup !== 'port') return null;
    if (numberSetup === 'port') {
      if (
        portedNumbers.length < 1
        || portedNumbers.length > 25
        || portedNumbers.some((value) => !isValidTenDigitTelephone(value))
        || new Set(portedNumbers.map((value) => value.replace(/[\s().-]/g, ''))).size !== portedNumbers.length
        || fields.area_code
      ) return null;
    } else {
      const validMobileCliRange = ['Network Neutral - 077', 'MTN - 083', 'Vodacom - 082 / 076'];
      if (
        portedNumbers.length
        || (formKey === 'mobile-cli'
          ? !validMobileCliRange.includes(fields.cli_range || '')
          : !MOBICONTACT_AREA_CODES.includes(fields.area_code as (typeof MOBICONTACT_AREA_CODES)[number]))
      ) return null;
    }
    fields.number_count = String(numberSetup === 'port' ? portedNumbers.length : 1);
    const portingFee = numberSetup === 'port' ? calculateNumberPortingFee(portedNumbers.length) : 0;
    const submittedPortingFee = Number((fields.porting_fee || '').replace(/[^\d.-]/g, ''));
    const submittedFee = Number.isFinite(submittedPortingFee) ? submittedPortingFee : 0;
    const applyPortingFeeToTotal = (fieldName: string) => {
      const rawAmount = fields[fieldName];
      if (!rawAmount) return;
      const currentAmount = Number(rawAmount.replace(/[^\d.-]/g, ''));
      if (!Number.isFinite(currentAmount)) return;
      fields[fieldName] = formatNumberPortingFee(Math.max(0, currentAmount - submittedFee + portingFee));
    };
    for (const totalField of ['total_due_now', 'total_signup_cost', 'upfront_payment_due']) {
      applyPortingFeeToTotal(totalField);
    }
    fields.porting_fee = formatNumberPortingFee(portingFee);
    fields.number_setup = numberSetup === 'new' ? 'New number' : 'Port existing number(s)';
    fields.phone_choice = numberSetup === 'new'
      ? (formKey === 'mobile-cli' ? `New mobile number range: ${fields.cli_range}` : `New South African number, area code ${fields.area_code}`)
      : 'Port existing number(s)';
  } else if (formKey === 'number-porting') {
    const portedNumbers = (fields.ported_numbers || '').split(/\r?\n/).map((value) => value.trim());
    if (
      portedNumbers.length < 1
      || portedNumbers.length > 25
      || portedNumbers.some((value) => !isValidTenDigitTelephone(value))
      || new Set(portedNumbers.map((value) => value.replace(/[\s().-]/g, ''))).size !== portedNumbers.length
    ) return null;
  }
  if (formKey === 'mobicontact') {
    const seats = Number(fields.seats);
    const numberSetup = fields.number_setup_type;
    const rentalFrequency = fields.line_rental_frequency;
    const bundleMatch = fields.minute_bundle?.match(/^\s*([\d,]+)\s*minutes?\b/i);
    const bundleMinutes = bundleMatch ? Number(bundleMatch[1].replace(/,/g, '')) : NaN;
    const selectedBundle = MOBICONTACT_MINUTE_BUNDLES.find(({ minutes }) => minutes === bundleMinutes);
    if (
      !Number.isSafeInteger(seats)
      || seats < 1
      || (numberSetup !== 'new' && numberSetup !== 'port')
      || (rentalFrequency !== 'monthly' && rentalFrequency !== 'yearly')
      || !selectedBundle
    ) return null;

    const portedNumbers = (fields.ported_numbers || '').split(/\r?\n/).map((value) => value.trim()).filter(Boolean);
    if (numberSetup === 'port') {
      if (
        portedNumbers.length < 1
        || portedNumbers.length > 25
        || portedNumbers.some((value) => !isValidTenDigitTelephone(value))
        || new Set(portedNumbers.map((value) => value.replace(/[\s().-]/g, ''))).size !== portedNumbers.length
      ) return null;
    } else if (!MOBICONTACT_AREA_CODES.includes(fields.area_code as (typeof MOBICONTACT_AREA_CODES)[number]) || portedNumbers.length) {
      return null;
    }

    const numberCount = numberSetup === 'port' ? portedNumbers.length : 1;
    const estimate = calculateMobiContactEstimate({
      seats,
      numberCount,
      rentalFrequency,
      numberSetup,
      minuteBundle: bundleMinutes,
    });
    const money = (value: number) => `R${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    const rentalRate = rentalFrequency === 'monthly' ? 49 : 199;
    fields.number_count = String(numberCount);
    fields.number_setup = numberSetup === 'new' ? 'New number' : 'Port existing number(s)';
    fields.phone_choice = numberSetup === 'new' ? `New South African number, area code ${fields.area_code}` : 'Port existing number(s)';
    fields.number_rental = `${rentalFrequency === 'monthly' ? 'Monthly' : 'Yearly'} rental: ${money(rentalRate)} x ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(estimate.rentalTotal)} per ${rentalFrequency === 'monthly' ? 'month' : 'year'}`;
    fields.minute_bundle = `${selectedBundle.minutes.toLocaleString('en-US')} minutes - ${money(selectedBundle.price)} per month`;
    fields.porting_fee = money(estimate.portingTotal);
    fields.once_off_fee = money(estimate.portingTotal);
    fields.seat_price = 'R275 per seat per month';
    fields.seat_total = `${money(estimate.seatTotal)} / month`;
    fields.total_due_now = money(estimate.dueNow);
    fields.upfront_payment_due = money(estimate.dueNow);
    fields.monthly_recurring = money(estimate.monthlyRecurring);
    fields.upfront_estimate = money(estimate.upfrontTotal);
    fields.monthly_estimate = money(estimate.monthlyRecurring);
  }
  if (formKey === 'number-porting') {
    const numberSetup = fields.number_setup_type;
    const numberCount = Number(fields.number_count);
    const rentalFrequency = fields.line_rental_frequency;
    const bundleMatch = fields.minute_bundle?.match(/^\s*([\d,]+)\s*minutes?\b/i);
    const bundleMinutes = bundleMatch ? Number(bundleMatch[1].replace(/,/g, '')) : NaN;
    const selectedBundle = MOBICONTACT_MINUTE_BUNDLES.find(({ minutes }) => minutes === bundleMinutes);
    if (
      (numberSetup !== 'new' && numberSetup !== 'port')
      || !Number.isSafeInteger(numberCount)
      || numberCount < 1
      || (rentalFrequency !== 'monthly' && rentalFrequency !== 'yearly')
      || !selectedBundle
    ) return null;
    const rentalRate = rentalFrequency === 'monthly' ? 49 : 199;
    const rentalTotal = rentalRate * numberCount;
    const portingTotal = numberSetup === 'port' ? calculateNumberPortingFee(numberCount) : 0;
    const monthlyRecurring = (rentalFrequency === 'monthly' ? rentalTotal : 0) + selectedBundle.price;
    const totalDueNow = rentalTotal + portingTotal + selectedBundle.price;
    const money = (value: number) => `R${value.toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })}`;
    fields.number_rental = `${rentalFrequency === 'monthly' ? 'Monthly' : 'Yearly'} line rental: ${money(rentalRate)} × ${numberCount} number${numberCount === 1 ? '' : 's'} = ${money(rentalTotal)} per ${rentalFrequency === 'monthly' ? 'month' : 'year'}`;
    fields.porting_fee = money(portingTotal);
    fields.once_off_fee = money(portingTotal);
    fields.minute_bundle = `${selectedBundle.minutes.toLocaleString('en-US')} minutes - ${money(selectedBundle.price)} per month (once per order)`;
    fields.total_due_now = money(totalDueNow);
    fields.monthly_recurring = money(monthlyRecurring);
  }
  const authoritativePrice = calculateAuthoritativeOrderPrice(formKey as OrderEmailFormKey, fields);
  if (!authoritativePrice) return null;
  const requestedSubject = fields._subject || '';
  const subject = requestedSubject.replace(/[\r\n]+/g, ' ').slice(0, 180);
  return { formKey: formKey as OrderEmailFormKey, fields, subject };
};

const loadOrderEmailTemplate = async (
  pool: Pool,
  formKey: OrderEmailFormKey,
  recipient: OrderEmailRecipient,
) => {
  const result = await pool.query<{ subject: string; html_body: string; updated_at: string }>(
    'SELECT subject, html_body, updated_at FROM order_email_templates WHERE form_key = $1 AND recipient_type = $2',
    [formKey, recipient],
  );
  const defaults = defaultOrderEmailTemplate(formKey, recipient);
  const htmlBody = result.rows[0]?.html_body ?? defaults.htmlBody;
  return {
    ...defaults,
    ...(result.rows[0] ? {
      subject: result.rows[0].subject,
      updatedAt: result.rows[0].updated_at,
    } : {}),
    htmlBody: recipient === 'customer' ? ensureCustomerOrderEmailFooter(htmlBody) : htmlBody,
  };
};

const parseOrderTemplateInput = (body: Record<string, unknown>) => {
  const subject = typeof body.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200) : '';
  const htmlBody = typeof body.htmlBody === 'string' ? body.htmlBody.trim() : '';
  if (!subject || !htmlBody || htmlBody.length > 30000) return null;
  return { subject, htmlBody };
};

export function createOrderEmailRouter(
  pool: Pool,
  createTransporter: typeof createSmtpTransporter = createSmtpTransporter,
  verifyWhatsAppNumber: typeof consumeVerifiedWhatsAppNumber = consumeVerifiedWhatsAppNumber,
  isWhatsAppVerificationRequired: () => Promise<boolean> = () => isWhatsAppOtpConfiguredInAdmin(pool),
) {
  const router = Router();
  const limitOrderSubmission = createRateLimiter('public-order-email', 20, 10 * 60 * 1000);

  router.post('/no-script', (_request, response) => response
    .status(405)
    .type('html')
    .send(`<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>JavaScript required | IPT One</title><body style="font-family:Arial,sans-serif;margin:0;background:#f3f6fb;color:#172033"><main style="max-width:600px;margin:10vh auto;padding:32px;background:#fff;border:1px solid #dbe3ef;border-radius:16px"><h1>JavaScript is required to submit this order</h1><p>Your order was not submitted. Enable JavaScript, return to the order form, and provide your required WhatsApp number. OTP verification will only be requested after IPT One enables it in Admin Settings.</p><a href="https://iptone.co.za" style="color:#07539b;font-weight:bold">Return to IPT One</a></main></body></html>`));

  router.post('/submit', limitOrderSubmission, async (request, response) => {
    const input = orderEmailInput(request.body || {});
    if (!input) return response.status(400).json({ error: 'Check the required WhatsApp number, order details, and email before submitting.' });
    const verificationToken = typeof request.body?.whatsappVerificationToken === 'string'
      ? request.body.whatsappVerificationToken.trim()
      : '';

    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    let submission: Awaited<ReturnType<typeof recordFormSubmission>> | null = null;
    try {
      const otpRequired = await isWhatsAppVerificationRequired();
      if (otpRequired) {
        if (!/^[A-Za-z0-9_-]{40,64}$/.test(verificationToken)) {
          return response.status(403).json({
            code: 'whatsapp_verification_required',
            error: 'Verify the WhatsApp number before submitting this order.',
          });
        }
        const phoneVerified = await verifyWhatsAppNumber(pool, input.fields.whatsapp_number, verificationToken);
        if (!phoneVerified) {
          return response.status(403).json({
            code: 'whatsapp_verification_required',
            error: 'Verify the WhatsApp number before submitting this order.',
          });
        }
      }
      const formLabel = orderEmailCatalog.find((entry) => entry.key === input.formKey)!.label;
      const sourcePath = sourcePathFor(request);
      const customerFields = stripClientAffiliateFields(input.fields);
      const verifiedAffiliate = await resolveVerifiedAffiliateOrder(pool, input.formKey, input.fields);
      const salesFields = {
        ...customerFields,
        _order_form_key: input.formKey,
        _price_verified: 'server-v1',
        ...(verifiedAffiliate ? verifiedAffiliateOrderFields(verifiedAffiliate) : {}),
      };
      submission = await recordFormSubmission(
        pool,
        { ...salesFields, _subject: input.subject || `New ${formLabel}` },
        'order_email',
        sourcePath,
        'email_pending',
      );
      const applicationInvite = await createCustomerApplicationInvite(pool, submission.id, input.formKey);
      const applicationUrl = customerApplicationEmailLink(applicationInvite);
      if (verifiedAffiliate) {
        await recordAffiliateOrderAttribution(pool, {
          submissionId: submission.id,
          profileId: verifiedAffiliate.profileId,
          referralCode: verifiedAffiliate.referralCode,
          affiliateName: verifiedAffiliate.name,
          affiliateEmail: verifiedAffiliate.email,
          affiliateCompany: verifiedAffiliate.company,
          affiliatePhone: verifiedAffiliate.phone,
          customerName: customerNameFromOrderFields(customerFields),
          orderReference: applicationInvite.reference,
          servicePath: verifiedAffiliate.servicePath,
          sourcePath,
        });
      }
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) {
        return response.status(503).json({
          code: 'smtp_not_configured',
          error: 'Email delivery is not configured yet.',
          captureToken: submission.captureToken,
          applicationReference: applicationInvite.reference,
          applicationPath: applicationInvite.path,
        });
      }
      const salesRecipients = smtp.submissionRecipients;
      if (!salesRecipients.length || salesRecipients.some((email) => !emailPattern.test(email))) {
        await updateFormSubmissionStatus(pool, submission.id, 'delivery_failed');
        return response.status(500).json({ error: 'The submission recipient email addresses are not configured correctly.' });
      }
      const variables = {
        ...buildOrderEmailVariables(formLabel, salesFields, input.subject || `New ${formLabel}`),
        application_reference: applicationInvite.reference,
        application_link: applicationUrl,
      };
      const customerVariables = {
        ...buildOrderEmailVariables(formLabel, customerFields, input.subject || `New ${formLabel}`),
        application_reference: applicationInvite.reference,
        application_link: applicationUrl,
      };
      const [salesTemplate, customerTemplate] = await Promise.all([
        loadOrderEmailTemplate(pool, input.formKey, 'sales'),
        loadOrderEmailTemplate(pool, input.formKey, 'customer'),
      ]);
      const salesSubject = renderOrderTemplate(salesTemplate.subject, variables, false).slice(0, 200);
      const salesHtml = ensureSalesOrderReference(ensureSalesOrderEmailFields(
        renderOrderTemplate(salesTemplate.htmlBody, variables, true),
        variables.fields_html,
      ), applicationInvite.reference);
      const customerSubject = renderOrderTemplate(customerTemplate.subject, customerVariables, false).slice(0, 200);
      const customerHtml = ensureCustomerApplicationEmailBlock(ensureCustomerOrderEmailSummary(
        renderOrderTemplate(customerTemplate.htmlBody, customerVariables, true),
        customerVariables.order_summary_html,
      ), applicationInvite.reference, applicationUrl, CUSTOMER_APPLICATION_INVITE_BUSINESS_DAYS);

      transporter = createTransporter(smtp);
      const salesResults = await Promise.allSettled(salesRecipients.map((recipient) => transporter!.sendMail({
        from: smtp.fromEmail,
        to: recipient,
        replyTo: variables.customer_email,
        subject: salesSubject,
        html: salesHtml,
      })));
      const customerResult = await Promise.allSettled([
        transporter.sendMail({ from: smtp.fromEmail, to: variables.customer_email, subject: customerSubject, html: customerHtml }),
      ]);
      const salesSent = salesResults.length > 0 && salesResults.every((result) => result.status === 'fulfilled');
      const customerSent = customerResult[0].status === 'fulfilled';
      if (!salesSent || !customerSent) {
        await updateFormSubmissionStatus(pool, submission.id, 'delivery_failed');
        console.warn(`Order email delivery incomplete for ${input.formKey}.`);
        return response.status(502).json({
          code: 'email_delivery_incomplete',
          error: 'The order email could not be delivered to every recipient. Please contact IPT One before submitting again.',
          salesSent,
          customerSent,
        });
      }
      await updateFormSubmissionStatus(pool, submission.id, 'sent');
      await recordAttributedReferralLead(pool, salesFields, sourcePath).catch(() => undefined);
      response.json({
        sent: true,
        salesSent,
        customerSent,
        applicationReference: applicationInvite.reference,
        applicationPath: applicationInvite.path,
      });
    } catch {
      if (submission) await updateFormSubmissionStatus(pool, submission.id, 'delivery_failed').catch(() => undefined);
      console.warn(`Order email delivery failed for ${input.formKey}.`);
      response.status(502).json({ code: 'email_delivery_failed', error: 'The order could not be emailed. Please try again or contact IPT One.' });
    } finally {
      transporter?.close();
    }
  });

  const adminRouter = Router();
  adminRouter.use(requireAdmin);
  adminRouter.get('/', async (_request, response) => {
    try {
      const saved = await pool.query<{
        form_key: string;
        recipient_type: OrderEmailRecipient;
        subject: string;
        html_body: string;
        updated_at: string;
      }>('SELECT form_key, recipient_type, subject, html_body, updated_at FROM order_email_templates');
      const byKey = new Map(saved.rows.map((row) => [`${row.form_key}:${row.recipient_type}`, row]));
      const templates = orderEmailCatalog.flatMap((entry) => (['sales', 'customer'] as const).map((recipient) => {
        const row = byKey.get(`${entry.key}:${recipient}`);
        const defaults = defaultOrderEmailTemplate(entry.key, recipient);
        return {
          formKey: entry.key,
          formLabel: entry.label,
          recipient,
          subject: row?.subject ?? defaults.subject,
          htmlBody: recipient === 'customer'
            ? ensureCustomerOrderEmailFooter(row?.html_body ?? defaults.htmlBody)
            : row?.html_body ?? defaults.htmlBody,
          updatedAt: row?.updated_at ?? null,
        };
      }));
      const smtpStatus = await getSmtpStatus(pool);
      response.json({
        forms: orderEmailCatalog,
        templates,
        smtpConfigured: smtpStatus.configured,
        salesEmail: smtpStatus.submissionRecipients.join(', '),
      });
    } catch {
      response.status(500).json({ error: 'Unable to load order email templates.' });
    }
  });

  adminRouter.post('/:formKey/:recipient/test', async (request, response) => {
    const formKey = request.params.formKey;
    const recipient = request.params.recipient;
    const to = typeof request.body?.to === 'string' ? request.body.to.trim().toLowerCase() : '';
    if (!orderFormKeys.has(formKey) || (recipient !== 'sales' && recipient !== 'customer')) {
      return response.status(400).json({ error: 'Choose a valid order form and email recipient.' });
    }
    if (!emailPattern.test(to)) {
      return response.status(400).json({ error: 'Enter a valid address for the test email.' });
    }
    const templateInput = parseOrderTemplateInput(request.body || {});
    if (!templateInput) {
      return response.status(400).json({ error: 'Provide an email subject and HTML body before sending a test.' });
    }

    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    try {
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) return response.status(503).json({ error: 'Configure SMTP before sending a test email.' });

      const orderForm = orderEmailCatalog.find((entry) => entry.key === formKey)!;
      const sampleFields = orderEmailSampleFields[formKey as OrderEmailFormKey];
      const variables = buildOrderEmailVariables(
        orderForm.label,
        sampleFields,
        `Test ${orderForm.label}`,
      );
      const subject = renderOrderTemplate(templateInput.subject, variables, false).slice(0, 200);
      const templateHtml = recipient === 'customer'
        ? ensureCustomerOrderEmailFooter(templateInput.htmlBody)
        : templateInput.htmlBody;
      const renderedHtml = renderOrderTemplate(templateHtml, variables, true);
      const html = recipient === 'customer'
        ? ensureCustomerOrderEmailSummary(renderedHtml, variables.order_summary_html)
        : ensureSalesOrderEmailFields(renderedHtml, variables.fields_html);

      transporter = createSmtpTransporter(smtp);
      await transporter.sendMail({
        from: smtp.fromEmail,
        to,
        subject: `[TEST] ${subject}`,
        html,
      });
      response.json({ sent: true, to });
    } catch {
      console.warn(`Order email test delivery failed for ${formKey}.`);
      response.status(502).json({ error: 'Unable to send the test email. Check the SMTP connection and try again.' });
    } finally {
      transporter?.close();
    }
  });

  adminRouter.put('/:formKey/:recipient', async (request, response) => {
    const formKey = request.params.formKey;
    const recipient = request.params.recipient;
    if (!orderFormKeys.has(formKey) || (recipient !== 'sales' && recipient !== 'customer')) {
      return response.status(400).json({ error: 'Choose a valid order form and email recipient.' });
    }
    const input = parseOrderTemplateInput(request.body || {});
    if (!input) return response.status(400).json({ error: 'Provide an email subject and HTML body under 30,000 characters.' });
    try {
      const saved = await pool.query(
        `INSERT INTO order_email_templates (form_key, recipient_type, subject, html_body, updated_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (form_key, recipient_type)
         DO UPDATE SET subject = EXCLUDED.subject, html_body = EXCLUDED.html_body,
                       updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING form_key, recipient_type, subject, html_body, updated_at`,
        [formKey, recipient, input.subject, input.htmlBody, (request as AuthRequest).authUser!.id],
      );
      response.json({ template: saved.rows[0] });
    } catch {
      response.status(500).json({ error: 'Unable to save the order email template.' });
    }
  });

  router.use('/admin', adminRouter);
  return router;
}

export async function sendAffiliateWelcomeEmail(
  pool: Pool,
  user: AuthUser,
  profile: ReferralEmailProfile,
): Promise<AffiliateWelcomeEmailStatus> {
  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return 'not_configured';

    const templateResult = await pool.query<AffiliateEmailTemplate>(
      `SELECT id, subject, html_body
       FROM affiliate_email_templates
       WHERE is_active = TRUE AND send_on_signup = TRUE
       LIMIT 1`,
    );
    const template = templateResult.rows[0];
    if (!template) return 'no_template';

    const landingPath = profile.landing_path || '/';
    const variables = {
      first_name: user.first_name,
      last_name: user.last_name,
      full_name: [user.first_name, user.last_name].filter(Boolean).join(' '),
      email: user.email,
      referral_code: profile.referral_code,
      referral_link: `${publicSiteOrigin}${landingPath}?ref=${encodeURIComponent(profile.referral_code)}`,
      dashboard_url: `${publicSiteOrigin}/referral/dashboard`,
    };
    const subject = renderTemplate(template.subject, variables, false).slice(0, 200);
    const html = renderTemplate(template.html_body, variables, true);

    transporter = createSmtpTransporter(smtp);
    await transporter.sendMail({ from: smtp.fromEmail, to: user.email, subject, html });
    return 'sent';
  } catch {
    console.warn('Affiliate welcome email delivery failed.');
    return 'failed';
  } finally {
    transporter?.close();
  }
}

export type AffiliateApprovalEmailProfile = {
  email: string;
  display_name: string;
  referral_code: string;
  landing_path: string;
};

export async function sendAffiliateApprovalEmail(
  pool: Pool,
  profile: AffiliateApprovalEmailProfile,
): Promise<AffiliateWelcomeEmailStatus> {
  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return 'not_configured';

    const templateResult = await pool.query<AffiliateEmailTemplate>(
      `SELECT id, subject, html_body
       FROM affiliate_email_templates
       WHERE is_active = TRUE AND send_on_approval = TRUE
       LIMIT 1`,
    );
    const template = templateResult.rows[0];
    if (!template) return 'no_template';

    const nameParts = profile.display_name.trim().split(/\s+/).filter(Boolean);
    const firstName = nameParts[0] || 'there';
    const lastName = nameParts.slice(1).join(' ');
    const referralUrl = new URL(profile.landing_path || '/', publicSiteOrigin);
    referralUrl.searchParams.set('ref', profile.referral_code);
    const variables = {
      first_name: firstName,
      last_name: lastName,
      full_name: profile.display_name,
      email: profile.email,
      referral_code: profile.referral_code,
      referral_link: referralUrl.toString(),
      dashboard_url: `${publicSiteOrigin}/referral/dashboard`,
    };
    const subject = renderTemplate(template.subject, variables, false).slice(0, 200);
    const html = renderTemplate(template.html_body, variables, true);

    transporter = createSmtpTransporter(smtp);
    await transporter.sendMail({ from: smtp.fromEmail, to: profile.email, subject, html });
    return 'sent';
  } catch {
    console.warn('Affiliate approval email delivery failed.');
    return 'failed';
  } finally {
    transporter?.close();
  }
}

type EmailTemplateInput = {
  name: string;
  subject: string;
  htmlBody: string;
  isActive: boolean;
  sendOnSignup: boolean;
  sendOnApproval: boolean;
};

const parseEmailTemplateInput = (body: Record<string, unknown>): EmailTemplateInput | null => {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200) : '';
  const htmlBody = typeof body.htmlBody === 'string' ? body.htmlBody : '';
  const isActive = body.isActive;
  const sendOnSignup = body.sendOnSignup;
  const sendOnApproval = body.sendOnApproval === true;
  if (
    !name || !subject || !htmlBody.trim() || htmlBody.length > 30000
    || typeof isActive !== 'boolean' || typeof sendOnSignup !== 'boolean'
    || (body.sendOnApproval !== undefined && typeof body.sendOnApproval !== 'boolean')
    || ((sendOnSignup || sendOnApproval) && !isActive)
  ) return null;
  return { name, subject, htmlBody, isActive, sendOnSignup, sendOnApproval };
};

const createTemplateSlug = (name: string) => {
  const base = name.normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'email-template';
  return `${base}-${crypto.randomBytes(4).toString('hex')}`;
};

export function createAdminCustomerApplicationEmailTemplateRouter(
  pool: Pool,
  createTransporter: typeof createSmtpTransporter = createSmtpTransporter,
) {
  const router = Router();
  const limitCustomerApplicationEmailTest = createRateLimiter('admin-customer-application-email-test', 5, 10 * 60 * 1000);
  router.use(requireAdmin);

  router.get('/template', async (_request, response) => {
    try {
      const result = await pool.query<{
        subject: string;
        html_body: string;
        updated_at: string;
      }>(
        `SELECT subject, html_body, updated_at
         FROM customer_application_email_templates
         WHERE template_key = 'completed'`,
      );
      const row = result.rows[0];
      response.json({
        template: row
          ? { subject: row.subject, htmlBody: normalizeCustomerApplicationCompletionEmailHtml(row.html_body), updatedAt: row.updated_at }
          : {
            ...defaultCustomerApplicationCompletionTemplate,
            htmlBody: normalizeCustomerApplicationCompletionEmailHtml(defaultCustomerApplicationCompletionTemplate.htmlBody),
            updatedAt: null,
          },
      });
    } catch {
      response.status(500).json({ error: 'Unable to load the customer application email template.' });
    }
  });

  router.put('/template', async (request, response) => {
    const subject = typeof request.body?.subject === 'string'
      ? request.body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200)
      : '';
    const htmlBody = typeof request.body?.htmlBody === 'string' ? request.body.htmlBody.trim() : '';
    if (!subject || !htmlBody || htmlBody.length > 30000) {
      return response.status(400).json({ error: 'Provide an email subject and HTML body under 30,000 characters.' });
    }
    const requiredPlaceholders = ['{{order_reference}}', '{{order_summary_html}}', '{{amount_due_now}}', '{{monthly_recurring}}', '{{payfast_payment_option_html}}'];
    if (requiredPlaceholders.some((placeholder) => !htmlBody.includes(placeholder))) {
      return response.status(400).json({ error: 'Keep the order reference, order summary, payment totals and PayFast payment option in the email.' });
    }
    const normalizedHtmlBody = normalizeCustomerApplicationCompletionEmailHtml(htmlBody);
    try {
      const result = await pool.query<{
        subject: string;
        html_body: string;
        updated_at: string;
      }>(
        `INSERT INTO customer_application_email_templates
           (template_key, subject, html_body, updated_by)
         VALUES ('completed', $1, $2, $3)
         ON CONFLICT (template_key)
         DO UPDATE SET subject = EXCLUDED.subject, html_body = EXCLUDED.html_body,
                       updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING subject, html_body, updated_at`,
        [subject, normalizedHtmlBody, (request as AuthRequest).authUser!.id],
      );
      const row = result.rows[0];
      return response.json({
        saved: true,
        template: { subject: row.subject, htmlBody: normalizeCustomerApplicationCompletionEmailHtml(row.html_body), updatedAt: row.updated_at },
      });
    } catch {
      return response.status(500).json({ error: 'Unable to save the customer application email template.' });
    }
  });

  router.post('/test', limitCustomerApplicationEmailTest, async (request, response) => {
    const to = typeof request.body?.to === 'string' ? request.body.to.trim().toLowerCase() : '';
    if (to.length > 254 || !emailPattern.test(to)) {
      return response.status(400).json({ error: 'Enter a valid address for the test email.' });
    }

    let template: { subject: string; htmlBody: string };
    try {
      const result = await pool.query<{ subject: string; html_body: string }>(
        `SELECT subject, html_body
         FROM customer_application_email_templates
         WHERE template_key = 'completed'
         LIMIT 1`,
      );
      template = result.rows[0]
        ? { subject: result.rows[0].subject, htmlBody: result.rows[0].html_body }
        : defaultCustomerApplicationCompletionTemplate;
    } catch {
      return response.status(500).json({ error: 'Unable to load the saved customer email template.' });
    }

    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    try {
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) return response.status(503).json({ error: 'Configure SMTP before sending a test email.' });

      const sampleVariables = {
        customer_name: 'Alex Example',
        order_reference: 'IPT-TEST-000001',
        order_name: 'Hosted PBX order',
        order_summary_html: '<div style="padding:16px;border:1px solid #dbeafe;border-radius:10px;background:#f8fbff;font-family:Arial,sans-serif"><p>Plan / package: Hosted PBX Business</p><p>Numbers to port: 010 555 0123</p></div>',
        amount_due_now: 'R1,248.00',
        monthly_recurring: 'R899.00',
        payfast_payment_option_html: '<p>PayFast checkout preview — no payment will be taken from this test email.</p>',
      };
      const normalizedHtml = normalizeCustomerApplicationCompletionEmailHtml(template.htmlBody);
      const html = renderCustomerApplicationCompletionTemplate(normalizedHtml, sampleVariables, true);
      const subject = renderCustomerApplicationCompletionTemplate(template.subject, sampleVariables, false).slice(0, 200);

      transporter = createTransporter(smtp);
      await transporter.sendMail({
        from: smtp.fromEmail,
        to,
        subject: `[TEST] ${subject}`.slice(0, 200),
        html,
        text: htmlToPlainText(html),
      });
      return response.json({ sent: true, to });
    } catch {
      console.warn('Customer application email template test delivery failed.');
      return response.status(502).json({ error: 'Unable to send the test email. Check the SMTP settings and try again.' });
    } finally {
      transporter?.close();
    }
  });

  return router;
}

export function createAdminEmailRouter(pool: Pool) {
  const router = Router();
  const limitAffiliateEmailTest = createRateLimiter('admin-affiliate-email-test', 10, 10 * 60 * 1000);
  router.use(requireAdmin);

  router.post('/test', limitAffiliateEmailTest, async (request, response) => {
    const to = typeof request.body?.to === 'string' ? request.body.to.trim().toLowerCase() : '';
    const subjectInput = typeof request.body?.subject === 'string'
      ? request.body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200)
      : '';
    const htmlBody = typeof request.body?.htmlBody === 'string' ? request.body.htmlBody.trim() : '';
    if (!emailPattern.test(to) || !subjectInput || !htmlBody || htmlBody.length > 30000) {
      return response.status(400).json({ error: 'Enter a valid test email address and complete the subject and HTML body.' });
    }

    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    try {
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) return response.status(503).json({ error: 'Configure SMTP before sending a test email.' });

      transporter = createSmtpTransporter(smtp);
      await transporter.sendMail({
        from: smtp.fromEmail,
        to,
        subject: `[TEST] ${renderTemplate(subjectInput, sampleAffiliateEmailVariables, false)}`,
        html: renderTemplate(htmlBody, sampleAffiliateEmailVariables, true),
      });
      response.json({ sent: true, to });
    } catch {
      console.warn('Affiliate email template test delivery failed.');
      response.status(502).json({ error: 'Unable to send the test email. Check the SMTP connection and try again.' });
    } finally {
      transporter?.close();
    }
  });

  router.get('/', async (_request, response) => {
    try {
      const result = await pool.query(
        `SELECT id, name, slug, subject, html_body, is_active, send_on_signup, send_on_approval, created_at, updated_at
         FROM affiliate_email_templates
         ORDER BY send_on_signup DESC, send_on_approval DESC, updated_at DESC`,
      );
      response.json({
        templates: result.rows,
        smtpConfigured: (await getSmtpStatus(pool)).configured,
      });
    } catch {
      response.status(500).json({ error: 'Unable to load email templates.' });
    }
  });

  router.post('/', async (request, response) => {
    const input = parseEmailTemplateInput(request.body || {});
    if (!input) return response.status(400).json({ error: 'Provide a name, subject and HTML body. Welcome templates must be active.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (input.sendOnSignup) {
        await client.query(
          `UPDATE affiliate_email_templates
           SET send_on_signup = FALSE, updated_at = NOW()
           WHERE is_active = TRUE AND send_on_signup = TRUE`,
        );
      }
      if (input.sendOnApproval) {
        await client.query(
          `UPDATE affiliate_email_templates
           SET send_on_approval = FALSE, updated_at = NOW()
           WHERE is_active = TRUE AND send_on_approval = TRUE`,
        );
      }
      const result = await client.query(
        `INSERT INTO affiliate_email_templates
           (name, slug, subject, html_body, is_active, send_on_signup, send_on_approval, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         RETURNING id, name, slug, subject, html_body, is_active, send_on_signup, send_on_approval, created_at, updated_at`,
        [
          input.name,
          createTemplateSlug(input.name),
          input.subject,
          input.htmlBody,
          input.isActive,
          input.sendOnSignup,
          input.sendOnApproval,
          (request as AuthRequest).authUser!.id,
        ],
      );
      await client.query('COMMIT');
      response.status(201).json({ template: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        return response.status(409).json({ error: 'An active email template is already selected for that trigger, or the template could not be saved.' });
      }
      response.status(500).json({ error: 'Unable to save the email template.' });
    } finally {
      client.release();
    }
  });

  router.patch('/:id', async (request, response) => {
    const id = Number(request.params.id);
    const input = parseEmailTemplateInput(request.body || {});
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'Invalid email template.' });
    if (!input) return response.status(400).json({ error: 'Provide a name, subject and HTML body. Welcome templates must be active.' });
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      if (input.sendOnSignup) {
        await client.query(
          `UPDATE affiliate_email_templates
           SET send_on_signup = FALSE, updated_at = NOW()
           WHERE id <> $1 AND is_active = TRUE AND send_on_signup = TRUE`,
          [id],
        );
      }
      if (input.sendOnApproval) {
        await client.query(
          `UPDATE affiliate_email_templates
           SET send_on_approval = FALSE, updated_at = NOW()
           WHERE id <> $1 AND is_active = TRUE AND send_on_approval = TRUE`,
          [id],
        );
      }
      const result = await client.query(
        `UPDATE affiliate_email_templates
         SET name = $1, subject = $2, html_body = $3, is_active = $4,
             send_on_signup = $5, send_on_approval = $6, updated_at = NOW()
         WHERE id = $7
         RETURNING id, name, slug, subject, html_body, is_active, send_on_signup, send_on_approval, created_at, updated_at`,
        [input.name, input.subject, input.htmlBody, input.isActive, input.sendOnSignup, input.sendOnApproval, id],
      );
      if (!result.rowCount) {
        await client.query('ROLLBACK');
        return response.status(404).json({ error: 'Email template not found.' });
      }
      await client.query('COMMIT');
      response.json({ template: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        return response.status(409).json({ error: 'An active email template is already selected for that trigger.' });
      }
      response.status(500).json({ error: 'Unable to update the email template.' });
    } finally {
      client.release();
    }
  });

  router.delete('/:id', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) return response.status(400).json({ error: 'Invalid email template.' });
    try {
      const existing = await pool.query<{ slug: string; send_on_signup: boolean; send_on_approval: boolean }>(
        'SELECT slug, send_on_signup, send_on_approval FROM affiliate_email_templates WHERE id = $1',
        [id],
      );
      if (!existing.rowCount) return response.status(404).json({ error: 'Email template not found.' });
      if (['welcome', 'approval-welcome'].includes(existing.rows[0].slug)
        || existing.rows[0].send_on_signup || existing.rows[0].send_on_approval) {
        return response.status(409).json({ error: 'Disable or replace this welcome template before deleting it.' });
      }
      await pool.query('DELETE FROM affiliate_email_templates WHERE id = $1', [id]);
      response.json({ deleted: true });
    } catch {
      response.status(500).json({ error: 'Unable to delete the email template.' });
    }
  });

  return router;
}

export function createAdminSmtpSettingsRouter(pool: Pool) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      response.json(await getSmtpStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to load SMTP settings. Re-enter the settings to replace them.' });
    }
  });

  router.put('/', async (request, response) => {
    const body = request.body || {};
    const host = typeof body.host === 'string' ? body.host.trim().toLowerCase() : '';
    const port = typeof body.port === 'number' ? body.port : Number(body.port);
    const secure = body.secure;
    const username = typeof body.username === 'string' ? body.username.trim() : '';
    const fromEmailInput = typeof body.fromEmail === 'string' ? body.fromEmail.trim() : '';
    const fromEmail = fromEmailInput || username;
    const submittedPassword = typeof body.password === 'string' ? body.password : '';
    const requestedRecipients = body.submissionRecipients === undefined
      ? null
      : normalizeSubmissionRecipients(body.submissionRecipients);

    if (
      !/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)(?:\.(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?))*$/i.test(host)
      || !Number.isInteger(port) || port < 1 || port > 65535
      || typeof secure !== 'boolean'
      || !username || username.length > 254
      || !emailPattern.test(fromEmail)
      || submittedPassword.length > 512
      || (body.submissionRecipients !== undefined && !requestedRecipients)
    ) {
      return response.status(400).json({ error: 'Enter valid SMTP details and at least one valid submission recipient email address.' });
    }

    let password = submittedPassword;
    if (!password) {
      try {
        const current = await resolveSmtpConfig(pool);
        if (current?.username === username) password = current.password;
      } catch {
        // A new password can replace settings encrypted with an older SESSION_SECRET.
      }
    }
    if (!password) {
      return response.status(400).json({ error: 'Enter the SMTP password, or leave it blank only when keeping a saved account.' });
    }

    let savedRecipients = getDefaultSubmissionRecipients();
    if (!requestedRecipients) {
      try {
        savedRecipients = (await getSmtpStatus(pool)).submissionRecipients;
      } catch {
        // Keep the default recipients if the existing settings cannot be read.
      }
    }
    const submissionRecipients = requestedRecipients || savedRecipients;
    const settings: SmtpSettingsPayload = { host, port, secure, username, password, fromEmail, submissionRecipients };
    try {
      await pool.query(
        `INSERT INTO affiliate_smtp_settings (id, encrypted_payload, updated_by)
         VALUES (1, $1, $2)
         ON CONFLICT (id) DO UPDATE
           SET encrypted_payload = EXCLUDED.encrypted_payload,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
        [encryptSmtpSettings(settings), (request as AuthRequest).authUser!.id],
      );
      response.json(await getSmtpStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to save SMTP settings securely.' });
    }
  });

  router.post('/test', async (_request, response) => {
    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    try {
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) return response.status(409).json({ error: 'Save SMTP settings before testing the connection.' });
      transporter = createSmtpTransporter(smtp);
      await transporter.verify();
      response.json({ verified: true, sentEmail: false });
    } catch {
      response.status(400).json({ error: 'SMTP connection failed. Check the host, port, security mode, username and password.' });
    } finally {
      transporter?.close();
    }
  });

  return router;
}
