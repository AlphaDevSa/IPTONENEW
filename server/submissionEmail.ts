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

    const sensitiveKey = /(password|passcode|token|secret|authorization|bank|accountnumber|cardnumber|cvv|securitycode)/i;
    const rows = Object.entries(fields)
      .filter(([key, value]) => !key.startsWith('_') && !sensitiveKey.test(key.replace(/[^a-z0-9]/gi, '')) && value !== null && value !== undefined)
      .map(([key, value]) => {
        const text = String(value).slice(0, 4000);
        return `<tr><th align="left" style="padding:9px;border-bottom:1px solid #e2e8f0;color:#475569;font-size:13px">${escapeHtml(fieldLabel(key))}</th><td style="padding:9px;border-bottom:1px solid #e2e8f0;color:#172033;font-size:13px;white-space:pre-wrap">${escapeHtml(text)}</td></tr>`;
      })
      .join('');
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
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse">${rows}</table>
      </main>
    </body></html>`;
    const text = [
      `New IPT One submission: ${name}`,
      `Page: ${sourcePath}`,
      ...Object.entries(fields)
        .filter(([key, value]) => !key.startsWith('_') && !sensitiveKey.test(key.replace(/[^a-z0-9]/gi, '')) && value !== null && value !== undefined)
        .map(([key, value]) => `${fieldLabel(key)}: ${String(value).slice(0, 4000)}`),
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
