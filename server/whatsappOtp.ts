import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { isValidTenDigitTelephone } from '../telephoneValidation';
import { createRateLimiter } from './auth';
import {
  isWhatsAppOtpConfiguredInAdmin,
  resolveWhatsAppBusinessConfig,
  type WhatsAppBusinessConfig,
} from './whatsappSettings';

const OTP_LIFETIME_SECONDS = 5 * 60;
const OTP_MAX_ATTEMPTS = 5;
const PHONE_SEND_COOLDOWN_SECONDS = 60;
const PHONE_SEND_HOURLY_LIMIT = 5;

export type WhatsAppOtpSender = (
  localNumber: string,
  code: string,
  config?: WhatsAppBusinessConfig | null,
) => Promise<void>;

type WhatsAppOtpRequest = Request & {
  body?: {
    phoneNumber?: unknown;
    challengeId?: unknown;
    code?: unknown;
  };
};

const validLocalWhatsAppNumber = (value: unknown) => {
  if (typeof value !== 'string') return '';
  const digits = value.replace(/[\s().-]/g, '');
  return isValidTenDigitTelephone(value) && digits.startsWith('0') ? digits : '';
};

const secretDigest = (purpose: string, value: string) => {
  const secret = process.env.SESSION_SECRET;
  if (!secret) throw new Error('SESSION_SECRET is required for WhatsApp verification.');
  return crypto.createHmac('sha256', secret).update(`iptone-whatsapp-otp-v1:${purpose}:${value}`).digest('hex');
};

const safeEqualHex = (left: string, right: string) => {
  const leftBuffer = Buffer.from(left, 'hex');
  const rightBuffer = Buffer.from(right, 'hex');
  return leftBuffer.length === rightBuffer.length && crypto.timingSafeEqual(leftBuffer, rightBuffer);
};

export const buildWhatsAppOtpTemplatePayload = (
  recipient: string,
  code: string,
  config?: WhatsAppBusinessConfig | null,
) => ({
  messaging_product: 'whatsapp',
  recipient_type: 'individual',
  to: recipient,
  type: 'template',
  template: {
    name: config?.templateName || process.env.WHATSAPP_OTP_TEMPLATE_NAME,
    language: { code: config?.templateLanguage || process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE || 'en_US' },
    components: [{
      type: 'body',
      parameters: [{ type: 'text', text: code }],
    }],
  },
});

export const sendWhatsAppAuthenticationCode: WhatsAppOtpSender = async (localNumber, code, config) => {
  if (!config) {
    const error = new Error('WhatsApp Cloud API is not configured.');
    error.name = 'WhatsAppConfigurationError';
    throw error;
  }

  const recipient = `27${localNumber.slice(1)}`;
  const response = await fetch(`https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}/messages`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${config.accessToken}`,
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(buildWhatsAppOtpTemplatePayload(recipient, code, config)),
    signal: AbortSignal.timeout(15_000),
  });
  if (!response.ok) {
    const error = new Error(`WhatsApp Cloud API returned ${response.status}.`);
    error.name = 'WhatsAppDeliveryError';
    throw error;
  }
};

const jsonError = (response: Response, status: number, code: string, error: string) =>
  response.status(status).json({ code, error });

const getRequestValue = (value: unknown, maxLength: number) =>
  typeof value === 'string' ? value.trim().slice(0, maxLength) : '';

const withClient = async <T>(pool: Pool, work: (client: PoolClient) => Promise<T>) => {
  const client = await pool.connect();
  try {
    return await work(client);
  } finally {
    client.release();
  }
};

export async function consumeVerifiedWhatsAppNumber(
  pool: Pool,
  localNumber: string,
  verificationToken: string,
) {
  const normalizedNumber = validLocalWhatsAppNumber(localNumber);
  if (!normalizedNumber || !/^[A-Za-z0-9_-]{40,64}$/.test(verificationToken)) return false;
  const phoneHash = secretDigest('phone', normalizedNumber);
  const tokenHash = secretDigest('token', verificationToken);
  const result = await pool.query(
    `UPDATE whatsapp_otp_challenges
     SET status = 'used', consumed_at = NOW()
     WHERE phone_hash = $1 AND verification_token_hash = $2
       AND status = 'verified' AND expires_at > NOW()
     RETURNING id`,
    [phoneHash, tokenHash],
  );
  return result.rowCount === 1;
}

export function createWhatsAppOtpRouter(
  pool: Pool,
  sendCode?: WhatsAppOtpSender,
  otpConfiguredInAdmin: () => Promise<boolean> = () => isWhatsAppOtpConfiguredInAdmin(pool),
) {
  const router = Router();
  const send = sendCode || (async (localNumber: string, code: string) => {
    const config = await resolveWhatsAppBusinessConfig(pool);
    await sendWhatsAppAuthenticationCode(localNumber, code, config);
  });
  const isOtpConfigured = async () => {
    return otpConfiguredInAdmin();
  };
  const limitOtpSend = createRateLimiter('public-whatsapp-otp-send', 5, 10 * 60 * 1000);
  const limitOtpVerify = createRateLimiter('public-whatsapp-otp-verify', 12, 10 * 60 * 1000);

  router.get('/status', async (_request, response) => {
    try {
      response.json({ otpRequired: await isOtpConfigured() });
    } catch {
      response.status(503).json({ error: 'WhatsApp setup status is temporarily unavailable.' });
    }
  });

  router.post('/send', limitOtpSend, async (request: WhatsAppOtpRequest, response: Response) => {
    if (!await isOtpConfigured()) {
      return jsonError(response, 409, 'whatsapp_otp_not_enabled', 'WhatsApp number collection is available, but OTP verification is not enabled yet.');
    }
    const localNumber = validLocalWhatsAppNumber(request.body?.phoneNumber);
    if (!localNumber) {
      return jsonError(response, 400, 'invalid_whatsapp_number', 'Enter a South African WhatsApp number with 10 local digits, starting with 0.');
    }

    const phoneHash = secretDigest('phone', localNumber);
    const id = crypto.randomUUID();
    const code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
    try {
      await pool.query(`DELETE FROM whatsapp_otp_challenges WHERE created_at < NOW() - INTERVAL '1 day'`);
      const recent = await pool.query<{ send_count: number; seconds_since_last: number | null }>(
        `SELECT COUNT(*)::int AS send_count,
                EXTRACT(EPOCH FROM NOW() - MAX(sent_at))::int AS seconds_since_last
         FROM whatsapp_otp_challenges
         WHERE phone_hash = $1
           AND sent_at > NOW() - INTERVAL '1 hour'
           AND status IN ('sent', 'verified', 'used')`,
        [phoneHash],
      );
      const sendCount = Number(recent.rows[0]?.send_count || 0);
      const secondsSinceLast = recent.rows[0]?.seconds_since_last;
      if (sendCount >= PHONE_SEND_HOURLY_LIMIT) {
        response.setHeader('Retry-After', '3600');
        return jsonError(response, 429, 'whatsapp_send_rate_limited', 'Too many codes were requested for this number. Try again in an hour.');
      }
      if (secondsSinceLast !== null && secondsSinceLast < PHONE_SEND_COOLDOWN_SECONDS) {
        const retryAfter = Math.max(1, PHONE_SEND_COOLDOWN_SECONDS - Number(secondsSinceLast));
        response.setHeader('Retry-After', String(retryAfter));
        return jsonError(response, 429, 'whatsapp_send_rate_limited', 'Wait before requesting another verification code.');
      }

      await pool.query(
        `UPDATE whatsapp_otp_challenges
         SET status = 'failed'
         WHERE phone_hash = $1 AND status = 'sent'`,
        [phoneHash],
      );
      await pool.query(
        `INSERT INTO whatsapp_otp_challenges
           (id, phone_hash, code_hash, status, expires_at)
         VALUES ($1, $2, $3, 'sending', NOW() + INTERVAL '5 minutes')`,
        [id, phoneHash, secretDigest('code', code)],
      );

      try {
        await send(localNumber, code);
      } catch (error) {
        await pool.query(
          `UPDATE whatsapp_otp_challenges SET status = 'failed', code_hash = NULL WHERE id = $1`,
          [id],
        );
        const isConfigurationError = error instanceof Error && error.name === 'WhatsAppConfigurationError';
        if (!isConfigurationError) console.error('WhatsApp OTP delivery failed.');
        return jsonError(
          response,
          isConfigurationError ? 503 : 502,
          isConfigurationError ? 'whatsapp_not_configured' : 'whatsapp_delivery_failed',
          isConfigurationError
            ? 'WhatsApp verification is not configured yet. Contact IPT One to place your order.'
            : 'We could not send a WhatsApp code. Check the number and try again.',
        );
      }

      await pool.query(
        `UPDATE whatsapp_otp_challenges SET status = 'sent', sent_at = NOW() WHERE id = $1`,
        [id],
      );
      return response.json({ challengeId: id, expiresInSeconds: OTP_LIFETIME_SECONDS });
    } catch {
      return jsonError(response, 500, 'whatsapp_otp_unavailable', 'WhatsApp verification is temporarily unavailable.');
    }
  });

  router.post('/verify', limitOtpVerify, async (request: WhatsAppOtpRequest, response: Response) => {
    if (!await isOtpConfigured()) {
      return jsonError(response, 409, 'whatsapp_otp_not_enabled', 'WhatsApp number collection is available, but OTP verification is not enabled yet.');
    }
    const localNumber = validLocalWhatsAppNumber(request.body?.phoneNumber);
    const challengeId = getRequestValue(request.body?.challengeId, 36);
    const code = getRequestValue(request.body?.code, 6);
    if (!localNumber || !/^[0-9a-f-]{36}$/i.test(challengeId) || !/^\d{6}$/.test(code)) {
      return jsonError(response, 400, 'invalid_otp_request', 'Enter the six-digit code sent to your WhatsApp number.');
    }

    try {
      const phoneHash = secretDigest('phone', localNumber);
      const result = await withClient(pool, async (client) => {
        await client.query('BEGIN');
        try {
          const selected = await client.query<{
            code_hash: string | null;
            status: string;
            attempts: number;
            expires_at: Date | string;
          }>(
            `SELECT code_hash, status, attempts, expires_at
             FROM whatsapp_otp_challenges
             WHERE id = $1 AND phone_hash = $2
             FOR UPDATE`,
            [challengeId, phoneHash],
          );
          const challenge = selected.rows[0];
          if (
            !challenge
            || challenge.status !== 'sent'
            || new Date(challenge.expires_at).getTime() <= Date.now()
            || challenge.attempts >= OTP_MAX_ATTEMPTS
            || !challenge.code_hash
          ) {
            await client.query('COMMIT');
            return { ok: false as const, status: 400 };
          }

          const submittedHash = secretDigest('code', code);
          if (!safeEqualHex(challenge.code_hash, submittedHash)) {
            const attempts = Number(challenge.attempts) + 1;
            await client.query(
              `UPDATE whatsapp_otp_challenges
               SET attempts = $2, status = $3
               WHERE id = $1`,
              [challengeId, attempts, attempts >= OTP_MAX_ATTEMPTS ? 'locked' : 'sent'],
            );
            await client.query('COMMIT');
            return { ok: false as const, status: attempts >= OTP_MAX_ATTEMPTS ? 429 : 400 };
          }

          const verificationToken = crypto.randomBytes(32).toString('base64url');
          await client.query(
            `UPDATE whatsapp_otp_challenges
             SET status = 'verified', code_hash = NULL, verification_token_hash = $2, verified_at = NOW()
             WHERE id = $1`,
            [challengeId, secretDigest('token', verificationToken)],
          );
          await client.query('COMMIT');
          return { ok: true as const, verificationToken };
        } catch (error) {
          await client.query('ROLLBACK').catch(() => undefined);
          throw error;
        }
      });

      if (!result.ok) {
        return jsonError(
          response,
          result.status,
          result.status === 429 ? 'whatsapp_otp_locked' : 'whatsapp_otp_invalid',
          result.status === 429
            ? 'Too many incorrect codes. Request a new WhatsApp code.'
            : 'That code is incorrect or expired. Check it and try again.',
        );
      }
      return response.json({
        verified: true,
        phoneNumber: localNumber,
        verificationToken: result.verificationToken,
      });
    } catch {
      return jsonError(response, 500, 'whatsapp_otp_unavailable', 'WhatsApp verification is temporarily unavailable.');
    }
  });

  return router;
}
