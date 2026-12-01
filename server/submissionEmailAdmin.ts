import { Router } from 'express';
import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import { requireAdmin, createRateLimiter, type AuthRequest } from './auth';
import { createSmtpTransporter, emailPattern, getSmtpStatus, resolveSmtpConfig } from './smtpSettings';
import {
  defaultWebsiteEmailTemplate,
  ensureWebsiteCustomerEmailBranding,
  isWebsiteEmailFormKey,
  renderWebsiteEmailTemplate,
  websiteEmailSampleFields,
  websiteEmailTemplateCatalog,
  type WebsiteEmailRecipient,
  type WebsiteEmailTemplate,
} from '../websiteEmailTemplates';

const recipients = ['sales', 'customer'] as const;
const validRecipient = (value: string): value is WebsiteEmailRecipient =>
  recipients.includes(value as WebsiteEmailRecipient);
const routeParam = (value: string | string[] | undefined) =>
  Array.isArray(value) ? value[0] || '' : value || '';

const parseTemplateInput = (body: Record<string, unknown>) => {
  const subject = typeof body.subject === 'string'
    ? body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200)
    : '';
  const htmlBody = typeof body.htmlBody === 'string' ? body.htmlBody.trim() : '';
  return subject && htmlBody && htmlBody.length <= 30000 ? { subject, htmlBody } : null;
};

export function createAdminSubmissionEmailRouter(pool: Pool) {
  const router = Router();
  const limitTestEmail = createRateLimiter('admin-submission-email-test', 10, 10 * 60 * 1000);
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      const savedResult = await pool.query<{
        form_key: string;
        recipient_type: WebsiteEmailRecipient;
        subject: string;
        html_body: string;
        updated_at: string;
      }>(
        `SELECT form_key, recipient_type, subject, html_body, updated_at
         FROM submission_email_templates`,
      );
      const saved = new Map(savedResult.rows.map((row) => [`${row.form_key}:${row.recipient_type}`, row]));
      const templates: WebsiteEmailTemplate[] = websiteEmailTemplateCatalog.flatMap(({ key }) =>
        recipients.map((recipient) => {
          const row = saved.get(`${key}:${recipient}`);
          return {
            ...defaultWebsiteEmailTemplate(key, recipient),
            ...(row ? {
              subject: row.subject,
              htmlBody: recipient === 'customer'
                ? ensureWebsiteCustomerEmailBranding(row.html_body)
                : row.html_body,
              updatedAt: row.updated_at,
            } : {}),
          };
        }),
      );
      response.json({
        forms: websiteEmailTemplateCatalog,
        templates,
        smtpConfigured: (await getSmtpStatus(pool)).configured,
      });
    } catch {
      response.status(500).json({ error: 'Unable to load website email templates.' });
    }
  });

  router.put('/:formKey/:recipient', async (request, response) => {
    const formKey = routeParam(request.params.formKey);
    const recipient = routeParam(request.params.recipient);
    if (!isWebsiteEmailFormKey(formKey) || !validRecipient(recipient)) {
      return response.status(400).json({ error: 'Choose a valid website form and email recipient.' });
    }
    const input = parseTemplateInput(request.body || {});
    if (!input) return response.status(400).json({ error: 'Provide an email subject and HTML body under 30,000 characters.' });
    const htmlBody = recipient === 'customer'
      ? ensureWebsiteCustomerEmailBranding(input.htmlBody)
      : input.htmlBody;
    try {
      const result = await pool.query<{
        form_key: string;
        recipient_type: WebsiteEmailRecipient;
        subject: string;
        html_body: string;
        updated_at: string;
      }>(
        `INSERT INTO submission_email_templates (form_key, recipient_type, subject, html_body, updated_by)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (form_key, recipient_type)
         DO UPDATE SET subject = EXCLUDED.subject, html_body = EXCLUDED.html_body,
                       updated_by = EXCLUDED.updated_by, updated_at = NOW()
         RETURNING form_key, recipient_type, subject, html_body, updated_at`,
         [formKey, recipient, input.subject, htmlBody, (request as AuthRequest).authUser!.id],
      );
      response.json({ template: result.rows[0] });
    } catch {
      response.status(500).json({ error: 'Unable to save the website email template.' });
    }
  });

  router.post('/:formKey/:recipient/test', limitTestEmail, async (request, response) => {
    const formKey = routeParam(request.params.formKey);
    const recipient = routeParam(request.params.recipient);
    const to = typeof request.body?.to === 'string' ? request.body.to.trim().toLowerCase() : '';
    if (!isWebsiteEmailFormKey(formKey) || !validRecipient(recipient)) {
      return response.status(400).json({ error: 'Choose a valid website form and email recipient.' });
    }
    if (!emailPattern.test(to)) return response.status(400).json({ error: 'Enter a valid address for the test email.' });
    const input = parseTemplateInput(request.body || {});
    if (!input) return response.status(400).json({ error: 'Provide an email subject and HTML body before sending a test.' });

    let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
    try {
      const smtp = await resolveSmtpConfig(pool);
      if (!smtp) return response.status(503).json({ error: 'Configure SMTP before sending a test email.' });
      const fields = websiteEmailSampleFields[formKey];
      const message = renderWebsiteEmailTemplate(
        input,
        fields,
        `/${formKey}`,
        formKey,
        recipient,
      );
      transporter = createSmtpTransporter(smtp);
      await transporter.sendMail({
        from: smtp.fromEmail,
        to,
        subject: `[TEST] ${message.subject}`.slice(0, 200),
        html: message.html,
        text: message.text,
      });
      response.json({ sent: true, to });
    } catch {
      console.warn(`Website email template test failed for ${formKey}.`);
      response.status(502).json({ error: 'Unable to send the test email. Check the SMTP connection and try again.' });
    } finally {
      transporter?.close();
    }
  });

  return router;
}
