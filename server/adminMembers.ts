import crypto from 'node:crypto';
import { Router } from 'express';
import type { Pool } from 'pg';
import { hashPassword, requireAdmin, requirePrimaryAdmin, type AuthRequest } from './auth';

const normalizeEmail = (value: unknown) => typeof value === 'string' ? value.trim().toLowerCase() : '';
const validEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
const hashToken = (token: string) => crypto.createHash('sha256').update(token).digest('hex');

export function createAdminMembersRouter(pool: Pool) {
  const router = Router();
  router.use(requireAdmin, requirePrimaryAdmin);

  router.get('/', async (_request, response) => {
    try {
      const primaryEmail = process.env.ADMIN_EMAIL?.trim().toLowerCase() || '';
      const result = await pool.query(
        `SELECT id, email, first_name, last_name, is_active, created_at,
                LOWER(email) = $1 AS is_primary
         FROM app_users
         WHERE role = 'admin'
         ORDER BY (LOWER(email) = $1) DESC, created_at ASC, email ASC`,
        [primaryEmail],
      );
      response.json({ members: result.rows });
    } catch {
      response.status(500).json({ error: 'Unable to load admin members.' });
    }
  });

  router.post('/', async (request, response) => {
    const email = normalizeEmail(request.body?.email);
    const firstName = typeof request.body?.firstName === 'string' ? request.body.firstName.trim().slice(0, 80) : '';
    const lastName = typeof request.body?.lastName === 'string' ? request.body.lastName.trim().slice(0, 80) : '';
    if (!validEmail(email) || !firstName || !lastName) {
      return response.status(400).json({ error: 'Enter a valid email address, first name, and last name.' });
    }

    const client = await pool.connect();
    const setupToken = crypto.randomBytes(32).toString('base64url');
    const expiresAt = new Date(Date.now() + 30 * 60 * 1000);
    try {
      await client.query('BEGIN');
      const existing = await client.query<{
        id: string;
        email: string;
        first_name: string;
        last_name: string;
        role: 'admin' | 'affiliate';
      }>(
        'SELECT id, email, first_name, last_name, role FROM app_users WHERE email = $1 FOR UPDATE',
        [email],
      );
      let userId: string;
      let member: Record<string, unknown>;

      if (existing.rowCount) {
        const user = existing.rows[0];
        if (user.role === 'admin') {
          await client.query('ROLLBACK');
          return response.status(409).json({ error: 'This account is already an admin member.' });
        }
        userId = user.id;
        const updated = await client.query(
          `UPDATE app_users
           SET role = 'admin', is_active = TRUE, updated_at = NOW()
           WHERE id = $1
           RETURNING id, email, first_name, last_name, is_active, created_at`,
          [userId],
        );
        member = updated.rows[0];
      } else {
        userId = crypto.randomUUID();
        const unusablePassword = crypto.randomBytes(48).toString('base64url');
        const passwordHash = await hashPassword(unusablePassword);
        const created = await client.query(
          `INSERT INTO app_users
             (id, email, first_name, last_name, whatsapp_number, password_hash, role, email_verified_at)
           VALUES ($1, $2, $3, $4, '', $5, 'admin', NOW())
           RETURNING id, email, first_name, last_name, is_active, created_at`,
          [userId, email, firstName, lastName, passwordHash],
        );
        member = created.rows[0];
      }

      await client.query('DELETE FROM app_auth_sessions WHERE user_id = $1', [userId]);
      await client.query('DELETE FROM app_password_reset_tokens WHERE user_id = $1', [userId]);
      await client.query(
        `INSERT INTO app_password_reset_tokens (token_hash, user_id, expires_at, created_by)
         VALUES ($1, $2, $3, $4)`,
        [hashToken(setupToken), userId, expiresAt, (request as AuthRequest).authUser!.id],
      );
      await client.query('COMMIT');
      response.status(201).json({
        member,
        setupPath: `/reset-password?token=${encodeURIComponent(setupToken)}`,
        expiresAt: expiresAt.toISOString(),
      });
    } catch (error) {
      await client.query('ROLLBACK').catch(() => undefined);
      if ((error as { code?: string }).code === '23505') {
        return response.status(409).json({ error: 'An account with that email already exists.' });
      }
      response.status(500).json({ error: 'Unable to add this admin member.' });
    } finally {
      client.release();
    }
  });

  return router;
}
