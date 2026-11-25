import type { NextFunction, Request, Response } from 'express';
import { requireAdmin, requireUser } from './auth';

const publicApiRoutes = new Set([
  'GET /health',
  'GET /auth/me',
  'POST /auth/register',
  'POST /auth/login',
  'POST /auth/reset-password',
  'POST /referrals/track',
  'POST /site-search',
  'POST /form-submissions/forward',
  'POST /order-emails/submit',
]);

const apiPathFor = (request: Request) =>
  request.originalUrl.split('?')[0].replace(/^\/api(?=\/|$)/, '') || '/';

const isAdminApiPath = (pathname: string) =>
  pathname === '/admin'
  || pathname.startsWith('/admin/')
  || pathname === '/order-emails/admin'
  || pathname.startsWith('/order-emails/admin/');

export function protectApiAccess(request: Request, response: Response, next: NextFunction) {
  response.setHeader('Cache-Control', 'no-store');
  const pathname = apiPathFor(request);
  if (publicApiRoutes.has(`${request.method.toUpperCase()} ${pathname}`)) return next();
  if (isAdminApiPath(pathname)) return requireAdmin(request, response, next);
  return requireUser(request, response, next);
}

export function blockCrossOriginApiMutations(request: Request, response: Response, next: NextFunction) {
  response.setHeader('Cache-Control', 'no-store');
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return next();

  const originHeader = request.get('origin');
  const refererHeader = request.get('referer');
  const source = originHeader || refererHeader;
  if (!source) return next();

  try {
    const sourceOrigin = new URL(source).origin;
    const requestOrigin = `${request.protocol}://${request.get('host')}`;
    if (sourceOrigin !== requestOrigin) {
      return response.status(403).json({ error: 'Cross-origin API requests are not allowed.' });
    }
  } catch {
    return response.status(403).json({ error: 'Invalid request origin.' });
  }
  next();
}
