import { useState, type ChangeEvent, type FormEvent } from 'react';
import { ImagePlus, MapPin, Star, Trash2, X } from 'lucide-react';
import {
  CATEGORY_LABELS,
  COMMON_FEATURES,
  PROPERTY_TYPES_BY_CATEGORY,
  type PropertyCategory,
  type PropertyItem,
} from '../types';
import { apiFetch, toPersianDigits } from '../utils/format';
import { compressImageUnder1MB, formatFileSizeKB } from '../utils/imageCompression';
import { isValidCoordinatePair, parseGoogleMapsInput } from '../utils/maps';
import { PropertyMap } from './PropertyMap';

interface PropertyFormModalProps {
  mode: 'create' | 'edit';
  role: 'consultant' | 'admin';
  token: string;
  initialProperty?: PropertyItem | null;
  onClose: () => void;
  onSaved: (saved: PropertyItem) => void;
}

const MAX_IMAGES = 10;

const ARCHITECTURAL_PRESETS: { label: string; url: string }[] = [
  { label: 'پنت‌هاوس مدرن', url: '/src/assets/images/property_penthouse_sale_1797409349449.jpg' },
  { label: 'ویلای استخردار', url: '/src/assets/images/property_villa_rent_1797409349134.jpg' },
  { label: 'زمین و چشم‌انداز', url: '/src/assets/images/property_land_parcel_1797409350310.jpg' },
  { label: 'برج اداری و تجاری', url: '/src/assets/images/property_commercial_office_1797409350017.jpg' },
  { label: 'دوبلکس حیاط‌دار', url: '/src/assets/images/property_garden_duplex_1797409350663.jpg' },
];

export function PropertyFormModal({
  mode,
  role,
  token,
  initialProperty,
  onClose,
  onSaved,
}: PropertyFormModalProps) {
  const [title, setTitle] = useState(initialProperty?.title ?? '');
  const [code, setCode] = useState(initialProperty?.code ?? '');
  const [category, setCategory] = useState<PropertyCategory>(initialProperty?.category ?? 'sale');
  const [propertyType, setPropertyType] = useState(
    initialProperty?.propertyType ?? PROPERTY_TYPES_BY_CATEGORY.sale[0],
  );
  const [city, setCity] = useState(initialProperty?.city ?? 'تهران');
  const [neighborhood, setNeighborhood] = useState(initialProperty?.neighborhood ?? '');
  const [address, setAddress] = useState(initialProperty?.address ?? '');
  const [price, setPrice] = useState(String(initialProperty?.price ?? ''));
  const [deposit, setDeposit] = useState(String(initialProperty?.deposit ?? ''));
  const [monthlyRent, setMonthlyRent] = useState(String(initialProperty?.monthlyRent ?? ''));
  const [area, setArea] = useState(String(initialProperty?.area ?? ''));
  const [rooms, setRooms] = useState(String(initialProperty?.rooms ?? '2'));
  const [yearBuilt, setYearBuilt] = useState(String(initialProperty?.yearBuilt ?? '1403'));
  const [floor, setFloor] = useState(initialProperty?.floor ?? '۲');
  const [totalFloors, setTotalFloors] = useState(initialProperty?.totalFloors ?? '۵');
  const [documentType, setDocumentType] = useState(initialProperty?.documentType ?? 'تک‌برگ شخصی');
  const [orientation, setOrientation] = useState(initialProperty?.orientation ?? 'جنوبی');
  const [features, setFeatures] = useState<string[]>(initialProperty?.features ?? ['سند تک‌برگ']);
  const [description, setDescription] = useState(initialProperty?.description ?? '');
  const [images, setImages] = useState<string[]>(
    initialProperty?.images ?? [ARCHITECTURAL_PRESETS[0].url],
  );
  const [mapUrl, setMapUrl] = useState(initialProperty?.mapUrl ?? '');
  const [latitude, setLatitude] = useState(
    initialProperty?.latitude !== undefined ? String(initialProperty.latitude) : '',
  );
  const [longitude, setLongitude] = useState(
    initialProperty?.longitude !== undefined ? String(initialProperty.longitude) : '',
  );
  const [featured, setFeatured] = useState(initialProperty?.featured ?? false);
  const [isNew, setIsNew] = useState(initialProperty?.isNew ?? false);

  const [uploading, setUploading] = useState(false);
  const [compressionNote, setCompressionNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');

  const handleCategoryChange = (nextCat: PropertyCategory) => {
    setCategory(nextCat);
    const validTypes = PROPERTY_TYPES_BY_CATEGORY[nextCat];
    if (!validTypes.includes(propertyType)) {
      setPropertyType(validTypes[0]);
    }
  };

  const toggleFeature = (feat: string) => {
    setFeatures((prev) =>
      prev.includes(feat) ? prev.filter((item) => item !== feat) : [...prev, feat],
    );
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const selectedFiles = e.target.files ? Array.from(e.target.files) : [];
    if (selectedFiles.length === 0) return;

    const remainingSlots = MAX_IMAGES - images.length;
    if (remainingSlots <= 0) {
      setError('حداکثر ۱۰ تصویر برای هر ملک قابل بارگذاری است.');
      e.target.value = '';
      return;
    }

    const filesToProcess = selectedFiles.slice(0, remainingSlots);
    setError('');
    setCompressionNote('');
    setUploading(true);

    try {
      const uploadedUrls: string[] = [];
      let totalOriginal = 0;
      let totalCompressed = 0;

      for (const file of filesToProcess) {
        const compressed = await compressImageUnder1MB(file);
        totalOriginal += compressed.originalBytes;
        totalCompressed += compressed.compressedBytes;

        const res = await apiFetch<{ url: string }>(
          '/api/upload',
          {
            method: 'POST',
            body: JSON.stringify({ filename: file.name, dataUrl: compressed.dataUrl }),
          },
          token,
        );
        uploadedUrls.push(res.url);
      }

      setImages((prev) => [...uploadedUrls, ...prev].slice(0, MAX_IMAGES));
      setCompressionNote(
        `${toPersianDigits(uploadedUrls.length)} تصویر فشرده‌سازی و آپلود شد (${formatFileSizeKB(totalOriginal)} ← ${formatFileSizeKB(totalCompressed)}، همگی زیر ۱ مگابایت).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در فشرده‌سازی یا بارگذاری تصویر');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const togglePresetImage = (url: string) => {
    setImages((prev) => {
      if (prev.includes(url)) {
        return prev.filter((u) => u !== url);
      }
      if (prev.length >= MAX_IMAGES) {
        setError('حداکثر ۱۰ تصویر برای هر فایل مجاز است.');
        return prev;
      }
      return [...prev, url];
    });
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError('');
    setSaving(true);

    const parsedLat = latitude.trim() ? Number(latitude.trim()) : undefined;
    const parsedLng = longitude.trim() ? Number(longitude.trim()) : undefined;
    const hasValidCoords = isValidCoordinatePair(parsedLat, parsedLng);

    const payload = {
      code: code.trim() || undefined,
      title,
      category,
      propertyType,
      city,
      neighborhood,
      address,
      price: category === 'rent' ? 0 : Number(price) || 0,
      deposit: category === 'rent' ? Number(deposit) || 0 : undefined,
      monthlyRent: category === 'rent' ? Number(monthlyRent) || 0 : undefined,
      area: Number(area) || 0,
      rooms: Number(rooms) || 0,
      yearBuilt: Number(yearBuilt) || 1403,
      floor,
      totalFloors,
      documentType,
      orientation,
      features,
      description,
      images,
      latitude: hasValidCoords ? parsedLat : undefined,
      longitude: hasValidCoords ? parsedLng : undefined,
      mapUrl: mapUrl.trim() || undefined,
      featured,
      isNew,
    };

    try {
      let endpoint = '';
      let method = 'POST';
      if (role === 'consultant') {
        endpoint =
          mode === 'create'
            ? '/api/consultant/properties'
            : `/api/consultant/properties/${initialProperty?.id}`;
        method = mode === 'create' ? 'POST' : 'PUT';
      } else {
        endpoint =
          mode === 'create'
            ? '/api/admin/properties'
            : `/api/admin/properties/${initialProperty?.id}`;
        method = mode === 'create' ? 'POST' : 'PUT';
      }

      const res = await apiFetch<{ property: PropertyItem }>(
        endpoint,
        {
          method,
          body: JSON.stringify(payload),
        },
        token,
      );
      onSaved(res.property);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'خطا در ذخیره فایل ملکی');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4 overflow-y-auto">
      <div className="bg-white border border-slate-200 rounded-2xl w-full max-w-3xl max-h-[90vh] overflow-y-auto">
        <div className="sticky top-0 z-10 bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between">
          <div>
            <h2 className="text-lg font-extrabold text-[#454545]">
              {mode === 'create' ? 'بارگذاری فایل ملکی جدید' : 'ویرایش مشخصات فایل'}
            </h2>
            <p className="text-xs text-[#454545]/65">
              {role === 'consultant'
                ? 'فایل پس از ثبت یا ویرایش، جهت تایید نهایی به کارتابل مدیر کل ارسال می‌شود.'
                : 'تغییرات مدیر کل بلافاصله در سیستم اعمال می‌گردد.'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-lg border border-slate-200 flex items-center justify-center text-[#454545] hover:bg-[#F5F6F6] cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          {/* Core Classification */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                عنوان آگهی ملک *
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="مثلاً: آپارتمان ۱۸۰ متری سه خوابه کلیدنخورده در زعفرانیه"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                کد اختصاصی ملک (اختیاری)
              </label>
              <input
                type="text"
                value={code}
                onChange={(e) => setCode(e.target.value)}
                placeholder="مثلاً SP-205 یا کد دلخواه"
                className="w-full px-3.5 py-2.5 text-sm font-mono bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                بخش نمایش در سایت *
              </label>
              <select
                value={category}
                onChange={(e) => handleCategoryChange(e.target.value as PropertyCategory)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              >
                {(Object.keys(CATEGORY_LABELS) as PropertyCategory[]).map((cat) => (
                  <option key={cat} value={cat}>
                    {CATEGORY_LABELS[cat]}
                  </option>
                ))}
              </select>
            </div>

            <div className="sm:col-span-2">
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">نوع ملک *</label>
              <select
                value={propertyType}
                onChange={(e) => setPropertyType(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              >
                {PROPERTY_TYPES_BY_CATEGORY[category].map((t) => (
                  <option key={t} value={t}>
                    {t}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Location */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">شهر *</label>
              <input
                type="text"
                required
                value={city}
                onChange={(e) => setCity(e.target.value)}
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">محله / منطقه *</label>
              <input
                type="text"
                required
                value={neighborhood}
                onChange={(e) => setNeighborhood(e.target.value)}
                placeholder="مثلاً: الهیه، سعادت‌آباد، کردان"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">آدرس دقیق</label>
              <input
                type="text"
                value={address}
                onChange={(e) => setAddress(e.target.value)}
                placeholder="خیابان و کوچه"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
          </div>

          {/* Map Coordinates & Google Maps Link */}
          <div className="bg-[#F5F6F6]/70 border border-slate-200 rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-[#D9A441]" />
                <span className="text-xs font-bold text-[#454545]">
                  موقعیت مکانی روی نقشه و لینک گوگل مپ (اختیاری)
                </span>
              </div>
              {(latitude || longitude || mapUrl) && (
                <button
                  type="button"
                  onClick={() => {
                    setLatitude('');
                    setLongitude('');
                    setMapUrl('');
                  }}
                  className="text-[11px] font-semibold text-red-600 hover:underline cursor-pointer"
                >
                  پاک کردن موقعیت نقشه
                </button>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
              <div className="sm:col-span-6">
                <label className="block text-[11px] font-semibold text-[#454545] mb-1">
                  لینک گوگل مپ یا مختصات ترکیبی
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={mapUrl}
                  onChange={(e) => {
                    const nextVal = e.target.value;
                    setMapUrl(nextVal);
                    const extracted = parseGoogleMapsInput(nextVal);
                    if (extracted) {
                      setLatitude(String(extracted.lat));
                      setLongitude(String(extracted.lng));
                    }
                  }}
                  placeholder="https://maps.google.com/?q=35.7995,51.4190"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#454545] mb-1">
                  عرض جغرافیایی (Lat)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={latitude}
                  onChange={(e) => {
                    const val = e.target.value;
                    const pair = parseGoogleMapsInput(val);
                    if (pair) {
                      setLatitude(String(pair.lat));
                      setLongitude(String(pair.lng));
                    } else {
                      setLatitude(val);
                    }
                  }}
                  placeholder="35.7995"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                />
              </div>

              <div className="sm:col-span-3">
                <label className="block text-[11px] font-semibold text-[#454545] mb-1">
                  طول جغرافیایی (Lng)
                </label>
                <input
                  type="text"
                  dir="ltr"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                  placeholder="51.4190"
                  className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                />
              </div>
            </div>

            <p className="text-[11px] text-[#454545]/65">
              می‌توانید لینک گوگل مپ را وارد کنید، مختصات دقیق را بنویسید یا مستقیماً روی نقشه زیر کلیک کنید تا پین ثبت شود.
            </p>

            <PropertyMap
              mode="picker"
              latitude={latitude.trim() ? Number(latitude.trim()) : undefined}
              longitude={longitude.trim() ? Number(longitude.trim()) : undefined}
              mapUrl={mapUrl}
              onSelectCoords={(lat, lng) => {
                setLatitude(String(lat));
                setLongitude(String(lng));
              }}
            />
          </div>

          {/* Pricing & Area */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
            {category === 'rent' ? (
              <>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    مبلغ رهن / ودیعه (تومان) *
                  </label>
                  <input
                    type="number"
                    min={0}
                    required
                    value={deposit}
                    onChange={(e) => setDeposit(e.target.value)}
                    placeholder="مثلاً 2000000000"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    اجاره ماهانه (تومان)
                  </label>
                  <input
                    type="number"
                    min={0}
                    value={monthlyRent}
                    onChange={(e) => setMonthlyRent(e.target.value)}
                    placeholder="۰ برای رهن کامل"
                    className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                </div>
              </>
            ) : (
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  قیمت کل به تومان *
                </label>
                <input
                  type="number"
                  min={0}
                  required
                  value={price}
                  onChange={(e) => setPrice(e.target.value)}
                  placeholder="مثلاً 25000000000"
                  className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                متراژ (متر مربع) *
              </label>
              <input
                type="number"
                min={1}
                required
                value={area}
                onChange={(e) => setArea(e.target.value)}
                placeholder="مثلاً 180"
                className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
              />
            </div>
          </div>

          {/* Architectural Specs */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1">تعداد خواب</label>
              <input
                type="number"
                min={0}
                value={rooms}
                onChange={(e) => setRooms(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1">سال ساخت</label>
              <input
                type="number"
                min={1300}
                max={1410}
                value={yearBuilt}
                onChange={(e) => setYearBuilt(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1">طبقه</label>
              <input
                type="text"
                value={floor}
                onChange={(e) => setFloor(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1">کل طبقات</label>
              <input
                type="text"
                value={totalFloors}
                onChange={(e) => setTotalFloors(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-[#454545] mb-1">نوع سند</label>
              <input
                type="text"
                value={documentType}
                onChange={(e) => setDocumentType(e.target.value)}
                className="w-full px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-semibold text-[#454545] mb-1">جهت ملک</label>
            <input
              type="text"
              value={orientation}
              onChange={(e) => setOrientation(e.target.value)}
              placeholder="مثلاً: جنوبی، شمالی، دو نبش"
              className="w-full sm:w-64 px-3 py-2 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
            />
          </div>

          {/* Features */}
          <div className="space-y-2">
            <span className="block text-xs font-semibold text-[#454545]">امکانات و ویژگی‌ها</span>
            <div className="flex flex-wrap gap-2">
              {COMMON_FEATURES.map((feat) => {
                const selected = features.includes(feat);
                return (
                  <button
                    key={feat}
                    type="button"
                    onClick={() => toggleFeature(feat)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors cursor-pointer ${
                      selected
                        ? 'bg-[#009F9B] text-white border-[#009F9B]'
                        : 'bg-[#F5F6F6] text-[#454545] border-slate-200 hover:border-[#D9A441]'
                    }`}
                  >
                    {feat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Images Upload + Automatic Client-Side Compression (Up to 10 images, < 1MB each) */}
          <div className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <span className="block text-xs font-semibold text-[#454545]">
                  تصاویر ملک ({toPersianDigits(images.length)} از ۱۰ تصویر)
                </span>
                <span className="block text-[11px] text-[#454545]/65">
                  عکس‌ها به صورت خودکار فشرده‌سازی می‌شوند (حجم هر فایل زیر ۱ مگابایت، تا ۱۰ تصویر)
                </span>
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-[#007E7A] bg-[#009F9B]/10 border border-[#009F9B]/30 rounded-lg hover:bg-[#009F9B]/20 cursor-pointer">
                <ImagePlus className="w-4 h-4" />
                {uploading ? 'در حال فشرده‌سازی و آپلود...' : 'انتخاب و آپلود تصاویر'}
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleFileUpload}
                  disabled={uploading || images.length >= MAX_IMAGES}
                  className="hidden"
                />
              </label>
            </div>

            {compressionNote && (
              <p className="text-xs font-medium text-[#007E7A] bg-[#009F9B]/10 border border-[#009F9B]/30 rounded-lg px-3 py-2">
                {compressionNote}
              </p>
            )}

            {images.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
                {images.map((url, idx) => (
                  <div
                    key={`${url}-${idx}`}
                    className="relative aspect-[4/3] rounded-lg overflow-hidden border border-slate-200 bg-[#F5F6F6]"
                  >
                    <img
                      src={url}
                      alt={`تصویر ${idx + 1}`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover"
                    />
                    <button
                      type="button"
                      onClick={() => setImages((prev) => prev.filter((_, i) => i !== idx))}
                      className="absolute top-1 left-1 w-6 h-6 rounded bg-black/65 text-white flex items-center justify-center hover:bg-red-600 cursor-pointer"
                      aria-label="حذف تصویر"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            <div className="space-y-1.5">
              <span className="block text-[11px] text-[#454545]/65">
                یا انتخاب از آرشیو تصاویر آماده معماری سپنتا:
              </span>
              <div className="flex flex-wrap gap-2">
                {ARCHITECTURAL_PRESETS.map((preset) => {
                  const active = images.includes(preset.url);
                  return (
                    <button
                      key={preset.url}
                      type="button"
                      onClick={() => togglePresetImage(preset.url)}
                      className={`px-2.5 py-1 text-[11px] rounded-md border cursor-pointer transition-colors ${
                        active
                          ? 'bg-[#D9A441]/15 border-[#D9A441] text-[#454545] font-semibold'
                          : 'bg-white border-slate-200 text-[#454545]/75 hover:border-[#D9A441]'
                      }`}
                    >
                      {preset.label}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Description */}
          <div>
            <label className="block text-xs font-semibold text-[#454545] mb-1.5">
              توضیحات کامل ملک و نکات کارشناسی
            </label>
            <textarea
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="مشخصات نورگیری، دسترسی، وضعیت سکونت، شرایط پرداخت یا تبدیل رهن..."
              className="w-full px-3.5 py-2.5 text-sm bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
            />
          </div>

          <div className="bg-[#F5F6F6] border border-[#D9A441]/40 rounded-xl p-4 space-y-2.5">
            <div className="flex items-center gap-1.5 text-xs font-bold text-[#454545]">
              <Star className="w-4 h-4 text-[#D9A441] fill-[#D9A441]" />
              <span>تنظیمات نمایش ویژه (بخش برترین‌ها و تازه‌ترین‌ها با فریم ستاره‌دار)</span>
            </div>
            <div className="flex flex-wrap gap-5 pt-1">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#454545] cursor-pointer">
                <input
                  type="checkbox"
                  checked={featured}
                  onChange={(e) => setFeatured(e.target.checked)}
                  className="w-4 h-4 accent-[#D9A441]"
                />
                <span>انتخاب به عنوان فایل برترین (ستاره و فریم طلایی)</span>
              </label>

              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[#454545] cursor-pointer">
                <input
                  type="checkbox"
                  checked={isNew}
                  onChange={(e) => setIsNew(e.target.checked)}
                  className="w-4 h-4 accent-[#009F9B]"
                />
                <span>علامت‌گذاری به عنوان تازه‌ترین فایل (ستاره و فریم ویژه)</span>
              </label>
            </div>
          </div>

          {error && <p className="text-xs text-red-600 font-semibold">{error}</p>}

          <div className="pt-3 border-t border-slate-200 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-semibold text-[#454545] bg-[#F5F6F6] rounded-lg hover:bg-slate-200 cursor-pointer"
            >
              انصراف
            </button>
            <button
              type="submit"
              disabled={saving || uploading}
              className="px-6 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 cursor-pointer"
            >
              {saving
                ? 'در حال ذخیره...'
                : mode === 'create'
                  ? 'ثبت و ارسال فایل'
                  : 'ذخیره تغییرات'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
