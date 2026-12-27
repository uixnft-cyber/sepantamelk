import { useEffect, useState, type ChangeEvent } from 'react';
import { ArrowDown, ArrowUp, ImagePlus, Trash2 } from 'lucide-react';
import { apiFetch } from '../utils/format';
import { compressImageUnder1MB } from '../utils/imageCompression';

const FIRST_IMAGE = '/about-us/1c9f94b4-b179-4215-b601-211af704e202.jpeg';
const SECOND_IMAGE = '/about-us/6a0c12a7-049c-4736-963b-c01829baf9ad.jpeg';

interface HeroContent {
  kicker: string;
  title: string;
  description: string;
  image: string;
}

interface PreviewContent {
  title: string;
  description: string;
  buttonText: string;
  image: string;
  visible: boolean;
}

interface AboutContent {
  title: string;
  paragraph1: string;
  paragraph2: string;
  image: string;
  visible: boolean;
}

interface CmsSection {
  key: string;
  content: unknown;
  status?: string;
  sort_order?: number;
}

const DEFAULT_HERO: HeroContent = {
  kicker: 'مرجع تخصصی معاملات و مشاوره املاک',
  title: 'دپارتمان املاک سپنتا',
  description: 'کلیه فایل‌های فروش، رهن و اجاره، مشارکت در ساخت و املاک تجاری پس از بررسی کارشناسی و استعلام مدارک، با اطلاعات مستند در اختیار شما قرار می‌گیرد.',
  image: '/src/assets/images/hero_sepanta_architecture_1797409349009.jpg',
};

const DEFAULT_PREVIEW: PreviewContent = {
  title: 'درباره دپارتمان املاک سپنتا',
  description: 'دپارتمان املاک سپنتا با تمرکز بر ارائه خدمات تخصصی در حوزه خرید، فروش و اجاره املاک، تلاش می‌کند تجربه‌ای مطمئن، شفاف و حرفه‌ای برای مشتریان فراهم کند.\n\nما با شناخت بازار املاک و توجه به نیازهای هر مشتری، مسیر انتخاب و انجام معاملات ملکی را ساده‌تر و هدفمندتر می‌کنیم.',
  buttonText: 'درباره ما بیشتر بدانید',
  image: FIRST_IMAGE,
  visible: true,
};

const DEFAULT_INTRO: AboutContent = {
  title: 'درباره دپارتمان املاک سپنتا',
  paragraph1: 'دپارتمان املاک سپنتا با تمرکز بر ارائه خدمات تخصصی در حوزه خرید، فروش و اجاره املاک، تلاش می‌کند تجربه‌ای مطمئن، شفاف و حرفه‌ای برای مشتریان فراهم کند.',
  paragraph2: 'ما با شناخت بازار املاک و توجه به نیازهای هر مشتری، اطلاعات و گزینه‌های مرتبط را در اختیار او قرار می‌دهیم تا مسیر انتخاب و انجام معامله روشن‌تر و هدفمندتر باشد.',
  image: FIRST_IMAGE,
  visible: true,
};

const DEFAULT_SERVICES: AboutContent = {
  title: 'خدمات ملکی، متناسب با نیاز شما',
  paragraph1: 'خدمات ما زمینه‌های خرید و فروش ملک، اجاره مسکونی، مشارکت در ساخت و امور املاک تجاری را در بر می‌گیرد. همچنین برای بررسی گزینه‌ها و تصمیم‌گیری آگاهانه، مشاوره ملکی ارائه می‌کنیم.',
  paragraph2: 'ثبت، معرفی و بازاریابی فایل‌های ملکی، پشتیبانی مشتریان در مسیر پیگیری و هماهنگی، و ارائه خدمات حرفه‌ای مدیریت ملک نیز بخشی از خدمات قابل ارائه دپارتمان املاک سپنتاست.',
  image: SECOND_IMAGE,
  visible: true,
};

function objectContent(section: CmsSection | undefined): Record<string, unknown> | null {
  if (!section?.content || typeof section.content !== 'object' || Array.isArray(section.content)) return null;
  return section.content as Record<string, unknown>;
}

function text(value: unknown, fallback: string): string {
  return typeof value === 'string' ? value : fallback;
}

function isImagePath(value: unknown): value is string {
  return typeof value === 'string' && (
    value.startsWith('/src/assets/images/') ||
    value.startsWith('/about-us/') ||
    /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]+$/.test(value)
  );
}

function readHero(section: CmsSection | undefined): HeroContent {
  const content = objectContent(section);
  if (!content) return DEFAULT_HERO;
  return {
    kicker: text(content.kicker, DEFAULT_HERO.kicker),
    title: text(content.title, DEFAULT_HERO.title),
    description: text(content.description, DEFAULT_HERO.description),
    image: isImagePath(content.image) ? content.image : DEFAULT_HERO.image,
  };
}

function readPreview(section: CmsSection | undefined): PreviewContent {
  const content = objectContent(section);
  if (!content) return DEFAULT_PREVIEW;
  return {
    title: text(content.title, DEFAULT_PREVIEW.title),
    description: text(content.description, DEFAULT_PREVIEW.description),
    buttonText: text(content.buttonText, DEFAULT_PREVIEW.buttonText),
    image: isImagePath(content.image) ? content.image : DEFAULT_PREVIEW.image,
    visible: content.visible !== false,
  };
}

function readAbout(section: CmsSection | undefined, fallback: AboutContent): AboutContent {
  const content = objectContent(section);
  if (!content) return fallback;
  return {
    title: text(content.title, fallback.title),
    paragraph1: text(content.paragraph1, fallback.paragraph1),
    paragraph2: text(content.paragraph2, fallback.paragraph2),
    image: isImagePath(content.image) ? content.image : fallback.image,
    visible: content.visible !== false,
  };
}

type GalleryItem = { image: string; caption: string };
type GalleryContent = { visible: boolean; images: GalleryItem[] };
const EMPTY_GALLERY: GalleryContent = { visible: true, images: [] };
function readGallery(section: CmsSection | undefined): GalleryContent {
  const content = objectContent(section);
  return { visible: content?.visible !== false, images: Array.isArray(content?.images)
    ? content.images.slice(0,12).filter((it): it is GalleryItem => Boolean(it && typeof it === 'object' && isImagePath(it.image) && typeof it.caption === 'string')) : [] };
}
export function WebsiteContentPanel() {
  const [hero, setHero] = useState(DEFAULT_HERO);
  const [preview, setPreview] = useState(DEFAULT_PREVIEW);
  const [intro, setIntro] = useState(DEFAULT_INTRO);
  const [services, setServices] = useState(DEFAULT_SERVICES);
  const [buildingGallery, setBuildingGallery] = useState<GalleryContent>(EMPTY_GALLERY);
  const [holdingGallery, setHoldingGallery] = useState<GalleryContent>(EMPTY_GALLERY);
  const [officePhone, setOfficePhone] = useState('03131301095');
  const [aboutOrder, setAboutOrder] = useState<('intro' | 'services')[]>(['intro', 'services']);
  const [homeStatus, setHomeStatus] = useState('draft');
  const [aboutStatus, setAboutStatus] = useState('draft');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const [previewMode, setPreviewMode] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([
      apiFetch<{ page?: { status?: string } | null; sections?: CmsSection[] }>('/api/admin/cms/home'),
      apiFetch<{ page?: { status?: string } | null; sections?: CmsSection[] }>('/api/admin/cms/about'),
    ])
      .then(([home, about]) => {
        if (!active) return;
        const homeSections = home.sections || [];
        const aboutSections = about.sections || [];
        setHero(readHero(homeSections.find((section) => section.key === 'hero')));
        setPreview(readPreview(homeSections.find((section) => section.key === 'aboutPreview')));
        setOfficePhone(text(
          objectContent(homeSections.find((section) => section.key === 'officeContact'))?.officePhone,
          '03131301095',
        ));
        setIntro(readAbout(aboutSections.find((section) => section.key === 'intro'), DEFAULT_INTRO));
        setServices(readAbout(aboutSections.find((section) => section.key === 'services'), DEFAULT_SERVICES));
        setBuildingGallery(readGallery(aboutSections.find(s => s.key === 'buildingGallery')));
        setHoldingGallery(readGallery(aboutSections.find(s => s.key === 'holdingGallery')));
        const ordered = aboutSections
          .filter((section) => section.key === 'intro' || section.key === 'services')
          .sort((left, right) => (left.sort_order || 0) - (right.sort_order || 0))
          .map((section) => section.key as 'intro' | 'services');
        if (ordered.length === 2) setAboutOrder(ordered);
        setHomeStatus(home.page?.status || 'draft');
        setAboutStatus(about.page?.status || 'draft');
      })
      .catch((cause: unknown) => {
        if (active) setMessage(cause instanceof Error ? cause.message : 'بارگذاری محتوای سایت ناموفق بود.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const uploadImage = async (
    event: ChangeEvent<HTMLInputElement>,
    onUploaded: (url: string) => void,
  ) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setMessage('یک تصویر معتبر انتخاب کنید.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setMessage('حجم تصویر اولیه نباید بیشتر از ۱۵ مگابایت باشد.');
      return;
    }
    setSaving(true);
    setMessage('');
    try {
      const { dataUrl } = await compressImageUnder1MB(file);
      const uploaded = await apiFetch<{ url: string }>('/api/v1/media/upload', {
        method: 'POST',
        body: JSON.stringify({ filename: file.name, dataUrl }),
      });
      onUploaded(uploaded.url);
      setMessage('تصویر با موفقیت در فضای رسانه بارگذاری شد.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'بارگذاری تصویر ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const saveSection = async (
    slug: 'home' | 'about',
    key: string,
    content: object,
    sortOrder: number,
  ) => {
    await apiFetch(`/api/admin/cms/${slug}/sections`, {
      method: 'PUT',
      body: JSON.stringify({ key, content, sortOrder }),
    });
  };

  const runSave = async (slug: 'home' | 'about', action: 'draft' | 'publish' | 'hide' | 'restore') => {
    setSaving(true);
    setMessage('');
    try {
      if (slug === 'home') {
        await Promise.all([
          saveSection('home', 'hero', hero, 0),
          saveSection('home', 'aboutPreview', preview, 3),
          saveSection('home', 'officeContact', { officePhone }, 4),
        ]);
      } else {
        await Promise.all([
          ...aboutOrder.map((key, index) =>
            saveSection('about', key, key === 'intro' ? intro : services, index),
          ),
          saveSection('about', 'buildingGallery', buildingGallery, 2),
          saveSection('about', 'holdingGallery', holdingGallery, 3),
        ]);
      }
      if (action !== 'draft') {
        await apiFetch(`/api/admin/cms/${slug}/${action}`, { method: 'POST' });
        if (slug === 'home') setHomeStatus(action === 'publish' ? 'published' : action === 'hide' ? 'hidden' : 'draft');
        else setAboutStatus(action === 'publish' ? 'published' : action === 'hide' ? 'hidden' : 'draft');
      } else {
        if (slug === 'home') setHomeStatus('draft');
        else setAboutStatus('draft');
      }
      setMessage(
        action === 'publish'
          ? 'محتوا منتشر شد.'
          : action === 'hide'
            ? 'صفحه از انتشار خارج شد.'
            : action === 'restore'
              ? 'صفحه به پیش‌نویس بازگردانده شد.'
              : 'پیش‌نویس در پایگاه داده ذخیره شد.',
      );
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'ذخیره محتوای سایت ناموفق بود.');
    } finally {
      setSaving(false);
    }
  };

  const moveAboutSection = (index: number, direction: -1 | 1) => {
    const target = index + direction;
    if (target < 0 || target >= aboutOrder.length) return;
    setAboutOrder((current) => {
      const next = [...current];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });
  };

  if (loading) return <div className="rounded-xl bg-white p-8 text-sm">در حال بارگذاری محتوای سایت…</div>;

  const fieldClass = 'w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm';
  const actions = (slug: 'home' | 'about') => (
    <div className="mt-5 flex flex-wrap gap-2">
      <button type="button" disabled={saving} onClick={() => void runSave(slug, 'draft')} className="rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold disabled:opacity-50">
        ذخیره پیش‌نویس
      </button>
      <button type="button" disabled={saving} onClick={() => void runSave(slug, 'publish')} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">
        انتشار
      </button>
      <button type="button" disabled={saving} onClick={() => void runSave(slug, 'hide')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-50">
        پنهان‌سازی صفحه
      </button>
      <button type="button" disabled={saving} onClick={() => void runSave(slug, 'restore')} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold disabled:opacity-50">
        بازگردانی به پیش‌نویس
      </button>
    </div>
  );
  const imageField = (label: string, value: string, onUploaded: (url: string) => void) => (
    <div className="grid gap-2 text-sm">
      <span>{label}</span>
      <div className="flex flex-wrap items-center gap-3">
        <img src={value} alt="" className="h-20 w-20 rounded-lg object-cover" />
        <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-slate-200 px-3 py-2 text-xs font-semibold">
          <ImagePlus className="h-4 w-4" />
          بارگذاری تصویر جدید
          <input type="file" accept="image/jpeg,image/png,image/webp,image/avif" className="sr-only" disabled={saving} onChange={(event) => void uploadImage(event, onUploaded)} />
        </label>
      </div>
      <input aria-label={`${label}، نشانی فایل`} value={value} readOnly className={`${fieldClass} font-mono text-xs`} />
    </div>
  );

  const galleryEditor = (title: string, value: GalleryContent, update: (next: GalleryContent) => void) => (
    <div className="space-y-3 rounded-xl border border-slate-200 p-4">
      <div className="flex flex-wrap justify-between gap-3">
        <h3 className="font-semibold">{title} ({value.images.length}/۱۲)</h3>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={value.visible} onChange={e => update({...value, visible:e.target.checked})} /> نمایش در سایت</label>
      </div>
      {value.images.map((item,index) => (
        <div key={index} className="grid gap-2 rounded-lg border p-3 sm:grid-cols-[auto_1fr_auto] items-center">
          <img src={item.image} alt={item.caption || title} className="h-20 w-24 rounded-lg object-cover"/>
          <label className="grid gap-1 text-sm">عنوان تصویر
            <input maxLength={140} className={fieldClass} value={item.caption} onChange={e=>update({...value,images:value.images.map((v,i)=>i===index?{...v,caption:e.target.value}:v)})}/>
          </label>
          <div className="flex flex-wrap items-center gap-2">
            <label className="cursor-pointer rounded border px-2 py-2 text-xs">جایگزینی<input type="file" accept="image/*" disabled={saving} className="sr-only" onChange={e=>void uploadImage(e,image=>update({...value,images:value.images.map((v,i)=>i===index?{...v,image}:v)}))}/></label>
            <button type="button" disabled={saving||index===0} aria-label="انتقال به بالا" className="rounded border p-2 disabled:opacity-30" onClick={()=>{const images=[...value.images];[images[index-1],images[index]]=[images[index],images[index-1]];update({...value,images});}}><ArrowUp className="h-4 w-4"/></button>
            <button type="button" disabled={saving||index===value.images.length-1} aria-label="انتقال به پایین" className="rounded border p-2 disabled:opacity-30" onClick={()=>{const images=[...value.images];[images[index+1],images[index]]=[images[index],images[index+1]];update({...value,images});}}><ArrowDown className="h-4 w-4"/></button>
            <button type="button" disabled={saving} aria-label="حذف از گالری" className="rounded border p-2 text-red-700" onClick={()=>update({...value,images:value.images.filter((_,i)=>i!==index)})}><Trash2 className="h-4 w-4"/></button>
          </div>
        </div>
      ))}
      <label className={`inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm ${saving||value.images.length>=12?'opacity-50':'cursor-pointer'}`}><ImagePlus className="h-4 w-4"/> افزودن عکس
        <input type="file" accept="image/*" className="sr-only" disabled={saving||value.images.length>=12} onChange={e=>void uploadImage(e,image=>update({...value,images:[...value.images,{image,caption:''}]}))}/>
      </label>
      <p className="text-xs text-slate-600">تصاویر به JPEG فشرده می‌شوند. تغییرات پس از انتشار صفحه نمایش داده می‌شوند؛ حذف از گالری فایل اصلی را پاک نمی‌کند.</p>
    </div>
  );

  return (
    <section className="space-y-5" dir="rtl">
      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#454545]">مدیریت محتوای صفحه اصلی</h2>
            <p className="mt-1 text-xs text-[#454545]/70">ویرایش بخش معرفی، محتوای موجود صفحه اصلی، تصویر و شماره دفتر.</p>
          </div>
          <span className="rounded-full bg-[#F5F6F6] px-3 py-1 text-xs font-semibold">وضعیت: {homeStatus}</span>
        </div>
        <div className="grid gap-4">
          <label className="grid gap-1.5 text-sm">تیتر کوتاه
            <input maxLength={120} value={hero.kicker} onChange={(event) => setHero({ ...hero, kicker: event.target.value })} className={fieldClass} />
          </label>
          <label className="grid gap-1.5 text-sm">عنوان اصلی
            <input maxLength={180} value={hero.title} onChange={(event) => setHero({ ...hero, title: event.target.value })} className={fieldClass} />
          </label>
          <label className="grid gap-1.5 text-sm">توضیحات
            <textarea maxLength={1000} rows={3} value={hero.description} onChange={(event) => setHero({ ...hero, description: event.target.value })} className={fieldClass} />
          </label>
          {imageField('تصویر صفحه اصلی', hero.image, (image) => setHero({ ...hero, image }))}
          <label className="grid gap-1.5 text-sm">عنوان معرفی سپنتا
            <input maxLength={120} value={preview.title} onChange={(event) => setPreview({ ...preview, title: event.target.value })} className={fieldClass} />
          </label>
          <label className="grid gap-1.5 text-sm">متن معرفی صفحه اصلی
            <textarea maxLength={1200} rows={4} value={preview.description} onChange={(event) => setPreview({ ...preview, description: event.target.value })} className={fieldClass} />
          </label>
          <label className="grid gap-1.5 text-sm">متن دکمه درباره ما
            <input maxLength={80} value={preview.buttonText} onChange={(event) => setPreview({ ...preview, buttonText: event.target.value })} className={fieldClass} />
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={preview.visible} onChange={(event) => setPreview({ ...preview, visible: event.target.checked })} />
            نمایش معرفی درباره ما در صفحه اصلی
          </label>
          {imageField('تصویر معرفی صفحه اصلی', preview.image, (image) => setPreview({ ...preview, image }))}
          <label className="grid gap-1.5 text-sm">تلفن دفتر
            <input inputMode="tel" maxLength={20} value={officePhone} onChange={(event) => setOfficePhone(event.target.value)} className={`${fieldClass} text-left`} dir="ltr" />
          </label>
        </div>
        {actions('home')}
      </div>

      <div className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-lg font-bold text-[#454545]">مدیریت صفحه درباره ما</h2>
            <p className="mt-1 text-xs text-[#454545]/70">ویرایش متن‌ها و تصاویر، تغییر ترتیب و نمایش یا پنهان‌کردن هر بخش.</p>
          </div>
          <span className="rounded-full bg-[#F5F6F6] px-3 py-1 text-xs font-semibold">وضعیت: {aboutStatus}</span>
        </div>
        <div className="space-y-5">
          {aboutOrder.map((key, index) => {
            const section = key === 'intro' ? intro : services;
            const setSection = key === 'intro' ? setIntro : setServices;
            return (
              <div key={key} className="space-y-4 rounded-lg border border-slate-200 p-4">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="font-semibold">{key === 'intro' ? 'معرفی' : 'خدمات'}</h3>
                  <div className="flex gap-1">
                    <button type="button" aria-label="انتقال بخش به بالا" disabled={index === 0} onClick={() => moveAboutSection(index, -1)} className="rounded border p-2 disabled:opacity-40"><ArrowUp className="h-4 w-4" /></button>
                    <button type="button" aria-label="انتقال بخش به پایین" disabled={index === aboutOrder.length - 1} onClick={() => moveAboutSection(index, 1)} className="rounded border p-2 disabled:opacity-40"><ArrowDown className="h-4 w-4" /></button>
                  </div>
                </div>
                <label className="grid gap-1.5 text-sm">عنوان
                  <input maxLength={140} value={section.title} onChange={(event) => setSection({ ...section, title: event.target.value })} className={fieldClass} />
                </label>
                <label className="grid gap-1.5 text-sm">متن اول
                  <textarea maxLength={1500} rows={3} value={section.paragraph1} onChange={(event) => setSection({ ...section, paragraph1: event.target.value })} className={fieldClass} />
                </label>
                <label className="grid gap-1.5 text-sm">متن دوم
                  <textarea maxLength={1500} rows={3} value={section.paragraph2} onChange={(event) => setSection({ ...section, paragraph2: event.target.value })} className={fieldClass} />
                </label>
                <label className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={section.visible} onChange={(event) => setSection({ ...section, visible: event.target.checked })} />
                  نمایش این بخش
                </label>
                {imageField('تصویر این بخش', section.image, (image) => setSection({ ...section, image }))}
              </div>
            );
          })}
        </div>
        <div className="mt-5 space-y-4">
          {galleryEditor('تصاویر ساختمان دپارتمان املاک سپنتا',buildingGallery,setBuildingGallery)}
          {galleryEditor('تصاویر هولدینگ و نمونه پروژه‌ها',holdingGallery,setHoldingGallery)}
        </div>
        {actions('about')}
      </div>

      {message && <p className="rounded-lg bg-[#F5F6F6] p-3 text-sm text-[#007E7A]" role="status">{message}</p>}
      <button type="button" onClick={() => setPreviewMode(!previewMode)} className="rounded-lg border border-slate-200 px-4 py-2 text-sm font-semibold">
        {previewMode ? 'بستن پیش‌نمایش' : 'پیش‌نمایش معرفی'}
      </button>
      {previewMode && (
        <div className="grid items-center gap-5 rounded-2xl border border-[#D9A441]/40 bg-white p-5 sm:grid-cols-2">
          <div className="space-y-3">
            <h3 className="text-xl font-bold">{preview.title}</h3>
            <p className="whitespace-pre-line text-sm leading-7 text-slate-600">{preview.description}</p>
            <span className="inline-flex rounded-lg bg-[#1D5A50] px-4 py-2 text-sm text-white">{preview.buttonText}</span>
          </div>
          <img src={preview.image} alt="" className="aspect-square w-full rounded-2xl object-cover" />
        </div>
      )}
    </section>
  );
}
