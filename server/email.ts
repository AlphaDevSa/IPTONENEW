import crypto from 'node:crypto';
import { Router } from 'express';
import nodemailer from 'nodemailer';
import type { Pool } from 'pg';
import { requireAdmin, type AuthRequest, type AuthUser } from './auth';

const publicSiteOrigin = 'https://iptone.co.za';

type AffiliateEmailTemplate = {
  id: number;
  subject: string;
  html_body: string;
};

type ReferralEmailProfile = {
  referral_code: string;
  landing_path: string;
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

const getSmtpConfig = () => {
  const url = process.env.SMTP_URL?.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:') return null;
    const userFromUrl = decodeURIComponent(parsed.username);
    const from = process.env.SMTP_FROM?.trim() || userFromUrl;
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(from)) return null;
    return { url, from };
  } catch {
    return null;
  }
};

export const isAffiliateEmailDeliveryConfigured = () => Boolean(getSmtpConfig());

export async function seedDefaultAffiliateWelcomeTemplate(pool: Pool) {
  await pool.query(
    `INSERT INTO affiliate_email_templates (name, slug, subject, html_body, is_active, send_on_signup)
     VALUES ($1, 'welcome', $2, $3, TRUE, TRUE)
     ON CONFLICT (slug) DO NOTHING`,
    ['Affiliate welcome', 'Welcome to the IPT One Affiliate Portal, {{first_name}}', defaultWelcomeHtml],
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

export async function sendAffiliateWelcomeEmail(
  pool: Pool,
  user: AuthUser,
  profile: ReferralEmailProfile,
): Promise<AffiliateWelcomeEmailStatus> {
  const smtp = getSmtpConfig();
  if (!smtp) return 'not_configured';

  let transporter: ReturnType<typeof nodemailer.createTransport> | undefined;
  try {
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

    const smtpUrl = new URL(smtp.url);
    transporter = nodemailer.createTransport({
      host: smtpUrl.hostname,
      port: Number(smtpUrl.port) || (smtpUrl.protocol === 'smtps:' ? 465 : 587),
      secure: smtpUrl.protocol === 'smtps:',
      ...(smtpUrl.username ? {
        auth: {
          user: decodeURIComponent(smtpUrl.username),
          pass: decodeURIComponent(smtpUrl.password),
        },
      } : {}),
      connectionTimeout: 8000,
      greetingTimeout: 8000,
      socketTimeout: 12000,
    });
    await transporter.sendMail({ from: smtp.from, to: user.email, subject, html });
    return 'sent';
  } catch {
    console.warn('Affiliate welcome email delivery failed.');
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
};

const parseEmailTemplateInput = (body: Record<string, unknown>): EmailTemplateInput | null => {
  const name = typeof body.name === 'string' ? body.name.trim().slice(0, 100) : '';
  const subject = typeof body.subject === 'string' ? body.subject.trim().replace(/[\r\n]+/g, ' ').slice(0, 200) : '';
  const htmlBody = typeof body.htmlBody === 'string' ? body.htmlBody : '';
  const isActive = body.isActive;
  const sendOnSignup = body.sendOnSignup;
  if (
    !name || !subject || !htmlBody.trim() || htmlBody.length > 30000
    || typeof isActive !== 'boolean' || typeof sendOnSignup !== 'boolean'
    || (sendOnSignup && !isActive)
  ) return null;
  return { name, subject, htmlBody, isActive, sendOnSignup };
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

export function createAdminEmailRouter(pool: Pool) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      const result = await pool.query(
        `SELECT id, name, slug, subject, html_body, is_active, send_on_signup, created_at, updated_at
         FROM affiliate_email_templates
         ORDER BY send_on_signup DESC, updated_at DESC`,
      );
      response.json({
        templates: result.rows,
        smtpConfigured: isAffiliateEmailDeliveryConfigured(),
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
      const result = await client.query(
        `INSERT INTO affiliate_email_templates
           (name, slug, subject, html_body, is_active, send_on_signup, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7)
         RETURNING id, name, slug, subject, html_body, is_active, send_on_signup, created_at, updated_at`,
        [
          input.name,
          createTemplateSlug(input.name),
          input.subject,
          input.htmlBody,
          input.isActive,
          input.sendOnSignup,
          (request as AuthRequest).authUser!.id,
        ],
      );
      await client.query('COMMIT');
      response.status(201).json({ template: result.rows[0] });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        return response.status(409).json({ error: 'An active sign-up welcome template already exists or the template could not be saved.' });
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
      const result = await client.query(
        `UPDATE affiliate_email_templates
         SET name = $1, subject = $2, html_body = $3, is_active = $4,
             send_on_signup = $5, updated_at = NOW()
         WHERE id = $6
         RETURNING id, name, slug, subject, html_body, is_active, send_on_signup, created_at, updated_at`,
        [input.name, input.subject, input.htmlBody, input.isActive, input.sendOnSignup, id],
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
        return response.status(409).json({ error: 'An active sign-up welcome template is already selected.' });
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
      const existing = await pool.query<{ slug: string; send_on_signup: boolean }>(
        'SELECT slug, send_on_signup FROM affiliate_email_templates WHERE id = $1',
        [id],
      );
      if (!existing.rowCount) return response.status(404).json({ error: 'Email template not found.' });
      if (existing.rows[0].slug === 'welcome' || existing.rows[0].send_on_signup) {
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
