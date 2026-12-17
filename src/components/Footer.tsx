import { useState } from 'react';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onNavigate: (path: string) => void;
  officePhone: string;
}

export function Footer({ onNavigate, officePhone }: FooterProps) {
  const [logoError, setLogoError] = useState(false);
  const linkClass =
    'text-sm text-white/80 hover:text-[#D9A441] transition-colors cursor-pointer whitespace-nowrap';

  return (
    <footer className="bg-[#454545] text-white border-t-2 border-[#D9A441] mt-16 pb-16 md:pb-0">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-4">
            {!logoError ? (
              <div className="inline-flex items-center bg-[#FFFFFF] px-3 py-1.5 rounded-lg">
                <img
                  src="/icon.svg"
                  alt="املاک سپنتا"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-8 w-auto object-contain"
                />
              </div>
            ) : (
              <h2 className="text-xl font-bold text-white">املاک سپنتا</h2>
            )}
            <p className="text-sm text-white/75 leading-relaxed max-w-md">
              مرجع تخصصی معاملات املاک مسکونی، اداری، زمین و مستغلات با ارزیابی تخصصی و استعلام دقیق مدارک فایل‌ها پیش از انتشار عمومی.
            </p>
            <div className="pt-1 text-xs text-white/75 space-y-1.5 leading-relaxed">
              <p>
                نشانی دفتر مرکزی: اصفهان، خیابان وحید، ابتدای خیابان خاقانی، روبروی خانه نان، ساختمان سپنتا، طبقه همکف
              </p>
              <p className="flex flex-wrap items-center gap-1.5">
                <span>تلفن دفتر:</span>
                <a
                  href={`tel:${officePhone}`}
                  dir="ltr"
                  className="tabular-nums font-semibold text-[#D9A441] hover:underline"
                >
                  {officePhone}
                </a>
              </p>
              <p className="flex flex-wrap items-center gap-1.5">
                <span>شماره پشتیبانی تیم املاک سپنتا:</span>
                <a
                  href="tel:+989134605450"
                  dir="ltr"
                  className="tabular-nums font-semibold text-[#D9A441] hover:underline"
                >
                  +98 913 460 5450
                </a>
              </p>
            </div>
            <div className="pt-2">
              <PWAInstallButton
                label="نصب اپلیکیشن املاک سپنتا"
                variant="primary"
              />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#D9A441]">صفحات و بخش‌های سایت</h3>
            <ul className="space-y-2">
              <li>
                <a
                  href="/"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/');
                  }}
                  className={linkClass}
                >
                  خانه (صفحه اصلی)
                </a>
              </li>
              <li>
                <a
                  href="/sale"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/sale');
                  }}
                  className={linkClass}
                >
                  خرید و فروش ملک
                </a>
              </li>
              <li>
                <a
                  href="/rent"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/rent');
                  }}
                  className={linkClass}
                >
                  رهن و اجاره
                </a>
              </li>
              <li>
                <a
                  href="/land"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/land');
                  }}
                  className={linkClass}
                >
                  زمین و کلنگی
                </a>
              </li>
              <li>
                <a
                  href="/other"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/other');
                  }}
                  className={linkClass}
                >
                  تجاری، اداری و سایر
                </a>
              </li>
            </ul>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-[#D9A441]">ارتباط و راهنمای مشتریان</h3>
            <ul className="space-y-2">
              <li>
                <a
                  href="/blog"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/blog');
                  }}
                  className={linkClass}
                >
                  بیشتر بدانید (قوانین املاک)
                </a>
              </li>
              <li>
                <a
                  href="/about"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/about');
                  }}
                  className={linkClass}
                >
                  درباره ما
                </a>
              </li>
              <li>
                <a
                  href="/contact"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/contact');
                  }}
                  className={linkClass}
                >
                  تماس با ما
                </a>
              </li>
              <li>
                <a
                  href="/sale"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/sale');
                  }}
                  className={linkClass}
                >
                  فایل‌های ویژه فروش
                </a>
              </li>
              <li>
                <a
                  href="/rent"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/rent');
                  }}
                  className={linkClass}
                >
                  فایل‌های رهن و اجاره
                </a>
              </li>
            </ul>
          </div>
        </div>

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white/65">
          <p>تمامی حقوق مادی و معنوی متعلق به گروه مهندسی و مشاوران املاک سپنتا است.</p>
          <p>ارزیابی حقوقی و استعلام اسناد در کلیه مراحل معامله</p>
        </div>
      </div>
    </footer>
  );
}
