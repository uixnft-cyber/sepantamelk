import crypto from 'crypto';
import type { NextFunction, Request, RequestHandler, Response } from 'express';
import type { AuthenticatedRequest } from '../types';

export function attachRequestContext(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction,
): void {
  const startedAt = process.hrtime.bigint();
  const requestId =
    typeof req.headers['x-request-id'] === 'string' && /^[a-zA-Z0-9_-]{8,64}$/.test(req.headers['x-request-id'])
      ? req.headers['x-request-id']
      : crypto.randomUUID().slice(0, 12);

  req.requestId = requestId;
  res.setHeader('X-Request-Id', requestId);
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=()');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; base-uri 'self'; object-src 'none'; frame-ancestors 'none'; form-action 'self'; script-src 'self' https://maps.googleapis.com https://maps.gstatic.com https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' data: https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://maps.googleapis.com https://places.googleapis.com https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com https://www.google.com https://maps.google.com; worker-src 'self' blob:; upgrade-insecure-requests",
  );
  if (process.env.NODE_ENV === 'production' && req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  }

  const originalEnd = res.end.bind(res);
  res.end = ((...args: Parameters<Response['end']>) => {
    const elapsedNs = Number(process.hrtime.bigint() - startedAt);
    const elapsedMs = (elapsedNs / 1_000_000).toFixed(1);
    if (!res.headersSent) {
      res.setHeader('X-Response-Time', `${elapsedMs}ms`);
    }
    return originalEnd(...args);
  }) as Response['end'];

  next();
}

export function apiCorsPolicy(req: Request, res: Response, next: NextFunction): void {
  const origin = req.headers.origin;
  if (origin) {
    const developmentOrigins = new Set([
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5173',
      'http://127.0.0.1:5173',
    ]);
    const hostHeader = (
      req.headers['x-forwarded-host'] ||
      req.headers.host ||
      ''
    ).toString().split(',')[0].trim().toLowerCase();
    const host = hostHeader.replace(/:\d+$/, '');
    const productionHosts = new Set([
      'sepantamelk.com',
      'ad.sepantamelk.com',
      'agent.sepantamelk.com',
    ]);
    const sameHostOrigin = productionHosts.has(host) && origin === `https://${host}`;
    const localHost = host === 'localhost' || host === '127.0.0.1';

    if (sameHostOrigin || (localHost && developmentOrigins.has(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Content-Type,X-Request-Id,X-Requested-With,X-CSRF-Token,X-Sepanta-Portal',
      );
    }
  }

  if (req.method === 'OPTIONS') {
    res.status(204).end();
    return;
  }

  next();
}

interface RateBucket {
  timestamps: number[];
}

export function createRateLimiter(options: {
  windowMs: number;
  max: number;
  message: string;
}): RequestHandler {
  const store = new Map<string, RateBucket>();

  const timer = setInterval(() => {
    const cutoff = Date.now() - options.windowMs;
    for (const [key, bucket] of store.entries()) {
      bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);
      if (bucket.timestamps.length === 0) {
        store.delete(key);
      }
    }
  }, Math.max(options.windowMs, 60_000));
  timer.unref?.();

  return (req: Request, res: Response, next: NextFunction): void => {
    const ip = req.ip || 'unknown';
    const key = `${ip}:${req.baseUrl || ''}`;
    const now = Date.now();
    const cutoff = now - options.windowMs;

    const bucket = store.get(key) ?? { timestamps: [] };
    bucket.timestamps = bucket.timestamps.filter((t) => t > cutoff);

    if (bucket.timestamps.length >= options.max) {
      res.setHeader('Retry-After', String(Math.ceil(options.windowMs / 1000)));
      res.status(429).json({
        error: options.message,
        code: 'RATE_LIMITED',
      });
      return;
    }

    bucket.timestamps.push(now);
    store.set(key, bucket);
    next();
  };
}

export function apiErrorHandler(
  err: unknown,
  req: AuthenticatedRequest,
  res: Response,
  _next: NextFunction,
): void {
  const requestId = req.requestId || 'unknown';
  const status =
    typeof err === 'object' &&
    err !== null &&
    'status' in err &&
    typeof (err as { status?: unknown }).status === 'number'
      ? (err as { status: number }).status
      : 500;

  if (status >= 500) {
    console.error(`[API Error ${requestId}]`, err instanceof Error ? err.message : 'Unknown error');
  }

  if (res.headersSent) {
    return;
  }

  res.status(status).json({
    error: status >= 500 ? 'خطای داخلی سرور رخ داد. لطفاً مجدداً تلاش کنید.' : (err instanceof Error ? err.message : 'درخواست نامعتبر است.'),
    code: status >= 500 ? 'INTERNAL_SERVER_ERROR' : 'BAD_REQUEST',
    requestId,
  });
}
