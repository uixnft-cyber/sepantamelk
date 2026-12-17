import crypto from 'crypto';

export type Portal = 'public' | 'admin' | 'agent' | 'development' | 'unknown';
export type SessionPortal = 'admin' | 'agent';
export type SessionRole = 'admin' | 'consultant';

export interface PortalSession {
  id: string;
  role: SessionRole;
  name: string;
  portal: SessionPortal;
  exp: number;
  sessionVersion?: number;
}

const PORTAL_ROLE: Record<SessionPortal, SessionRole> = {
  admin: 'admin',
  agent: 'consultant',
};

export function classifyPortalHost(hostHeader: string, allowDevelopment = false): Portal {
  const host = hostHeader.trim().toLowerCase().split(':')[0].replace(/\.$/, '');
  if (host === 'sepantamelk.com') return 'public';
  if (host === 'ad.sepantamelk.com') return 'admin';
  if (host === 'agent.sepantamelk.com') return 'agent';
  if (allowDevelopment && (host === 'localhost' || host === '127.0.0.1' || host === '::1')) {
    return 'development';
  }
  return 'unknown';
}

export function requiredPortalForPath(path: string): SessionPortal | null {
  if (
    path.startsWith('/api/admin/') ||
    path.startsWith('/api/v1/admin/') ||
    path.startsWith('/api/auth/admin/')
  ) {
    return 'admin';
  }
  if (path.startsWith('/api/consultant/') || path.startsWith('/api/auth/consultant/')) {
    return 'agent';
  }
  return null;
}

export function isPortalRouteAllowed(portal: Portal, path: string): boolean {
  if (portal === 'development') return true;
  const requiredPortal = requiredPortalForPath(path);
  return requiredPortal === null || portal === requiredPortal;
}

export function signPortalSession(
  payload: Omit<PortalSession, 'exp'>,
  secret: string,
  now = Date.now(),
): string {
  if (!secret) throw new Error('Session signing secret is not configured.');
  const session: PortalSession = { ...payload, exp: now + 24 * 60 * 60 * 1000 };
  const body = Buffer.from(JSON.stringify(session), 'utf8').toString('base64url');
  const signature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${signature}`;
}

export function verifyPortalSession(
  token: string,
  secret: string,
  expectedPortal: SessionPortal,
  now = Date.now(),
): PortalSession | null {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined || !secret) return null;

  const expectedSignature = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const actualBytes = Buffer.from(signature, 'utf8');
  const expectedBytes = Buffer.from(expectedSignature, 'utf8');
  if (
    actualBytes.length !== expectedBytes.length ||
    !crypto.timingSafeEqual(actualBytes, expectedBytes)
  ) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as Partial<PortalSession>;
    if (
      typeof parsed.id !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= now ||
      parsed.portal !== expectedPortal ||
      parsed.role !== PORTAL_ROLE[expectedPortal]
    ) {
      return null;
    }
    return parsed as PortalSession;
  } catch {
    return null;
  }
}
