import crypto from 'node:crypto';
import nodemailer from 'nodemailer';
import type { Pool } from 'pg';

export type SmtpSettingsPayload = {
  host: string;
  port: number;
  secure: boolean;
  username: string;
  password: string;
  fromEmail: string;
  submissionRecipients: string[];
};

export type ResolvedSmtpConfig = SmtpSettingsPayload & {
  source: 'admin' | 'environment';
};

export const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const getDefaultSubmissionRecipients = () => {
  const configured = process.env.ORDER_SALES_EMAIL?.split(/[;,]/)
    .map((email) => email.trim().toLowerCase())
    .filter((email) => email.length <= 254 && emailPattern.test(email));
  return configured?.length ? [...new Set(configured)] : ['admin@iptone.co.za'];
};

export const normalizeSubmissionRecipients = (value: unknown): string[] | null => {
  if (!Array.isArray(value) || value.length < 1 || value.length > 20) return null;
  const recipients = value.map((item) => typeof item === 'string' ? item.trim().toLowerCase() : '');
  if (recipients.some((email) => email.length > 254 || !emailPattern.test(email))) return null;
  return [...new Set(recipients)];
};

const smtpEncryptionKey = () => crypto
  .createHash('sha256')
  .update(`iptone-smtp-settings-v1:${process.env.SESSION_SECRET}`)
  .digest();

export const encryptSmtpSettings = (settings: SmtpSettingsPayload) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', smtpEncryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(settings), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
};

const decryptSmtpSettings = (payload: string): SmtpSettingsPayload => {
  const value = Buffer.from(payload, 'base64');
  if (value.length < 29) throw new Error('Stored SMTP settings are invalid.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', smtpEncryptionKey(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  const parsed = JSON.parse(Buffer.concat([
    decipher.update(value.subarray(28)),
    decipher.final(),
  ]).toString('utf8')) as Partial<SmtpSettingsPayload>;
  const submissionRecipients = parsed.submissionRecipients === undefined
    ? getDefaultSubmissionRecipients()
    : normalizeSubmissionRecipients(parsed.submissionRecipients);
  if (
    typeof parsed.host !== 'string'
    || typeof parsed.port !== 'number'
    || typeof parsed.secure !== 'boolean'
    || typeof parsed.username !== 'string'
    || typeof parsed.password !== 'string'
    || typeof parsed.fromEmail !== 'string'
    || !submissionRecipients
  ) throw new Error('Stored SMTP settings are invalid.');
  return { ...parsed, submissionRecipients } as SmtpSettingsPayload;
};

const getEnvironmentSmtpConfig = (): ResolvedSmtpConfig | null => {
  const url = process.env.SMTP_URL?.trim();
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== 'smtp:' && parsed.protocol !== 'smtps:') return null;
    const username = decodeURIComponent(parsed.username);
    const password = decodeURIComponent(parsed.password);
    const fromEmail = process.env.SMTP_FROM?.trim() || username;
    if (!parsed.hostname || !emailPattern.test(fromEmail) || Boolean(username) !== Boolean(password)) return null;
    return {
      host: parsed.hostname,
      port: Number(parsed.port) || (parsed.protocol === 'smtps:' ? 465 : 587),
      secure: parsed.protocol === 'smtps:',
      username,
      password,
      fromEmail,
      submissionRecipients: getDefaultSubmissionRecipients(),
      source: 'environment',
    };
  } catch {
    return null;
  }
};

const getStoredSmtpConfig = async (pool: Pool): Promise<ResolvedSmtpConfig | null> => {
  const result = await pool.query<{ encrypted_payload: string }>(
    'SELECT encrypted_payload FROM affiliate_smtp_settings WHERE id = 1',
  );
  const row = result.rows[0];
  return row ? { ...decryptSmtpSettings(row.encrypted_payload), source: 'admin' } : null;
};

export const resolveSmtpConfig = async (pool: Pool): Promise<ResolvedSmtpConfig | null> =>
  (await getStoredSmtpConfig(pool)) || getEnvironmentSmtpConfig();

export const getSmtpStatus = async (pool: Pool) => {
  const config = await resolveSmtpConfig(pool);
  return {
    configured: Boolean(config),
    source: config?.source || 'none',
    host: config?.host || '',
    port: config?.port || 587,
    secure: config?.secure || false,
    username: config?.username || '',
    fromEmail: config?.fromEmail || '',
    passwordSaved: Boolean(config?.password),
    submissionRecipients: config?.submissionRecipients || getDefaultSubmissionRecipients(),
  };
};

export const createSmtpTransporter = (smtp: ResolvedSmtpConfig) => nodemailer.createTransport({
  host: smtp.host,
  port: smtp.port,
  secure: smtp.secure,
  requireTLS: !smtp.secure,
  ...(smtp.username && smtp.password ? { auth: { user: smtp.username, pass: smtp.password } } : {}),
  connectionTimeout: 8000,
  greetingTimeout: 8000,
  socketTimeout: 12000,
});
