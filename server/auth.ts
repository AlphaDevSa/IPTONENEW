import crypto from 'node:crypto';
import { Router, type NextFunction, type Request, type Response } from 'express';
import type { Pool, PoolClient } from 'pg';
import { isValidTenDigitTelephone } from '../telephoneValidation';

const SESSION_COOKIE = 'iptone_affiliate_session';
const SESSION_TTL_MS = 14 * 24 * 60 * 60 * 1000;
const PASSWORD_MIN_LENGTH = 12;
const PASSWORD_HASH_BYTES = 64;
const SCRYPT_OPTIONS = { N: 16_384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };

export interface AuthUser {
  id: string;
  email: string;
  first_name: string;
  last_name: string;
  whatsapp_number: string;
  role: 'admin' | 'affiliate';
  is_active: boolean;
  email_verified_at: string | null;
}

export interface AuthRequest extends Request {
  authUser?: AuthUser;
  authSessionHash?: string;
}

const safeUser = (user: AuthUser) => ({
  id: user.id,
  email: user.email,
  firstName: user.first_name,
  lastName: user.last_name,
  whatsappNumber: user.whatsapp_number,
  role: user.role,
  isActive: user.is_active,
  emailVerified: Boolean(user.email_verified_at),
  isPrimaryAdmin: user.role === 'admin'
    && user.email.toLowerCase() === (process.env.ADMIN_EMAIL?.trim().toLowerCase() || ''),
});

const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');
const normalizeEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
const readCookie = (request: Request, name: string) => {
  const cookieHeader = request.headers.cookie || '';
  for (const part of cookieHeader.split(';')) {
    const separator = part.indexOf('=');
    if (separator < 0 || part.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(part.slice(separator + 1).trim());
    } catch {
      return '';
    }
  }
  return '';
};

const setSessionCookie = (response: Response, token: string) => {
  const secure = process.env.NODE_ENV === 'production';
  response.cookie(SESSION_COOKIE, token, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
    maxAge: SESSION_TTL_MS,
  });
};

export const clearSessionCookie = (response: Response) => {
  const secure = process.env.NODE_ENV === 'production';
  response.clearCookie(SESSION_COOKIE, {
    httpOnly: true,
    secure,
    sameSite: 'lax',
    path: '/',
  });
};

export async function hashPassword(password: string): Promise<string> {
  const salt = crypto.randomBytes(16);
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(password, salt, PASSWORD_HASH_BYTES, SCRYPT_OPTIONS, (error, key) => {
      if (error) reject(error);
      else resolve(key as Buffer);
    });
  });
  return `scrypt$${SCRYPT_OPTIONS.N}$${SCRYPT_OPTIONS.r}$${SCRYPT_OPTIONS.p}$${salt.toString('hex')}$${derived.toString('hex')}`;
}

export async function seedInitialAccounts(pool: Pool, adminEmail: string, initialAdminPassword: string) {
  const existingAdmin = await pool.query('SELECT id FROM app_users WHERE email = $1 AND role = $2', [adminEmail, 'admin']);
  let adminId = existingAdmin.rows[0]?.id as string | undefined;
  if (!adminId) {
    if (!initialAdminPassword || initialAdminPassword.length < PASSWORD_MIN_LENGTH || initialAdminPassword.length > 128) {
      throw new Error('INITIAL_ADMIN_PASSWORD must be set to a password of at least 12 characters before the first admin can be created.');
    }
    adminId = crypto.randomUUID();
    const passwordHash = await hashPassword(initialAdminPassword);
    await pool.query(
      `INSERT INTO app_users
         (id, email, first_name, last_name, whatsapp_number, password_hash, role, email_verified_at)
       VALUES ($1, $2, 'IPT One', 'Admin', '', $3, 'admin', NOW())`,
      [adminId, adminEmail, passwordHash],
    );
  }

  if (process.env.NODE_ENV === 'production') return;

  const demoEmail = 'demo.affiliate@iptone.co.za';
  const existingDemo = await pool.query<{ id: string }>('SELECT id FROM app_users WHERE email = $1', [demoEmail]);
  if (existingDemo.rowCount) return;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const demoId = crypto.randomUUID();
    const generatedPassword = `${crypto.randomBytes(32).toString('base64url')}A9!`;
    const passwordHash = await hashPassword(generatedPassword);
    const demoUser = await client.query(
      `INSERT INTO app_users (id, email, first_name, last_name, whatsapp_number, password_hash, role, email_verified_at)
       VALUES ($1, $2, 'Demo', 'Affiliate', '', $3, 'affiliate', NOW())
       RETURNING id`,
      [demoId, demoEmail, passwordHash],
    );
    const profile = await client.query<{ id: number }>(
      `INSERT INTO referral_profiles
         (user_id, referral_code, display_name, email, company_name, phone, is_active)
       VALUES ($1, $2, 'Demo Affiliate', $3, 'IPT One Demo', '', TRUE)
       RETURNING id`,
      [demoUser.rows[0].id, `IPT-DEMO-${crypto.randomBytes(3).toString('hex').toUpperCase()}`, demoEmail],
    );
    const profileId = profile.rows[0].id;
    await client.query(
      `INSERT INTO referral_events (profile_id, event_type, landing_path, source, campaign)
       VALUES ($1, 'click', '/', 'demo', 'demo-account'), ($1, 'lead', '/services', 'demo', 'demo-account')`,
      [profileId],
    );
    await client.query(
      `INSERT INTO referral_commissions (profile_id, amount_cents, description, status, created_by)
       VALUES ($1, 12500, 'Demo affiliate commission', 'approved', $2)`,
      [profileId, adminId],
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => undefined);
    throw error;
  } finally {
    client.release();
  }
}

async function verifyPassword(password: string, storedHash: string): Promise<boolean> {
  const [algorithm, n, r, p, saltHex, hashHex] = storedHash.split('$');
  if (algorithm !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const derived = await new Promise<Buffer>((resolve, reject) => {
    crypto.scrypt(
      password,
      Buffer.from(saltHex, 'hex'),
      expected.length,
      { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 },
      (error, key) => {
        if (error) reject(error);
        else resolve(key as Buffer);
      },
    );
  });
  return expected.length === derived.length && crypto.timingSafeEqual(expected, derived);
}

export function createRateLimiter(prefix: string, maxAttempts: number, windowMs: number) {
  const attempts = new Map<string, number[]>();
  return (request: Request, response: Response, next: NextFunction) => {
    const now = Date.now();
    const key = `${prefix}:${request.ip || request.socket.remoteAddress || 'unknown'}`;
    const recent = (attempts.get(key) || []).filter((timestamp) => now - timestamp < windowMs);
    if (recent.length >= maxAttempts) {
      response.setHeader('Retry-After', String(Math.ceil((windowMs - (now - recent[0])) / 1000)));
      return response.status(429).json({ error: 'Too many attempts. Please wait and try again.' });
    }
    recent.push(now);
    attempts.set(key, recent);
    if (attempts.size > 2_000) {
      for (const [storedKey, timestamps] of attempts) {
        if (!timestamps.some((timestamp) => now - timestamp < windowMs)) attempts.delete(storedKey);
      }
    }
    next();
  };
}

export function loadAuthUser(pool: Pool) {
  return async (request: AuthRequest, response: Response, next: NextFunction) => {
    const token = readCookie(request, SESSION_COOKIE);
    if (!token) return next();
    const sessionHash = hashToken(token);
    try {
      const result = await pool.query<AuthUser>(
        `SELECT u.id, u.email, u.first_name, u.last_name, u.whatsapp_number,
                u.role, u.is_active, u.email_verified_at
         FROM app_auth_sessions s
         JOIN app_users u ON u.id = s.user_id
         WHERE s.token_hash = $1 AND s.expires_at > NOW() AND u.is_active = TRUE`,
        [sessionHash],
      );
      if (result.rowCount) {
        request.authUser = result.rows[0];
        request.authSessionHash = sessionHash;
      } else {
        clearSessionCookie(response);
      }
      next();
    } catch {
      response.status(500).json({ error: 'Unable to verify your session.' });
    }
  };
}

export function requireUser(request: Request, response: Response, next: NextFunction) {
  if (!(request as AuthRequest).authUser) {
    return response.status(401).json({ error: 'Please sign in to continue.' });
  }
  next();
}

export function requireAdmin(request: Request, response: Response, next: NextFunction) {
  const user = (request as AuthRequest).authUser;
  if (!user) return response.status(401).json({ error: 'Please sign in to continue.' });
  if (user.role !== 'admin') {
    return response.status(403).json({ error: 'Administrator access required.' });
  }
  next();
}

export function requirePrimaryAdmin(request: Request, response: Response, next: NextFunction) {
  const user = (request as AuthRequest).authUser;
  const configuredAdminEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  if (!user) return response.status(401).json({ error: 'Please sign in to continue.' });
  if (user.role !== 'admin' || !configuredAdminEmail || user.email.toLowerCase() !== configuredAdminEmail) {
    return response.status(403).json({ error: 'Only the primary administrator can manage admin members.' });
  }
  next();
}

export function createAuthRouter(
  pool: Pool,
  adminEmail: string,
  ensureAffiliateProfile: (user: AuthUser, client: PoolClient) => Promise<unknown>,
  sendWelcomeEmail?: (user: AuthUser) => Promise<'sent' | 'not_configured' | 'no_template' | 'failed'>,
) {
  const router = Router();
  const limitLogin = createRateLimiter('auth-login', 10, 15 * 60 * 1000);
  const limitRegister = createRateLimiter('auth-register', 5, 60 * 60 * 1000);
  const limitReset = createRateLimiter('auth-reset', 10, 15 * 60 * 1000);

  const createSession = async (userId: string, response: Response) => {
    const token = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + SESSION_TTL_MS);
    await pool.query(
      'INSERT INTO app_auth_sessions (token_hash, user_id, expires_at) VALUES ($1, $2, $3)',
      [hashToken(token), userId, expiresAt],
    );
    setSessionCookie(response, token);
  };

  router.get('/me', (request: AuthRequest, response) => {
    response.json({ user: request.authUser ? safeUser(request.authUser) : null });
  });

  router.post('/register', limitRegister, async (request: Request, response: Response) => {
    const firstName = typeof request.body?.name === 'string' ? request.body.name.trim().slice(0, 80) : '';
    const lastName = typeof request.body?.lastName === 'string' ? request.body.lastName.trim().slice(0, 80) : '';
    const whatsappNumber = typeof request.body?.whatsappNumber === 'string' ? request.body.whatsappNumber.trim().slice(0, 24) : '';
    const email = normalizeEmail(request.body?.email);
    const password = typeof request.body?.password === 'string' ? request.body.password : '';
    if (!firstName || !lastName || !isValidTenDigitTelephone(whatsappNumber) || !validEmail(email) || password.length < PASSWORD_MIN_LENGTH || password.length > 128) {
      return response.status(400).json({ error: 'Enter your name, a valid 10-digit WhatsApp number, valid email, and a password of at least 12 characters.' });
    }
    if (email === adminEmail) {
      return response.status(403).json({ error: 'The administrator account is provisioned separately.' });
    }
    try {
      const id = crypto.randomUUID();
      const passwordHash = await hashPassword(password);
      const client = await pool.connect();
      let createdUser: AuthUser;
      try {
        await client.query('BEGIN');
        const created = await client.query<AuthUser>(
          `INSERT INTO app_users (id, email, first_name, last_name, whatsapp_number, password_hash, role)
           VALUES ($1, $2, $3, $4, $5, $6, 'affiliate')
           RETURNING id, email, first_name, last_name, whatsapp_number, role, is_active, email_verified_at`,
          [id, email, firstName, lastName, whatsappNumber, passwordHash],
        );
        createdUser = created.rows[0];
        await ensureAffiliateProfile(createdUser, client);
        await client.query(
          `INSERT INTO form_submissions
             (capture_token, form_name, source_path, submitted_email, fields, channel, delivery_status)
           VALUES ($1, 'Affiliate account sign-up', '/sign-up', $2, $3::jsonb, 'affiliate_signup', 'received')`,
          [
            crypto.randomUUID(),
            email,
            JSON.stringify({
              first_name: firstName,
              last_name: lastName,
              whatsapp_number: whatsappNumber,
              email,
            }),
          ],
        );
        await client.query('COMMIT');
      } catch (error) {
        await client.query('ROLLBACK').catch(() => undefined);
        if ((error as { code?: string }).code === '23505') {
          return response.status(409).json({ error: 'An account with that email already exists.' });
        }
        return response.status(500).json({ error: 'Unable to create your affiliate profile.' });
      } finally {
        client.release();
      }
      await createSession(id, response);
      let welcomeEmailStatus: 'sent' | 'not_configured' | 'no_template' | 'failed' = 'not_configured';
      if (sendWelcomeEmail) {
        try {
          welcomeEmailStatus = await sendWelcomeEmail(createdUser);
        } catch {
          welcomeEmailStatus = 'failed';
        }
      }
      response.status(201).json({ user: safeUser(createdUser), welcomeEmailStatus });
    } catch (error) {
      if ((error as { code?: string }).code === '23505') {
        return response.status(409).json({ error: 'An account with that email already exists.' });
      }
      response.status(500).json({ error: 'Unable to create your account.' });
    }
  });

  router.post('/login', limitLogin, async (request: Request, response: Response) => {
    const email = normalizeEmail(request.body?.email);
    const password = typeof request.body?.password === 'string' ? request.body.password : '';
    if (!validEmail(email) || !password || password.length > 128) {
      return response.status(400).json({ error: 'Enter your email address and password.' });
    }
    try {
      const result = await pool.query<AuthUser & { password_hash: string }>(
        `SELECT id, email, first_name, last_name, whatsapp_number, role,
                is_active, email_verified_at, password_hash
         FROM app_users WHERE email = $1`,
        [email],
      );
      const user = result.rows[0];
      if (!user || !user.is_active || !(await verifyPassword(password, user.password_hash))) {
        return response.status(401).json({ error: 'Email or password is incorrect.' });
      }
      await createSession(user.id, response);
      response.json({ user: safeUser(user) });
    } catch {
      response.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  router.post('/logout', async (request: AuthRequest, response: Response) => {
    try {
      if (request.authSessionHash) {
        await pool.query('DELETE FROM app_auth_sessions WHERE token_hash = $1', [request.authSessionHash]);
      }
      clearSessionCookie(response);
      response.json({ signedOut: true });
    } catch {
      response.status(500).json({ error: 'Unable to sign out.' });
    }
  });

  router.post('/reset-password', limitReset, async (request: Request, response: Response) => {
    const token = typeof request.body?.token === 'string' ? request.body.token : '';
    const password = typeof request.body?.password === 'string' ? request.body.password : '';
    if (!token || password.length < PASSWORD_MIN_LENGTH || password.length > 128) {
      return response.status(400).json({ error: 'Enter a valid reset link and a password of at least 12 characters.' });
    }
    const client = await pool.connect();
    try {
      const passwordHash = await hashPassword(password);
      await client.query('BEGIN');
      const tokenResult = await client.query<{ user_id: string }>(
        `DELETE FROM app_password_reset_tokens
         WHERE token_hash = $1 AND expires_at > NOW()
         RETURNING user_id`,
        [hashToken(token)],
      );
      if (!tokenResult.rowCount) {
        await client.query('ROLLBACK');
        return response.status(400).json({ error: 'This reset link is invalid or has expired. Ask the administrator for a new link.' });
      }
      const userId = tokenResult.rows[0].user_id;
      await client.query('UPDATE app_users SET password_hash = $1, updated_at = NOW() WHERE id = $2', [passwordHash, userId]);
      await client.query('DELETE FROM app_auth_sessions WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM app_password_reset_tokens WHERE user_id = $1', [userId]);
      await client.query('COMMIT');
      clearSessionCookie(response);
      response.json({ passwordUpdated: true });
    } catch {
      await client.query('ROLLBACK').catch(() => undefined);
      response.status(500).json({ error: 'Unable to reset the password.' });
    } finally {
      client.release();
    }
  });

  return router;
}
