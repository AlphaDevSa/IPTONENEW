import crypto from 'node:crypto';
import { Router, type Request } from 'express';
import type { Pool } from 'pg';
import { FORMSPREE_FORWARD_URL, PBX_SIGNUP_CONFIRMATION_URL } from '../config';
import { landlineCityPages } from '../landlineCityPages';
import { isValidTenDigitTelephone } from '../telephoneValidation';
import { createRateLimiter, requireAdmin } from './auth';
import { sendSubmissionConfirmation, sendSubmissionFailureAlert, sendSubmissionNotification } from './submissionEmail';
import type { SubmissionConfirmationResult, SubmissionDeliveryFailure } from './submissionEmail';

export type FormSubmissionChannel = 'formspree' | 'order_email' | 'affiliate_signup';
export type FormSubmissionStatus = 'received' | 'email_pending' | 'sent' | 'delivery_failed';

type FormFields = Record<string, string>;

export const FORM_SUBMISSION_RETENTION_DAYS = 90;
const sensitiveFieldName = /(password|passcode|token|secret|authorization|bank|accountnumber|cardnumber|cvv|securitycode)/i;
const MAX_FIELDS = 80;
const MAX_FIELD_LENGTH = 4000;
const MAX_TOTAL_LENGTH = 32000;

export function sanitizeSubmissionFields(value: unknown): FormFields {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Submission fields are required.');
  }
  const fields: FormFields = {};
  let totalLength = 0;
  for (const [rawKey, rawValue] of Object.entries(value as Record<string, unknown>).slice(0, MAX_FIELDS)) {
    const key = rawKey.trim().slice(0, 100);
    const normalizedKey = key.replace(/[^a-z0-9]/gi, '');
    if (!key || sensitiveFieldName.test(normalizedKey)) continue;
    if (rawValue === null || rawValue === undefined) continue;
    if (typeof rawValue === 'object' && !Array.isArray(rawValue)) continue;
    const text = (Array.isArray(rawValue) ? rawValue.filter((part) => typeof part === 'string' || typeof part === 'number' || typeof part === 'boolean').join(', ') : String(rawValue))
      .trim()
      .slice(0, MAX_FIELD_LENGTH);
    totalLength += text.length;
    if (totalLength > MAX_TOTAL_LENGTH) throw new Error('Submission is too large.');
    fields[key] = text;
  }
  if (!Object.keys(fields).length) throw new Error('Submission fields are required.');
  return fields;
}

const formNameFor = (fields: FormFields) =>
  (fields._subject || fields.service || fields.interest || 'Website form').trim().slice(0, 180) || 'Website form';

const emailFor = (fields: FormFields) => {
  const entry = Object.entries(fields).find(([key, value]) => (
    (key.replace(/[^a-z]/gi, '').toLowerCase().endsWith('email') || key.toLowerCase() === '_replyto')
    && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)
  ));
  return entry?.[1].toLowerCase() || null;
};

export const sourcePathFor = (request: Request) => {
  const referrer = request.get('referer');
  if (!referrer) return '/';
  try {
    return new URL(referrer).pathname.slice(0, 300) || '/';
  } catch {
    return '/';
  }
};

export async function recordFormSubmission(
  pool: Pool,
  fields: FormFields,
  channel: FormSubmissionChannel,
  sourcePath: string,
  status: FormSubmissionStatus = 'received',
) {
  const captureToken = crypto.randomUUID();
  const result = await pool.query<{ id: number }>(
    `INSERT INTO form_submissions
       (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6, $7)
     RETURNING id`,
    [
      captureToken,
      formNameFor(fields),
      sourcePath.slice(0, 300) || '/',
      emailFor(fields),
      JSON.stringify(fields),
      channel,
      status,
    ],
  );
  return { id: result.rows[0].id, captureToken };
}

export async function updateFormSubmissionStatus(
  pool: Pool,
  id: number,
  status: FormSubmissionStatus,
  failures: SubmissionDeliveryFailure[] = [],
) {
  await pool.query(
    'UPDATE form_submissions SET delivery_status = $1, delivery_failures = $2 WHERE id = $3',
    [status, failures, id],
  );
}

export async function purgeExpiredEnquirySubmissions(pool: Pool) {
  const result = await pool.query(
    `DELETE FROM form_submissions
     WHERE channel = 'formspree'
       AND created_at <= NOW() - ($1::int * INTERVAL '1 day')`,
    [FORM_SUBMISSION_RETENTION_DAYS],
  );
  return result.rowCount || 0;
}

export async function recordAttributedReferralLead(pool: Pool, fields: FormFields, sourcePath: string) {
  const referralCode = [
    fields.affiliate_ref,
    fields.affiliate_id,
    fields.affiliate_agent,
    fields.affiliate_partner,
    fields.agent_id,
    fields.partner_id,
  ].find((value) => typeof value === 'string' && value.trim());
  if (!referralCode) return;

  const rawLandingPath = fields.affiliate_landing_path;
  const landingPath = rawLandingPath?.startsWith('/') ? rawLandingPath.slice(0, 300) : sourcePath;
  await pool.query(
    `INSERT INTO referral_events (profile_id, event_type, landing_path, source, campaign)
     SELECT id, 'lead', $2, $3, $4 FROM referral_profiles
     WHERE referral_code = $1 AND is_active = TRUE`,
    [
      referralCode.trim().slice(0, 40).toUpperCase(),
      landingPath || '/',
      fields.affiliate_source?.trim().slice(0, 80) || 'referral',
      fields.affiliate_campaign?.trim().slice(0, 120) || '',
    ],
  );
}

const limitPublicSubmission = createRateLimiter('public-form-submission', 30, 10 * 60 * 1000);

const nativeSuccessHtml = (confirmationEmail?: string) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Request received | IPT One</title></head><body style="font-family:Arial,sans-serif;margin:0;background:#f3f6fb;color:#172033"><main style="max-width:560px;margin:10vh auto;padding:32px;background:white;border:1px solid #dbe3ef;border-radius:16px"><h1>Thank you — we received your request.</h1><p>${confirmationEmail ? `A copy was emailed to ${escapeHtmlAttribute(confirmationEmail)}. ` : ''}Our team will review it and contact you.</p><a href="https://iptone.co.za" style="color:#2052d5;font-weight:bold">Back to IPT One</a></main></body></html>`;

const isWholesaleConfirmationRequired = (fields: Record<string, unknown>) => {
  const subject = typeof fields._subject === 'string' ? fields._subject : '';
  return subject.startsWith('New Wholesale Partner Application')
    || subject === 'New Service Inquiry: VoIP Billing Platform Demo'
    || subject === 'New Service Inquiry: Wholesale Rate Sheet Request';
};

const isCustomerConfirmationRequired = (fields: Record<string, unknown>) => {
  const subject = typeof fields._subject === 'string' ? fields._subject : '';
  return isWholesaleConfirmationRequired(fields)
    || subject.startsWith('New Service Inquiry: ');
};

const customerConfirmationFailureHtml = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Confirmation not sent | IPT One</title><body style="font-family:Arial,sans-serif;margin:0;background:#f3f6fb;color:#172033"><main style="max-width:600px;margin:10vh auto;padding:32px;background:white;border:1px solid #dbe3ef;border-radius:16px"><h1>We received your request, but couldn’t email your copy.</h1><p>Please do not submit the form again. Contact IPT One if you need confirmation of your request.</p><a href="mailto:info@iptone.co.za">Contact IPT One</a></main></body></html>';

const wholesaleFormValidation = (fields: FormFields) => {
  const subject = fields._subject || '';
  const errors: string[] = [];
  const required = (field: string, label: string) => {
    if (!fields[field]?.trim()) errors.push(`${label} is required.`);
  };
  const validEmail = (value: string) => value.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);

  if (subject.startsWith('New Wholesale Partner Application')) {
    required('companyName', 'Company name');
    required('contactName', 'Contact name');
    required('phone', 'Phone number');
    required('whatsapp_number', 'WhatsApp number');
    if (fields.phone?.trim() && !isValidTenDigitTelephone(fields.phone)) errors.push('Phone number must contain exactly 10 digits.');
    if (fields.whatsapp_number?.trim() && !isValidTenDigitTelephone(fields.whatsapp_number)) errors.push('WhatsApp number must contain exactly 10 digits.');
    required('website', 'Website URL');
    if (fields.website?.trim() && !/^https?:\/\/.+\..+/.test(fields.website.trim())) errors.push('Enter a valid website URL.');
    required('businessDescription', 'Business description');
    if (!fields.email?.trim()) errors.push('Email address is required.');
    else if (!validEmail(fields.email)) errors.push('Enter a valid email address.');
    if (!['0-50k', '50k-250k', '250k-1m', '1m+'].includes(fields.monthlyMinutes || '')) {
      errors.push('Select an estimated monthly voice minutes range.');
    }
  } else if (subject.startsWith('New Service Inquiry: ')) {
    required('name', 'Full name');
    required('company', 'Company name');
    required('phone', 'Phone number');
    required('whatsapp_number', 'WhatsApp number');
    if (fields.phone?.trim() && !isValidTenDigitTelephone(fields.phone)) errors.push('Phone number must contain exactly 10 digits.');
    if (fields.whatsapp_number?.trim() && !isValidTenDigitTelephone(fields.whatsapp_number)) errors.push('WhatsApp number must contain exactly 10 digits.');
    if (!fields.email?.trim()) errors.push('Email address is required.');
    else if (!validEmail(fields.email)) errors.push('Enter a valid email address.');
    required('message', 'Message');
    if (fields.message?.trim() && fields.message.trim().length < 10) errors.push('Message must be at least 10 characters.');
    if (fields.streetAddress !== undefined) {
      required('streetAddress', 'Street address');
      required('suburb', 'Suburb');
      required('city', 'City');
      required('province', 'Province');
      required('postalCode', 'Postal code');
    }
    const serviceName = subject.slice('New Service Inquiry: '.length);
    if (serviceName === 'Call Center Solutions') {
      required('extensions', 'Number of agents or seats');
      required('minutes', 'Estimated monthly minutes');
      required('mobileCli', 'Mobile CLI selection');
      required('numberRotation', 'Number rotation selection');
    }
    if (serviceName === 'BPO and Outsourced Contact Centres') {
      required('agents', 'Number of agents or seats');
      required('minutes', 'Estimated monthly minutes');
      required('mobileCli', 'Mobile CLI selection');
      required('numberRotation', 'Number rotation selection');
    }
    if (serviceName === 'Number Rotation Inquiry') required('numberRotationPackage', 'Number Rotation package');
    if (subject === 'New Service Inquiry: Wholesale Rate Sheet Request'
      && !['Standard', 'Silver', 'Gold', 'Platinum'].includes(fields.tier || '')) {
      errors.push('Select a monthly volume tier.');
    }
  } else {
    return null;
  }

  if (fields.privacy !== 'accepted') errors.push('Accept the privacy policy to continue.');
  return errors;
};

const publicFormRequiredValidation = (fields: FormFields) => {
  const subject = fields._subject || '';
  const errors: string[] = [];
  const required = (field: string, label: string) => {
    if (!fields[field]?.trim()) errors.push(`${label} is required.`);
  };
  const validEmail = (field: string, label: string) => {
    const value = fields[field]?.trim() || '';
    if (!value) errors.push(`${label} is required.`);
    else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) || value.length > 254) errors.push(`Enter a valid ${label.toLowerCase()}.`);
  };
  const validWhatsApp = (field: string, label: string) => {
    required(field, label);
    if (fields[field]?.trim() && !isValidTenDigitTelephone(fields[field])) errors.push(`${label} must contain exactly 10 digits.`);
  };

  if (subject.startsWith('New Website Inquiry: ')) {
    required('name', 'Name');
    validEmail('email', 'Email address');
    validWhatsApp('phone', 'Phone number');
    validWhatsApp('whatsapp_number', 'WhatsApp number');
    required('interest', 'Service interest');
    required('message', 'Message');
    if (fields.message?.trim() && fields.message.trim().length < 10) errors.push('Message must be at least 10 characters.');
    if (fields.privacy !== 'accepted') errors.push('Accept the privacy policy to continue.');
  } else if (subject.includes('Coverage Check:')) {
    required('name', 'Name');
    required('company', 'Company name');
    validEmail('email', 'Email address');
    validWhatsApp('telephone', 'Phone number');
    validWhatsApp('whatsapp_number', 'WhatsApp number');
    for (const [field, label] of [
      ['streetAddress', 'Street address'],
      ['suburb', 'Suburb'],
      ['city', 'City'],
      ['postalCode', 'Postal code'],
      ['province', 'Province'],
      ['premisesType', 'Premises type'],
    ]) required(field, label);
    if (fields.privacy !== 'accepted') errors.push('Accept the privacy policy to continue.');
  } else if (subject.startsWith('New Migration Request:')) {
    required('name', 'Name');
    validEmail('email', 'Email address');
    validWhatsApp('phone', 'Phone number');
    validWhatsApp('whatsapp_number', 'WhatsApp number');
    required('domain', 'Primary domain');
    required('currentProvider', 'Current host');
    if (!fields.websiteCount || !Number.isInteger(Number(fields.websiteCount)) || Number(fields.websiteCount) < 1) {
      errors.push('Enter a valid number of websites.');
    }
    if (fields.privacy !== 'accepted') errors.push('Accept the terms to continue.');
  } else if (subject.endsWith(' Package Request')) {
    required('service', 'Service');
    required('name', 'Full name');
    validEmail('_replyto', 'Email address');
    validWhatsApp('phone', 'Phone number');
    validWhatsApp('whatsapp_number', 'WhatsApp number');
    required('package', 'Package');
    required('location', 'Coverage or delivery area');
    required('message', 'Additional details');
  } else if (subject === 'Domain Search Inquiry') {
    required('query', 'Domain search');
  } else if (subject.startsWith('New Referral from ')) {
    required('referrer_name', 'Your name');
    validEmail('referrer_email', 'Your email address');
    validWhatsApp('referrer_whatsapp', 'Your WhatsApp number');
    required('friend_name', "Friend's name");
    validEmail('friend_email', "Friend's email address");
    validWhatsApp('friend_whatsapp', "Friend's WhatsApp number");
  }

  return errors;
};

const telephoneSubmissionValidation = (fields: FormFields) => {
  const telephoneFieldNames = new Set(Object.keys(fields).filter((key) =>
    /(?:phone|telephone|mobile|whatsapp|cell|contactnumber)(?:number|no)?$/.test(key.toLowerCase().replace(/[_\s-]/g, '')),
  ));
  if (landlineCityPages.some((city) => city.slug === fields.source_city)) telephoneFieldNames.add('phone');
  return [...telephoneFieldNames].flatMap((key) => {
    const value = fields[key]?.trim() || '';
    if (!value) return [`${key} is required.`];
    return isValidTenDigitTelephone(value) ? [] : [`${key} must contain exactly 10 digits.`];
  });
};

const nativeWholesaleValidationHtml = (errors: string[], subject: string) => {
  const retryUrl = subject.startsWith('New Wholesale Partner Application')
    ? '/partners/wholesale#wholesale-application-form'
    : subject === 'New Service Inquiry: VoIP Billing Platform Demo'
      ? '/partners/wholesale/billing-platform#demo'
      : '/partners/wholesale/voice-rates#wholesale-rate-sheet-request';
  const items = errors.map((error) => `<li>${escapeHtmlAttribute(error)}</li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Check your request | IPT One</title></head><body style="font-family:Arial,sans-serif;margin:0;background:#f3f6fb;color:#172033"><main style="max-width:600px;margin:10vh auto;padding:32px;background:#fff;border:1px solid #dbe3ef;border-radius:16px"><h1>Check your request details</h1><p>We did not send your request. Please correct the following and submit the form again:</p><ul>${items}</ul><p>Your entries may still be available if you return using your browser’s Back button.</p><a href="${retryUrl}">Return to the form</a></main></body></html>`;
};

const PBX_SIGNUP_RETRY_PATHS: Record<string, string> = {
  '/services/hosted-pbx/vodia': '#vodia-signup-modal',
  '/services/hosted-pbx/ucx': '#ucx-signup-modal',
  '/services/hosted-pbx/yeastar': '#yeastar-signup-modal',
  '/services/hosted-pbx/bicom-pbx': '#bicom-pbx-signup-modal',
  '/services/hosted-pbx/ipt-hosted-extensions': '#ipt-hosted-extensions-signup-modal',
};

const escapeHtmlAttribute = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/"/g, '&quot;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;');

export const renderNativePbxFailureHtml = (retryPath: string) => {
  const safePath = Object.hasOwn(PBX_SIGNUP_RETRY_PATHS, retryPath)
    ? retryPath
    : '/services/hosted-pbx';
  const retryUrl = `${safePath}${PBX_SIGNUP_RETRY_PATHS[safePath] || ''}`;
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Request not sent | IPT One</title>
</head>
<body style="font-family:Arial,sans-serif;margin:0;background:#f3f6fb;color:#172033">
  <main style="max-width:600px;margin:10vh auto;padding:32px;background:#fff;border:1px solid #dbe3ef;border-radius:16px;box-shadow:0 16px 40px rgba(23,32,51,.08)">
    <a href="/" aria-label="IPT One home" style="color:#2052d5;font-weight:bold;text-decoration:none">IPT One</a>
    <p style="margin:28px 0 8px;color:#2052d5;font-size:13px;font-weight:bold;letter-spacing:.12em;text-transform:uppercase">Hosted PBX sign-up</p>
    <h1 style="margin:0;font-size:30px;line-height:1.2">We couldn’t send your request.</h1>
    <p style="margin:18px 0;color:#4b5563;line-height:1.6">Your request was not sent, so our team has not received it. Please return to your sign-up form and try again.</p>
    <a href="${escapeHtmlAttribute(retryUrl)}" style="display:inline-block;margin-top:8px;padding:14px 20px;border-radius:8px;background:#2052d5;color:#fff;font-weight:bold;text-decoration:none">Return to your sign-up form</a>
    <p style="margin:22px 0 0;color:#6b7280;font-size:14px;line-height:1.6">If the problem continues, call <a href="tel:+27120048444" style="color:#2052d5;font-weight:bold">012 004 8444</a> or email <a href="mailto:info@iptone.co.za" style="color:#2052d5;font-weight:bold">info@iptone.co.za</a>.</p>
  </main>
</body>
</html>`;
};

const nativePbxRetryPathFor = (request: Request) => {
  const referrer = request.get('referer');
  if (!referrer) return '/services/hosted-pbx';
  try {
    const referrerUrl = new URL(referrer);
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (referrerUrl.origin !== new URL(requestOrigin).origin) return '/services/hosted-pbx';
    return Object.hasOwn(PBX_SIGNUP_RETRY_PATHS, referrerUrl.pathname)
      ? referrerUrl.pathname
      : '/services/hosted-pbx';
  } catch {
    return '/services/hosted-pbx';
  }
};

const sendNativeSubmissionFailure = (
  request: Request,
  response: import('express').Response,
  fallbackHtml = '<!doctype html><title>Unable to send request</title><p>We could not send your request. Please try again or contact <a href="mailto:admin@iptone.co.za">IPT One</a>.</p>',
) => {
  if (!request.is('application/x-www-form-urlencoded') && !request.is('multipart/form-data')) return false;
  const isPbxSignup = request.body?._next === PBX_SIGNUP_CONFIRMATION_URL;
  const html = isPbxSignup
    ? renderNativePbxFailureHtml(nativePbxRetryPathFor(request))
    : fallbackHtml;
  response.status(502).type('html').send(html);
  return true;
};

const allowedNextUrl = (value: string | undefined) => {
  if (!value) return null;
  try {
    const url = new URL(value, 'https://iptone.co.za');
    return url.protocol === 'https:' && url.hostname === 'iptone.co.za' ? url.toString() : null;
  } catch {
    return null;
  }
};

export function createFormSubmissionRouter(
  pool: Pool,
  sendNotification: typeof sendSubmissionNotification = sendSubmissionNotification,
  sendConfirmation: (pool: Pool, fields: Record<string, unknown>, sourcePath?: string) => Promise<SubmissionConfirmationResult> = sendSubmissionConfirmation,
  sendFailureAlert: typeof sendSubmissionFailureAlert = sendSubmissionFailureAlert,
) {
  const router = Router();
  const alertWholesaleDeliveryFailures = async (submissionId: number, fields: FormFields, failures: SubmissionDeliveryFailure[]) => {
    if (!isWholesaleConfirmationRequired(fields) || !failures.length) return;
    await Promise.all(failures.map(async (failure) => {
      try {
        await sendFailureAlert(pool, submissionId, failure);
      } catch {
        // Admin alerts must not change the submission response.
      }
    }));
  };

  router.post('/forward', limitPublicSubmission, async (request, response) => {
    let fields: FormFields;
    try {
      fields = sanitizeSubmissionFields(request.body);
    } catch (error) {
      return response.status(400).json({ error: error instanceof Error ? error.message : 'Check the form details and try again.' });
    }

    const validationErrors = [
      ...(wholesaleFormValidation(fields) || []),
      ...publicFormRequiredValidation(fields),
    ];
    if (validationErrors.length) {
      if (request.is('application/x-www-form-urlencoded') || request.is('multipart/form-data')) {
        return response.status(400).type('html').send(nativeWholesaleValidationHtml(validationErrors, fields._subject || ''));
      }
      return response.status(400).json({
        error: 'Please correct the form details and submit again.',
        errors: validationErrors,
      });
    }
    const telephoneErrors = telephoneSubmissionValidation(fields);
    if (telephoneErrors.length) {
      return response.status(400).json({
        error: 'Enter a valid 10-digit telephone number for every phone field.',
        errors: telephoneErrors,
      });
    }

    let submission: { id: number; captureToken: string } | null = null;
    const suppliedToken = typeof request.body?._captureToken === 'string' ? request.body._captureToken : '';
    let sourcePath = sourcePathFor(request);
    if (suppliedToken) {
      try {
        const existing = await pool.query<{
          id: number;
          fields: Record<string, unknown>;
          channel: FormSubmissionChannel;
          source_path: string;
        }>(
          'SELECT id, fields, channel, source_path FROM form_submissions WHERE capture_token = $1',
          [suppliedToken],
        );
        if (!existing.rowCount) return response.status(400).json({ error: 'Unable to match this form submission.' });
        submission = { id: existing.rows[0].id, captureToken: suppliedToken };
        if (existing.rows[0].channel === 'order_email') {
          fields = sanitizeSubmissionFields(existing.rows[0].fields);
          sourcePath = existing.rows[0].source_path;
        }
      } catch {
        return response.status(500).json({ error: 'Unable to prepare this submission for delivery.' });
      }
    } else {
      try {
        submission = await recordFormSubmission(pool, fields, 'formspree', sourcePathFor(request), 'email_pending');
      } catch {
        return response.status(500).json({ error: 'Unable to securely save this submission. Please try again or contact IPT One.' });
      }
    }

    const notification = await sendNotification(pool, fields, sourcePath);
    if (notification.configured) {
      let confirmationSent = true;
      if (notification.sent && isCustomerConfirmationRequired(fields)) {
        confirmationSent = (await sendConfirmation(pool, fields, sourcePath).catch(() => ({ configured: true, sent: false }))).sent;
      }
      const delivered = notification.sent && confirmationSent;
      const failures: SubmissionDeliveryFailure[] = [];
      if (!notification.sent) failures.push('sales_notification');
      if (notification.sent && !confirmationSent) failures.push('customer_confirmation');
      await updateFormSubmissionStatus(pool, submission.id, delivered ? 'sent' : 'delivery_failed', failures);
      if (!delivered) {
        await alertWholesaleDeliveryFailures(submission.id, fields, failures);
        const failureHtml = confirmationSent
          ? '<!doctype html><title>Unable to send request</title><p>We could not deliver your request to the configured IPT One inboxes. Please try again or contact <a href="mailto:admin@iptone.co.za">IPT One</a>.</p>'
          : customerConfirmationFailureHtml;
        if (sendNativeSubmissionFailure(
          request,
          response,
          failureHtml,
        )) return;
        return response.status(502).json({
          error: confirmationSent
            ? 'We could not deliver your request to every configured IPT One inbox. Please try again or contact IPT One.'
            : 'We received your request, but could not email your confirmation copy. Please contact IPT One.',
        });
      }
      await recordAttributedReferralLead(pool, fields, sourcePath).catch(() => undefined);
      if (request.is('application/x-www-form-urlencoded') || request.is('multipart/form-data')) {
        const nextUrl = allowedNextUrl(typeof request.body?._next === 'string' ? request.body._next : undefined);
        if (nextUrl) return response.redirect(303, nextUrl);
        return response.status(200).type('html').send(nativeSuccessHtml(isCustomerConfirmationRequired(fields) ? fields.email : undefined));
      }
      return response.status(200).json({ ok: true });
    }

    try {
      const formspreeResponse = await fetch(FORMSPREE_FORWARD_URL, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(fields),
      });
      const forwarded = formspreeResponse.ok;
      const confirmationSent = forwarded && isCustomerConfirmationRequired(fields)
        ? (await sendConfirmation(pool, fields, sourcePath).catch(() => ({ configured: false, sent: false }))).sent
        : true;
      const sent = forwarded && confirmationSent;
      const failures: SubmissionDeliveryFailure[] = [];
      if (!forwarded) failures.push('sales_notification');
      if (forwarded && isCustomerConfirmationRequired(fields) && !confirmationSent) failures.push('customer_confirmation');
      await updateFormSubmissionStatus(pool, submission.id, sent ? 'sent' : 'delivery_failed', failures);
      if (!sent) await alertWholesaleDeliveryFailures(submission.id, fields, failures);
      if (forwarded) await recordAttributedReferralLead(pool, fields, sourcePath).catch(() => undefined);

      if (request.is('application/x-www-form-urlencoded') || request.is('multipart/form-data')) {
        if (sent) {
          const nextUrl = allowedNextUrl(typeof request.body?._next === 'string' ? request.body._next : undefined);
          if (nextUrl) return response.redirect(303, nextUrl);
          return response.status(200).type('html').send(nativeSuccessHtml(isCustomerConfirmationRequired(fields) ? fields.email : undefined));
        }
        sendNativeSubmissionFailure(
          request,
          response,
          forwarded && !confirmationSent ? customerConfirmationFailureHtml : undefined,
        );
        return;
      }

      const result = await formspreeResponse.json().catch(() => ({}));
      return sent
        ? response.status(200).json(result && typeof result === 'object' ? result : { ok: true })
        : response.status(502).json({
          error: forwarded && !confirmationSent
            ? 'We received your request, but could not email your confirmation copy. Please contact IPT One.'
            : 'We could not send your request. Please try again or contact IPT One.',
        });
    } catch {
      await updateFormSubmissionStatus(pool, submission.id, 'delivery_failed', ['sales_notification']).catch(() => undefined);
      await alertWholesaleDeliveryFailures(submission.id, fields, ['sales_notification']);
      if (sendNativeSubmissionFailure(request, response)) return;
      return response.status(502).json({ error: 'We could not send your request. Please try again or contact IPT One.' });
    }
  });

  return router;
}

export function createAdminFormSubmissionRouter(pool: Pool) {
  const router = Router();
  router.use(requireAdmin);
  router.get('/', async (request, response) => {
    const query = typeof request.query.q === 'string' ? request.query.q.trim().slice(0, 120) : '';
    const formName = typeof request.query.form === 'string' ? request.query.form.trim().slice(0, 180) : '';
    const limit = Math.min(Math.max(Number(request.query.limit) || 50, 1), 100);
    const offset = Math.max(Number(request.query.offset) || 0, 0);
    const params: unknown[] = [];
    const filters: string[] = [];
    if (query) {
      params.push(`%${query}%`);
      filters.push(`(form_name ILIKE $${params.length} OR source_path ILIKE $${params.length} OR submitted_email ILIKE $${params.length} OR fields::text ILIKE $${params.length})`);
    }
    if (formName) {
      params.push(formName);
      filters.push(`form_name = $${params.length}`);
    }
    const where = filters.length ? `WHERE ${filters.join(' AND ')}` : '';
    try {
      await purgeExpiredEnquirySubmissions(pool);
      const count = await pool.query<{ total: number }>(`SELECT COUNT(*)::int AS total FROM form_submissions ${where}`, params);
      const forms = await pool.query<{ form_name: string }>('SELECT DISTINCT form_name FROM form_submissions ORDER BY form_name');
      const rows = await pool.query(
        `SELECT id, form_name, source_path, submitted_email, fields, channel, delivery_status, delivery_failures, created_at
         FROM form_submissions ${where}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset],
      );
      response.json({ submissions: rows.rows, total: count.rows[0].total, forms: forms.rows.map((row) => row.form_name) });
    } catch {
      response.status(500).json({ error: 'Unable to load form submissions.' });
    }
  });

  router.post('/bulk-delete', async (request, response) => {
    const rawIds = request.body?.ids;
    if (!Array.isArray(rawIds) || rawIds.length < 1 || rawIds.length > 100
      || rawIds.some((id: unknown) => !Number.isSafeInteger(id) || Number(id) < 1)) {
      return response.status(400).json({ error: 'Choose between 1 and 100 valid submission records.' });
    }
    const ids = Array.from(new Set(rawIds as number[]));
    try {
      const result = await pool.query<{ id: number }>(
        `DELETE FROM form_submissions
         WHERE id = ANY($1::int[])
         RETURNING id`,
        [ids],
      );
      const deletedIds = result.rows.map((row) => Number(row.id));
      return response.json({ deletedIds, count: deletedIds.length });
    } catch {
      return response.status(500).json({ error: 'Unable to delete the selected submission records.' });
    }
  });

  router.delete('/:id', async (request, response) => {
    const id = Number(request.params.id);
    if (!Number.isSafeInteger(id) || id < 1) {
      return response.status(400).json({ error: 'Invalid submission record.' });
    }
    try {
      const result = await pool.query(
        `DELETE FROM form_submissions
         WHERE id = $1
         RETURNING id`,
        [id],
      );
      if (!result.rowCount) return response.status(404).json({ error: 'Submission record not found.' });
      return response.json({ deleted: true });
    } catch {
      return response.status(500).json({ error: 'Unable to delete the submission record.' });
    }
  });

  router.post('/:id/retry', async (request, response) => {
    const id = Number(request.params.id);
    const failure = request.body?.failure;
    if (!Number.isSafeInteger(id) || id < 1
      || (failure !== 'sales_notification' && failure !== 'customer_confirmation')) {
      return response.status(400).json({ error: 'Choose a valid failed delivery to retry.' });
    }

    const result = await retryWholesaleSubmissionDelivery(pool, id, failure);
    return response.status(result.status).json(result.body);
  });

  return router;
}

type RetryDeliveryResult = {
  status: number;
  body: {
    error?: string;
    delivery_status?: FormSubmissionStatus;
    delivery_failures?: SubmissionDeliveryFailure[];
  };
};

export async function retryWholesaleSubmissionDelivery(
  pool: Pool,
  id: number,
  failure: SubmissionDeliveryFailure,
  sendNotification: typeof sendSubmissionNotification = sendSubmissionNotification,
  sendConfirmation: typeof sendSubmissionConfirmation = sendSubmissionConfirmation,
  sendFailureAlert: typeof sendSubmissionFailureAlert = sendSubmissionFailureAlert,
): Promise<RetryDeliveryResult> {
  try {
    const selected = await pool.query<{
      form_name: string;
      source_path: string;
      fields: Record<string, unknown>;
      channel: FormSubmissionChannel;
      delivery_status: FormSubmissionStatus;
      delivery_failures: SubmissionDeliveryFailure[];
    }>(
      `SELECT form_name, source_path, fields, channel, delivery_status, delivery_failures
       FROM form_submissions WHERE id = $1`,
      [id],
    );
    if (!selected.rowCount) return { status: 404, body: { error: 'Submission not found.' } };

    const submission = selected.rows[0];
    const fields = submission.fields;
    if (submission.channel !== 'formspree' || !fields || typeof fields !== 'object' || Array.isArray(fields)
      || !isWholesaleConfirmationRequired(fields)) {
      return { status: 400, body: { error: 'Only failed wholesale emails can be retried.' } };
    }
    if (submission.delivery_status !== 'delivery_failed' || !submission.delivery_failures?.includes(failure)) {
      return { status: 409, body: { error: 'That email is no longer marked as failed.' } };
    }

    // Claim the retry before sending so a second admin request cannot send it twice.
    const claimed = await pool.query(
      `UPDATE form_submissions
       SET delivery_status = 'email_pending'
       WHERE id = $1 AND channel = 'formspree' AND delivery_status = 'delivery_failed'
         AND $2 = ANY(delivery_failures)
       RETURNING id`,
      [id, failure],
    );
    if (!claimed.rowCount) {
      return { status: 409, body: { error: 'This email is already being retried or is no longer marked as failed.' } };
    }

    let sent = false;
    try {
      if (failure === 'sales_notification') {
        const result = await sendNotification(pool, fields, submission.source_path, submission.form_name);
        sent = result.configured && result.sent;
      } else {
        const result = await sendConfirmation(pool, fields, submission.source_path);
        sent = result.configured && result.sent;
      }
    } catch {
      // Do not expose SMTP credentials or provider responses to the admin API.
      sent = false;
    }

    const failures = sent
      ? submission.delivery_failures.filter((existing) => existing !== failure)
      : submission.delivery_failures;
    const status: FormSubmissionStatus = failures.length ? 'delivery_failed' : 'sent';
    await updateFormSubmissionStatus(pool, id, status, failures);
    if (!sent) {
      try {
        await sendFailureAlert(pool, id, failure);
      } catch {
        // Admin alerts must not change the retry response.
      }
    }

    return sent
      ? { status: 200, body: { delivery_status: status, delivery_failures: failures } }
      : { status: 502, body: { error: 'The email could not be resent. Check the delivery settings and try again.' } };
  } catch {
    return { status: 500, body: { error: 'Unable to retry this email right now.' } };
  }
}
