import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync, readdirSync } from 'node:fs';
import worker from './index';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys=ON');
  for (const name of readdirSync(new URL('../migrations/', import.meta.url)).filter(n => n.endsWith('.sql')).sort()) {
    db.exec(readFileSync(new URL('../migrations/' + name, import.meta.url), 'utf8'));
  }
  type Statement = ReturnType<typeof prepare>;
  function prepare(sql: string) {
    let args: SQLInputValue[] = [];
    const statement = {
      bind(...values: unknown[]) { args = values as SQLInputValue[]; return statement; },
      async first<T = Record<string, unknown>>() { return (db.prepare(sql).get(...args) || null) as T | null; },
      async all<T = Record<string, unknown>>() { return { results: db.prepare(sql).all(...args) as T[], success: true }; },
      async run() { return { success: true, meta: { changes: Number(db.prepare(sql).run(...args).changes) } }; },
    };
    return statement;
  }
  const env = {
    DB: { prepare, async batch(statements: unknown[]) {
      db.exec('BEGIN');
      try {
        const results = [];
        for (const statement of statements as Statement[]) results.push(await statement.run());
        db.exec('COMMIT');
        return results;
      } catch (e) { db.exec('ROLLBACK'); throw e; }
    } },
    SESSION_SECRET: 'local-test-session-secret-not-production-123',
    ADMIN_USERNAME: 'fixture-admin',
    ADMIN_PASSWORD: 'fixture-admin-password-123',
    TURNSTILE_SECRET_KEY: 'fixture-turnstile',
    ASSETS: { fetch: async () => new Response('asset') },
    MEDIA_BUCKET: { get: async () => null, put: async () => undefined, delete: async () => undefined },
  };
  return { db, env };
}
type Env = ReturnType<typeof fixture>['env'];
const password = 'agent-fixture-password-123';
const account = { fullName: 'Test Agent', phone: '09120001234', email: 'test-agent@example.invalid', username: 'fixture-agent', specialty: 'Real estate', password };
async function call(env: Env, host: string, path: string, method = 'GET', body?: unknown, cookies?: string) {
  const headers = new Headers({ 'CF-Connecting-IP': '192.0.2.10' });
  if (method !== 'GET') { headers.set('Origin', 'https://' + host); headers.set('Content-Type', 'application/json'); }
  if (cookies) {
    headers.set('Cookie', cookies);
    const csrf = cookies.match(/csrf=([^;]+)/)?.[1];
    if (csrf) headers.set('X-CSRF-Token', csrf);
  }
  return worker.fetch(new Request('https://' + host + path, { method, headers, ...(body === undefined ? {} : { body: JSON.stringify(body) }) }), env);
}
const agentHost = 'agent.sepantamelk.com';
const adminHost = 'ad.sepantamelk.com';
function cookies(response: Response) { return response.headers.getSetCookie().map(c => c.split(';')[0]).join('; '); }

test('real schema: registration is atomic, starts pending, creates session without email or Turnstile, then admin can approve', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  const register = await call(env, agentHost, '/api/auth/consultant/register', 'POST', account);
  assert.equal(register.status, 201, await register.clone().text());
  const { user, pendingApproval } = await register.json() as { user: { id: string; status: string }; pendingApproval: boolean };
  assert.equal(pendingApproval, true);
  assert.equal(user.status, 'pending');
  const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id)!;
  assert.equal(row.full_name, account.fullName);
  assert.equal(row.email_verified, 0);
  assert.match(String(row.password_hash), /^pbkdf2\$/);
  assert.ok(db.prepare('SELECT user_id FROM agents WHERE user_id=?').get(user.id));
  assert.ok(db.prepare("SELECT id FROM audit_logs WHERE actor_id=? AND action='consultant.registered'").get(user.id));
  assert.match(register.headers.getSetCookie().join(' '), /HttpOnly/);
  const agentCookies = cookies(register);
  assert.equal((await call(env, agentHost, '/api/auth/me', 'GET', undefined, agentCookies)).status, 200);
  assert.equal((await call(env, agentHost, '/api/consultant/properties', 'GET', undefined, agentCookies)).status, 200);
  assert.equal((await call(env, agentHost, '/api/consultant/properties', 'POST', { title: 'not public' }, agentCookies)).status, 403);
  assert.equal((await call(env, agentHost, '/api/upload', 'POST', {}, agentCookies)).status, 403);
  assert.equal((await call(env, agentHost, '/api/admin/users', 'GET', undefined, agentCookies)).status, 403);
  assert.equal((await call(env, agentHost, '/api/auth/consultant/register', 'POST', account)).status, 409);
  assert.equal((await call(env, agentHost, '/api/auth/consultant/register', 'POST', { ...account, username: 'different-agent', email: 'different@example.invalid' })).status, 409);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count, 1);
  const login = await call(env, agentHost, '/api/auth/consultant/login', 'POST', { identifier: account.username, password });
  assert.equal(login.status, 200, await login.clone().text());
  assert.equal((await login.json() as { pendingApproval: boolean }).pendingApproval, true);
  const status = await call(env, adminHost, '/api/auth/admin/status');
  assert.equal((await status.json() as { secretLoginAvailable: boolean }).secretLoginAvailable, true);
  const noChallenge = await call(env, adminHost, '/api/auth/admin/login', 'POST', { identifier: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD });
  assert.equal(noChallenge.status, 403);
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ success: true, hostname: adminHost }), { status: 200 }));
  const adminLogin = await call(env, adminHost, '/api/auth/admin/login', 'POST', { identifier: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD, turnstileToken: 'fixture' });
  assert.equal(adminLogin.status, 200, await adminLogin.clone().text());
  const adminCookies = cookies(adminLogin);
  assert.equal((await call(env, adminHost, '/api/auth/me', 'GET', undefined, adminCookies)).status, 200);
  const overview = await call(env, adminHost, '/api/admin/overview', 'GET', undefined, adminCookies);
  assert.equal(overview.status, 200);
  assert.ok((await overview.json() as { consultants: { id: string; status: string }[] }).consultants.some(a => a.id === user.id && a.status === 'pending'));
  assert.equal((await call(env, adminHost, '/api/admin/consultants/' + user.id + '/status', 'PATCH', { status: 'active' }, adminCookies)).status, 200);
  assert.equal(db.prepare('SELECT status FROM users WHERE id=?').get(user.id)?.status, 'active');
  assert.equal(db.prepare('SELECT email_verified FROM users WHERE id=?').get(user.id)?.email_verified, 0);
  assert.equal((await call(env, agentHost, '/api/auth/me', 'GET', undefined, agentCookies)).status, 401);
  const activeLogin = await call(env, agentHost, '/api/auth/consultant/login', 'POST', { identifier: account.username, password });
  assert.equal(activeLogin.status, 200);
  assert.equal((await activeLogin.json() as { pendingApproval: boolean }).pendingApproval, false);
  assert.equal((await call(env, adminHost, '/api/auth/logout', 'POST', {}, adminCookies)).status, 200);
  assert.equal((await call(env, adminHost, '/api/auth/me', 'GET', undefined, adminCookies)).status, 401);
});

test('a failing agent profile insert rolls back the user account and creates no session', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  db.exec("CREATE TRIGGER reject_agent BEFORE INSERT ON agents BEGIN SELECT RAISE(ABORT, 'fixture failure'); END");
  const response = await call(env, agentHost, '/api/auth/consultant/register', 'POST', account);
  assert.equal(response.status, 500);
  assert.equal(response.headers.getSetCookie().length, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count, 0);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM agents').get()?.count, 0);
});

test('existing D1 administrator prevents secret login from bypassing D1 policy', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  db.prepare("INSERT INTO users (id, full_name, email, username, password_hash, role, status, created_at, updated_at) VALUES ('admin-existing','Admin','admin@example.invalid','existing-admin','invalid','admin','active','now','now')").run();
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ success: true, hostname: adminHost }), { status: 200 }));
  const status = await call(env, adminHost, '/api/auth/admin/status');
  assert.equal((await status.json() as { secretLoginAvailable: boolean }).secretLoginAvailable, false);
  const login = await call(env, adminHost, '/api/auth/admin/login', 'POST', { identifier: env.ADMIN_USERNAME, password: env.ADMIN_PASSWORD, turnstileToken: 'fixture' });
  assert.equal(login.status, 401);
  assert.equal(login.headers.getSetCookie().length, 0);
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM users WHERE role='admin'").get()?.count, 1);
});

test('invalid session configuration does not persist a partial registration', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  env.SESSION_SECRET = '';
  assert.equal((await call(env, agentHost, '/api/auth/consultant/register', 'POST', account)).status, 503);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count, 0);
});
test('suspended consultant cannot log in and an existing session is revoked', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  const registration = await call(env, agentHost, '/api/auth/consultant/register', 'POST', account);
  assert.equal(registration.status, 201);
  db.prepare("UPDATE users SET status='suspended' WHERE username=?").run(account.username);
  assert.equal((await call(env, agentHost, '/api/auth/me', 'GET', undefined, cookies(registration))).status, 401);
  assert.equal((await call(env, agentHost, '/api/auth/consultant/login', 'POST', { identifier: account.username, password })).status, 403);
});

test('consultant registration with email and Turnstile providers configured still needs neither', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  Object.assign(env, { EMAIL_API_KEY: 'fixture-provider', EMAIL_FROM: 'fixture@example.invalid' });
  const outbound = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected external request'); });
  const response = await call(env, agentHost, '/api/auth/agent/register', 'POST', { ...account, phone: '۰۹۱۲۰۰۰۱۲۳۴' });
  assert.equal(response.status, 201, await response.clone().text());
  assert.equal(db.prepare('SELECT email_verified FROM users').get()?.email_verified, 0);
  assert.equal(db.prepare('SELECT phone FROM agents').get()?.phone, '09120001234');
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM verification_tokens').get()?.count, 0);
  assert.equal(outbound.mock.callCount(), 0);
});
