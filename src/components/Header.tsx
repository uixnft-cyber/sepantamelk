import { OfficeContacts } from './OfficeContacts';
import { useState } from 'react';
import { Menu, Moon, Phone, Sun, X } from 'lucide-react';
import type { AuthUser } from '../types';

interface HeaderProps {
  currentPath: string;
  onNavigate: (path: string) => void;
  authUser: AuthUser | null;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  officePhone: string;
}

export function Header({
  currentPath,
  onNavigate,
  authUser,
  theme,
  onToggleTheme,
  officePhone,
}: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [logoError, setLogoError] = useState(false);

  const navLinks = [
    { label: 'خانه', path: '/' },
    { label: 'فروش', path: '/sale' },
    { label: 'اجاره', path: '/rent' },
    { label: 'مشارکت و ساخت', path: '/partnership' },
    { label: 'تجاری', path: '/other' },
    { label: 'بیشتر بدانید', path: '/blog' },
    { label: 'درباره ما', path: '/about' },
    { label: 'تماس با ما', path: '/contact' },
  ];

  const primaryLabel =
    authUser?.role === 'consultant'
      ? 'پنل مشاور'
      : authUser?.role === 'admin'
        ? 'پنل مدیر کل'
        : 'سپردن ملک';

  const primaryTarget =
    authUser?.role === 'admin'
      ? '/admin'
      : authUser?.role === 'consultant'
        ? '/consultant'
        : '/contact';

  const handleNav = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  return (
    <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-sm border-b border-[#D9A441]/30">
      <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 h-14 md:h-16 flex items-center justify-between gap-4 lg:gap-8">
        {/* Zone 1: Brand Logo */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleNav('/');
          }}
          aria-label="دپارتمان املاک سپنتا - صفحه اصلی"
          className="inline-flex items-center gap-2 shrink-0 rounded-lg dark:bg-[#FFFFFF] dark:px-2.5 dark:py-1 transition-colors"
        >
          {!logoError ? (
            <img
              src="/sepanta-logo.webp"
              alt="دپارتمان املاک سپنتا"
              referrerPolicy="no-referrer"
              onError={() => setLogoError(true)}
              className="h-9 md:h-9 lg:h-10 w-auto max-w-[132px] lg:max-w-[148px] object-contain"
            />
          ) : (
            <span className="text-lg font-extrabold tracking-tight text-[#454545] whitespace-nowrap">
              دپارتمان املاک سپنتا
            </span>
          )}
        </a>

        {/* Zone 2: Clean single-line nav links visible on desktop/tablet (md+) */}
        <nav className="hidden xl:flex items-center gap-3 xl:gap-5 text-xs lg:text-[13px] font-medium text-[#454545]/85">
          {navLinks.map((item) => {
            const isActive =
              currentPath === item.path ||
              (item.path === '/partnership' && currentPath === '/land') || (item.path === '/blog' && currentPath.startsWith('/blog/'));
            return (
              <a
                key={item.path}
                href={item.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleNav(item.path);
                }}
                className={`whitespace-nowrap shrink-0 py-1 border-b-2 transition-colors ${
                  isActive
                    ? 'text-[#007E7A] border-[#009F9B] font-semibold'
                    : 'border-transparent hover:text-[#007E7A] hover:border-[#D9A441]'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: Theme Toggle + 1 primary action */}
        <div className="flex items-center gap-2.5 shrink-0">
          <a
            href={`tel:${officePhone}`}
            dir="ltr"
            className="hidden items-center gap-1.5 rounded-lg border border-[#D9A441]/50 px-2.5 py-2 text-xs font-semibold text-[#007E7A] hover:bg-[#F5F6F6] sm:inline-flex"
            aria-label={`تماس با دفتر دپارتمان املاک سپنتا، ${officePhone}`}
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            {officePhone}
          </a>
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'تغییر به حالت روز' : 'تغییر به حالت شب'}
            title={theme === 'dark' ? 'حالت روز' : 'حالت شب'}
            className="inline-flex items-center justify-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-200 bg-[#F5F6F6] text-[#454545] hover:border-[#D9A441] transition-colors cursor-pointer shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-[#D9A441]" />
                <span className="hidden xl:inline text-xs font-medium">روز</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[#007E7A]" />
                <span className="hidden xl:inline text-xs font-medium">شب</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={() => handleNav(primaryTarget)}
            className="hidden sm:inline-flex items-center justify-center px-4 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {primaryLabel}
          </button>

          <button
            type="button"
            onClick={() => setMobileOpen((prev) => !prev)}
            aria-label="منوی ناوبری"
            className="xl:hidden inline-flex items-center justify-center w-10 h-10 rounded-lg border border-slate-200 text-[#454545] hover:bg-[#F5F6F6] transition-colors"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileOpen && (
        <div className="xl:hidden border-t border-slate-200 bg-white px-4 py-4 space-y-1.5">
          <a
            href={`tel:${officePhone}`}
            dir="ltr"
            className="mb-2 flex items-center justify-center gap-2 rounded-lg bg-[#1D5A50] px-3 py-3 text-sm font-semibold text-white"
          >
            <Phone className="h-4 w-4" aria-hidden="true" />
            تماس با دفتر: {officePhone}
          </a>
          <div className="mb-2 rounded-lg border border-slate-200 p-3 text-sm"><OfficeContacts /></div>
          {navLinks.map((item) => (
            <a
              key={item.path}
              href={item.path}
              onClick={(e) => {
                e.preventDefault();
                handleNav(item.path);
              }}
              className={`block px-3 py-2.5 rounded-lg text-sm font-medium ${
                currentPath === item.path ||
                (item.path === '/partnership' && currentPath === '/land') || (item.path === '/blog' && currentPath.startsWith('/blog/'))
                  ? 'bg-[#009F9B]/10 text-[#007E7A]'
                  : 'text-[#454545] hover:bg-[#F5F6F6]'
              }`}
            >
              {item.label}
            </a>
          ))}
          <button
            type="button"
            onClick={() => handleNav(primaryTarget)}
            className="w-full mt-2 px-4 py-2.5 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors"
          >
            {primaryLabel}
          </button>
        </div>
      )}
    </header>
  );
}
