import type { Request } from 'express';

export type PropertyCategory = 'sale' | 'rent' | 'land' | 'other';
export type PropertyStatus = 'pending' | 'approved' | 'rejected';
export type ConsultantStatus = 'pending' | 'active' | 'suspended';
export type MediaStorageProvider = 'cloudflare-r2' | 'local-fs';

export interface PropertyRecord {
  id: string;
  code: string;
  title: string;
  category: PropertyCategory;
  propertyType: string;
  city: string;
  neighborhood: string;
  address: string;
  price: number;
  deposit?: number;
  monthlyRent?: number;
  area: number;
  rooms: number;
  yearBuilt: number;
  floor: string;
  totalFloors: string;
  documentType: string;
  orientation: string;
  features: string[];
  description: string;
  images: string[];
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
  consultantId: string;
  consultantName: string;
  consultantPhone: string;
  status: PropertyStatus;
  featured: boolean;
  isNew?: boolean;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultantRecord {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  username?: string;
  specialty: string;
  licenseCode?: string;
  passwordHash?: string;
  status: ConsultantStatus;
  sessionVersion?: number;
  createdAt: string;
}

export interface InquiryRecord {
  id: string;
  propertyId?: string;
  propertyTitle?: string;
  propertyCode?: string;
  visitorName: string;
  visitorPhone: string;
  preferredTime: string;
  message: string;
  status: 'pending' | 'contacted';
  createdAt: string;
}

export interface MediaAssetRecord {
  id: string;
  objectKey: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  storageProvider: MediaStorageProvider;
  publicUrl: string;
  uploadedBy: string;
  uploadedRole: 'admin' | 'consultant';
  propertyId?: string;
  createdAt: string;
}

export interface AuditLogRecord {
  id: string;
  actorId: string;
  actorRole: 'admin' | 'consultant' | 'anonymous';
  action: string;
  statusCode: number;
  requestId: string;
  createdAt: string;
}

export interface DatabaseSchema {
  adminPasswordHash: string | null;
  adminSessionVersion?: number;
  consultants: ConsultantRecord[];
  properties: PropertyRecord[];
  inquiries: InquiryRecord[];
  mediaAssets?: MediaAssetRecord[];
  auditLogs?: AuditLogRecord[];
}

export interface TokenPayload {
  id: string;
  role: 'admin' | 'consultant';
  name: string;
  portal: 'admin' | 'agent';
  exp: number;
  sessionVersion?: number;
}

export interface AuthenticatedRequest extends Request {
  authUser?: TokenPayload;
  requestId?: string;
  portalHost?: 'public' | 'admin' | 'agent' | 'development' | 'unknown';
}

export interface D1ConnectionReport {
  configured: boolean;
  connected: boolean;
  driver: 'cloudflare-d1-http' | 'local-fallback';
  accountIdMasked: string | null;
  databaseIdMasked: string | null;
  latencyMs: number | null;
  lastSyncedAt: string | null;
  tableCounts?: {
    properties: number;
    consultants: number;
    inquiries: number;
    mediaAssets: number;
  };
  error?: string;
}

export interface R2ConnectionReport {
  configured: boolean;
  connected: boolean;
  driver: 'cloudflare-r2-s3' | 'local-fs-fallback';
  bucketName: string | null;
  publicBaseUrl: string | null;
  latencyMs: number | null;
  totalAssets: number;
  totalBytes: number;
  r2AssetsCount: number;
  localAssetsCount: number;
  error?: string;
}
