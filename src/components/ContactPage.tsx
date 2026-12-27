import { OFFICE_ADDRESS } from '../data/office';
import { OfficeContacts } from './OfficeContacts';
import { useState, type FormEvent } from 'react';
import { Clock, Mail, MapPin, MessageCircle, Phone, Send } from 'lucide-react';
import { apiFetch } from '../utils/format';
import {
  buildGeneralInquiryMessage,
  copyMessageSilently,
  getBaleUrl,
  getRubikaUrl,
  getTelegramUrl,
  getWhatsAppUrl,
} from '../utils/messaging';

interface ContactPageProps {
  onNavigate: (path: string) => void;
  onNotify: (title: string, description?: string) => void;
  officePhone: string;
}

const OFFICE_MOBILE = '09134605450';

export function ContactPage({ onNavigate, onNotify, officePhone }: ContactPageProps) {
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferredTime, setPreferredTime] = useState('ساعات اداری (۹ تا ۱۸)');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          visitorName: name,
          visitorPhone: phone,
          preferredTime,
          message: message || 'درخواست مشاوره از صفحه تماس با ما',
        }),
      });
      setSent(true);
      onNotify(
        'پیام شما در دپارتمان املاک سپنتا ثبت شد',
        'درخواست شما با موفقیت در دپارتمان املاک سپنتا ثبت شد و به‌زودی کارشناسان ما با شما تماس می‌گیرند.',
      );
      setName('');
      setPhone('');
      setMessage('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ثبت پیام');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMessenger = async (messenger: 'whatsapp' | 'bale' | 'rubika' | 'telegram') => {
    const text = buildGeneralInquiryMessage(name, phone, message);
    if (messenger === 'whatsapp') {
      window.open(getWhatsAppUrl(OFFICE_MOBILE, text), '_blank', 'noopener,noreferrer');
      onNotify('واتساپ دپارتمان املاک سپنتا باز شد', 'متن پیام شما آماده ارسال در واتساپ است.');
      return;
    }
    const url = messenger === 'telegram' ? getTelegramUrl(OFFICE_MOBILE) : messenger === 'bale' ? getBaleUrl(OFFICE_MOBILE) : getRubikaUrl(OFFICE_MOBILE);
    window.open(url, '_blank', 'noopener,noreferrer');
    const copied = await copyMessageSilently(text);
    const appName = messenger === 'telegram' ? 'تلگرام' : messenger === 'bale' ? 'بله' : 'روبیکا';
    onNotify(
      `پیام‌رسان ${appName} باز شد`,
      copied
        ? `متن پیام شما کپی شد؛ در ${appName} جای‌گذاری و ارسال کنید.`
        : `لطفاً پیام خود را در ${appName} ارسال نمایید.`,
    );
  };

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-10">
      <div className="border-b border-[#D9A441]/30 pb-6 space-y-2">
        <p className="text-xs font-semibold text-[#007E7A]">ارتباط مستقیم با تیم دپارتمان املاک سپنتا</p>
        <h1 className="text-3xl font-extrabold text-[#454545]">تماس با ما</h1>
        <p className="text-sm text-[#454545]/75 max-w-2xl">
          برای سپردن فایل ملکی، هماهنگی بازدید حضوری، مشاوره حقوقی معاملات یا همکاری به عنوان مشاور با ما در ارتباط باشید.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        {/* Contact Details */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-start gap-3.5">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#D9A441] shrink-0">
                <MapPin className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#454545]">نشانی دفتر مرکزی</h2>
                <p className="text-xs text-[#454545]/80 mt-1 leading-relaxed">
                  {OFFICE_ADDRESS}
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-4 border-t border-slate-200">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#D9A441] shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#454545]">تلفن دفتر مرکزی</h2>
                <a
                  href={`tel:${officePhone}`}
                  dir="ltr"
                  className="inline-block text-sm font-bold text-[#007E7A] hover:underline mt-1 tabular-nums"
                >
                  {officePhone}
                </a>
                <p className="text-xs text-[#454545]/75 mt-1">برای تماس مستقیم با دفتر دپارتمان املاک سپنتا، شماره را لمس کنید.</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-4 border-t border-slate-200">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#D9A441] shrink-0">
                <Phone className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#454545]">شماره پشتیبانی تیم دپارتمان املاک سپنتا</h2>
                <OfficeContacts />
                <p className="text-xs text-[#454545]/75 mt-1">
                  پاسخگویی تلفنی، هماهنگی بازدید و ارتباط مستقیم در واتساپ، تلگرام، بله و روبیکا
                </p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-4 border-t border-slate-200">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#D9A441] shrink-0">
                <Mail className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#454545]">پست الکترونیک</h2>
                <p className="text-xs text-[#454545]/80 mt-1">info@sepanta-amlak.ir</p>
              </div>
            </div>

            <div className="flex items-start gap-3.5 pt-4 border-t border-slate-200">
              <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#D9A441] shrink-0">
                <Clock className="w-5 h-5" />
              </div>
              <div>
                <h2 className="text-sm font-bold text-[#454545]">ساعات کاری</h2>
                <p className="text-xs text-[#454545]/80 mt-1">
                  شنبه تا چهارشنبه: ۹:۰۰ تا ۲۰:۰۰ · پنج‌شنبه: ۹:۰۰ تا ۱۶:۰۰
                </p>
              </div>
            </div>

            {/* Social / Messengers */}
            <div className="pt-4 border-t border-slate-200 space-y-2.5">
              <h2 className="text-xs font-bold text-[#454545]">گفتگوی مستقیم در پیام‌رسان‌ها</h2>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleMessenger('whatsapp')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  واتساپ
                </button>
                <button
                  type="button"
                  onClick={() => handleMessenger('bale')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#D9A441]" />
                  بله
                </button>
                <button
                  type="button"
                  onClick={() => handleMessenger('rubika')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#009F9B]" />
                  روبیکا
                </button>
                <button type="button" onClick={() => handleMessenger('telegram')} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#176A9C] rounded-lg hover:bg-[#12577F] cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> تلگرام
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Contact Form */}
        <div className="lg:col-span-7 bg-[#F5F6F6] border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-5">
          <div>
            <h2 className="text-xl font-extrabold text-[#454545]">ارسال پیام و درخواست مشاوره</h2>
            <p className="text-xs text-[#454545]/70 mt-1">
              پیام شما مستقیماً توسط کارشناسان دپارتمان املاک سپنتا دریافت و پیگیری می‌شود.
            </p>
          </div>

          {sent ? (
            <div className="bg-white border border-[#009F9B] rounded-xl p-6 space-y-3">
              <h3 className="text-base font-bold text-[#007E7A]">پیام شما با موفقیت ثبت شد</h3>
              <p className="text-sm text-[#454545]/80">
                کارشناسان ما در کوتاه‌ترین زمان با شماره تماس ثبت‌شده ارتباط برقرار می‌کنند.
              </p>
              <button
                type="button"
                onClick={() => setSent(false)}
                className="text-xs font-semibold text-[#007E7A] underline cursor-pointer"
              >
                ارسال پیام جدید
              </button>
            </div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    نام و نام خانوادگی *
                  </label>
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="نام کامل شما"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    شماره تماس *
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09120000000"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  بازه زمانی مناسب برای تماس
                </label>
                <select
                  value={preferredTime}
                  onChange={(e) => setPreferredTime(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                >
                  <option value="ساعات اداری (۹ تا ۱۸)">ساعات اداری (۹ تا ۱۸)</option>
                  <option value="عصر (۱۸ تا ۲۱)">عصر (۱۸ تا ۲۱)</option>
                  <option value="در اسرع وقت">در اسرع وقت</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  شرح درخواست *
                </label>
                <textarea
                  rows={4}
                  required
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                  placeholder="موضوع تماس، مشخصات ملک مورد نظر یا درخواست سپردن فایل را بنویسید..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="px-6 py-3 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {submitting ? 'در حال ارسال...' : 'ارسال پیام به دپارتمان املاک سپنتا'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
