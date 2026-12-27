import { scrypt, pbkdf2 } from 'node:crypto';
import { validateJpegBuffer, JPEG_BYTE_LIMIT } from './jpegValidation';
import { adminChatRoute, publicChatRoute } from './liveChat';
import { listArticles, parseArticle, saveArticle } from './blog';
type Portal = 'public' | 'admin' | 'agent' | 'unknown';
type Role = 'admin' | 'agent';
type UserStatus = 'pending' | 'active' | 'suspended';

interface D1Statement {
  bind(...values: unknown[]): D1Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}

interface D1Binding {
  prepare(query: string): D1Statement;
  batch?(statements: unknown[]): Promise<unknown[]>;
}

interface R2Binding {
  get(key: string): Promise<{ body: ReadableStream; httpMetadata?: { contentType?: string }; httpEtag?: string } | null>;
  put(key: string, value: ArrayBuffer | Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  delete(key: string): Promise<void>;
}

interface AssetsBinding {
  fetch(request: Request): Promise<Response>;
}

interface Env {
  DB: D1Binding;
  MEDIA_BUCKET: R2Binding;
  ASSETS: AssetsBinding;
  SESSION_SECRET?: string;
  ADMIN_BOOTSTRAP_KEY?: string;
  ADMIN_USERNAME?: string;
  ADMIN_PASSWORD?: string;
  EMAIL_API_KEY?: string;
  EMAIL_FROM?: string;
  TURNSTILE_SECRET_KEY?: string;
}

interface Session {
  id: string;
  role: Role;
  name: string;
  portal: 'admin' | 'agent';
  exp: number;
  ver: number;
  secretProof?: string;
  status?: UserStatus;
}

interface PropertyInput {
  id?: string;
  code?: string;
  title: string;
  category: 'sale' | 'rent' | 'land' | 'other';
  propertyType?: string;
  city?: string;
  neighborhood: string;
  address?: string;
  price?: number;
  deposit?: number;
  monthlyRent?: number;
  area: number;
  rooms?: number;
  yearBuilt?: number;
  floor?: string;
  totalFloors?: string;
  documentType?: string;
  orientation?: string;
  features?: string[];
  description?: string;
  images?: string[];
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
  consultantId?: string;
  consultantName?: string;
  consultantPhone?: string;
  featured?: boolean;
  isNew?: boolean;
}

const SESSION_TTL_SECONDS = 60 * 60 * 8;
const IMAGE_LIMIT = JPEG_BYTE_LIMIT;
const HOST_PORTAL: Record<string, Portal> = {
  'sepantamelk.com': 'public',
  'ad.sepantamelk.com': 'admin',
  'agent.sepantamelk.com': 'agent',
};

function json(data: unknown, status = 200, headers?: HeadersInit): Response {
  const resultHeaders = new Headers(headers);
  resultHeaders.set('Content-Type', 'application/json; charset=utf-8');
  resultHeaders.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: resultHeaders });
}

function error(message: string, status = 400): Response {
  return json({ error: message }, status);
}

async function readJsonBody<T extends Record<string, unknown>>(request: Request): Promise<T | null> {
  const value: unknown = await request.json().catch(() => null);
  return value && typeof value === 'object' && !Array.isArray(value) ? value as T : null;
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buffer = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buffer).set(bytes);
  return buffer;
}

async function readBoundedJsonBody<T extends Record<string, unknown>>(
  request: Request,
  maxBytes: number,
): Promise<{ value: T | null; tooLarge: boolean }> {
  const reader = request.body?.getReader();
  if (!reader) return { value: null, tooLarge: false };
  const chunks: Uint8Array[] = [];
  let total = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        await reader.cancel();
        return { value: null, tooLarge: true };
      }
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const bytes = new Uint8Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  try {
    const value: unknown = JSON.parse(new TextDecoder().decode(bytes));
    return {
      value: value && typeof value === 'object' && !Array.isArray(value) ? value as T : null,
      tooLarge: false,
    };
  } catch {
    return { value: null, tooLarge: false };
  }
}

function isPortalRouteAllowed(portal: Portal, pathname: string): boolean {
  if (
    pathname.startsWith('/api/admin/') ||
    pathname.startsWith('/api/v1/admin/') ||
    pathname.startsWith('/api/auth/admin/')
  ) return portal === 'admin';
  if (
    pathname.startsWith('/api/consultant/') ||
    pathname.startsWith('/api/agent/') ||
    pathname.startsWith('/api/auth/consultant/') ||
    pathname.startsWith('/api/auth/agent/')
  ) return portal === 'agent';
  return true;
}

function randomId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID()}`;
}

function cookieMap(request: Request): Map<string, string> {
  const result = new Map<string, string>();
  for (const pair of (request.headers.get('Cookie') || '').split(';')) {
    const splitAt = pair.indexOf('=');
    if (splitAt > 0) {
      result.set(pair.slice(0, splitAt).trim(), pair.slice(splitAt + 1).trim());
    }
  }
  return result;
}

function cookieName(portal: 'admin' | 'agent', csrf = false): string {
  return `__Host-sepanta_${portal}_${csrf ? 'csrf' : 'session'}`;
}

function appendCookie(headers: Headers, name: string, value: string, options: {
  httpOnly?: boolean;
  maxAge?: number;
} = {}): void {
  const attributes = [
    `${name}=${value}`,
    'Path=/',
    'Secure',
    'SameSite=Strict',
    ...(options.httpOnly ? ['HttpOnly'] : []),
    `Max-Age=${options.maxAge ?? SESSION_TTL_SECONDS}`,
  ];
  headers.append('Set-Cookie', attributes.join('; '));
}

function constantTimeEqual(left: string, right: string): boolean {
  if (left.length !== right.length) return false;
  let difference = 0;
  for (let index = 0; index < left.length; index += 1) {
    difference |= left.charCodeAt(index) ^ right.charCodeAt(index);
  }
  return difference === 0;
}

function decodeBase64Url(value: string): Uint8Array {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const binary = atob(normalized.padEnd(Math.ceil(normalized.length / 4) * 4, '='));
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function encodeBase64Url(value: Uint8Array): string {
  let binary = '';
  for (const byte of value) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/=/g, '').replace(/\+/g, '-').replace(/\//g, '_');
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    'raw',
    toArrayBuffer(new TextEncoder().encode(secret)),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign', 'verify'],
  );
}

async function signSession(session: Omit<Session, 'exp'>, secret: string): Promise<string> {
  if (!secret || secret.length < 32) throw new Error('SESSION_SECRET must contain at least 32 characters.');
  const body = encodeBase64Url(new TextEncoder().encode(JSON.stringify({
    ...session,
    exp: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
  })));
  const signature = await crypto.subtle.sign('HMAC', await hmacKey(secret), toArrayBuffer(new TextEncoder().encode(body)));
  return `${body}.${encodeBase64Url(new Uint8Array(signature))}`;
}

async function verifySession(token: string, secret: string, portal: 'admin' | 'agent'): Promise<Session | null> {
  const [body, signature, extra] = token.split('.');
  if (!body || !signature || extra !== undefined || !secret || secret.length < 32) return null;
  try {
    const valid = await crypto.subtle.verify(
      'HMAC',
      await hmacKey(secret),
      toArrayBuffer(decodeBase64Url(signature)),
      toArrayBuffer(new TextEncoder().encode(body)),
    );
    if (!valid) return null;
    const value = JSON.parse(new TextDecoder().decode(decodeBase64Url(body))) as Session;
    if (
      value.portal !== portal ||
      value.role !== (portal === 'admin' ? 'admin' : 'agent') ||
      typeof value.id !== 'string' ||
      typeof value.name !== 'string' ||
      !Number.isInteger(value.exp) ||
      value.exp <= Math.floor(Date.now() / 1000)
    ) return null;
    return value;
  } catch {
    return null;
  }
}

// Workers caps PBKDF2 rounds at 100k. New accounts use memory-hard scrypt.
const SCRYPT_N = 32768, SCRYPT_R = 8, SCRYPT_P = 2;
function deriveScrypt(password: string, salt: Uint8Array, parallel = SCRYPT_P): Promise<Uint8Array> {
  return new Promise((resolve, reject) => {
    scrypt(password, salt, 32, { N: SCRYPT_N, r: SCRYPT_R, p: parallel, maxmem: 64 * 1024 * 1024 }, (error, result) => {
      if (error) reject(error);
      else resolve(new Uint8Array(result));
    });
  });
}

async function hashPassword(password: string): Promise<string> {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const derived = await deriveScrypt(password, salt);
  return `scrypt$${SCRYPT_N}$${SCRYPT_R}$${SCRYPT_P}$${encodeBase64Url(salt)}$${encodeBase64Url(derived)}`;
}

async function verifyPassword(password: string, encoded: string): Promise<boolean> {
  try {
    const fields = encoded.split('$');
    if (fields[0] === 'scrypt' && fields.length === 6 &&
        fields[1] === String(SCRYPT_N) && fields[2] === String(SCRYPT_R) && fields[3] === String(SCRYPT_P)) {
      const salt = decodeBase64Url(fields[4]);
      if (salt.length !== 16) return false;
      return constantTimeEqual(encodeBase64Url(await deriveScrypt(password, salt)), fields[5]);
    }
    // Production accounts used scrypt$32768$base64url-salt$base64url-key.
    if (fields[0] === 'scrypt' && fields.length === 4 && fields[1] === String(SCRYPT_N)) {
      const salt = decodeBase64Url(fields[2]);
      if (salt.length !== 16) return false;
      return constantTimeEqual(encodeBase64Url(await deriveScrypt(password, salt, 1)), fields[3]);
    }
    const [algorithm, iterationText, saltText, hashText, extra] = fields;
    const iterations = Number(iterationText);
    if (algorithm !== 'pbkdf2' || !Number.isInteger(iterations) || iterations < 100_000 ||
        iterations > 1_000_000 || !saltText || !hashText || extra !== undefined) return false;
    const derived = await new Promise<Uint8Array>((resolve, reject) => {
      pbkdf2(password, decodeBase64Url(saltText), iterations, 32, 'sha256', (error, result) => {
        if (error) reject(error);
        else resolve(new Uint8Array(result));
      });
    });
    return constantTimeEqual(encodeBase64Url(derived), hashText);
  } catch {
    return false;
  }
}

const SECRET_ADMIN_ID = 'secret_admin';
const SECRET_ADMIN_GENERATION = 'auth:secret-admin-generation';

function secretAdminConfigured(env: Env): boolean {
  return Boolean(env.ADMIN_USERNAME?.trim() && env.ADMIN_PASSWORD && (env.SESSION_SECRET?.length || 0) >= 32);
}

async function secretAdminProof(env: Env): Promise<string | null> {
  if (!secretAdminConfigured(env)) return null;
  // Never bypass a D1 administrator's existing authentication policy.
  if (await env.DB.prepare("SELECT id FROM users WHERE role='admin' LIMIT 1").first()) return null;
  const generation = await env.DB.prepare('SELECT value_json AS value FROM application_settings WHERE key=?')
    .bind(SECRET_ADMIN_GENERATION).first<{ value: string }>();
  const material = JSON.stringify(['secret-admin/v1', env.ADMIN_USERNAME!.trim().toLowerCase(), env.ADMIN_PASSWORD, generation?.value || '']);
  const proof = await crypto.subtle.sign('HMAC', await hmacKey(env.SESSION_SECRET!), toArrayBuffer(new TextEncoder().encode(material)));
  return encodeBase64Url(new Uint8Array(proof));
}

async function getSession(request: Request, env: Env, portal: Portal): Promise<Session | null> {
  if (portal !== 'admin' && portal !== 'agent') return null;
  const cookie = cookieMap(request).get(cookieName(portal));
  if (!cookie) return null;
  let decoded: string;
  try { decoded = decodeURIComponent(cookie); } catch { return null; }
  const session = await verifySession(decoded, env.SESSION_SECRET || '', portal);
  if (!session) return null;
  if (session.role === 'agent') {
    const user = await env.DB.prepare(
      `SELECT status, token_version AS tokenVersion FROM users WHERE id = ? AND role = 'agent'`,
    ).bind(session.id).first<{ status: UserStatus; tokenVersion: number }>();
    if (!user || !['pending', 'active'].includes(user.status) || user.tokenVersion !== session.ver) return null;
    session.status = user.status;
  } else if (session.id === SECRET_ADMIN_ID) {
    const proof = await secretAdminProof(env);
    if (!proof || !session.secretProof || !constantTimeEqual(proof, session.secretProof)) return null;
  } else {
    const user = await env.DB.prepare(
      `SELECT status, totp_enabled AS totpEnabled, token_version AS tokenVersion
       FROM users WHERE id = ? AND role = 'admin'`,
    ).bind(session.id).first<{ status: UserStatus; totpEnabled: number; tokenVersion: number }>();
    if (user?.status !== 'active' || !user.totpEnabled || user.tokenVersion !== session.ver) return null;
  }
  return session;
}

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function decodeBase32(secret: string): Uint8Array | null {
  const clean = secret.toUpperCase().replace(/=+$/g, '').replace(/\s/g, '');
  if (!/^[A-Z2-7]{16,64}$/.test(clean)) return null;
  let bits = 0;
  let value = 0;
  const result: number[] = [];
  for (const char of clean) {
    value = (value << 5) | BASE32_ALPHABET.indexOf(char);
    bits += 5;
    if (bits >= 8) {
      result.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Uint8Array.from(result);
}

async function verifyTotp(secret: string, code: string, now = Date.now()): Promise<boolean> {
  const keyBytes = decodeBase32(secret);
  if (!keyBytes || !/^\d{6}$/.test(code)) return false;
  const key = await crypto.subtle.importKey('raw', toArrayBuffer(keyBytes), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const timeStep = Math.floor(now / 30_000);
  for (const offset of [-1, 0, 1]) {
    const counter = new Uint8Array(8);
    new DataView(counter.buffer).setBigUint64(0, BigInt(timeStep + offset), false);
    const digest = new Uint8Array(await crypto.subtle.sign('HMAC', key, toArrayBuffer(counter)));
    const index = digest[digest.length - 1] & 0x0f;
    const binary =
      ((digest[index] & 0x7f) << 24) |
      ((digest[index + 1] & 0xff) << 16) |
      ((digest[index + 2] & 0xff) << 8) |
      (digest[index + 3] & 0xff);
    const expected = String(binary % 1_000_000).padStart(6, '0');
    if (constantTimeEqual(expected, code)) return true;
  }
  return false;
}

async function encryptTotpSecret(secret: string, sessionSecret: string): Promise<string> {
  const keyBytes = await crypto.subtle.digest('SHA-256', toArrayBuffer(new TextEncoder().encode(sessionSecret)));
  const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['encrypt']);
  const nonce = crypto.getRandomValues(new Uint8Array(12));
  const encrypted = new Uint8Array(
    await crypto.subtle.encrypt({ name: 'AES-GCM', iv: toArrayBuffer(nonce) }, key, toArrayBuffer(new TextEncoder().encode(secret))),
  );
  const output = new Uint8Array(nonce.length + encrypted.length);
  output.set(nonce);
  output.set(encrypted, nonce.length);
  return encodeBase64Url(output);
}

async function decryptTotpSecret(encrypted: string, sessionSecret: string): Promise<string | null> {
  try {
    const value = decodeBase64Url(encrypted);
    const keyBytes = await crypto.subtle.digest('SHA-256', toArrayBuffer(new TextEncoder().encode(sessionSecret)));
    const key = await crypto.subtle.importKey('raw', keyBytes, { name: 'AES-GCM' }, false, ['decrypt']);
    const secret = await crypto.subtle.decrypt(
      { name: 'AES-GCM', iv: toArrayBuffer(value.slice(0, 12)) },
      key,
      toArrayBuffer(value.slice(12)),
    );
    return new TextDecoder().decode(secret);
  } catch {
    return null;
  }
}

async function sendEmail(
  env: Env,
  to: string,
  subject: string,
  text: string,
): Promise<void> {
  if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) {
    throw new Error('EMAIL_API_KEY and EMAIL_FROM are required for agent email flows.');
  }
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.EMAIL_API_KEY}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ from: env.EMAIL_FROM, to: [to], subject, text }),
  });
  if (!response.ok) {
    const responseText = await response.text();
    console.error('[Email delivery]', response.status, responseText.slice(0, 200));
    throw new Error('Unable to deliver the email message.');
  }
}

async function digestToken(token: string): Promise<string> {
  return encodeBase64Url(new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(new TextEncoder().encode(token)))));
}

async function verifyTurnstile(token: string, request: Request, env: Env): Promise<boolean> {
  if (!env.TURNSTILE_SECRET_KEY || !token) return false;
  const body = new URLSearchParams({
    secret: env.TURNSTILE_SECRET_KEY,
    response: token,
  });
  const ip = request.headers.get('CF-Connecting-IP');
  if (ip) body.set('remoteip', ip);
  const response = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) return false;
  const result = await response.json() as { success?: boolean; hostname?: string };
  return result.success === true && typeof result.hostname === 'string' &&
    ['sepantamelk.com', 'ad.sepantamelk.com', 'agent.sepantamelk.com'].includes(result.hostname);
}

async function consumeRateLimit(
  env: Env,
  key: string,
  maxHits: number,
  windowSeconds: number,
): Promise<boolean> {
  const now = Math.floor(Date.now() / 1000);
  await env.DB.prepare(
    `INSERT INTO rate_limits (bucket_key, window_started_at, hits) VALUES (?, ?, 1)
     ON CONFLICT(bucket_key) DO UPDATE SET
       hits = CASE WHEN window_started_at <= ? THEN 1 ELSE hits + 1 END,
       window_started_at = CASE WHEN window_started_at <= ? THEN excluded.window_started_at ELSE window_started_at END`,
  ).bind(key, now, now - windowSeconds, now - windowSeconds).run();
  const row = await env.DB.prepare('SELECT hits FROM rate_limits WHERE bucket_key=?')
    .bind(key).first<{ hits: number }>();
  return Number(row?.hits || 0) <= maxHits;
}

async function registerLoginFailure(env: Env, identifier: string): Promise<boolean> {
  const key = await digestToken(identifier.toLowerCase());
  const now = Math.floor(Date.now() / 1000);
  const previous = await env.DB.prepare(
    'SELECT failed_attempts AS attempts, window_started_at AS windowStarted, locked_until AS lockedUntil FROM login_lockouts WHERE identifier_key=?',
  ).bind(key).first<{ attempts: number; windowStarted: number; lockedUntil: number }>();
  if (previous?.lockedUntil && previous.lockedUntil > now) return true;
  const attempts = previous && previous.windowStarted > now - 900 ? previous.attempts + 1 : 1;
  const lockedUntil = attempts >= 5 ? now + 900 : 0;
  await env.DB.prepare(
    `INSERT INTO login_lockouts (identifier_key, failed_attempts, window_started_at, locked_until)
     VALUES (?, ?, ?, ?) ON CONFLICT(identifier_key) DO UPDATE SET
     failed_attempts=excluded.failed_attempts, window_started_at=excluded.window_started_at,
     locked_until=excluded.locked_until`,
  ).bind(key, attempts, now, lockedUntil).run();
  return lockedUntil > now;
}

async function clearLoginFailures(env: Env, identifier: string): Promise<void> {
  await env.DB.prepare('DELETE FROM login_lockouts WHERE identifier_key=?')
    .bind(await digestToken(identifier.toLowerCase())).run();
}

function sessionCookieHeaders(portal: 'admin' | 'agent', token: string): Headers {
  const headers = new Headers();
  appendCookie(headers, cookieName(portal), encodeURIComponent(token), { httpOnly: true });
  appendCookie(headers, cookieName(portal, true), crypto.randomUUID().replace(/-/g, ''), { httpOnly: false });
  return headers;
}

function logoutHeaders(portal: 'admin' | 'agent'): Headers {
  const headers = new Headers();
  appendCookie(headers, cookieName(portal), '', { httpOnly: true, maxAge: 0 });
  appendCookie(headers, cookieName(portal, true), '', { maxAge: 0 });
  return headers;
}

async function requireRole(session: Session | null, role: Role): Promise<Response | null> {
  return session?.role === role ? null : error('دسترسی غیرمجاز است.', 403);
}

function normalizeText(value: unknown, maxLength: number): string {
  return typeof value === 'string' ? value.trim().slice(0, maxLength) : '';
}

const CONTENT_SECURITY_POLICY = [
  "default-src 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "script-src 'self' https://maps.googleapis.com https://maps.gstatic.com https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "font-src 'self' data: https://fonts.gstatic.com",
  "img-src 'self' data: blob: https:",
  "connect-src 'self' https://maps.googleapis.com https://places.googleapis.com https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com https://www.google.com https://maps.google.com",
  "worker-src 'self' blob:",
  'upgrade-insecure-requests',
].join('; ');

function applySecurityHeaders(response: Response): Response {
  response.headers.set('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  response.headers.set('Content-Security-Policy', CONTENT_SECURITY_POLICY);
  response.headers.set('X-Content-Type-Options', 'nosniff');
  response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
  response.headers.set('Permissions-Policy', 'camera=(), microphone=()');
  response.headers.set('X-Frame-Options', 'DENY');
  response.headers.set('X-Permitted-Cross-Domain-Policies', 'none');
  return response;
}

function validEmail(value: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value) && value.length <= 254;
}

function validUsername(value: string): boolean {
  return /^[a-zA-Z0-9._-]{3,32}$/.test(value);
}

function mapProperty(row: Record<string, unknown>): Record<string, unknown> {
  return {
    id: String(row.id),
    code: String(row.code),
    title: String(row.title),
    category: row.category,
    propertyType: String(row.property_type),
    city: String(row.city),
    neighborhood: String(row.neighborhood),
    address: String(row.address || ''),
    price: Number(row.price || 0),
    deposit: row.deposit == null ? undefined : Number(row.deposit),
    monthlyRent: row.monthly_rent == null ? undefined : Number(row.monthly_rent),
    area: Number(row.area || 0),
    rooms: Number(row.rooms || 0),
    yearBuilt: Number(row.year_built || 1403),
    floor: String(row.floor || '1'),
    totalFloors: String(row.total_floors || '5'),
    documentType: String(row.document_type || ''),
    orientation: String(row.orientation || ''),
    features: JSON.parse(String(row.features_json || '[]')),
    description: String(row.description || ''),
    images: JSON.parse(String(row.images_json || '[]')),
    latitude: row.latitude == null ? undefined : Number(row.latitude),
    longitude: row.longitude == null ? undefined : Number(row.longitude),
    mapUrl: row.map_url || undefined,
    consultantId: String(row.consultant_id),
    consultantName: String(row.consultant_name),
    consultantPhone: String(row.consultant_phone),
    status: row.status,
    featured: Boolean(row.featured),
    isNew: Boolean(row.is_new),
    adminNote: row.admin_note || undefined,
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

function mapPublicProperty(row: Record<string, unknown>): Record<string, unknown> {
  const property = mapProperty(row);
  delete property.adminNote;
  if (row.agent_name) property.consultantName = String(row.agent_name);
  if (row.agent_phone) property.consultantPhone = String(row.agent_phone);
  if (row.agent_photo) property.consultantPhoto = '/api/agent-photo/' + encodeURIComponent(String(row.consultant_id));
  return property;
}

function safePropertyInput(value: unknown): PropertyInput | null {
  if (!value || typeof value !== 'object') return null;
  const input = value as Record<string, unknown>;
  const category = input.category;
  const title = normalizeText(input.title, 140);
  const neighborhood = normalizeText(input.neighborhood, 80);
  const area = Number(input.area);
  if (
    title.length < 5 ||
    !['sale', 'rent', 'land', 'other'].includes(String(category)) ||
    !neighborhood ||
    !Number.isFinite(area) ||
    area <= 0 ||
    area > 1_000_000
  ) return null;
  const images = Array.isArray(input.images)
    ? input.images.filter((image): image is string =>
      typeof image === 'string' && image.length <= 2048 &&
      (/^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]+$/.test(image) || /^https:\/\//.test(image)),
    ).slice(0, 10)
    : [];
  return {
    id: normalizeText(input.id, 80) || undefined,
    code: normalizeText(input.code, 30) || undefined,
    title,
    category: category as PropertyInput['category'],
    propertyType: normalizeText(input.propertyType, 50) || 'آپارتمان',
    city: normalizeText(input.city, 50) || 'تهران',
    neighborhood,
    address: normalizeText(input.address, 200),
    price: Math.max(0, Math.round(Number(input.price) || 0)),
    deposit: Math.max(0, Math.round(Number(input.deposit) || 0)),
    monthlyRent: Math.max(0, Math.round(Number(input.monthlyRent) || 0)),
    area: Math.round(area),
    rooms: Math.max(0, Math.round(Number(input.rooms) || 0)),
    yearBuilt: Math.round(Number(input.yearBuilt) || 1403),
    floor: normalizeText(input.floor, 25) || '1',
    totalFloors: normalizeText(input.totalFloors, 25) || '5',
    documentType: normalizeText(input.documentType, 40),
    orientation: normalizeText(input.orientation, 40),
    features: Array.isArray(input.features)
      ? input.features.filter((item): item is string => typeof item === 'string').map((item) => item.slice(0, 40)).slice(0, 12)
      : [],
    description: normalizeText(input.description, 1500),
    images,
    latitude: Number.isFinite(Number(input.latitude)) ? Number(input.latitude) : undefined,
    longitude: Number.isFinite(Number(input.longitude)) ? Number(input.longitude) : undefined,
    mapUrl: normalizeText(input.mapUrl, 500),
  };
}

async function saveProperty(
  env: Env,
  input: PropertyInput,
  owner: { id: string; name: string; phone: string },
  status: 'pending' | 'approved',
): Promise<Record<string, unknown>> {
  const id = input.id || randomId('prop');
  const code = input.code || `SP-${id.slice(-8).toUpperCase()}`;
  const now = new Date().toISOString();
  const params = [
    id, code, input.title, input.category, input.propertyType, input.city, input.neighborhood,
    input.address || '', input.price || 0, input.category === 'rent' ? input.deposit || 0 : null,
    input.category === 'rent' ? input.monthlyRent || 0 : null, input.area, input.rooms || 0,
    input.yearBuilt || 1403, input.floor || '1', input.totalFloors || '5', input.documentType || '',
    input.orientation || '', JSON.stringify(input.features || []), input.description || '',
    JSON.stringify(input.images || []), input.latitude ?? null, input.longitude ?? null,
    input.mapUrl || null, owner.id, owner.name, owner.phone, status, input.featured ? 1 : 0,
    input.isNew ? 1 : 0, now, now,
  ];
  await env.DB.prepare(
    `INSERT INTO properties (
      id, code, title, category, property_type, city, neighborhood, address, price,
      deposit, monthly_rent, area, rooms, year_built, floor, total_floors, document_type,
      orientation, features_json, description, images_json, latitude, longitude, map_url,
      consultant_id, consultant_name, consultant_phone, status, featured, is_new, created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).bind(...params).run();
  return { ...input, id, code, consultantId: owner.id, consultantName: owner.name, consultantPhone: owner.phone, status, createdAt: now, updatedAt: now };
}

function parseJsonObject(content: string): Record<string, unknown> {
  try {
    const parsed = JSON.parse(content);
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch {
    return {};
  }
}

async function adminRoute(
  request: Request,
  env: Env,
  session: Session | null,
  url: URL,
): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith('/api/admin/') && !pathname.startsWith('/api/v1/admin/')) return null;
  const unauthorized = await requireRole(session, 'admin');
  if (unauthorized) return unauthorized;
  if (pathname.startsWith('/api/admin/chat/')) return adminChatRoute(request, env.DB, session!.id, readBoundedJsonBody);

  if (pathname === '/api/admin/overview' && request.method === 'GET') {
    const [properties, agents, inquiries, customers, approvals] = await Promise.all([
      env.DB.prepare('SELECT * FROM properties ORDER BY created_at DESC').all<Record<string, unknown>>(),
      env.DB.prepare(
        `SELECT u.id, u.full_name AS fullName, u.email, u.username, u.status, a.phone, a.specialty, a.license_code AS licenseCode, s.key AS photoKey
         FROM users u LEFT JOIN agents a ON a.user_id = u.id LEFT JOIN application_settings s ON s.key='agent.photo.'||u.id WHERE u.role = 'agent' ORDER BY u.created_at DESC`,
      ).all<Record<string, unknown>>(),
      env.DB.prepare('SELECT * FROM inquiries ORDER BY created_at DESC').all<Record<string, unknown>>(),
      env.DB.prepare('SELECT COUNT(*) AS count FROM customers').first<{ count: number }>(),
      env.DB.prepare(`SELECT COUNT(*) AS count FROM approval_requests WHERE status = 'pending'`).first<{ count: number }>(),
    ]);
    return json({
      properties: properties.results.map(mapProperty),
      consultants: agents.results.map((agent) => ({
        id: agent.id,
        fullName: agent.fullName,
        email: agent.email,
        username: agent.username,
        phone: agent.phone || '',
        specialty: agent.specialty || '',
        status: agent.status,
        licenseCode: agent.licenseCode || '',
        photoUrl: agent.photoKey ? '/api/agent-photo/'+agent.id : '',
      })),
      inquiries: inquiries.results,
      analytics: {
        customerCount: Number(customers?.count || 0),
        pendingApprovals: Number(approvals?.count || 0),
      },
    });
  }

  if (pathname === '/api/admin/users' && request.method === 'GET') {
    const result = await env.DB.prepare(
      `SELECT u.id, u.full_name AS fullName, u.email, u.username, u.role, u.status,
              u.created_at AS createdAt, a.phone, a.specialty, a.license_code AS licenseCode
       FROM users u LEFT JOIN agents a ON a.user_id = u.id ORDER BY u.created_at DESC`,
    ).all<Record<string, unknown>>();
    return json({ users: result.results });
  }

  const userProfileMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/profile$/);
  if (userProfileMatch && request.method === 'PUT') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const id = decodeURIComponent(userProfileMatch[1]);
    const fullName = normalizeText(body?.fullName, 100);
    const email = normalizeText(body?.email, 254).toLowerCase();
    const username = normalizeText(body?.username, 32);
    if (fullName.length < 3 || !validEmail(email) || !validUsername(username)) return error('Profile details are invalid.');
    try {
      const result = await env.DB.prepare(
        `UPDATE users SET full_name=?, email=?, username=?, updated_at=? WHERE id=? AND role='agent'`,
      ).bind(fullName, email, username, new Date().toISOString(), id).run();
      if (!result.meta?.changes) return error('Agent account not found.', 404);
      await env.DB.prepare(
        `UPDATE agents SET phone=?, specialty=?, license_code=? WHERE user_id=?`,
      ).bind(
        normalizeText(body?.phone, 24),
        normalizeText(body?.specialty, 100),
        normalizeText(body?.licenseCode, 30) || null,
        id,
      ).run();
    } catch (cause) {
      if (cause instanceof Error && /unique|constraint/i.test(cause.message)) return error('Email or username already exists.', 409);
      throw cause;
    }
    return json({ updated: true });
  }

  const userRevokeMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/revoke-sessions$/);
  if (userRevokeMatch && request.method === 'POST') {
    const id = decodeURIComponent(userRevokeMatch[1]);
    const result = await env.DB.prepare(
      `UPDATE users SET token_version=token_version+1, updated_at=? WHERE id=? AND role='agent'`,
    ).bind(new Date().toISOString(), id).run();
    if (!result.meta?.changes) return error('Agent account not found.', 404);
    return json({ revoked: true });
  }

  const userPermissionsMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/permissions$/);
  if (userPermissionsMatch && request.method === 'PUT') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const allowed = new Set(['properties', 'crm', 'appointments', 'transactions', 'reports', 'media']);
    if (!Array.isArray(body?.permissions) || body.permissions.some((item) => typeof item !== 'string' || !allowed.has(item))) {
      return error('Permission list is invalid.');
    }
    const id = decodeURIComponent(userPermissionsMatch[1]);
    const result = await env.DB.prepare(
      `UPDATE agents SET permissions_json=? WHERE user_id=? AND EXISTS(
        SELECT 1 FROM users WHERE id=? AND role='agent')`,
    ).bind(JSON.stringify(body.permissions), id, id).run();
    if (!result.meta?.changes) return error('Agent account not found.', 404);
    return json({ updated: true });
  }

  if (pathname === '/api/admin/properties' && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const input = safePropertyInput(body);
    if (!input) return error('اطلاعات ملک نامعتبر است.');
    const adminName = session!.name;
    const property = await saveProperty(
      env,
      input,
      { id: session!.id, name: adminName, phone: normalizeText((body as Record<string, unknown>)?.consultantPhone, 24) },
      'approved',
    );
    return json({ property }, 201);
  }

  const adminPropertyMatch = pathname.match(/^\/api\/admin\/properties\/([^/]+)$/);
  if (adminPropertyMatch && request.method === 'PUT') {
    const id = decodeURIComponent(adminPropertyMatch[1]);
    const current = await env.DB.prepare('SELECT * FROM properties WHERE id=?').bind(id).first<Record<string, unknown>>();
    if (!current) return error('Property not found.', 404);
    const input = safePropertyInput({ ...mapProperty(current), ...(await readJsonBody<Record<string, unknown>>(request) || {}) });
    if (!input) return error('Property details are invalid.');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE properties SET title=?, category=?, property_type=?, city=?, neighborhood=?, address=?,
       price=?, deposit=?, monthly_rent=?, area=?, rooms=?, year_built=?, floor=?, total_floors=?,
       document_type=?, orientation=?, features_json=?, description=?, images_json=?, latitude=?,
       longitude=?, map_url=?, featured=?, is_new=?, updated_at=? WHERE id=?`,
    ).bind(
      input.title, input.category, input.propertyType, input.city, input.neighborhood, input.address || '',
      input.price || 0, input.category === 'rent' ? input.deposit || 0 : null,
      input.category === 'rent' ? input.monthlyRent || 0 : null, input.area, input.rooms || 0,
      input.yearBuilt || 1403, input.floor || '1', input.totalFloors || '5', input.documentType || '',
      input.orientation || '', JSON.stringify(input.features || []), input.description || '',
      JSON.stringify(input.images || []), input.latitude ?? null, input.longitude ?? null, input.mapUrl || null,
      input.featured ? 1 : 0, input.isNew ? 1 : 0, now, id,
    ).run();
    const updated = await env.DB.prepare('SELECT * FROM properties WHERE id=?').bind(id).first<Record<string, unknown>>();
    return json({ property: updated ? mapProperty(updated) : null });
  }

  const adminPropertyDeleteMatch = pathname.match(/^\/api\/admin\/properties\/([^/]+)$/);
  if (adminPropertyDeleteMatch && request.method === 'DELETE') {
    const id = decodeURIComponent(adminPropertyDeleteMatch[1]);
    try {
      const result = await env.DB.prepare('DELETE FROM properties WHERE id=?').bind(id).run();
      if (!result.meta?.changes) return error('Property not found.', 404);
      return json({ deleted: true });
    } catch {
      return error('This property has linked business records and cannot be deleted.', 409);
    }
  }

  const userStatusMatch = pathname.match(/^\/api\/admin\/users\/([^/]+)\/status$/);
  if (userStatusMatch && request.method === 'PATCH') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const status = body?.status;
    if (!['active', 'pending', 'suspended'].includes(String(status))) return error('Invalid account status.');
    const updated = await env.DB.prepare(
      `UPDATE users SET status = ?, token_version=token_version+1, updated_at = ?
       WHERE id = ? AND role = 'agent'`,
    ).bind(status, new Date().toISOString(), decodeURIComponent(userStatusMatch[1])).run();
    if (!updated.meta?.changes) return error('Agent account not found.', 404);
    if (status === 'active') {
      await env.DB.prepare(
        `UPDATE agents SET approved_by = ?, approved_at = ? WHERE user_id = ?`,
      ).bind(session!.id, new Date().toISOString(), decodeURIComponent(userStatusMatch[1])).run();
    }

    return json({ updated: true });
  }

  const legacyConsultantStatusMatch = pathname.match(/^\/api\/admin\/consultants\/([^/]+)\/status$/);
  if (legacyConsultantStatusMatch && request.method === 'PATCH') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const status = body?.status === 'active' ? 'active' : body?.status === 'suspended' ? 'suspended' : '';
    if (!status) return error('Invalid account status.');
    const userId = decodeURIComponent(legacyConsultantStatusMatch[1]);
    const result = await env.DB.prepare(
      `UPDATE users SET status=?, token_version=token_version+1, updated_at=? WHERE id=? AND role='agent'`,
    ).bind(status, new Date().toISOString(), userId).run();
    if (!result.meta?.changes) return error('Agent account not found.', 404);
    if (status === 'active') {
      await env.DB.prepare(
        `UPDATE agents SET approved_by=?, approved_at=? WHERE user_id=?`,
      ).bind(session!.id, new Date().toISOString(), userId).run();
    }
    return json({ consultant: { id: userId, status } });
  }

  if (pathname === '/api/admin/approvals' && request.method === 'GET') {
    const result = await env.DB.prepare(
      `SELECT ar.id, ar.property_id AS propertyId, ar.revision_id AS revisionId,
              ar.submitted_by AS submittedBy, ar.status, ar.review_note AS reviewNote,
              ar.created_at AS createdAt, p.title, p.code, p.consultant_name AS agentName,
              pr.revision_json AS revisionJson
       FROM approval_requests ar JOIN properties p ON p.id = ar.property_id
       LEFT JOIN property_revisions pr ON pr.id = ar.revision_id
       ORDER BY ar.created_at DESC`,
    ).all<Record<string, unknown>>();
    return json({ approvals: result.results.map(({ revisionJson, ...item }) => ({
      ...item,
      revision: typeof revisionJson === 'string' ? parseJsonObject(revisionJson) : null,
    })) });
  }

  const approvalMatch = pathname.match(/^\/api\/admin\/approvals\/([^/]+)$/);
  if (approvalMatch && request.method === 'PATCH') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const decision = body?.status;
    const note = normalizeText(body?.note, 500);
    if (!['approved', 'rejected', 'changes_requested'].includes(String(decision))) return error('Invalid approval decision.');
    const approvalId = decodeURIComponent(approvalMatch[1]);
    const approval = await env.DB.prepare(
      `SELECT id, property_id AS propertyId, revision_id AS revisionId, submitted_by AS submittedBy
       FROM approval_requests WHERE id = ? AND status = 'pending'`,
    ).bind(approvalId).first<{ id: string; propertyId: string; revisionId: string | null; submittedBy: string }>();
    if (!approval) return error('Approval request not found.', 404);
    if (decision === 'approved') {
      const agent = await env.DB.prepare("SELECT status FROM users WHERE id=? AND role='agent'")
        .bind(approval.submittedBy).first<{ status: UserStatus }>();
      if (!agent || agent.status !== 'active') return error('ابتدا حساب مشاور را تایید کنید.', 409);
    }
    const now = new Date().toISOString();
    await env.DB.prepare(
      `UPDATE approval_requests SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ?`,
    ).bind(decision, note, now, approvalId).run();
    if (approval.revisionId) {
      const revision = await env.DB.prepare(
        'SELECT revision_json AS revisionJson FROM property_revisions WHERE id = ?',
      ).bind(approval.revisionId).first<{ revisionJson: string }>();
      await env.DB.prepare(
        `UPDATE property_revisions SET status = ?, review_note = ?, reviewed_at = ? WHERE id = ?`,
      ).bind(decision, note, now, approval.revisionId).run();
      if (decision === 'approved' && revision) {
        const change = safePropertyInput(parseJsonObject(revision.revisionJson));
        if (!change) return error('The pending property revision is invalid.', 500);
        const existing = await env.DB.prepare('SELECT * FROM properties WHERE id = ?')
          .bind(approval.propertyId).first<Record<string, unknown>>();
        if (!existing) return error('Property not found.', 404);
        const mapped = mapProperty(existing);
        const merged = { ...mapped, ...change, id: approval.propertyId };
        const updateProperty = safePropertyInput(merged);
        if (!updateProperty) return error('The pending property revision is invalid.', 500);
        await env.DB.prepare(
          `UPDATE properties SET title=?, category=?, property_type=?, city=?, neighborhood=?, address=?,
           price=?, deposit=?, monthly_rent=?, area=?, rooms=?, year_built=?, floor=?, total_floors=?,
           document_type=?, orientation=?, features_json=?, description=?, images_json=?, latitude=?,
           longitude=?, map_url=?, status='approved', updated_at=? WHERE id=?`,
        ).bind(
          updateProperty.title, updateProperty.category, updateProperty.propertyType, updateProperty.city,
          updateProperty.neighborhood, updateProperty.address || '', updateProperty.price || 0,
          updateProperty.category === 'rent' ? updateProperty.deposit || 0 : null,
          updateProperty.category === 'rent' ? updateProperty.monthlyRent || 0 : null,
          updateProperty.area, updateProperty.rooms || 0, updateProperty.yearBuilt || 1403,
          updateProperty.floor || '1', updateProperty.totalFloors || '5', updateProperty.documentType || '',
          updateProperty.orientation || '', JSON.stringify(updateProperty.features || []),
          updateProperty.description || '', JSON.stringify(updateProperty.images || []),
          updateProperty.latitude ?? null, updateProperty.longitude ?? null, updateProperty.mapUrl || null,
          now, approval.propertyId,
        ).run();
      }
    } else if (decision === 'approved') {
      await env.DB.prepare(
        `UPDATE properties SET status='approved', admin_note=NULL, updated_at=? WHERE id=?`,
      ).bind(now, approval.propertyId).run();
    } else if (decision === 'rejected') {
      await env.DB.prepare(
        `UPDATE properties SET status='rejected', admin_note=?, updated_at=? WHERE id=? AND status != 'approved'`,
      ).bind(note, now, approval.propertyId).run();
    }
    if (decision === 'rejected' || decision === 'changes_requested') {
      await env.DB.prepare(
        `INSERT INTO notifications (id, user_id, kind, message, created_at) VALUES (?, ?, ?, ?, ?)`,
      ).bind(randomId('notice'), approval.submittedBy, `property_${decision}`, note || `درخواست ملک ${decision}`, now).run();
    }
    return json({ updated: true, status: decision });
  }

  const propertyStatusMatch = pathname.match(/^\/api\/admin\/properties\/([^/]+)\/status$/);
  if (propertyStatusMatch && request.method === 'PATCH') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const status = body?.status;
    const propertyId = decodeURIComponent(propertyStatusMatch[1]);
    if (!['pending', 'approved', 'rejected'].includes(String(status))) return error('Invalid property status.');
    const result = await env.DB.prepare(
      `UPDATE properties SET status=?, admin_note=?, featured=COALESCE(?, featured),
       is_new=COALESCE(?, is_new), updated_at=? WHERE id=?`,
    ).bind(
      status,
      normalizeText(body?.adminNote, 300) || null,
      typeof body?.featured === 'boolean' ? Number(body.featured) : null,
      typeof body?.isNew === 'boolean' ? Number(body.isNew) : null,
      new Date().toISOString(),
      propertyId,
    ).run();
    if (!result.meta?.changes) return error('Property not found.', 404);
    const row = await env.DB.prepare('SELECT * FROM properties WHERE id = ?').bind(propertyId).first<Record<string, unknown>>();
    return json({ property: row ? mapProperty(row) : null });
  }

  if (pathname === '/api/admin/audit-logs' && request.method === 'GET') {
    const logs = await env.DB.prepare(
      `SELECT id, actor_id AS actorId, actor_role AS actorRole, action,
              status_code AS statusCode, request_id AS requestId, created_at AS createdAt
       FROM audit_logs ORDER BY created_at DESC LIMIT 500`,
    ).all<Record<string, unknown>>();
    return json({ auditLogs: logs.results });
  }

  if (pathname === '/api/v1/admin/infra/status' && request.method === 'GET') {
    const startedAt = Date.now();
    const counts = await env.DB.prepare(
      `SELECT
        (SELECT COUNT(*) FROM properties) AS properties,
        (SELECT COUNT(*) FROM users WHERE role='agent') AS consultants,
        (SELECT COUNT(*) FROM inquiries) AS inquiries,
        (SELECT COUNT(*) FROM media_assets) AS mediaAssets,
        (SELECT COALESCE(SUM(size_bytes), 0) FROM media_assets) AS totalBytes`,
    ).first<Record<string, number>>();
    await env.MEDIA_BUCKET.get(`_healthcheck_${crypto.randomUUID()}`);
    return json({
      server: {
        status: 'ok',
        version: 'v1',
        nodeVersion: 'Cloudflare Workers',
        uptimeSeconds: 0,
        trustProxy: true,
        rateLimiterActive: true,
        magicByteMediaGuard: true,
        sessionSigningMode: 'HMAC-WebCrypto',
        mapsKeyConfigured: false,
      },
      syncAvailable: false,
      d1: {
        configured: true,
        connected: true,
        driver: 'cloudflare-d1-worker',
        accountIdMasked: null,
        databaseIdMasked: null,
        latencyMs: Date.now() - startedAt,
        lastSyncedAt: null,
        tableCounts: {
          properties: Number(counts?.properties || 0),
          consultants: Number(counts?.consultants || 0),
          inquiries: Number(counts?.inquiries || 0),
          mediaAssets: Number(counts?.mediaAssets || 0),
        },
      },
      r2: {
        configured: true,
        connected: true,
        driver: 'cloudflare-r2-worker',
        bucketName: 'sepanta-realestate-media',
        publicBaseUrl: null,
        latencyMs: null,
        totalAssets: Number(counts?.mediaAssets || 0),
        totalBytes: Number(counts?.totalBytes || 0),
        r2AssetsCount: Number(counts?.mediaAssets || 0),
        localAssetsCount: 0,
      },
      endpoints: [],
    });
  }

  if (pathname === '/api/v1/admin/infra/test-d1' && request.method === 'POST') {
    const startedAt = Date.now();
    await env.DB.prepare('SELECT 1 AS connected').first<{ connected: number }>();
    return json({
      d1: {
        configured: true,
        connected: true,
        driver: 'cloudflare-d1-worker',
        accountIdMasked: null,
        databaseIdMasked: null,
        latencyMs: Date.now() - startedAt,
        lastSyncedAt: null,
      },
    });
  }

  if (pathname === '/api/v1/admin/infra/test-r2' && request.method === 'POST') {
    const startedAt = Date.now();
    await env.MEDIA_BUCKET.get(`_healthcheck_${crypto.randomUUID()}`);
    return json({
      r2: {
        configured: true,
        connected: true,
        driver: 'cloudflare-r2-worker',
        bucketName: 'sepanta-realestate-media',
        publicBaseUrl: null,
        latencyMs: Date.now() - startedAt,
        totalAssets: 0,
        totalBytes: 0,
        r2AssetsCount: 0,
        localAssetsCount: 0,
      },
    });
  }

  if (pathname.startsWith('/api/admin/cms/') && request.method === 'GET') {
    const slug = normalizeText(pathname.split('/').pop(), 80) || 'home';
    const page = await env.DB.prepare('SELECT * FROM website_pages WHERE slug = ?').bind(slug)
      .first<Record<string, unknown>>();
    if (!page) return json({ page: null, sections: [] });
    const sections = await env.DB.prepare(
      'SELECT * FROM website_sections WHERE page_id = ? ORDER BY sort_order',
    ).bind(page.id).all<Record<string, unknown>>();
    return json({ page, sections: sections.results.map((section) => ({
      ...section,
      content: parseJsonObject(String(section.content_json)),
    })) });
  }

  const cmsWriteMatch = pathname.match(/^\/api\/admin\/cms\/([^/]+)\/sections$/);
  if (cmsWriteMatch && (request.method === 'PUT' || request.method === 'POST')) {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const sectionKey = normalizeText(body?.key, 80);
    const content = body?.content;
    if (!sectionKey || !content || typeof content !== 'object' || Array.isArray(content)) {
      return error('Section key and content are required.');
    }
    const slug = decodeURIComponent(cmsWriteMatch[1]);
    if (!/^[a-z0-9-]{1,80}$/.test(slug)) {
      return error('This page section is not editable through this interface.', 400);
    }
    const rawContent = content as Record<string, unknown>;
    const image = normalizeText(rawContent.image, 300);
    const safeImage =
      (/^\/src\/assets\/images\/[a-zA-Z0-9._/-]+$/.test(image) ||
        /^\/about-us\/[a-zA-Z0-9._/-]+$/.test(image)) && !image.includes('..')
        ? image
        : /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]{1,200}$/.test(image)
          ? image
          : '';
    let safeContent: Record<string, unknown> | null = null;
    if (slug === 'home' && sectionKey === 'hero') {
      const hero = {
        kicker: normalizeText(rawContent.kicker, 120),
        title: normalizeText(rawContent.title, 180),
        description: normalizeText(rawContent.description, 1000),
        image: safeImage,
      };
      if (hero.kicker && hero.title && hero.description && hero.image) safeContent = hero;
    } else if (slug === 'home' && sectionKey === 'aboutPreview') {
      const preview = {
        title: normalizeText(rawContent.title, 120),
        description: normalizeText(rawContent.description, 1200),
        buttonText: normalizeText(rawContent.buttonText, 80),
        image: safeImage,
        visible: rawContent.visible !== false,
      };
      if (preview.title && preview.description && preview.buttonText && preview.image) safeContent = preview;
    } else if (slug === 'home' && sectionKey === 'officeContact') {
      const officePhone = normalizeText(rawContent.officePhone, 24);
      if (/^\+?[0-9]{7,20}$/.test(officePhone)) safeContent = { officePhone };
    } else if (slug === 'about' && ['buildingGallery', 'holdingGallery'].includes(sectionKey)) {
      if (!Array.isArray(rawContent.images) || rawContent.images.length > 12) return error('حداکثر ۱۲ تصویر در هر گالری مجاز است.', 400);
      const images: {image:string;caption:string}[] = [];
      for (const item of rawContent.images) {
        if (!item || typeof item !== 'object') return error('تصویر گالری معتبر نیست.', 400);
        const candidate = item as Record<string, unknown>;
        const path = typeof candidate.image === 'string' ? candidate.image : '';
        const objectKey = path.match(/^\/api\/v1\/media\/file\/([a-zA-Z0-9._-]{1,200})$/)?.[1];
        if (!objectKey || !await env.DB.prepare("SELECT id FROM media_assets WHERE object_key=? AND visibility='public' AND uploaded_role='admin'").bind(objectKey).first()) return error('تصویر گالری باید در کتابخانه رسانه مدیر موجود باشد.', 400);
        images.push({image:path,caption:normalizeText(candidate.caption,140)});
      }
      safeContent = {images, visible:rawContent.visible !== false};
    } else if (slug === 'about' && ['intro', 'services'].includes(sectionKey)) {
      const section = {
        title: normalizeText(rawContent.title, 140),
        paragraph1: normalizeText(rawContent.paragraph1, 1500),
        paragraph2: normalizeText(rawContent.paragraph2, 1500),
        image: safeImage,
        visible: rawContent.visible !== false,
      };
      if (section.title && section.paragraph1 && section.paragraph2 && section.image) safeContent = section;
    }
    if (!safeContent) {
      return error('The page section content is invalid or not editable.', 400);
    }
    const sortOrder = Number.isInteger(body.sortOrder) && Number(body.sortOrder) >= 0 && Number(body.sortOrder) <= 100
      ? Number(body.sortOrder)
      : 0;
    const pageId = await ensurePage(env, slug);
    const now = new Date().toISOString();
    const sectionId = randomId('section');
    await env.DB.prepare(
      `INSERT INTO website_sections (id, page_id, section_key, content_json, status, sort_order, updated_at)
       VALUES (?, ?, ?, ?, 'draft', ?, ?)
       ON CONFLICT(page_id, section_key) DO UPDATE SET content_json=excluded.content_json,
       status='draft', sort_order=excluded.sort_order, updated_at=excluded.updated_at`,
    ).bind(sectionId, pageId, sectionKey, JSON.stringify(safeContent), sortOrder, now).run();
    return json({ saved: true, status: 'draft' });
  }

  const cmsAction = pathname.match(/^\/api\/admin\/cms\/([^/]+)\/(publish|hide|restore)$/);
  if (cmsAction && request.method === 'POST') {
    const slug = decodeURIComponent(cmsAction[1]);
    const pageId = await ensurePage(env, slug);
    const action = cmsAction[2];
    const status = action === 'publish' ? 'published' : action === 'hide' ? 'hidden' : 'draft';
    await env.DB.prepare('UPDATE website_pages SET status=?, updated_at=? WHERE id=?')
      .bind(status, new Date().toISOString(), pageId).run();
    if (action === 'publish') {
      await env.DB.prepare(
        `UPDATE website_sections SET published_content_json=content_json, status='published', updated_at=?
         WHERE page_id=? AND status != 'hidden'`,
      ).bind(new Date().toISOString(), pageId).run();
    } else {
      await env.DB.prepare(
        `UPDATE website_sections SET status=?, updated_at=? WHERE page_id=?`,
      ).bind(status, new Date().toISOString(), pageId).run();
    }
    return json({ updated: true, status });
  }

  if (pathname === '/api/admin/settings' && request.method === 'GET') {
    const settings = await env.DB.prepare(
      'SELECT key, value_json AS value, updated_at AS updatedAt FROM application_settings ORDER BY key',
    ).all<Record<string, unknown>>();
    return json({ settings: settings.results });
  }
  const settingMatch = pathname.match(/^\/api\/admin\/settings\/([a-zA-Z0-9._-]+)$/);
  if (settingMatch && request.method === 'PUT') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!body || !('value' in body)) return error('Setting value is required.');
    await env.DB.prepare(
      `INSERT INTO application_settings (key, value_json, updated_by, updated_at)
       VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,
       updated_by=excluded.updated_by, updated_at=excluded.updated_at`,
    ).bind(decodeURIComponent(settingMatch[1]), JSON.stringify(body.value), session!.id, new Date().toISOString()).run();
    return json({ updated: true });
  }

  if (pathname === '/api/admin/news' && request.method === 'GET') {
    return json({ articles: await listArticles(env.DB, true) });
  }
  const newsMatch = pathname.match(/^\/api\/admin\/news\/([a-z0-9-]{2,180})$/);
  if ((pathname === '/api/admin/news' && request.method === 'POST') || (newsMatch && request.method === 'PUT')) {
    const { value: body, tooLarge } = await readBoundedJsonBody<Record<string, unknown>>(request, 256_000);
    if (tooLarge) return error('حجم متن بیش از حد مجاز است.', 413);
    const slug = newsMatch?.[1] || normalizeText(body?.slug,180).toLowerCase();
    const article = parseArticle(body, slug);
    if (!article) return error('اطلاعات مقاله نامعتبر است.');
    const existing = (await listArticles(env.DB,true)).find(a => a.slug === slug);
    if (request.method === 'POST' && existing) return error('نشانی مقاله تکراری است.',409);
    if (request.method === 'PUT' && !existing) return error('مقاله یافت نشد.',404);
    await saveArticle(env.DB,article,session!.id);
    return json({article},request.method === 'POST' ? 201 : 200);
  }
  if (newsMatch && request.method === 'DELETE') {
    const article = (await listArticles(env.DB,true)).find(a => a.slug === newsMatch[1]);
    if (!article) return error('مقاله یافت نشد.',404);
    await saveArticle(env.DB,{...article,status:'deleted'},session!.id);
    return json({deleted:true});
  }

  return error('مسیر مدیریتی یافت نشد.', 404);
}

async function ensurePage(env: Env, slug: string): Promise<string> {
  const existing = await env.DB.prepare('SELECT id FROM website_pages WHERE slug = ?')
    .bind(slug).first<{ id: string }>();
  if (existing) return existing.id;
  const id = randomId('page');
  const titles: Record<string, string> = { home: 'صفحه اصلی', about: 'درباره ما', contact: 'تماس با ما' };
  await env.DB.prepare(
    `INSERT INTO website_pages (id, slug, title, status, seo_json, updated_at) VALUES (?, ?, ?, 'published', '{}', ?)`,
  ).bind(id, slug, titles[slug] || slug, new Date().toISOString()).run();
  return id;
}

async function agentRoute(
  request: Request,
  env: Env,
  session: Session | null,
  url: URL,
): Promise<Response | null> {
  const { pathname } = url;
  if (!pathname.startsWith('/api/consultant/') && !pathname.startsWith('/api/agent/')) return null;
  const unauthorized = await requireRole(session, 'agent');
  if (unauthorized) return unauthorized;
  const agentId = session!.id;
  const requiredPermission = pathname.includes('/properties')
    ? 'properties'
    : pathname.includes('/customers')
      ? 'crm'
      : pathname.endsWith('/appointments')
        ? 'appointments'
        : pathname.endsWith('/transactions')
          ? 'transactions'
          : pathname.endsWith('/reports')
            ? 'reports'
            : null;
  if (requiredPermission) {
    const permissions = await env.DB.prepare('SELECT permissions_json AS permissions FROM agents WHERE user_id=?')
      .bind(agentId).first<{ permissions: string }>();
    let allowedPermissions: string[] = [];
    try {
      allowedPermissions = JSON.parse(permissions?.permissions || '[]') as string[];
    } catch {
      return error('Agent permissions are unavailable.', 403);
    }
    if (!allowedPermissions.includes(requiredPermission)) return error('دسترسی این بخش برای حساب شما فعال نیست.', 403);
  }

  if (pathname.endsWith('/properties') && request.method === 'GET') {
    const rows = await env.DB.prepare(
      `SELECT p.* FROM properties p WHERE p.consultant_id=? ORDER BY p.created_at DESC`,
    ).bind(agentId).all<Record<string, unknown>>();
    const properties = await Promise.all(rows.results.map(async (row) => {
      const pending = await env.DB.prepare(
        `SELECT status FROM property_revisions WHERE property_id=? AND status IN ('pending', 'changes_requested')
         ORDER BY created_at DESC LIMIT 1`,
      ).bind(row.id).first<{ status: string }>();
      const item = mapProperty(row);
      return pending ? { ...item, status: 'pending', approvalStatus: pending.status } : item;
    }));
    return json({ properties });
  }

  if (pathname.endsWith('/properties') && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const input = safePropertyInput(body);
    if (!input) return error('اطلاعات ملک نامعتبر است.');
    const agent = await env.DB.prepare(
      `SELECT u.full_name AS name, a.phone FROM users u JOIN agents a ON a.user_id=u.id WHERE u.id=?`,
    ).bind(agentId).first<{ name: string; phone: string }>();
    if (!agent) return error('اطلاعات مشاور یافت نشد.', 404);
    const property = await saveProperty(env, input, { id: agentId, name: agent.name, phone: agent.phone }, 'pending');
    const requestId = randomId('approval');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO approval_requests (id, property_id, submitted_by, status, created_at)
       VALUES (?, ?, ?, 'pending', ?)`,
    ).bind(requestId, property.id, agentId, now).run();
    return json({ property, approvalRequestId: requestId }, 201);
  }

  const propertyHighlightMatch = pathname.match(/^\/api\/consultant\/properties\/([^/]+)\/highlight$/);
  if (propertyHighlightMatch && request.method === 'PATCH') {
    const propertyId = decodeURIComponent(propertyHighlightMatch[1]);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const existing = await env.DB.prepare('SELECT * FROM properties WHERE id=? AND consultant_id=?')
      .bind(propertyId, agentId).first<Record<string, unknown>>();
    if (!existing) return error('ملک یافت نشد.', 404);
    if (existing.status === 'approved') {
      const input = safePropertyInput({ ...mapProperty(existing), ...body });
      if (!input) return error('اطلاعات ملک نامعتبر است.');
      const revisionId = randomId('revision');
      const approvalId = randomId('approval');
      const now = new Date().toISOString();
      await env.DB.prepare(
        `INSERT INTO property_revisions (id, property_id, agent_id, revision_json, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      ).bind(revisionId, propertyId, agentId, JSON.stringify(input), now).run();
      await env.DB.prepare(
        `INSERT INTO approval_requests (id, property_id, revision_id, submitted_by, status, created_at)
         VALUES (?, ?, ?, ?, 'pending', ?)`,
      ).bind(approvalId, propertyId, revisionId, agentId, now).run();
      return json({
        property: { ...mapProperty(existing), status: 'pending', pendingRevision: true },
        approvalRequestId: approvalId,
      });
    }
    const result = await env.DB.prepare(
      `UPDATE properties SET featured=COALESCE(?, featured), is_new=COALESCE(?, is_new), updated_at=?
       WHERE id=? AND consultant_id=?`,
    ).bind(
      typeof body?.featured === 'boolean' ? Number(body.featured) : null,
      typeof body?.isNew === 'boolean' ? Number(body.isNew) : null,
      new Date().toISOString(),
      propertyId,
      agentId,
    ).run();
    if (!result.meta?.changes) return error('ملک یافت نشد.', 404);
    const row = await env.DB.prepare('SELECT * FROM properties WHERE id=?')
      .bind(propertyId).first<Record<string, unknown>>();
    return json({ property: row ? mapProperty(row) : null });
  }

  const editMatch = pathname.match(/^\/api\/consultant\/properties\/([^/]+)$/);
  if (editMatch && request.method === 'PUT') {
    const propertyId = decodeURIComponent(editMatch[1]);
    const existing = await env.DB.prepare('SELECT * FROM properties WHERE id=? AND consultant_id=?')
      .bind(propertyId, agentId).first<Record<string, unknown>>();
    if (!existing) return error('ملک یافت نشد.', 404);
    const input = safePropertyInput({ ...mapProperty(existing), ...(await readJsonBody<Record<string, unknown>>(request) || {}) });
    if (!input) return error('اطلاعات ملک نامعتبر است.');
    const revisionId = randomId('revision');
    const approvalId = randomId('approval');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO property_revisions (id, property_id, agent_id, revision_json, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
    ).bind(revisionId, propertyId, agentId, JSON.stringify(input), now).run();
    await env.DB.prepare(
      `INSERT INTO approval_requests (id, property_id, revision_id, submitted_by, status, created_at)
       VALUES (?, ?, ?, ?, 'pending', ?)`,
    ).bind(approvalId, propertyId, revisionId, agentId, now).run();
    return json({
      property: { ...mapProperty(existing), status: 'pending', pendingRevision: true },
      approvalRequestId: approvalId,
    });
  }

  const deletePropertyMatch = pathname.match(/^\/api\/consultant\/properties\/([^/]+)$/);
  if (deletePropertyMatch && request.method === 'DELETE') {
    const propertyId = decodeURIComponent(deletePropertyMatch[1]);
    const result = await env.DB.prepare('DELETE FROM properties WHERE id=? AND consultant_id=?')
      .bind(propertyId, agentId).run();
    if (!result.meta?.changes) return error('ملک یافت نشد.', 404);
    return json({ deleted: true });
  }

  if (pathname === '/api/consultant/profile' && request.method === 'GET') {
    const profile = await env.DB.prepare(
      `SELECT u.id, u.full_name AS fullName, u.email, u.username, u.status, a.phone,
              a.specialty, a.license_code AS licenseCode, s.value_json AS photoKeyJson
       FROM users u JOIN agents a ON a.user_id=u.id LEFT JOIN application_settings s ON s.key='agent.photo.'||u.id WHERE u.id=?`,
    ).bind(agentId).first<Record<string, unknown>>();
    return profile ? json({ profile: {...profile, photoKey: profile.photoKeyJson ? JSON.parse(String(profile.photoKeyJson)) : '', photoUrl: profile.photoKeyJson ? '/api/agent-photo/'+agentId : ''} }) : error('Agent profile not found.', 404);
  }

  if (pathname === '/api/consultant/profile' && request.method === 'PUT') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const fullName = normalizeText(body?.fullName, 100);
    const phone = normalizeText(body?.phone, 24);
    const specialty = normalizeText(body?.specialty, 100);
    if (fullName.length < 3 || !/^[0-9+\-\s]{8,24}$/.test(phone) || !specialty) {
      return error('Profile details are invalid.');
    }
    const now = new Date().toISOString();
    const statements = [
      env.DB.prepare("UPDATE users SET full_name=?, updated_at=? WHERE id=? AND role='agent'").bind(fullName, now, agentId),
      env.DB.prepare('UPDATE agents SET phone=?, specialty=? WHERE user_id=?').bind(phone, specialty, agentId),
      env.DB.prepare('UPDATE properties SET consultant_name=?, consultant_phone=? WHERE consultant_id=?').bind(fullName, phone, agentId),
    ];
    if (typeof body?.photoKey === 'string') {
      if (body.photoKey) {
        const asset = await env.DB.prepare("SELECT object_key FROM media_assets WHERE object_key=? AND owner_id=? AND mime_type='image/jpeg' AND size_bytes<1000000 AND property_id IS NULL").bind(body.photoKey, agentId).first();
        if (!asset) return error('تصویر پروفایل معتبر نیست.', 400);
        statements.push(env.DB.prepare("INSERT INTO application_settings (key,value_json,updated_by,updated_at) VALUES (?,?,?,?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json,updated_at=excluded.updated_at,updated_by=excluded.updated_by").bind('agent.photo.'+agentId,JSON.stringify(body.photoKey),agentId,now));
      } else statements.push(env.DB.prepare('DELETE FROM application_settings WHERE key=?').bind('agent.photo.'+agentId));
    }
    if (!env.DB.batch) return error('ذخیره پروفایل موقتاً در دسترس نیست.',503);
    try { await env.DB.batch(statements); } catch (cause) {
      if (cause instanceof Error && /unique|constraint/i.test(cause.message)) return error('شماره تماس قبلاً ثبت شده است.',409);
      throw cause;
    }
    return json({ updated: true });
  }

  if (pathname === '/api/consultant/transactions' && request.method === 'GET') {
    const result = await env.DB.prepare(
      `SELECT id, property_id AS propertyId, customer_id AS customerId,
              transaction_type AS transactionType, amount, status,
              closed_at AS closedAt, created_at AS createdAt
       FROM transactions WHERE agent_id=? ORDER BY created_at DESC`,
    ).bind(agentId).all<Record<string, unknown>>();
    return json({ transactions: result.results });
  }

  if (pathname === '/api/consultant/transactions' && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const propertyId = normalizeText(body?.propertyId, 80);
    const type = body?.transactionType;
    const amount = Number(body?.amount);
    const property = await env.DB.prepare(
      'SELECT id FROM properties WHERE id=? AND consultant_id=?',
    ).bind(propertyId, agentId).first();
    const customerId = normalizeText(body?.customerId, 80);
    if (customerId && !await env.DB.prepare('SELECT id FROM customers WHERE id=? AND agent_id=?').bind(customerId, agentId).first()) {
      return error('Customer not found.', 404);
    }
    if (!property || !['sale', 'rental'].includes(String(type)) || !Number.isFinite(amount) || amount < 0) {
      return error('Transaction details are invalid.');
    }
    const id = randomId('transaction');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO transactions (id, agent_id, property_id, customer_id, transaction_type, amount, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 'in_progress', ?)`,
    ).bind(id, agentId, propertyId, customerId || null, type, Math.round(amount), now).run();
    return json({ id, status: 'in_progress' }, 201);
  }

  if (pathname.endsWith('/customers') && request.method === 'GET') {
    const customers = await env.DB.prepare(
      `SELECT id, full_name AS fullName, email, phone, requirements_json AS requirements,
              status, created_at AS createdAt, updated_at AS updatedAt
       FROM customers WHERE agent_id=? ORDER BY updated_at DESC`,
    ).bind(agentId).all<Record<string, unknown>>();
    return json({ customers: customers.results });
  }
  if (pathname.endsWith('/customers') && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const name = normalizeText(body?.fullName, 100);
    const phone = normalizeText(body?.phone, 24);
    if (name.length < 2 || !/^[0-9+\-\s]{8,24}$/.test(phone)) return error('Customer name and phone are required.');
    const email = normalizeText(body?.email, 254).toLowerCase();
    if (email && !validEmail(email)) return error('Customer email is invalid.');
    const requirements = body?.requirements && typeof body.requirements === 'object' && !Array.isArray(body.requirements)
      ? JSON.stringify(body.requirements)
      : '{}';
    if (requirements.length > 5000) return error('Customer requirements are too large.');
    const id = randomId('customer');
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO customers (id, agent_id, full_name, email, phone, requirements_json, status, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, 'active', ?, ?)`,
    ).bind(id, agentId, name, email || null, phone, requirements, now, now).run();
    return json({ customer: { id, fullName: name, email: email || null, phone, createdAt: now } }, 201);
  }
  const customerArchiveMatch = pathname.match(/^\/api\/(?:consultant|agent)\/customers\/([^/]+)\/status$/);
  if (customerArchiveMatch && request.method === 'PATCH') {
    const customerId = decodeURIComponent(customerArchiveMatch[1]);
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (body?.status !== 'active' && body?.status !== 'archived') return error('وضعیت مشتری نامعتبر است.');
    const result = await env.DB.prepare('UPDATE customers SET status=?,updated_at=? WHERE id=? AND agent_id=?')
      .bind(body.status, new Date().toISOString(), customerId, agentId).run();
    if (!result.meta?.changes) return error('مشتری یافت نشد.',404);
    return json({ updated: true });
  }
  const activityStatusMatch = pathname.match(/^\/api\/(?:consultant|agent)\/customers\/([^/]+)\/activities\/([^/]+)\/status$/);
  if (activityStatusMatch && request.method === 'PATCH') {
    const customerId = decodeURIComponent(activityStatusMatch[1]);
    const activityId = decodeURIComponent(activityStatusMatch[2]);
    const body = await readJsonBody<Record<string, unknown>>(request);
    if (!['pending','approved','rejected'].includes(String(body?.status))) return error('وضعیت پیگیری نامعتبر است.');
    const owned = await env.DB.prepare('SELECT ca.id FROM customer_activities ca JOIN customers c ON c.id=ca.customer_id WHERE ca.id=? AND ca.customer_id=? AND ca.agent_id=? AND c.agent_id=?')
      .bind(activityId,customerId,agentId,agentId).first();
    if (!owned) return error('یادداشت یافت نشد.',404);
    await env.DB.prepare('INSERT INTO customer_activity_followup_states(activity_id,status,updated_at) VALUES (?,?,?) ON CONFLICT(activity_id) DO UPDATE SET status=excluded.status,updated_at=excluded.updated_at')
      .bind(activityId,body!.status,new Date().toISOString()).run();
    return json({ updated: true });
  }
  const followupMatch = pathname.match(/^\/api\/(?:consultant|agent)\/customers\/([^/]+)\/activities$/);
  if (followupMatch && request.method === 'GET') {
    const customerId = decodeURIComponent(followupMatch[1]);
    const activities = await env.DB.prepare(
      `SELECT ca.id, ca.customer_id AS customerId, ca.activity_type AS type, ca.note,
              ca.follow_up_at AS followUpAt, ca.created_at AS createdAt, COALESCE(fs.status,'pending') AS status
       FROM customer_activities ca JOIN customers c ON c.id=ca.customer_id
       LEFT JOIN customer_activity_followup_states fs ON fs.activity_id=ca.id
       WHERE ca.customer_id=? AND ca.agent_id=? AND c.agent_id=? ORDER BY ca.created_at DESC`,
    ).bind(customerId, agentId, agentId).all<Record<string, unknown>>();
    return json({ activities: activities.results });
  }
  if (followupMatch && request.method === 'POST') {
    const customerId = decodeURIComponent(followupMatch[1]);
    const ownsCustomer = await env.DB.prepare('SELECT id FROM customers WHERE id=? AND agent_id=?')
      .bind(customerId, agentId).first();
    if (!ownsCustomer) return error('Customer not found.', 404);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const followUpAt = normalizeText(body?.followUpAt, 64);
    if (followUpAt && !Number.isFinite(Date.parse(followUpAt))) return error('Follow-up date is invalid.');
    const id = randomId('activity');
    const createdAt = new Date().toISOString();
    const note = normalizeText(body?.note, 1000);
    const type = normalizeText(body?.type, 40) || 'note';
    const status = body?.status || 'pending';
    if (!note || !['pending','approved','rejected'].includes(String(status))) return error('یادداشت یا وضعیت پیگیری نامعتبر است.');
    if (!env.DB.batch) return error('ذخیره یادداشت موقتاً در دسترس نیست.',503);
    await env.DB.batch([
      env.DB.prepare(`INSERT INTO customer_activities (id, customer_id, agent_id, activity_type, note, follow_up_at, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(id, customerId, agentId, type, note, followUpAt || null, createdAt),
      env.DB.prepare('INSERT INTO customer_activity_followup_states(activity_id,status,updated_at) VALUES (?,?,?)').bind(id,status,createdAt),
      env.DB.prepare('UPDATE customers SET updated_at=? WHERE id=? AND agent_id=?').bind(createdAt,customerId,agentId),
    ]);
    return json({ activity: { id, customerId, type, status, createdAt } }, 201);
  }

  if (pathname.endsWith('/appointments') && request.method === 'GET') {
    const appointments = await env.DB.prepare(
      `SELECT id, customer_id AS customerId, property_id AS propertyId, starts_at AS startsAt,
              status, note, created_at AS createdAt
       FROM appointments WHERE agent_id=? ORDER BY starts_at DESC`,
    ).bind(agentId).all<Record<string, unknown>>();
    return json({ appointments: appointments.results });
  }
  if (pathname.endsWith('/appointments') && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const startsAt = normalizeText(body?.startsAt, 64);
    if (!startsAt || !Number.isFinite(Date.parse(startsAt))) return error('A valid appointment date is required.');
    const customerId = normalizeText(body?.customerId, 80);
    const propertyId = normalizeText(body?.propertyId, 80);
    if (customerId && !await env.DB.prepare('SELECT id FROM customers WHERE id=? AND agent_id=?').bind(customerId, agentId).first()) {
      return error('Customer not found.', 404);
    }
    if (propertyId && !await env.DB.prepare('SELECT id FROM properties WHERE id=? AND consultant_id=?').bind(propertyId, agentId).first()) {
      return error('Property not found.', 404);
    }
    const id = randomId('appointment');
    await env.DB.prepare(
      `INSERT INTO appointments (id, agent_id, customer_id, property_id, starts_at, status, note, created_at)
       VALUES (?, ?, ?, ?, ?, 'scheduled', ?, ?)`,
    ).bind(id, agentId, customerId || null, propertyId || null,
      startsAt, normalizeText(body?.note, 1000), new Date().toISOString()).run();
    return json({ id, status: 'scheduled' }, 201);
  }

  if (pathname.endsWith('/reports') && request.method === 'GET') {
    const [properties, transactions, appointments] = await Promise.all([
      env.DB.prepare(`SELECT status, COUNT(*) AS count FROM properties WHERE consultant_id=? GROUP BY status`)
        .bind(agentId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT transaction_type AS type, status, COUNT(*) AS count, SUM(amount) AS total
        FROM transactions WHERE agent_id=? GROUP BY transaction_type, status`).bind(agentId).all<Record<string, unknown>>(),
      env.DB.prepare(`SELECT COUNT(*) AS count FROM appointments WHERE agent_id=?`).bind(agentId)
        .first<{ count: number }>(),
    ]);
    return json({ properties: properties.results, transactions: transactions.results, appointments: appointments?.count || 0 });
  }

  return error('مسیر کارگزاری یافت نشد.', 404);
}

async function handleApi(request: Request, env: Env, portal: Portal, requestId: string): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  const cookies = cookieMap(request);
  const isMutating = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method);
  const authRoute = pathname.startsWith('/api/auth/');
  if (isMutating && authRoute) {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    const maxHits = pathname.includes('login') ? 10 : pathname.includes('register') ? 5 : 6;
    if (!await consumeRateLimit(env, `auth:${ip}:${pathname}`, maxHits, 900)) {
      return error('تعداد درخواست‌ها بیش از حد مجاز است. کمی بعد دوباره تلاش کنید.', 429);
    }
  }
  if (isMutating && (pathname === '/api/upload' || pathname === '/api/v1/media/upload')) {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!await consumeRateLimit(env, `media:${ip}`, 30, 900)) {
      return error('Upload rate limit exceeded.', 429);
    }
    const contentLength = Number(request.headers.get('Content-Length') || 0);
    if (contentLength > 7 * 1024 * 1024) return error('Upload size exceeds the request limit.', 413);
  }
  const session = await getSession(request, env, portal);

  if (isMutating) {
    const origin = request.headers.get('Origin');
    try {
      if (!origin || new URL(origin).origin !== url.origin) return error('درخواست هم‌دامنه لازم است.', 403);
    } catch {
      return error('مبدا درخواست نامعتبر است.', 403);
    }
    if (session && portal !== 'public') {
      const csrfCookie = cookies.get(cookieName(session.portal, true)) || '';
      const csrfHeader = request.headers.get('X-CSRF-Token') || '';
      if (!csrfCookie || !constantTimeEqual(csrfCookie, csrfHeader)) return error('CSRF token is invalid.', 403);
    }
  }

  if (session?.role === 'agent' && session.status === 'pending' && isMutating && !authRoute) {
    return error('حساب شما منتظر تایید مدیر است؛ تا آن زمان فقط مشاهده کارتابل امکان‌پذیر است.', 403);
  }
  if (pathname === '/api/chat' || pathname.startsWith('/api/chat/')) {
    if (portal !== 'public') return error('دسترسی غیرمجاز است.', 403);
    return publicChatRoute(request, env.DB, readBoundedJsonBody, (key, hits, seconds) => consumeRateLimit(env, key, hits, seconds));
  }
  if (pathname.startsWith('/api/admin/') || pathname.startsWith('/api/v1/admin/')) {
    return (await adminRoute(request, env, session, url)) || error('مسیر مدیریتی یافت نشد.', 404);
  }
  if (pathname.startsWith('/api/consultant/') || pathname.startsWith('/api/agent/')) {
    return (await agentRoute(request, env, session, url)) || error('مسیر کارگزاری یافت نشد.', 404);
  }

  if (pathname === '/api/auth/admin/status' && request.method === 'GET') {
    const admin = await env.DB.prepare(`SELECT id FROM users WHERE role='admin' LIMIT 1`).first();
    const secretLoginAvailable = !admin && secretAdminConfigured(env);
    return json({ configured: Boolean(admin) || secretLoginAvailable, needsSetup: !admin && !secretLoginAvailable, secretLoginAvailable });
  }

  if (pathname === '/api/auth/admin/bootstrap' && request.method === 'POST') {
    const suppliedKey = request.headers.get('X-Admin-Bootstrap-Key') || '';
    if (!env.ADMIN_BOOTSTRAP_KEY || !constantTimeEqual(env.ADMIN_BOOTSTRAP_KEY, suppliedKey)) return error('Bootstrap authorization failed.', 403);
    const exists = await env.DB.prepare(`SELECT id FROM users WHERE role='admin' LIMIT 1`).first();
    if (exists || secretAdminConfigured(env)) return error('Administrator authentication is already configured.', 409);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const name = normalizeText(body?.fullName, 100);
    const email = normalizeText(body?.email, 254).toLowerCase();
    const username = normalizeText(body?.username, 32);
    const password = typeof body?.password === 'string' ? body.password : '';
    const totpSecret = normalizeText(body?.totpSecret, 64);
    const totpCode = normalizeText(body?.totpCode, 6);
    const turnstileToken = normalizeText(body?.turnstileToken, 2048);
    if (name.length < 3 || !validEmail(email) || !validUsername(username) || password.length < 12 || password.length > 128) {
      return error('نام، ایمیل، نام کاربری یا رمز عبور معتبر نیست.');
    }
    if (!await verifyTurnstile(turnstileToken, request, env)) return error('Turnstile challenge failed.', 403);
    if (!await verifyTotp(totpSecret, totpCode)) return error('کد TOTP معتبر نیست.', 400);
    const now = new Date().toISOString();
    const id = randomId('user');
    await env.DB.prepare(
      `INSERT INTO users (id, full_name, email, username, password_hash, role, status,
       email_verified, totp_secret_encrypted, totp_enabled, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, 'admin', 'active', 1, ?, 1, ?, ?)`,
    ).bind(
      id, name, email, username, await hashPassword(password),
      await encryptTotpSecret(totpSecret, env.SESSION_SECRET || ''), now, now,
    ).run();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO roles (id, name, description) VALUES ('super_admin', 'super_admin', 'Full administrative control')`,
    ).run();
    await env.DB.prepare(
      `INSERT OR IGNORE INTO role_permissions (role_id, permission_id) SELECT 'super_admin', id FROM permissions`,
    ).run();
    return json({ user: { id, name, role: 'admin', email, username } }, 201);
  }

  const loginPortal = pathname === '/api/auth/admin/login'
    ? 'admin'
    : pathname === '/api/auth/consultant/login' || pathname === '/api/auth/agent/login'
      ? 'agent'
      : null;
  if (loginPortal && request.method === 'POST') {
    if (portal !== loginPortal) return error('این درگاه برای این حساب مجاز نیست.', 403);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const identifier = normalizeText(body?.identifier || body?.username || body?.email, 254).toLowerCase();
    const password = typeof body?.password === 'string' ? body.password : '';
    if (!identifier || !password || password.length > 128) return error('نام کاربری/ایمیل و رمز عبور الزامی است.');
    if ((env.SESSION_SECRET?.length || 0) < 32) return error('ورود موقتاً در دسترس نیست.', 503);
    const turnstileToken = normalizeText(body?.turnstileToken, 2048);
    if (loginPortal === 'admin' && !await verifyTurnstile(turnstileToken, request, env)) return error('Turnstile challenge failed.', 403);
    const lockoutKey = await digestToken(identifier);
    const lockout = await env.DB.prepare(
      'SELECT locked_until AS lockedUntil FROM login_lockouts WHERE identifier_key=?',
    ).bind(lockoutKey).first<{ lockedUntil: number }>();
    if (Number(lockout?.lockedUntil || 0) > Math.floor(Date.now() / 1000)) {
      return error('ورود موقتاً قفل شده است. ۱۵ دقیقه دیگر دوباره تلاش کنید.', 423);
    }
    const user = await env.DB.prepare(
      `SELECT id, full_name AS name, email, username, password_hash AS passwordHash, role, status,
              totp_secret_encrypted AS totpSecretEncrypted, totp_enabled AS totpEnabled,
              token_version AS tokenVersion
       FROM users WHERE (lower(username)=? OR lower(email)=?) AND role=?`,
    ).bind(identifier, identifier, loginPortal === 'admin' ? 'admin' : 'agent')
      .first<{
        id: string;
        name: string;
        email: string;
        username: string;
        passwordHash: string;
        role: Role;
        status: UserStatus;
        totpSecretEncrypted: string | null;
        totpEnabled: number;
        tokenVersion: number;
      }>();
    if (loginPortal === 'admin' && !user && secretAdminConfigured(env) &&
        constantTimeEqual(identifier, env.ADMIN_USERNAME!.trim().toLowerCase()) &&
        constantTimeEqual(password, env.ADMIN_PASSWORD!)) {
      const proof = await secretAdminProof(env);
      if (proof) {
        await clearLoginFailures(env, identifier);
        const token = await signSession({ id: SECRET_ADMIN_ID, name: 'مدیر کل', role: 'admin', portal: 'admin', ver: 0, secretProof: proof }, env.SESSION_SECRET!);
        return json({ user: { id: SECRET_ADMIN_ID, name: 'مدیر کل', role: 'admin', username: identifier } }, 200, sessionCookieHeaders('admin', token));
      }
    }
    if (!user || !await verifyPassword(password, user.passwordHash)) {
      const locked = await registerLoginFailure(env, identifier);
      return error(locked ? 'تعداد تلاش ناموفق زیاد است. ورود برای ۱۵ دقیقه قفل شد.' : 'اطلاعات ورود نادرست است.', locked ? 423 : 401);
    }
    if (user.status !== 'active' && !(loginPortal === 'agent' && user.status === 'pending')) return error('حساب کاربری غیرفعال است.', 403);
    if (loginPortal === 'agent' && !await env.DB.prepare('SELECT user_id FROM agents WHERE user_id=?').bind(user.id).first()) {
      return error('پرونده مشاور ناقص است؛ با مدیریت تماس بگیرید.', 409);
    }
    if (loginPortal === 'admin') {
      if (!user.totpEnabled || !user.totpSecretEncrypted) return error('Administrator TOTP is not configured.', 403);
      const totpSecret = await decryptTotpSecret(user.totpSecretEncrypted, env.SESSION_SECRET || '');
      const totpCode = normalizeText(body?.totpCode, 6);
      if (!totpSecret || !await verifyTotp(totpSecret, totpCode)) {
        const locked = await registerLoginFailure(env, identifier);
        return error(locked ? 'تعداد تلاش ناموفق زیاد است. ورود برای ۱۵ دقیقه قفل شد.' : 'کد تایید دومرحله‌ای معتبر نیست.', locked ? 423 : 401);
      }
    }
    await clearLoginFailures(env, identifier);
    const role = loginPortal === 'admin' ? 'admin' : 'agent';
    const sessionToken = await signSession({
      id: String(user.id), name: String(user.name), role, portal: loginPortal, ver: Number(user.tokenVersion),
    }, env.SESSION_SECRET || '');
    const responseRole = role === 'agent' ? 'consultant' : 'admin';
    return json(
      { user: { id: user.id, name: user.name, role: responseRole, email: user.email, username: user.username, status: user.status }, pendingApproval: user.status === 'pending' },
      200,
      sessionCookieHeaders(loginPortal, sessionToken),
    );
  }

  if ((pathname === '/api/auth/consultant/register' || pathname === '/api/auth/agent/register') && request.method === 'POST') {
    if (portal !== 'agent') return error('Agent registration is only available on the agent portal.', 403);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const fullName = normalizeText(body?.fullName, 100);
    const email = normalizeText(body?.email, 254).toLowerCase();
    const username = normalizeText(body?.username, 32);
    const password = typeof body?.password === 'string' ? body.password : '';
    const phone = normalizeText(body?.phone, 24).replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/[\s-]/g, '');
    if (fullName.length < 3 || !validEmail(email) || !validUsername(username) || password.length < 12 || password.length > 128) {
      return error('نام، ایمیل، نام کاربری یا رمز عبور معتبر نیست.');
    }
    if (!/^\+?[0-9]{8,15}$/.test(phone)) return error('شماره تلفن معتبر نیست.');
    if ((env.SESSION_SECRET?.length || 0) < 32 || !env.DB.batch) return error('ثبت‌نام موقتاً در دسترس نیست.', 503);
    const now = new Date().toISOString();
    const id = randomId('user');
    const specialty = normalizeText(body?.specialty, 100);
    const passwordHash = await hashPassword(password);
    const token = await signSession({ id, name: fullName, role: 'agent', portal: 'agent', ver: 0 }, env.SESSION_SECRET!);
    try {
      await env.DB.batch([
        env.DB.prepare(
          `INSERT INTO users (id, full_name, email, username, password_hash, role, status, email_verified, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, 'agent', 'active', 0, ?, ?)`,
        ).bind(id, fullName, email, username, passwordHash, now, now),
        env.DB.prepare(
          `INSERT INTO agents (user_id, phone, specialty, license_code, created_at) VALUES (?, CASE WHEN EXISTS (SELECT 1 FROM agents WHERE replace(replace(phone,' ',''),'-','')=?) THEN NULL ELSE ? END, ?, ?, ?)`,
        ).bind(id, phone, phone, specialty, normalizeText(body?.licenseCode, 30) || null, now),
        env.DB.prepare(`INSERT INTO audit_logs (id, actor_id, actor_role, action, status_code, request_id, created_at)
          VALUES (?, ?, 'consultant', ?, 201, ?, ?)`)
          .bind(randomId('audit'), id, 'consultant.registered', requestId, now),
      ]);
    } catch (cause) {
      if (cause instanceof Error && /unique|constraint/i.test(cause.message)) return error('ایمیل، شماره تلفن یا نام کاربری تکراری است یا اطلاعات ثبت‌نام معتبر نیست.', 409);
      throw cause;
    }
    return json({
      user: { id, name: fullName, email, username, phone, specialty, role: 'consultant', status: 'active' },
      pendingApproval: false,
      message: 'ثبت‌نام انجام شد. اکنون می‌توانید فایل ملکی ثبت کنید.',
    }, 201, sessionCookieHeaders('agent', token));
  }

  if (pathname === '/api/auth/verify-email' && request.method === 'POST') {
    if (portal !== 'agent') return error('Email verification is only available on the agent portal.', 403);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const token = normalizeText(body?.token, 256);
    if (!token) return error('Verification token is required.');
    const row = await env.DB.prepare(
      `SELECT token_hash AS tokenHash, user_id AS userId, expires_at AS expiresAt, used_at AS usedAt
       FROM verification_tokens WHERE token_hash=?`,
    ).bind(await digestToken(token)).first<{ userId: string; expiresAt: string; usedAt: string | null }>();
    const now = new Date().toISOString();
    if (!row || row.usedAt || row.expiresAt <= now) return error('Verification link is invalid or expired.', 400);
    await env.DB.prepare('UPDATE verification_tokens SET used_at=? WHERE token_hash=?')
      .bind(now, await digestToken(token)).run();
    await env.DB.prepare('UPDATE users SET email_verified=1, updated_at=? WHERE id=? AND role=\'agent\'')
      .bind(now, row.userId).run();
    return json({ verified: true, message: 'ایمیل تایید شد. درخواست شما پس از تایید مدیر فعال می‌شود.' });
  }

  if (pathname === '/api/auth/password-reset/request' && request.method === 'POST') {
    if (portal !== 'agent') return error('Password recovery is only available on the agent portal.', 403);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const email = normalizeText(body?.email, 254).toLowerCase();
    if (!validEmail(email)) return error('ایمیل معتبر نیست.');
    if (!env.EMAIL_API_KEY || !env.EMAIL_FROM) return error('بازیابی ایمیلی فعال نیست؛ با مدیریت تماس بگیرید.', 503);
    if (validEmail(email)) {
      const user = await env.DB.prepare(
        `SELECT id FROM users WHERE lower(email)=? AND role='agent' AND status='active' AND email_verified=1`,
      ).bind(email).first<{ id: string }>();
      if (user && env.EMAIL_API_KEY && env.EMAIL_FROM) {
        const token = encodeBase64Url(crypto.getRandomValues(new Uint8Array(32)));
        const now = new Date().toISOString();
        await env.DB.prepare(
          `INSERT INTO password_reset_tokens (token_hash, user_id, expires_at, created_at) VALUES (?, ?, ?, ?)`,
        ).bind(await digestToken(token), user.id, new Date(Date.now() + 30 * 60 * 1000).toISOString(), now).run();
        await sendEmail(
          env,
          email,
          'بازیابی رمز عبور املاک سپنتا',
          `برای تعیین رمز جدید، این لینک ۳۰ دقیقه‌ای را باز کنید: https://agent.sepantamelk.com/reset-password?token=${encodeURIComponent(token)}`,
        );
      }
    }
    return json({ accepted: true, message: 'اگر حساب فعالی با این ایمیل وجود داشته باشد، لینک بازیابی ارسال می‌شود.' });
  }

  if (pathname === '/api/auth/password-reset/confirm' && request.method === 'POST') {
    if (portal !== 'agent') return error('Password recovery is only available on the agent portal.', 403);
    const body = await readJsonBody<Record<string, unknown>>(request);
    const token = normalizeText(body?.token, 256);
    const password = typeof body?.password === 'string' ? body.password : '';
    if (password.length < 12 || password.length > 128 || !token) return error('رمز جدید باید حداقل ۱۲ کاراکتر باشد.');
    const tokenHash = await digestToken(token);
    const reset = await env.DB.prepare(
      `SELECT user_id AS userId, expires_at AS expiresAt, used_at AS usedAt FROM password_reset_tokens WHERE token_hash=?`,
    ).bind(tokenHash).first<{ userId: string; expiresAt: string; usedAt: string | null }>();
    const now = new Date().toISOString();
    if (!reset || reset.usedAt || reset.expiresAt <= now) return error('Reset link is invalid or expired.', 400);
    const passwordHash = await hashPassword(password);
    if (env.DB.batch) {
      await env.DB.batch([
        env.DB.prepare('UPDATE users SET password_hash=?, token_version=token_version+1, updated_at=? WHERE id=? AND role=\'agent\'')
          .bind(passwordHash, now, reset.userId),
        env.DB.prepare('UPDATE password_reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL')
          .bind(now, reset.userId),
      ]);
    } else {
      await env.DB.prepare('UPDATE users SET password_hash=?, token_version=token_version+1, updated_at=? WHERE id=? AND role=\'agent\'')
        .bind(passwordHash, now, reset.userId).run();
      await env.DB.prepare('UPDATE password_reset_tokens SET used_at=? WHERE user_id=? AND used_at IS NULL')
        .bind(now, reset.userId).run();
    }
    return json({ updated: true });
  }

  if (pathname === '/api/auth/logout' && request.method === 'POST') {
    if (portal !== 'admin' && portal !== 'agent') return error('Portal not found.', 400);
    if (session?.id === SECRET_ADMIN_ID && session.role === 'admin') {
      await env.DB.prepare(`INSERT INTO application_settings (key, value_json, updated_by, updated_at)
        VALUES (?, ?, ?, ?) ON CONFLICT(key) DO UPDATE SET value_json=excluded.value_json, updated_at=excluded.updated_at`)
        .bind(SECRET_ADMIN_GENERATION, JSON.stringify(crypto.randomUUID()), SECRET_ADMIN_ID, new Date().toISOString()).run();
    } else if (session) {
      await env.DB.prepare('UPDATE users SET token_version=token_version+1, updated_at=? WHERE id=?')
        .bind(new Date().toISOString(), session.id).run();
    }
    return json({ loggedOut: true }, 200, logoutHeaders(portal));
  }

  if (pathname === '/api/auth/me' && request.method === 'GET') {
    if (!session) return error('لطفاً وارد حساب کاربری شوید.', 401);
    if (session.role === 'admin' && session.id === SECRET_ADMIN_ID) {
      return json({ user: { id: session.id, name: session.name, role: 'admin' } });
    }
    const user = await env.DB.prepare(
      `SELECT u.id, u.full_name AS name, u.email, u.username, u.role, u.status,
              a.phone, a.specialty FROM users u LEFT JOIN agents a ON a.user_id=u.id WHERE u.id=?`,
    ).bind(session.id).first<Record<string, unknown>>();
    if (!user) return error('حساب کاربری یافت نشد.', 401);
    return json({ user: { ...user, role: user.role === 'agent' ? 'consultant' : user.role } });
  }

  if (pathname === '/api/cms/blog' && request.method === 'GET') return json({articles: await listArticles(env.DB,false)});

  if ((pathname === '/api/properties' || pathname === '/api/v1/properties') && request.method === 'GET') {
    const category = url.searchParams.get('category');
    const search = (url.searchParams.get('search') || '').trim().toLowerCase();
    const featuredOnly = url.searchParams.get('featured') === 'true';
    const result = await env.DB.prepare(
      `SELECT p.*, u.full_name AS agent_name, a.phone AS agent_phone, s.key AS agent_photo
       FROM properties p LEFT JOIN users u ON u.id=p.consultant_id AND u.role='agent' AND u.status='active'
       LEFT JOIN agents a ON a.user_id=u.id LEFT JOIN application_settings s ON s.key='agent.photo.'||u.id
       WHERE p.status='approved'
       AND (? IS NULL OR category=?) AND (?=0 OR featured=1)
       AND (?='' OR lower(p.title || ' ' || p.city || ' ' || p.neighborhood || ' ' || p.code) LIKE ?)
       ORDER BY p.featured DESC, p.is_new DESC, p.created_at DESC LIMIT 200`,
    ).bind(category, category, Number(featuredOnly), search, `%${search}%`).all<Record<string, unknown>>();
    return json({ properties: result.results.map(mapPublicProperty) });
  }

  const propertyMatch = pathname.match(/^\/api\/(?:v1\/)?properties\/([^/]+)$/);
  if (propertyMatch && request.method === 'GET') {
    const row = await env.DB.prepare(`SELECT p.*, u.full_name AS agent_name, a.phone AS agent_phone, s.key AS agent_photo
      FROM properties p LEFT JOIN users u ON u.id=p.consultant_id AND u.role='agent' AND u.status='active'
      LEFT JOIN agents a ON a.user_id=u.id LEFT JOIN application_settings s ON s.key='agent.photo.'||u.id
      WHERE p.id=? AND p.status='approved'`)
      .bind(decodeURIComponent(propertyMatch[1])).first<Record<string, unknown>>();
    return row ? json({ property: mapPublicProperty(row) }) : error('ملک مورد نظر یافت نشد.', 404);
  }

  if ((pathname === '/api/inquiries' || pathname === '/api/v1/inquiries') && request.method === 'POST') {
    const body = await readJsonBody<Record<string, unknown>>(request);
    const visitorName = normalizeText(body?.visitorName, 80);
    const visitorPhone = normalizeText(body?.visitorPhone, 24);
    if (visitorName.length < 2 || !/^[0-9+\-\s]{8,24}$/.test(visitorPhone)) return error('نام و شماره تماس معتبر الزامی است.');
    const id = randomId('inq');
    const propertyId = normalizeText(body?.propertyId, 80);
    const property = propertyId ? await env.DB.prepare(`SELECT id, title, code FROM properties WHERE id=? AND status='approved'`).bind(propertyId).first<Record<string, unknown>>() : null;
    const now = new Date().toISOString();
    await env.DB.prepare(
      `INSERT INTO inquiries (id, property_id, property_title, property_code, visitor_name, visitor_phone, preferred_time, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'pending', ?)`,
    ).bind(id, property?.id || null, property?.title || null, property?.code || null, visitorName, visitorPhone,
      normalizeText(body?.preferredTime, 80) || 'تماس در ساعات اداری', normalizeText(body?.message, 600), now).run();
    return json({ inquiry: { id, status: 'pending', createdAt: now } }, 201);
  }

  const publicCmsMatch = pathname.match(/^\/api\/cms\/(homepage|about)$/);
  if (publicCmsMatch && request.method === 'GET') {
    const slug = publicCmsMatch[1] === 'homepage' ? 'home' : 'about';
    const page = await env.DB.prepare(
      'SELECT id, status FROM website_pages WHERE slug=?',
    ).bind(slug).first<{ id: string; status: string }>();
    if (!page || page.status !== 'published') {
      return json({ pageStatus: page?.status || 'missing', sections: [] });
    }
    const sections = await env.DB.prepare(
      `SELECT section_key AS key, published_content_json AS content, sort_order AS sortOrder
       FROM website_sections WHERE page_id=? AND status='published'
       AND published_content_json IS NOT NULL ORDER BY sort_order`,
    ).bind(page.id).all<{ key: string; content: string; sortOrder: number }>();
    return json({
      pageStatus: page.status,
      sections: sections.results.map((section) => ({
        key: section.key,
        sortOrder: section.sortOrder,
        content: parseJsonObject(section.content),
      })),
    });
  }

  const agentPhoto = pathname.match(/^\/api\/agent-photo\/([a-zA-Z0-9_-]+)$/);
  if (agentPhoto && request.method === 'GET') {
    const asset = await env.DB.prepare(`SELECT m.object_key AS objectKey FROM users u
      JOIN application_settings s ON s.key='agent.photo.'||u.id
      JOIN media_assets m ON m.object_key=json_extract(s.value_json,'$') AND m.owner_id=u.id
      WHERE u.id=? AND u.role='agent' AND m.mime_type='image/jpeg' AND m.size_bytes<1000000
        AND (u.status='active' OR ?=1 OR u.id=?)`).bind(agentPhoto[1],Number(session?.role==='admin'),session?.id||'').first<{objectKey:string}>();
    if (!asset) return error('تصویر یافت نشد.',404);
    const photo = await env.MEDIA_BUCKET.get(asset.objectKey);
    if (!photo) return error('تصویر یافت نشد.',404);
    return new Response(photo.body,{headers:{'Content-Type':'image/jpeg','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}});
  }

  if (pathname.startsWith('/api/v1/media/file/') && request.method === 'GET') {
    const key = decodeURIComponent(pathname.slice('/api/v1/media/file/'.length));
    if (!/^[a-zA-Z0-9._-]{1,200}$/.test(key) || key.includes('..')) return error('Invalid media key.', 400);
    const metadata = await env.DB.prepare(
      `SELECT visibility, owner_id AS ownerId FROM media_assets WHERE object_key=?`,
    ).bind(key).first<{ visibility: string; ownerId: string | null }>();
    if (!metadata) return error('Media not found.', 404);
    if (metadata.visibility !== 'public') {
      if (!session || (session.role !== 'admin' && metadata.ownerId !== session.id)) return error('Media not found.', 404);
    }
    const object = await env.MEDIA_BUCKET.get(key);
    if (!object) return error('Media not found.', 404);
    const headers = new Headers({
      'Content-Type': object.httpMetadata?.contentType || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': metadata.visibility === 'public' ? 'public, max-age=31536000, immutable' : 'private, no-store',
    });
    if (object.httpEtag) headers.set('ETag', object.httpEtag);
    return new Response(object.body, { headers });
  }

  if ((pathname === '/api/v1/media/upload' || pathname === '/api/upload') && request.method === 'POST') {
    if (!session || (session.role !== 'admin' && session.role !== 'agent')) return error('Authentication required.', 401);
    if (!await consumeRateLimit(env, 'media-upload:' + session.id, 60, 900)) return error('تعداد بارگذاری بیش از حد مجاز است.', 429);
    const boundedBody = await readBoundedJsonBody<Record<string, unknown>>(request, 1_400_000);
    if (boundedBody.tooLarge) return error('حجم تصویر باید کمتر از یک مگابایت باشد.', 413);
    const body = boundedBody.value;
    const dataUrl = typeof body?.dataUrl === 'string' ? body.dataUrl : '';
    if (dataUrl.length > Math.ceil(IMAGE_LIMIT * 4 / 3) + 128) return error('حجم تصویر باید کمتر از یک مگابایت باشد.', 413);
    const match = dataUrl.match(/^data:(image\/jpeg);base64,([A-Za-z0-9+/=]+)$/);
    if (!match) return error('فقط تصویر JPEG مجاز است.', 400);
    let bytes: Uint8Array;
    try { bytes = Uint8Array.from(atob(match[2]), (char) => char.charCodeAt(0)); } catch { return error('تصویر معتبر نیست.',400); }
    if (!validateJpegBuffer(bytes)) return error('تصویر JPEG معتبر و کمتر از یک مگابایت انتخاب کنید.',400);
    const type = 'image/jpeg';
    const propertyId = normalizeText(body?.propertyId, 80);
    if (session.role === 'agent' && propertyId &&
      !await env.DB.prepare('SELECT id FROM properties WHERE id=? AND consultant_id=?').bind(propertyId, session.id).first()) {
      return error('Property not found.', 404);
    }
    const extension = type.split('/')[1].replace('jpeg', 'jpg');
    const key = `sepanta_${crypto.randomUUID()}.${extension}`;
    await env.MEDIA_BUCKET.put(key, bytes, { httpMetadata: { contentType: type } });
    const id = randomId('media');
    const now = new Date().toISOString();
    const checksum = encodeBase64Url(
      new Uint8Array(await crypto.subtle.digest('SHA-256', toArrayBuffer(bytes))),
    );
    const filename = normalizeText(body?.filename, 80).replace(/[^a-zA-Z0-9._-]/g, '_') || `image.${extension}`;
    await env.DB.prepare(
      `INSERT INTO media_assets (id, object_key, filename, mime_type, size_bytes, checksum_sha256,
       storage_provider, public_url, uploaded_by, uploaded_role, property_id, created_at, visibility, owner_id)
       VALUES (?, ?, ?, ?, ?, ?, 'cloudflare-r2', ?, ?, ?, ?, ?, ?, ?)`,
    ).bind(id, key, filename, type, bytes.length,
      checksum, `/api/v1/media/file/${key}`, session.id, session.role === 'admin' ? 'admin' : 'consultant',
      propertyId || null, now, body?.private === true ? 'private' : 'public', session.id).run();
    return json({ url: `/api/v1/media/file/${key}`, asset: { id, objectKey: key, filename, mimeType: type, sizeBytes: bytes.length, checksumSha256: checksum } }, 201);
  }

  if (pathname === '/api/v1/media' && request.method === 'GET') {
    if (!session) return error('Authentication required.', 401);
    const query = session.role === 'admin'
      ? 'SELECT * FROM media_assets ORDER BY created_at DESC LIMIT 300'
      : 'SELECT * FROM media_assets WHERE owner_id=? ORDER BY created_at DESC LIMIT 300';
    const result = session.role === 'admin'
      ? await env.DB.prepare(query).all<Record<string, unknown>>()
      : await env.DB.prepare(query).bind(session.id).all<Record<string, unknown>>();
    return json({
      assets: result.results.map((row) => ({
        id: row.id,
        objectKey: row.object_key,
        filename: row.filename,
        mimeType: row.mime_type,
        sizeBytes: row.size_bytes,
        checksumSha256: row.checksum_sha256,
        storageProvider: row.storage_provider,
        publicUrl: row.public_url,
        uploadedBy: row.uploaded_by,
        uploadedRole: row.uploaded_role,
        createdAt: row.created_at,
        visibility: row.visibility,
      })),
    });
  }

  const mediaDeleteMatch = pathname.match(/^\/api\/v1\/media\/([^/]+)$/);
  if (mediaDeleteMatch && request.method === 'DELETE') {
    if (!session) return error('Authentication required.', 401);
    const id = decodeURIComponent(mediaDeleteMatch[1]);
    const media = await env.DB.prepare('SELECT object_key AS objectKey, owner_id AS ownerId FROM media_assets WHERE id=?')
      .bind(id).first<{ objectKey: string; ownerId: string | null }>();
    if (!media || (session.role !== 'admin' && media.ownerId !== session.id)) return error('Media not found.', 404);
    const key = media.objectKey;
    const used = await env.DB.prepare(`SELECT 1 AS used WHERE
      EXISTS(SELECT 1 FROM property_media WHERE media_id=?) OR
      EXISTS(SELECT 1 FROM properties WHERE instr(images_json,?)>0) OR
      EXISTS(SELECT 1 FROM property_revisions WHERE instr(revision_json,?)>0) OR
      EXISTS(SELECT 1 FROM website_sections WHERE instr(content_json,?)>0 OR instr(COALESCE(published_content_json,''),?)>0) OR
      EXISTS(SELECT 1 FROM news_articles WHERE cover_media_id=? OR instr(body,?)>0) OR
      EXISTS(SELECT 1 FROM application_settings WHERE instr(value_json,?)>0)`).bind(id,key,key,key,key,id,key,key).first();
    if (used) return error('این تصویر هنوز در بخش دیگری از سایت استفاده می‌شود؛ ابتدا آن را از آن بخش حذف کنید.',409);
    // Do not remove R2 if database metadata cannot be safely removed; preserve retry information.
    await env.DB.prepare(`INSERT INTO media_deletion_queue (id,object_key,media_id,status,attempt_count,next_attempt_at,created_at,updated_at)
      VALUES (?,?,?,'pending',0,?,?,?) ON CONFLICT(object_key) DO NOTHING`).bind(randomId('delete'),key,id,new Date().toISOString(),new Date().toISOString(),new Date().toISOString()).run();
    try {
      await env.MEDIA_BUCKET.delete(key);
      await env.DB.prepare('DELETE FROM media_assets WHERE id=?').bind(id).run();
      await env.DB.prepare("UPDATE media_deletion_queue SET status='complete',updated_at=? WHERE object_key=?").bind(new Date().toISOString(),key).run();
    } catch {
      await env.DB.prepare("UPDATE media_deletion_queue SET status='failed',attempt_count=attempt_count+1,updated_at=? WHERE object_key=?").bind(new Date().toISOString(),key).run();
      return error('حذف رسانه کامل نشد. لطفاً دوباره تلاش کنید.',503);
    }
    return json({ deleted: true, id });
  }

  if (pathname === '/api/health' || pathname === '/api/v1/health') {
    return json({ status: 'ok', service: 'sepanta-realestate-worker', version: 'v1', timestamp: new Date().toISOString() });
  }
  if (pathname.startsWith('/api/')) return error('مسیر API مورد نظر یافت نشد.', 404);
  return error('Not found.', 404);
}

async function recordAudit(
  request: Request,
  env: Env,
  session: Session | null,
  response: Response,
  requestId: string,
): Promise<void> {
  const url = new URL(request.url);
  // Presence heartbeats are not business mutations and should not flood the audit log.
  if (url.pathname === '/api/admin/chat/sync') return;
  if (
    !['POST', 'PUT', 'PATCH', 'DELETE'].includes(request.method) ||
    (!url.pathname.includes('/admin/') && !url.pathname.includes('/consultant/') &&
      !url.pathname.includes('/agent/') && !url.pathname.includes('/auth/'))
  ) return;
  await env.DB.prepare(
    `INSERT INTO audit_logs (id, actor_id, actor_role, action, status_code, request_id, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).bind(
    randomId('audit'),
    session?.id || 'anonymous',
    session?.role === 'admin' ? 'admin' : session?.role === 'agent' ? 'consultant' : 'anonymous',
    `${request.method} ${url.pathname}`.slice(0, 200),
    response.status,
    requestId,
    new Date().toISOString(),
  ).run();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const requestId = crypto.randomUUID().slice(0, 12);
    const url = new URL(request.url);
    const hostname = request.headers.get('Host') || url.host;
    const portal = HOST_PORTAL[hostname.toLowerCase().split(':')[0]] || 'unknown';
    const headers = new Headers({ 'X-Request-Id': requestId });

    if (portal === 'unknown') {
      return applySecurityHeaders(new Response('Misdirected Request', { status: 421, headers }));
    }
    if (!isPortalRouteAllowed(portal, url.pathname)) {
      return applySecurityHeaders(error('This portal cannot access the requested endpoint.', 403));
    }

    if (url.pathname.startsWith('/api/')) {
      try {
        const session = await getSession(request, env, portal);
        const response = await handleApi(request, env, portal, requestId);
        // Successful registration already writes its identified audit record atomically.
        const registrationAudited = response.status === 201 && request.method === 'POST' &&
          ['/api/auth/consultant/register', '/api/auth/agent/register'].includes(url.pathname);
        if (!registrationAudited) await recordAudit(request, env, session, response, requestId);
        response.headers.set('X-Request-Id', requestId);
        return applySecurityHeaders(response);
      } catch (cause) {
        console.error(`[Worker ${requestId}]`, cause instanceof Error ? cause.message : 'Unexpected API error');
        return applySecurityHeaders(json({ error: 'Internal server error.', requestId }, 500, headers));
      }
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return applySecurityHeaders(new Response('Method Not Allowed', { status: 405, headers }));
    }
    let response = await env.ASSETS.fetch(request);
    if (response.status === 404 && !url.pathname.includes('.')) {
      const fallback = new URL('/index.html', url);
      response = await env.ASSETS.fetch(new Request(fallback, request));
    }
    const secureHeaders = new Headers(response.headers);
    headers.forEach((value, key) => secureHeaders.set(key, value));
    return applySecurityHeaders(new Response(response.body, { status: response.status, headers: secureHeaders }));
  },
};
