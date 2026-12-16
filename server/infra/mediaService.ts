import crypto from 'crypto';
import fs from 'fs';
import path from 'path';
import type { Response } from 'express';
import type { DatabaseSchema, MediaAssetRecord } from '../types';
import {
  deleteR2Object,
  getR2Config,
  getR2Object,
  isR2Configured,
  isValidObjectKey,
  putR2Object,
} from './r2Adapter';

export interface DetectedImageSignature {
  mimeType: 'image/jpeg' | 'image/png' | 'image/webp' | 'image/avif';
  ext: 'jpg' | 'png' | 'webp' | 'avif';
}

export function detectImageSignature(buffer: Buffer): DetectedImageSignature | null {
  if (buffer.length < 12) return null;

  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { mimeType: 'image/jpeg', ext: 'jpg' };
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buffer[0] === 0x89 &&
    buffer[1] === 0x50 &&
    buffer[2] === 0x4e &&
    buffer[3] === 0x47 &&
    buffer[4] === 0x0d &&
    buffer[5] === 0x0a &&
    buffer[6] === 0x1a &&
    buffer[7] === 0x0a
  ) {
    return { mimeType: 'image/png', ext: 'png' };
  }

  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { mimeType: 'image/webp', ext: 'webp' };
  }

  // AVIF: ....ftypavif / ftypavis
  if (buffer.subarray(4, 8).toString('ascii') === 'ftyp') {
    const brand = buffer.subarray(8, 12).toString('ascii');
    if (brand === 'avif' || brand === 'avis') {
      return { mimeType: 'image/avif', ext: 'avif' };
    }
  }

  return null;
}

export function sanitizeFilename(raw: unknown, fallbackExt: string): string {
  if (typeof raw !== 'string' || !raw.trim()) {
    return `sepanta_media.${fallbackExt}`;
  }
  const base = path.basename(raw.trim()).replace(/[^\w.\-\u0600-\u06FF]/g, '_');
  return base.slice(0, 80) || `sepanta_media.${fallbackExt}`;
}

function getConfinedLocalPath(uploadsDir: string, objectKey: string): string | null {
  const safeName = path.basename(objectKey);
  if (!safeName || safeName !== objectKey || !isValidObjectKey(safeName)) {
    return null;
  }
  const resolved = path.resolve(uploadsDir, safeName);
  if (!resolved.startsWith(uploadsDir + path.sep)) {
    return null;
  }
  return resolved;
}

export async function storeUploadedImage(params: {
  buffer: Buffer;
  originalFilename?: string;
  uploadedBy: string;
  uploadedRole: 'admin' | 'consultant';
  propertyId?: string;
  uploadsDir: string;
  db: DatabaseSchema;
}): Promise<MediaAssetRecord> {
  const { buffer, originalFilename, uploadedBy, uploadedRole, propertyId, uploadsDir, db } = params;

  const detected = detectImageSignature(buffer);
  if (!detected) {
    throw new Error('امضای باینری فایل معتبر نیست. فقط تصاویر واقعی JPG، PNG، WEBP یا AVIF مجاز هستند.');
  }

  if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
    throw new Error('حجم فایل باید کمتر از ۵ مگابایت باشد.');
  }

  const checksumSha256 = crypto.createHash('sha256').update(buffer).digest('hex');
  const existingAssets = db.mediaAssets || [];
  const duplicate = existingAssets.find((a) => a.checksumSha256 === checksumSha256);
  if (duplicate) {
    return duplicate;
  }

  const objectKey = `sepanta_${crypto.randomUUID()}.${detected.ext}`;
  const cleanName = sanitizeFilename(originalFilename, detected.ext);

  let storageProvider: 'cloudflare-r2' | 'local-fs' = 'local-fs';
  let publicUrl = `/uploads/${objectKey}`;

  if (isR2Configured()) {
    try {
      const r2Result = await putR2Object(objectKey, buffer, detected.mimeType);
      storageProvider = 'cloudflare-r2';
      publicUrl = r2Result.publicUrl;
    } catch (err) {
      console.error('[R2 Upload Fallback -> Local FS]', err instanceof Error ? err.message : err);
    }
  }

  if (storageProvider === 'local-fs') {
    const localPath = getConfinedLocalPath(uploadsDir, objectKey);
    if (!localPath) {
      throw new Error('مسیر ذخیره‌سازی نامعتبر است.');
    }
    fs.writeFileSync(localPath, buffer);
    publicUrl = `/uploads/${objectKey}`;
  }

  const asset: MediaAssetRecord = {
    id: `med_${crypto.randomUUID().slice(0, 8)}`,
    objectKey,
    filename: cleanName,
    mimeType: detected.mimeType,
    sizeBytes: buffer.length,
    checksumSha256,
    storageProvider,
    publicUrl,
    uploadedBy,
    uploadedRole,
    propertyId,
    createdAt: new Date().toISOString(),
  };

  if (!db.mediaAssets) {
    db.mediaAssets = [];
  }
  db.mediaAssets.unshift(asset);
  return asset;
}

export async function serveMediaKey(
  rawKey: string,
  uploadsDir: string,
  res: Response,
): Promise<boolean> {
  const cleanKey = path.basename(rawKey);
  if (!cleanKey || cleanKey !== rawKey || !isValidObjectKey(cleanKey)) {
    return false;
  }

  const localPath = getConfinedLocalPath(uploadsDir, cleanKey);
  if (localPath && fs.existsSync(localPath)) {
    const stat = fs.statSync(localPath);
    if (stat.isFile()) {
      const ext = path.extname(cleanKey).toLowerCase();
      const mimeMap: Record<string, string> = {
        '.jpg': 'image/jpeg',
        '.jpeg': 'image/jpeg',
        '.png': 'image/png',
        '.webp': 'image/webp',
        '.avif': 'image/avif',
      };
      res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Media-Source', 'local-fs');
      fs.createReadStream(localPath).pipe(res);
      return true;
    }
  }

  if (isR2Configured()) {
    const obj = await getR2Object(cleanKey);
    if (obj) {
      res.setHeader('Content-Type', obj.contentType);
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.setHeader('X-Content-Type-Options', 'nosniff');
      res.setHeader('X-Media-Source', 'cloudflare-r2');
      if (obj.etag) {
        res.setHeader('ETag', obj.etag);
      }
      res.send(obj.buffer);
      return true;
    }
  }

  return false;
}

export async function removeMediaAsset(
  asset: MediaAssetRecord,
  uploadsDir: string,
): Promise<void> {
  if (asset.storageProvider === 'cloudflare-r2' || isR2Configured()) {
    await deleteR2Object(asset.objectKey).catch((err) => {
      console.error('[R2 Delete Warning]', err instanceof Error ? err.message : err);
    });
  }

  const localPath = getConfinedLocalPath(uploadsDir, asset.objectKey);
  if (localPath && fs.existsSync(localPath)) {
    fs.unlinkSync(localPath);
  }
}

export async function syncLocalMediaToR2(
  db: DatabaseSchema,
  uploadsDir: string,
): Promise<{ migrated: number; skipped: number; failed: number }> {
  if (!isR2Configured()) {
    throw new Error('متغیرهای محیطی Cloudflare R2 تنظیم نشده‌اند.');
  }

  const cfg = getR2Config()!;
  let migrated = 0;
  let skipped = 0;
  let failed = 0;

  if (!db.mediaAssets) {
    db.mediaAssets = [];
  }

  // Register any untracked local upload files first
  if (fs.existsSync(uploadsDir)) {
    const files = fs.readdirSync(uploadsDir);
    for (const file of files) {
      if (!isValidObjectKey(file)) continue;
      const alreadyTracked = db.mediaAssets.some((a) => a.objectKey === file);
      if (!alreadyTracked) {
        const localPath = getConfinedLocalPath(uploadsDir, file);
        if (!localPath || !fs.statSync(localPath).isFile()) continue;
        const buf = fs.readFileSync(localPath);
        const sig = detectImageSignature(buf);
        if (!sig) continue;
        const sha = crypto.createHash('sha256').update(buf).digest('hex');
        db.mediaAssets.push({
          id: `med_${crypto.randomUUID().slice(0, 8)}`,
          objectKey: file,
          filename: file,
          mimeType: sig.mimeType,
          sizeBytes: buf.length,
          checksumSha256: sha,
          storageProvider: 'local-fs',
          publicUrl: `/uploads/${file}`,
          uploadedBy: 'admin',
          uploadedRole: 'admin',
          createdAt: new Date().toISOString(),
        });
      }
    }
  }

  for (const asset of db.mediaAssets) {
    if (asset.storageProvider === 'cloudflare-r2') {
      skipped += 1;
      continue;
    }

    const localPath = getConfinedLocalPath(uploadsDir, asset.objectKey);
    if (!localPath || !fs.existsSync(localPath)) {
      failed += 1;
      continue;
    }

    try {
      const buffer = fs.readFileSync(localPath);
      const uploaded = await putR2Object(asset.objectKey, buffer, asset.mimeType);
      const oldUrl = asset.publicUrl;
      asset.storageProvider = 'cloudflare-r2';
      asset.publicUrl = cfg.publicUrl ? uploaded.publicUrl : `/api/v1/media/file/${asset.objectKey}`;

      // Update referencing property image URLs seamlessly
      for (const prop of db.properties) {
        prop.images = prop.images.map((img) => (img === oldUrl ? asset.publicUrl : img));
      }
      migrated += 1;
    } catch {
      failed += 1;
    }
  }

  return { migrated, skipped, failed };
}

export function scanUntrackedUploads(db: DatabaseSchema, uploadsDir: string): MediaAssetRecord[] {
  const existing = db.mediaAssets ? [...db.mediaAssets] : [];
  if (!fs.existsSync(uploadsDir)) return existing;

  const files = fs.readdirSync(uploadsDir);
  let changed = false;

  for (const file of files) {
    if (!isValidObjectKey(file)) continue;
    if (existing.some((a) => a.objectKey === file)) continue;

    const fullPath = getConfinedLocalPath(uploadsDir, file);
    if (!fullPath || !fs.statSync(fullPath).isFile()) continue;

    const buf = fs.readFileSync(fullPath);
    const sig = detectImageSignature(buf);
    if (!sig) continue;

    existing.push({
      id: `med_${crypto.randomUUID().slice(0, 8)}`,
      objectKey: file,
      filename: file,
      mimeType: sig.mimeType,
      sizeBytes: buf.length,
      checksumSha256: crypto.createHash('sha256').update(buf).digest('hex'),
      storageProvider: 'local-fs',
      publicUrl: `/uploads/${file}`,
      uploadedBy: 'admin',
      uploadedRole: 'admin',
      createdAt: fs.statSync(fullPath).mtime.toISOString(),
    });
    changed = true;
  }

  if (changed) {
    db.mediaAssets = existing;
  }
  return existing;
}
