import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import type { AuthRequest, AuthUser } from '../server/auth';
import {
  createAdminPayFastSettingsRouter,
  getStoredPayFastConfig,
} from '../server/payfastSettings';

const createMemoryPool = () => {
  let encryptedPayload = '';
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('SELECT encrypted_payload FROM payfast_settings')) {
        return {
          rows: encryptedPayload ? [{ encrypted_payload: encryptedPayload }] : [],
          rowCount: encryptedPayload ? 1 : 0,
        };
      }
      if (sql.includes('INSERT INTO payfast_settings')) {
        encryptedPayload = String(params[0]);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  return { pool: pool as unknown as Pool, readEncrypted: () => encryptedPayload };
};

const startSettingsServer = async (pool: Pool) => {
  const app = express();
  app.use(express.json());
  app.use((request, _response, next) => {
    (request as AuthRequest).authUser = {
      id: 'admin-user',
      email: 'admin@iptone.co.za',
      role: 'admin',
    } as AuthUser;
    next();
  });
  app.use('/api/admin/payfast-settings', createAdminPayFastSettingsRouter(pool));
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  return {
    server,
    url: `http://127.0.0.1:${address.port}/api/admin/payfast-settings`,
  };
};

test('PayFast settings are encrypted and never returned to the admin page', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'payfast-settings-test-secret';
  const { pool, readEncrypted } = createMemoryPool();
  const { server, url } = await startSettingsServer(pool);
  const merchantKey = 'test-merchant-key-value';
  const passphrase = 'test-passphrase-value';

  try {
    const save = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: '10000100',
        merchantKey,
        passphrase,
        mode: 'sandbox',
      }),
    });
    assert.equal(save.status, 200);
    const saved = await save.json() as Record<string, unknown>;
    assert.equal(saved.configured, true);
    assert.equal(saved.merchantKeySaved, true);
    assert.equal(saved.passphraseSaved, true);
    assert.equal('merchantKey' in saved, false);
    assert.equal('passphrase' in saved, false);

    const encrypted = readEncrypted();
    assert.ok(encrypted.length > 60);
    assert.equal(encrypted.includes(merchantKey), false);
    assert.equal(encrypted.includes(passphrase), false);
    assert.deepEqual(await getStoredPayFastConfig(pool), {
      merchantId: '10000100',
      merchantKey,
      passphrase,
      mode: 'sandbox',
    });

    const load = await fetch(url);
    assert.equal(load.status, 200);
    const loaded = await load.json() as Record<string, unknown>;
    assert.equal(loaded.merchantId, '10000100');
    assert.equal(loaded.mode, 'sandbox');
    assert.equal('merchantKey' in loaded, false);
    assert.equal('passphrase' in loaded, false);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('PayFast settings retain blank saved credentials and can clear the passphrase', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'payfast-settings-retain-test-secret';
  const { pool } = createMemoryPool();
  const { server, url } = await startSettingsServer(pool);

  try {
    const firstSave = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: '10000100',
        merchantKey: 'existing-key',
        passphrase: 'existing-passphrase',
        mode: 'sandbox',
      }),
    });
    assert.equal(firstSave.status, 200);

    const secondSave = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: '10000100',
        merchantKey: '',
        passphrase: '',
        mode: 'live',
      }),
    });
    assert.equal(secondSave.status, 200);
    assert.deepEqual(await getStoredPayFastConfig(pool), {
      merchantId: '10000100',
      merchantKey: 'existing-key',
      passphrase: 'existing-passphrase',
      mode: 'live',
    });

    const clearPassphrase = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: '10000100',
        merchantKey: '',
        passphrase: '',
        clearPassphrase: true,
        mode: 'live',
      }),
    });
    assert.equal(clearPassphrase.status, 200);
    assert.deepEqual(await getStoredPayFastConfig(pool), {
      merchantId: '10000100',
      merchantKey: 'existing-key',
      passphrase: '',
      mode: 'live',
    });
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('PayFast settings reject invalid merchant IDs and modes', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'payfast-settings-validation-test-secret';
  const { pool, readEncrypted } = createMemoryPool();
  const { server, url } = await startSettingsServer(pool);

  try {
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        merchantId: 'not-an-id',
        merchantKey: 'merchant-key',
        passphrase: '',
        mode: 'production',
      }),
    });
    assert.equal(response.status, 400);
    assert.equal(readEncrypted(), '');
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});
