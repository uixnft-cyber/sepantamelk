-- Sepanta Real Estate (املاک سپنتا) - Cloudflare D1 Relational Schema
-- Compatible with Cloudflare D1 (SQLite engine)

CREATE TABLE IF NOT EXISTS app_config (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS consultants (
  id TEXT PRIMARY KEY,
  full_name TEXT NOT NULL,
  phone TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  specialty TEXT NOT NULL,
  license_code TEXT,
  password_hash TEXT,
  status TEXT NOT NULL CHECK (status IN ('active', 'suspended')) DEFAULT 'active',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_consultants_status ON consultants (status);

CREATE TABLE IF NOT EXISTS properties (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('sale', 'rent', 'land', 'other')),
  property_type TEXT NOT NULL,
  city TEXT NOT NULL,
  neighborhood TEXT NOT NULL,
  address TEXT NOT NULL DEFAULT '',
  price INTEGER NOT NULL DEFAULT 0,
  deposit INTEGER,
  monthly_rent INTEGER,
  area INTEGER NOT NULL,
  rooms INTEGER NOT NULL DEFAULT 0,
  year_built INTEGER NOT NULL DEFAULT 1403,
  floor TEXT NOT NULL DEFAULT '1',
  total_floors TEXT NOT NULL DEFAULT '5',
  document_type TEXT NOT NULL DEFAULT '',
  orientation TEXT NOT NULL DEFAULT '',
  features_json TEXT NOT NULL DEFAULT '[]',
  description TEXT NOT NULL DEFAULT '',
  images_json TEXT NOT NULL DEFAULT '[]',
  latitude REAL,
  longitude REAL,
  map_url TEXT,
  consultant_id TEXT NOT NULL,
  consultant_name TEXT NOT NULL,
  consultant_phone TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'approved', 'rejected')) DEFAULT 'pending',
  featured INTEGER NOT NULL DEFAULT 0,
  is_new INTEGER NOT NULL DEFAULT 0,
  admin_note TEXT,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_properties_status_category ON properties (status, category);
CREATE INDEX IF NOT EXISTS idx_properties_city ON properties (city);
CREATE INDEX IF NOT EXISTS idx_properties_featured_new ON properties (featured, is_new);
CREATE INDEX IF NOT EXISTS idx_properties_consultant ON properties (consultant_id);
CREATE INDEX IF NOT EXISTS idx_properties_created_at ON properties (created_at DESC);

CREATE TABLE IF NOT EXISTS inquiries (
  id TEXT PRIMARY KEY,
  property_id TEXT,
  property_title TEXT,
  property_code TEXT,
  visitor_name TEXT NOT NULL,
  visitor_phone TEXT NOT NULL,
  preferred_time TEXT NOT NULL,
  message TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL CHECK (status IN ('pending', 'contacted')) DEFAULT 'pending',
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inquiries_status_created ON inquiries (status, created_at DESC);

CREATE TABLE IF NOT EXISTS media_assets (
  id TEXT PRIMARY KEY,
  object_key TEXT NOT NULL UNIQUE,
  filename TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  checksum_sha256 TEXT NOT NULL,
  storage_provider TEXT NOT NULL CHECK (storage_provider IN ('cloudflare-r2', 'local-fs')),
  public_url TEXT NOT NULL,
  uploaded_by TEXT NOT NULL,
  uploaded_role TEXT NOT NULL CHECK (uploaded_role IN ('admin', 'consultant')),
  property_id TEXT,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_media_assets_created_at ON media_assets (created_at DESC);
CREATE INDEX IF NOT EXISTS idx_media_assets_provider ON media_assets (storage_provider);
