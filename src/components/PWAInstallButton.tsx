import { useState } from 'react';
import { createPortal } from 'react-dom';
import { Download, Monitor, Smartphone, X } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  label?: string;
  variant?: 'primary' | 'outline' | 'compact';
  className?: string;
}

export function PWAInstallButton({
  label = 'نصب اپلیکیشن (موبایل و ویندوز)',
  variant = 'outline',
  className = '',
}: PWAInstallButtonProps) {
  const { isInstallable, isInstalled, isIOS, isDesktopWindowsOrMac, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);

  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const ok = await install();
      if (!ok) {
        setShowGuide(true);
      }
      return;
    }
    setShowGuide(true);
  };

  const baseStyles =
    variant === 'primary'
      ? 'bg-[#009F9B] text-white hover:bg-[#007E7A] border border-transparent'
      : variant === 'compact'
        ? 'bg-white text-[#007E7A] border border-[#009F9B]/40 hover:bg-[#009F9B]/10'
        : 'bg-[#F5F6F6] text-[#454545] border border-[#D9A441]/60 hover:border-[#009F9B] hover:text-[#007E7A]';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        className={`inline-flex items-center justify-center gap-2 px-3.5 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${baseStyles} ${className}`}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {showGuide && createPortal(
        <div className="fixed inset-0 z-[100] bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div role="dialog" aria-modal="true" aria-label="راهنمای نصب اپلیکیشن" dir="rtl" className="install-guide bg-white border border-slate-200 rounded-2xl w-full max-w-md p-5 sm:p-6 space-y-5 max-h-[calc(100dvh-2rem)] overflow-y-auto">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-extrabold text-[#454545]">
                نصب نسخه اپلیکیشن دپارتمان املاک سپنتا
              </h3>
              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-8 h-8 rounded-lg border border-slate-200 flex items-center justify-center text-[#454545] hover:bg-[#F5F6F6] cursor-pointer"
                aria-label="بستن"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-4 text-sm leading-7">
              {isIOS ? (
                <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4 space-y-2">
                  <div className="flex items-center gap-2 font-bold text-[#454545]">
                    <Smartphone className="w-4 h-4 text-[#009F9B]" />
                    <span>نصب روی آیفون و آیپد (Safari)</span>
                  </div>
                  <p>۱. در نوار پایین مرورگر Safari روی دکمه اشتراک‌گذاری (Share) بزنید.</p>
                  <p>۲. گزینه «Add to Home Screen» (افزودن به صفحه اصلی) را انتخاب کنید.</p>
                  <p>۳. روی «Add» بزنید تا آیکون دپارتمان املاک سپنتا روی گوشی نصب شود.</p>
                </div>
              ) : (
                <>
                  <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-[#454545]">
                      <Monitor className="w-4 h-4 text-[#009F9B]" />
                      <span>نصب روی ویندوز و دسکتاپ (Chrome / Edge)</span>
                    </div>
                    <p>
                      در نوار آدرس بالای مرورگر (سمت راست) روی آیکون نصب (Install / کامپیوتر کوچک) کلیک کنید یا از منوی سه‌نقطه مرورگر گزینه «Install دپارتمان املاک سپنتا» (یا Apps → Install this site as an app) را انتخاب نمایید.
                    </p>
                  </div>

                  <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4 space-y-2">
                    <div className="flex items-center gap-2 font-bold text-[#454545]">
                      <Smartphone className="w-4 h-4 text-[#D9A441]" />
                      <span>نصب روی گوشی اندروید و آیفون</span>
                    </div>
                    <p>
                      در اندروید (Chrome) از منوی سه‌نقطه گزینه «نصب برنامه / Install app» را بزنید. در آیفون (Safari) دکمه Share و سپس «Add to Home Screen» را انتخاب کنید.
                    </p>
                  </div>
                </>
              )}

              {isDesktopWindowsOrMac && (
                <p className="text-sm text-[#007E7A] font-medium">
                  پس از نصب روی ویندوز، میانبر دپارتمان املاک سپنتا مستقیماً در دسکتاپ و منوی Start در دسترس خواهد بود.
                </p>
              )}
            </div>

            <button
              type="button"
              onClick={() => setShowGuide(false)}
              className="w-full py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
            >
              متوجه شدم
            </button>
          </div>
        </div>, document.body
      )}
    </>
  );
}
