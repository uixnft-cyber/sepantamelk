ALTER TABLE consultants ADD COLUMN username TEXT;
ALTER TABLE consultants ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
CREATE UNIQUE INDEX IF NOT EXISTS idx_consultants_username ON consultants (username)
  WHERE username IS NOT NULL;

ALTER TABLE media_assets ADD COLUMN visibility TEXT NOT NULL DEFAULT 'public';
ALTER TABLE media_assets ADD COLUMN owner_id TEXT;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  email TEXT NOT NULL COLLATE NOCASE UNIQUE,
  username TEXT NOT NULL COLLATE NOCASE UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('admin', 'agent')),
  status TEXT NOT NULL CHECK (status IN ('pending', 'active', 'suspended')) DEFAULT 'pending',
  email_verified INTEGER NOT NULL DEFAULT 0,
  totp_secret_encrypted TEXT,
  totp_enabled INTEGER NOT NULL DEFAULT 0,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_users_role_status ON users (role, status);

CREATE TABLE IF NOT EXISTS roles (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS permissions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT ''
);
CREATE TABLE IF NOT EXISTS role_permissions (
  role_id TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_id TEXT NOT NULL REFERENCES permissions(id) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_id)
);

INSERT OR IGNORE INTO roles (id, name, description) VALUES
  ('admin', 'administrator', 'Full administrative access'),
  ('agent', 'agent', 'Access to assigned agent records');
INSERT OR IGNORE INTO permissions (id, name, description) VALUES
  ('manage:users', 'manage:users', 'Manage user accounts and roles'),
  ('manage:properties', 'manage:properties', 'Manage property records'),
  ('manage:crm', 'manage:crm', 'Manage authorized customer records'),
  ('manage:content', 'manage:content', 'Manage published website content'),
  ('manage:media', 'manage:media', 'Manage uploaded media'),
  ('view:audit', 'view:audit', 'View audit records'),
  ('manage:settings', 'manage:settings', 'Manage application settings');
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  SELECT 'admin', id FROM permissions;
INSERT OR IGNORE INTO role_permissions (role_id, permission_id)
  VALUES ('agent', 'manage:properties'), ('agent', 'manage:crm');

CREATE TABLE IF NOT EXISTS agents (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  phone TEXT NOT NULL DEFAULT '',
  specialty TEXT NOT NULL DEFAULT '',
  license_code TEXT,
  permissions_json TEXT NOT NULL DEFAULT '["properties","crm","appointments","transactions","reports","media"]',
  approved_by TEXT,
  approved_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS property_revisions (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  revision_json TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested')),
  review_note TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_property_revisions_property ON property_revisions (property_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_property_revisions_status ON property_revisions (status, created_at DESC);

CREATE TABLE IF NOT EXISTS approval_requests (
  id TEXT PRIMARY KEY,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  revision_id TEXT REFERENCES property_revisions(id) ON DELETE CASCADE,
  submitted_by TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected', 'changes_requested')),
  review_note TEXT,
  created_at TEXT NOT NULL,
  reviewed_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_approval_requests_status ON approval_requests (status, created_at DESC);

CREATE TABLE IF NOT EXISTS property_media (
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE CASCADE,
  media_id TEXT NOT NULL REFERENCES media_assets(id) ON DELETE CASCADE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_private INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (property_id, media_id)
);

CREATE TABLE IF NOT EXISTS customers (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  full_name TEXT NOT NULL,
  email TEXT,
  phone TEXT NOT NULL,
  requirements_json TEXT NOT NULL DEFAULT '{}',
  status TEXT NOT NULL DEFAULT 'active',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customers_agent_updated ON customers (agent_id, updated_at DESC);

CREATE TABLE IF NOT EXISTS customer_activities (
  id TEXT PRIMARY KEY,
  customer_id TEXT NOT NULL REFERENCES customers(id) ON DELETE CASCADE,
  agent_id TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  follow_up_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_customer_activities_follow_up ON customer_activities (agent_id, follow_up_at);

CREATE TABLE IF NOT EXISTS appointments (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  property_id TEXT REFERENCES properties(id) ON DELETE SET NULL,
  starts_at TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'scheduled',
  note TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_appointments_agent_date ON appointments (agent_id, starts_at);

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  agent_id TEXT NOT NULL,
  property_id TEXT NOT NULL REFERENCES properties(id) ON DELETE RESTRICT,
  customer_id TEXT REFERENCES customers(id) ON DELETE SET NULL,
  transaction_type TEXT NOT NULL CHECK (transaction_type IN ('sale', 'rental')),
  amount INTEGER NOT NULL CHECK (amount >= 0),
  status TEXT NOT NULL DEFAULT 'in_progress',
  closed_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_transactions_agent ON transactions (agent_id, created_at DESC);

CREATE TABLE IF NOT EXISTS website_pages (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'published',
  seo_json TEXT NOT NULL DEFAULT '{}',
  updated_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS website_sections (
  id TEXT PRIMARY KEY,
  page_id TEXT NOT NULL REFERENCES website_pages(id) ON DELETE CASCADE,
  section_key TEXT NOT NULL,
  content_json TEXT NOT NULL DEFAULT '{}',
  published_content_json TEXT,
  status TEXT NOT NULL DEFAULT 'published',
  sort_order INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL,
  UNIQUE (page_id, section_key)
);
CREATE TABLE IF NOT EXISTS news_articles (
  id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL DEFAULT '',
  body TEXT NOT NULL DEFAULT '',
  cover_media_id TEXT REFERENCES media_assets(id) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'draft',
  author_id TEXT NOT NULL,
  published_at TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_news_articles_status ON news_articles (status, published_at DESC);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  kind TEXT NOT NULL,
  message TEXT NOT NULL,
  read_at TEXT,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS rate_limits (
  bucket_key TEXT PRIMARY KEY,
  window_started_at INTEGER NOT NULL,
  hits INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS verification_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_verification_tokens_expiry ON verification_tokens (expires_at);

CREATE TABLE IF NOT EXISTS password_reset_tokens (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at TEXT NOT NULL,
  used_at TEXT,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_password_reset_tokens_expiry ON password_reset_tokens (expires_at);

CREATE TABLE IF NOT EXISTS login_lockouts (
  identifier_key TEXT PRIMARY KEY,
  failed_attempts INTEGER NOT NULL,
  window_started_at INTEGER NOT NULL,
  locked_until INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS application_settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

INSERT OR IGNORE INTO website_pages (id, slug, title, status, seo_json, updated_at)
VALUES
  ('page_home', 'home', 'صفحه اصلی', 'published', '{}', '2026-01-01T00:00:00.000Z'),
  ('page_about', 'about', 'درباره ما', 'published', '{}', '2026-01-01T00:00:00.000Z'),
  ('page_contact', 'contact', 'تماس با ما', 'published', '{}', '2026-01-01T00:00:00.000Z');

INSERT OR IGNORE INTO website_sections
  (id, page_id, section_key, content_json, status, sort_order, updated_at)
VALUES
  ('home_hero', 'page_home', 'hero', '{"kicker":"مرجع تخصصی معاملات و مشاوره املاک سپنتا","title":"انتخاب دقیق ملک با تایید تخصصی در املاک سپنتا","description":"کلیه فایل‌های فروش، رهن و اجاره، زمین و املاک تجاری پس از بررسی کارشناسی و استعلام مدارک، با اطلاعات مستند در اختیار شما قرار می‌گیرد.","image":"/src/assets/images/hero_sepanta_architecture_1797409349009.jpg"}', 'published', 0, '2026-01-01T00:00:00.000Z'),
  ('home_categories', 'page_home', 'categories', '{"visible":true,"title":"دسته‌بندی املاک"}', 'published', 1, '2026-01-01T00:00:00.000Z');

UPDATE website_sections
SET published_content_json = content_json
WHERE status = 'published' AND published_content_json IS NULL;
