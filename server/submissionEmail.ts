import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import { createSmtpTransporter, emailPattern, resolveSmtpConfig } from './smtpSettings';
import {
  defaultWebsiteEmailTemplate,
  getWebsiteEmailFormKey,
  renderWebsiteEmailTemplate,
  type WebsiteEmailFormKey,
  type WebsiteEmailRecipient,
  type WebsiteEmailTemplate,
} from '../websiteEmailTemplates';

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

const submissionDeliveryFailureLabel: Record<SubmissionDeliveryFailure, string> = {
  sales_notification: 'Sales notification',
  customer_confirmation: 'Applicant confirmation',
};

export async function sendSubmissionFailureAlert(
  pool: Pool,
  submissionId: number,
  failure: SubmissionDeliveryFailure,
): Promise<boolean> {
  const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
  if (!Number.isSafeInteger(submissionId) || submissionId < 1 || !emailPattern.test(adminEmail)) return false;

  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return false;

    transporter = createSmtpTransporter(smtp);
    await transporter.sendMail({
      from: smtp.fromEmail,
      to: adminEmail,
      subject: `Wholesale email delivery failed: ${submissionDeliveryFailureLabel[failure]} (submission #${submissionId})`,
      text: [
        'A wholesale email delivery failed.',
        `Failure type: ${submissionDeliveryFailureLabel[failure]}.`,
        `Submission ID: #${submissionId}.`,
        'Review the submission in the IPT One admin dashboard.',
      ].join('\n'),
    });
    return true;
  } catch {
    console.warn('Wholesale submission failure alert could not be sent.');
    return false;
  } finally {
    transporter?.close();
  }
}

export async function loadWebsiteEmailTemplate(
  pool: Pool,
  formKey: WebsiteEmailFormKey,
  recipient: WebsiteEmailRecipient,
): Promise<WebsiteEmailTemplate> {
  try {
    const result = await pool.query<{ subject: string; html_body: string; updated_at: string }>(
      `SELECT subject, html_body, updated_at
       FROM submission_email_templates
       WHERE form_key = $1 AND recipient_type = $2`,
      [formKey, recipient],
    );
    const saved = result.rows[0];
    if (saved) {
      return {
        formKey,
        formLabel: defaultWebsiteEmailTemplate(formKey, recipient).formLabel,
        recipient,
        subject: saved.subject,
        htmlBody: saved.html_body,
        updatedAt: saved.updated_at,
      };
    }
  } catch {
    console.warn('Saved website email template could not be loaded; using the built-in template.');
  }
  return defaultWebsiteEmailTemplate(formKey, recipient);
}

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

    const formKey = getWebsiteEmailFormKey(fields, sourcePath);
    const template = await loadWebsiteEmailTemplate(pool, formKey, 'sales');
    const message = renderWebsiteEmailTemplate(template, fields, sourcePath, formKey, 'sales', formName);
    const replyTo = Object.entries(fields).find(([key, value]) => (
      ['email', 'emailaddress', 'customeremail', '_replyto'].includes(key.toLowerCase().replace(/[_\s-]/g, ''))
      && typeof value === 'string'
      && emailPattern.test(value)
    ))?.[1] as string | undefined;

    transporter = createSmtpTransporter(smtp);
    const results = await Promise.allSettled(smtp.submissionRecipients.map((recipient) => transporter!.sendMail({
      from: smtp.fromEmail,
      to: recipient,
      ...(replyTo ? { replyTo } : {}),
      subject: message.subject,
      html: message.html,
      text: message.text,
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
  sourcePath = '/',
): Promise<SubmissionConfirmationResult> {
  const address = typeof fields.email === 'string' ? fields.email.trim().toLowerCase() : '';
  if (!emailPattern.test(address) || address.length > 254) {
    return { configured: true, sent: false };
  }

  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
    const smtp = await resolveSmtpConfig(pool);
    if (!smtp) return { configured: false, sent: false };

    const formKey = getWebsiteEmailFormKey(fields, sourcePath);
    const template = await loadWebsiteEmailTemplate(pool, formKey, 'customer');
    const message = renderWebsiteEmailTemplate(template, fields, sourcePath, formKey, 'customer');

    transporter = createSmtpTransporter(smtp);
    await transporter.sendMail({
      from: smtp.fromEmail,
      to: address,
      subject: message.subject,
      html: message.html,
      text: message.text,
    });
    return { configured: true, sent: true };
  } catch {
    console.warn('Customer submission confirmation email delivery failed.');
    return { configured: true, sent: false };
  } finally {
    transporter?.close();
  }
}
