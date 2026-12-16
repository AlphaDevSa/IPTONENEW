import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import type { AuthRequest, AuthUser } from '../server/auth';
import {
  createAdminWhatsAppSettingsRouter,
  resolveWhatsAppBusinessConfig,
} from '../server/whatsappSettings';
import { createWhatsAppOtpRouter, sendWhatsAppAuthenticationCode } from '../server/whatsappOtp';

const createMemoryPool = () => {
  let encryptedPayload = '';
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('SELECT encrypted_payload FROM whatsapp_business_settings')) {
        return {
          rows: encryptedPayload ? [{ encrypted_payload: encryptedPayload }] : [],
          rowCount: encryptedPayload ? 1 : 0,
        };
      }
      if (sql.includes('INSERT INTO whatsapp_business_settings')) {
        encryptedPayload = String(params[0]);
        return { rows: [], rowCount: 1 };
      }
      throw new Error(`Unexpected query: ${sql}`);
    },
  };
  return { pool: pool as unknown as Pool, readEncrypted: () => encryptedPayload };
};

const startAdminSettingsServer = async (
  pool: Pool,
  graphFetch?: typeof fetch,
) => {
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
  app.use('/api/admin/whatsapp-settings', createAdminWhatsAppSettingsRouter(pool, graphFetch));
  app.use('/api/whatsapp-otp', createWhatsAppOtpRouter(pool));
  const server = app.listen(0);
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;
  return {
    server,
    url: `${baseUrl}/api/admin/whatsapp-settings`,
    otpStatusUrl: `${baseUrl}/api/whatsapp-otp/status`,
  };
};

test('admin WhatsApp settings persist encrypted and never return the access token', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'whatsapp-settings-test-secret';
  const { pool, readEncrypted } = createMemoryPool();
  const { server, url, otpStatusUrl } = await startAdminSettingsServer(pool);
  const accessToken = 'EAAtestAccessTokenThatIsLongEnough12345';

  try {
    const beforeSaveStatus = await fetch(otpStatusUrl);
    assert.deepEqual(await beforeSaveStatus.json(), { otpRequired: false });

    const save = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: '123456789012345',
        templateName: 'iptone_order_otp',
        templateLanguage: 'en_US',
        apiVersion: 'v23.0',
        accessToken,
      }),
    });
    assert.equal(save.status, 200);
    const saved = await save.json() as Record<string, unknown>;
    assert.equal(saved.configured, true);
    assert.equal(saved.accessTokenSaved, true);
    assert.equal('accessToken' in saved, false);

    const encrypted = readEncrypted();
    assert.ok(encrypted.length > 60);
    assert.equal(encrypted.includes(accessToken), false);
    assert.equal((await resolveWhatsAppBusinessConfig(pool))?.accessToken, accessToken);

    const get = await fetch(url);
    assert.equal(get.status, 200);
    const loaded = await get.json() as Record<string, unknown>;
    assert.equal(loaded.templateName, 'iptone_order_otp');
    assert.equal(loaded.templateLanguage, 'en_US');
    assert.equal('accessToken' in loaded, false);
    assert.equal(JSON.stringify(loaded).includes(accessToken), false);
    const afterSaveStatus = await fetch(otpStatusUrl);
    assert.deepEqual(await afterSaveStatus.json(), { otpRequired: true });
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('blank replacement token preserves the encrypted access token', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'whatsapp-settings-preserve-test-secret';
  const { pool } = createMemoryPool();
  const { server, url } = await startAdminSettingsServer(pool);
  const accessToken = 'EAAtestAccessTokenThatIsLongEnough12345';

  try {
    const firstSave = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: '123456789012345',
        templateName: 'iptone_order_otp',
        templateLanguage: 'en_US',
        apiVersion: 'v23.0',
        accessToken,
      }),
    });
    assert.equal(firstSave.status, 200);

    const secondSave = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: '123456789012345',
        templateName: 'iptone_order_otp',
        templateLanguage: 'en_US',
        apiVersion: 'v23.0',
        accessToken: '',
      }),
    });
    assert.equal(secondSave.status, 200);
    assert.equal((await resolveWhatsAppBusinessConfig(pool))?.accessToken, accessToken);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('WhatsApp connection test checks Graph API without sending a message', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'whatsapp-settings-graph-test-secret';
  const { pool } = createMemoryPool();
  let requestUrl = '';
  let requestAuthorization = '';
  const graphFetch: typeof fetch = async (input, init) => {
    requestUrl = String(input);
    requestAuthorization = new Headers(init?.headers).get('Authorization') || '';
    return new Response(JSON.stringify({
      display_phone_number: '+27 83 600 0152',
      verified_name: 'IPT One',
    }), { status: 200, headers: { 'Content-Type': 'application/json' } });
  };
  const { server, url } = await startAdminSettingsServer(pool, graphFetch);
  const accessToken = 'EAAtestAccessTokenThatIsLongEnough12345';

  try {
    const save = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: '123456789012345',
        templateName: 'iptone_order_otp',
        templateLanguage: 'en_US',
        apiVersion: 'v23.0',
        accessToken,
      }),
    });
    assert.equal(save.status, 200);

    const testResponse = await fetch(`${url}/test`, { method: 'POST' });
    assert.equal(testResponse.status, 200);
    assert.deepEqual(await testResponse.json(), {
      verified: true,
      displayPhoneNumber: '+27 83 600 0152',
      verifiedName: 'IPT One',
    });
    assert.match(requestUrl, /graph\.facebook\.com\/v23\.0\/123456789012345\?fields=/);
    assert.equal(requestAuthorization, `Bearer ${accessToken}`);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSecret;
  }
});

test('OTP delivery uses the administrator-saved phone ID, token, and template', async () => {
  const originalFetch = globalThis.fetch;
  const config = {
    accessToken: 'EAAtestAccessTokenThatIsLongEnough12345',
    phoneNumberId: '123456789012345',
    templateName: 'iptone_order_otp',
    templateLanguage: 'en_US',
    apiVersion: 'v23.0',
  };
  let requestUrl = '';
  let requestAuthorization = '';
  let requestBody: Record<string, any> = {};
  globalThis.fetch = async (input, init) => {
    requestUrl = String(input);
    requestAuthorization = new Headers(init?.headers).get('Authorization') || '';
    requestBody = JSON.parse(String(init?.body));
    return new Response('{}', { status: 200 });
  };

  try {
    await sendWhatsAppAuthenticationCode('0836000152', '123456', config);
    assert.equal(requestUrl, 'https://graph.facebook.com/v23.0/123456789012345/messages');
    assert.equal(requestAuthorization, `Bearer ${config.accessToken}`);
    assert.equal(requestBody.to, '27836000152');
    assert.equal(requestBody.template.name, 'iptone_order_otp');
    assert.equal(requestBody.template.language.code, 'en_US');
    assert.equal(requestBody.template.components[0].parameters[0].text, '123456');
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test('WhatsApp settings reject invalid sender and template configuration', async () => {
  const originalSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'whatsapp-settings-validation-test-secret';
  const { pool, readEncrypted } = createMemoryPool();
  const { server, url } = await startAdminSettingsServer(pool);

  try {
    const response = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        phoneNumberId: 'not-a-number',
        templateName: 'Invalid Template Name',
        templateLanguage: 'en_US',
        apiVersion: '23.0',
        accessToken: 'EAAtestAccessTokenThatIsLongEnough12345',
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
