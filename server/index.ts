import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express, { type NextFunction, type Request, type Response } from 'express';
import { clerkClient, clerkMiddleware, getAuth } from '@clerk/express';
import { publishableKeyFromHost } from '@clerk/shared/keys';
import { Pool } from 'pg';
import { createServer as createViteServer } from 'vite';
import {
  CLERK_PROXY_PATH,
  clerkProxyMiddleware,
  getClerkProxyHost,
} from './middlewares/clerkProxyMiddleware';

const app = express();
const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const port = Number(process.env.PORT || 5000);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const adminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required.');
if (!process.env.SESSION_SECRET) throw new Error('SESSION_SECRET is required to protect payout details.');

app.use(CLERK_PROXY_PATH, clerkProxyMiddleware());
app.use(express.json({ limit: '32kb' }));
app.use(clerkMiddleware((req) => ({
  publishableKey: publishableKeyFromHost(
    getClerkProxyHost(req) ?? '',
    process.env.CLERK_PUBLISHABLE_KEY,
  ),
})));

type AuthedRequest = Request & { userId?: string; isAdmin?: boolean };

const requireUser = (req: Request, res: Response, next: NextFunction) => {
  const userId = getAuth(req).userId;
  if (!userId) return res.status(401).json({ error: 'Please sign in to continue.' });
  (req as AuthedRequest).userId = userId;
  next();
};

const requireAdmin = async (req: Request, res: Response, next: NextFunction) => {
  if (!adminEmail) return res.status(503).json({ error: 'Administrator access is not configured.' });
  const userId = getAuth(req).userId;
  if (!userId) return res.status(401).json({ error: 'Please sign in to continue.' });
  try {
    const user = await clerkClient.users.getUser(userId);
    const primary = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
    if (!primary || primary.emailAddress.toLowerCase() !== adminEmail || primary.verification?.status !== 'verified') {
      return res.status(403).json({ error: 'Administrator access required.' });
    }
    (req as AuthedRequest).userId = userId;
    (req as AuthedRequest).isAdmin = true;
    next();
  } catch {
    res.status(401).json({ error: 'Unable to verify your account. Please sign in again.' });
  }
};

const profileFor = async (userId: string) => {
  const existing = await pool.query(
    'SELECT id, clerk_user_id, referral_code, display_name, company_name, phone, is_active, created_at FROM referral_profiles WHERE clerk_user_id = $1',
    [userId],
  );
  if (existing.rowCount) return existing.rows[0];

  const user = await clerkClient.users.getUser(userId);
  const unsafeMetadata = user.unsafeMetadata as Record<string, unknown>;
  const metadataName = [unsafeMetadata.firstName, unsafeMetadata.lastName]
    .filter((part): part is string => typeof part === 'string')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ');
  const name = user.fullName || metadataName || user.primaryEmailAddress?.emailAddress || 'Referral partner';
  const email = user.primaryEmailAddress?.emailAddress || '';
  const phone = typeof unsafeMetadata.whatsappNumber === 'string' ? unsafeMetadata.whatsappNumber.trim() : null;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const code = `IPT-${crypto.randomBytes(5).toString('hex').toUpperCase()}`;
    try {
      const created = await pool.query(
        `INSERT INTO referral_profiles (clerk_user_id, referral_code, display_name, email, phone)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (clerk_user_id) DO UPDATE SET clerk_user_id = EXCLUDED.clerk_user_id
         RETURNING id, clerk_user_id, referral_code, display_name, company_name, phone, is_active, created_at`,
        [userId, code, name, email, phone],
      );
      return created.rows[0];
    } catch (error) {
      if ((error as { code?: string }).code !== '23505') throw error;
    }
  }
  throw new Error('Unable to generate a unique referral code.');
};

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

app.get('/api/health', (_req, res) => res.json({ ok: true }));

app.post('/api/referrals/track', async (req, res) => {
  const code = validText(req.body?.code, 40).toUpperCase();
  const eventType = req.body?.eventType === 'lead' ? 'lead' : 'click';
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
    const userId = (req as AuthedRequest).userId!;
    const user = await clerkClient.users.getUser(userId);
    const primaryEmail = user.emailAddresses.find((email) => email.id === user.primaryEmailAddressId);
    if (adminEmail && primaryEmail?.emailAddress.toLowerCase() === adminEmail && primaryEmail.verification?.status === 'verified') {
      return res.json({ role: 'admin', name: user.fullName || primaryEmail.emailAddress });
    }

    const profile = await profileFor(userId);
    const [activity, commissions, bank] = await Promise.all([
      pool.query(
        `SELECT
           COUNT(*) FILTER (WHERE event_type = 'click')::int AS clicks,
           COUNT(*) FILTER (WHERE event_type = 'lead')::int AS leads
         FROM referral_events WHERE profile_id = $1`,
        [profile.id],
      ),
      pool.query(
        `SELECT id, amount_cents, currency, description, status, created_at, paid_at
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
    const profile = await profileFor((req as AuthedRequest).userId!);
    const displayName = validText(req.body?.displayName, 120);
    if (!displayName) return res.status(400).json({ error: 'Name is required.' });
    const updated = await pool.query(
      `UPDATE referral_profiles SET display_name = $1, company_name = $2, phone = $3, updated_at = NOW()
       WHERE id = $4
       RETURNING id, referral_code, display_name, company_name, phone, is_active, created_at`,
      [
        displayName,
        validText(req.body?.companyName, 120),
        validText(req.body?.phone, 40),
        profile.id,
      ],
    );
    res.json({ profile: updated.rows[0] });
  } catch {
    res.status(500).json({ error: 'Unable to update your profile.' });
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
    const profile = await profileFor((req as AuthedRequest).userId!);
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
      `SELECT p.id, p.referral_code, p.display_name, p.email, p.company_name, p.phone, p.is_active, p.created_at,
          (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'click') AS clicks,
          (SELECT COUNT(*)::int FROM referral_events e WHERE e.profile_id = p.id AND e.event_type = 'lead') AS leads,
          (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status <> 'paid') AS outstanding_cents,
          (SELECT COALESCE(SUM(c.amount_cents), 0)::bigint FROM referral_commissions c WHERE c.profile_id = p.id AND c.status = 'paid') AS paid_cents
       FROM referral_profiles p
       ORDER BY p.created_at DESC`,
    );
    const commissions = await pool.query(
      `SELECT c.id, c.profile_id, c.amount_cents, c.currency, c.description, c.status, c.created_at, c.paid_at,
          p.display_name, p.email, p.referral_code
       FROM referral_commissions c JOIN referral_profiles p ON p.id = c.profile_id
       ORDER BY c.created_at DESC`,
    );
    res.json({ referrals: result.rows, commissions: commissions.rows });
  } catch {
    res.status(500).json({ error: 'Unable to load the admin dashboard.' });
  }
});

app.patch('/api/admin/referrals/:id', requireAdmin, async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return res.status(400).json({ error: 'Invalid referral profile.' });
  const updates = {
    displayName: validText(req.body?.displayName, 120),
    companyName: validText(req.body?.companyName, 120),
    phone: validText(req.body?.phone, 40),
    isActive: req.body?.isActive,
  };
  if (typeof updates.isActive !== 'boolean' || !updates.displayName) {
    return res.status(400).json({ error: 'Provide a name and active status.' });
  }
  try {
    const result = await pool.query(
      `UPDATE referral_profiles SET display_name = $1, company_name = $2, phone = $3,
         is_active = $4, updated_at = NOW()
       WHERE id = $5 RETURNING id`,
      [updates.displayName, updates.companyName, updates.phone, updates.isActive, id],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Referral profile not found.' });
    res.json({ saved: true });
  } catch {
    res.status(500).json({ error: 'Unable to update referral profile.' });
  }
});

app.post('/api/admin/commissions', requireAdmin, async (req, res) => {
  const profileId = Number(req.body?.profileId);
  const amount = Number(req.body?.amount);
  const description = validText(req.body?.description, 240);
  if (!Number.isSafeInteger(profileId) || profileId < 1 || !Number.isFinite(amount) || amount <= 0 || amount > 1_000_000 || !description) {
    return res.status(400).json({ error: 'Enter a referral, a valid amount, and a description.' });
  }
  try {
    const result = await pool.query(
      `INSERT INTO referral_commissions (profile_id, amount_cents, description, created_by)
       SELECT id, $2, $3, $4 FROM referral_profiles WHERE id = $1 AND is_active = TRUE
       RETURNING id`,
      [profileId, Math.round(amount * 100), description, (req as AuthedRequest).userId!],
    );
    if (!result.rowCount) return res.status(404).json({ error: 'Active referral profile not found.' });
    res.status(201).json({ saved: true });
  } catch {
    res.status(500).json({ error: 'Unable to add commission.' });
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

if (process.env.NODE_ENV === 'production') {
  app.use(express.static(path.join(root, 'dist')));
  app.get('*splat', (_req, res) => res.sendFile(path.join(root, 'dist', 'index.html')));
} else {
  const vite = await createViteServer({
    root,
    server: { middlewareMode: true, allowedHosts: true },
    appType: 'spa',
  });
  app.use(vite.middlewares);
}

app.listen(port, '0.0.0.0', () => {
  console.log(`IPT One app listening on port ${port}`);
});
