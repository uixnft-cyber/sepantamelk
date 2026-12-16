import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, MapPin, Maximize2, Search, X } from 'lucide-react';
import type { PropertyItem } from '../types';
import { formatNumberFa, toPersianDigits } from '../utils/format';

const DEFAULT_CITIES = [
  'اصفهان',
  'تهران',
  'لواسان',
  'کردان',
  'کرج',
  'شیراز',
  'مشهد',
  'کیش',
  'مازندران',
];

const DEFAULT_NEIGHBORHOODS = [
  'خیابان وحید',
  'خاقانی',
  'جلفا',
  'چهارباغ',
  'مرداویج',
  'الهیه',
  'فرشته',
  'نیاوران',
  'زعفرانیه',
  'جردن',
  'سعادت‌آباد',
  'قیطریه',
  'شهرک غرب',
  'تهران‌دشت',
  'شورکاب',
];

export const AREA_PRESETS: { value: string; label: string }[] = [
  { value: '', label: 'همه متراژها (بدون محدودیت)' },
  { value: '50', label: '۵۰ متر به بالا' },
  { value: '80', label: '۸۰ متر به بالا' },
  { value: '100', label: '۱۰۰ متر به بالا' },
  { value: '120', label: '۱۲۰ متر به بالا' },
  { value: '150', label: '۱۵۰ متر به بالا' },
  { value: '200', label: '۲۰۰ متر به بالا' },
  { value: '300', label: '۳۰۰ متر به بالا' },
  { value: '500', label: '۵۰۰ متر به بالا' },
  { value: '1000', label: '۱٬۰۰۰ متر به بالا' },
  { value: '2000', label: '۲٬۰۰۰ متر به بالا' },
];

export function normalizeDigitsToEnglish(raw: string): string {
  const persian = '۰۱۲۳۴۵۶۷۸۹';
  const arabic = '٠١٢٣٤٥٦٧٨٩';
  return raw
    .replace(/[۰-۹]/g, (d) => String(persian.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(arabic.indexOf(d)));
}

interface LocationSearchFieldProps {
  value: string;
  onChange: (next: string) => void;
  properties: PropertyItem[];
  placeholder?: string;
}

export function LocationSearchField({
  value,
  onChange,
  properties,
  placeholder = 'جستجو در محله، شهر، عنوان یا کد ملک...',
}: LocationSearchFieldProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const { cityOptions, neighborhoodOptions } = useMemo(() => {
    const cityCounts = new Map<string, number>();
    const neighborhoodCounts = new Map<string, number>();

    for (const c of DEFAULT_CITIES) {
      cityCounts.set(c, 0);
    }
    for (const n of DEFAULT_NEIGHBORHOODS) {
      neighborhoodCounts.set(n, 0);
    }

    for (const p of properties) {
      if (p.city) {
        cityCounts.set(p.city, (cityCounts.get(p.city) ?? 0) + 1);
      }
      if (p.neighborhood) {
        neighborhoodCounts.set(p.neighborhood, (neighborhoodCounts.get(p.neighborhood) ?? 0) + 1);
      }
    }

    const cities = Array.from(cityCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    const neighborhoods = Array.from(neighborhoodCounts.entries())
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);

    return { cityOptions: cities, neighborhoodOptions: neighborhoods };
  }, [properties]);

  const queryLower = value.trim().toLowerCase();

  const filteredCities = useMemo(() => {
    if (!queryLower) return cityOptions;
    return cityOptions.filter((c) => c.name.toLowerCase().includes(queryLower));
  }, [cityOptions, queryLower]);

  const filteredNeighborhoods = useMemo(() => {
    if (!queryLower) return neighborhoodOptions;
    return neighborhoodOptions.filter((n) => n.name.toLowerCase().includes(queryLower));
  }, [neighborhoodOptions, queryLower]);

  const handleSelect = (text: string) => {
    onChange(text);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <Search className="w-4 h-4 text-[#D9A441] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        placeholder={placeholder}
        aria-expanded={open}
        aria-autocomplete="list"
        className="w-full pr-9 pl-14 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
      />

      <div className="absolute left-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
            aria-label="پاک کردن جستجو"
            className="p-1 text-[#454545]/55 hover:text-red-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="باز کردن پیشنهاد شهر و محله"
          className="p-1 text-[#454545]/60 hover:text-[#007E7A] cursor-pointer"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform ${open ? 'rotate-180 text-[#007E7A]' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div className="absolute z-50 top-full mt-1.5 inset-x-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-72 overflow-y-auto p-3 space-y-3 text-right">
          {filteredCities.length === 0 && filteredNeighborhoods.length === 0 ? (
            <p className="text-xs text-[#454545]/65 py-2 text-center">
              پیشنهاد مستقیمی یافت نشد؛ با تایپ عنوان یا کد ملک نیز می‌توانید جستجو کنید.
            </p>
          ) : (
            <>
              {filteredCities.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between px-1.5">
                    <span className="text-[11px] font-bold text-[#007E7A]">
                      انتخاب شهر پیشنهادی
                    </span>
                    {value && (
                      <button
                        type="button"
                        onClick={() => handleSelect('')}
                        className="text-[11px] text-[#454545]/65 hover:text-[#007E7A] cursor-pointer"
                      >
                        همه شهرها
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5">
                    {filteredCities.map((city) => {
                      const active = value.trim() === city.name;
                      return (
                        <button
                          key={city.name}
                          type="button"
                          onClick={() => handleSelect(city.name)}
                          className={`flex items-center justify-between gap-1 px-2.5 py-2 text-xs rounded-lg border text-right transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#009F9B] text-white border-[#009F9B] font-semibold'
                              : 'bg-[#F5F6F6] text-[#454545] border-slate-200 hover:border-[#D9A441]'
                          }`}
                        >
                          <span className="inline-flex items-center gap-1 truncate">
                            <MapPin
                              className={`w-3 h-3 shrink-0 ${
                                active ? 'text-white' : 'text-[#D9A441]'
                              }`}
                            />
                            <span className="truncate">{city.name}</span>
                          </span>
                          {city.count > 0 && (
                            <span
                              className={`text-[10px] tabular-nums shrink-0 ${
                                active ? 'text-white/90' : 'text-[#007E7A]'
                              }`}
                            >
                              {formatNumberFa(city.count)}
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {filteredNeighborhoods.length > 0 && (
                <div className="space-y-1.5 pt-2 border-t border-slate-100">
                  <span className="block px-1.5 text-[11px] font-bold text-[#454545]/75">
                    محله‌ها و مناطق پربازدید
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {filteredNeighborhoods.map((nb) => {
                      const active = value.trim() === nb.name;
                      return (
                        <button
                          key={nb.name}
                          type="button"
                          onClick={() => handleSelect(nb.name)}
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#009F9B] text-white border-[#009F9B] font-semibold'
                              : 'bg-white text-[#454545] border-slate-200 hover:border-[#009F9B] hover:text-[#007E7A]'
                          }`}
                        >
                          <span>{nb.name}</span>
                          {nb.count > 0 && (
                            <span
                              className={`text-[10px] tabular-nums ${
                                active ? 'text-white/90' : 'text-[#454545]/55'
                              }`}
                            >
                              ({formatNumberFa(nb.count)})
                            </span>
                          )}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

interface MinAreaFieldProps {
  value: string;
  onChange: (next: string) => void;
  placeholder?: string;
}

export function MinAreaField({
  value,
  onChange,
  placeholder = 'حداقل متراژ (متر مربع)',
}: MinAreaFieldProps) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (wrapperRef.current && !wrapperRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    return () => document.removeEventListener('mousedown', onOutside);
  }, []);

  const handleInputChange = (raw: string) => {
    const eng = normalizeDigitsToEnglish(raw).replace(/[^\d]/g, '');
    onChange(eng);
  };

  const handlePickPreset = (presetValue: string) => {
    onChange(presetValue);
    setOpen(false);
  };

  return (
    <div ref={wrapperRef} className="relative">
      <Maximize2 className="w-4 h-4 text-[#D9A441] absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none" />
      <input
        type="text"
        inputMode="numeric"
        value={value}
        onFocus={() => setOpen(true)}
        onClick={() => setOpen(true)}
        onChange={(e) => {
          handleInputChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
        }}
        placeholder={placeholder}
        aria-expanded={open}
        aria-autocomplete="list"
        className="w-full pr-9 pl-14 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
      />

      <div className="absolute left-2 top-1/2 -translate-y-1/2 flex items-center gap-1">
        {value && (
          <button
            type="button"
            onClick={() => {
              onChange('');
              setOpen(true);
            }}
            aria-label="پاک کردن متراژ"
            className="p-1 text-[#454545]/55 hover:text-red-600 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        )}
        <button
          type="button"
          onClick={() => setOpen((prev) => !prev)}
          aria-label="انتخاب متراژ پیشنهادی"
          className="p-1 text-[#454545]/60 hover:text-[#007E7A] cursor-pointer"
        >
          <ChevronDown
            className={`w-4 h-4 transition-transform ${open ? 'rotate-180 text-[#007E7A]' : ''}`}
          />
        </button>
      </div>

      {open && (
        <div className="absolute z-50 top-full mt-1.5 inset-x-0 bg-white border border-slate-200 rounded-xl shadow-lg max-h-64 overflow-y-auto p-2 space-y-1 text-right">
          <div className="px-2 py-1 flex items-center justify-between">
            <span className="text-[11px] font-bold text-[#007E7A]">
              انتخاب حداقل متراژ (متر مربع)
            </span>
            {value && (
              <span className="text-[11px] text-[#454545]/65 tabular-nums">
                فیلتر فعلی: {toPersianDigits(value)} متر+
              </span>
            )}
          </div>
          {AREA_PRESETS.map((preset) => {
            const active = value === preset.value;
            return (
              <button
                key={preset.value || 'all'}
                type="button"
                onClick={() => handlePickPreset(preset.value)}
                className={`w-full flex items-center justify-between px-3 py-2 text-xs rounded-lg text-right transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#009F9B] text-white font-semibold'
                    : 'text-[#454545] hover:bg-[#F5F6F6]'
                }`}
              >
                <span>{preset.label}</span>
                {preset.value && (
                  <span
                    className={`text-[11px] tabular-nums ${
                      active ? 'text-white/90' : 'text-[#007E7A]'
                    }`}
                  >
                    {toPersianDigits(preset.value)} m²
                  </span>
                )}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
