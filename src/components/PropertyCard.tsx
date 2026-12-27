import { useState, type MouseEvent } from 'react';
import { ArrowLeft, Building2, ChevronLeft, ChevronRight, MapPin, Star } from 'lucide-react';
import { CATEGORY_LABELS, type PropertyItem } from '../types';
import { formatNumberFa, formatToman, toPersianDigits } from '../utils/format';

interface PropertyCardProps {
  property: PropertyItem;
  onSelect: (id: string) => void;
}

export function PropertyCard({ property, onSelect }: PropertyCardProps) {
  const [activeIdx, setActiveIdx] = useState(0);
  const [brokenSet, setBrokenSet] = useState<Record<number, boolean>>({});

  const images = property.images?.length ? property.images : [];
  const totalImages = images.length;
  const safeIdx = totalImages > 0 ? activeIdx % totalImages : 0;
  const coverImage = images[safeIdx];

  const isFeatured = Boolean(property.featured);
  const isNew = Boolean(property.isNew);
  const isHighlighted = isFeatured || isNew;

  const frameClass = isFeatured
    ? 'border-2 border-[#D9A441] ring-2 ring-[#D9A441]/25 shadow-md shadow-[#D9A441]/10'
    : isNew
      ? 'border-2 border-[#009F9B] ring-2 ring-[#009F9B]/20 shadow-md shadow-[#009F9B]/10'
      : 'border border-slate-200/90 hover:border-[#D9A441]';

  const handlePrev = (e: MouseEvent) => {
    e.stopPropagation();
    if (totalImages <= 1) return;
    setActiveIdx((prev) => (prev - 1 + totalImages) % totalImages);
  };

  const handleNext = (e: MouseEvent) => {
    e.stopPropagation();
    if (totalImages <= 1) return;
    setActiveIdx((prev) => (prev + 1) % totalImages);
  };

  return (
    <article
      onClick={() => onSelect(property.id)}
      className={`group bg-[#F5F6F6] rounded-xl overflow-hidden cursor-pointer transition-all duration-200 hover:-translate-y-0.5 flex flex-col justify-between ${frameClass}`}
    >
      <div>
        {/* 4:3 Architectural Image Slider Slot */}
        <div className="relative aspect-[4/3] bg-slate-200 overflow-hidden">
          {coverImage && !brokenSet[safeIdx] ? (
            <img
              src={coverImage}
              alt={`${property.title} - تصویر ${safeIdx + 1}`}
              referrerPolicy="no-referrer"
              onError={() => setBrokenSet((prev) => ({ ...prev, [safeIdx]: true }))}
              className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          ) : (
            <div className="w-full h-full bg-gradient-to-br from-[#F5F6F6] via-slate-200 to-[#009F9B]/10 flex flex-col items-center justify-center p-6 text-center">
              <Building2 className="w-10 h-10 text-[#D9A441] mb-2" />
              <span className="text-xs font-medium text-[#454545] line-clamp-1">
                {property.propertyType} · {property.neighborhood}
              </span>
            </div>
          )}

          {isHighlighted && (
            <div
              className={`absolute top-2.5 right-2.5 z-10 inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-[11px] font-extrabold text-white shadow-sm ${
                isFeatured ? 'bg-[#D9A441]' : 'bg-[#009F9B]'
              }`}
            >
              <Star className="w-3.5 h-3.5 fill-current shrink-0" />
              <span>
                {isFeatured && isNew
                  ? 'برترین و تازه‌ترین'
                  : isFeatured
                    ? 'برترین'
                    : 'تازه‌ترین'}
              </span>
            </div>
          )}

          {totalImages > 1 && (
            <>
              <button
                type="button"
                onClick={handlePrev}
                aria-label="تصویر قبلی"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white hover:bg-[#009F9B] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={handleNext}
                aria-label="تصویر بعدی"
                className="absolute left-2.5 top-1/2 -translate-y-1/2 w-8 h-8 rounded-full bg-black/55 text-white hover:bg-[#009F9B] flex items-center justify-center transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {/* Subtle bottom scrim & slide counter + progress bars */}
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/65 via-black/25 to-transparent px-3 py-2 flex items-center justify-between gap-2">
                <div className="flex items-center gap-1 flex-1">
                  {images.map((_, idx) => (
                    <button
                      key={idx}
                      type="button"
                      aria-label={`نمایش تصویر ${idx + 1}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setActiveIdx(idx);
                      }}
                      className={`h-1 rounded-full transition-all cursor-pointer ${
                        idx === safeIdx ? 'w-5 bg-[#D9A441]' : 'w-2 bg-white/60 hover:bg-white'
                      }`}
                    />
                  ))}
                </div>
                <span className="text-[11px] font-medium text-white tabular-nums">
                  {toPersianDigits(safeIdx + 1)} / {toPersianDigits(totalImages)}
                </span>
              </div>
            </>
          )}
        </div>

        <div className="p-5 space-y-3">
          {/* Clean unboxed metadata with typographic separators */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-2 text-xs text-[#454545]/70">
              <span className="font-semibold text-[#007E7A]">
                {CATEGORY_LABELS[property.category]}
              </span>
              <span aria-hidden="true">·</span>
              <span>{property.propertyType}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums text-[#454545]/60">{property.code}</span>
            </div>
            {isHighlighted && (
              <Star
                className={`w-4 h-4 shrink-0 ${
                  isFeatured
                    ? 'text-[#D9A441] fill-[#D9A441]'
                    : 'text-[#009F9B] fill-[#009F9B]'
                }`}
                aria-label={isFeatured ? 'فایل برترین' : 'فایل تازه‌ترین'}
              />
            )}
          </div>

          <h3 className="text-base font-bold text-[#454545] leading-snug line-clamp-2 group-hover:text-[#007E7A] transition-colors">
            {property.title}
          </h3>

          <div className="flex items-center gap-1.5 text-xs text-[#454545]/75">
            <MapPin className="w-3.5 h-3.5 text-[#D9A441] shrink-0" />
            <span className="truncate">
              {property.city}، {property.neighborhood}
            </span>
          </div>

          {/* Structured tabular metrics */}
          <div className="pt-2.5 border-t border-slate-200/80 grid grid-cols-3 gap-2 text-xs">
            <div>
              <span className="block text-[#454545]/55">متراژ</span>
              <span className="font-semibold text-[#454545] tabular-nums">
                {formatNumberFa(property.area)} متر
              </span>
            </div>
            <div>
              <span className="block text-[#454545]/55">
                {property.category === 'land' ? 'سند' : 'اتاق'}
              </span>
              <span className="font-semibold text-[#454545] tabular-nums truncate block">
                {property.category === 'land'
                  ? property.documentType
                  : property.rooms > 0
                    ? `${toPersianDigits(property.rooms)} خواب`
                    : 'فلت'}
              </span>
            </div>
            <div>
              <span className="block text-[#454545]/55">سال ساخت</span>
              <span className="font-semibold text-[#454545] tabular-nums">
                {toPersianDigits(property.yearBuilt)}
              </span>
            </div>
          </div>
        </div>
      </div>

      <div className="px-5 pb-3 flex items-center gap-2 text-xs">
        {property.consultantPhoto && <img src={property.consultantPhoto} alt="" className="w-8 h-8 rounded-full object-cover"/>}
        <span>{property.consultantName}</span><span dir="ltr" className="mr-auto">{property.consultantPhone}</span>
      </div>
      {/* Price Footer */}
      <div className="px-5 py-3.5 bg-white border-t border-slate-200/80 flex items-center justify-between gap-3">
        {property.category === 'rent' ? (
          <div className="space-y-0.5">
            <div className="text-xs text-[#454545]/75 tabular-nums">
              رهن: <span className="font-bold text-[#454545]">{formatToman(property.deposit ?? 0)}</span>
            </div>
            <div className="text-xs text-[#454545]/75 tabular-nums">
              اجاره: <span className="font-semibold text-[#007E7A]">{formatToman(property.monthlyRent ?? 0)}</span>
            </div>
          </div>
        ) : (
          <div>
            <span className="block text-[11px] text-[#454545]/55">قیمت کل</span>
            <span className="text-sm font-bold text-[#454545] tabular-nums">
              {formatToman(property.price)}
            </span>
          </div>
        )}

        <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#007E7A] whitespace-nowrap shrink-0">
          مشاهده
          <ArrowLeft className="w-3.5 h-3.5 transition-transform group-hover:-translate-x-0.5" />
        </span>
      </div>
    </article>
  );
}
