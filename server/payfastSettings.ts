import crypto from 'node:crypto';
import { Router, type Request, type Response } from 'express';
import type { Pool } from 'pg';
import { requireAdmin, type AuthRequest } from './auth';

export type PayFastMode = 'sandbox' | 'live';

export type PayFastConfig = {
  merchantId: string;
  merchantKey: string;
  passphrase: string;
  mode: PayFastMode;
};

export type PublicPayFastSettings = {
  configured: boolean;
  source: 'admin' | 'none';
  merchantId: string;
  mode: PayFastMode;
  merchantKeySaved: boolean;
  passphraseSaved: boolean;
};

const encryptionKey = () => {
  const sessionSecret = process.env.SESSION_SECRET;
  if (!sessionSecret) throw new Error('SESSION_SECRET is required to encrypt PayFast settings.');
  return crypto.createHash('sha256')
    .update(`iptone-payfast-settings-v1:${sessionSecret}`)
    .digest();
};

export const encryptPayFastSettings = (settings: PayFastConfig) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const encrypted = Buffer.concat([
    cipher.update(JSON.stringify(settings), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), encrypted]).toString('base64');
};

export const isValidPayFastConfig = (value: Partial<PayFastConfig>): value is PayFastConfig =>
  typeof value.merchantId === 'string'
  && /^\d{1,20}$/.test(value.merchantId)
  && typeof value.merchantKey === 'string'
  && value.merchantKey.length >= 1
  && value.merchantKey.length <= 512
  && !/[\u0000-\u001f\u007f]/.test(value.merchantKey)
  && typeof value.passphrase === 'string'
  && value.passphrase.length <= 512
  && !/[\u0000-\u001f\u007f]/.test(value.passphrase)
  && (value.mode === 'sandbox' || value.mode === 'live');

const decryptPayFastSettings = (payload: string): PayFastConfig => {
  const value = Buffer.from(payload, 'base64');
  if (value.length < 29) throw new Error('Stored PayFast settings are invalid.');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  const parsed = JSON.parse(Buffer.concat([
    decipher.update(value.subarray(28)),
    decipher.final(),
  ]).toString('utf8')) as Partial<PayFastConfig>;
  if (!isValidPayFastConfig(parsed)) throw new Error('Stored PayFast settings are invalid.');
  return parsed;
};

export const getStoredPayFastConfig = async (pool: Pool): Promise<PayFastConfig | null> => {
  const result = await pool.query<{ encrypted_payload: string }>(
    'SELECT encrypted_payload FROM payfast_settings WHERE id = 1',
  );
  const row = result.rows[0];
  return row ? decryptPayFastSettings(row.encrypted_payload) : null;
};

export const getPayFastSettingsStatus = async (pool: Pool): Promise<PublicPayFastSettings> => {
  const config = await getStoredPayFastConfig(pool);
  return {
    configured: Boolean(config),
    source: config ? 'admin' : 'none',
    merchantId: config?.merchantId || '',
    mode: config?.mode || 'sandbox',
    merchantKeySaved: Boolean(config?.merchantKey),
    passphraseSaved: Boolean(config?.passphrase),
  };
};

export function createAdminPayFastSettingsRouter(pool: Pool) {
  const router = Router();
  router.use(requireAdmin);

  router.get('/', async (_request, response) => {
    try {
      response.json(await getPayFastSettingsStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to load PayFast settings.' });
    }
  });

  router.put('/', async (request: Request, response: Response) => {
    const body = request.body || {};
    const merchantId = typeof body.merchantId === 'string' ? body.merchantId.trim() : '';
    const submittedMerchantKey = typeof body.merchantKey === 'string' ? body.merchantKey.trim() : '';
    const submittedPassphrase = typeof body.passphrase === 'string' ? body.passphrase : '';
    const mode = body.mode;
    const clearPassphrase = body.clearPassphrase === true;

    if (
      !/^\d{1,20}$/.test(merchantId)
      || submittedMerchantKey.length > 512
      || /[\u0000-\u001f\u007f]/.test(submittedMerchantKey)
      || submittedPassphrase.length > 512
      || /[\u0000-\u001f\u007f]/.test(submittedPassphrase)
      || (mode !== 'sandbox' && mode !== 'live')
    ) {
      return response.status(400).json({ error: 'Enter a valid PayFast merchant ID, credentials and environment.' });
    }

    let existing: PayFastConfig | null = null;
    if (!submittedMerchantKey || (!submittedPassphrase && !clearPassphrase)) {
      try {
        existing = await getStoredPayFastConfig(pool);
      } catch {
        // If encrypted settings cannot be read, a complete replacement may still be saved.
      }
    }

    const merchantKey = submittedMerchantKey || existing?.merchantKey || '';
    const passphrase = clearPassphrase ? '' : submittedPassphrase || existing?.passphrase || '';
    const config: PayFastConfig = { merchantId, merchantKey, passphrase, mode };
    if (!isValidPayFastConfig(config)) {
      return response.status(400).json({ error: 'Enter the PayFast merchant key. Saved credentials can be left blank to keep them.' });
    }

    try {
      await pool.query(
        `INSERT INTO payfast_settings (id, encrypted_payload, updated_by)
         VALUES (1, $1, $2)
         ON CONFLICT (id) DO UPDATE
           SET encrypted_payload = EXCLUDED.encrypted_payload,
               updated_by = EXCLUDED.updated_by,
               updated_at = NOW()`,
        [encryptPayFastSettings(config), (request as AuthRequest).authUser!.id],
      );
      response.json(await getPayFastSettingsStatus(pool));
    } catch {
      response.status(500).json({ error: 'Unable to save PayFast settings securely.' });
    }
  });

  return router;
}
