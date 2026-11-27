import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import { createSmtpTransporter, emailPattern, resolveSmtpConfig } from './smtpSettings';

const escapeHtml = (value: string) => value
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const fieldLabel = (key: string) => key
  .replace(/^_/, '')
  .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
  .replace(/[_-]+/g, ' ')
  .replace(/\b\w/g, (letter) => letter.toUpperCase());

export type SubmissionEmailResult = {
  configured: boolean;
  sent: boolean;
  recipientCount: number;
};

export type SubmissionConfirmationResult = {
  configured: boolean;
  sent: boolean;
};

export type SubmissionDeliveryFailure = 'sales_notification' | 'customer_confirmation';

const sensitiveSubmissionField = (key: string) =>
  /(password|passcode|token|secret|authorization|bank|accountnumber|cardnumber|cvv|securitycode)/i
    .test(key.replace(/[^a-z0-9]/gi, ''));

const submissionRows = (fields: Record<string, unknown>, includePrivacy = true) => Object.entries(fields)
  .filter(([key, value]) => !key.startsWith('_') && (includePrivacy || key !== 'privacy') && !sensitiveSubmissionField(key) && value !== null && value !== undefined)
  .map(([key, value]) => {
    const text = String(value).slice(0, 4000);
    return {
      label: fieldLabel(key),
      value: text,
      html: `<tr><th align="left" style="padding:9px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px">${escapeHtml(fieldLabel(key))}</th><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap">${escapeHtml(text)}</td></tr>`,
    };
  });

export async function sendSubmissionNotification(
  pool: Pool,
  fields: Record<string, unknown>,
  sourcePath: string,
  formName?: string,
): Promise<SubmissionEmailResult> {
  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return { configured: false, sent: false, recipientCount: 0 };

    const rows = submissionRows(fields);
    const name = (formName || String(fields._subject || fields.service || fields.interest || 'Website form'))
      .replace(/[\r\n]+/g, ' ')
      .slice(0, 180);
    const subject = `New IPT One submission: ${name}`.slice(0, 200);
    const emailEntry = Object.entries(fields).find(([key, value]) =>
      ['email', 'emailaddress', 'customeremail', '_replyto'].includes(key.toLowerCase().replace(/[_\s-]/g, ''))
      && typeof value === 'string'
      && emailPattern.test(value),
    );
    const email = emailEntry?.[1] as string | undefined;
    const safePath = escapeHtml(sourcePath.slice(0, 300) || '/');
    const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
      <main style="max-width:640px;margin:auto;padding:24px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
        <h1 style="font-size:20px;margin:0 0 8px">New website submission</h1>
        <p style="margin:0 0 18px;color:#64748b;font-size:13px">Form: ${escapeHtml(name)} · Page: ${safePath}</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows.map((row) => row.html).join('')}</table>
      </main>
    </body></html>`;
    const text = [
      `New IPT One submission: ${name}`,
      `Page: ${sourcePath}`,
      ...rows.map(({ label, value }) => `${label}: ${value}`),
    ].join('\n');

    transporter = createSmtpTransporter(smtp);
    const results = await Promise.allSettled(smtp.submissionRecipients.map((recipient) => transporter!.sendMail({
      from: smtp.fromEmail,
      to: recipient,
      ...(email ? { replyTo: email } : {}),
      subject,
      html,
      text,
    })));
    const sent = results.length > 0 && results.every((result) => result.status === 'fulfilled');
    return { configured: true, sent, recipientCount: smtp.submissionRecipients.length };
  } catch {
    console.warn('Website submission email delivery failed.');
    return { configured: true, sent: false, recipientCount: 0 };
  } finally {
    transporter?.close();
  }
}

export async function sendSubmissionConfirmation(
  pool: Pool,
  fields: Record<string, unknown>,
): Promise<SubmissionConfirmationResult> {
  const address = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
  if (!emailPattern.test(address) || address.length > 254) {
    return { configured: true, sent: false };
  }

  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return { configured: false, sent: false };

    const subjectValue = typeof fields._subject === 'string' ? fields._subject : 'Website request';
    const requestType = subjectValue.startsWith('New Wholesale Partner Application')
      ? 'wholesale partner application'
      : subjectValue === 'New Service Inquiry: VoIP Billing Platform Demo'
        ? 'VoIP billing platform demo request'
        : subjectValue === 'New Service Inquiry: Wholesale Rate Sheet Request'
          ? 'wholesale rate sheet request'
          : subjectValue.startsWith('New Service Inquiry: ')
            ? `service enquiry about ${subjectValue.slice('New Service Inquiry: '.length).replace(/[\r\n]+/g, ' ').trim().slice(0, 120) || 'a service'}`
            : 'website request';
    const rows = submissionRows(fields, false);
    const html = `<!doctype html><html lang="en"><body style="margin:0;padding:24px;background:#f1f5f9;font-family:Arial,sans-serif;color:#172033">
      <main style="max-width:640px;margin:auto;padding:24px;background:#fff;border:1px solid #e2e8f0;border-radius:12px">
        <h1 style="font-size:20px;margin:0 0 12px">We received your request</h1>
        <p style="margin:0 0 18px;color:#475569">This is a copy of your ${escapeHtml(requestType)} submitted to IPT One. Our team will review it and contact you.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows.map((row) => row.html).join('')}</table>
      </main>
    </body></html>`;
    const text = [
      'We received your request',
      `This is a copy of your ${requestType} submitted to IPT One. Our team will review it and contact you.`,
      '',
      ...rows.map(({ label, value }) => `${label}: ${value}`),
    ].join('\n');

    transporter = createSmtpTransporter(smtp);
    await transporter.sendMail({
      from: smtp.fromEmail,
      to: address,
      subject: `IPT One received your ${requestType}`.slice(0, 200),
      html,
      text,
    });
    return { configured: true, sent: true };
  } catch {
    console.warn('Customer submission confirmation email delivery failed.');
    return { configured: true, sent: false };
  } finally {
    transporter?.close();
  }
}
