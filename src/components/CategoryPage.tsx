import { useMemo, useState } from 'react';
import { SlidersHorizontal } from 'lucide-react';
import {
  CATEGORY_DESCRIPTIONS,
  CATEGORY_LABELS,
  PROPERTY_TYPES_BY_CATEGORY,
  type PropertyCategory,
  type PropertyItem,
} from '../types';
import { formatNumberFa } from '../utils/format';
import { LocationSearchField, MinAreaField } from './FilterSuggestFields';
import { PropertyCard } from './PropertyCard';

interface CategoryPageProps {
  category: PropertyCategory;
  properties: PropertyItem[];
  loading: boolean;
  onSelectProperty: (id: string) => void;
  onNavigate: (path: string) => void;
}

type SortKey = 'newest' | 'price_asc' | 'price_desc' | 'area_desc';

export function CategoryPage({
  category,
  properties,
  loading,
  onSelectProperty,
  onNavigate,
}: CategoryPageProps) {
  const [search, setSearch] = useState('');
  const [selectedType, setSelectedType] = useState<string>('همه');
  const [minArea, setMinArea] = useState<string>('');
  const [sortBy, setSortBy] = useState<SortKey>('newest');

  const categoryProperties = useMemo(
    () => properties.filter((p) => p.category === category),
    [properties, category],
  );

  const typeOptions = useMemo(
    () => ['همه', ...PROPERTY_TYPES_BY_CATEGORY[category]],
    [category],
  );

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const minAreaNum = Number(minArea) || 0;

    let list = categoryProperties.filter((p) => {
      if (selectedType !== 'همه' && p.propertyType !== selectedType) return false;
      if (minAreaNum > 0 && p.area < minAreaNum) return false;
      if (q) {
        const match =
          p.title.toLowerCase().includes(q) ||
          p.city.toLowerCase().includes(q) ||
          p.neighborhood.toLowerCase().includes(q) ||
          p.code.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });

    list = [...list].sort((a, b) => {
      if (sortBy === 'area_desc') return b.area - a.area;
      if (sortBy === 'price_asc') {
        const pa = a.category === 'rent' ? a.deposit ?? 0 : a.price;
        const pb = b.category === 'rent' ? b.deposit ?? 0 : b.price;
        return pa - pb;
      }
      if (sortBy === 'price_desc') {
        const pa = a.category === 'rent' ? a.deposit ?? 0 : a.price;
        const pb = b.category === 'rent' ? b.deposit ?? 0 : b.price;
        return pb - pa;
      }
      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

    return list;
  }, [categoryProperties, search, selectedType, minArea, sortBy]);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-10 space-y-8">
      {/* Category Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 border-b border-[#D9A441]/30 pb-6">
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-xs text-[#454545]/70">
            <button
              type="button"
              onClick={() => onNavigate('/')}
              className="hover:text-[#007E7A] cursor-pointer"
            >
              دپارتمان املاک سپنتا
            </button>
            <span aria-hidden="true">/</span>
            <span className="text-[#007E7A] font-semibold">بخش {CATEGORY_LABELS[category]}</span>
          </div>
          <h1 className="text-3xl font-extrabold text-[#454545]">
            فایل‌های {CATEGORY_LABELS[category]} دپارتمان املاک سپنتا
          </h1>
          <p className="text-sm text-[#454545]/75 max-w-2xl">{CATEGORY_DESCRIPTIONS[category]}</p>
        </div>

        <div className="text-sm text-[#454545]/80 tabular-nums shrink-0">
          تعداد فایل‌های تاییدشده:{' '}
          <span className="font-bold text-[#007E7A]">{formatNumberFa(filtered.length)} مورد</span>
        </div>
      </div>

      {category === 'land' && (
        <section className="grid overflow-hidden rounded-2xl border border-slate-200 bg-[#F5F6F6] md:grid-cols-2">
          <img src="/src/assets/images/hero_sepanta_architecture_1797409349009.jpg" alt="نمونه معماری ساختمانی" className="h-56 w-full object-cover md:h-full" />
          <div className="space-y-4 p-6 sm:p-8">
            <h2 className="text-xl font-semibold">مشارکت در ساخت و توسعه املاک</h2>
            <p className="text-sm leading-8">برای معرفی زمین، بررسی فرصت مشارکت با سازندگان و هماهنگی مشاوره تخصصی پروژه‌های ساختمانی با دپارتمان املاک سپنتا در ارتباط باشید.</p>
            <button type="button" onClick={() => onNavigate('/contact')} className="rounded-lg bg-[#007E7A] px-5 py-3 font-medium text-white">درخواست مشاوره مشارکت</button>
          </div>
        </section>
      )}
      {/* Category Switcher Tabs + Filter Bar */}
      <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Interactive Type Filter Buttons */}
          <div className="flex items-center flex-wrap gap-1.5 bg-white p-1 rounded-lg border border-slate-200">
            {typeOptions.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setSelectedType(t)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  selectedType === t
                    ? 'bg-[#009F9B] text-white font-semibold'
                    : 'text-[#454545] hover:bg-[#F5F6F6]'
                }`}
              >
                {t}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-[#454545]/75">
            <SlidersHorizontal className="w-4 h-4 text-[#D9A441]" />
            <span>مرتب‌سازی و فیلتر</span>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <LocationSearchField
            value={search}
            onChange={setSearch}
            properties={categoryProperties}
            placeholder="جستجو در محله، شهر، عنوان یا کد ملک..."
          />

          <MinAreaField
            value={minArea}
            onChange={setMinArea}
            placeholder="حداقل متراژ (متر مربع)"
          />

          <select
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as SortKey)}
            className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
          >
            <option value="newest">جدیدترین فایل‌ها</option>
            <option value="price_asc">کمترین قیمت / ودیعه</option>
            <option value="price_desc">بیشترین قیمت / ودیعه</option>
            <option value="area_desc">بیشترین متراژ</option>
          </select>
        </div>
      </div>

      {/* Results Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-96 bg-[#F5F6F6] border border-slate-200 rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-12 text-center space-y-3">
          <h2 className="text-lg font-bold text-[#454545]">فایلی با این مشخصات یافت نشد</h2>
          <p className="text-sm text-[#454545]/70">
            می‌توانید فیلترها را بازنشانی کنید یا در بخش‌های دیگر دپارتمان املاک سپنتا جستجو نمایید.
          </p>
          <button
            type="button"
            onClick={() => {
              setSearch('');
              setSelectedType('همه');
              setMinArea('');
            }}
            className="px-4 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
          >
            پاک کردن فیلترها
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {filtered.map((item) => (
            <PropertyCard key={item.id} property={item} onSelect={onSelectProperty} />
          ))}
        </div>
      )}
    </div>
  );
}
