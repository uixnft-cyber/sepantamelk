import { encode } from 'jpeg-js';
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

test('real schema: registration is atomic, starts active, creates session without email or Turnstile, and property approval stays mandatory', async (t) => {
  const { db, env } = fixture();
  t.after(() => db.close());
  const register = await call(env, agentHost, '/api/auth/consultant/register', 'POST', account);
  assert.equal(register.status, 201, await register.clone().text());
  const { user, pendingApproval } = await register.json() as { user: { id: string; status: string }; pendingApproval: boolean };
  assert.equal(pendingApproval, false);
  assert.equal(user.status, 'active');
  const row = db.prepare('SELECT * FROM users WHERE id=?').get(user.id)!;
  assert.equal(row.full_name, account.fullName);
  assert.equal(row.email_verified, 0);
  assert.match(String(row.password_hash), /^scrypt\$32768\$8\$2\$/);
  assert.ok(db.prepare('SELECT user_id FROM agents WHERE user_id=?').get(user.id));
  assert.ok(db.prepare("SELECT id FROM audit_logs WHERE actor_id=? AND action='consultant.registered'").get(user.id));
  assert.match(register.headers.getSetCookie().join(' '), /HttpOnly/);
  const agentCookies = cookies(register);
  assert.equal((await call(env, agentHost, '/api/auth/me', 'GET', undefined, agentCookies)).status, 200);
  assert.equal((await call(env, agentHost, '/api/consultant/properties', 'GET', undefined, agentCookies)).status, 200);
  const property = await call(env, agentHost, '/api/consultant/properties', 'POST', {title:'Fixture property',category:'sale',neighborhood:'Test',area:100}, agentCookies);
  assert.equal(property.status,201,await property.clone().text());
  assert.equal(db.prepare("SELECT COUNT(*) AS count FROM properties WHERE status='pending'").get()?.count,1);
  assert.equal(((await (await call(env,'sepantamelk.com','/api/properties')).json()) as {properties:unknown[]}).properties.length,0);
  assert.equal((await call(env, agentHost, '/api/admin/users', 'GET', undefined, agentCookies)).status, 403);
  assert.equal((await call(env, agentHost, '/api/auth/consultant/register', 'POST', account)).status, 409);
  assert.equal((await call(env, agentHost, '/api/auth/consultant/register', 'POST', {...account,username:'another-agent',email:'another@example.invalid',phone:'۰۹۱۲۰۰۰۱۲۳۴'})).status,409);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM users').get()?.count,1);
  const login = await call(env, agentHost, '/api/auth/consultant/login', 'POST', { identifier: account.username, password });
  assert.equal(login.status, 200, await login.clone().text());
  assert.equal((await login.json() as { pendingApproval: boolean }).pendingApproval, false);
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
  assert.ok((await overview.json() as { consultants: { id: string; status: string }[] }).consultants.some(a => a.id === user.id && a.status === 'active'));
  assert.equal((await call(env, adminHost, '/api/admin/users/' + user.id + '/status', 'PATCH', { status: 'active' }, adminCookies)).status, 200);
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

test('profile photo ownership and public property consultant attribution', async t=>{
  const {db,env}=fixture(); t.after(()=>db.close());
  const reg=await call(env,agentHost,'/api/auth/consultant/register','POST',account);
  assert.equal(reg.status,201);const {user}=await reg.json() as {user:{id:string}};const c=cookies(reg);
  const profile={fullName:'Updated Agent',phone:'09120001235',specialty:'Sales',photoKey:'not-owned.jpg'};
  assert.equal((await call(env,agentHost,'/api/consultant/profile','PUT',profile,c)).status,400);
  assert.equal((await call(env,agentHost,'/api/consultant/profile','PUT',{...profile,photoKey:''},c)).status,200);
  const r=await call(env,agentHost,'/api/consultant/properties','POST',{title:'Profile test property',category:'sale',neighborhood:'Test',area:100},c);
  assert.equal(r.status,201);db.prepare("UPDATE properties SET status='approved' WHERE consultant_id=?").run(user.id);
  const response=await call(env,'sepantamelk.com','/api/properties');
  assert.equal(response.status,200);const {properties}=await response.json() as {properties:any[]};
  assert.equal(properties[0].consultantName,'Updated Agent');assert.equal(properties[0].consultantPhone,'09120001235');
  assert.equal((await call(env,'sepantamelk.com','/api/agent-photo/'+user.id)).status,404);
});

test('CMS overrides existing blog, hides/deletes/restores and creates news without exposing drafts', async t=>{
 const {db,env}=fixture();t.after(()=>db.close());
 const publicHost='sepantamelk.com';
 const initial=await call(env,publicHost,'/api/cms/blog');assert.equal(initial.status,200);
 const {articles}=await initial.json() as {articles:any[]};assert.equal(articles.length,20);const first=articles[0];
 assert.equal((await call(env,adminHost,'/api/admin/news')).status,403);
 t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({success:true,hostname:adminHost})));
 const login=await call(env,adminHost,'/api/auth/admin/login','POST',{identifier:env.ADMIN_USERNAME,password:env.ADMIN_PASSWORD,turnstileToken:'fixture'});
 assert.equal(login.status,200);const c=cookies(login);const path='/api/admin/news/'+first.slug;
 assert.equal((await call(env,adminHost,path,'PUT',{...first,title:'Updated title',status:'published'},c)).status,200);
 const published=async()=>((await (await call(env,publicHost,'/api/cms/blog')).json()) as {articles:any[]}).articles;
 assert.equal((await published()).find(x=>x.slug===first.slug).title,'Updated title');
 assert.equal((await call(env,adminHost,path,'PUT',{...first,status:'hidden'},c)).status,200);assert.ok(!(await published()).some(x=>x.slug===first.slug));
 assert.equal((await call(env,adminHost,path,'DELETE',undefined,c)).status,200);assert.ok(!(await published()).some(x=>x.slug===first.slug));
 assert.equal((await call(env,adminHost,path,'PUT',{...first,status:'published'},c)).status,200);assert.equal((await published()).length,20);
 const news={...first,slug:'fixture-news',title:'News',category:'اخبار',status:'draft'};
 assert.equal((await call(env,adminHost,'/api/admin/news','POST',news,c)).status,201);
 assert.equal((await published()).length,20);
 assert.equal((await call(env,adminHost,'/api/admin/news/fixture-news','PUT',{...news,status:'published'},c)).status,200);
 assert.equal((await published()).length,21);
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

test('administrator galleries publish only valid admin JPEG media and protect published/draft assets from deletion', async t=>{
  const {db,env}=fixture();t.after(()=>db.close());
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({success:true,hostname:adminHost})));
  const login=await call(env,adminHost,'/api/auth/admin/login','POST',{identifier:env.ADMIN_USERNAME,password:env.ADMIN_PASSWORD,turnstileToken:'fixture'});
  assert.equal(login.status,200);const c=cookies(login);
  const dataUrl='data:image/jpeg;base64,'+Buffer.from(encode({data:new Uint8Array([255,255,255,255]),width:1,height:1},80).data).toString('base64');
  const uploadPath='/api/v1/media/upload';
  assert.equal((await call(env,adminHost,uploadPath,'POST',{dataUrl:'data:image/jpeg;base64,/9j/2Q=='},c)).status,400);
  assert.equal((await call(env,adminHost,uploadPath,'POST',{dataUrl:'data:image/png;base64,iVBORw0KGgo='},c)).status,400);
  const upload=await call(env,adminHost,uploadPath,'POST',{filename:'building.jpg',dataUrl},c);
  assert.equal(upload.status,201,await upload.clone().text());
  const {url,asset}=await upload.json() as {url:string;asset:{id:string}};
  const path='/api/admin/cms/about/sections';
  assert.equal((await call(env,adminHost,path,'PUT',{key:'buildingGallery',content:{images:[{image:'/api/v1/media/file/missing.jpg',caption:'Missing'}]}},c)).status,400);
  const save=async(images:unknown[])=>call(env,adminHost,path,'PUT',{key:'buildingGallery',content:{visible:true,images},sortOrder:2},c);
  const publicSections=async()=>((await(await call(env,'sepantamelk.com','/api/cms/about')).json()) as {sections:any[]}).sections;
  assert.equal((await save([{image:url,caption:'Building'}])).status,200);assert.ok(!(await publicSections()).some(s=>s.key==='buildingGallery'));
  assert.equal((await call(env,adminHost,'/api/v1/media/'+asset.id,'DELETE',undefined,c)).status,409);
  assert.equal((await call(env,adminHost,'/api/admin/cms/about/publish','POST',undefined,c)).status,200);
  assert.equal((await publicSections()).find(s=>s.key==='buildingGallery').content.images[0].caption,'Building');
  assert.equal((await save([])).status,200);
  assert.equal((await call(env,adminHost,'/api/v1/media/'+asset.id,'DELETE',undefined,c)).status,409);
  assert.equal((await call(env,adminHost,'/api/admin/cms/about/publish','POST',undefined,c)).status,200);
  assert.equal((await call(env,adminHost,'/api/v1/media/'+asset.id,'DELETE',undefined,c)).status,200);
  assert.equal(db.prepare('SELECT COUNT(*) AS count FROM media_assets').get()?.count,0);
});


test('existing production scrypt account can sign in without changing password', async (t) => {
  const {db,env}=fixture(); t.after(()=>db.close());
  const registration=await call(env,agentHost,'/api/auth/consultant/register','POST',account);
  assert.equal(registration.status,201);
  const {user}=await registration.json() as {user:{id:string}};
  const {scryptSync,randomBytes}=await import('node:crypto');
  const salt=randomBytes(16);
  const legacy=scryptSync(password,salt,32,{N:32768,r:8,p:1,maxmem:64*1024*1024});
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(`scrypt$32768$${salt.toString('base64url')}$${legacy.toString('base64url')}`,user.id);
  assert.equal((await call(env,agentHost,'/api/auth/consultant/login','POST',{identifier:account.username,password})).status,200);
});
