import { Award, Building2, CheckCircle2, ShieldCheck, Users } from 'lucide-react';
import { formatNumberFa } from '../utils/format';

interface AboutPageProps {
  totalApprovedCount: number;
  onNavigate: (path: string) => void;
}

export function AboutPage({ totalApprovedCount, onNavigate }: AboutPageProps) {
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-14">
      {/* Header & Proposition */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
        <div className="lg:col-span-7 bg-[#F5F6F6] border border-[#D9A441]/40 rounded-2xl p-8 sm:p-10 flex flex-col justify-between space-y-6">
          <div className="space-y-4">
            <p className="text-xs font-semibold text-[#007E7A]">درباره مجموعه مهندسی و معاملاتی</p>
            <h1 className="text-3xl sm:text-4xl font-extrabold text-[#454545] leading-tight">
              املاک سپنتا؛ مرجع تخصصی معاملات امن و شفاف ملکی
            </h1>
            <p className="text-sm sm:text-base text-[#454545]/80 leading-relaxed">
              گروه مشاوران املاک سپنتا با تکیه بر کارشناسان مجرب مناطق، بخش حقوقی مستقل و ارزیابی یکپارچه فایل‌ها، بستری مطمئن برای خرید، فروش، رهن و اجاره، زمین و مستغلات تجاری ایجاد کرده است.
            </p>
            <p className="text-sm text-[#454545]/75 leading-relaxed">
              در ساختار کاری سپنتا هیچ فایلی بدون بررسی اولیه و استعلام دقیق مدارک منتشر نمی‌شود. این رویکرد سبب می‌شود خریداران و سرمایه‌گذاران تنها با فایل‌های واقعی، قیمت‌گذاری کارشناسی و مدارک معتبر روبرو شوند.
            </p>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => onNavigate('/sale')}
              className="px-5 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer"
            >
              مشاهده فایل‌های تاییدشده
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="px-5 py-2.5 text-xs font-semibold text-[#454545] bg-white border border-slate-200 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] transition-colors cursor-pointer"
            >
              تماس با دفتر مرکزی
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 rounded-2xl overflow-hidden border border-[#D9A441]/30 bg-[#F5F6F6]">
          <img
            src="/src/assets/images/property_commercial_office_1797409350017.jpg"
            alt="ساختمان اداری و دفتر مرکزی املاک سپنتا"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover min-h-[300px]"
          />
        </div>
      </section>

      {/* Key Metrics */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-2">
          <Building2 className="w-5 h-5 text-[#D9A441]" />
          <span className="block text-2xl font-extrabold text-[#454545] tabular-nums">
            {formatNumberFa(totalApprovedCount)}
          </span>
          <span className="block text-xs text-[#454545]/70">فایل فعال تاییدشده در سامانه</span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-2">
          <ShieldCheck className="w-5 h-5 text-[#D9A441]" />
          <span className="block text-2xl font-extrabold text-[#454545] tabular-nums">۱۰۰٪</span>
          <span className="block text-xs text-[#454545]/70">استعلام و کارشناسی پیش از انتشار</span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-2">
          <Users className="w-5 h-5 text-[#D9A441]" />
          <span className="block text-2xl font-extrabold text-[#454545] tabular-nums">۴ بخش</span>
          <span className="block text-xs text-[#454545]/70">فروش، اجاره، زمین و تجاری</span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-2">
          <Award className="w-5 h-5 text-[#D9A441]" />
          <span className="block text-2xl font-extrabold text-[#454545] tabular-nums">۱۴ سال</span>
          <span className="block text-xs text-[#454545]/70">تجربه تخصصی معاملات کلان</span>
        </div>
      </section>

      {/* Core Standards */}
      <section className="space-y-6">
        <div className="border-b border-slate-200 pb-4">
          <h2 className="text-2xl font-extrabold text-[#454545]">ارزش‌ها و استانداردهای کاری سپنتا</h2>
          <p className="text-sm text-[#454545]/70 mt-1">
            فرآیند شفاف از لحظه ثبت فایل توسط مشاور تا تنظیم مبایعه‌نامه و انتقال سند
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#007E7A] font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-[#D9A441]" />
              <span>۰۱. استعلام ثبتی و حقوقی دقیق</span>
            </div>
            <p className="text-xs text-[#454545]/80 leading-relaxed">
              بررسی اصالت سند، وضعیت رهن یا بازداشت و انطباق مشخصات فنی پیش از انعقاد قرارداد در حضور کارشناس حقوقی.
            </p>
          </div>

          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#007E7A] font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-[#D9A441]" />
              <span>۰۲. شبکه مشاوران اختصاصی مناطق</span>
            </div>
            <p className="text-xs text-[#454545]/80 leading-relaxed">
              هر مشاور در پنل اختصاصی خود فایل‌های منطقه تخصصی را با جزئیات کامل، متراژ و تصاویر واقعی ثبت و به‌روزرسانی می‌کند.
            </p>
          </div>

          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-6 space-y-3">
            <div className="flex items-center gap-2 text-[#007E7A] font-bold text-sm">
              <CheckCircle2 className="w-4 h-4 text-[#D9A441]" />
              <span>۰۳. ارزیابی دقیق قیمت و صحت مدارک</span>
            </div>
            <p className="text-xs text-[#454545]/80 leading-relaxed">
              تایید نهایی قیمت‌گذاری کارشناسی و اصالت مشخصات هر فایل پیش از انتشار انجام می‌شود تا تنها گزینه‌های واقعی روی سایت قرار گیرند.
            </p>
          </div>
        </div>
      </section>
    </div>
  );
}
