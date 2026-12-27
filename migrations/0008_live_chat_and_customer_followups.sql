-- Additive only: existing users, customers, listings and media are untouched.
CREATE TABLE IF NOT EXISTS live_chat_threads (
  id TEXT PRIMARY KEY,
  visitor_token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS live_chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  thread_id TEXT NOT NULL REFERENCES live_chat_threads(id) ON DELETE CASCADE,
  sender TEXT NOT NULL CHECK (sender IN ('visitor','admin')),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 2000),
  created_at TEXT NOT NULL,
  read_at TEXT,
  client_id TEXT,
  UNIQUE(thread_id, client_id)
);
CREATE INDEX IF NOT EXISTS idx_live_chat_thread_messages ON live_chat_messages(thread_id,id DESC);
CREATE INDEX IF NOT EXISTS idx_live_chat_unread ON live_chat_messages(sender,read_at,id);
CREATE TABLE IF NOT EXISTS live_chat_presence (
  admin_id TEXT PRIMARY KEY,
  last_seen INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS live_chat_faqs (
  id TEXT PRIMARY KEY,
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK(enabled IN (0,1))
);
INSERT OR IGNORE INTO live_chat_faqs(id,question,answer,sort_order) VALUES
 ('faq_address','آدرس دفتر کجاست؟','اصفهان، بلوار وحید، خیابان خاقانی، نبش بن‌بست گلنار (۳۹)، ساختمان سپنتا',10),
 ('faq_contact','چطور تماس بگیرم؟','آقای خجسته: ۰۹۱۳۴۶۰۵۴۵۰ و آقای احمدی: ۰۹۱۳۹۷۶۰۱۵۶',20),
 ('faq_listing','چطور ملک خود را معرفی کنم؟','از صفحه تماس با ما درخواست مشاوره و سپردن ملک را ثبت کنید.',30),
 ('faq_partnership','برای مشارکت در ساخت چه کنم؟','در بخش مشارکت و ساخت، فرصت‌ها را ببینید و برای مشاوره با دفتر تماس بگیرید.',40);
CREATE TABLE IF NOT EXISTS customer_activity_followup_states (
  activity_id TEXT PRIMARY KEY REFERENCES customer_activities(id) ON DELETE CASCADE,
  status TEXT NOT NULL CHECK(status IN ('pending','approved','rejected')),
  updated_at TEXT NOT NULL
);
