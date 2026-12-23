import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import http from 'http';
import path from 'path';
import crypto from 'crypto';
import dotenv from 'dotenv';
import type {
  AuthenticatedRequest,
  AuditLogRecord,
  ConsultantRecord,
  DatabaseSchema,
  InquiryRecord,
  PropertyCategory,
  PropertyRecord,
  PropertyStatus,
  TokenPayload,
} from './server/types';
import {
  hydrateFromD1,
  isD1Configured,
  scheduleD1Sync,
  syncSnapshotToD1,
  testD1Connection,
} from './server/infra/d1Adapter';
import {
  getR2Config,
  isR2Configured,
  testR2Connection,
} from './server/infra/r2Adapter';
import {
  classifyPortalHost,
  isPortalRouteAllowed,
  requiredPortalForPath,
  signPortalSession,
  verifyPortalSession,
  type SessionPortal,
} from './server/security/portalAuth';
import {
  removeMediaAsset,
  scanUntrackedUploads,
  serveMediaKey,
  storeUploadedImage,
  syncLocalMediaToR2,
} from './server/infra/mediaService';
import {
  apiCorsPolicy,
  apiErrorHandler,
  attachRequestContext,
  createRateLimiter,
} from './server/middleware/security';

dotenv.config();

const PORT = 3000;
const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
const DB_FILE = path.resolve(DATA_DIR, 'sepanta-db.json');
const UPLOADS_DIR = path.resolve(DATA_DIR, 'uploads');

const DEVELOPMENT_SESSION_SECRET = crypto.randomBytes(32).toString('hex');

function getSessionSecret(): string {
  const secret = (process.env.SESSION_SECRET || '').trim();
  if (secret.length >= 32) return secret;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('SESSION_SECRET must contain at least 32 characters in production.');
  }
  return DEVELOPMENT_SESSION_SECRET;
}

function getSessionCookieName(portal: SessionPortal): string {
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : '';
  return `${prefix}sepanta_${portal}_session`;
}

function getCsrfCookieName(portal: SessionPortal): string {
  const prefix = process.env.NODE_ENV === 'production' ? '__Host-' : '';
  return `${prefix}sepanta_${portal}_csrf`;
}

function readCookie(req: Request, name: string): string | null {
  const cookies = req.headers.cookie?.split(';') ?? [];
  for (const cookie of cookies) {
    const separator = cookie.indexOf('=');
    if (separator < 0 || cookie.slice(0, separator).trim() !== name) continue;
    try {
      return decodeURIComponent(cookie.slice(separator + 1).trim());
    } catch {
      return null;
    }
  }
  return null;
}

function getRequestPortal(req: AuthenticatedRequest): SessionPortal | null {
  if (req.portalHost === 'admin') return 'admin';
  if (req.portalHost === 'agent') return 'agent';
  if (req.portalHost !== 'development') return null;

  const routePortal = requiredPortalForPath(req.path);
  if (routePortal) return routePortal;
  const requestedPortal = req.headers['x-sepanta-portal'];
  return requestedPortal === 'admin' || requestedPortal === 'agent' ? requestedPortal : null;
}

function setPortalSession(
  res: Response,
  portal: SessionPortal,
  sessionToken: string,
): void {
  const secure = process.env.NODE_ENV === 'production';
  const secureAttribute = secure ? '; Secure' : '';
  const sessionCookie = [
    `${getSessionCookieName(portal)}=${encodeURIComponent(sessionToken)}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Strict',
    'Max-Age=86400',
  ].join('; ');
  const csrfToken = crypto.randomBytes(32).toString('hex');
  const csrfCookie = [
    `${getCsrfCookieName(portal)}=${csrfToken}`,
    'Path=/',
    'SameSite=Strict',
    'Max-Age=86400',
  ].join('; ');
  res.append('Set-Cookie', `${sessionCookie}${secureAttribute}`);
  res.append('Set-Cookie', `${csrfCookie}${secureAttribute}`);
}

function clearPortalSession(
  res: Response,
  portal: SessionPortal,
): void {
  const secureAttribute = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  for (const name of [getSessionCookieName(portal), getCsrfCookieName(portal)]) {
    res.append('Set-Cookie', `${name}=; Path=/; Max-Age=0; SameSite=Strict${secureAttribute}`);
  }
}

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}
if (!fs.existsSync(UPLOADS_DIR)) {
  fs.mkdirSync(UPLOADS_DIR, { recursive: true });
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, keyHex] = parts;
  if (!salt || !keyHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const keyBuf = Buffer.from(keyHex, 'hex');
    if (derived.length !== keyBuf.length) return false;
    return crypto.timingSafeEqual(derived, keyBuf);
  } catch {
    return false;
  }
}

function verifyEnvPasscode(input: string, envPasscode: string): boolean {
  const inputDigest = crypto.createHash('sha256').update(input).digest();
  const envDigest = crypto.createHash('sha256').update(envPasscode).digest();
  return crypto.timingSafeEqual(inputDigest, envDigest);
}

function createInitialDb(): DatabaseSchema {
  const now = new Date().toISOString();
  const twoDaysAgo = new Date(Date.now() - 2 * 86400000).toISOString();
  const oneDayAgo = new Date(Date.now() - 86400000).toISOString();

  return {
    adminPasswordHash: null,
    adminSessionVersion: 0,
    consultants: [
      {
        id: 'cons_1',
        fullName: 'امیرحسین فرهادی',
        phone: '09123456789',
        email: 'farhadi@sepanta.example',
        specialty: 'منطقه ۱ و املاک لوکس مسکونی',
        licenseCode: 'SP-1042',
        status: 'active',
        createdAt: twoDaysAgo,
      },
      {
        id: 'cons_2',
        fullName: 'نیلوفر شایان',
        phone: '09129876543',
        email: 'shayan@sepanta.example',
        specialty: 'اجاره ویلا و مستغلات اداری',
        licenseCode: 'SP-1088',
        status: 'active',
        createdAt: twoDaysAgo,
      },
      {
        id: 'cons_3',
        fullName: 'کیوان رادمنش',
        phone: '09125551234',
        email: 'radmanesh@sepanta.example',
        specialty: 'زمین، کلنگی و مشارکت در ساخت',
        licenseCode: 'SP-1105',
        status: 'active',
        createdAt: oneDayAgo,
      },
    ],
    properties: [
      {
        id: 'prop_101',
        code: 'SP-101',
        title: 'پنت‌هاوس ۳۱۰ متری مدرن با دید ابدی شهر در الهیه',
        category: 'sale',
        propertyType: 'پنت‌هاوس',
        city: 'تهران',
        neighborhood: 'الهیه',
        address: 'خیابان فرشته، بن‌بست اختصاصی پلاک ۱۲',
        price: 68500000000,
        area: 310,
        rooms: 4,
        yearBuilt: 1404,
        floor: '۹',
        totalFloors: '۹',
        documentType: 'تک‌برگ شخصی',
        orientation: 'جنوبی - غربی',
        features: [
          'پارکینگ اختصاصی',
          'آسانسور',
          'بالکن / تراس',
          'لابی و سرایداری',
          'استخر و سونا',
          'روف‌گاردن',
          'سیستم هوشمند',
          'سند تک‌برگ',
        ],
        description:
          'واحد پنت‌هاوس کلیدنخورده با طراحی معماری مینیمال، پنجره‌های قدی سرتاسری، متریال سنگ تراورتن و چوب گردو، دارای ۳ پارکینگ سندی و تراس قابل چیدمان ۴۵ متری مشرف به باغ.',
        images: [
          '/src/assets/images/property_penthouse_sale_1797409349449.jpg',
          '/src/assets/images/hero_sepanta_architecture_1797409349009.jpg',
        ],
        consultantId: 'cons_1',
        consultantName: 'امیرحسین فرهادی',
        consultantPhone: '09123456789',
        status: 'approved',
        featured: true,
        isNew: true,
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo,
      },
      {
        id: 'prop_102',
        code: 'SP-102',
        title: 'دوبلکس ۲۴۰ متری حیاط‌دار با پاسیو سبز در نیاوران',
        category: 'sale',
        propertyType: 'دوبلکس',
        city: 'تهران',
        neighborhood: 'نیاوران',
        address: 'یاسر، کوچه سروستان، مجموعه مسکونی سپیدار',
        price: 42000000000,
        area: 240,
        rooms: 3,
        yearBuilt: 1403,
        floor: '۱ و ۲',
        totalFloors: '۵',
        documentType: 'تک‌برگ شخصی',
        orientation: 'جنوبی',
        features: [
          'پارکینگ اختصاصی',
          'آسانسور',
          'انباری',
          'لابی و سرایداری',
          'سیستم هوشمند',
          'سند تک‌برگ',
        ],
        description:
          'واحد دوبلکس با سقف بلند ۶ متری در سالن پذیرایی، باغچه داخلی سرسبز، پله چوبی بلوط و نورگیری کامل از دو جهت شمال و جنوب.',
        images: ['/src/assets/images/property_garden_duplex_1797409350663.jpg'],
        consultantId: 'cons_1',
        consultantName: 'امیرحسین فرهادی',
        consultantPhone: '09123456789',
        status: 'approved',
        featured: true,
        createdAt: twoDaysAgo,
        updatedAt: twoDaysAgo,
      },
      {
        id: 'prop_103',
        code: 'SP-103',
        title: 'ویلای مدرن ۴۵۰ متری با استخر چهارفصل در لواسان',
        category: 'rent',
        propertyType: 'ویلایی',
        city: 'لواسان',
        neighborhood: 'شورکاب',
        address: 'بلوار امام خمینی، خیابان باستی، قطعه ۱۴',
        price: 0,
        deposit: 4500000000,
        monthlyRent: 185000000,
        area: 450,
        rooms: 4,
        yearBuilt: 1402,
        floor: 'دوبلکس مستقل',
        totalFloors: '۲',
        documentType: 'سند رسمی',
        orientation: 'جنوبی',
        features: [
          'پارکینگ اختصاصی',
          'استخر و سونا',
          'نگهبانی ۲۴ ساعته',
          'بالکن / تراس',
          'انشعابات کامل',
        ],
        description:
          'ویلای مستقل با حیاط مشجر، استخر روباز مجهز به سیستم تصفیه و گرمایش چهارفصل، محوطه‌سازی تراورتن و چشم‌انداز باز کوهستان، قابل تبدیل تا رهن کامل.',
        images: ['/src/assets/images/property_villa_rent_1797409349134.jpg'],
        consultantId: 'cons_2',
        consultantName: 'نیلوفر شایان',
        consultantPhone: '09129876543',
        status: 'approved',
        featured: true,
        isNew: true,
        createdAt: oneDayAgo,
        updatedAt: oneDayAgo,
      },
      {
        id: 'prop_104',
        code: 'SP-104',
        title: 'آپارتمان ۱۸۵ متری مبله یا غیرمبله در زعفرانیه',
        category: 'rent',
        propertyType: 'آپارتمان',
        city: 'تهران',
        neighborhood: 'زعفرانیه',
        address: 'خیابان آصف، کوچه سوم، پلاک ۸',
        price: 0,
        deposit: 2500000000,
        monthlyRent: 95000000,
        area: 185,
        rooms: 3,
        yearBuilt: 1401,
        floor: '۵',
        totalFloors: '۷',
        documentType: 'قرارداد رسمی',
        orientation: 'شرقی - جنوبی',
        features: [
          'پارکینگ اختصاصی',
          'آسانسور',
          'انباری',
          'لابی و سرایداری',
          'بالکن / تراس',
        ],
        description:
          'واحد بسیار خوش‌نقشه با آشپزخانه نیمه‌فرنیش برند، لابی مبله با لابی‌من ۲۴ ساعته، دسترسی عالی به خیابان ولیعصر و امکانات رفاهی.',
        images: ['/src/assets/images/hero_sepanta_architecture_1797409349009.jpg'],
        consultantId: 'cons_2',
        consultantName: 'نیلوفر شایان',
        consultantPhone: '09129876543',
        status: 'approved',
        featured: false,
        isNew: true,
        createdAt: oneDayAgo,
        updatedAt: oneDayAgo,
      },
      {
        id: 'prop_105',
        code: 'SP-105',
        title: 'زمین ۲۴۰۰ متری ویلایی با بر ۴۰ متری و کاربری مسکونی',
        category: 'land',
        propertyType: 'زمین مسکونی',
        city: 'کردان',
        neighborhood: 'تهران‌دشت',
        address: 'جاده اصلی تهران‌دشت، بلوار سپهر، قطعه ۷',
        price: 36000000000,
        area: 2400,
        rooms: 0,
        yearBuilt: 1404,
        floor: 'همکف',
        totalFloors: '۱',
        documentType: 'تک‌برگ شش‌دانگ',
        orientation: 'شمالی - جنوبی (دو بر)',
        features: ['سند تک‌برگ', 'بر اصلی / دو کله', 'انشعابات کامل', 'نگهبانی ۲۴ ساعته'],
        description:
          'قطعه زمین مستطیل‌شکل بدون قناصی با چشم‌انداز ابدی دشت و کوهستان، دارای انشعابات آب، برق و گاز سر ملک و جواز ساخت آماده.',
        images: ['/src/assets/images/property_land_parcel_1797409350310.jpg'],
        consultantId: 'cons_3',
        consultantName: 'کیوان رادمنش',
        consultantPhone: '09125551234',
        status: 'approved',
        featured: true,
        createdAt: oneDayAgo,
        updatedAt: oneDayAgo,
      },
      {
        id: 'prop_106',
        code: 'SP-106',
        title: 'ساختمان اداری و نمایشگاه تجاری ۴۲۰ متری در جردن',
        category: 'other',
        propertyType: 'دفتر کار و اداری',
        city: 'تهران',
        neighborhood: 'جردن (بلوار ناهید)',
        address: 'بلوار ناهید شرقی، برج تجاری سپنتا، طبقه دوم',
        price: 58000000000,
        area: 420,
        rooms: 6,
        yearBuilt: 1403,
        floor: '۲',
        totalFloors: '۱۲',
        documentType: 'سند رسمی اداری',
        orientation: 'شمالی',
        features: [
          'پارکینگ اختصاصی',
          'آسانسور',
          'لابی و سرایداری',
          'سیستم هوشمند',
          'سند تک‌برگ',
          'نگهبانی ۲۴ ساعته',
        ],
        description:
          'فضای فلت اداری و تجاری با پارتیشن‌بندی شیشه‌ای دوجداره، ۶ اتاق مدیریت و کنفرانس، ۴ پارکینگ سندی و زیرساخت فیبر نوری اختصاصی.',
        images: ['/src/assets/images/property_commercial_office_1797409350017.jpg'],
        consultantId: 'cons_1',
        consultantName: 'امیرحسین فرهادی',
        consultantPhone: '09123456789',
        status: 'approved',
        featured: true,
        createdAt: oneDayAgo,
        updatedAt: oneDayAgo,
      },
      {
        id: 'prop_107',
        code: 'SP-107',
        title: 'زمین کلنگی ۶۸۰ متری با جواز ۵ طبقه در سعادت‌آباد',
        category: 'land',
        propertyType: 'زمین کلنگی و مشارکت',
        city: 'تهران',
        neighborhood: 'سعادت‌آباد',
        address: 'میدان کاج، خیابان سرو شرقی، کوچه نهم',
        price: 115000000000,
        area: 680,
        rooms: 0,
        yearBuilt: 1375,
        floor: 'کلنگی',
        totalFloors: '۲',
        documentType: 'تک‌برگ شخصی',
        orientation: 'جنوبی',
        features: ['سند تک‌برگ', 'بر اصلی / دو کله'],
        description:
          'ملک کلنگی دو بر با پهنه R122، عرض گذر ۱۶ متری و موقعیت بی‌نظیر برای ساخت برج‌باغ لوکس یا مشارکت در ساخت.',
        images: ['/src/assets/images/property_land_parcel_1797409350310.jpg'],
        consultantId: 'cons_3',
        consultantName: 'کیوان رادمنش',
        consultantPhone: '09125551234',
        status: 'pending',
        featured: false,
        createdAt: now,
        updatedAt: now,
      },
      {
        id: 'prop_108',
        code: 'SP-108',
        title: 'آپارتمان ۱۶۰ متری نوساز در قیطریه پارک',
        category: 'sale',
        propertyType: 'آپارتمان',
        city: 'تهران',
        neighborhood: 'قیطریه',
        address: 'خیابان خراسانی، روبروی پارک قیطریه',
        price: 29800000000,
        area: 160,
        rooms: 3,
        yearBuilt: 1404,
        floor: '۴',
        totalFloors: '۶',
        documentType: 'تک‌برگ شخصی',
        orientation: 'شرقی',
        features: ['پارکینگ اختصاصی', 'آسانسور', 'انباری', 'بالکن / تراس', 'سند تک‌برگ'],
        description:
          'نوساز کلیدنخورده با دسترسی پیاده به پارک قیطریه، سالن پرده‌خور با نورگیر مستقیم و مشاعات سنگ اسلب.',
        images: ['/src/assets/images/property_penthouse_sale_1797409349449.jpg'],
        consultantId: 'cons_2',
        consultantName: 'نیلوفر شایان',
        consultantPhone: '09129876543',
        status: 'pending',
        featured: false,
        isNew: true,
        createdAt: now,
        updatedAt: now,
      },
    ],
    inquiries: [
      {
        id: 'inq_1',
        propertyId: 'prop_101',
        propertyTitle: 'پنت‌هاوس ۳۱۰ متری مدرن با دید ابدی شهر در الهیه',
        propertyCode: 'SP-101',
        visitorName: 'دکتر مهران کاظمی',
        visitorPhone: '09121114567',
        preferredTime: 'فردا ساعت ۱۶ تا ۱۸',
        message: 'لطفاً هماهنگی بازدید حضوری برای فردا عصر انجام شود.',
        status: 'pending',
        createdAt: oneDayAgo,
      },
      {
        id: 'inq_2',
        propertyId: 'prop_105',
        propertyTitle: 'زمین ۲۴۰۰ متری ویلایی با بر ۴۰ متری و کاربری مسکونی',
        propertyCode: 'SP-105',
        visitorName: 'مهندس سارا کریمی',
        visitorPhone: '09123338899',
        preferredTime: 'پنج‌شنبه صبح',
        message: 'نیاز به بررسی کاربری و مدارک ثبتی پیش از جلسه حضوری دارم.',
        status: 'contacted',
        createdAt: twoDaysAgo,
      },
    ],
    mediaAssets: [],
    auditLogs: [],
  };
}

function readDb(): DatabaseSchema {
  if (!fs.existsSync(DB_FILE)) {
    const initial = createInitialDb();
    fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
    return initial;
  }
  const raw = fs.readFileSync(DB_FILE, 'utf8');
  const parsed = JSON.parse(raw) as DatabaseSchema;
  if (!Array.isArray(parsed.mediaAssets)) {
    parsed.mediaAssets = [];
  }
  if (!Array.isArray(parsed.auditLogs)) {
    parsed.auditLogs = [];
  }
  return parsed;
}

function writeDb(data: DatabaseSchema, skipD1Schedule = false): void {
  const tempFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tempFile, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tempFile, DB_FILE);
  if (!skipD1Schedule) {
    scheduleD1Sync(data);
  }
}

function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== 'string') return '';
  return val.trim().slice(0, maxLen);
}

function sanitizePositiveNumber(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num) || num < 0) return fallback;
  return Math.round(num);
}

function isValidCategory(cat: unknown): cat is PropertyCategory {
  return cat === 'sale' || cat === 'rent' || cat === 'land' || cat === 'other';
}

function isValidImagePath(url: unknown): url is string {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (
    trimmed.startsWith('/src/assets/images/') ||
    trimmed.startsWith('/uploads/') ||
    trimmed.startsWith('/api/v1/media/file/')
  ) {
    return true;
  }
  const r2Cfg = getR2Config();
  if (r2Cfg?.publicUrl && trimmed.startsWith(`${r2Cfg.publicUrl}/`)) {
    return true;
  }
  return false;
}

function extractAuth(req: AuthenticatedRequest): TokenPayload | null {
  const portal = getRequestPortal(req);
  if (!portal) return null;
  const token = readCookie(req, getSessionCookieName(portal));
  if (!token) return null;
  const user = verifyPortalSession(token, getSessionSecret(), portal);
  if (!user) return null;
  if (user.role === 'admin') {
    const db = readDb();
    if ((db.adminSessionVersion || 0) !== (user.sessionVersion || 0)) return null;
  }
  if (user.role === 'consultant') {
    const consultant = readDb().consultants.find((item) => item.id === user.id);
    if (
      !consultant ||
      !['pending', 'active'].includes(consultant.status) ||
      (consultant.sessionVersion || 0) !== (user.sessionVersion || 0)
    ) return null;
  }
  return user;
}

function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractAuth(req);
  if (!user || user.portal !== getRequestPortal(req)) {
    res.status(401).json({ error: 'لطفاً ابتدا وارد حساب کاربری خود شوید.' });
    return;
  }
  if (user.role === 'consultant' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      readDb().consultants.find(c => c.id === user.id)?.status === 'pending') {
    res.status(403).json({ error: 'حساب در انتظار تایید مدیر است.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireAdmin(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractAuth(req);
  if (!user || user.role !== 'admin' || user.portal !== 'admin') {
    res.status(403).json({ error: 'دسترسی فقط برای مدیر کل مجاز است.' });
    return;
  }
  req.authUser = user;
  next();
}

function requireConsultant(req: AuthenticatedRequest, res: Response, next: NextFunction): void {
  const user = extractAuth(req);
  if (!user || user.role !== 'consultant' || user.portal !== 'agent') {
    res.status(403).json({ error: 'دسترسی فقط برای مشاوران ثبت‌شده مجاز است.' });
    return;
  }
  const db = readDb();
  const consultant = db.consultants.find((c) => c.id === user.id);
  if (!consultant || consultant.status === 'suspended' ||
      (consultant.status === 'pending' && ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method))) {
    res.status(403).json({ error: 'حساب کاربری مشاور غیرفعال شده است.' });
    return;
  }
  req.authUser = user;
  next();
}

function stripConsultantPrivate(c: ConsultantRecord) {
  return {
    id: c.id,
    fullName: c.fullName,
    phone: c.phone,
    email: c.email,
    specialty: c.specialty,
    licenseCode: c.licenseCode,
    status: c.status,
    createdAt: c.createdAt,
  };
}

function sanitizeLocationData(body: Record<string, unknown> | undefined): {
  latitude?: number;
  longitude?: number;
  mapUrl?: string;
} {
  let mapUrl = '';
  const rawUrl = typeof body?.mapUrl === 'string' ? body.mapUrl.trim() : '';
  if (rawUrl) {
    try {
      const parsed = new URL(rawUrl);
      if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
        mapUrl = parsed.toString().slice(0, 500);
      }
    } catch {
      mapUrl = '';
    }
  }

  let lat = typeof body?.latitude === 'number' ? body.latitude : Number(body?.latitude);
  let lng = typeof body?.longitude === 'number' ? body.longitude : Number(body?.longitude);

  const validCoords =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  if (!validCoords && mapUrl) {
    const pinMatch = /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/.exec(mapUrl);
    const atMatch = /@(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(mapUrl);
    const qMatch = /[?&](?:q|query|ll|center)=(-?\d{1,2}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(mapUrl);
    const matched = pinMatch || atMatch || qMatch;
    if (matched) {
      lat = Number(matched[1]);
      lng = Number(matched[2]);
    }
  }

  const finalValid =
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= -90 &&
    lat <= 90 &&
    lng >= -180 &&
    lng <= 180 &&
    !(lat === 0 && lng === 0);

  return {
    latitude: finalValid ? Number(lat.toFixed(6)) : undefined,
    longitude: finalValid ? Number(lng.toFixed(6)) : undefined,
    mapUrl: mapUrl || undefined,
  };
}

function generatePropertyCode(db: DatabaseSchema): string {
  let num = 109 + db.properties.length;
  while (db.properties.some((p) => p.code === `SP-${num}`)) {
    num += 1;
  }
  return `SP-${num}`;
}

async function startServer() {
  // Bootstrap local store + optional Cloudflare D1 hydration on startup
  const bootDb = readDb();
  scanUntrackedUploads(bootDb, UPLOADS_DIR);
  writeDb(bootDb, true);

  if (isD1Configured()) {
    try {
      const hydrated = await hydrateFromD1();
      if (hydrated && hydrated.properties.length > 0) {
        writeDb(hydrated, true);
        console.log(`[Cloudflare D1] Hydrated ${hydrated.properties.length} properties from D1.`);
      } else {
        await syncSnapshotToD1(bootDb);
        console.log('[Cloudflare D1] Initialized schema and synced baseline snapshot.');
      }
    } catch (err) {
      console.error(
        '[Cloudflare D1 Startup Warning]',
        err instanceof Error ? err.message : 'Unable to reach Cloudflare D1; running with local snapshot.',
      );
    }
  }

  const app = express();
  app.set('trust proxy', 1);
  app.use(attachRequestContext);
  app.use((req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const portal = classifyPortalHost(
      req.headers.host || '',
      process.env.NODE_ENV !== 'production',
    );
    req.portalHost = portal;
    if (portal === 'unknown') {
      res.status(421).json({ error: 'This host is not configured for Sepanta Real Estate.' });
      return;
    }
    if (!isPortalRouteAllowed(portal, req.path)) {
      res.status(403).json({ error: 'This portal cannot access the requested endpoint.' });
      return;
    }
    next();
  });
  app.use('/api', apiCorsPolicy);
  app.use('/api', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    if (!['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method)) {
      next();
      return;
    }

    const host = req.headers.host;
    const origin = req.headers.origin;
    if (!host || !origin) {
      res.status(403).json({ error: 'A same-origin request is required.' });
      return;
    }

    try {
      const expectedOrigin = new URL(`${req.secure ? 'https' : 'http'}://${host}`).origin;
      if (new URL(origin).origin !== expectedOrigin) {
        res.status(403).json({ error: 'Cross-origin requests are not allowed.' });
        return;
      }
    } catch {
      res.status(403).json({ error: 'The request origin is invalid.' });
      return;
    }

    const portal = getRequestPortal(req);
    if (portal) {
      const sessionCookie = readCookie(req, getSessionCookieName(portal));
      if (sessionCookie) {
        const csrfCookie = readCookie(req, getCsrfCookieName(portal));
        const csrfHeader = req.headers['x-csrf-token'];
        if (
          !csrfCookie ||
          typeof csrfHeader !== 'string' ||
          csrfCookie.length !== csrfHeader.length ||
          !crypto.timingSafeEqual(Buffer.from(csrfCookie), Buffer.from(csrfHeader))
        ) {
          res.status(403).json({ error: 'The CSRF token is missing or invalid.' });
          return;
        }
      }
    }
    next();
  });
  app.use(express.json({ limit: '10mb' }));
  app.use('/api', (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
    const shouldAudit =
      ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) &&
      (req.path.startsWith('/admin/') ||
        req.path.startsWith('/v1/admin/') ||
        req.path.startsWith('/consultant/') ||
        req.path.startsWith('/auth/'));
    if (shouldAudit) {
      res.once('finish', () => {
        const db = readDb();
        const actor = req.authUser;
        const record: AuditLogRecord = {
          id: `audit_${crypto.randomUUID()}`,
          actorId: actor?.id || 'anonymous',
          actorRole: actor?.role || 'anonymous',
          action: `${req.method} ${req.path}`.slice(0, 200),
          statusCode: res.statusCode,
          requestId: req.requestId || 'unknown',
          createdAt: new Date().toISOString(),
        };
        db.auditLogs = [record, ...(db.auditLogs || [])].slice(0, 1000);
        try {
          writeDb(db);
        } catch (error) {
          console.error(
            `[Audit Log ${record.requestId}]`,
            error instanceof Error ? error.message : 'Unable to persist audit event.',
          );
        }
      });
    }
    next();
  });

  const authRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 35,
    message: 'تعداد تلاش‌های احراز هویت بیش از حد مجاز است. لطفاً چند دقیقه دیگر تلاش کنید.',
  });
  const inquiryRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 25,
    message: 'تعداد درخواست‌های ثبت‌شده بیش از حد مجاز است. لطفاً کمی بعد تلاش کنید.',
  });
  const uploadRateLimiter = createRateLimiter({
    windowMs: 15 * 60 * 1000,
    max: 80,
    message: 'محدودیت نرخ بارگذاری رسانه موقتاً فعال شد.',
  });
  const apiRateLimiter = createRateLimiter({
    windowMs: 60 * 1000,
    max: 300,
    message: 'تعداد درخواست‌های API در دقیقه از حد مجاز عبور کرد.',
  });

  app.use('/api', apiRateLimiter);
  app.use('/api/auth', authRateLimiter);
  app.use('/api/inquiries', inquiryRateLimiter);
  app.use('/api/v1/inquiries', inquiryRateLimiter);
  app.use('/api/upload', uploadRateLimiter);
  app.use('/api/v1/media/upload', uploadRateLimiter);
  app.use('/api/v1/media/binary', uploadRateLimiter);

  // Serve media files seamlessly from local storage or Cloudflare R2
  app.get('/uploads/:key', async (req, res, next) => {
    try {
      const served = await serveMediaKey(req.params.key, UPLOADS_DIR, res);
      if (!served) {
        res.status(404).json({ error: 'فایل تصویر یافت نشد.' });
      }
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/v1/media/file/:key', async (req, res, next) => {
    try {
      const served = await serveMediaKey(req.params.key, UPLOADS_DIR, res);
      if (!served) {
        res.status(404).json({ error: 'فایل رسانه در R2 یا حافظه محلی یافت نشد.' });
      }
    } catch (err) {
      next(err);
    }
  });

  // ---------------- HEALTH & PUBLIC STATS ROUTES ----------------
  const healthHandler = (_req: Request, res: Response) => {
    res.json({
      status: 'ok',
      service: 'sepanta-realestate-api',
      version: 'v1',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
      infrastructure: {
        d1Driver: isD1Configured() ? 'cloudflare-d1-http' : 'local-fallback',
        r2Driver: isR2Configured() ? 'cloudflare-r2-s3' : 'local-fs-fallback',
      },
    });
  };
  app.get('/api/health', healthHandler);
  app.get('/api/v1/health', healthHandler);

  app.get('/api/v1/stats', (_req, res) => {
    const db = readDb();
    const approved = db.properties.filter((p) => p.status === 'approved');
    const byCategory = {
      sale: approved.filter((p) => p.category === 'sale').length,
      rent: approved.filter((p) => p.category === 'rent').length,
      land: approved.filter((p) => p.category === 'land').length,
      other: approved.filter((p) => p.category === 'other').length,
    };
    const cities = Array.from(new Set(approved.map((p) => p.city)));
    res.json({
      totalApproved: approved.length,
      featuredCount: approved.filter((p) => p.featured).length,
      newCount: approved.filter((p) => p.isNew).length,
      byCategory,
      cities,
    });
  });

  // ---------------- AUTH ROUTES ----------------
  app.get('/api/auth/admin/status', (_req, res) => {
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const db = readDb();
    const hasEnv = envPasscode.length > 0;
    const hasHash = Boolean(db.adminPasswordHash);
    res.json({
      configured: hasEnv || hasHash,
      needsSetup: false,
      viaEnv: hasEnv,
    });
  });

  app.post('/api/auth/admin/setup', (req, res) => {
    res.status(403).json({
      error: 'Initial administrator credentials must be provisioned as a server-side secret.',
    });
  });

  app.post('/api/auth/admin/login', (req: AuthenticatedRequest, res) => {
    const password = typeof req.body?.password === 'string' ? req.body.password : '';
    if (!password) {
      res.status(400).json({ error: 'وارد کردن رمز عبور الزامی است.' });
      return;
    }
    const envPasscode = (process.env.ADMIN_PASSCODE || '').trim();
    const db = readDb();

    let valid = false;
    if (envPasscode.length > 0) {
      if (envPasscode.length < 12) {
        res.status(503).json({ error: 'ADMIN_PASSCODE must contain at least 12 characters.' });
        return;
      }
      valid = verifyEnvPasscode(password, envPasscode);
    } else if (db.adminPasswordHash) {
      valid = verifyPassword(password, db.adminPasswordHash);
    } else {
      res.status(503).json({ error: 'Administrator authentication is not configured.' });
      return;
    }

    if (!valid) {
      res.status(401).json({ error: 'رمز عبور مدیر کل نادرست است.' });
      return;
    }

    const portal = 'admin';
    const token = signPortalSession(
      {
        id: 'admin',
        role: 'admin',
        name: 'مدیر کل املاک سپنتا',
        portal,
        sessionVersion: db.adminSessionVersion || 0,
      },
      getSessionSecret(),
    );
    setPortalSession(res, portal, token);
    req.authUser = { id: 'admin', role: 'admin', name: 'مدیر کل املاک سپنتا', portal, exp: Date.now() + 86400000 };
    res.json({ user: { id: 'admin', role: 'admin', name: 'مدیر کل املاک سپنتا' } });
  });

  app.post('/api/auth/consultant/register', (req, res) => {
    const fullName = sanitizeString(req.body?.fullName, 80);
    const phone = sanitizeString(req.body?.phone, 24).replace(/[۰-۹٠-٩]/g, digit => String(digit.charCodeAt(0) % 16)).replace(/[\s-]/g, '');
    const email = sanitizeString(req.body?.email, 120).toLowerCase();
    const username = sanitizeString(req.body?.username, 32);
    const specialty = sanitizeString(req.body?.specialty, 100) || 'مشاور خرید، فروش و اجاره';
    const licenseCode = sanitizeString(req.body?.licenseCode, 30);
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (fullName.length < 3) {
      res.status(400).json({ error: 'نام و نام خانوادگی معتبر وارد کنید.' });
      return;
    }
    if (!/^\+?[0-9]{8,15}$/.test(phone)) {
      res.status(400).json({ error: 'شماره تماس معتبر وارد کنید.' });
      return;
    }
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      res.status(400).json({ error: 'ایمیل معتبر وارد کنید.' });
      return;
    }
    if (!/^[a-zA-Z0-9._-]{3,32}$/.test(username)) {
      res.status(400).json({ error: 'نام کاربری باید ۳ تا ۳۲ نویسه لاتین باشد.' });
      return;
    }
    if (password.length < 12 || password.length > 128) {
      res.status(400).json({ error: 'رمز عبور باید حداقل ۱۲ کاراکتر باشد.' });
      return;
    }

    const db = readDb();
    if (db.consultants.some((c) =>
      c.email.toLowerCase() === email ||
      c.phone.replace(/[\s-]/g, '') === phone ||
      c.username?.toLowerCase() === username.toLowerCase()
    )) {
      res.status(409).json({ error: 'ایمیل، شماره تماس یا نام کاربری پیش‌تر ثبت شده است.' });
      return;
    }

    const newConsultant: ConsultantRecord = {
      id: `cons_${crypto.randomUUID().slice(0, 8)}`,
      fullName,
      phone,
      email,
      username,
      specialty,
      licenseCode: licenseCode || `SP-${Math.floor(1200 + Math.random() * 800)}`,
      passwordHash: hashPassword(password),
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    const portal = 'agent';
    const token = signPortalSession({
      id: newConsultant.id,
      role: 'consultant',
      name: fullName,
      portal,
      sessionVersion: newConsultant.sessionVersion || 0,
    }, getSessionSecret());
    db.consultants.unshift(newConsultant);
    writeDb(db);
    setPortalSession(res, portal, token);
    res.status(201).json({
      user: { id: newConsultant.id, role: 'consultant', name: fullName, email, phone, specialty, status: newConsultant.status },
      pendingApproval: true,
      message: 'درخواست ثبت‌نام شما برای تایید مدیر ارسال شد.',
    });
  });

  app.post('/api/auth/consultant/login', (req: AuthenticatedRequest, res) => {
    const identifier = sanitizeString(req.body?.identifier, 120).toLowerCase();
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!identifier || !password) {
      res.status(400).json({ error: 'ایمیل یا شماره تماس و رمز عبور الزامی است.' });
      return;
    }

    const db = readDb();
    const consultant = db.consultants.find(
      (c) =>
        c.email.toLowerCase() === identifier ||
        c.phone === identifier ||
        c.username?.toLowerCase() === identifier,
    );

    if (!consultant || !consultant.passwordHash || !verifyPassword(password, consultant.passwordHash)) {
      res.status(401).json({ error: 'اطلاعات ورود نادرست است.' });
      return;
    }

    if (consultant.status === 'suspended') {
      res.status(403).json({ error: 'حساب کاربری شما توسط مدیر کل موقتاً غیرفعال شده است.' });
      return;
    }

    const portal = 'agent';
    const token = signPortalSession(
      {
        id: consultant.id,
        role: 'consultant',
        name: consultant.fullName,
        portal,
        sessionVersion: consultant.sessionVersion || 0,
      },
      getSessionSecret(),
    );
    setPortalSession(res, portal, token);
    req.authUser = { id: consultant.id, role: 'consultant', name: consultant.fullName, portal, exp: Date.now() + 86400000 };
    res.json({
      user: {
        id: consultant.id,
        role: 'consultant',
        name: consultant.fullName,
        email: consultant.email,
        phone: consultant.phone,
        specialty: consultant.specialty,
        status: consultant.status,
      },
      pendingApproval: consultant.status === 'pending',
    });
  });

  app.post('/api/auth/logout', (req: AuthenticatedRequest, res: Response) => {
    const portal = getRequestPortal(req);
    if (!portal) {
      res.status(400).json({ error: 'Portal is not specified.' });
      return;
    }
    const user = extractAuth(req);
    if (user?.role === 'admin') {
      const db = readDb();
      db.adminSessionVersion = (db.adminSessionVersion || 0) + 1;
      writeDb(db);
    }
    if (user?.role === 'consultant') {
      const db = readDb();
      const consultant = db.consultants.find((item) => item.id === user.id);
      if (consultant) {
        consultant.sessionVersion = (consultant.sessionVersion || 0) + 1;
        writeDb(db);
      }
    }
    clearPortalSession(res, portal);
    res.json({ loggedOut: true });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
    const authUser = req.authUser!;
    if (authUser.role === 'admin') {
      res.json({
        user: { id: 'admin', role: 'admin', name: 'مدیر کل املاک سپنتا' },
      });
      return;
    }
    const db = readDb();
    const c = db.consultants.find((item) => item.id === authUser.id);
    if (!c || c.status === 'suspended') {
      res.status(403).json({ error: 'حساب مشاور در دسترس نیست.' });
      return;
    }
    res.json({
      user: {
        id: c.id,
        role: 'consultant',
        name: c.fullName,
        email: c.email,
        phone: c.phone,
        specialty: c.specialty,
        status: c.status,
      },
    });
  });

  // ---------------- PUBLIC PROPERTY ROUTES (v1 aliases + standard) ----------------
  const publicPropertiesHandler = (req: Request, res: Response) => {
    const db = readDb();
    const category = typeof req.query.category === 'string' ? req.query.category : '';
    const search = typeof req.query.search === 'string' ? req.query.search.trim().toLowerCase() : '';
    const featured = req.query.featured === 'true';

    let items = db.properties.filter((p) => p.status === 'approved');

    if (isValidCategory(category)) {
      items = items.filter((p) => p.category === category);
    }
    if (featured) {
      items = items.filter((p) => p.featured);
    }
    if (search) {
      items = items.filter(
        (p) =>
          p.title.toLowerCase().includes(search) ||
          p.city.toLowerCase().includes(search) ||
          p.neighborhood.toLowerCase().includes(search) ||
          p.propertyType.toLowerCase().includes(search) ||
          p.code.toLowerCase().includes(search),
      );
    }

    const sanitized = items.map(({ adminNote: _omit, ...rest }) => rest);
    res.json({ properties: sanitized });
  };
  app.get('/api/properties', publicPropertiesHandler);
  app.get('/api/v1/properties', publicPropertiesHandler);

  const publicPropertyByIdHandler = (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const property = db.properties.find((p) => p.id === req.params.id);
    if (!property) {
      res.status(404).json({ error: 'ملک مورد نظر یافت نشد.' });
      return;
    }
    const authUser = extractAuth(req);
    const isPrivileged =
      authUser &&
      (authUser.role === 'admin' ||
        (authUser.role === 'consultant' && property.consultantId === authUser.id));

    if (property.status !== 'approved' && !isPrivileged) {
      res.status(404).json({ error: 'این فایل هنوز منتشر نشده است.' });
      return;
    }

    if (isPrivileged) {
      res.json({ property });
    } else {
      const { adminNote: _omit, ...publicProp } = property;
      res.json({ property: publicProp });
    }
  };
  app.get('/api/properties/:id', publicPropertyByIdHandler);
  app.get('/api/v1/properties/:id', publicPropertyByIdHandler);

  const createInquiryHandler = (req: Request, res: Response) => {
    const visitorName = sanitizeString(req.body?.visitorName, 80);
    const visitorPhone = sanitizeString(req.body?.visitorPhone, 20);
    const preferredTime = sanitizeString(req.body?.preferredTime, 80) || 'تماس در ساعات اداری';
    const message = sanitizeString(req.body?.message, 600);
    const propertyId = sanitizeString(req.body?.propertyId, 40);

    if (visitorName.length < 2) {
      res.status(400).json({ error: 'لطفاً نام خود را وارد کنید.' });
      return;
    }
    if (!/^[0-9+\-\s]{8,20}$/.test(visitorPhone)) {
      res.status(400).json({ error: 'لطفاً شماره تماس معتبر وارد کنید.' });
      return;
    }

    const db = readDb();
    let propertyTitle: string | undefined;
    let propertyCode: string | undefined;

    if (propertyId) {
      const found = db.properties.find((p) => p.id === propertyId && p.status === 'approved');
      if (found) {
        propertyTitle = found.title;
        propertyCode = found.code;
      }
    }

    const inquiry: InquiryRecord = {
      id: `inq_${crypto.randomUUID().slice(0, 8)}`,
      propertyId: propertyId || undefined,
      propertyTitle,
      propertyCode,
      visitorName,
      visitorPhone,
      preferredTime,
      message,
      status: 'pending',
      createdAt: new Date().toISOString(),
    };

    db.inquiries.unshift(inquiry);
    writeDb(db);
    res.status(201).json({ inquiry });
  };
  app.post('/api/inquiries', createInquiryHandler);
  app.post('/api/v1/inquiries', createInquiryHandler);

  // ---------------- PROFESSIONAL MEDIA API (Cloudflare R2 + Magic-Byte Validation) ----------------
  const base64MediaUploadHandler = async (
    req: AuthenticatedRequest,
    res: Response,
    next: NextFunction,
  ) => {
    try {
      const dataUrl = typeof req.body?.dataUrl === 'string' ? req.body.dataUrl : '';
      const match = /^data:(image\/(?:jpeg|jpg|png|webp|avif));base64,([A-Za-z0-9+/=]+)$/.exec(dataUrl);
      if (!match) {
        res.status(400).json({
          error: 'فرمت تصویر مجاز نیست. فقط JPG، PNG، WEBP یا AVIF پذیرفته می‌شود.',
        });
        return;
      }

      const buffer = Buffer.from(match[2], 'base64');
      const db = readDb();
      const asset = await storeUploadedImage({
        buffer,
        originalFilename: typeof req.body?.filename === 'string' ? req.body.filename : undefined,
        uploadedBy: req.authUser!.id,
        uploadedRole: req.authUser!.role,
        propertyId: sanitizeString(req.body?.propertyId, 40) || undefined,
        uploadsDir: UPLOADS_DIR,
        db,
      });

      writeDb(db);
      res.status(201).json({ url: asset.publicUrl, asset });
    } catch (err) {
      if (err instanceof Error && err.message.includes('امضای باینری')) {
        res.status(400).json({ error: err.message });
        return;
      }
      if (err instanceof Error && err.message.includes('حجم فایل')) {
        res.status(400).json({ error: err.message });
        return;
      }
      next(err);
    }
  };

  app.post('/api/upload', requireAuth, base64MediaUploadHandler);
  app.post('/api/v1/media/upload', requireAuth, base64MediaUploadHandler);

  app.put(
    '/api/v1/media/binary',
    requireAuth,
    express.raw({
      type: ['image/jpeg', 'image/png', 'image/webp', 'image/avif'],
      limit: '5mb',
    }),
    async (req: AuthenticatedRequest, res: Response, next: NextFunction) => {
      try {
        if (!Buffer.isBuffer(req.body) || req.body.length === 0) {
          res.status(400).json({ error: 'بدنه باینری تصویر ارسال نشده است.' });
          return;
        }
        const db = readDb();
        const rawFilename =
          typeof req.headers['x-file-name'] === 'string'
            ? decodeURIComponent(req.headers['x-file-name'])
            : undefined;
        const asset = await storeUploadedImage({
          buffer: req.body,
          originalFilename: rawFilename,
          uploadedBy: req.authUser!.id,
          uploadedRole: req.authUser!.role,
          propertyId: sanitizeString(req.query.propertyId, 40) || undefined,
          uploadsDir: UPLOADS_DIR,
          db,
        });
        writeDb(db);
        res.status(201).json({ url: asset.publicUrl, asset });
      } catch (err) {
        if (err instanceof Error && (err.message.includes('امضای باینری') || err.message.includes('حجم فایل'))) {
          res.status(400).json({ error: err.message });
          return;
        }
        next(err);
      }
    },
  );

  app.get('/api/v1/media', requireAuth, (req: AuthenticatedRequest, res: Response) => {
    const db = readDb();
    const assets = scanUntrackedUploads(db, UPLOADS_DIR);
    writeDb(db, true);

    const visible =
      req.authUser!.role === 'admin'
        ? assets
        : assets.filter((a) => a.uploadedBy === req.authUser!.id);

    res.json({
      assets: visible,
      storageMode: isR2Configured() ? 'cloudflare-r2' : 'local-fs',
    });
  });

  app.delete('/api/v1/media/:id', requireAuth, async (req: AuthenticatedRequest, res: Response, next) => {
    try {
      const db = readDb();
      const assets = db.mediaAssets || [];
      const idx = assets.findIndex((a) => a.id === req.params.id);
      if (idx === -1) {
        res.status(404).json({ error: 'فایل رسانه یافت نشد.' });
        return;
      }

      const target = assets[idx];
      if (req.authUser!.role !== 'admin' && target.uploadedBy !== req.authUser!.id) {
        res.status(403).json({ error: 'شما مجاز به حذف این فایل نیستید.' });
        return;
      }

      const inUse = db.properties.some((p) => p.images.includes(target.publicUrl));
      if (inUse && req.query.force !== 'true') {
        res.status(409).json({
          error: 'این تصویر در یک یا چند ملک استفاده شده است. برای حذف قطعی از force=true استفاده کنید.',
        });
        return;
      }

      await removeMediaAsset(target, UPLOADS_DIR);
      assets.splice(idx, 1);
      db.mediaAssets = assets;
      writeDb(db);
      res.json({ deleted: true, id: target.id });
    } catch (err) {
      next(err);
    }
  });

  // ---------------- CONSULTANT ROUTES ----------------
  app.get('/api/consultant/properties', requireConsultant, (req: AuthenticatedRequest, res) => {
    const db = readDb();
    const list = db.properties.filter((p) => p.consultantId === req.authUser!.id);
    res.json({ properties: list });
  });

  app.post('/api/consultant/properties', requireConsultant, (req: AuthenticatedRequest, res) => {
    const db = readDb();
    const consultant = db.consultants.find((c) => c.id === req.authUser!.id);
    if (!consultant) {
      res.status(404).json({ error: 'اطلاعات مشاور یافت نشد.' });
      return;
    }

    const title = sanitizeString(req.body?.title, 140);
    const category = req.body?.category;
    const propertyType = sanitizeString(req.body?.propertyType, 50) || 'آپارتمان';
    const city = sanitizeString(req.body?.city, 50) || 'تهران';
    const neighborhood = sanitizeString(req.body?.neighborhood, 80);
    const address = sanitizeString(req.body?.address, 200);
    const area = sanitizePositiveNumber(req.body?.area, 0);

    if (title.length < 5 || !isValidCategory(category) || !neighborhood || area <= 0) {
      res.status(400).json({
        error: 'عنوان، دسته‌بندی، محله و متراژ معتبر برای ثبت فایل الزامی است.',
      });
      return;
    }

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
    const images = rawImages.filter(isValidImagePath).slice(0, 10);
    if (images.length === 0) {
      const defaultImageMap: Record<PropertyCategory, string> = {
        sale: '/src/assets/images/property_penthouse_sale_1797409349449.jpg',
        rent: '/src/assets/images/property_villa_rent_1797409349134.jpg',
        land: '/src/assets/images/property_land_parcel_1797409350310.jpg',
        other: '/src/assets/images/property_commercial_office_1797409350017.jpg',
      };
      images.push(defaultImageMap[category]);
    }

    const rawFeatures = Array.isArray(req.body?.features) ? req.body.features : [];
    const features = rawFeatures
      .map((f: unknown) => sanitizeString(f, 40))
      .filter(Boolean)
      .slice(0, 12);

    const rawCode = sanitizeString(req.body?.code, 30);
    const finalCode =
      rawCode && !db.properties.some((p) => p.code.toLowerCase() === rawCode.toLowerCase())
        ? rawCode
        : generatePropertyCode(db);

    const locationData = sanitizeLocationData(req.body as Record<string, unknown>);
    const now = new Date().toISOString();
    const newProp: PropertyRecord = {
      id: `prop_${crypto.randomUUID().slice(0, 8)}`,
      code: finalCode,
      title,
      category,
      propertyType,
      city,
      neighborhood,
      address,
      price: category === 'rent' ? 0 : sanitizePositiveNumber(req.body?.price, 0),
      deposit: category === 'rent' ? sanitizePositiveNumber(req.body?.deposit, 0) : undefined,
      monthlyRent: category === 'rent' ? sanitizePositiveNumber(req.body?.monthlyRent, 0) : undefined,
      area,
      rooms: sanitizePositiveNumber(req.body?.rooms, 0),
      yearBuilt: sanitizePositiveNumber(req.body?.yearBuilt, 1403),
      floor: sanitizeString(req.body?.floor, 25) || '۱',
      totalFloors: sanitizeString(req.body?.totalFloors, 25) || '۵',
      documentType: sanitizeString(req.body?.documentType, 40) || 'تک‌برگ شخصی',
      orientation: sanitizeString(req.body?.orientation, 40) || 'جنوبی',
      features,
      description: sanitizeString(req.body?.description, 1500),
      images,
      latitude: locationData.latitude,
      longitude: locationData.longitude,
      mapUrl: locationData.mapUrl,
      consultantId: consultant.id,
      consultantName: consultant.fullName,
      consultantPhone: consultant.phone,
      status: 'pending',
      featured: Boolean(req.body?.featured),
      isNew: Boolean(req.body?.isNew),
      createdAt: now,
      updatedAt: now,
    };

    db.properties.unshift(newProp);
    writeDb(db);
    res.status(201).json({ property: newProp });
  });

  app.put('/api/consultant/properties/:id', requireConsultant, (req: AuthenticatedRequest, res) => {
    const db = readDb();
    const idx = db.properties.findIndex(
      (p) => p.id === req.params.id && p.consultantId === req.authUser!.id,
    );
    if (idx === -1) {
      res.status(404).json({ error: 'فایل مورد نظر یافت نشد یا متعلق به شما نیست.' });
      return;
    }

    const existing = db.properties[idx];
    const category = isValidCategory(req.body?.category) ? req.body.category : existing.category;
    const title = sanitizeString(req.body?.title, 140) || existing.title;
    const neighborhood = sanitizeString(req.body?.neighborhood, 80) || existing.neighborhood;
    const area = sanitizePositiveNumber(req.body?.area, existing.area);

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : existing.images;
    const images = rawImages.filter(isValidImagePath).slice(0, 10);

    const rawFeatures = Array.isArray(req.body?.features) ? req.body.features : existing.features;
    const features = rawFeatures
      .map((f: unknown) => sanitizeString(f, 40))
      .filter(Boolean)
      .slice(0, 12);

    const rawCode = sanitizeString(req.body?.code, 30);
    const finalCode =
      rawCode &&
      !db.properties.some((p) => p.id !== existing.id && p.code.toLowerCase() === rawCode.toLowerCase())
        ? rawCode
        : existing.code;

    const locationData = sanitizeLocationData(req.body as Record<string, unknown>);
    const updated: PropertyRecord = {
      ...existing,
      code: finalCode,
      title,
      category,
      propertyType: sanitizeString(req.body?.propertyType, 50) || existing.propertyType,
      city: sanitizeString(req.body?.city, 50) || existing.city,
      neighborhood,
      address: sanitizeString(req.body?.address, 200),
      price: category === 'rent' ? 0 : sanitizePositiveNumber(req.body?.price, existing.price),
      deposit:
        category === 'rent'
          ? sanitizePositiveNumber(req.body?.deposit, existing.deposit ?? 0)
          : undefined,
      monthlyRent:
        category === 'rent'
          ? sanitizePositiveNumber(req.body?.monthlyRent, existing.monthlyRent ?? 0)
          : undefined,
      area,
      rooms: sanitizePositiveNumber(req.body?.rooms, existing.rooms),
      yearBuilt: sanitizePositiveNumber(req.body?.yearBuilt, existing.yearBuilt),
      floor: sanitizeString(req.body?.floor, 25) || existing.floor,
      totalFloors: sanitizeString(req.body?.totalFloors, 25) || existing.totalFloors,
      documentType: sanitizeString(req.body?.documentType, 40) || existing.documentType,
      orientation: sanitizeString(req.body?.orientation, 40) || existing.orientation,
      features,
      description: sanitizeString(req.body?.description, 1500),
      images: images.length > 0 ? images : existing.images,
      latitude: locationData.latitude,
      longitude: locationData.longitude,
      mapUrl: locationData.mapUrl,
      status: 'pending',
      featured: typeof req.body?.featured === 'boolean' ? req.body.featured : existing.featured,
      isNew: typeof req.body?.isNew === 'boolean' ? req.body.isNew : existing.isNew,
      adminNote: undefined,
      updatedAt: new Date().toISOString(),
    };

    db.properties[idx] = updated;
    writeDb(db);
    res.json({ property: updated });
  });

  app.delete('/api/consultant/properties/:id', requireConsultant, (req: AuthenticatedRequest, res) => {
    const db = readDb();
    const idx = db.properties.findIndex(
      (p) => p.id === req.params.id && p.consultantId === req.authUser!.id,
    );
    if (idx === -1) {
      res.status(404).json({ error: 'فایل مورد نظر یافت نشد.' });
      return;
    }
    db.properties.splice(idx, 1);
    writeDb(db);
    res.json({ deleted: true });
  });

  app.patch(
    '/api/consultant/properties/:id/highlight',
    requireConsultant,
    (req: AuthenticatedRequest, res) => {
      const db = readDb();
      const prop = db.properties.find(
        (p) => p.id === req.params.id && p.consultantId === req.authUser!.id,
      );
      if (!prop) {
        res.status(404).json({ error: 'فایل مورد نظر یافت نشد یا متعلق به شما نیست.' });
        return;
      }
      if (typeof req.body?.featured === 'boolean') {
        prop.featured = req.body.featured;
      }
      if (typeof req.body?.isNew === 'boolean') {
        prop.isNew = req.body.isNew;
      }
      prop.updatedAt = new Date().toISOString();
      writeDb(db);
      res.json({ property: prop });
    },
  );

  // ---------------- ADMIN (GENERAL MANAGER) ROUTES ----------------
  app.get('/api/admin/overview', requireAdmin, (_req, res) => {
    const db = readDb();
    res.json({
      properties: db.properties,
      consultants: db.consultants.map(stripConsultantPrivate),
      inquiries: db.inquiries,
      auditLogs: (db.auditLogs || []).slice(0, 500),
    });
  });

  app.get('/api/admin/audit-logs', requireAdmin, (_req, res) => {
    const db = readDb();
    res.json({ auditLogs: (db.auditLogs || []).slice(0, 500) });
  });

  app.get('/api/v1/admin/secrets/metadata', requireAdmin, (_req, res) => {
    const secretMetadata = [
      { name: 'SESSION_SECRET', purpose: 'Signing host-isolated sessions' },
      { name: 'ADMIN_PASSCODE', purpose: 'Administrator authentication' },
      { name: 'CF_API_TOKEN', purpose: 'Legacy server-side D1 integration' },
      { name: 'R2_ACCESS_KEY_ID', purpose: 'Legacy server-side R2 integration' },
      { name: 'R2_SECRET_ACCESS_KEY', purpose: 'Legacy server-side R2 integration' },
    ].map(({ name, purpose }) => ({
      name,
      purpose,
      configured: Boolean((process.env[name] || '').trim()),
    }));
    res.json({
      secrets: secretMetadata,
      management: 'Configure and rotate secrets through Cloudflare Workers Secrets.',
    });
  });

  app.post('/api/admin/properties', requireAdmin, (req, res) => {
    const db = readDb();
    const title = sanitizeString(req.body?.title, 140);
    const category = req.body?.category;
    const neighborhood = sanitizeString(req.body?.neighborhood, 80);
    const area = sanitizePositiveNumber(req.body?.area, 0);

    if (title.length < 5 || !isValidCategory(category) || !neighborhood || area <= 0) {
      res.status(400).json({ error: 'عنوان، دسته‌بندی، محله و متراژ معتبر الزامی است.' });
      return;
    }

    const rawImages = Array.isArray(req.body?.images) ? req.body.images : [];
    const images = rawImages.filter(isValidImagePath).slice(0, 10);
    if (images.length === 0) {
      const defaultImageMap: Record<PropertyCategory, string> = {
        sale: '/src/assets/images/property_penthouse_sale_1797409349449.jpg',
        rent: '/src/assets/images/property_villa_rent_1797409349134.jpg',
        land: '/src/assets/images/property_land_parcel_1797409350310.jpg',
        other: '/src/assets/images/property_commercial_office_1797409350017.jpg',
      };
      images.push(defaultImageMap[category]);
    }

    const rawFeatures = Array.isArray(req.body?.features) ? req.body.features : [];
    const features = rawFeatures
      .map((f: unknown) => sanitizeString(f, 40))
      .filter(Boolean)
      .slice(0, 12);

    const rawCode = sanitizeString(req.body?.code, 30);
    const finalCode =
      rawCode && !db.properties.some((p) => p.code.toLowerCase() === rawCode.toLowerCase())
        ? rawCode
        : generatePropertyCode(db);

    const locationData = sanitizeLocationData(req.body as Record<string, unknown>);
    const now = new Date().toISOString();
    const newProp: PropertyRecord = {
      id: `prop_${crypto.randomUUID().slice(0, 8)}`,
      code: finalCode,
      title,
      category,
      propertyType: sanitizeString(req.body?.propertyType, 50) || 'آپارتمان',
      city: sanitizeString(req.body?.city, 50) || 'تهران',
      neighborhood,
      address: sanitizeString(req.body?.address, 200),
      price: category === 'rent' ? 0 : sanitizePositiveNumber(req.body?.price, 0),
      deposit: category === 'rent' ? sanitizePositiveNumber(req.body?.deposit, 0) : undefined,
      monthlyRent: category === 'rent' ? sanitizePositiveNumber(req.body?.monthlyRent, 0) : undefined,
      area,
      rooms: sanitizePositiveNumber(req.body?.rooms, 0),
      yearBuilt: sanitizePositiveNumber(req.body?.yearBuilt, 1404),
      floor: sanitizeString(req.body?.floor, 25) || '۱',
      totalFloors: sanitizeString(req.body?.totalFloors, 25) || '۵',
      documentType: sanitizeString(req.body?.documentType, 40) || 'تک‌برگ شخصی',
      orientation: sanitizeString(req.body?.orientation, 40) || 'جنوبی',
      features,
      description: sanitizeString(req.body?.description, 1500),
      images,
      latitude: locationData.latitude,
      longitude: locationData.longitude,
      mapUrl: locationData.mapUrl,
      consultantId: 'admin',
      consultantName: sanitizeString(req.body?.consultantName, 80) || 'مدیریت املاک سپنتا',
      consultantPhone: sanitizeString(req.body?.consultantPhone, 20) || '09134605450',
      status: 'approved',
      featured: Boolean(req.body?.featured),
      isNew: Boolean(req.body?.isNew),
      createdAt: now,
      updatedAt: now,
    };

    db.properties.unshift(newProp);
    writeDb(db);
    res.status(201).json({ property: newProp });
  });

  app.patch('/api/admin/properties/:id/status', requireAdmin, (req, res) => {
    const db = readDb();
    const prop = db.properties.find((p) => p.id === req.params.id);
    if (!prop) {
      res.status(404).json({ error: 'فایل یافت نشد.' });
      return;
    }

    const status = req.body?.status;
    if (status === 'pending' || status === 'approved' || status === 'rejected') {
      prop.status = status;
    }
    if (typeof req.body?.featured === 'boolean') {
      prop.featured = req.body.featured;
    }
    if (typeof req.body?.isNew === 'boolean') {
      prop.isNew = req.body.isNew;
    }
    if (typeof req.body?.adminNote === 'string') {
      prop.adminNote = sanitizeString(req.body.adminNote, 300);
    }
    prop.updatedAt = new Date().toISOString();

    writeDb(db);
    res.json({ property: prop });
  });

  app.put('/api/admin/properties/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const idx = db.properties.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'فایل یافت نشد.' });
      return;
    }

    const existing = db.properties[idx];
    const category = isValidCategory(req.body?.category) ? req.body.category : existing.category;
    const rawImages = Array.isArray(req.body?.images) ? req.body.images : existing.images;
    const images = rawImages.filter(isValidImagePath).slice(0, 10);
    const rawFeatures = Array.isArray(req.body?.features) ? req.body.features : existing.features;
    const features = rawFeatures
      .map((f: unknown) => sanitizeString(f, 40))
      .filter(Boolean)
      .slice(0, 12);

    const statusVal = req.body?.status;
    const nextStatus: PropertyStatus =
      statusVal === 'pending' || statusVal === 'approved' || statusVal === 'rejected'
        ? statusVal
        : existing.status;

    const rawCode = sanitizeString(req.body?.code, 30);
    const finalCode =
      rawCode &&
      !db.properties.some((p) => p.id !== existing.id && p.code.toLowerCase() === rawCode.toLowerCase())
        ? rawCode
        : existing.code;

    const locationData = sanitizeLocationData(req.body as Record<string, unknown>);
    const updated: PropertyRecord = {
      ...existing,
      code: finalCode,
      title: sanitizeString(req.body?.title, 140) || existing.title,
      category,
      propertyType: sanitizeString(req.body?.propertyType, 50) || existing.propertyType,
      city: sanitizeString(req.body?.city, 50) || existing.city,
      neighborhood: sanitizeString(req.body?.neighborhood, 80) || existing.neighborhood,
      address: sanitizeString(req.body?.address, 200),
      price: category === 'rent' ? 0 : sanitizePositiveNumber(req.body?.price, existing.price),
      deposit:
        category === 'rent'
          ? sanitizePositiveNumber(req.body?.deposit, existing.deposit ?? 0)
          : undefined,
      monthlyRent:
        category === 'rent'
          ? sanitizePositiveNumber(req.body?.monthlyRent, existing.monthlyRent ?? 0)
          : undefined,
      area: sanitizePositiveNumber(req.body?.area, existing.area),
      rooms: sanitizePositiveNumber(req.body?.rooms, existing.rooms),
      yearBuilt: sanitizePositiveNumber(req.body?.yearBuilt, existing.yearBuilt),
      floor: sanitizeString(req.body?.floor, 25) || existing.floor,
      totalFloors: sanitizeString(req.body?.totalFloors, 25) || existing.totalFloors,
      documentType: sanitizeString(req.body?.documentType, 40) || existing.documentType,
      orientation: sanitizeString(req.body?.orientation, 40) || existing.orientation,
      features,
      description: sanitizeString(req.body?.description, 1500),
      images: images.length > 0 ? images : existing.images,
      latitude: locationData.latitude,
      longitude: locationData.longitude,
      mapUrl: locationData.mapUrl,
      status: nextStatus,
      featured: typeof req.body?.featured === 'boolean' ? req.body.featured : existing.featured,
      isNew: typeof req.body?.isNew === 'boolean' ? req.body.isNew : existing.isNew,
      adminNote:
        typeof req.body?.adminNote === 'string'
          ? sanitizeString(req.body.adminNote, 300)
          : existing.adminNote,
      updatedAt: new Date().toISOString(),
    };

    db.properties[idx] = updated;
    writeDb(db);
    res.json({ property: updated });
  });

  app.delete('/api/admin/properties/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const idx = db.properties.findIndex((p) => p.id === req.params.id);
    if (idx === -1) {
      res.status(404).json({ error: 'فایل یافت نشد.' });
      return;
    }
    db.properties.splice(idx, 1);
    writeDb(db);
    res.json({ deleted: true });
  });

  app.patch('/api/admin/consultants/:id/status', requireAdmin, (req, res) => {
    const db = readDb();
    const consultant = db.consultants.find((c) => c.id === req.params.id);
    if (!consultant) {
      res.status(404).json({ error: 'مشاور یافت نشد.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'active' && status !== 'suspended') {
      res.status(400).json({ error: 'وضعیت نامعتبر است.' });
      return;
    }
    consultant.status = status;
    consultant.sessionVersion = (consultant.sessionVersion || 0) + 1;
    writeDb(db);
    res.json({ consultant: stripConsultantPrivate(consultant) });
  });

  app.patch('/api/admin/inquiries/:id', requireAdmin, (req, res) => {
    const db = readDb();
    const inquiry = db.inquiries.find((i) => i.id === req.params.id);
    if (!inquiry) {
      res.status(404).json({ error: 'درخواست یافت نشد.' });
      return;
    }
    const status = req.body?.status;
    if (status !== 'pending' && status !== 'contacted') {
      res.status(400).json({ error: 'وضعیت نامعتبر است.' });
      return;
    }
    inquiry.status = status;
    writeDb(db);
    res.json({ inquiry });
  });

  // ---------------- INFRASTRUCTURE, D1, R2 & CONNECTIONS ROUTES ----------------
  app.get('/api/v1/admin/infra/status', requireAdmin, async (_req, res, next) => {
    try {
      const db = readDb();
      scanUntrackedUploads(db, UPLOADS_DIR);
      writeDb(db, true);

      const [d1, r2] = await Promise.all([testD1Connection(db), testR2Connection(db)]);
      res.json({
        server: {
          status: 'online',
          version: 'v1',
          nodeVersion: process.version,
          uptimeSeconds: Math.round(process.uptime()),
          trustProxy: true,
          rateLimiterActive: true,
          magicByteMediaGuard: true,
          sessionSigningMode: process.env.SESSION_SECRET ? 'env-secret' : 'ephemeral-csprng',
          mapsKeyConfigured: Boolean((process.env.VITE_GOOGLE_MAPS_API_KEY || '').trim()),
        },
        d1,
        r2,
        endpoints: [
          { method: 'GET', path: '/api/v1/health', scope: 'عمومی', description: 'وضعیت سلامت سرور و درایورهای D1 / R2' },
          { method: 'GET', path: '/api/v1/stats', scope: 'عمومی', description: 'آمار تفکیکی فایل‌های تاییدشده و شهرها' },
          { method: 'GET', path: '/api/v1/properties', scope: 'عمومی', description: 'دریافت فهرست فایل‌های ملکی با فیلتر و جستجو' },
          { method: 'GET', path: '/api/v1/properties/:id', scope: 'عمومی', description: 'دریافت جزئیات کامل یک فایل ملکی' },
          { method: 'POST', path: '/api/v1/inquiries', scope: 'عمومی (Rate-Limited)', description: 'ثبت درخواست مشاوره و تماس مشتریان' },
          { method: 'POST', path: '/api/v1/media/upload', scope: 'احراز هویت شده', description: 'آپلود تصویر با اعتبارسنجی باینری و ارسال به R2' },
          { method: 'PUT', path: '/api/v1/media/binary', scope: 'احراز هویت شده', description: 'آپلود مستقیم استریم باینری تصویر (تا ۵ مگابایت)' },
          { method: 'GET', path: '/api/v1/media', scope: 'احراز هویت شده', description: 'کتابخانه فایل‌های رسانه‌ای و وضعیت R2 / محلی' },
          { method: 'GET', path: '/api/v1/media/file/:key', scope: 'عمومی (Cached)', description: 'سرو امن فایل از Cloudflare R2 یا حافظه محلی' },
          { method: 'GET', path: '/api/v1/admin/infra/status', scope: 'مدیریت کل', description: 'گزارش زنده اتصالات D1، R2 و گیت‌وی API' },
          { method: 'POST', path: '/api/v1/admin/infra/sync-d1', scope: 'مدیریت کل', description: 'همگام‌سازی کامل جداول با پایگاه‌داده Cloudflare D1' },
          { method: 'POST', path: '/api/v1/admin/infra/sync-r2', scope: 'مدیریت کل', description: 'مهاجرت فایل‌های رسانه‌ای محلی به Cloudflare R2' },
        ],
      });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/admin/infra/test-d1', requireAdmin, async (_req, res, next) => {
    try {
      const db = readDb();
      const report = await testD1Connection(db);
      res.json({ d1: report });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/admin/infra/sync-d1', requireAdmin, async (_req, res, next) => {
    try {
      if (!isD1Configured()) {
        res.status(400).json({
          error: 'متغیرهای محیطی Cloudflare D1 (CF_ACCOUNT_ID, CF_D1_DATABASE_ID, CF_API_TOKEN) روی سرور تنظیم نشده‌اند.',
        });
        return;
      }
      const db = readDb();
      await syncSnapshotToD1(db);
      const report = await testD1Connection(db);
      res.json({ synced: true, d1: report });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/admin/infra/test-r2', requireAdmin, async (_req, res, next) => {
    try {
      const db = readDb();
      const report = await testR2Connection(db);
      res.json({ r2: report });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/v1/admin/infra/sync-r2', requireAdmin, async (_req, res, next) => {
    try {
      if (!isR2Configured()) {
        res.status(400).json({
          error: 'متغیرهای محیطی Cloudflare R2 (R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY) تنظیم نشده‌اند.',
        });
        return;
      }
      const db = readDb();
      const summary = await syncLocalMediaToR2(db, UPLOADS_DIR);
      writeDb(db);
      const report = await testR2Connection(db);
      res.json({ summary, r2: report });
    } catch (err) {
      next(err);
    }
  });

  // Return structured 404 JSON for unknown /api routes
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'مسیر API مورد نظر یافت نشد.', code: 'API_ROUTE_NOT_FOUND' });
  });

  app.use('/api', apiErrorHandler);

  const httpServer = http.createServer(app);

  // ---------------- VITE / STATIC SERVING ----------------
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.get('/@vite/client', async (_req, res, next) => {
      try {
        const result = await vite.transformRequest('/@vite/client');
        if (!result) {
          next();
          return;
        }
        const safeCode = result.code.replace(
          /const createWebSocketModuleRunnerTransport = [\s\S]*?const DEFAULT_OPTIONS =/,
          'const createWebSocketModuleRunnerTransport = () => ({ connect() {}, disconnect() {}, send() {} });\nconst DEFAULT_OPTIONS =',
        );
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache');
        res.send(safeCode);
      } catch (err) {
        next(err);
      }
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.resolve(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Sepanta Real Estate server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
