import { normalizeBrand } from '../data/office';
import { OfficeContacts } from './OfficeContacts';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  ArrowLeft,
  Building2,
  HardHat,
  Home,
  KeyRound,
  MessageCircle,
  Send,
  Star,
} from 'lucide-react';
import {
  CATEGORY_DESCRIPTIONS,
  CATEGORY_LABELS,
  type PropertyCategory,
  type PropertyItem,
} from '../types';
import { apiFetch, formatNumberFa } from '../utils/format';
import {
  buildGeneralInquiryMessage,
  copyMessageSilently,
  getBaleUrl,
  getRubikaUrl,
  getTelegramUrl,
  getWhatsAppUrl,
} from '../utils/messaging';
import { BlogCarousel } from './BlogCarousel';
import { LocationSearchField, MinAreaField } from './FilterSuggestFields';
import { PropertyCard } from './PropertyCard';
import { PWAInstallButton } from './PWAInstallButton';

interface LandingPageProps {
  properties: PropertyItem[];
  loading: boolean;
  onNavigate: (path: string) => void;
  onSelectProperty: (id: string) => void;
  onNotify: (title: string, description?: string) => void;
}

const HERO_IMAGE = '/src/assets/images/hero_sepanta_architecture_1797409349009.jpg';
const DEFAULT_HERO_CONTENT = {
  kicker: 'مرجع تخصصی معاملات و مشاوره املاک',
  title: 'دپارتمان املاک سپنتا',
  description: 'کلیه فایل‌های فروش، رهن و اجاره، مشارکت در ساخت و املاک تجاری پس از بررسی کارشناسی و استعلام مدارک، با اطلاعات مستند در اختیار شما قرار می‌گیرد.',
  image: HERO_IMAGE,
};
const DEFAULT_ABOUT_PREVIEW = {
  title: 'درباره دپارتمان املاک سپنتا',
  description: 'دپارتمان املاک سپنتا با تمرکز بر ارائه خدمات تخصصی در حوزه خرید، فروش و اجاره املاک، تلاش می‌کند تجربه‌ای مطمئن، شفاف و حرفه‌ای برای مشتریان فراهم کند.\n\nما با شناخت بازار املاک و توجه به نیازهای هر مشتری، مسیر انتخاب و انجام معاملات ملکی را ساده‌تر و هدفمندتر می‌کنیم.',
  buttonText: 'درباره ما بیشتر بدانید',
  image: '/about-us/1c9f94b4-b179-4215-b601-211af704e202.jpeg',
  visible: true,
};
const OFFICE_MOBILE = '09134605450';

const CATEGORY_CARDS: {
  key: PropertyCategory;
  path: string;
  image: string;
  icon: typeof Home;
}[] = [
  {
    key: 'sale',
    path: '/sale',
    image: '/src/assets/images/property_penthouse_sale_1797409349449.jpg',
    icon: Home,
  },
  {
    key: 'rent',
    path: '/rent',
    image: '/src/assets/images/property_villa_rent_1797409349134.jpg',
    icon: KeyRound,
  },
  {
    key: 'land',
    path: '/partnership',
    image: '/src/assets/images/hero_sepanta_architecture_1797409349009.jpg',
    icon: HardHat,
  },
  {
    key: 'other',
    path: '/other',
    image: '/src/assets/images/property_commercial_office_1797409350017.jpg',
    icon: Building2,
  },
];

export function LandingPage({
  properties,
  loading,
  onNavigate,
  onSelectProperty,
  onNotify,
}: LandingPageProps) {
  const [heroImgError, setHeroImgError] = useState(false);
  const [heroContent, setHeroContent] = useState(DEFAULT_HERO_CONTENT);
  const [aboutPreview, setAboutPreview] = useState(DEFAULT_ABOUT_PREVIEW);
  const [catImgErrors, setCatImgErrors] = useState<Record<string, boolean>>({});
  const [searchQuery, setSearchQuery] = useState('');
  const [searchMinArea, setSearchMinArea] = useState('');
  const [searchCategory, setSearchCategory] = useState<PropertyCategory | 'all'>('all');
  const [highlightTab, setHighlightTab] = useState<'all' | 'featured' | 'newest'>('all');

  // Lead capture form state
  const [leadName, setLeadName] = useState('');
  const [leadPhone, setLeadPhone] = useState('');
  const [leadMessage, setLeadMessage] = useState('');
  const [leadSubmitting, setLeadSubmitting] = useState(false);
  const [leadSent, setLeadSent] = useState(false);
  const [leadError, setLeadError] = useState('');

  useEffect(() => {
    let active = true;
    apiFetch<{ sections?: Array<{ key: string; content: unknown }> }>('/api/cms/homepage')
      .then(({ sections }) => {
        const candidate = sections?.find((section) => section.key === 'hero')?.content;
        if (candidate && typeof candidate === 'object' && active) {
          const content = candidate as Record<string, unknown>;
          const image = typeof content.image === 'string' &&
            (content.image.startsWith('/src/assets/images/') ||
              content.image.startsWith('/about-us/') ||
              /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]+$/.test(content.image))
            ? content.image
            : HERO_IMAGE;
          setHeroContent({
            kicker: typeof content.kicker === 'string' ? content.kicker.slice(0, 120) : DEFAULT_HERO_CONTENT.kicker,
            title: typeof content.title === 'string' ? content.title.slice(0, 180) : DEFAULT_HERO_CONTENT.title,
            description: typeof content.description === 'string' ? content.description.slice(0, 1000) : DEFAULT_HERO_CONTENT.description,
            image,
          });
        }
        const previewCandidate = sections?.find((section) => section.key === 'aboutPreview')?.content;
        if (active && previewCandidate && typeof previewCandidate === 'object') {
          const preview = previewCandidate as Record<string, unknown>;
          const previewImage = typeof preview.image === 'string' &&
            (preview.image.startsWith('/about-us/') ||
              /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]+$/.test(preview.image))
            ? preview.image
            : DEFAULT_ABOUT_PREVIEW.image;
          setAboutPreview({
            title: typeof preview.title === 'string' ? preview.title.slice(0, 120) : DEFAULT_ABOUT_PREVIEW.title,
            description: typeof preview.description === 'string' ? preview.description.slice(0, 1200) : DEFAULT_ABOUT_PREVIEW.description,
            buttonText: typeof preview.buttonText === 'string' ? preview.buttonText.slice(0, 80) : DEFAULT_ABOUT_PREVIEW.buttonText,
            image: previewImage,
            visible: preview.visible !== false,
          });
        }
      })
      .catch((cause: unknown) => {
        console.error('Unable to load published homepage content.', cause);
      });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => setHeroImgError(false), [heroContent.image]);

  const countsByCategory = useMemo(() => {
    const counts: Record<PropertyCategory, number> = { sale: 0, rent: 0, land: 0, other: 0 };
    for (const p of properties) {
      if (counts[p.category] !== undefined) counts[p.category] += 1;
    }
    return counts;
  }, [properties]);

  const featuredAndNewest = useMemo(() => {
    const list = properties.filter((p) => {
      if (highlightTab === 'featured') return Boolean(p.featured);
      if (highlightTab === 'newest') return Boolean(p.isNew);
      return Boolean(p.featured) || Boolean(p.isNew);
    });
    return [...list].sort((a, b) => {
      const scoreA = (a.featured ? 2 : 0) + (a.isNew ? 1 : 0);
      const scoreB = (b.featured ? 2 : 0) + (b.isNew ? 1 : 0);
      if (scoreA !== scoreB) return scoreB - scoreA;
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });
  }, [properties, highlightTab]);

  const searchResults = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const minAreaNum = Number(searchMinArea) || 0;
    if (!q && searchCategory === 'all' && minAreaNum <= 0) return null;
    return properties.filter((p) => {
      if (searchCategory !== 'all' && p.category !== searchCategory) return false;
      if (minAreaNum > 0 && p.area < minAreaNum) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.city.toLowerCase().includes(q) ||
        p.neighborhood.toLowerCase().includes(q) ||
        p.propertyType.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [properties, searchQuery, searchMinArea, searchCategory]);

  const handleHeroSearch = (e: FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim() && !searchMinArea && searchCategory !== 'all') {
      onNavigate(searchCategory === "land" ? "/partnership" : `/${searchCategory}`);
    }
  };

  const handleLeadSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setLeadError('');
    setLeadSubmitting(true);
    try {
      await apiFetch('/api/inquiries', {
        method: 'POST',
        body: JSON.stringify({
          visitorName: leadName,
          visitorPhone: leadPhone,
          preferredTime: 'مشاوره تلفنی از صفحه اصلی',
          message: leadMessage || 'درخواست مشاوره خرید، فروش یا سپردن فایل ملکی',
        }),
      });
      setLeadSent(true);
      onNotify(
        'درخواست شما با موفقیت ثبت شد',
        'درخواست شما در دپارتمان املاک سپنتا ثبت گردید. کارشناسان ما به‌زودی با شما تماس می‌گیرند.',
      );
      setLeadName('');
      setLeadPhone('');
      setLeadMessage('');
    } catch (err) {
      setLeadError(err instanceof Error ? err.message : 'خطا در ارسال درخواست');
    } finally {
      setLeadSubmitting(false);
    }
  };

  const handleMessengerClick = async (messenger: 'whatsapp' | 'bale' | 'rubika' | 'telegram') => {
    const msg = buildGeneralInquiryMessage(leadName, leadPhone, leadMessage);
    if (messenger === 'whatsapp') {
      window.open(getWhatsAppUrl(OFFICE_MOBILE, msg), '_blank', 'noopener,noreferrer');
      onNotify('واتساپ باز شد', 'متن درخواست شما آماده ارسال در واتساپ دپارتمان املاک سپنتا است.');
      return;
    }
    const url = messenger === 'telegram' ? getTelegramUrl(OFFICE_MOBILE) : messenger === 'bale' ? getBaleUrl(OFFICE_MOBILE) : getRubikaUrl(OFFICE_MOBILE);
    window.open(url, '_blank', 'noopener,noreferrer');
    const copied = await copyMessageSilently(msg);
    const appName = messenger === 'telegram' ? 'تلگرام' : messenger === 'bale' ? 'بله' : 'روبیکا';
    onNotify(
      `پیام‌رسان ${appName} باز شد`,
      copied
        ? `متن درخواست شما کپی شد؛ در صفحه ${appName} کافیست پیام را جای‌گذاری و ارسال کنید.`
        : `لطفاً پیام خود را در صفحه ${appName} ارسال نمایید.`,
    );
  };

  return (
    <div className="space-y-14">
      {/* HERO & TOP SEARCH/FILTER BAND WITH FADED ARCHITECTURE PHOTO BACKDROP */}
      <section className="relative bg-[#F5F6F6] border-b border-[#D9A441]/25 pt-10 lg:pt-14 pb-12">
        {/* Faded background image underneath the search & filter hero */}
        {!heroImgError && (
          <div
            className="absolute inset-0 overflow-hidden pointer-events-none select-none"
            aria-hidden="true"
          >
            <img
              src={heroContent.image}
              alt=""
              referrerPolicy="no-referrer"
              onError={() => setHeroImgError(true)}
              className="w-full h-full object-cover opacity-25"
            />
            <div className="absolute inset-0 bg-gradient-to-b from-white/80 via-[#F5F6F6]/70 to-[#F5F6F6]" />
          </div>
        )}

        <div className="relative z-10 max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8">
          <div className="relative z-30 max-w-4xl mx-auto bg-white/85 backdrop-blur-xs border border-[#D9A441]/30 rounded-2xl p-6 sm:p-9 space-y-6 shadow-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-semibold text-[#007E7A] tracking-wide">
                {normalizeBrand(heroContent.kicker) === "مرجع تخصصی معاملات و مشاوره دپارتمان املاک سپنتا" ? DEFAULT_HERO_CONTENT.kicker : normalizeBrand(heroContent.kicker)}
              </p>
              <PWAInstallButton label="نصب نسخه اپلیکیشن" variant="compact" />
            </div>

            <div className="space-y-3">
              <h1
                className="sepanta-hero-heading text-[#454545]"
                style={{ fontSize: 'clamp(1.65rem, 3.2vw, 2.65rem)' }}
              >
                {normalizeBrand(heroContent.title) === "انتخاب دقیق ملک با تایید تخصصی در دپارتمان املاک سپنتا" ? DEFAULT_HERO_CONTENT.title : normalizeBrand(heroContent.title)}
              </h1>

              <p className="text-sm sm:text-base text-[#454545]/80 leading-relaxed max-w-2xl">
                {normalizeBrand(heroContent.description).replace("زمین و املاک تجاری", "مشارکت در ساخت و املاک تجاری")}
              </p>
            </div>

            {/* Interactive Property Search & Filter with City & Area Dropdown Suggestions */}
            <form
              onSubmit={handleHeroSearch}
              className="space-y-3 bg-[#009F9B]/[0.07] p-3.5 rounded-xl border border-[#009F9B]/20"
            >
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5">
                <div className="sm:col-span-4">
                  <LocationSearchField
                    value={searchQuery}
                    onChange={setSearchQuery}
                    properties={properties}
                    placeholder="جستجو در محله، شهر، عنوان یا کد ملک..."
                  />
                </div>
                <div className="sm:col-span-3">
                  <MinAreaField
                    value={searchMinArea}
                    onChange={setSearchMinArea}
                    placeholder="حداقل متراژ (متر مربع)"
                  />
                </div>
                <div className="sm:col-span-3">
                  <select
                    value={searchCategory}
                    onChange={(e) => setSearchCategory(e.target.value as PropertyCategory | 'all')}
                    className="w-full px-3 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  >
                    <option value="all">همه بخش‌ها</option>
                    <option value="sale">فروش</option>
                    <option value="rent">اجاره</option>
                    <option value="land">مشارکت و ساخت</option>
                    <option value="other">تجاری و سایر</option>
                  </select>
                </div>
                <div className="sm:col-span-2">
                  <button
                    type="submit"
                    className="w-full h-full min-h-[42px] px-4 py-2 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors whitespace-nowrap cursor-pointer"
                  >
                    جستجو
                  </button>
                </div>
              </div>
            </form>

            {/* Customer Quick Links */}
            <div className="pt-2 border-t border-slate-200/80 flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex items-center gap-4">
                <button
                  type="button"
                  onClick={() => onNavigate('/contact')}
                  className="font-semibold text-[#007E7A] hover:underline cursor-pointer"
                >
                  مشاوره و سپردن ملک
                </button>
                <span className="text-slate-300" aria-hidden="true">|</span>
                <button
                  type="button"
                  onClick={() => onNavigate('/about')}
                  className="font-semibold text-[#454545] hover:text-[#007E7A] cursor-pointer"
                >
                  درباره دپارتمان املاک سپنتا
                </button>
              </div>
              <span className="text-[#454545]/60 tabular-nums">
                {formatNumberFa(properties.length)} فایل تاییدشده فعال
              </span>
            </div>
          </div>

          {/* 4-Column Category Navigation Strip below Hero */}
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {CATEGORY_CARDS.map(({ key, path, image, icon: Icon }) => (
              <button
                key={key}
                type="button"
                onClick={() => onNavigate(path)}
                className="group text-right bg-white border border-slate-200 hover:border-[#D9A441] rounded-xl overflow-hidden transition-all cursor-pointer flex flex-col"
              >
                <div className="aspect-[16/10] w-full bg-[#F5F6F6] overflow-hidden border-b border-slate-100">
                  {!catImgErrors[key] ? (
                    <img
                      src={image}
                      alt={`بخش ${CATEGORY_LABELS[key]}`}
                      referrerPolicy="no-referrer"
                      onError={() =>
                        setCatImgErrors((prev) => ({ ...prev, [key]: true }))
                      }
                      className="w-full h-full object-cover group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] to-[#009F9B]/10 flex items-center justify-center">
                      <Icon className="w-8 h-8 text-[#D9A441]" />
                    </div>
                  )}
                </div>

                <div className="p-4 sm:p-5 flex-1 flex items-start justify-between gap-3 w-full">
                  <div className="space-y-1.5">
                    <span className="block text-base font-bold text-[#454545] group-hover:text-[#007E7A] transition-colors">
                      بخش {CATEGORY_LABELS[key]}
                    </span>
                    <span className="block text-xs text-[#454545]/70 line-clamp-2 leading-relaxed">
                      {CATEGORY_DESCRIPTIONS[key]}
                    </span>
                    <span className="inline-block pt-1 text-xs font-semibold text-[#007E7A] tabular-nums">
                      {formatNumberFa(countsByCategory[key])} فایل فعال
                    </span>
                  </div>
                  <div className="w-9 h-9 rounded-lg bg-[#F5F6F6] border border-[#D9A441]/40 flex items-center justify-center text-[#D9A441] shrink-0">
                    <Icon className="w-4 h-4" />
                  </div>
                </div>
              </button>
            ))}
          </div>
        </div>
      </section>

      {aboutPreview.visible && (
        <section className="mx-auto w-full max-w-[1180px] px-4 sm:px-6 lg:px-8" aria-labelledby="about-preview-title">
          <div className="grid items-center gap-8 rounded-[28px] border border-[#D9A441]/25 bg-[#FBFAF7] about-preview-surface p-5 sm:p-8 md:grid-cols-2 md:gap-12 lg:p-12">
            <div className="space-y-5">
              <p className="text-xs font-semibold tracking-[0.16em] text-[#9A762F]">سپنتا · مشاور املاک شما</p>
              <h2 id="about-preview-title" className="text-2xl font-bold leading-tight text-[#263532] sm:text-3xl">
                {normalizeBrand(aboutPreview.title)}
              </h2>
              <p className="whitespace-pre-line text-sm leading-8 text-[#596461] sm:text-base">
                {normalizeBrand(aboutPreview.description)}
              </p>
              <div className="flex justify-start">
                <button
                  type="button"
                  onClick={() => onNavigate('/about')}
                  className="inline-flex items-center rounded-full bg-[#1D5A50] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#16473F]"
                >
                  {normalizeBrand(aboutPreview.buttonText)}
                </button>
              </div>
            </div>
            <img
              src={aboutPreview.image}
              alt="دپارتمان املاک سپنتا"
              className="aspect-square w-full rounded-[24px] object-cover shadow-[0_24px_70px_-35px_rgba(27,45,43,0.5)]"
            />
          </div>
        </section>
      )}

      {/* LIVE SEARCH RESULTS (when filtering in Hero) */}
      {searchResults !== null && (
        <section className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
          <div className="flex items-center justify-between gap-4 border-b border-[#D9A441]/30 pb-4">
            <div>
              <h2 className="text-2xl font-extrabold text-[#454545]">نتایج جستجوی شما</h2>
              <p className="text-xs text-[#454545]/70 tabular-nums">
                {formatNumberFa(searchResults.length)} ملک تاییدشده مطابق جستجو یافت شد
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setSearchMinArea('');
                setSearchCategory('all');
              }}
              className="px-3.5 py-2 text-xs font-semibold text-[#007E7A] bg-[#F5F6F6] border border-slate-200 rounded-lg hover:border-[#009F9B] cursor-pointer"
            >
              نمایش همه بخش‌ها
            </button>
          </div>

          {searchResults.length === 0 ? (
            <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-10 text-center text-sm text-[#454545]/75">
              فایلی مطابق با عبارت جستجو پیدا نشد. عبارت دیگری امتحان کنید.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {searchResults.map((prop) => (
                <PropertyCard key={prop.id} property={prop} onSelect={onSelectProperty} />
              ))}
            </div>
          )}
        </section>
      )}

      {/* FEATURED & NEWEST SECTION ("بخش برترین‌ها و تازه‌ترین‌ها") + CATEGORY LISTINGS */}
      {searchResults === null && (
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 space-y-16">
          {(loading ||
            properties.some((p) => Boolean(p.featured) || Boolean(p.isNew))) && (
            <section className="space-y-6">
              <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-[#D9A441]/40 pb-4">
                <div className="space-y-1">
                  <div className="inline-flex items-center gap-1.5 text-xs font-bold text-[#D9A441]">
                    <Star className="w-4 h-4 fill-[#D9A441]" />
                    <span>منتخب و ویژه دپارتمان املاک سپنتا</span>
                  </div>
                  <h2 className="text-2xl font-extrabold text-[#454545]">
                    بخش برترین‌ها و تازه‌ترین‌ها
                  </h2>
                  <p className="text-sm text-[#454545]/70">
                    فایل‌های برگزیده و جدیدترین املاک ثبت‌شده با تایید کارشناسی و مشخصات ویژه
                  </p>
                </div>

                <div className="flex items-center gap-1.5 bg-[#F5F6F6] p-1 rounded-lg border border-slate-200 shrink-0">
                  {(
                    [
                      { key: 'all', label: 'همه برترین و تازه‌ترین' },
                      { key: 'featured', label: 'برترین‌ها' },
                      { key: 'newest', label: 'تازه‌ترین‌ها' },
                    ] as const
                  ).map((tab) => (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setHighlightTab(tab.key)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                        highlightTab === tab.key
                          ? 'bg-[#009F9B] text-white'
                          : 'text-[#454545] hover:bg-white'
                      }`}
                    >
                      {tab.label}
                    </button>
                  ))}
                </div>
              </div>

              {loading ? (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                  {[1, 2, 3].map((n) => (
                    <div key={n} className="h-80 bg-[#F5F6F6] rounded-xl animate-pulse" />
                  ))}
                </div>
              ) : featuredAndNewest.length === 0 ? (
                <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-8 text-center text-sm text-[#454545]/70">
                  در این زیرمجموعه هنوز فایلی علامت‌گذاری نشده است.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                  {featuredAndNewest.slice(0, 6).map((prop) => (
                    <PropertyCard key={`hl-${prop.id}`} property={prop} onSelect={onSelectProperty} />
                  ))}
                </div>
              )}
            </section>
          )}

          {(['sale', 'rent', 'land', 'other'] as PropertyCategory[]).map((cat) => {
            const catItems = properties.filter((p) => p.category === cat).slice(0, 3);
            return (
              <section key={cat} className="space-y-6">
                <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 border-b border-slate-200 pb-4">
                  <div className="space-y-1">
                    <h2 className="text-2xl font-extrabold text-[#454545]">
                      فایل‌های تاییدشده بخش {CATEGORY_LABELS[cat]}
                    </h2>
                    <p className="text-sm text-[#454545]/70">{CATEGORY_DESCRIPTIONS[cat]}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigate(cat === "land" ? "/partnership" : `/${cat}`)}
                    className="inline-flex items-center gap-1.5 text-sm font-semibold text-[#007E7A] hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    مشاهده صفحه اختصاصی {CATEGORY_LABELS[cat]}
                    <ArrowLeft className="w-4 h-4 text-[#D9A441]" />
                  </button>
                </div>

                {loading ? (
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                    {[1, 2, 3].map((n) => (
                      <div key={n} className="h-80 bg-[#F5F6F6] rounded-xl animate-pulse" />
                    ))}
                  </div>
                ) : catItems.length === 0 ? (
                  <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-8 text-center text-sm text-[#454545]/70">
                    هنوز فایل تاییدشده‌ای در بخش {CATEGORY_LABELS[cat]} منتشر نشده است.
                  </div>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                    {catItems.map((prop) => (
                      <PropertyCard key={prop.id} property={prop} onSelect={onSelectProperty} />
                    ))}
                  </div>
                )}
              </section>
            );
          })}
        </div>
      )}

      {/* SLOW AUTO-SLIDING BLOG CAROUSEL ("بیشتر بدانید") */}
      <BlogCarousel onNavigate={onNavigate} />

      {/* LEAD CAPTURE / CONSULTATION FORM + WHATSAPP, BALE, RUBIKA */}
      <section className="max-w-[1040px] mx-auto px-4 sm:px-6 lg:px-8">
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-2xl p-6 sm:p-10 grid grid-cols-1 md:grid-cols-12 gap-8 items-start">
          <div className="md:col-span-5 space-y-4">
            <h2 className="text-2xl font-extrabold text-[#454545]">سپردن ملک یا درخواست مشاوره</h2>
            <p className="text-sm text-[#454545]/75 leading-relaxed">
              درخواست خود را ثبت کنید تا کارشناسان ما در کوتاه‌ترین زمان با شما تماس بگیرند، یا مستقیماً از طریق پیام‌رسان‌های زیر با تیم سپنتا گفتگو نمایید.
            </p>

            <div className="pt-1 space-y-3">
              <div className="text-xs text-[#454545]/85 space-y-1">
                <span className="block font-semibold text-[#454545]">
                  شماره پشتیبانی تیم دپارتمان املاک سپنتا:
                </span>
                <OfficeContacts />
              </div>
              <span className="block text-xs font-semibold text-[#454545]">
                ارتباط مستقیم در پیام‌رسان‌ها:
              </span>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleMessengerClick('whatsapp')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
                >
                  <MessageCircle className="w-3.5 h-3.5" />
                  واتساپ
                </button>
                <button
                  type="button"
                  onClick={() => handleMessengerClick('bale')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#D9A441]" />
                  بله
                </button>
                <button
                  type="button"
                  onClick={() => handleMessengerClick('rubika')}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-[#454545] bg-white border border-[#D9A441]/60 rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5 text-[#009F9B]" />
                  روبیکا
                </button>
                <button type="button" onClick={() => handleMessengerClick('telegram')} className="inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold text-white bg-[#176A9C] rounded-lg hover:bg-[#12577F] cursor-pointer">
                  <Send className="w-3.5 h-3.5" /> تلگرام
                </button>
              </div>
            </div>
          </div>

          <form onSubmit={handleLeadSubmit} className="md:col-span-7 space-y-3">
            {leadSent ? (
              <div className="bg-white border border-[#009F9B] rounded-xl p-5 text-sm text-[#454545] space-y-2">
                <p className="font-bold text-[#007E7A]">درخواست مشاوره شما ثبت شد.</p>
                <p className="text-xs text-[#454545]/80">
                  در اسرع وقت تیم کارشناسی دپارتمان املاک سپنتا با شما تماس خواهد گرفت.
                </p>
                <button
                  type="button"
                  onClick={() => setLeadSent(false)}
                  className="text-xs font-semibold text-[#007E7A] underline cursor-pointer"
                >
                  ارسال پیام جدید
                </button>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <input
                    type="text"
                    required
                    value={leadName}
                    onChange={(e) => setLeadName(e.target.value)}
                    placeholder="نام و نام خانوادگی"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                  <input
                    type="tel"
                    required
                    value={leadPhone}
                    onChange={(e) => setLeadPhone(e.target.value)}
                    placeholder="شماره تماس"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                </div>
                <textarea
                  rows={2}
                  value={leadMessage}
                  onChange={(e) => setLeadMessage(e.target.value)}
                  placeholder="نوع درخواست (مثلاً فروش آپارتمان در سعادت‌آباد یا خرید زمین)..."
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
                {leadError && <p className="text-xs text-red-600">{leadError}</p>}
                <button
                  type="submit"
                  disabled={leadSubmitting}
                  className="px-6 py-2.5 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
                >
                  {leadSubmitting ? 'در حال ارسال...' : 'ثبت درخواست تماس'}
                </button>
              </>
            )}
          </form>
        </div>
      </section>
    </div>
  );
}
