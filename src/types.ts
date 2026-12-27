export type PropertyCategory = 'sale' | 'rent' | 'land' | 'other';

export type PropertyStatus = 'pending' | 'approved' | 'rejected';

export type ConsultantStatus = 'pending' | 'active' | 'suspended';

export interface PropertyItem {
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
  consultantPhoto?: string;
  status: PropertyStatus;
  featured: boolean;
  isNew?: boolean;
  adminNote?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ConsultantPublic {
  id: string;
  fullName: string;
  phone: string;
  email: string;
  username?: string;
  specialty: string;
  licenseCode?: string;
  photoUrl?: string;
  status: ConsultantStatus;
  createdAt: string;
}

export interface InquiryItem {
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

export interface AuthUser {
  id: string;
  role: 'admin' | 'consultant';
  status?: 'pending' | 'active' | 'suspended';
  name: string;
  email?: string;
  phone?: string;
  specialty?: string;
}

export const CATEGORY_LABELS: Record<PropertyCategory, string> = {
  sale: 'فروش',
  rent: 'اجاره',
  land: 'مشارکت و ساخت',
  other: 'تجاری و سایر',
};

export const CATEGORY_DESCRIPTIONS: Record<PropertyCategory, string> = {
  sale: 'آپارتمان‌های نوساز، پنت‌هاوس‌ها و ویلاهای سنددار آماده انتقال',
  rent: 'واحدهای مسکونی و ویلایی برگزیده با شرایط رهن و اجاره شفاف',
  land: 'فرصت‌های مشارکت در ساخت، پروژه‌های ساختمانی و زمین‌های مناسب توسعه با بررسی تخصصی',
  other: 'املاک تجاری، اداری، مستغلات، سوله و پروژه‌های پیش‌فروش معتبر',
};

export const PROPERTY_TYPES_BY_CATEGORY: Record<PropertyCategory, string[]> = {
  sale: ['آپارتمان', 'پنت‌هاوس', 'ویلایی', 'دوبلکس', 'کلنگی'],
  rent: ['آپارتمان', 'ویلایی', 'پنت‌هاوس', 'سوئیت'],
  land: ['مشارکت در ساخت', 'پروژه ساختمانی', 'زمین مناسب مشارکت', 'زمین مسکونی', 'زمین تجاری', 'باغ و ویلا', 'زمین کلنگی و مشارکت'],
  other: ['دفتر کار و اداری', 'مغازه و تجاری', 'مستغلات یکجا', 'پیش‌فروش'],
};

export const COMMON_FEATURES: string[] = [
  'پارکینگ اختصاصی',
  'آسانسور',
  'انباری',
  'بالکن / تراس',
  'لابی و سرایداری',
  'استخر و سونا',
  'روف‌گاردن',
  'سیستم هوشمند',
  'سند تک‌برگ',
  'نگهبانی ۲۴ ساعته',
  'بر اصلی / دو کله',
  'انشعابات کامل',
];
