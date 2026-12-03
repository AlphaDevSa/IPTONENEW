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
    user?: { id: string; email: string; role: 'admin' | 'affiliate' };
  } = {},
) => {
  const headers = { origin: options.origin, referer: options.referer, host: options.host || 'iptone.example' };
  const request = {
    method: options.method || 'GET',
    originalUrl: options.originalUrl || '/api/health',
    protocol: options.protocol || 'https',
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
  ]) {
    const result = invoke(protectApiAccess, { method, originalUrl: path });
    assert.equal(result.next, true, `${method} ${path} should remain public`);
  }
});

test('unknown and admin APIs reject unauthenticated visitors', () => {
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/unlisted' }).status, 401);
  assert.equal(invoke(protectApiAccess, { originalUrl: '/api/admin/referrals' }).status, 401);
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
