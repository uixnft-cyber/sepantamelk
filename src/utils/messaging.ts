import { CATEGORY_LABELS, type PropertyItem } from '../types';
import { formatNumberFa, formatToman } from './format';

export function toInternationalIranPhone(phone: string): string {
  const digits = phone.replace(/[^\d]/g, '');
  if (digits.startsWith('0098')) return digits.slice(2);
  if (digits.startsWith('98')) return digits;
  if (digits.startsWith('0') && digits.length >= 10) return `98${digits.slice(1)}`;
  return digits || '989134605450';
}

export function buildPropertyShareMessage(
  property: PropertyItem,
  customerName?: string,
  customerPhone?: string,
  customerNote?: string,
): string {
  const priceLine =
    property.category === 'rent'
      ? `رهن: ${formatToman(property.deposit ?? 0)} | اجاره: ${formatToman(property.monthlyRent ?? 0)}`
      : `قیمت: ${formatToman(property.price)}`;

  const lines = [
    'سلام، درخواست مشاوره / بازدید از سایت دپارتمان املاک سپنتا:',
    `کد ملک: ${property.code}`,
    `عنوان: ${property.title}`,
    `بخش: ${CATEGORY_LABELS[property.category]} (${property.propertyType})`,
    `موقعیت: ${property.city}، ${property.neighborhood}`,
    `متراژ: ${formatNumberFa(property.area)} متر مربع`,
    priceLine,
  ];

  if (customerName?.trim()) {
    lines.push(`نام مشتری: ${customerName.trim()}`);
  }
  if (customerPhone?.trim()) {
    lines.push(`شماره تماس مشتری: ${customerPhone.trim()}`);
  }
  if (customerNote?.trim()) {
    lines.push(`پیام مشتری: ${customerNote.trim()}`);
  }

  return lines.join('\n');
}

export function buildGeneralInquiryMessage(
  customerName?: string,
  customerPhone?: string,
  customerNote?: string,
): string {
  const lines = ['سلام، درخواست مشاوره از سایت دپارتمان املاک سپنتا:'];
  if (customerName?.trim()) lines.push(`نام: ${customerName.trim()}`);
  if (customerPhone?.trim()) lines.push(`تلفن: ${customerPhone.trim()}`);
  if (customerNote?.trim()) lines.push(`درخواست: ${customerNote.trim()}`);
  return lines.join('\n');
}

export function getWhatsAppUrl(phone: string, text: string): string {
  const intl = toInternationalIranPhone(phone);
  return `https://wa.me/${intl}?text=${encodeURIComponent(text)}`;
}

export function getBaleUrl(phone: string): string {
  const intl = toInternationalIranPhone(phone);
  return `https://ble.ir/+${intl}`;
}

export function getRubikaUrl(phone: string): string {
  const clean = phone.replace(/[^\d]/g, '');
  const local = clean.startsWith('98') ? `0${clean.slice(2)}` : clean || '09134605450';
  return `https://rubika.ir/${local}`;
}

export async function copyMessageSilently(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // ignore clipboard fallback failure
  }
  return false;
}

export function getTelegramUrl(phone: string): string {
  return `https://t.me/+${toInternationalIranPhone(phone)}`;
}
