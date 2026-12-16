import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { requireAdmin, type AuthRequest } from './auth';

export type WhatsAppBusinessConfig = {
  accessToken: string;
  phoneNumberId: string;
  templateName: string;
  templateLanguage: string;
  apiVersion: string;
};

export type ResolvedWhatsAppBusinessConfig = WhatsAppBusinessConfig & {
  source: 'admin' | 'environment';
};

const defaultApiVersion = 'v23.0';

const encryptionKey = () => {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error('SESSION_SECRET is required to encrypt WhatsApp settings.');
  return crypto.createHash('sha256')
    .update(`iptone-whatsapp-business-settings-v1:${sessionSecret}`)
    .digest();
};

export const encryptWhatsAppBusinessSettings = (settings: WhatsAppBusinessConfig) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(settings), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
};

const decryptWhatsAppBusinessSettings = (payload: string): WhatsAppBusinessConfig => {
  const value = Buffer.from(payload, 'base64');
  if (value.length < 29) throw new Error('Stored WhatsApp settings are invalid.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  const parsed = JSON.parse(Buffer.concat([
    decipher.update(value.subarray(28)),
    decipher.final(),
  ]).toString('utf8')) as Partial<WhatsAppBusinessConfig>;
  if (!isValidWhatsAppBusinessConfig(parsed)) throw new Error('Stored WhatsApp settings are invalid.');
  return parsed as WhatsAppBusinessConfig;
};

export const isValidWhatsAppBusinessConfig = (value: Partial<WhatsAppBusinessConfig>) =>
  typeof value.accessToken === 'string'
  && value.accessToken.length >= 20
  && value.accessToken.length <= 4096
  && !/[\u0000-\u0020\u007f]/.test(value.accessToken)
  && typeof value.phoneNumberId === 'string'
  && /^\d{5,30}$/.test(value.phoneNumberId)
  && typeof value.templateName === 'string'
  && /^[a-z0-9_]{1,512}$/.test(value.templateName)
  && typeof value.templateLanguage === 'string'
  && /^[a-z]{2}(?:_[A-Z]{2})?$/.test(value.templateLanguage)
  && typeof value.apiVersion === 'string'
  && /^v\d{1,3}\.\d{1,2}$/.test(value.apiVersion);

const getEnvironmentWhatsAppConfig = (): ResolvedWhatsAppBusinessConfig | null => {
  const config = {
    accessToken: process.env.WHATSAPP_ACCESS_TOKEN?.trim() || '',
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID?.trim() || '',
    templateName: process.env.WHATSAPP_OTP_TEMPLATE_NAME?.trim() || '',
    templateLanguage: process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE?.trim() || 'en_US',
    apiVersion: process.env.WHATSAPP_GRAPH_API_VERSION?.trim() || defaultApiVersion,
  };
  return isValidWhatsAppBusinessConfig(config) ? { ...config, source: 'environment' } : null;
};

const getStoredWhatsAppConfig = async (pool: Pool): Promise<ResolvedWhatsAppBusinessConfig | null> => {
  const result = await pool.query<{ encrypted_payload: string }>(
    'SELECT encrypted_payload FROM whatsapp_business_settings WHERE id = 1',
  );
  const row = result.rows[0];
  return row ? { ...decryptWhatsAppBusinessSettings(row.encrypted_payload), source: 'admin' } : null;
};

export const isWhatsAppOtpConfiguredInAdmin = async (pool: Pool) => {
  let payload: string | undefined;
  try {
    const result = await pool.query<{ encrypted_payload: string }>(
      'SELECT encrypted_payload FROM whatsapp_business_settings WHERE id = 1',
    );
    payload = result.rows[0]?.encrypted_payload;
  } catch (error) {
    if (typeof error === 'object' && error !== null && 'code' in error && error.code === '42P01') {
      return false;
    }
    throw error;
  }
  if (!payload) return false;
  try {
    return isValidWhatsAppBusinessConfig(decryptWhatsAppBusinessSettings(payload));
  } catch {
    return false;
  }
};

export const resolveWhatsAppBusinessConfig = async (pool: Pool): Promise<ResolvedWhatsAppBusinessConfig | null> =>
  (await getStoredWhatsAppConfig(pool)) || getEnvironmentWhatsAppConfig();

const publicSettings = (config: ResolvedWhatsAppBusinessConfig | null) => ({
  configured: Boolean(config),
  source: config?.source || 'none',
  phoneNumberId: config?.phoneNumberId || '',
  templateName: config?.templateName || '',
  templateLanguage: config?.templateLanguage || 'en_US',
  apiVersion: config?.apiVersion || defaultApiVersion,
  accessTokenSaved: Boolean(config?.accessToken),
});

export async function getWhatsAppBusinessSettingsStatus(pool: Pool) {
  return publicSettings(await resolveWhatsAppBusinessConfig(pool));
}

type GraphApiFetch = typeof fetch;

export function createAdminWhatsAppSettingsRouter(pool: Pool, graphFetch: GraphApiFetch = fetch) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      response.json(await getWhatsAppBusinessSettingsStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to load WhatsApp Business settings.' });
    }
  });

  router.put('/', async (request: Request, response: Response) => {
    const body = request.body || {};
    const submittedToken = typeof body.accessToken === 'string' ? body.accessToken.trim() : '';
    const configWithoutToken = {
      phoneNumberId: typeof body.phoneNumberId === 'string' ? body.phoneNumberId.trim() : '',
      templateName: typeof body.templateName === 'string' ? body.templateName.trim() : '',
      templateLanguage: typeof body.templateLanguage === 'string' ? body.templateLanguage.trim() : '',
      apiVersion: typeof body.apiVersion === 'string' ? body.apiVersion.trim() : '',
    };

    if (
      submittedToken.length > 4096
      || (submittedToken && /[\u0000-\u0020\u007f]/.test(submittedToken))
      || !/^\d{5,30}$/.test(configWithoutToken.phoneNumberId)
      || !/^[a-z0-9_]{1,512}$/.test(configWithoutToken.templateName)
      || !/^[a-z]{2}(?:_[A-Z]{2})?$/.test(configWithoutToken.templateLanguage)
      || !/^v\d{1,3}\.\d{1,2}$/.test(configWithoutToken.apiVersion)
    ) {
      return response.status(400).json({ error: 'Enter a valid phone-number ID, approved template name, language code and Graph API version.' });
    }

    let accessToken = submittedToken;
    if (!accessToken) {
      try {
        accessToken = (await resolveWhatsAppBusinessConfig(pool))?.accessToken || '';
      } catch {
        // A new token may replace a record encrypted with an older session secret.
      }
    }
    if (accessToken.length < 20) {
      return response.status(400).json({ error: 'Enter the WhatsApp access token, or leave it blank only to keep a saved token.' });
    }

    const config: WhatsAppBusinessConfig = { ...configWithoutToken, accessToken };
    try {
      await pool.query(
        `INSERT INTO whatsapp_business_settings (id, encrypted_payload, updated_by)
         VALUES (1, $1, $2)
         ON CONFLICT (id) DO UPDATE
           SET encrypted_payload = EXCLUDED.encrypted_payload,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
        [encryptWhatsAppBusinessSettings(config), (request as AuthRequest).authUser!.id],
      );
      response.json(await getWhatsAppBusinessSettingsStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to save WhatsApp settings securely.' });
    }
  });

  router.post('/test', async (_request, response) => {
    try {
      const config = await resolveWhatsAppBusinessConfig(pool);
      if (!config) return response.status(409).json({ error: 'Save WhatsApp Business settings before testing the connection.' });
      const result = await graphFetch(
        `https://graph.facebook.com/${config.apiVersion}/${encodeURIComponent(config.phoneNumberId)}?fields=display_phone_number,verified_name`,
        {
          method: 'GET',
          headers: {
            Authorization: `Bearer ${config.accessToken}`,
            Accept: 'application/json',
          },
          signal: AbortSignal.timeout(12_000),
        },
      );
      if (!result.ok) {
        return response.status(502).json({ error: 'WhatsApp connection test failed. Check the token and phone-number ID.' });
      }
      const payload = await result.json() as { display_phone_number?: unknown; verified_name?: unknown };
      response.json({
        verified: true,
        ...(typeof payload.display_phone_number === 'string' ? { displayPhoneNumber: payload.display_phone_number } : {}),
        ...(typeof payload.verified_name === 'string' ? { verifiedName: payload.verified_name } : {}),
      });
    } catch {
      response.status(502).json({ error: 'WhatsApp connection test failed. Check the saved settings and try again.' });
    }
  });

  return router;
}
