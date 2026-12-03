import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import express from 'express';
import type { Pool } from 'pg';
import { test } from 'node:test';
import type { AuthRequest, AuthUser } from '../server/auth';
import { createAdminMembersRouter } from '../server/adminMembers';

const withServer = async (app: express.Express, run: (baseUrl: string) => Promise<void>) => {
  const server = createServer(app);
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  const address = server.address() as AddressInfo;
  try {
    await run(`http://127.0.0.1:${address.port}`);
  } finally {
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
};

test('primary admin can invite new and existing accounts while other admins cannot manage members', async () => {
  const primaryEmail = 'owner@example.test';
  const users = new Map<string, {
    id: string;
    email: string;
    first_name: string;
    last_name: string;
    role: 'admin' | 'affiliate';
    is_active: boolean;
    created_at: string;
  }>([
    [primaryEmail, {
      id: 'primary-id',
      email: primaryEmail,
      first_name: 'Primary',
      last_name: 'Admin',
      role: 'admin',
      is_active: true,
      created_at: '2026-01-01T00:00:00.000Z',
    }],
    ['partner@example.test', {
      id: 'affiliate-id',
      email: 'partner@example.test',
      first_name: 'Existing',
      last_name: 'Partner',
      role: 'affiliate',
      is_active: true,
      created_at: '2026-02-01T00:00:00.000Z',
    }],
  ]);
  const savedResetTokens: { token_hash: string; user_id: string; expires_at: Date; created_by: string }[] = [];
  const query = async (sql: string, values: unknown[] = []) => {
    if (sql.includes('FROM app_users') && sql.includes("WHERE role = 'admin'")) {
      const rows = [...users.values()]
        .filter((user) => user.role === 'admin')
        .map((user) => ({ ...user, is_primary: user.email === primaryEmail }))
        .sort((left, right) => Number(right.is_primary) - Number(left.is_primary));
      return { rows, rowCount: rows.length };
    }
    if (sql.includes('FROM app_users WHERE email = $1 FOR UPDATE')) {
      const user = users.get(String(values[0]));
      return { rows: user ? [user] : [], rowCount: user ? 1 : 0 };
    }
    if (sql.includes("UPDATE app_users") && sql.includes("SET role = 'admin'")) {
      const user = [...users.values()].find((entry) => entry.id === values[0])!;
      user.role = 'admin';
      user.is_active = true;
      return { rows: [user], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO app_users')) {
      const [id, email, firstName, lastName] = values as [string, string, string, string];
      const user = {
        id,
        email,
        first_name: firstName,
        last_name: lastName,
        role: 'admin' as const,
        is_active: true,
        created_at: new Date().toISOString(),
      };
      users.set(email, user);
      return { rows: [user], rowCount: 1 };
    }
    if (sql.includes('INSERT INTO app_password_reset_tokens')) {
      const [token_hash, user_id, expires_at, created_by] = values as [string, string, Date, string];
      savedResetTokens.push({ token_hash, user_id, expires_at, created_by });
      return { rows: [], rowCount: 1 };
    }
    if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK'
      || sql.includes('DELETE FROM app_auth_sessions')
      || sql.includes('DELETE FROM app_password_reset_tokens')) {
      return { rows: [], rowCount: 0 };
    }
    throw new Error(`Unexpected SQL in test: ${sql}`);
  };
  const pool = {
    query,
    connect: async () => ({ query, release: () => undefined }),
  } as unknown as Pool;
  const app = express();
  app.use(express.json());
  app.use('/api/admin/members', (request, _response, next) => {
    const isPrimary = request.get('x-test-admin') !== 'secondary';
    (request as AuthRequest).authUser = {
      id: isPrimary ? 'primary-id' : 'secondary-id',
      email: isPrimary ? primaryEmail : 'other-admin@example.test',
      first_name: 'Test',
      last_name: 'Admin',
      whatsapp_number: '',
      role: 'admin',
      is_active: true,
      email_verified_at: null,
    } satisfies AuthUser;
    next();
  });
  app.use('/api/admin/members', createAdminMembersRouter(pool));

  const previousAdminEmail = process.env.ADMIN_EMAIL;
  process.env.ADMIN_EMAIL = primaryEmail;
  try {
    await withServer(app, async (baseUrl) => {
      const listResponse = await fetch(`${baseUrl}/api/admin/members`);
      assert.equal(listResponse.status, 200);
      const initialList = await listResponse.json() as { members: { is_primary: boolean }[] };
      assert.equal(initialList.members.length, 1);
      assert.equal(initialList.members[0].is_primary, true);

      const newMemberResponse = await fetch(`${baseUrl}/api/admin/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: 'New', lastName: 'Admin', email: 'new-admin@example.test' }),
      });
      assert.equal(newMemberResponse.status, 201);
      const newMember = await newMemberResponse.json() as { member: { role?: string; email: string }; setupPath: string; expiresAt: string };
      assert.equal(newMember.member.email, 'new-admin@example.test');
      assert.equal(users.get('new-admin@example.test')?.role, 'admin');
      assert.match(newMember.setupPath, /^\/reset-password\?token=/);
      assert.equal(savedResetTokens.length, 1);
      assert.equal(savedResetTokens[0].created_by, 'primary-id');
      assert.ok(savedResetTokens[0].expires_at.getTime() > Date.now());

      const promotionResponse = await fetch(`${baseUrl}/api/admin/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: 'Existing', lastName: 'Partner', email: 'PARTNER@example.test' }),
      });
      assert.equal(promotionResponse.status, 201);
      assert.equal(users.get('partner@example.test')?.role, 'admin');
      assert.equal(savedResetTokens.length, 2);

      const duplicateResponse = await fetch(`${baseUrl}/api/admin/members`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ firstName: 'New', lastName: 'Admin', email: 'new-admin@example.test' }),
      });
      assert.equal(duplicateResponse.status, 409);

      const secondaryResponse = await fetch(`${baseUrl}/api/admin/members`, {
        headers: { 'x-test-admin': 'secondary' },
      });
      assert.equal(secondaryResponse.status, 403);
    });
  } finally {
    if (previousAdminEmail === undefined) delete process.env.ADMIN_EMAIL;
    else process.env.ADMIN_EMAIL = previousAdminEmail;
  }
});
