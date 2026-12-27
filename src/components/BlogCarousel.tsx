import { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
} from 'lucide-react';
import { useBlogArticles } from '../utils/useBlogArticles';

interface BlogCarouselProps {
  onNavigate: (path: string) => void;
}

export function BlogCarousel({ onNavigate }: BlogCarouselProps) {
  const {articles,loading,error} = useBlogArticles();
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [isHovered, setIsHovered] = useState(false);
  const [isUserPaused, setIsUserPaused] = useState(false);
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  // Duplicate list so seamless infinite slow scroll wraps smoothly
  const slides = [...articles, ...articles];

  useEffect(() => {
    const container = trackRef.current;
    if (!container) return;

    let rafId = 0;
    let lastTime = performance.now();
    // Gentle slow drift: ~22px per second so headlines are effortless to read
    const pixelsPerSecond = 22;
    let carry = 0;

    const tick = (now: number) => {
      const dt = Math.min(now - lastTime, 64);
      lastTime = now;

      if (!isHovered && !isUserPaused && container) {
        const halfWidth = container.scrollWidth / 2;
        if (halfWidth > 0) {
          carry += (pixelsPerSecond * dt) / 1000;
          if (carry >= 1) {
            const step = Math.floor(carry);
            carry -= step;
            container.scrollLeft += step;
            if (container.scrollLeft >= halfWidth) {
              container.scrollLeft -= halfWidth;
            }
          }
        }
      }

      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isHovered, isUserPaused, articles.length]);

  const handleStep = (direction: 'prev' | 'next') => {
    const container = trackRef.current;
    if (!container) return;
    const stepSize = 340;
    const halfWidth = container.scrollWidth / 2;
    if (direction === 'prev' && container.scrollLeft < stepSize && halfWidth > 0) {
      container.scrollLeft += halfWidth;
    }
    container.scrollBy({
      left: direction === 'next' ? stepSize : -stepSize,
      behavior: 'smooth',
    });
  };

  if (loading || error || !articles.length) return null;
  return (
    <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
        <div className="space-y-1">
          <p className="text-xs font-semibold text-[#007E7A]">
            بیشتر بدانید · قوانین خرید، فروش، اجاره و اسناد رسمی
          </p>
          <h2 className="text-2xl font-extrabold text-[#454545]">
            راهنمای حقوقی و قوانین املاک در ایران
          </h2>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => handleStep('prev')}
            aria-label="اسلاید قبلی"
            className="w-9 h-9 rounded-lg border border-slate-200 bg-[#F5F6F6] text-[#454545] hover:border-[#D9A441] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setIsUserPaused((prev) => !prev)}
            aria-label={isUserPaused ? 'ادامه حرکت خودکار' : 'توقف موقت اسلایدر'}
            title={isUserPaused ? 'پخش اسلایدر' : 'توقف اسلایدر'}
            className="w-9 h-9 rounded-lg border border-slate-200 bg-[#F5F6F6] text-[#454545] hover:border-[#D9A441] flex items-center justify-center cursor-pointer transition-colors"
          >
            {isUserPaused ? (
              <Play className="w-3.5 h-3.5 text-[#007E7A]" />
            ) : (
              <Pause className="w-3.5 h-3.5 text-[#D9A441]" />
            )}
          </button>
          <button
            type="button"
            onClick={() => handleStep('next')}
            aria-label="اسلاید بعدی"
            className="w-9 h-9 rounded-lg border border-slate-200 bg-[#F5F6F6] text-[#454545] hover:border-[#D9A441] flex items-center justify-center cursor-pointer transition-colors"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>

          <button
            type="button"
            onClick={() => onNavigate('/blog')}
            className="inline-flex items-center gap-1.5 mr-2 text-xs sm:text-sm font-semibold text-[#007E7A] hover:underline whitespace-nowrap cursor-pointer"
          >
            مشاهده همه مطالب
            <ArrowLeft className="w-4 h-4 text-[#D9A441]" />
          </button>
        </div>
      </div>

      {/* Smooth slow slider container: dir="ltr" ensures consistent scrollLeft wrap; cards render dir="rtl" */}
      <div
        ref={trackRef}
        dir="ltr"
        onMouseEnter={() => setIsHovered(true)}
        onMouseLeave={() => setIsHovered(false)}
        onTouchStart={() => setIsHovered(true)}
        onTouchEnd={() => setIsHovered(false)}
        className="flex gap-5 overflow-x-auto no-scrollbar pb-2 select-none"
      >
        {slides.map((article, idx) => (
          <article
            key={`${article.id}-${idx}`}
            dir="rtl"
            onClick={() => onNavigate(`/blog/${article.slug}`)}
            className="group w-[290px] sm:w-[320px] shrink-0 bg-white border border-slate-200 hover:border-[#D9A441] rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col"
          >
            <div className="aspect-[16/9] w-full bg-[#F5F6F6] overflow-hidden border-b border-slate-100">
              {!brokenImages[`slide-${article.id}-${idx}`] ? (
                <img
                  src={article.image}
                  alt={article.title}
                  referrerPolicy="no-referrer"
                  loading="lazy"
                  onError={() =>
                    setBrokenImages((prev) => ({
                      ...prev,
                      [`slide-${article.id}-${idx}`]: true,
                    }))
                  }
                  className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                />
              ) : (
                <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] to-[#009F9B]/10 flex items-center justify-center">
                  <BookOpen className="w-7 h-7 text-[#D9A441]" />
                </div>
              )}
            </div>

            <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
              <div className="space-y-1.5">
                <div className="flex items-center gap-1.5 text-[11px] text-[#454545]/70">
                  <span className="font-bold text-[#007E7A]">{article.category}</span>
                  <span aria-hidden="true">·</span>
                  <span>{article.readTime}</span>
                </div>
                <h3 className="text-sm font-extrabold text-[#454545] group-hover:text-[#007E7A] transition-colors line-clamp-2 leading-snug">
                  {article.title}
                </h3>
                <p className="text-xs text-[#454545]/75 line-clamp-2 leading-relaxed">
                  {article.summary}
                </p>
              </div>

              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#007E7A] pt-1">
                مطالعه راهنمای قانونی
                <ArrowLeft className="w-3.5 h-3.5 text-[#D9A441]" />
              </span>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
