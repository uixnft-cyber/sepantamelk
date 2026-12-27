import { useEffect, useState, type FormEvent } from 'react';
import {
  ArrowRight,
  Building2,
  Check,
  ChevronLeft,
  ChevronRight,
  MapPin,
  MessageCircle,
  Phone,
  Send,
  Star,
  User,
} from 'lucide-react';
import { CATEGORY_LABELS, type PropertyItem } from '../types';
import { apiFetch, formatDateFa, formatNumberFa, formatToman, toPersianDigits } from '../utils/format';
import {
  buildPropertyShareMessage,
  copyMessageSilently,
  getBaleUrl,
  getRubikaUrl,
  getTelegramUrl,
  getWhatsAppUrl,
} from '../utils/messaging';
import { isValidCoordinatePair, sanitizeSafeMapUrl } from '../utils/maps';
import { PropertyMap } from './PropertyMap';

interface PropertyDetailPageProps {
  propertyId: string;
  onNavigate: (path: string) => void;
  onNotify: (title: string, description?: string) => void;
}

export function PropertyDetailPage({
  propertyId,
  onNavigate,
  onNotify,
}: PropertyDetailPageProps) {
  const [property, setProperty] = useState<PropertyItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeImageIdx, setActiveImageIdx] = useState(0);
  const [brokenImages, setBrokenImages] = useState<Record<number, boolean>>({});

  // Visit request form
  const [visitorName, setVisitorName] = useState('');
  const [visitorPhone, setVisitorPhone] = useState('');
  const [preferredTime, setPreferredTime] = useState('');
  const [message, setMessage] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    setActiveImageIdx(0);
    setBrokenImages({});
    apiFetch<{ property: PropertyItem }>(`/api/properties/${encodeURIComponent(propertyId)}`)
      .then((res) => {
        if (active) setProperty(res.property);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'خطا در دریافت اطلاعات ملک');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [propertyId]);

  const handleInquiry = async (e: FormEvent) => {
    e.preventDefault();
    if (!property) return;
    setFormError('');
    setSubmitting(true);
    try {
      await apiFetch('/api/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          propertyId: property.id,
          visitorName,
          visitorPhone,
          preferredTime: preferredTime || 'هماهنگی تلفنی',
          message,
        }),
      });
      setSubmitted(true);
      onNotify(
        `درخواست بازدید ملک ${property.code} ثبت شد`,
        'درخواست شما با کد ملک در دپارتمان املاک سپنتا ثبت گردید. همچنین می‌توانید پیام خود را در واتساپ، تلگرام، بله یا روبیکا ارسال کنید.',
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'خطا در ثبت درخواست');
    } finally {
      setSubmitting(false);
    }
  };

  const handleMessengerAction = async (messenger: 'whatsapp' | 'bale' | 'rubika' | 'telegram') => {
    if (!property) return;
    const text = buildPropertyShareMessage(property, visitorName, visitorPhone, message);
    const targetPhone = property.consultantPhone || '09134605450';

    if (messenger === 'whatsapp') {
      window.open(getWhatsAppUrl(targetPhone, text), '_blank', 'noopener,noreferrer');
      onNotify(
        `ارسال اطلاعات ملک ${property.code} در واتساپ`,
        'کد ملک و مشخصات کامل به صورت خودکار در پیام واتساپ درج شد.',
      );
      return;
    }

    const url = messenger === 'telegram' ? getTelegramUrl(targetPhone) : messenger === 'bale' ? getBaleUrl(targetPhone) : getRubikaUrl(targetPhone);
    window.open(url, '_blank', 'noopener,noreferrer');
    const copied = await copyMessageSilently(text);
    const appName = messenger === 'telegram' ? 'تلگرام' : messenger === 'bale' ? 'بله' : 'روبیکا';
    onNotify(
      `ارسال در پیام‌رسان ${appName} (کد ملک: ${property.code})`,
      copied
        ? `مشخصات کامل ملک و کد ${property.code} کپی شد؛ در صفحه ${appName} پیام را جای‌گذاری و ارسال کنید تا مشاور فایل را بشناسد.`
        : `صفحه ${appName} باز شد. لطفاً کد ملک ${property.code} را در پیام خود ذکر کنید.`,
    );
  };

  if (loading) {
    return (
      <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-12 space-y-6">
        <div className="h-8 w-48 bg-[#F5F6F6] rounded animate-pulse" />
        <div className="aspect-[16/9] max-h-[460px] w-full bg-[#F5F6F6] rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error || !property) {
    return (
      <div className="max-w-[900px] mx-auto px-4 py-16 text-center space-y-4">
        <h1 className="text-2xl font-bold text-[#454545]">فایل ملکی یافت نشد</h1>
        <p className="text-sm text-[#454545]/75">{error || 'ممکن است این فایل هنوز منتشر نشده باشد یا حذف شده باشد.'}</p>
        <button
          type="button"
          onClick={() => onNavigate('/')}
          className="px-5 py-2.5 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer"
        >
          بازگشت به صفحه اصلی
        </button>
      </div>
    );
  }

  const images = property.images?.length ? property.images : [];
  const totalImages = images.length;
  const safeIdx = totalImages > 0 ? activeImageIdx % totalImages : 0;
  const mainImage = images[safeIdx];

  const handlePrevImage = () => {
    if (totalImages <= 1) return;
    setActiveImageIdx((prev) => (prev - 1 + totalImages) % totalImages);
  };

  const handleNextImage = () => {
    if (totalImages <= 1) return;
    setActiveImageIdx((prev) => (prev + 1) % totalImages);
  };

  return (
    <div className="max-w-[1200px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Breadcrumb & Back */}
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div className="flex items-center gap-2 text-xs text-[#454545]/70">
          <button
            type="button"
            onClick={() => onNavigate('/')}
            className="hover:text-[#007E7A] cursor-pointer"
          >
            صفحه اصلی
          </button>
          <span aria-hidden="true">/</span>
          <button
            type="button"
            onClick={() => onNavigate(`/${property.category}`)}
            className="hover:text-[#007E7A] cursor-pointer"
          >
            {CATEGORY_LABELS[property.category]}
          </button>
          <span aria-hidden="true">/</span>
          <span className="font-mono tabular-nums text-[#454545]">{property.code}</span>
        </div>

        <button
          type="button"
          onClick={() => onNavigate(`/${property.category}`)}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#454545] hover:text-[#007E7A] cursor-pointer"
        >
          <ArrowRight className="w-4 h-4 text-[#D9A441]" />
          بازگشت به فهرست {CATEGORY_LABELS[property.category]}
        </button>
      </div>

      {/* Main Content Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
        <div className="lg:col-span-8 space-y-8">
          {/* Gallery Slider */}
          <div className="space-y-3">
            <div
              tabIndex={totalImages > 1 ? 0 : undefined}
              onKeyDown={(e) => {
                if (e.key === 'ArrowRight') handlePrevImage();
                if (e.key === 'ArrowLeft') handleNextImage();
              }}
              className={`relative aspect-[16/10] bg-[#F5F6F6] rounded-xl overflow-hidden focus:outline-none focus:ring-2 focus:ring-[#009F9B] ${
                property.featured
                  ? 'border-2 border-[#D9A441]'
                  : property.isNew
                    ? 'border-2 border-[#009F9B]'
                    : 'border border-slate-200'
              }`}
            >
              {mainImage && !brokenImages[safeIdx] ? (
                <img
                  src={mainImage}
                  alt={`${property.title} - تصویر ${safeIdx + 1}`}
                  referrerPolicy="no-referrer"
                  onError={() =>
                    setBrokenImages((prev) => ({ ...prev, [safeIdx]: true }))
                  }
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] to-[#009F9B]/10 flex flex-col items-center justify-center">
                  <Building2 className="w-12 h-12 text-[#D9A441] mb-2" />
                  <span className="text-sm text-[#454545]">{property.title}</span>
                </div>
              )}

              {(property.featured || property.isNew) && (
                <div
                  className={`absolute top-3 right-3 z-10 inline-flex items-center gap-1.5 px-3 py-1 rounded-lg text-xs font-extrabold text-white shadow-sm ${
                    property.featured ? 'bg-[#D9A441]' : 'bg-[#009F9B]'
                  }`}
                >
                  <Star className="w-3.5 h-3.5 fill-current shrink-0" />
                  <span>
                    {property.featured && property.isNew
                      ? 'برترین و تازه‌ترین'
                      : property.featured
                        ? 'برترین'
                        : 'تازه‌ترین'}
                  </span>
                </div>
              )}

              {totalImages > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    aria-label="تصویر قبلی"
                    title="تصویر قبلی"
                    className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-[#009F9B] flex items-center justify-center shadow-md transition-colors cursor-pointer"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>

                  <button
                    type="button"
                    onClick={handleNextImage}
                    aria-label="تصویر بعدی"
                    title="تصویر بعدی"
                    className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-black/60 text-white hover:bg-[#009F9B] flex items-center justify-center shadow-md transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>

                  <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-4 py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-1.5 flex-1">
                      {images.map((_, idx) => (
                        <button
                          key={idx}
                          type="button"
                          aria-label={`نمایش تصویر ${idx + 1}`}
                          onClick={() => setActiveImageIdx(idx)}
                          className={`h-1.5 rounded-full transition-all cursor-pointer ${
                            idx === safeIdx ? 'w-6 bg-[#D9A441]' : 'w-2.5 bg-white/60 hover:bg-white'
                          }`}
                        />
                      ))}
                    </div>
                    <span className="text-xs font-semibold text-white tabular-nums shrink-0">
                      {toPersianDigits(safeIdx + 1)} / {toPersianDigits(totalImages)}
                    </span>
                  </div>
                </>
              )}
            </div>

            {totalImages > 1 && (
              <div className="flex items-center gap-3 overflow-x-auto pb-1">
                {images.map((img, idx) => (
                  <button
                    key={`${img}-${idx}`}
                    type="button"
                    onClick={() => setActiveImageIdx(idx)}
                    className={`w-24 h-16 rounded-lg overflow-hidden border-2 shrink-0 cursor-pointer transition-all ${
                      idx === safeIdx
                        ? 'border-[#009F9B]'
                        : 'border-transparent opacity-70 hover:opacity-100'
                    }`}
                  >
                    <img
                      src={img}
                      alt={`${property.title} - تصویر ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Title & Metadata */}
          <div className="space-y-4">
            <div className="flex items-center flex-wrap gap-2 text-xs text-[#454545]/70">
              <span className="font-semibold text-[#007E7A]">
                {CATEGORY_LABELS[property.category]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{property.propertyType}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums font-bold text-[#454545]">
                کد ملک: {property.code}
              </span>
              <span aria-hidden="true">·</span>
              <span>ثبت‌شده در {formatDateFa(property.createdAt)}</span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#454545] leading-tight">
              {property.title}
            </h1>

            <div className="flex items-center gap-2 text-sm text-[#454545]/80">
              <MapPin className="w-4 h-4 text-[#D9A441] shrink-0" />
              <span>
                {property.city}، {property.neighborhood}
                {property.address ? ` — ${property.address}` : ''}
              </span>
            </div>
          </div>

          {/* Technical Specifications Table */}
          <section className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-lg font-bold text-[#454545]">مشخصات فنی و ثبتی ملک</h2>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-y-5 gap-x-6 text-sm border-t border-slate-200/80 pt-4">
              <div>
                <span className="block text-xs text-[#454545]/60">متراژ کل</span>
                <span className="font-bold text-[#454545] tabular-nums">
                  {formatNumberFa(property.area)} متر مربع
                </span>
              </div>
              <div>
                <span className="block text-xs text-[#454545]/60">تعداد اتاق خواب</span>
                <span className="font-bold text-[#454545] tabular-nums">
                  {property.rooms > 0 ? `${toPersianDigits(property.rooms)} خواب` : 'بدون اتاق / فلت'}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[#454545]/60">سال ساخت</span>
                <span className="font-bold text-[#454545] tabular-nums">
                  {toPersianDigits(property.yearBuilt)}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[#454545]/60">طبقه</span>
                <span className="font-bold text-[#454545] tabular-nums">
                  {toPersianDigits(property.floor)} از {toPersianDigits(property.totalFloors)}
                </span>
              </div>
              <div>
                <span className="block text-xs text-[#454545]/60">نوع سند</span>
                <span className="font-bold text-[#454545]">{property.documentType}</span>
              </div>
              <div>
                <span className="block text-xs text-[#454545]/60">جهت جغرافیایی</span>
                <span className="font-bold text-[#454545]">{property.orientation}</span>
              </div>
            </div>
          </section>

          {/* Description */}
          <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
            <h2 className="text-lg font-bold text-[#454545]">توضیحات کارشناسی</h2>
            <p className="text-sm text-[#454545]/90 leading-7 whitespace-pre-line">
              {property.description || 'توضیحات تکمیلی در جلسه بازدید ارائه می‌شود.'}
            </p>
          </section>

          {/* Features */}
          {property.features && property.features.length > 0 && (
            <section className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#454545]">امکانات و ویژگی‌ها</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                {property.features.map((feat) => (
                  <div
                    key={feat}
                    className="flex items-center gap-2 text-sm text-[#454545] py-1.5 border-b border-slate-200/70"
                  >
                    <Check className="w-4 h-4 text-[#009F9B] shrink-0" />
                    <span>{feat}</span>
                  </div>
                ))}
              </div>
            </section>
          )}

          {/* Map & Location */}
          {(isValidCoordinatePair(property.latitude, property.longitude) ||
            Boolean(property.mapUrl && sanitizeSafeMapUrl(property.mapUrl))) && (
            <section className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <h2 className="text-lg font-bold text-[#454545]">موقعیت ملک روی نقشه</h2>
              <PropertyMap
                mode="view"
                latitude={property.latitude}
                longitude={property.longitude}
                mapUrl={property.mapUrl}
                title={property.title}
                addressText={`${property.city}، ${property.neighborhood}${
                  property.address ? ` — ${property.address}` : ''
                }`}
              />
            </section>
          )}
        </div>

        {/* Sidebar: Pricing, Consultant Info, Visit Request & Messengers */}
        <aside className="lg:col-span-4 space-y-6 lg:sticky lg:top-24">
          <div className="bg-[#F5F6F6] border border-[#D9A441]/50 rounded-xl p-6 space-y-5">
            {property.category === 'rent' ? (
              <div className="space-y-3 pb-4 border-b border-slate-200">
                <div>
                  <span className="block text-xs text-[#454545]/60">ودیعه (رهن)</span>
                  <span className="text-xl font-extrabold text-[#454545] tabular-nums">
                    {formatToman(property.deposit ?? 0)}
                  </span>
                </div>
                <div>
                  <span className="block text-xs text-[#454545]/60">اجاره ماهانه</span>
                  <span className="text-lg font-bold text-[#007E7A] tabular-nums">
                    {formatToman(property.monthlyRent ?? 0)}
                  </span>
                </div>
              </div>
            ) : (
              <div className="pb-4 border-b border-slate-200 space-y-1">
                <span className="block text-xs text-[#454545]/60">قیمت اعلامی</span>
                <span className="text-2xl font-extrabold text-[#454545] tabular-nums">
                  {formatToman(property.price)}
                </span>
                {property.price > 0 && property.area > 0 && (
                  <span className="block text-xs text-[#454545]/65 tabular-nums">
                    متری {formatToman(Math.round(property.price / property.area))}
                  </span>
                )}
              </div>
            )}

            {/* Consultant Block */}
            <div className="flex items-center justify-between gap-3 py-1">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-white border border-[#D9A441]/60 flex items-center justify-center text-[#D9A441]">
                  {property.consultantPhoto ? <img src={property.consultantPhoto} alt={property.consultantName} className="w-full h-full rounded-full object-cover"/> : <User className="w-5 h-5" />}
                </div>
                <div>
                  <span className="block text-xs text-[#454545]/60">مشاور مسئول فایل</span>
                  <span className="text-sm font-bold text-[#454545]">{property.consultantName}</span>
                </div>
              </div>
              <a
                href={`tel:${property.consultantPhone}`}
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#007E7A] bg-white border border-[#009F9B]/30 rounded-lg hover:bg-[#009F9B]/10 transition-colors tabular-nums"
              >
                <Phone className="w-3.5 h-3.5 text-[#D9A441]" />
                {toPersianDigits(property.consultantPhone)}
              </a>
            </div>

            {/* Direct Messenger Buttons with Property Details & Consultant Code */}
            <div className="pt-3 border-t border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between text-xs">
                <span className="font-bold text-[#454545]">ارسال مستقیم مشخصات این ملک</span>
                <span className="font-mono text-[#007E7A] font-semibold">کد: {property.code}</span>
              </div>
              <p className="text-[11px] text-[#454545]/70 leading-relaxed">
                با انتخاب هر پیام‌رسان، اطلاعات این ملک به همراه کد {property.code} برای مشاور ارسال می‌شود.
              </p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => handleMessengerAction('whatsapp')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  واتساپ
                </button>
                <button
                  type="button"
                  onClick={() => handleMessengerAction('bale')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#D9A441]" />
                  بله
                </button>
                <button
                  type="button"
                  onClick={() => handleMessengerAction('rubika')}
                  className="inline-flex items-center justify-center gap-1.5 py-2 px-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] transition-colors cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#009F9B]" />
                  روبیکا
                </button>
                <button type="button" onClick={() => handleMessengerAction('telegram')} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#176A9C] rounded-lg hover:bg-[#12577F] cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> تلگرام
                </button>
              </div>
            </div>

            {/* Visit Request Form */}
            <form onSubmit={handleInquiry} className="space-y-3 pt-3 border-t border-slate-200">
              <h3 className="text-sm font-bold text-[#454545]">ثبت درخواست بازدید در سایت</h3>

              {submitted ? (
                <div className="p-4 rounded-lg bg-white border border-[#009F9B] text-xs text-[#454545] space-y-2">
                  <p className="font-bold text-[#007E7A]">
                    درخواست شما برای کد ملک {property.code} ثبت شد.
                  </p>
                  <p>درخواست شما برای مشاور متخصص ملک ثبت و ارسال گردید.</p>
                  <button
                    type="button"
                    onClick={() => {
                      setSubmitted(false);
                      setVisitorName('');
                      setVisitorPhone('');
                      setPreferredTime('');
                      setMessage('');
                    }}
                    className="text-[#007E7A] underline font-semibold cursor-pointer"
                  >
                    ثبت درخواست جدید
                  </button>
                </div>
              ) : (
                <>
                  <input
                    type="text"
                    required
                    value={visitorName}
                    onChange={(e) => setVisitorName(e.target.value)}
                    placeholder="نام و نام خانوادگی"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                  <input
                    type="tel"
                    required
                    value={visitorPhone}
                    onChange={(e) => setVisitorPhone(e.target.value)}
                    placeholder="شماره تماس (مثلاً 09120000000)"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                  <input
                    type="text"
                    value={preferredTime}
                    onChange={(e) => setPreferredTime(e.target.value)}
                    placeholder="زمان پیشنهادی بازدید (اختیاری)"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                  <textarea
                    rows={3}
                    value={message}
                    onChange={(e) => setMessage(e.target.value)}
                    placeholder="توضیحات یا پرسش شما درباره این ملک..."
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                  {formError && <p className="text-xs text-red-600 font-medium">{formError}</p>}
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
                  >
                    {submitting ? 'در حال ثبت...' : 'ثبت درخواست بازدید'}
                  </button>
                </>
              )}
            </form>
          </div>
        </aside>
      </div>
    </div>
  );
}
