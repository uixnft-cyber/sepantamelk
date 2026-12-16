import crypto from 'crypto';
import type { DatabaseSchema, R2ConnectionReport } from '../types';

export interface R2Config {
  accountId: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  publicUrl: string | null;
}

const VALID_ACCOUNT_ID = /^[a-zA-Z0-9-]{8,64}$/;
const VALID_BUCKET = /^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/;
const VALID_OBJECT_KEY = /^[a-zA-Z0-9._/-]{1,256}$/;

export function isValidObjectKey(key: string): boolean {
  if (!key || key.includes('..') || key.startsWith('/') || key.endsWith('/')) {
    return false;
  }
  return VALID_OBJECT_KEY.test(key);
}

export function getR2Config(): R2Config | null {
  const accountId = (process.env.R2_ACCOUNT_ID || process.env.CF_ACCOUNT_ID || '').trim();
  const bucket = (process.env.R2_BUCKET || '').trim();
  const accessKeyId = (process.env.R2_ACCESS_KEY_ID || '').trim();
  const secretAccessKey = (process.env.R2_SECRET_ACCESS_KEY || '').trim();
  const rawPublicUrl = (process.env.R2_PUBLIC_URL || '').trim();

  if (!accountId || !bucket || !accessKeyId || !secretAccessKey) {
    return null;
  }
  if (!VALID_ACCOUNT_ID.test(accountId) || !VALID_BUCKET.test(bucket)) {
    return null;
  }

  let publicUrl: string | null = null;
  if (rawPublicUrl) {
    try {
      const parsed = new URL(rawPublicUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        publicUrl = parsed.toString().replace(/\/+$/, '');
      }
    } catch {
      publicUrl = null;
    }
  }

  return {
    accountId,
    bucket,
    accessKeyId,
    secretAccessKey,
    publicUrl,
  };
}

export function isR2Configured(): boolean {
  return getR2Config() !== null;
}

function sha256Hex(data: Buffer | string): string {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmacSha256(key: Buffer | string, data: string): Buffer {
  return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
}

function getSignatureKey(
  secretAccessKey: string,
  dateStamp: string,
  regionName: string,
  serviceName: string,
): Buffer {
  const kDate = hmacSha256(`AWS4${secretAccessKey}`, dateStamp);
  const kRegion = hmacSha256(kDate, regionName);
  const kService = hmacSha256(kRegion, serviceName);
  return hmacSha256(kService, 'aws4_request');
}

function encodeRfc3986Path(pathStr: string): string {
  return pathStr
    .split('/')
    .map((segment) =>
      encodeURIComponent(segment).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`),
    )
    .join('/');
}

async function signedR2Fetch(params: {
  cfg: R2Config;
  method: 'GET' | 'PUT' | 'DELETE' | 'HEAD';
  objectKey?: string;
  queryString?: string;
  body?: Buffer;
  contentType?: string;
}): Promise<Response> {
  const { cfg, method, objectKey, queryString = '', body, contentType } = params;
  const host = `${cfg.accountId}.r2.cloudflarestorage.com`;
  const canonicalUri = objectKey
    ? `/${cfg.bucket}/${encodeRfc3986Path(objectKey)}`
    : `/${cfg.bucket}`;

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex(body ?? Buffer.alloc(0));

  const headerMap: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) {
    headerMap['content-type'] = contentType;
  }

  const sortedHeaderKeys = Object.keys(headerMap).sort();
  const canonicalHeaders = sortedHeaderKeys.map((k) => `${k}:${headerMap[k]}\n`).join('');
  const signedHeaders = sortedHeaderKeys.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
    queryString,
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    credentialScope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(cfg.secretAccessKey, dateStamp, 'auto', 's3');
  const signature = hmacSha256(signingKey, stringToSign).toString('hex');
  const authorization = `AWS4-HMAC-SHA256 Credential=${cfg.accessKeyId}/${credentialScope}, SignedHeaders=${signedHeaders}, Signature=${signature}`;

  const url = `https://${host}${canonicalUri}${queryString ? `?${queryString}` : ''}`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15_000);

  try {
    const fetchHeaders: Record<string, string> = {
      Authorization: authorization,
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
    };
    if (contentType) {
      fetchHeaders['Content-Type'] = contentType;
    }
    return await fetch(url, {
      method,
      headers: fetchHeaders,
      body: body ? new Uint8Array(body) : undefined,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function putR2Object(
  objectKey: string,
  buffer: Buffer,
  contentType: string,
): Promise<{ publicUrl: string; etag?: string }> {
  const cfg = getR2Config();
  if (!cfg) {
    throw new Error('پیکربندی Cloudflare R2 فعال نیست.');
  }
  if (!isValidObjectKey(objectKey)) {
    throw new Error('کلید فایل R2 نامعتبر است.');
  }

  const response = await signedR2Fetch({
    cfg,
    method: 'PUT',
    objectKey,
    body: buffer,
    contentType,
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(`خطای بارگذاری در R2 (HTTP ${response.status})${errText ? `: ${errText.slice(0, 140)}` : ''}`);
  }

  const etag = response.headers.get('etag') || undefined;
  const publicUrl = cfg.publicUrl
    ? `${cfg.publicUrl}/${encodeRfc3986Path(objectKey)}`
    : `/api/v1/media/file/${encodeRfc3986Path(objectKey)}`;

  return { publicUrl, etag };
}

export async function getR2Object(
  objectKey: string,
): Promise<{ buffer: Buffer; contentType: string; etag?: string } | null> {
  const cfg = getR2Config();
  if (!cfg || !isValidObjectKey(objectKey)) {
    return null;
  }

  const response = await signedR2Fetch({
    cfg,
    method: 'GET',
    objectKey,
  });

  if (response.status === 404) {
    return null;
  }
  if (!response.ok) {
    throw new Error(`خطای خواندن فایل از R2 (HTTP ${response.status})`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return {
    buffer: Buffer.from(arrayBuffer),
    contentType: response.headers.get('content-type') || 'application/octet-stream',
    etag: response.headers.get('etag') || undefined,
  };
}

export async function deleteR2Object(objectKey: string): Promise<void> {
  const cfg = getR2Config();
  if (!cfg || !isValidObjectKey(objectKey)) return;

  const response = await signedR2Fetch({
    cfg,
    method: 'DELETE',
    objectKey,
  });

  if (!response.ok && response.status !== 404) {
    throw new Error(`خطای حذف فایل از R2 (HTTP ${response.status})`);
  }
}

export async function testR2Connection(localDb: DatabaseSchema): Promise<R2ConnectionReport> {
  const cfg = getR2Config();
  const assets = localDb.mediaAssets || [];
  const totalBytes = assets.reduce((sum, a) => sum + (a.sizeBytes || 0), 0);
  const r2AssetsCount = assets.filter((a) => a.storageProvider === 'cloudflare-r2').length;
  const localAssetsCount = assets.filter((a) => a.storageProvider === 'local-fs').length;

  if (!cfg) {
    return {
      configured: false,
      connected: false,
      driver: 'local-fs-fallback',
      bucketName: null,
      publicBaseUrl: null,
      latencyMs: null,
      totalAssets: assets.length,
      totalBytes,
      r2AssetsCount,
      localAssetsCount,
    };
  }

  const start = Date.now();
  try {
    const response = await signedR2Fetch({
      cfg,
      method: 'GET',
      queryString: 'list-type=2&max-keys=1',
    });

    if (!response.ok) {
      return {
        configured: true,
        connected: false,
        driver: 'local-fs-fallback',
        bucketName: cfg.bucket,
        publicBaseUrl: cfg.publicUrl,
        latencyMs: Date.now() - start,
        totalAssets: assets.length,
        totalBytes,
        r2AssetsCount,
        localAssetsCount,
        error: `Cloudflare R2 پاسخ HTTP ${response.status} بازگرداند.`,
      };
    }

    return {
      configured: true,
      connected: true,
      driver: 'cloudflare-r2-s3',
      bucketName: cfg.bucket,
      publicBaseUrl: cfg.publicUrl,
      latencyMs: Date.now() - start,
      totalAssets: assets.length,
      totalBytes,
      r2AssetsCount,
      localAssetsCount,
    };
  } catch (err) {
    return {
      configured: true,
      connected: false,
      driver: 'local-fs-fallback',
      bucketName: cfg.bucket,
      publicBaseUrl: cfg.publicUrl,
      latencyMs: Date.now() - start,
      totalAssets: assets.length,
      totalBytes,
      r2AssetsCount,
      localAssetsCount,
      error: err instanceof Error ? err.message : 'عدم دسترسی به Cloudflare R2',
    };
  }
}
