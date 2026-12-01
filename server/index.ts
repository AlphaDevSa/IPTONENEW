import crypto from 'node:crypto';
import { createServer } from 'node:http';
import path from 'node:path';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import compression from 'compression';
import express from 'express';
import { Pool, type PoolClient } from 'pg';
import { createServer as createViteServer } from 'vite';
import { createAuthRouter, createRateLimiter, hashPassword, loadAuthUser, requireAdmin, requireUser, seedInitialAccounts, type AuthRequest, type AuthUser } from './auth';
import { createAdminEmailRouter, createAdminSmtpSettingsRouter, createOrderEmailRouter, seedDefaultAffiliateWelcomeTemplate, sendAffiliateWelcomeEmail } from './email';
import { sendSubmissionNotification } from './submissionEmail';
import { createAdminSubmissionEmailRouter } from './submissionEmailAdmin';
import { createLlmsHandler, createMetadataHandler, createSeoMiddleware, createSitemapHandler } from './seo';
import { isAffiliateCommissionServicePath, isAffiliateLandingPath } from '../affiliateLandingPages';
import { isValidTenDigitTelephone } from '../telephoneValidation';
import { createAdminFormSubmissionRouter, createFormSubmissionRouter, purgeExpiredEnquirySubmissions } from './formSubmissions';
import { blockCrossOriginApiMutations, protectApiAccess } from './apiSecurity';
import { createKeywordClustersRouter } from './keywordClusters';
import { createSeoMetadataRouter } from './seoMetadata';
import { createSiteSearchRouter } from './siteSearch';

const app = express();
const httpServer = createServer(app);
app.set('trust proxy', 1);
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT || 5000);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is required to protect payout details.');
if (!adminEmail) throw new Error('ADMIN_EMAIL is required to provision the administrator account.');
await seedInitialAccounts(pool, adminEmail, process.env.INITIAL_ADMIN_PASSWORD || '');
await seedDefaultAffiliateWelcomeTemplate(pool);

app.use('/api', blockCrossOriginApiMutations);
app.use(express.json({ limit: '32kb' }));
app.use(express.urlencoded({ extended: true, limit: '32kb' }));
app.use(compression());
app.use('/api', loadAuthUser(pool));
app.use('/api', protectApiAccess);

const profileFor = async (user: AuthUser, client: Pool | PoolClient = pool) => {
  const existing = await client.query(
    'SELECT id, user_id, referral_code, landing_path, display_name, email, company_name, phone, is_active, created_at FROM referral_profiles WHERE user_id = $1',
    [user.id],
  );
  if (existing.rowCount) return existing.rows[0];

  const name = [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = `IPT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    try {
      const created = await client.query(
        `INSERT INTO referral_profiles (user_id, referral_code, display_name, email, company_name, phone, is_active)
         VALUES ($1, $2, $3, $4, '', $5, FALSE)
         ON CONFLICT (user_id) WHERE user_id IS NOT NULL DO UPDATE SET user_id = EXCLUDED.user_id
         RETURNING id, user_id, referral_code, landing_path, display_name, email, company_name, phone, is_active, created_at`,
        [user.id, code, name, user.email, user.whatsapp_number],
      );
      return created.rows[0];
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
    }
  }
  throw new Error('Unable to generate a unique referral code.');
};

app.use('/api/auth', createAuthRouter(
  pool,
  adminEmail,
  async (user, client) => {
    await profileFor(user, client);
  },
  async (user) => {
    const profile = await profileFor(user);
    const status = await sendAffiliateWelcomeEmail(pool, user, profile);
    await sendSubmissionNotification(pool, {
      first_name: user.first_name,
      last_name: user.last_name,
      email: user.email,
      whatsapp_number: user.whatsapp_number,
    }, '/sign-up', 'Affiliate account sign-up');
    return status;
  },
));
app.use('/api/admin/email-templates', createAdminEmailRouter(pool));
app.use('/api/admin/submission-email-templates', createAdminSubmissionEmailRouter(pool));
app.use('/api/admin/smtp-settings', createAdminSmtpSettingsRouter(pool));
app.use('/api/form-submissions', createFormSubmissionRouter(pool));
app.use('/api/admin/form-submissions', createAdminFormSubmissionRouter(pool));
const purgeExpiredEnquiries = () => {
  void purgeExpiredEnquirySubmissions(pool).catch(() => {
    console.warn('Unable to purge expired enquiry records.');
  });
};
purgeExpiredEnquiries();
const enquiryRetentionTimer = setInterval(purgeExpiredEnquiries, 5 * 60 * 1000);
enquiryRetentionTimer.unref();
app.use('/api/order-emails', createOrderEmailRouter(pool));
app.use('/api/admin/keyword-clusters', createKeywordClustersRouter(pool));
app.use('/api/admin/seo-metadata', createSeoMetadataRouter(pool, root));
app.use('/api/site-search', createRateLimiter('public-site-search', 45, 60 * 1000), createSiteSearchRouter());

const encryptionKey = () => crypto
  .createHash('sha256')
  .update(`iptone-referral-bank-v1:${process.env.SESSION_SECRET}`)
  .digest();

const encryptBankDetails = (details: Record<string, string>) => {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', encryptionKey(), iv);
  const ciphertext = Buffer.concat([
    cipher.update(JSON.stringify(details), 'utf8'),
    cipher.final(),
  ]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString('base64');
};

const decryptBankDetails = (payload: string) => {
  const value = Buffer.from(payload, 'base64');
  const decipher = crypto.createDecipheriv('aes-256-gcm', encryptionKey(), value.subarray(0, 12));
  decipher.setAuthTag(value.subarray(12, 28));
  return JSON.parse(Buffer.concat([
    decipher.update(value.subarray(28)),
    decipher.final(),
  ]).toString('utf8')) as Record<string, string>;
};

const validText = (value: unknown, max: number) =>
  typeof value === 'string' ? value.trim().slice(0, max) : '';

const zarToCents = (value: unknown): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,7}(?:\.\d{1,2})?$/.test(text)) return null;
  const [whole, fraction = ''] = text.split('.');
  const cents = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  return Number.isSafeInteger(cents) && cents > 0 && cents <= 100_000_000 ? cents : null;
};

const commissionPercentFrom = (value: unknown): number | null => {
  const text = typeof value === 'number' ? String(value) : typeof value === 'string' ? value.trim() : '';
  if (!/^\d{1,3}(?:\.\d{1,2})?$/.test(text)) return null;
  const percent = Number(text);
  return Number.isFinite(percent) && percent >= 0 && percent <= 100 ? percent : null;
};

app.get('/api/health', (_req, res) => res.json({ ok: true }));

const limitReferralTracking = createRateLimiter('public-referral-tracking', 120, 10 * 60 * 1000);
app.post('/api/referrals/track', limitReferralTracking, async (req, res) => {
  const code = validText(req.body?.code, 40).toUpperCase();
  if (req.body?.eventType !== undefined && req.body.eventType !== 'click') {
    return res.status(400).json({ error: 'Only referral visits can be tracked directly.' });
  }
  const eventType = 'click';
  const landingPath = validText(req.body?.landingPath, 300);
  const source = validText(req.body?.source, 80) || 'referral';
  const campaign = validText(req.body?.campaign, 120);
  if (!code) return res.status(400).json({ error: 'Referral code is required.' });
  try {
    const result = await pool.query(
      `INSERT INTO referral_events (profile_id, event_type, landing_path, source, campaign)
       SELECT id, $2, $3, $4, $5 FROM referral_profiles
       WHERE referral_code = $1 AND is_active = TRUE
       RETURNING id`,
      [code, eventType, landingPath || '/', source, campaign],
    );
    res.status(202).json({ tracked: result.rowCount === 1 });
  } catch {
    res.status(500).json({ error: 'Unable to record referral activity.' });
  }
});

app.get('/api/referrals/me', requireUser, async (req, res) => {
  try {
    const user = (req as AuthRequest).authUser!;
    if (user.role === 'admin') {
      return res.json({ role: 'admin', name: [user.first_name, user.last_name].filter(Boolean).join(' ') || user.email });
    }
    const profile = await profileFor(user);
    const [activity, commissions, bank] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
           COUNT(*) FILTER (WHERE event_type = 'lead')::int AS leads
         FROM referral_events WHERE profile_id = $1`,
        [profile.id],
      ),
      pool.query(
        `SELECT id, amount_cents, currency, description, status, created_at, paid_at,
            sale_amount_cents, commission_rate_percent, service_path
         FROM referral_commissions WHERE profile_id = $1 ORDER BY created_at DESC`,
        [profile.id],
      ),
      pool.query('SELECT encrypted_payload FROM referral_bank_details WHERE profile_id = $1', [profile.id]),
    ]);
    const bankDetails = bank.rows[0] ? decryptBankDetails(bank.rows[0].encrypted_payload) : null;
    res.json({
      role: 'referral',
      profile,
      activity: activity.rows[0],
      commissions: commissions.rows,
      bankDetails,
    });
  } catch {
    res.status(500).json({ error: 'Unable to load your referral dashboard.' });
  }
});

app.put('/api/referrals/me/profile', requireUser, async (req, res) => {
  try {
    const profile = await profileFor((req as AuthRequest).authUser!);
    const displayName = validText(req.body?.displayName, 120);
    const phone = validText(req.body?.phone, 24);
    if (!displayName || !isValidTenDigitTelephone(phone)) {
      return res.status(400).json({ error: 'Provide a name and a valid 10-digit WhatsApp number.' });
    }
    const updated = await pool.query(
      `UPDATE referral_profiles SET display_name = $1, company_name = $2, phone = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, referral_code, display_name, company_name, phone, is_active, created_at`,
      [
        displayName,
        validText(req.body?.companyName, 120),
         phone,
        profile.id,
      ],
    );
    res.json({ profile: updated.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to update your profile.' });
  }
});

app.put('/api/referrals/me/landing-page', requireUser, async (req, res) => {
  const user = (req as AuthRequest).authUser!;
  const landingPath = req.body?.landingPath;
  if (user.role !== 'affiliate') return res.status(403).json({ error: 'Affiliate access is required.' });
  if (!isAffiliateLandingPath(landingPath)) {
    return res.status(400).json({ error: 'Choose a valid IPT One landing page.' });
  }

  try {
    const profile = await profileFor(user);
    const updated = await pool.query(
      `UPDATE referral_profiles SET landing_path = $1, updated_at = NOW()
       WHERE id = $2
       RETURNING landing_path`,
      [landingPath, profile.id],
    );
    if (!updated.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });
    res.json({ landingPath: updated.rows[0].landing_path });
  } catch {
    res.status(500).json({ error: 'Unable to save the referral landing page.' });
  }
});

app.put('/api/referrals/me/bank-details', requireUser, async (req, res) => {
  const details = {
    accountHolder: validText(req.body?.accountHolder, 120),
    bankName: validText(req.body?.bankName, 100),
    branchCode: validText(req.body?.branchCode, 30),
    accountType: validText(req.body?.accountType, 40),
    accountNumber: validText(req.body?.accountNumber, 40),
  };
  if (Object.values(details).some((value) => !value)) {
    return res.status(400).json({ error: 'Complete all bank details before saving.' });
  }
  try {
    const profile = await profileFor((req as AuthRequest).authUser!);
    await pool.query(
      `INSERT INTO referral_bank_details (profile_id, encrypted_payload, updated_at)
       VALUES ($1, $2, NOW())
       ON CONFLICT (profile_id) DO UPDATE SET encrypted_payload = EXCLUDED.encrypted_payload, updated_at = NOW()`,
      [profile.id, encryptBankDetails(details)],
    );
    res.json({ saved: true });
  } catch {
    res.status(500).json({ error: 'Unable to save bank details.' });
  }
});

app.get('/api/admin/referrals', requireAdmin, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT p.id, p.referral_code, p.landing_path, p.display_name, p.email, p.company_name, p.phone, p.commission_percent, p.is_active, p.created_at,
          (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'click') AS clicks,
          (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'lead') AS leads,
          (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status <> 'paid') AS outstanding_cents,
          (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status = 'paid') AS paid_cents
       FROM referral_profiles p
       ORDER BY p.created_at DESC`,
    );
    const commissions = await pool.query(
      `SELECT c.id, c.profile_id, c.amount_cents, c.currency, c.description, c.status, c.created_at, c.paid_at,
          c.sale_amount_cents, c.commission_rate_percent, c.service_path,
          p.display_name, p.email, p.referral_code
       FROM referral_commissions c JOIN referral_profiles p ON p.id = c.profile_id
       ORDER BY c.created_at DESC`,
    );
    res.json({ referrals: result.rows, commissions: commissions.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load the admin dashboard.' });
  }
});

app.get('/api/admin/referral-service-rates', requireAdmin, async (_req, res) => {
  try {
    const result = await pool.query(
      `SELECT profile_id, service_path, commission_percent, updated_at
       FROM referral_service_commission_rates
       ORDER BY profile_id, service_path`,
    );
    res.json({ serviceRates: result.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load service commission rates. Apply the affiliate service commission database update and try again.' });
  }
});

app.put('/api/admin/referrals/:id/service-rates', requireAdmin, async (req, res) => {
  const profileId = Number(req.params.id);
  const servicePath = validText(req.body?.servicePath, 300);
  if (!Number.isSafeInteger(profileId) || profileId < 1) {
    return res.status(400).json({ error: 'Invalid referral profile.' });
  }
  if (!isAffiliateCommissionServicePath(servicePath)) {
    return res.status(400).json({ error: 'Choose a supported service.' });
  }
  const clearingRate = req.body?.commissionPercent === null;
  const commissionPercent = clearingRate ? null : commissionPercentFrom(req.body?.commissionPercent);
  if (!clearingRate && commissionPercent === null) {
    return res.status(400).json({ error: 'Commission rate must be between 0 and 100 percent, with up to two decimal places.' });
  }

  try {
    const profile = await pool.query('SELECT id FROM referral_profiles WHERE id = $1', [profileId]);
    if (!profile.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });

    if (clearingRate) {
      await pool.query(
        'DELETE FROM referral_service_commission_rates WHERE profile_id = $1 AND service_path = $2',
        [profileId, servicePath],
      );
      return res.json({ saved: true, removed: true, servicePath });
    }

    const result = await pool.query(
      `INSERT INTO referral_service_commission_rates (profile_id, service_path, commission_percent, updated_at)
       VALUES ($1, $2, $3, NOW())
       ON CONFLICT (profile_id, service_path)
       DO UPDATE SET commission_percent = EXCLUDED.commission_percent, updated_at = NOW()
       RETURNING profile_id, service_path, commission_percent, updated_at`,
      [profileId, servicePath, commissionPercent],
    );
    res.json({ saved: true, serviceRate: result.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to save the service commission rate.' });
  }
});

app.patch('/api/admin/referrals/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid referral profile.' });
  const rawCommissionPercent = req.body?.commissionPercent;
  const commissionPercentText = typeof rawCommissionPercent === 'number'
    ? String(rawCommissionPercent)
    : typeof rawCommissionPercent === 'string'
      ? rawCommissionPercent.trim()
      : '';
  const updates = {
    displayName: validText(req.body?.displayName, 120),
    companyName: validText(req.body?.companyName, 120),
    phone: validText(req.body?.phone, 24),
    commissionPercent: Number(commissionPercentText),
    isActive: req.body?.isActive,
  };
  if (typeof updates.isActive !== 'boolean' || !updates.displayName || !isValidTenDigitTelephone(updates.phone)) {
    return res.status(400).json({ error: 'Provide a name, active status, and a valid 10-digit phone number.' });
  }
  if (
    !/^\d{1,3}(?:\.\d{1,2})?$/.test(commissionPercentText)
    || !Number.isFinite(updates.commissionPercent)
    || updates.commissionPercent < 0
    || updates.commissionPercent > 100
  ) {
    return res.status(400).json({ error: 'Commission rate must be between 0 and 100 percent, with up to two decimal places.' });
  }
  try {
    const result = await pool.query(
      `UPDATE referral_profiles SET display_name = $1, company_name = $2, phone = $3,
         commission_percent = $4, is_active = $5, updated_at = NOW()
       WHERE id = $6 RETURNING id, commission_percent`,
      [updates.displayName, updates.companyName, updates.phone, updates.commissionPercent, updates.isActive, id],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });
    res.json({ saved: true, commissionPercent: result.rows[0].commission_percent });
  } catch {
    res.status(500).json({ error: 'Unable to update referral profile.' });
  }
});

app.post('/api/admin/referrals/:id/password', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid referral profile.' });
  if (password.length < 12 || password.length > 128) {
    return res.status(400).json({ error: 'Password must be between 12 and 128 characters.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const profile = await client.query<{ user_id: string | null; role: string | null }>(
      `SELECT p.user_id, u.role
       FROM referral_profiles p
       LEFT JOIN app_users u ON u.id = p.user_id
       WHERE p.id = $1
       FOR UPDATE OF p`,
      [id],
    );
    if (!profile.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Referral profile not found.' });
    }
    const { user_id: userId, role } = profile.rows[0];
    if (!userId) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This legacy referral profile has not been registered in the new login system.' });
    }
    if (role !== 'affiliate') {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'This profile is not linked to an affiliate account.' });
    }

    const passwordHash = await hashPassword(password);
    const updated = await client.query(
      `UPDATE app_users SET password_hash = $1, updated_at = NOW()
       WHERE id = $2 AND role = 'affiliate'
       RETURNING id`,
      [passwordHash, userId],
    );
    if (!updated.rowCount) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'Affiliate account could not be updated.' });
    }
    await client.query('DELETE FROM app_auth_sessions WHERE user_id = $1', [userId]);
    await client.query('DELETE FROM app_password_reset_tokens WHERE user_id = $1', [userId]);
    await client.query('COMMIT');
    res.json({ passwordUpdated: true, sessionsRevoked: true });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    res.status(500).json({ error: 'Unable to change the affiliate password.' });
  } finally {
    client.release();
  }
});

app.post('/api/admin/commissions', requireAdmin, async (req, res) => {
  const profileId = Number(req.body?.profileId);
  const calculationMode = req.body?.calculationMode === undefined ? 'manual' : req.body.calculationMode;
  const manualAmountCents = calculationMode === 'manual' ? zarToCents(req.body?.amount) : null;
  const saleAmountCents = calculationMode === 'sale' ? zarToCents(req.body?.saleAmount) : null;
  const servicePath = calculationMode === 'sale' ? validText(req.body?.servicePath, 300) : null;
  const description = validText(req.body?.description, 240);
  if (!Number.isSafeInteger(profileId) || profileId < 1 || !description) {
    return res.status(400).json({ error: 'Enter a referral and a description.' });
  }
  if (calculationMode !== 'sale' && calculationMode !== 'manual') {
    return res.status(400).json({ error: 'Choose a valid commission method.' });
  }
  if (calculationMode === 'manual' && manualAmountCents === null) {
    return res.status(400).json({ error: 'Enter a valid manual commission amount.' });
  }
  if (calculationMode === 'sale' && saleAmountCents === null) {
    return res.status(400).json({ error: 'Enter a sale amount between R0.01 and R1,000,000.00.' });
  }
  if (calculationMode === 'sale' && !isAffiliateCommissionServicePath(servicePath)) {
    return res.status(400).json({ error: 'Choose the service for this sale.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const profile = await client.query<{ commission_percent: number | string }>(
      'SELECT commission_percent FROM referral_profiles WHERE id = $1 AND is_active = TRUE FOR UPDATE',
      [profileId],
    );
    if (!profile.rowCount) {
      await client.query('ROLLBACK');
      return res.status(404).json({ error: 'Active referral profile not found.' });
    }

    let amountCents: number;
    let rateSnapshot: number | null = null;
    let servicePathSnapshot: string | null = null;
    if (calculationMode === 'sale') {
      const serviceRate = await client.query<{ commission_percent: number | string }>(
        `SELECT commission_percent
         FROM referral_service_commission_rates
         WHERE profile_id = $1 AND service_path = $2`,
        [profileId, servicePath],
      );
      rateSnapshot = Number(serviceRate.rows[0]?.commission_percent ?? profile.rows[0].commission_percent);
      servicePathSnapshot = servicePath;
      if (!Number.isFinite(rateSnapshot) || rateSnapshot <= 0 || rateSnapshot > 100) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'Set a commission rate greater than 0% for this service or its affiliate profile first.' });
      }
      const rateBasisPoints = Math.round(rateSnapshot * 100);
      amountCents = Math.round((saleAmountCents! * rateBasisPoints) / 10_000);
      if (amountCents < 1) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'The calculated commission is less than R0.01.' });
      }
    } else {
      amountCents = manualAmountCents!;
    }

    await client.query(
      `INSERT INTO referral_commissions
         (profile_id, amount_cents, description, created_by, sale_amount_cents, commission_rate_percent, service_path)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [
        profileId,
        amountCents,
        description,
        (req as AuthRequest).authUser!.id,
        calculationMode === 'sale' ? saleAmountCents : null,
        rateSnapshot,
        servicePathSnapshot,
      ],
    );
    await client.query('COMMIT');
    res.status(201).json({ saved: true, amountCents, saleAmountCents, commissionRatePercent: rateSnapshot, servicePath: servicePathSnapshot });
  } catch {
    await client.query('ROLLBACK').catch(() => undefined);
    res.status(500).json({ error: 'Unable to add commission.' });
  } finally {
    client.release();
  }
});

app.post('/api/admin/referrals/:id/password-reset-link', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid referral profile.' });
  try {
    const profile = await pool.query<{ user_id: string | null; role: string | null }>(
      `SELECT p.user_id, u.role
       FROM referral_profiles p
       LEFT JOIN app_users u ON u.id = p.user_id
       WHERE p.id = $1`,
      [id],
    );
    if (!profile.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });
    const { user_id: userId, role } = profile.rows[0];
    if (!userId) return res.status(409).json({ error: 'This legacy account has not been registered in the new login system.' });
    if (role !== 'affiliate') return res.status(409).json({ error: 'This profile is not linked to an affiliate account.' });

    const token = crypto.randomBytes(32).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    await pool.query('DELETE FROM app_password_reset_tokens WHERE user_id = $1', [userId]);
    await pool.query(
      `INSERT INTO app_password_reset_tokens (token_hash, user_id, expires_at, created_by)
       VALUES ($1, $2, $3, $4)`,
      [tokenHash, userId, expiresAt, (req as AuthRequest).authUser!.id],
    );
    res.json({ resetPath: `/reset-password?token=${encodeURIComponent(token)}`, expiresAt });
  } catch {
    res.status(500).json({ error: 'Unable to create a reset link.' });
  }
});

app.patch('/api/admin/commissions/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  const status = req.body?.status;
  if (!Number.isSafeInteger(id) || id < 1 || !['pending', 'approved', 'paid'].includes(status)) {
    return res.status(400).json({ error: 'Invalid commission update.' });
  }
  try {
    const result = await pool.query(
      `UPDATE referral_commissions SET status = $1, updated_at = NOW(),
         paid_at = CASE WHEN $1 = 'paid' THEN COALESCE(paid_at, NOW()) ELSE NULL END
       WHERE id = $2 RETURNING id`,
      [status, id],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Commission not found.' });
    res.json({ saved: true });
  } catch {
    res.status(500).json({ error: 'Unable to update commission.' });
  }
});

app.get('/api/admin/referrals/:id/bank-details', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid referral profile.' });
  try {
    const result = await pool.query('SELECT encrypted_payload FROM referral_bank_details WHERE profile_id = $1', [id]);
    if (!result.rowCount) return res.status(404).json({ error: 'No payout details saved.' });
    res.json({ bankDetails: decryptBankDetails(result.rows[0].encrypted_payload) });
  } catch {
    res.status(500).json({ error: 'Unable to read payout details.' });
  }
});

app.use('/api', (_req, res) => res.status(404).json({ error: 'API route not found.' }));

app.use((req, res, next) => {
  if (req.path === '/reset-password') {
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
  }
  next();
});

app.get('/sitemap.xml', createSitemapHandler);
app.get('/metadata.json', createMetadataHandler(root, pool));
app.get('/llms.txt', createLlmsHandler(root, pool));

if (process.env.NODE_ENV === 'production') {
  const distPath = path.join(root, 'dist');
  app.use(createSeoMiddleware({
    root,
    pool,
    loadIndexHtml: () => readFile(path.join(distPath, 'index.html'), 'utf8'),
  }));
  app.use(express.static(distPath));
} else {
  const vite = await createViteServer({
    root,
    server: {
      middlewareMode: true,
      allowedHosts: true,
      hmr: { server: httpServer },
    },
    appType: 'spa',
  });
  app.use(createSeoMiddleware({
    root,
    pool,
    loadIndexHtml: () => readFile(path.join(root, 'index.html'), 'utf8'),
    transformIndexHtml: (url, html) => vite.transformIndexHtml(url, html),
  }));
  app.use(vite.middlewares);
}

httpServer.listen(port, '0.0.0.0', () => {
  console.log(`IPT One app listening on port ${port}`);
});
