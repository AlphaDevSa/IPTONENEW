import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Request, Response } from 'express';
import { blockCrossOriginApiMutations, protectApiAccess } from '../server/apiSecurity';

const invoke = (
  middleware: (request: Request, response: Response, next: () => void) => unknown,
  options: {
    method?: string;
    originalUrl?: string;
    protocol?: string;
    host?: string;
    origin?: string;
    referer?: string;
    forwardedHost?: string;
    forwardedPort?: string;
    hostname?: string;
    localPort?: number;
    user?: { id: string; email: string; role: 'admin' | 'affiliate' };
  } = {},
) => {
  const headers = {
    origin: options.origin,
    referer: options.referer,
    host: options.host || 'iptone.example',
    'x-forwarded-host': options.forwardedHost,
    'x-forwarded-port': options.forwardedPort,
  };
  const request = {
    method: options.method || 'GET',
    originalUrl: options.originalUrl || '/api/health',
    protocol: options.protocol || 'https',
    hostname: options.hostname || (options.host || 'iptone.example').split(':')[0],
    socket: { localPort: options.localPort ?? 5000 },
    authUser: options.user,
    get: (name: string) => headers[name.toLowerCase() as keyof typeof headers],
  } as unknown as Request;
  const result: { status?: number; body?: unknown; cache?: string; next: boolean } = { next: false };
  const response = {
    setHeader: (name: string, value: string) => {
      if (name === 'Cache-Control') result.cache = value;
      return response;
    },
    status: (status: number) => {
      result.status = status;
      return response;
    },
    json: (body: unknown) => {
      result.body = body;
      return response;
    },
  } as unknown as Response;
  middleware(request, response, () => { result.next = true; });
  return result;
};

test('public API allowlist preserves required website and sign-in endpoints', () => {
  for (const [method, path] of [
    ['GET', '/api/health'],
    ['GET', '/api/auth/me'],
    ['POST', '/api/auth/login'],
    ['POST', '/api/auth/register'],
    ['POST', '/api/auth/reset-password'],
    ['POST', '/api/referrals/track'],
    ['POST', '/api/form-submissions/forward'],
    ['POST', '/api/order-emails/submit'],
    ['POST', '/api/order-emails/no-script'],
    ['POST', '/api/whatsapp-otp/send'],
    ['POST', '/api/whatsapp-otp/verify'],
    ['GET', '/api/whatsapp-otp/status'],
    ['POST', '/api/customer-applications/verify'],
    ['POST', '/api/customer-applications/submit'],
    ['GET', '/api/payfast/checkout'],
    ['POST', '/api/payfast/itn'],
    ['GET', '/api/payfast/return'],
  ]) {
    const result = invoke(protectApiAccess, { method, originalUrl: path });
    assert.equal(result.next, true, `${method} ${path} should remain public`);
  }
});

test('PayFast server callbacks bypass browser-origin checks but remain explicitly allowlisted', () => {
  const callback = invoke(blockCrossOriginApiMutations, {
    method: 'POST',
    originalUrl: '/api/payfast/itn',
    origin: 'https://payfast.example',
    host: 'iptone.example',
  });
  assert.equal(callback.next, true);
  assert.equal(invoke(protectApiAccess, {
    method: 'POST',
    originalUrl: '/api/payfast/itn',
  }).next, true);
  assert.equal(invoke(protectApiAccess, {
    method: 'GET',
    originalUrl: '/api/admin/payfast-payments/IPT-2026-000123',
  }).status, 401);
});

test('unknown and admin APIs reject unauthenticated visitors', () => {
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/unlisted' }).status, 401);
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/admin/referrals' }).status, 401);
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/admin/whatsapp-settings' }).status, 401);
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/order-emails/admin' }).status, 401);
});

test('admin APIs reject affiliate sessions', () => {
  const result = invoke(protectApiAccess, {
    method: 'GET',
    originalUrl: '/api/admin/referrals',
    user: { id: 'affiliate-1', email: 'affiliate@example.test', role: 'affiliate' },
  });
  assert.equal(result.status, 403);
});

test('an admin account can access admin APIs independently of the primary admin email', () => {
  const result = invoke(protectApiAccess, {
    method: 'GET',
    originalUrl: '/api/admin/referrals',
    user: { id: 'secondary-admin', email: 'another-admin@example.test', role: 'admin' },
  });
  assert.equal(result.next, true);
});

test('write APIs allow same-origin requests and reject foreign origins', () => {
  const sameOrigin = invoke(blockCrossOriginApiMutations, {
    method: 'POST',
    originalUrl: '/api/form-submissions/forward',
    protocol: 'https',
    host: 'iptone.example',
    origin: 'https://iptone.example',
  });
  assert.equal(sameOrigin.next, true);

  const crossOrigin = invoke(blockCrossOriginApiMutations, {
    method: 'POST',
    originalUrl: '/api/form-submissions/forward',
    protocol: 'https',
    host: 'iptone.example',
    origin: 'https://attacker.example',
  });
  assert.equal(crossOrigin.status, 403);
  assert.equal(crossOrigin.next, false);
});

test('write APIs recognize the public origin behind the trusted Replit proxy', () => {
  const result = invoke(blockCrossOriginApiMutations, {
    method: 'POST',
    protocol: 'https',
    host: '127.0.0.1:5000',
    hostname: 'preview.example.replit.dev',
    forwardedHost: 'preview.example.replit.dev:5000',
    origin: 'https://preview.example.replit.dev:5000',
  });
  assert.equal(result.next, true);
});

test('write APIs allow the same host on the configured development preview port', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'development';
  try {
    const samePreviewHost = invoke(blockCrossOriginApiMutations, {
      method: 'POST',
      protocol: 'https',
      host: 'preview.example.replit.dev',
      hostname: 'preview.example.replit.dev',
      localPort: 5000,
      origin: 'https://preview.example.replit.dev:5000',
    });
    assert.equal(samePreviewHost.next, true);

    const wrongPreviewPort = invoke(blockCrossOriginApiMutations, {
      method: 'POST',
      protocol: 'https',
      host: 'preview.example.replit.dev',
      hostname: 'preview.example.replit.dev',
      localPort: 5000,
      origin: 'https://preview.example.replit.dev:5001',
    });
    assert.equal(wrongPreviewPort.status, 403);

    const foreignHost = invoke(blockCrossOriginApiMutations, {
      method: 'POST',
      protocol: 'https',
      host: 'preview.example.replit.dev',
      hostname: 'preview.example.replit.dev',
      localPort: 5000,
      origin: 'https://attacker.example:5000',
    });
    assert.equal(foreignHost.status, 403);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
});

test('production origin checks do not accept the development port fallback', () => {
  const originalNodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = 'production';
  try {
    const result = invoke(blockCrossOriginApiMutations, {
      method: 'POST',
      protocol: 'https',
      host: 'iptone.co.za',
      hostname: 'iptone.co.za',
      localPort: 5000,
      origin: 'https://iptone.co.za:5000',
    });
    assert.equal(result.status, 403);
    assert.equal(result.next, false);
  } finally {
    if (originalNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = originalNodeEnv;
  }
});

test('untrusted forwarded hosts cannot bypass origin checks', () => {
  const result = invoke(blockCrossOriginApiMutations, {
    method: 'POST',
    protocol: 'https',
    host: 'iptone.example',
    hostname: 'iptone.example',
    forwardedHost: 'attacker.example',
    origin: 'https://attacker.example',
  });
  assert.equal(result.status, 403);
  assert.equal(result.next, false);
});
