import { OFFICE_ADDRESS, OFFICE_CONTACTS } from '../data/office';
import { CATEGORY_LABELS, type PropertyItem, type PropertyCategory } from '../types';

export type AssistantReply = { text: string; path?: string; links?: { label: string; path: string }[] };
function normalize(text: string) {
  return text.toLowerCase().replace(/[يى]/g, 'ی').replace(/ك/g, 'ک').replace(/[۰-۹]/g, value => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(value))).replace(/[٠-٩]/g, value => String('٠١٢٣٤٥٦٧٨٩'.indexOf(value))).replace(/[\u200c\s]+/g, ' ').trim();
}
export function answerInquiry(question: string, properties: PropertyItem[], officePhone: string): AssistantReply {
  const q = normalize(question);
  if (/آدرس|نشانی|کجا هست|لوکیشن/.test(q)) return { text: OFFICE_ADDRESS, path: '/contact' };
  if (/تماس|تلفن|شماره|خجسته|احمدی|تلگرام|واتساپ/.test(q)) return { text: [`دفتر: ${officePhone}`, ...OFFICE_CONTACTS.map(c => `${c.name}: ${c.display}`)].join('\n'), path: '/contact' };
  if (/ساعت|زمان کاری/.test(q)) return { text: 'شنبه تا چهارشنبه: ۹ تا ۲۰، پنج‌شنبه: ۹ تا ۱۶.', path: '/contact' };
  if (/سپردن|ثبت ملک|ثبت فایل|بازدید|مشاوره/.test(q)) return { text: 'از صفحه تماس با ما، درخواست خود را ثبت کنید یا مستقیماً با دفتر ارتباط بگیرید.', path: '/contact' };
  if (/نصب|اپلیکیشن/.test(q)) return { text: 'در صفحه اصلی یا پایین سایت، دکمه نصب اپلیکیشن را انتخاب کنید.', path: '/' };
  let category: PropertyCategory | undefined;
  if (/مشارکت|ساخت|کلنگی|زمین/.test(q)) category = 'land';
  else if (/اجاره|رهن/.test(q)) category = 'rent';
  else if (/خرید|فروش/.test(q)) category = 'sale';
  else if (/تجاری|اداری/.test(q)) category = 'other';
  const candidates = properties.filter(p => p.status === 'approved' && (!category || p.category === category));
  const terms = q.split(/\s+/).filter(term => !['ملک','فایل','می','خواهم','میخواهم','دنبال','در','برای','خرید','فروش','اجاره','رهن','مشارکت','ساخت','و','زمین','تجاری','اداری','دارید','است','هست','کد','پیدا','کن','لطفا','چه','آیا'].includes(term));
  const matches = terms.length ? candidates.filter(p => {
    const searchable = normalize([p.title,p.city,p.neighborhood,p.propertyType,p.code].join(' '));
    return terms.every(term => searchable.includes(term));
  }) : category ? candidates : [];
  const path = category ? category === 'land' ? '/partnership' : '/' + category : undefined;
  if (matches.length) return { text: `${matches.length.toLocaleString('fa-IR')} فایل مطابق جستجوی شما یافت شد. نمونه‌های زیر را ببینید:`, path, links: matches.slice(0,5).map(p => ({ label: p.title, path: '/property/' + encodeURIComponent(p.id) })) };
  if (category) return { text: `در فایل‌های عمومی فعلی نتیجه مطابق درخواست شما پیدا نشد. می‌توانید بخش ${CATEGORY_LABELS[category]} را بررسی کنید یا درخواست مشاوره ثبت کنید.`, path };
  return { text: 'می‌توانم درباره نشانی، شماره‌های تماس، خرید، اجاره، مشارکت در ساخت و فایل‌های منتشرشده راهنمایی کنم. برای سؤال تخصصی با کارشناسان دفتر ارتباط بگیرید.', path: '/contact' };
}
