interface Statement {
  bind(...values: unknown[]): Statement;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[]; success: boolean }>;
  run(): Promise<{ success: boolean; meta?: { changes?: number } }>;
}
interface ChatDB { prepare(sql: string): Statement; batch?(statements: unknown[]): Promise<unknown[]> }
type ReadBody = (request: Request, maxBytes: number) => Promise<{ value: Record<string, unknown> | null; tooLarge: boolean }>;
type RateLimit = (key: string, hits: number, seconds: number) => Promise<boolean>;

const cookieName = '__Host-sepanta_chat';
const maxMessageLength = 2000;
const publicMessageFields = 'id, sender, body, created_at AS createdAt';
function json(data: unknown, status = 200, headers?: HeadersInit) {
  const h = new Headers(headers);
  h.set('Content-Type', 'application/json; charset=utf-8');
  h.set('Cache-Control', 'no-store');
  return new Response(JSON.stringify(data), { status, headers: h });
}
function error(message: string, status = 400) { return json({ error: message }, status); }
function validText(value: unknown, limit: number) {
  return typeof value === 'string' && value.trim().length > 0 && value.trim().length <= limit ? value.trim() : null;
}
function tokenFrom(request: Request) {
  const token = (request.headers.get('Cookie') || '').split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1);
  return token && /^[a-f0-9]{64}$/.test(token) ? token : null;
}
function tokenHex(bytes: Uint8Array) { return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join(''); }
async function hash(token: string) { return tokenHex(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token)))); }
async function threadFor(db: ChatDB, token: string | null) {
  if (!token) return null;
  return db.prepare('SELECT id FROM live_chat_threads WHERE visitor_token_hash=?').bind(await hash(token)).first<{id: string}>();
}
async function messages(db: ChatDB, id: string) {
  return (await db.prepare(`SELECT * FROM (SELECT ${publicMessageFields} FROM live_chat_messages WHERE thread_id=? ORDER BY id DESC LIMIT 200) ORDER BY id ASC`).bind(id).all()).results;
}
async function visibleFaqs(db: ChatDB, all = false) {
  return (await db.prepare(`SELECT id, question, answer, sort_order AS sortOrder, enabled FROM live_chat_faqs ${all ? '' : 'WHERE enabled=1'} ORDER BY sort_order, id LIMIT 100`).all()).results;
}
async function online(db: ChatDB) {
  return Boolean(await db.prepare('SELECT 1 FROM live_chat_presence WHERE last_seen>? LIMIT 1').bind(Date.now() - 45_000).first());
}

export async function publicChatRoute(request: Request, db: ChatDB, readBody: ReadBody, limit: RateLimit): Promise<Response> {
  const path = new URL(request.url).pathname;
  const token = tokenFrom(request);
  if (path === '/api/chat' && request.method === 'GET') {
    const thread = await threadFor(db, token);
    const [available, faqs, history] = await Promise.all([online(db), visibleFaqs(db), thread ? messages(db, thread.id) : []]);
    return json({ online: available, faqs, messages: history });
  }
  if (path === '/api/chat/messages' && request.method === 'POST') {
    const ip = request.headers.get('CF-Connecting-IP') || 'unknown';
    if (!await limit('live-chat:ip:' + ip, 120, 300)) return error('تعداد پیام‌ها زیاد است؛ کمی بعد تلاش کنید.', 429);
    const { value, tooLarge } = await readBody(request, 12_000);
    if (tooLarge) return error('پیام بیش از حد مجاز است.', 413);
    const body = validText(value?.body, maxMessageLength);
    const clientId = typeof value?.clientId === 'string' && /^[a-f0-9-]{36}$/i.test(value.clientId) ? value.clientId : null;
    if (!body || !clientId) return error('متن پیام معتبر نیست.');
    let thread = await threadFor(db, token);
    const now = new Date().toISOString();
    const headers = new Headers();
    if (!thread) {
      if (!await limit('live-chat:new:' + ip, 30, 600)) return error('تعداد گفتگوهای جدید بیش از حد مجاز است.', 429);
      if (!db.batch) return error('گفتگو موقتاً در دسترس نیست.', 503);
      const secret = tokenHex(crypto.getRandomValues(new Uint8Array(32)));
      thread = { id: crypto.randomUUID() };
      await db.batch([
        db.prepare('INSERT INTO live_chat_threads (id,visitor_token_hash,created_at) VALUES (?,?,?)').bind(thread.id, await hash(secret), now),
        db.prepare("INSERT INTO live_chat_messages(thread_id,sender,body,created_at,client_id) VALUES (?,'visitor',?,?,?)").bind(thread.id, body, now, clientId),
      ]);
      headers.set('Set-Cookie', `${cookieName}=${secret}; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age=2592000`);
    } else {
      if (!await limit('live-chat:thread:' + thread.id, 15, 60)) return error('لطفاً بین ارسال پیام‌ها کمی صبر کنید.', 429);
      await db.prepare("INSERT OR IGNORE INTO live_chat_messages(thread_id,sender,body,created_at,client_id) VALUES (?,'visitor',?,?,?)").bind(thread.id, body, now, clientId).run();
    }
    return json({ messages: await messages(db, thread.id) }, 201, headers);
  }
  return error('مسیر گفتگو یافت نشد.', 404);
}

export async function adminChatRoute(request: Request, db: ChatDB, adminId: string, readBody: ReadBody): Promise<Response> {
  const pathname = new URL(request.url).pathname;
  const method = request.method;
  if (pathname === '/api/admin/chat/sync' && method === 'POST') {
    const { value, tooLarge } = await readBody(request, 1000);
    if (tooLarge || typeof value?.available !== 'boolean') return error('وضعیت نامعتبر است.');
    if (value.available) await db.prepare('INSERT INTO live_chat_presence(admin_id,last_seen) VALUES (?,?) ON CONFLICT(admin_id) DO UPDATE SET last_seen=excluded.last_seen').bind(adminId, Date.now()).run();
    else await db.prepare('DELETE FROM live_chat_presence WHERE admin_id=?').bind(adminId).run();
    const [threads, counts] = await Promise.all([
      db.prepare(`SELECT t.id, m.body AS preview, m.created_at AS updatedAt,
         (SELECT COUNT(*) FROM live_chat_messages u WHERE u.thread_id=t.id AND u.sender='visitor' AND u.read_at IS NULL) AS unread
         FROM live_chat_threads t JOIN live_chat_messages m ON m.id=(SELECT MAX(id) FROM live_chat_messages WHERE thread_id=t.id)
         ORDER BY unread DESC, m.id DESC LIMIT 100`).all(),
      db.prepare("SELECT COUNT(*) AS unread, COALESCE(MAX(id),0) AS latest FROM live_chat_messages WHERE sender='visitor' AND read_at IS NULL").first(),
    ]);
    return json({ threads: threads.results, unread: Number(counts?.unread || 0), latest: Number(counts?.latest || 0) });
  }
  if (pathname === '/api/admin/chat/faqs' && method === 'GET') return json({ faqs: await visibleFaqs(db, true) });
  const faqMatch = pathname.match(/^\/api\/admin\/chat\/faqs(?:\/([a-zA-Z0-9_-]{1,80}))?$/);
  if (faqMatch && (method === 'POST' && !faqMatch[1] || method === 'PUT' && faqMatch[1])) {
    const { value, tooLarge } = await readBody(request, 12000);
    if (tooLarge) return error('متن بیش از حد مجاز است.', 413);
    const question = validText(value?.question, 200);
    const answer = validText(value?.answer, 2000);
    const sortOrder = Number(value?.sortOrder);
    if (!question || !answer || !Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 10000 || typeof value?.enabled !== 'boolean') return error('سؤال، پاسخ یا ترتیب نامعتبر است.');
    const id = faqMatch[1] || crypto.randomUUID();
    if (faqMatch[1]) {
      const result = await db.prepare('UPDATE live_chat_faqs SET question=?,answer=?,sort_order=?,enabled=? WHERE id=?').bind(question, answer, sortOrder, value.enabled ? 1 : 0, id).run();
      if (!result.meta?.changes) return error('سؤال یافت نشد.', 404);
    } else {
      const count = await db.prepare('SELECT COUNT(*) AS count FROM live_chat_faqs').first<{count:number}>();
      if (Number(count?.count || 0) >= 100) return error('حداکثر ۱۰۰ سؤال قابل ثبت است.', 409);
      await db.prepare('INSERT INTO live_chat_faqs(id,question,answer,sort_order,enabled) VALUES (?,?,?,?,?)').bind(id, question, answer, sortOrder, value.enabled ? 1 : 0).run();
    }
    return json({ id }, faqMatch[1] ? 200 : 201);
  }
  if (faqMatch?.[1] && method === 'DELETE') {
    const result = await db.prepare('DELETE FROM live_chat_faqs WHERE id=?').bind(faqMatch[1]).run();
    return result.meta?.changes ? json({ deleted: true }) : error('سؤال یافت نشد.', 404);
  }
  const threadMatch = pathname.match(/^\/api\/admin\/chat\/threads\/([a-f0-9-]{36})(?:\/(reply|read))?$/i);
  if (threadMatch) {
    const [, id, action] = threadMatch;
    if (!await db.prepare('SELECT id FROM live_chat_threads WHERE id=?').bind(id).first()) return error('گفتگو یافت نشد.', 404);
    if (!action && method === 'GET') return json({ messages: await messages(db, id) });
    if (method === 'POST' && action) {
      const { value, tooLarge } = await readBody(request, 12000);
      if (tooLarge) return error('متن بیش از حد مجاز است.', 413);
      if (action === 'reply') {
        const body = validText(value?.body, maxMessageLength);
        const clientId = typeof value?.clientId === 'string' && /^[a-f0-9-]{36}$/i.test(value.clientId) ? value.clientId : null;
        if (!body || !clientId) return error('متن پاسخ معتبر نیست.');
        await db.prepare("INSERT OR IGNORE INTO live_chat_messages(thread_id,sender,body,created_at,client_id) VALUES (?,'admin',?,?,?)").bind(id, body, new Date().toISOString(), clientId).run();
        return json({ messages: await messages(db, id) }, 201);
      }
      const through = Number(value?.through);
      if (!Number.isSafeInteger(through) || through < 1) return error('شناسه پیام نامعتبر است.');
      await db.prepare("UPDATE live_chat_messages SET read_at=? WHERE thread_id=? AND sender='visitor' AND read_at IS NULL AND id<=?").bind(new Date().toISOString(), id, through).run();
      return json({ read: true });
    }
  }
  return error('مسیر گفتگو یافت نشد.', 404);
}
