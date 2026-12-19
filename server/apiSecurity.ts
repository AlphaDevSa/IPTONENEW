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
  'POST /order-emails/no-script',
  'POST /whatsapp-otp/send',
  'POST /whatsapp-otp/verify',
  'GET /whatsapp-otp/status',
  'POST /customer-applications/verify',
  'POST /customer-applications/replacement',
  'POST /customer-applications/submit',
  'GET /payfast/checkout',
  'POST /payfast/itn',
  'GET /payfast/return',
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
  // PayFast sends server-to-server ITNs, which are not same-origin browser requests.
  // The route still validates the signature and asks PayFast to validate each ITN.
  if (request.method.toUpperCase() === 'POST' && apiPathFor(request) === '/payfast/itn') return next();
  if (['GET', 'HEAD', 'OPTIONS'].includes(request.method.toUpperCase())) return next();

  const originHeader = request.get('origin');
  const refererHeader = request.get('referer');
  const source = originHeader || refererHeader;
  if (!source) return next();

  try {
    const sourceUrl = new URL(source);
    const forwardedHostHeader = request.get('x-forwarded-host')?.split(',')[0].trim();
    const forwardedHost = forwardedHostHeader
      ? new URL(`${request.protocol}://${forwardedHostHeader}`)
      : null;
    const trustedForwardedHost = forwardedHost
      && forwardedHost.hostname.toLowerCase() === request.hostname.toLowerCase()
      ? forwardedHostHeader
      : null;
    const requestHost = trustedForwardedHost || request.get('host');
    if (!requestHost) {
      return response.status(403).json({ error: 'Invalid request origin.' });
    }

    const requestUrl = new URL(`${request.protocol}://${requestHost}`);
    const forwardedPort = request.get('x-forwarded-port')?.split(',')[0].trim();
    if (!requestUrl.port && forwardedPort && /^\d{1,5}$/.test(forwardedPort)) {
      requestUrl.port = forwardedPort;
    }
    const sameDevelopmentOrigin =
      process.env.NODE_ENV === 'development'
      && sourceUrl.protocol === requestUrl.protocol
      && sourceUrl.hostname.toLowerCase() === requestUrl.hostname.toLowerCase()
      && sourceUrl.port !== ''
      && Number(sourceUrl.port) === request.socket.localPort;
    if (sourceUrl.origin !== requestUrl.origin && !sameDevelopmentOrigin) {
      return response.status(403).json({ error: 'Cross-origin API requests are not allowed.' });
    }
  } catch {
    return response.status(403).json({ error: 'Invalid request origin.' });
  }
  next();
}
