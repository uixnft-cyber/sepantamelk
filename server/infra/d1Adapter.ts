import type {
  AuditLogRecord,
  ConsultantRecord,
  D1ConnectionReport,
  DatabaseSchema,
  InquiryRecord,
  MediaAssetRecord,
  PropertyRecord,
} from '../types';

interface D1Config {
  accountId: string;
  databaseId: string;
  apiToken: string;
}

interface D1QueryResult<T = Record<string, unknown>> {
  results: T[];
  success: boolean;
  meta?: Record<string, unknown>;
}

const VALID_ID_REGEX = /^[a-zA-Z0-9-]{8,64}$/;

let lastSyncedAt: string | null = null;
let lastSyncError: string | undefined;
let syncInFlight: Promise<void> | null = null;
let pendingDbSnapshot: DatabaseSchema | null = null;

function getD1Config(): D1Config | null {
  const accountId = (process.env.CF_ACCOUNT_ID || '').trim();
  const databaseId = (process.env.CF_D1_DATABASE_ID || '').trim();
  const apiToken = (process.env.CF_API_TOKEN || '').trim();

  if (!accountId || !databaseId || !apiToken) {
    return null;
  }
  if (!VALID_ID_REGEX.test(accountId) || !VALID_ID_REGEX.test(databaseId)) {
    return null;
  }
  return { accountId, databaseId, apiToken };
}

function maskIdentifier(val: string): string {
  if (val.length <= 8) return '****';
  return `${val.slice(0, 4)}...${val.slice(-4)}`;
}

export function isD1Configured(): boolean {
  return getD1Config() !== null;
}

export async function executeD1Query<T = Record<string, unknown>>(
  sql: string,
  params: (string | number | null)[] = [],
): Promise<D1QueryResult<T>> {
  const cfg = getD1Config();
  if (!cfg) {
    throw new Error('پیکربندی Cloudflare D1 در متغیرهای محیطی تنظیم نشده است.');
  }

  const endpoint = `https://api.cloudflare.com/client/v4/accounts/${cfg.accountId}/d1/database/${cfg.databaseId}/query`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ sql, params }),
      signal: controller.signal,
    });

    const data = (await response.json()) as {
      success?: boolean;
      errors?: { message?: string }[];
      result?: D1QueryResult<T>[];
    };

    if (!response.ok || !data.success || !Array.isArray(data.result) || !data.result[0]) {
      const msg = data.errors?.[0]?.message || `HTTP ${response.status}`;
      throw new Error(`D1 API Error: ${msg}`);
    }

    return data.result[0];
  } finally {
    clearTimeout(timeout);
  }
}

const D1_DDL_STATEMENTS: string[] = [
  `CREATE TABLE IF NOT EXISTS app_config (
    key TEXT PRIMARY KEY,
    value TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS consultants (
    id TEXT PRIMARY KEY,
    full_name TEXT NOT NULL,
    phone TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
  username TEXT,
    specialty TEXT NOT NULL,
    license_code TEXT,
    password_hash TEXT,
    status TEXT NOT NULL DEFAULT 'active',
    session_version INTEGER NOT NULL DEFAULT 0,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS properties (
    id TEXT PRIMARY KEY,
    code TEXT NOT NULL UNIQUE,
    title TEXT NOT NULL,
    category TEXT NOT NULL,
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
    status TEXT NOT NULL DEFAULT 'pending',
    featured INTEGER NOT NULL DEFAULT 0,
    is_new INTEGER NOT NULL DEFAULT 0,
    admin_note TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS inquiries (
    id TEXT PRIMARY KEY,
    property_id TEXT,
    property_title TEXT,
    property_code TEXT,
    visitor_name TEXT NOT NULL,
    visitor_phone TEXT NOT NULL,
    preferred_time TEXT NOT NULL,
    message TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'pending',
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS media_assets (
    id TEXT PRIMARY KEY,
    object_key TEXT NOT NULL UNIQUE,
    filename TEXT NOT NULL,
    mime_type TEXT NOT NULL,
    size_bytes INTEGER NOT NULL,
    checksum_sha256 TEXT NOT NULL,
    storage_provider TEXT NOT NULL,
    public_url TEXT NOT NULL,
    uploaded_by TEXT NOT NULL,
    uploaded_role TEXT NOT NULL,
    property_id TEXT,
    created_at TEXT NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS audit_logs (
    id TEXT PRIMARY KEY,
    actor_id TEXT NOT NULL,
    actor_role TEXT NOT NULL CHECK (actor_role IN ('admin', 'consultant', 'anonymous')),
    action TEXT NOT NULL,
    status_code INTEGER NOT NULL,
    request_id TEXT NOT NULL,
    created_at TEXT NOT NULL
  )`,
];

export async function ensureD1Schema(): Promise<void> {
  if (!isD1Configured()) return;
  for (const ddl of D1_DDL_STATEMENTS) {
    await executeD1Query(ddl, []);
  }
}

export async function syncSnapshotToD1(db: DatabaseSchema): Promise<void> {
  if (!isD1Configured()) return;
  await ensureD1Schema();

  const now = new Date().toISOString();
  if (db.adminPasswordHash) {
    await executeD1Query(
      `INSERT INTO app_config (key, value, updated_at) VALUES (?, ?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at`,
      ['admin_password_hash', db.adminPasswordHash, now],
    );
  }

  for (const c of db.consultants) {
    await executeD1Query(
      `INSERT INTO consultants (id, full_name, phone, email, username, specialty, license_code, password_hash, status, session_version, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         full_name = excluded.full_name,
         phone = excluded.phone,
         email = excluded.email,
         username = excluded.username,
         specialty = excluded.specialty,
         license_code = excluded.license_code,
         password_hash = excluded.password_hash,
         status = excluded.status,
         session_version = excluded.session_version`,
      [
        c.id,
        c.fullName,
        c.phone,
        c.email,
        c.username ?? null,
        c.specialty,
        c.licenseCode ?? null,
        c.passwordHash ?? null,
        c.status,
        c.sessionVersion || 0,
        c.createdAt,
      ],
    );
  }

  for (const p of db.properties) {
    await executeD1Query(
      `INSERT INTO properties (
        id, code, title, category, property_type, city, neighborhood, address,
        price, deposit, monthly_rent, area, rooms, year_built, floor, total_floors,
        document_type, orientation, features_json, description, images_json,
        latitude, longitude, map_url, consultant_id, consultant_name, consultant_phone,
        status, featured, is_new, admin_note, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        code = excluded.code,
        title = excluded.title,
        category = excluded.category,
        property_type = excluded.property_type,
        city = excluded.city,
        neighborhood = excluded.neighborhood,
        address = excluded.address,
        price = excluded.price,
        deposit = excluded.deposit,
        monthly_rent = excluded.monthly_rent,
        area = excluded.area,
        rooms = excluded.rooms,
        year_built = excluded.year_built,
        floor = excluded.floor,
        total_floors = excluded.total_floors,
        document_type = excluded.document_type,
        orientation = excluded.orientation,
        features_json = excluded.features_json,
        description = excluded.description,
        images_json = excluded.images_json,
        latitude = excluded.latitude,
        longitude = excluded.longitude,
        map_url = excluded.map_url,
        consultant_name = excluded.consultant_name,
        consultant_phone = excluded.consultant_phone,
        status = excluded.status,
        featured = excluded.featured,
        is_new = excluded.is_new,
        admin_note = excluded.admin_note,
        updated_at = excluded.updated_at`,
      [
        p.id,
        p.code,
        p.title,
        p.category,
        p.propertyType,
        p.city,
        p.neighborhood,
        p.address,
        p.price,
        p.deposit ?? null,
        p.monthlyRent ?? null,
        p.area,
        p.rooms,
        p.yearBuilt,
        p.floor,
        p.totalFloors,
        p.documentType,
        p.orientation,
        JSON.stringify(p.features || []),
        p.description,
        JSON.stringify(p.images || []),
        p.latitude ?? null,
        p.longitude ?? null,
        p.mapUrl ?? null,
        p.consultantId,
        p.consultantName,
        p.consultantPhone,
        p.status,
        p.featured ? 1 : 0,
        p.isNew ? 1 : 0,
        p.adminNote ?? null,
        p.createdAt,
        p.updatedAt,
      ],
    );
  }

  for (const inq of db.inquiries) {
    await executeD1Query(
      `INSERT INTO inquiries (id, property_id, property_title, property_code, visitor_name, visitor_phone, preferred_time, message, status, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = excluded.status`,
      [
        inq.id,
        inq.propertyId ?? null,
        inq.propertyTitle ?? null,
        inq.propertyCode ?? null,
        inq.visitorName,
        inq.visitorPhone,
        inq.preferredTime,
        inq.message,
        inq.status,
        inq.createdAt,
      ],
    );
  }

  for (const asset of db.mediaAssets || []) {
    await executeD1Query(
      `INSERT INTO media_assets (id, object_key, filename, mime_type, size_bytes, checksum_sha256, storage_provider, public_url, uploaded_by, uploaded_role, property_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET
         storage_provider = excluded.storage_provider,
         public_url = excluded.public_url`,
      [
        asset.id,
        asset.objectKey,
        asset.filename,
        asset.mimeType,
        asset.sizeBytes,
        asset.checksumSha256,
        asset.storageProvider,
        asset.publicUrl,
        asset.uploadedBy,
        asset.uploadedRole,
        asset.propertyId ?? null,
        asset.createdAt,
      ],
    );
  }

  for (const log of db.auditLogs || []) {
    await executeD1Query(
      `INSERT INTO audit_logs (id, actor_id, actor_role, action, status_code, request_id, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)
       ON CONFLICT(id) DO NOTHING`,
      [log.id, log.actorId, log.actorRole, log.action, log.statusCode, log.requestId, log.createdAt],
    );
  }

  lastSyncedAt = new Date().toISOString();
  lastSyncError = undefined;
}

export function scheduleD1Sync(db: DatabaseSchema): void {
  if (!isD1Configured()) return;
  pendingDbSnapshot = JSON.parse(JSON.stringify(db)) as DatabaseSchema;
  if (syncInFlight) return;

  syncInFlight = (async () => {
    while (pendingDbSnapshot) {
      const nextSnapshot = pendingDbSnapshot;
      pendingDbSnapshot = null;
      try {
        await syncSnapshotToD1(nextSnapshot);
      } catch (err) {
        lastSyncError = err instanceof Error ? err.message : 'خطا در همگام‌سازی D1';
        console.error('[Cloudflare D1 Sync Error]', lastSyncError);
      }
    }
  })().finally(() => {
    syncInFlight = null;
  });
}

export async function hydrateFromD1(): Promise<DatabaseSchema | null> {
  if (!isD1Configured()) return null;
  await ensureD1Schema();

  const propsRes = await executeD1Query<Record<string, unknown>>(
    `SELECT * FROM properties ORDER BY created_at DESC`,
  );
  if (propsRes.results.length === 0) {
    return null;
  }

  const [configRes, consultantsRes, inquiriesRes, mediaRes, auditRes] = await Promise.all([
    executeD1Query<{ key: string; value: string }>(
      `SELECT key, value FROM app_config WHERE key = ?`,
      ['admin_password_hash'],
    ),
    executeD1Query<Record<string, unknown>>(`SELECT * FROM consultants ORDER BY created_at DESC`),
    executeD1Query<Record<string, unknown>>(`SELECT * FROM inquiries ORDER BY created_at DESC`),
    executeD1Query<Record<string, unknown>>(`SELECT * FROM media_assets ORDER BY created_at DESC`),
    executeD1Query<Record<string, unknown>>(
      `SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT 1000`,
    ),
  ]);

  const adminPasswordHash = configRes.results[0]?.value ?? null;

  const consultants: ConsultantRecord[] = consultantsRes.results.map((r) => ({
    id: String(r.id),
    fullName: String(r.full_name),
    phone: String(r.phone),
    email: String(r.email),
    username: r.username ? String(r.username) : undefined,
    specialty: String(r.specialty),
    licenseCode: r.license_code ? String(r.license_code) : undefined,
    passwordHash: r.password_hash ? String(r.password_hash) : undefined,
    status: r.status === 'suspended' ? 'suspended' : r.status === 'pending' ? 'pending' : 'active',
    sessionVersion: Number(r.session_version || 0),
    createdAt: String(r.created_at),
  }));

  const properties: PropertyRecord[] = propsRes.results.map((r) => ({
    id: String(r.id),
    code: String(r.code),
    title: String(r.title),
    category: (r.category as PropertyRecord['category']) || 'sale',
    propertyType: String(r.property_type),
    city: String(r.city),
    neighborhood: String(r.neighborhood),
    address: String(r.address || ''),
    price: Number(r.price || 0),
    deposit: r.deposit != null ? Number(r.deposit) : undefined,
    monthlyRent: r.monthly_rent != null ? Number(r.monthly_rent) : undefined,
    area: Number(r.area || 0),
    rooms: Number(r.rooms || 0),
    yearBuilt: Number(r.year_built || 1403),
    floor: String(r.floor || '1'),
    totalFloors: String(r.total_floors || '5'),
    documentType: String(r.document_type || ''),
    orientation: String(r.orientation || ''),
    features: JSON.parse(String(r.features_json || '[]')) as string[],
    description: String(r.description || ''),
    images: JSON.parse(String(r.images_json || '[]')) as string[],
    latitude: r.latitude != null ? Number(r.latitude) : undefined,
    longitude: r.longitude != null ? Number(r.longitude) : undefined,
    mapUrl: r.map_url ? String(r.map_url) : undefined,
    consultantId: String(r.consultant_id),
    consultantName: String(r.consultant_name),
    consultantPhone: String(r.consultant_phone),
    status: (r.status as PropertyRecord['status']) || 'pending',
    featured: Boolean(r.featured),
    isNew: Boolean(r.is_new),
    adminNote: r.admin_note ? String(r.admin_note) : undefined,
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));

  const inquiries: InquiryRecord[] = inquiriesRes.results.map((r) => ({
    id: String(r.id),
    propertyId: r.property_id ? String(r.property_id) : undefined,
    propertyTitle: r.property_title ? String(r.property_title) : undefined,
    propertyCode: r.property_code ? String(r.property_code) : undefined,
    visitorName: String(r.visitor_name),
    visitorPhone: String(r.visitor_phone),
    preferredTime: String(r.preferred_time),
    message: String(r.message || ''),
    status: r.status === 'contacted' ? 'contacted' : 'pending',
    createdAt: String(r.created_at),
  }));

  const mediaAssets: MediaAssetRecord[] = mediaRes.results.map((r) => ({
    id: String(r.id),
    objectKey: String(r.object_key),
    filename: String(r.filename),
    mimeType: String(r.mime_type),
    sizeBytes: Number(r.size_bytes || 0),
    checksumSha256: String(r.checksum_sha256 || ''),
    storageProvider: r.storage_provider === 'cloudflare-r2' ? 'cloudflare-r2' : 'local-fs',
    publicUrl: String(r.public_url),
    uploadedBy: String(r.uploaded_by),
    uploadedRole: r.uploaded_role === 'admin' ? 'admin' : 'consultant',
    propertyId: r.property_id ? String(r.property_id) : undefined,
    createdAt: String(r.created_at),
  }));

  const auditLogs: AuditLogRecord[] = auditRes.results.map((r) => ({
    id: String(r.id),
    actorId: String(r.actor_id),
    actorRole: r.actor_role === 'admin' || r.actor_role === 'consultant' ? r.actor_role : 'anonymous',
    action: String(r.action),
    statusCode: Number(r.status_code),
    requestId: String(r.request_id),
    createdAt: String(r.created_at),
  }));

  lastSyncedAt = new Date().toISOString();
  return {
    adminPasswordHash,
    consultants,
    properties,
    inquiries,
    mediaAssets,
    auditLogs,
  };
}

export async function testD1Connection(localDb: DatabaseSchema): Promise<D1ConnectionReport> {
  const cfg = getD1Config();
  if (!cfg) {
    return {
      configured: false,
      connected: false,
      driver: 'local-fallback',
      accountIdMasked: null,
      databaseIdMasked: null,
      latencyMs: null,
      lastSyncedAt,
      tableCounts: {
        properties: localDb.properties.length,
        consultants: localDb.consultants.length,
        inquiries: localDb.inquiries.length,
        mediaAssets: localDb.mediaAssets?.length ?? 0,
      },
    };
  }

  const start = Date.now();
  try {
    await ensureD1Schema();
    const [pCnt, cCnt, iCnt, mCnt] = await Promise.all([
      executeD1Query<{ cnt: number }>('SELECT COUNT(*) as cnt FROM properties'),
      executeD1Query<{ cnt: number }>('SELECT COUNT(*) as cnt FROM consultants'),
      executeD1Query<{ cnt: number }>('SELECT COUNT(*) as cnt FROM inquiries'),
      executeD1Query<{ cnt: number }>('SELECT COUNT(*) as cnt FROM media_assets'),
    ]);

    return {
      configured: true,
      connected: true,
      driver: 'cloudflare-d1-http',
      accountIdMasked: maskIdentifier(cfg.accountId),
      databaseIdMasked: maskIdentifier(cfg.databaseId),
      latencyMs: Date.now() - start,
      lastSyncedAt,
      tableCounts: {
        properties: Number(pCnt.results[0]?.cnt ?? 0),
        consultants: Number(cCnt.results[0]?.cnt ?? 0),
        inquiries: Number(iCnt.results[0]?.cnt ?? 0),
        mediaAssets: Number(mCnt.results[0]?.cnt ?? 0),
      },
      error: lastSyncError,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      driver: 'local-fallback',
      accountIdMasked: maskIdentifier(cfg.accountId),
      databaseIdMasked: maskIdentifier(cfg.databaseId),
      latencyMs: Date.now() - start,
      lastSyncedAt,
      error: err instanceof Error ? err.message : 'عدم دسترسی به Cloudflare D1',
    };
  }
}
