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
test('live chat persists messages, isolates visitors, allows authorized replies, tracks unread and FAQ visibility', async t => {
  const {db, env} = fixture();
  t.after(()=>db.close());
  const publicHost='sepantamelk.com';
  const adminHost='ad.sepantamelk.com';
  const post = (host:string,path:string,body:unknown,cookie?:string) => call(env,host,path,'POST',body,cookie);
  assert.equal((await call(env,adminHost,'/api/admin/chat/faqs')).status,403);
  assert.equal((await call(env,'agent.sepantamelk.com','/api/chat')).status,403);
  const initial = await (await call(env,publicHost,'/api/chat')).json() as {online:boolean;faqs:unknown[];messages:unknown[]};
  assert.equal(initial.online,false);
  assert.equal(initial.faqs.length,4);
  assert.deepEqual(initial.messages,[]);
  const badOrigin = new Request('https://'+publicHost+'/api/chat/messages',{method:'POST',headers:{Origin:'https://example.invalid','Content-Type':'application/json'},body:JSON.stringify({body:'test',clientId:crypto.randomUUID()})});
  assert.equal((await worker.fetch(badOrigin,env)).status,403);
  const first = await post(publicHost,'/api/chat/messages',{body:'سلام از مشتری',clientId:crypto.randomUUID()});
  assert.equal(first.status,201,await first.clone().text());
  const visitorCookies=first.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  assert.match(first.headers.getSetCookie().join(' '), /HttpOnly/);
  assert.match(first.headers.getSetCookie().join(' '), /SameSite=Strict/);
  const token=visitorCookies.split('=')[1];
  assert.notEqual(db.prepare('SELECT visitor_token_hash FROM live_chat_threads').get()?.visitor_token_hash,token);
  const second=await post(publicHost,'/api/chat/messages',{body:'مشتری دیگری',clientId:crypto.randomUUID()});
  assert.equal(second.status,201);
  const clientId=crypto.randomUUID();
  for(let i=0;i<2;i++) assert.equal((await post(publicHost,'/api/chat/messages',{body:'پیگیری',clientId},visitorCookies)).status,201);
  const history=await (await call(env,publicHost,'/api/chat','GET',undefined,visitorCookies)).json() as {messages:{id:number;body:string}[]};
  assert.equal(history.messages.length,2);
  assert.ok(history.messages.every(m=>m.body!=='مشتری دیگری'));
  assert.equal((await post(publicHost,'/api/chat/messages',{body:'x'.repeat(3000),clientId:crypto.randomUUID()},visitorCookies)).status,400);
  t.mock.method(globalThis,'fetch',async()=>new Response(JSON.stringify({success:true,hostname:adminHost}),{status:200}));
  const login=await post(adminHost,'/api/auth/admin/login',{identifier:env.ADMIN_USERNAME,password:env.ADMIN_PASSWORD,turnstileToken:'fixture'});
  assert.equal(login.status,200,await login.clone().text());
  const adminCookies=login.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const sync=await (await post(adminHost,'/api/admin/chat/sync',{available:true},adminCookies)).json() as {unread:number;threads:{id:string;unread:number}[]};
  assert.equal(sync.unread,3);
  const id=String(db.prepare('SELECT id FROM live_chat_threads WHERE visitor_token_hash=?').get(db.prepare('SELECT visitor_token_hash FROM live_chat_threads ORDER BY rowid LIMIT 1').get()!.visitor_token_hash as string)!.id);
  assert.equal(sync.threads.find(t=>t.id===id)?.unread,2);
  const online=await (await call(env,publicHost,'/api/chat')).json() as {online:boolean};
  assert.equal(online.online,true);
  assert.equal((await post(adminHost,'/api/admin/chat/threads/'+id+'/reply',{body:'پاسخ مدیر',clientId:crypto.randomUUID()},adminCookies)).status,201);
  const replied=await (await call(env,publicHost,'/api/chat','GET',undefined,visitorCookies)).json() as {messages:{body:string}[]};
  assert.equal(replied.messages.at(-1)?.body,'پاسخ مدیر');
  assert.equal((await post(adminHost,'/api/admin/chat/threads/'+id+'/read',{through:history.messages[0].id},adminCookies)).status,200);
  const remaining=await (await post(adminHost,'/api/admin/chat/sync',{available:false},adminCookies)).json() as {unread:number};
  assert.equal(remaining.unread,2);
  assert.equal((await (await call(env,publicHost,'/api/chat')).json() as {online:boolean}).online,false);
  const faqResponse=await post(adminHost,'/api/admin/chat/faqs',{question:'سؤال جدید',answer:'پاسخ جدید',sortOrder:1,enabled:false},adminCookies);
  assert.equal(faqResponse.status,201);
  const faq=await faqResponse.json() as {id:string};
  const faqList=async()=> (await (await call(env,publicHost,'/api/chat')).json() as {faqs:{id:string}[]}).faqs;
  assert.ok(!(await faqList()).some(f=>f.id===faq.id));
  assert.equal((await call(env,adminHost,'/api/admin/chat/faqs/'+faq.id,'PUT',{question:'سؤال جدید',answer:'پاسخ ویرایش',sortOrder:1,enabled:true},adminCookies)).status,200);
  assert.ok((await faqList()).some(f=>f.id===faq.id));
  assert.equal((await call(env,adminHost,'/api/admin/chat/faqs/'+faq.id,'DELETE',undefined,adminCookies)).status,200);
  assert.ok(!(await faqList()).some(f=>f.id===faq.id));
});

test('agents can archive customers and change follow-up result only for their own records', async t=>{
  const {db,env}=fixture();t.after(()=>db.close());
  const host='agent.sepantamelk.com';
  const registerA=await call(env,host,'/api/auth/consultant/register','POST',account);
  assert.equal(registerA.status,201,await registerA.clone().text());
  const a=registerA.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const registerB=await call(env,host,'/api/auth/consultant/register','POST',{...account,username:'other-agent',email:'other@example.invalid',phone:'09120001235'});
  assert.equal(registerB.status,201);
  const b=registerB.headers.getSetCookie().map(c=>c.split(';')[0]).join('; ');
  const customer=await call(env,host,'/api/consultant/customers','POST',{fullName:'مشتری آزمایشی',phone:'09120000888',requirements:{description:'خرید آپارتمان'}},a);
  assert.equal(customer.status,201);
  const id=(await customer.json() as {customer:{id:string}}).customer.id;
  const path='/api/consultant/customers/'+id;
  const note=await call(env,host,path+'/activities','POST',{type:'call',note:'تماس نخست',status:'pending'},a);
  assert.equal(note.status,201,await note.clone().text());
  const noteId=(await note.json() as {activity:{id:string}}).activity.id;
  assert.equal((await call(env,host,path+'/activities/'+noteId+'/status','PATCH',{status:'approved'},b)).status,404);
  assert.equal((await call(env,host,path+'/status','PATCH',{status:'archived'},b)).status,404);
  assert.equal((await call(env,host,path+'/activities/'+noteId+'/status','PATCH',{status:'approved'},a)).status,200);
  assert.equal((await call(env,host,path+'/status','PATCH',{status:'archived'},a)).status,200);
  const own=await (await call(env,host,path+'/activities','GET',undefined,a)).json() as {activities:{status:string;note:string}[]};
  assert.equal(own.activities[0].status,'approved');
  assert.equal(own.activities[0].note,'تماس نخست');
  assert.equal(db.prepare('SELECT status FROM customers WHERE id=?').get(id)?.status,'archived');
  const other=await (await call(env,host,path+'/activities','GET',undefined,b)).json() as {activities:unknown[]};
  assert.equal(other.activities.length,0);
  assert.equal((await call(env,host,path+'/status','PATCH',{status:'active'},a)).status,200);
  assert.equal(db.prepare('SELECT status FROM customers WHERE id=?').get(id)?.status,'active');
});
