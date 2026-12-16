import assert from 'node:assert/strict';
import { once } from 'node:events';
import express from 'express';
import type { Pool } from 'pg';
import test from 'node:test';
import {
  buildWhatsAppOtpTemplatePayload,
  consumeVerifiedWhatsAppNumber,
  createWhatsAppOtpRouter,
} from '../server/whatsappOtp';

type ChallengeRow = {
  id: string;
  phoneHash: string;
  codeHash: string | null;
  tokenHash: string | null;
  status: string;
  attempts: number;
  expiresAt: Date;
  sentAt: Date | null;
};

const createMemoryPool = () => {
  let row: ChallengeRow | null = null;
  const pool = {
    query: async (sql: string, params: unknown[] = []) => {
      if (sql.includes('SELECT COUNT(*)::int AS send_count')) {
        const sent = row && row.sentAt && ['sent', 'verified', 'used'].includes(row.status);
        return {
          rows: [{
            send_count: sent ? 1 : 0,
            seconds_since_last: sent ? Math.floor((Date.now() - row.sentAt.getTime()) / 1000) : null,
          }],
          rowCount: 1,
        };
      }
      if (sql.includes('INSERT INTO whatsapp_otp_challenges')) {
        row = {
          id: String(params[0]),
          phoneHash: String(params[1]),
          codeHash: String(params[2]),
          tokenHash: null,
          status: 'sending',
          attempts: 0,
          expiresAt: new Date(Date.now() + 5 * 60 * 1000),
          sentAt: null,
        };
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("SET status = 'sent'")) {
        if (row?.id === params[0]) {
          row.status = 'sent';
          row.sentAt = new Date();
        }
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("SET status = 'failed'")) {
        if (row?.phoneHash === params[0] || row?.id === params[0]) row.status = 'failed';
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes("SET status = 'used'")) {
        const valid = row?.phoneHash === params[0]
          && row.tokenHash === params[1]
          && row.status === 'verified'
          && row.expiresAt.getTime() > Date.now();
        if (valid && row) row.status = 'used';
        return { rows: valid ? [{ id: row?.id }] : [], rowCount: valid ? 1 : 0 };
      }
      return { rows: [], rowCount: 0 };
    },
    connect: async () => ({
      query: async (sql: string, params: unknown[] = []) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [], rowCount: 0 };
        if (sql.includes('SELECT code_hash, status, attempts, expires_at')) {
          if (row?.id !== params[0] || row.phoneHash !== params[1]) return { rows: [], rowCount: 0 };
          return {
            rows: [{
              code_hash: row.codeHash,
              status: row.status,
              attempts: row.attempts,
              expires_at: row.expiresAt,
            }],
            rowCount: 1,
          };
        }
        if (sql.includes('SET attempts =')) {
          if (row?.id === params[0]) {
            row.attempts = Number(params[1]);
            row.status = String(params[2]);
          }
          return { rows: [], rowCount: 1 };
        }
        if (sql.includes("SET status = 'verified'")) {
          if (row?.id === params[0]) {
            row.status = 'verified';
            row.codeHash = null;
            row.tokenHash = String(params[1]);
          }
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      },
      release: () => undefined,
    }),
  };
  return pool as unknown as Pool;
};

const postJson = async (baseUrl: string, pathname: string, payload: Record<string, unknown>) => fetch(`${baseUrl}${pathname}`, {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(payload),
});

test('WhatsApp OTP template sends the code as a template body parameter', () => {
  const original = {
    name: process.env.WHATSAPP_OTP_TEMPLATE_NAME,
    language: process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE,
  };
  process.env.WHATSAPP_OTP_TEMPLATE_NAME = 'iptone_order_otp';
  process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE = 'en_US';
  try {
    assert.deepEqual(buildWhatsAppOtpTemplatePayload('27836000152', '123456'), {
      messaging_product: 'whatsapp',
      recipient_type: 'individual',
      to: '27836000152',
      type: 'template',
      template: {
        name: 'iptone_order_otp',
        language: { code: 'en_US' },
        components: [{
          type: 'body',
          parameters: [{ type: 'text', text: '123456' }],
        }],
      },
    });
  } finally {
    if (original.name === undefined) delete process.env.WHATSAPP_OTP_TEMPLATE_NAME;
    else process.env.WHATSAPP_OTP_TEMPLATE_NAME = original.name;
    if (original.language === undefined) delete process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE;
    else process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE = original.language;
  }
});

test('WhatsApp OTP template defaults to the English US locale', () => {
  const originalName = process.env.WHATSAPP_OTP_TEMPLATE_NAME;
  const originalLanguage = process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE;
  process.env.WHATSAPP_OTP_TEMPLATE_NAME = 'iptone_order_otp';
  delete process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE;
  try {
    assert.equal(buildWhatsAppOtpTemplatePayload('27836000152', '123456').template.language.code, 'en_US');
  } finally {
    if (originalName === undefined) delete process.env.WHATSAPP_OTP_TEMPLATE_NAME;
    else process.env.WHATSAPP_OTP_TEMPLATE_NAME = originalName;
    if (originalLanguage === undefined) delete process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE;
    else process.env.WHATSAPP_OTP_TEMPLATE_LANGUAGE = originalLanguage;
  }
});

test('WhatsApp OTP is rate-limited, verified, and consumed once', async () => {
  const originalSessionSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = 'test-session-secret-for-whatsapp-otp';
  const pool = createMemoryPool();
  let sentCode = '';
  const app = express();
  app.use(express.json());
  app.use('/api/whatsapp-otp', createWhatsAppOtpRouter(pool, async (number, code) => {
    assert.equal(number, '0836000152');
    sentCode = code;
  }, async () => true));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const invalidNumber = await postJson(baseUrl, '/api/whatsapp-otp/send', { phoneNumber: '+27836000152' });
    assert.equal(invalidNumber.status, 400);

    const sent = await postJson(baseUrl, '/api/whatsapp-otp/send', { phoneNumber: '083 600 0152' });
    assert.equal(sent.status, 200);
    const challenge = await sent.json() as { challengeId: string; expiresInSeconds: number };
    assert.match(challenge.challengeId, /^[\da-f-]{36}$/i);
    assert.equal(challenge.expiresInSeconds, 300);
    assert.match(sentCode, /^\d{6}$/);

    const wrongCode = await postJson(baseUrl, '/api/whatsapp-otp/verify', {
      phoneNumber: '0836000152',
      challengeId: challenge.challengeId,
      code: '000000' === sentCode ? '000001' : '000000',
    });
    assert.equal(wrongCode.status, 400);

    const verified = await postJson(baseUrl, '/api/whatsapp-otp/verify', {
      phoneNumber: '0836000152',
      challengeId: challenge.challengeId,
      code: sentCode,
    });
    assert.equal(verified.status, 200);
    const verification = await verified.json() as { verified: boolean; phoneNumber: string; verificationToken: string };
    assert.equal(verification.verified, true);
    assert.equal(verification.phoneNumber, '0836000152');
    assert.match(verification.verificationToken, /^[A-Za-z0-9_-]{40,64}$/);

    assert.equal(await consumeVerifiedWhatsAppNumber(pool, verification.phoneNumber, verification.verificationToken), true);
    assert.equal(await consumeVerifiedWhatsAppNumber(pool, verification.phoneNumber, verification.verificationToken), false);

    const cooldown = await postJson(baseUrl, '/api/whatsapp-otp/send', { phoneNumber: '0836000152' });
    assert.equal(cooldown.status, 429);
  } finally {
    server.close();
    await once(server, 'close');
    if (originalSessionSecret === undefined) delete process.env.SESSION_SECRET;
    else process.env.SESSION_SECRET = originalSessionSecret;
  }
});

test('WhatsApp OTP stays disabled until Admin Settings contains valid credentials', async () => {
  const pool = createMemoryPool();
  let sent = false;
  const app = express();
  app.use(express.json());
  app.use('/api/whatsapp-otp', createWhatsAppOtpRouter(pool, async () => { sent = true; }));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  assert.ok(address && typeof address === 'object');
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const status = await fetch(`${baseUrl}/api/whatsapp-otp/status`);
    assert.equal(status.status, 200);
    assert.deepEqual(await status.json(), { otpRequired: false });

    const send = await postJson(baseUrl, '/api/whatsapp-otp/send', { phoneNumber: '0836000152' });
    assert.equal(send.status, 409);
    assert.equal((await send.json()).code, 'whatsapp_otp_not_enabled');
    assert.equal(sent, false);
  } finally {
    server.close();
    await once(server, 'close');
  }
});
