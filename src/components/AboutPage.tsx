import { OFFICE_ADDRESS, normalizeBrand } from '../data/office';
import { OfficeContacts } from './OfficeContacts';
import { useEffect, useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { apiFetch } from '../utils/format';

const FIRST_IMAGE = '/about-us/1c9f94b4-b179-4215-b601-211af704e202.jpeg';
const SECOND_IMAGE = '/about-us/6a0c12a7-049c-4736-963b-c01829baf9ad.jpeg';

interface AboutSection {
  key: 'intro' | 'services';
  title: string;
  paragraph1: string;
  paragraph2: string;
  image: string;
  sortOrder: number;
}

const DEFAULT_SECTIONS: AboutSection[] = [
  {
    key: 'intro',
    title: 'درباره دپارتمان املاک سپنتا',
    paragraph1:
      'دپارتمان املاک سپنتا با تمرکز بر ارائه خدمات تخصصی در حوزه خرید، فروش و اجاره املاک، تلاش می‌کند تجربه‌ای مطمئن، شفاف و حرفه‌ای برای مشتریان فراهم کند.',
    paragraph2:
      'ما با شناخت بازار املاک و توجه به نیازهای هر مشتری، اطلاعات و گزینه‌های مرتبط را در اختیار او قرار می‌دهیم تا مسیر انتخاب و انجام معامله روشن‌تر و هدفمندتر باشد.',
    image: FIRST_IMAGE,
    sortOrder: 0,
  },
  {
    key: 'services',
    title: 'خدمات ملکی، متناسب با نیاز شما',
    paragraph1:
      'خدمات ما زمینه‌های خرید و فروش ملک، اجاره مسکونی، مشارکت در ساخت و امور املاک تجاری را در بر می‌گیرد. همچنین برای بررسی گزینه‌ها و تصمیم‌گیری آگاهانه، مشاوره ملکی ارائه می‌کنیم.',
    paragraph2:
      'ثبت، معرفی و بازاریابی فایل‌های ملکی، پشتیبانی مشتریان در مسیر پیگیری و هماهنگی، و ارائه خدمات حرفه‌ای مدیریت ملک نیز بخشی از خدمات قابل ارائه دپارتمان املاک سپنتاست.',
    image: SECOND_IMAGE,
    sortOrder: 1,
  },
];

function isAboutSection(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const section = value as Record<string, unknown>;
  return (
    typeof section.title === 'string' &&
    typeof section.paragraph1 === 'string' &&
    typeof section.paragraph2 === 'string' &&
    typeof section.image === 'string' &&
    (section.image.startsWith('/about-us/') ||
      /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]+$/.test(section.image))
  );
}

interface AboutPageProps {
  onNavigate: (path: string) => void;
  officePhone: string;
}

export function AboutPage({ onNavigate, officePhone }: AboutPageProps) {
  const [sections, setSections] = useState(DEFAULT_SECTIONS);
  const [galleries, setGalleries] = useState<{key:string; title:string; images:{image:string;caption:string}[]}[]>([]);
  const [pageHidden, setPageHidden] = useState(false);

  useEffect(() => {
    let active = true;
    apiFetch<{
      pageStatus?: string;
      sections?: Array<{ key: string; content: unknown; sortOrder?: number }>;
    }>('/api/cms/about')
      .then(({ pageStatus, sections: published }) => {
        if (!active) return;
        if (pageStatus === 'hidden') {
          setPageHidden(true);
          setSections([]);
          return;
        }
        if (!published?.length) return;
        setGalleries([{key:'buildingGallery',title:'تصاویر ساختمان دپارتمان املاک سپنتا'},{key:'holdingGallery',title:'هولدینگ و نمونه پروژه‌ها'}].flatMap(g=>{
          const value=published.find(item=>item.key===g.key)?.content as {visible?:boolean;images?:unknown[]}|undefined;
          if (!value || value.visible===false || !Array.isArray(value.images)) return [];
          const images=value.images.slice(0,12).flatMap(item=>{
            if(!item||typeof item!=='object') return [];
            const {image,caption}=item as {image?:unknown;caption?:unknown};
            return typeof image==='string' && /^\/api\/v1\/media\/file\/[a-zA-Z0-9._-]{1,200}$/.test(image) ? [{image,caption:typeof caption==='string'?caption:''}] : [];
          });
          return images.length ? [{...g,images}] : [];
        }));
        const nextSections = DEFAULT_SECTIONS.map((fallback) => {
          const item = published.find((section) => section.key === fallback.key);
          if (!item || !isAboutSection(item.content)) return fallback;
          const content = item.content;
          return {
            key: fallback.key,
            title: content.title as string,
            paragraph1: content.paragraph1 as string,
            paragraph2: content.paragraph2 as string,
            image: content.image as string,
            sortOrder: typeof item.sortOrder === 'number' && Number.isInteger(item.sortOrder)
              ? item.sortOrder
              : fallback.sortOrder,
          };
        }).filter((section) => {
          const item = published.find((candidate) => candidate.key === section.key);
          const content = item?.content as Record<string, unknown> | undefined;
          return item ? content?.visible !== false : true;
        });
        setSections(nextSections.sort((left, right) => left.sortOrder - right.sortOrder));
      })
      .catch((cause: unknown) => {
        console.error('Unable to load published About content.', cause);
      });
    return () => {
      active = false;
    };
  }, []);

  if (pageHidden) {
    return <p className="mx-auto max-w-[1180px] px-4 py-20 text-center text-[#454545]">این صفحه در حال حاضر در دسترس نیست.</p>;
  }

  return (
    <div className="sepanta-about mx-auto max-w-[1180px] space-y-16 px-4 py-12 sm:px-6 lg:px-8 lg:py-16">
      {sections.map((section) => {
        const imageOnLeft = section.key === 'intro';
        return (
          <section
            key={section.key}
            className="grid items-center gap-8 md:grid-cols-2 md:gap-12 lg:gap-16"
          >
            <div className={imageOnLeft ? 'md:order-1' : 'md:order-2'}>
              <img
                src={section.image}
                alt={normalizeBrand(section.title)}
                className="aspect-square w-full rounded-[28px] object-cover shadow-[0_24px_70px_-35px_rgba(27,45,43,0.5)]"
              />
            </div>
            <div className={imageOnLeft ? 'md:order-2' : 'md:order-1'}>
              <p className="text-sm font-semibold tracking-wide text-[#9A762F]">
                دپارتمان املاک سپنتا · همراه انتخاب شما
              </p>
              <h1 className="mt-3 text-3xl font-bold leading-tight text-[#263532] sm:text-4xl">
                {normalizeBrand(section.title)}
              </h1>
              <p className="mt-6 whitespace-pre-line text-base leading-8 text-[#596461]">
                {normalizeBrand(section.paragraph1)}
              </p>
              <p className="mt-4 whitespace-pre-line text-base leading-8 text-[#596461]">
                {normalizeBrand(section.paragraph2)}
              </p>
              {section.key === 'services' && (
                <a
                  href={`tel:${officePhone}`}
                  dir="ltr"
                  className="mt-7 inline-flex items-center gap-2 rounded-full bg-[#1D5A50] px-5 py-3 text-sm font-semibold text-white transition-colors hover:bg-[#16473F]"
                >
                  تماس با دفتر: {officePhone}
                  <ArrowLeft className="h-4 w-4" aria-hidden="true" />
                </a>
              )}
            </div>
          </section>
        );
      })}
      {galleries.map(gallery=><section key={gallery.key} className="space-y-5">
        <h2 className="text-2xl font-semibold text-[#263532]">{gallery.title}</h2>
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {gallery.images.map((item,index)=><figure key={index} className="overflow-hidden rounded-2xl border border-slate-200">
            <img src={item.image} alt={item.caption||gallery.title} loading="lazy" className="aspect-[4/3] w-full object-cover"/>
            {item.caption&&<figcaption className="p-3 text-sm">{item.caption}</figcaption>}
          </figure>)}
        </div>
      </section>)}
      <section className="rounded-2xl border border-slate-200 bg-[#F5F6F6] p-6 space-y-4">
        <h2 className="text-xl font-semibold">دپارتمان املاک سپنتا</h2>
        <p className="leading-8">{OFFICE_ADDRESS}</p>
        <OfficeContacts />
      </section>
      <div className="flex justify-center border-t border-[#D9A441]/30 pt-8">
        <button
          type="button"
          onClick={() => onNavigate('/contact')}
          className="rounded-full border border-[#1D5A50] px-6 py-3 text-sm font-semibold text-[#1D5A50] transition-colors hover:bg-[#1D5A50] hover:text-white"
        >
          ارتباط با دپارتمان املاک سپنتا
        </button>
      </div>
    </div>
  );
}
