import { OFFICE_ADDRESS } from '../data/office';
import { OfficeContacts } from './OfficeContacts';
import { useState } from 'react';
import { PWAInstallButton } from './PWAInstallButton';

interface FooterProps {
  onNavigate: (path: string) => void;
  officePhone: string;
}

export function Footer({ onNavigate, officePhone }: FooterProps) {
  const [logoError, setLogoError] = useState(false);
  const linkClass =
    'text-sm text-white hover:text-[#D4AF37] transition-colors cursor-pointer whitespace-nowrap';

  return (
    <footer className="bg-[#454545] text-white border-t-2 border-[#D9A441] mt-16 pb-16 md:pb-0">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-12">
        <div className="grid grid-cols-1 md:grid-cols-4 gap-10">
          <div className="md:col-span-2 space-y-4">
            {!logoError ? (
              <div className="inline-flex items-center bg-[#FFFFFF] px-3 py-1.5 rounded-lg">
                <img
                  src="/sepanta-logo.webp"
                  alt="دپارتمان املاک سپنتا"
                  referrerPolicy="no-referrer"
                  onError={() => setLogoError(true)}
                  className="h-10 w-auto max-w-[160px] object-contain"
                />
              </div>
            ) : (
              <h2 className="text-xl font-bold text-white">دپارتمان املاک سپنتا</h2>
            )}
            <p className="text-sm text-white leading-relaxed max-w-md">
              مرجع تخصصی معاملات املاک مسکونی، اداری، مشارکت در ساخت و مستغلات با ارزیابی تخصصی و استعلام دقیق مدارک فایل‌ها پیش از انتشار عمومی.
            </p>
            <div className="pt-1 text-xs text-white space-y-1.5 leading-relaxed">
              <p>
                نشانی دفتر مرکزی: {OFFICE_ADDRESS}
              </p>
              <p className="flex flex-wrap items-center gap-1.5">
                
                <a
                  href={`tel:${officePhone}`}
                  dir="ltr"
                  className="tabular-nums font-semibold text-[#D4AF37] hover:underline"
                >
                  {officePhone}
                </a>
              </p>
              <OfficeContacts footer />
            </div>
            <div className="pt-2">
              <PWAInstallButton
                label="نصب اپلیکیشن دپارتمان املاک سپنتا"
                variant="primary"
              />
            </div>
          </div>

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-white">صفحات و بخش‌های سایت</h3>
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
                  href="/partnership"
                  onClick={(e) => {
                    e.preventDefault();
                    onNavigate('/partnership');
                  }}
                  className={linkClass}
                >
                  مشارکت و ساخت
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
            <h3 className="text-sm font-semibold text-white">ارتباط و راهنمای مشتریان</h3>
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

        <div className="mt-10 pt-6 border-t border-white/15 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-white">
          <p>تمامی حقوق مادی و معنوی متعلق به گروه مهندسی و مشاوران دپارتمان املاک سپنتا است.</p>
          <p>ارزیابی حقوقی و استعلام اسناد در کلیه مراحل معامله</p>
        </div>
        <div className="mt-4 text-center text-xs text-white">
          طراحی تخصصی وب اپلیکیشن <a href="https://2mah.com" target="_blank" rel="noopener noreferrer" className="font-semibold text-[#D4AF37] hover:underline" dir="ltr">2mah.com</a>
        </div>
      </div>
    </footer>
  );
}
