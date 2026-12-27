import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  Clock,
  Scale,
  Search,
} from 'lucide-react';
import {
  BLOG_CATEGORIES,
  type BlogArticle,
  type BlogCategory,
} from '../data/blogArticles';
import { useBlogArticles } from '../utils/useBlogArticles';
import { formatNumberFa } from '../utils/format';

interface BlogPageProps {
  selectedSlug?: string | null;
  onNavigate: (path: string) => void;
}

export function BlogPage({ selectedSlug, onNavigate }: BlogPageProps) {
  const {articles,loading,error} = useBlogArticles();
  const [activeCategory, setActiveCategory] = useState<BlogCategory | 'all'>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [brokenImages, setBrokenImages] = useState<Record<string, boolean>>({});

  const selectedArticle: BlogArticle | undefined = useMemo(() => {
    if (!selectedSlug) return undefined;
    return articles.find((item) => item.slug === selectedSlug);
  }, [selectedSlug, articles]);

  const filteredArticles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return articles.filter((article) => {
      if (activeCategory !== 'all' && article.category !== activeCategory) {
        return false;
      }
      if (!q) return true;
      return (
        article.title.toLowerCase().includes(q) ||
        article.summary.toLowerCase().includes(q) ||
        article.legalBasis.toLowerCase().includes(q) ||
        article.category.toLowerCase().includes(q)
      );
    });
  }, [activeCategory, searchQuery, articles]);

  const relatedArticles = useMemo(() => {
    if (!selectedArticle) return [];
    const sameCat = articles.filter(
      (item) => item.id !== selectedArticle.id && item.category === selectedArticle.category,
    );
    const others = articles.filter(
      (item) => item.id !== selectedArticle.id && item.category !== selectedArticle.category,
    );
    return [...sameCat, ...others].slice(0, 3);
  }, [selectedArticle, articles]);

  useEffect(() => {
    if (!selectedArticle) return;
    const previous = document.title;
    const article = selectedArticle as BlogArticle & {seoTitle?:string;seoDescription?:string};
    document.title = article.seoTitle || article.title;
    const meta = document.querySelector('meta[name="description"]');
    const old = meta?.getAttribute('content');
    meta?.setAttribute('content',article.seoDescription || article.summary);
    return () => {document.title=previous; if(old!=null)meta?.setAttribute('content',old);};
  }, [selectedArticle]);
  if (loading || error) return <p className="p-12 text-center" role="status">{loading?'در حال دریافت مطالب…':'دریافت مطالب ناموفق بود. صفحه را تازه کنید.'}</p>;
  // Article Detail View (/blog/:slug)
  if (selectedSlug) {
    if (!selectedArticle) {
      return (
        <div className="max-w-[900px] mx-auto px-4 py-16 text-center space-y-4">
          <h1 className="text-2xl font-extrabold text-[#454545]">مطلب مورد نظر یافت نشد</h1>
          <p className="text-sm text-[#454545]/75">
            ممکن است نشانی مقاله تغییر کرده باشد. مطالب منتشرشده در بخش بیشتر بدانید قابل مشاهده است.
          </p>
          <button
            type="button"
            onClick={() => onNavigate('/blog')}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer"
          >
            بازگشت به فهرست بیشتر بدانید
          </button>
        </div>
      );
    }

    return (
      <article className="max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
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
              onClick={() => onNavigate('/blog')}
              className="hover:text-[#007E7A] cursor-pointer"
            >
              بیشتر بدانید
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-[#007E7A] font-semibold">{selectedArticle.category}</span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('/blog')}
            className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#454545] hover:text-[#007E7A] cursor-pointer"
          >
            <ArrowRight className="w-4 h-4 text-[#D9A441]" />
            بازگشت به همه مطالب
          </button>
        </div>

        {/* Title & Metadata */}
        <header className="space-y-4">
          <div className="flex items-center flex-wrap gap-2 text-xs text-[#454545]/75">
            <span className="font-bold text-[#007E7A]">{selectedArticle.category}</span>
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1">
              <Clock className="w-3.5 h-3.5 text-[#D9A441]" />
              {selectedArticle.readTime}
            </span>
          </div>

          <h1 className="text-2xl sm:text-3xl lg:text-[2rem] font-extrabold text-[#454545] leading-snug">
            {selectedArticle.title}
          </h1>

          <p className="text-sm sm:text-base text-[#454545]/80 leading-relaxed">
            {selectedArticle.summary}
          </p>
        </header>

        {/* Featured Editorial Photo */}
        <div className="aspect-[16/9] max-h-[430px] w-full rounded-2xl overflow-hidden bg-[#F5F6F6] border border-slate-200">
          {!brokenImages[selectedArticle.id] ? (
            <img
              src={selectedArticle.image}
              alt={selectedArticle.title}
              referrerPolicy="no-referrer"
              onError={() =>
                setBrokenImages((prev) => ({ ...prev, [selectedArticle.id]: true }))
              }
              className="w-full h-full object-cover"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] to-[#009F9B]/10 flex flex-col items-center justify-center">
              <BookOpen className="w-12 h-12 text-[#D9A441] mb-2" />
              <span className="text-sm font-bold text-[#454545]">{selectedArticle.category}</span>
            </div>
          )}
        </div>

        {/* Legal Basis Box */}
        {selectedArticle.legalBasis && <div className="bg-[#F5F6F6] border-r-4 border-[#009F9B] border-y border-l border-slate-200 rounded-xl p-5 flex items-start gap-3">
          <Scale className="w-5 h-5 text-[#D9A441] shrink-0 mt-0.5" />
          <div className="space-y-1">
            <span className="block text-xs font-bold text-[#007E7A]">
              مستند قانونی و چارچوب مقررات در ایران
            </span>
            <p className="text-sm font-semibold text-[#454545]">{selectedArticle.legalBasis}</p>
          </div>
        </div>

        }
        {/* Article Sections */}
        <div className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 space-y-7">
          {selectedArticle.sections.map((section, idx) => (
            <section key={idx} className="space-y-2.5">
              <h2 className="text-lg sm:text-xl font-extrabold text-[#454545]">
                {section.heading}
              </h2>
              <p className="text-sm sm:text-[15px] text-[#454545]/85 leading-8">
                {section.body}
              </p>
            </section>
          ))}
        </div>

        {/* Key Takeaways */}
        <section className="bg-[#F5F6F6] border border-[#D9A441]/40 rounded-2xl p-6 sm:p-7 space-y-4">
          <h2 className="text-base sm:text-lg font-extrabold text-[#454545]">
            نکات کلیدی و توصیه‌های اجرایی پیش از امضای قرارداد
          </h2>
          <ul className="space-y-2.5">
            {selectedArticle.keyTakeaways.map((point, idx) => (
              <li
                key={idx}
                className="flex items-start gap-2.5 text-sm text-[#454545]/85 leading-relaxed"
              >
                <CheckCircle2 className="w-4 h-4 text-[#009F9B] shrink-0 mt-1" />
                <span>{point}</span>
              </li>
            ))}
          </ul>
        </section>

        {/* CTA Banner */}
        <section className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-[#454545]">
              نیاز به مشاوره تخصصی یا بررسی مدارک ملک دارید؟
            </h3>
            <p className="text-xs text-[#454545]/75">
              کارشناسان حقوقی و معاملاتی دپارتمان املاک سپنتا پیش از هرگونه پرداخت وجه یا امضای مبایعه‌نامه همراه شما هستند.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('/contact')}
              className="px-4 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer"
            >
              درخواست مشاوره تلفنی
            </button>
            <button
              type="button"
              onClick={() => onNavigate('/sale')}
              className="px-4 py-2.5 text-xs font-semibold text-[#454545] bg-[#F5F6F6] border border-slate-200 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] transition-colors cursor-pointer"
            >
              مشاهده فایل‌های ملک
            </button>
          </div>
        </section>

        {/* Related Articles */}
        <section className="space-y-4 pt-4 border-t border-slate-200">
          <h2 className="text-lg font-extrabold text-[#454545]">مطالب مرتبط در بیشتر بدانید</h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
            {relatedArticles.map((rel) => (
              <button
                key={rel.id}
                type="button"
                onClick={() => onNavigate(`/blog/${rel.slug}`)}
                className="group text-right bg-white border border-slate-200 hover:border-[#D9A441] rounded-xl overflow-hidden transition-colors cursor-pointer flex flex-col"
              >
                <div className="aspect-[16/9] w-full bg-[#F5F6F6] overflow-hidden border-b border-slate-100">
                  {!brokenImages[`rel-${rel.id}`] ? (
                    <img
                      src={rel.image}
                      alt={rel.title}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setBrokenImages((prev) => ({ ...prev, [`rel-${rel.id}`]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center">
                      <BookOpen className="w-7 h-7 text-[#D9A441]" />
                    </div>
                  )}
                </div>
                <div className="p-4 space-y-2 flex-1 flex flex-col justify-between">
                  <div className="space-y-1.5">
                    <span className="block text-[11px] font-semibold text-[#007E7A]">
                      {rel.category} · {rel.readTime}
                    </span>
                    <h3 className="text-sm font-bold text-[#454545] group-hover:text-[#007E7A] line-clamp-2 leading-snug">
                      {rel.title}
                    </h3>
                  </div>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#007E7A] pt-1">
                    مطالعه مطلب
                    <ArrowLeft className="w-3.5 h-3.5 text-[#D9A441]" />
                  </span>
                </div>
              </button>
            ))}
          </div>
        </section>
      </article>
    );
  }

  // Blog List View (/blog)
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Header */}
      <div className="border-b border-[#D9A441]/30 pb-6 space-y-3">
        <p className="text-xs font-semibold text-[#007E7A]">
          بیشتر بدانید · مرجع قوانین و مقررات معاملات ملکی در ایران
        </p>
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
          <div className="space-y-2">
            <h1 className="text-2xl sm:text-3xl font-extrabold text-[#454545]">
              وبلاگ تخصصی املاک و قوانین ثبتی سپنتا
            </h1>
            <p className="text-sm text-[#454545]/75 max-w-3xl leading-relaxed">
              مجموعه مقالات کاربردی درباره قانون الزام به ثبت رسمی معاملات، سامانه کاتب و خودنویس، قواعد رهن و اجاره، انتقال سند، پیش‌فروش، مشارکت در ساخت، مالیات و تعهدات قانونی طرفین معامله.
            </p>
          </div>
          <span className="text-xs font-semibold text-[#007E7A] tabular-nums shrink-0">
            {formatNumberFa(filteredArticles.length)} از {formatNumberFa(articles.length)} مقاله
          </span>
        </div>
      </div>

      {/* Category Tabs & Search */}
      <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setActiveCategory('all')}
            className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
              activeCategory === 'all'
                ? 'bg-[#009F9B] text-white border-[#009F9B]'
                : 'bg-white text-[#454545] border-slate-200 hover:border-[#009F9B]'
            }`}
          >
            همه مطالب ({formatNumberFa(articles.length)})
          </button>
          {BLOG_CATEGORIES.map((cat) => {
            const count = articles.filter((a) => a.category === cat).length;
            const active = activeCategory === cat;
            return (
              <button
                key={cat}
                type="button"
                onClick={() => setActiveCategory(cat)}
                className={`px-3.5 py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#009F9B] text-white border-[#009F9B]'
                    : 'bg-white text-[#454545] border-slate-200 hover:border-[#009F9B]'
                }`}
              >
                {cat} ({formatNumberFa(count)})
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-72 shrink-0">
          <Search className="w-4 h-4 text-[#D9A441] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو در قوانین، سند، اجاره..."
            className="w-full pr-9 pl-3 py-2 text-xs sm:text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
          />
        </div>
      </div>

      {/* Articles Grid */}
      {filteredArticles.length === 0 ? (
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <p className="text-sm font-semibold text-[#454545]">
            مقاله‌ای مطابق با جستجوی شما یافت نشد.
          </p>
          <button
            type="button"
            onClick={() => {
              setActiveCategory('all');
              setSearchQuery('');
            }}
            className="px-4 py-2 text-xs font-semibold text-[#007E7A] bg-white border border-slate-200 rounded-lg hover:border-[#009F9B] cursor-pointer"
          >
            نمایش همه مطالب
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filteredArticles.map((article) => (
            <article
              key={article.id}
              className="group bg-white border border-slate-200 hover:border-[#D9A441] rounded-xl overflow-hidden transition-colors flex flex-col"
            >
              <button
                type="button"
                onClick={() => onNavigate(`/blog/${article.slug}`)}
                className="block aspect-[16/9] w-full bg-[#F5F6F6] overflow-hidden border-b border-slate-100 cursor-pointer text-right"
              >
                {!brokenImages[article.id] ? (
                  <img
                    src={article.image}
                    alt={article.title}
                    referrerPolicy="no-referrer"
                    onError={() =>
                      setBrokenImages((prev) => ({ ...prev, [article.id]: true }))
                    }
                    className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                  />
                ) : (
                  <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] to-[#009F9B]/10 flex flex-col items-center justify-center">
                    <BookOpen className="w-8 h-8 text-[#D9A441]" />
                  </div>
                )}
              </button>

              <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                <div className="space-y-2.5">
                  <div className="flex items-center gap-2 text-[11px] text-[#454545]/70">
                    <span className="font-bold text-[#007E7A]">{article.category}</span>
                    <span aria-hidden="true">·</span>
                    <span>{article.readTime}</span>
                  </div>

                  <button
                    type="button"
                    onClick={() => onNavigate(`/blog/${article.slug}`)}
                    className="block text-right cursor-pointer"
                  >
                    <h2 className="text-base font-extrabold text-[#454545] group-hover:text-[#007E7A] transition-colors line-clamp-2 leading-snug">
                      {article.title}
                    </h2>
                  </button>

                  <p className="text-xs text-[#454545]/75 line-clamp-3 leading-relaxed">
                    {article.summary}
                  </p>
                </div>

                <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                  <span className="text-[11px] text-[#454545]/60 truncate">
                    {article.legalBasis}
                  </span>
                  <button
                    type="button"
                    onClick={() => onNavigate(`/blog/${article.slug}`)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#007E7A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    مطالعه
                    <ArrowLeft className="w-3.5 h-3.5 text-[#D9A441]" />
                  </button>
                </div>
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
}
