import { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import {
  Check,
  Cloud,
  Copy,
  Database,
  HardDrive,
  Image as ImageIcon,
  RefreshCw,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react';
import { apiFetch, formatDateFa, formatNumberFa, toPersianDigits } from '../utils/format';
import { compressImageUnder1MB, formatFileSizeKB } from '../utils/imageCompression';

interface D1Report {
  configured: boolean;
  connected: boolean;
  driver: 'cloudflare-d1-http' | 'cloudflare-d1-worker' | 'local-fallback';
  accountIdMasked: string | null;
  databaseIdMasked: string | null;
  latencyMs: number | null;
  lastSyncedAt: string | null;
  tableCounts?: {
    properties: number;
    consultants: number;
    inquiries: number;
    mediaAssets: number;
  };
  error?: string;
}

interface R2Report {
  configured: boolean;
  connected: boolean;
  driver: 'cloudflare-r2-s3' | 'cloudflare-r2-worker' | 'local-fs-fallback';
  bucketName: string | null;
  publicBaseUrl: string | null;
  latencyMs: number | null;
  totalAssets: number;
  totalBytes: number;
  r2AssetsCount: number;
  localAssetsCount: number;
  error?: string;
}

interface InfraEndpointDoc {
  method: string;
  path: string;
  scope: string;
  description: string;
}

interface InfraStatusResponse {
  syncAvailable?: boolean;
  server: {
    status: string;
    version: string;
    nodeVersion: string;
    uptimeSeconds: number;
    trustProxy: boolean;
    rateLimiterActive: boolean;
    magicByteMediaGuard: boolean;
    sessionSigningMode: string;
    mapsKeyConfigured: boolean;
  };
  d1: D1Report;
  r2: R2Report;
  endpoints: InfraEndpointDoc[];
}

interface MediaAssetItem {
  id: string;
  objectKey: string;
  filename: string;
  mimeType: string;
  sizeBytes: number;
  checksumSha256: string;
  storageProvider: 'cloudflare-r2' | 'local-fs';
  publicUrl: string;
  uploadedBy: string;
  uploadedRole: 'admin' | 'consultant';
  createdAt: string;
}

interface SecretMetadata {
  name: string;
  purpose: string;
  required: boolean;
  configured: boolean;
}

interface AdminInfraPanelProps {
  token: string;
  onNotifyBanner: (msg: string) => void;
}

function formatBytesReadable(bytes: number): string {
  if (bytes < 1024) return `${toPersianDigits(bytes)} بایت`;
  if (bytes < 1024 * 1024) return `${toPersianDigits((bytes / 1024).toFixed(1))} کیلوبایت`;
  return `${toPersianDigits((bytes / (1024 * 1024)).toFixed(2))} مگابایت`;
}

export function AdminInfraPanel({ token, onNotifyBanner }: AdminInfraPanelProps) {
  const [infra, setInfra] = useState<InfraStatusResponse | null>(null);
  const [assets, setAssets] = useState<MediaAssetItem[]>([]);
  const [secrets, setSecrets] = useState<SecretMetadata[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const loadInfraAndMedia = useCallback(async () => {
    setLoading(true);
    try {
      const [infraRes, mediaRes, secretRes] = await Promise.all([
        apiFetch<InfraStatusResponse>('/api/v1/admin/infra/status', {}, token),
        apiFetch<{ assets: MediaAssetItem[] }>('/api/v1/media', {}, token),
        apiFetch<{ secrets: SecretMetadata[] }>('/api/v1/admin/secrets/metadata', {}, token),
      ]);
      setInfra(infraRes);
      setAssets(mediaRes.assets || []);
      setSecrets(secretRes.secrets || []);
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در دریافت وضعیت زیرساخت',
      });
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    loadInfraAndMedia();
  }, [loadInfraAndMedia]);

  const handleCopy = async (text: string) => {
    try {
      await navigator.clipboard?.writeText(text);
      setCopiedText(text);
      setTimeout(() => setCopiedText(null), 1800);
    } catch {
      // ignore clipboard errors
    }
  };

  const handleTestD1 = async () => {
    setBusyAction('test-d1');
    setActionMessage(null);
    try {
      const res = await apiFetch<{ d1: D1Report }>(
        '/api/v1/admin/infra/test-d1',
        { method: 'POST' },
        token,
      );
      setInfra((prev) => (prev ? { ...prev, d1: res.d1 } : prev));
      setActionMessage({
        type: res.d1.connected || !res.d1.configured ? 'ok' : 'err',
        text: res.d1.connected
          ? `اتصال به Cloudflare D1 با موفقیت برقرار شد (${toPersianDigits(res.d1.latencyMs ?? 0)} میلی‌ثانیه).`
          : res.d1.configured
            ? res.d1.error || 'خطا در اتصال به Cloudflare D1.'
            : 'متغیرهای محیطی Cloudflare D1 هنوز تنظیم نشده‌اند؛ سامانه در حالت ذخیره محلی آماده مهاجرت است.',
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در تست اتصال D1',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncD1 = async () => {
    setBusyAction('sync-d1');
    setActionMessage(null);
    try {
      const res = await apiFetch<{ synced: boolean; d1: D1Report }>(
        '/api/v1/admin/infra/sync-d1',
        { method: 'POST' },
        token,
      );
      setInfra((prev) => (prev ? { ...prev, d1: res.d1 } : prev));
      onNotifyBanner('همگام‌سازی کامل جداول با پایگاه‌داده Cloudflare D1 انجام شد.');
      setActionMessage({
        type: 'ok',
        text: 'تمامی جداول فایل‌ها، مشاوران، درخواست‌ها و مدیا با Cloudflare D1 همگام‌سازی شدند.',
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در همگام‌سازی D1',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleTestR2 = async () => {
    setBusyAction('test-r2');
    setActionMessage(null);
    try {
      const res = await apiFetch<{ r2: R2Report }>(
        '/api/v1/admin/infra/test-r2',
        { method: 'POST' },
        token,
      );
      setInfra((prev) => (prev ? { ...prev, r2: res.r2 } : prev));
      setActionMessage({
        type: res.r2.connected || !res.r2.configured ? 'ok' : 'err',
        text: res.r2.connected
          ? `اتصال به باکت Cloudflare R2 (${res.r2.bucketName}) با موفقیت برقرار شد.`
          : res.r2.configured
            ? res.r2.error || 'خطا در اتصال به Cloudflare R2.'
            : 'متغیرهای محیطی Cloudflare R2 هنوز تنظیم نشده‌اند؛ فایل‌ها با کنترل باینری در فضای محلی نگهداری می‌شوند.',
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در تست اتصال R2',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleSyncR2 = async () => {
    setBusyAction('sync-r2');
    setActionMessage(null);
    try {
      const res = await apiFetch<{
        summary: { migrated: number; skipped: number; failed: number };
        r2: R2Report;
      }>('/api/v1/admin/infra/sync-r2', { method: 'POST' }, token);
      setInfra((prev) => (prev ? { ...prev, r2: res.r2 } : prev));
      await loadInfraAndMedia();
      setActionMessage({
        type: 'ok',
        text: `انتقال به R2 انجام شد: ${toPersianDigits(res.summary.migrated)} فایل منتقل شد، ${toPersianDigits(res.summary.skipped)} فایل از قبل در R2 بود.`,
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در انتقال مدیا به R2',
      });
    } finally {
      setBusyAction(null);
    }
  };

  const handleDirectMediaUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;

    setUploadingMedia(true);
    setActionMessage(null);
    try {
      let uploadedCount = 0;
      for (const file of files.slice(0, 5)) {
        const compressed = await compressImageUnder1MB(file);
        await apiFetch<{ url: string; asset: MediaAssetItem }>(
          '/api/v1/media/upload',
          {
            method: 'POST',
            body: JSON.stringify({
              filename: file.name,
              dataUrl: compressed.dataUrl,
            }),
          },
          token,
        );
        uploadedCount += 1;
      }
      await loadInfraAndMedia();
      setActionMessage({
        type: 'ok',
        text: `${toPersianDigits(uploadedCount)} فایل با اعتبارسنجی باینری در سرویس مدیا ثبت شد.`,
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در بارگذاری رسانه',
      });
    } finally {
      setUploadingMedia(false);
      e.target.value = '';
    }
  };

  const handleDeleteAsset = async (asset: MediaAssetItem) => {
    setBusyAction(`del-${asset.id}`);
    setActionMessage(null);
    try {
      await apiFetch(`/api/v1/media/${asset.id}`, { method: 'DELETE' }, token);
      setAssets((prev) => prev.filter((item) => item.id !== asset.id));
      setActionMessage({
        type: 'ok',
        text: `فایل ${asset.filename} از کتابخانه مدیا حذف شد.`,
      });
    } catch (err) {
      setActionMessage({
        type: 'err',
        text: err instanceof Error ? err.message : 'خطا در حذف فایل رسانه',
      });
    } finally {
      setBusyAction(null);
    }
  };

  if (loading && !infra) {
    return (
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-52 bg-[#F5F6F6] rounded-xl animate-pulse" />
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {actionMessage && (
        <div
          className={`rounded-xl px-4 py-3 text-xs font-semibold border ${
            actionMessage.type === 'ok'
              ? 'bg-[#009F9B]/10 border-[#009F9B]/40 text-[#007E7A]'
              : 'bg-red-500/10 border-red-400/40 text-red-600'
          }`}
        >
          {actionMessage.text}
        </div>
      )}

      {/* TOP INFRASTRUCTURE CARDS: D1, R2, API GATEWAY */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Card 1: Cloudflare D1 */}
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/60 flex items-center justify-center text-[#D9A441]">
                  <Database className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#454545]">پایگاه‌داده Cloudflare D1</h3>
                  <p className="text-[11px] text-[#454545]/65">SQL رابطه‌ای و همگام‌سازی خودکار</p>
                </div>
              </div>
              <span
                className={`text-[11px] font-bold ${
                  infra?.d1.connected
                    ? 'text-[#007E7A]'
                    : infra?.d1.configured
                      ? 'text-red-600'
                      : 'text-[#B7791F]'
                }`}
              >
                {infra?.d1.connected
                  ? 'متصل و فعال'
                  : infra?.d1.configured
                    ? 'خطای اتصال'
                    : 'حالت محلی آماده D1'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5 text-[#454545]/80">
              <div className="flex justify-between">
                <span>درایور فعال:</span>
                <span className="font-mono font-semibold text-[#454545]">{infra?.d1.driver}</span>
              </div>
              {infra?.d1.databaseIdMasked && (
                <div className="flex justify-between">
                  <span>شناسه دیتابیس:</span>
                  <span className="font-mono text-[#007E7A]">{infra.d1.databaseIdMasked}</span>
                </div>
              )}
              {infra?.d1.latencyMs !== null && infra?.d1.latencyMs !== undefined && (
                <div className="flex justify-between">
                  <span>تاخیر پاسخ D1:</span>
                  <span className="tabular-nums font-semibold">
                    {toPersianDigits(infra.d1.latencyMs)} ms
                  </span>
                </div>
              )}
              {infra?.d1.tableCounts && (
                <div className="pt-1 border-t border-slate-100 grid grid-cols-2 gap-1 text-[11px]">
                  <span>ملک‌ها: {formatNumberFa(infra.d1.tableCounts.properties)}</span>
                  <span>مشاوران: {formatNumberFa(infra.d1.tableCounts.consultants)}</span>
                  <span>درخواست‌ها: {formatNumberFa(infra.d1.tableCounts.inquiries)}</span>
                  <span>فایل‌های مدیا: {formatNumberFa(infra.d1.tableCounts.mediaAssets)}</span>
                </div>
              )}
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleTestD1}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 text-[#454545] rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'test-d1' ? 'animate-spin' : ''}`} />
              تست اتصال D1
            </button>
            {infra?.syncAvailable !== false && <button
              type="button"
              disabled={busyAction !== null || !infra?.d1.configured}
              onClick={handleSyncD1}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#009F9B] text-white rounded-lg hover:bg-[#007E7A] disabled:opacity-50 cursor-pointer"
            >
              همگام‌سازی D1
            </button>}
          </div>
        </div>

        {/* Card 2: Cloudflare R2 */}
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-white border border-[#009F9B]/50 flex items-center justify-center text-[#007E7A]">
                  <Cloud className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#454545]">فضای ابری Cloudflare R2</h3>
                  <p className="text-[11px] text-[#454545]/65">ذخیره‌سازی مدیا با امضای S3 SigV4</p>
                </div>
              </div>
              <span
                className={`text-[11px] font-bold ${
                  infra?.r2.connected
                    ? 'text-[#007E7A]'
                    : infra?.r2.configured
                      ? 'text-red-600'
                      : 'text-[#B7791F]'
                }`}
              >
                {infra?.r2.connected
                  ? 'متصل و فعال'
                  : infra?.r2.configured
                    ? 'خطای باکت'
                    : 'حالت محلی آماده R2'}
              </span>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5 text-[#454545]/80">
              <div className="flex justify-between">
                <span>درایور ذخیره:</span>
                <span className="font-mono font-semibold text-[#454545]">{infra?.r2.driver}</span>
              </div>
              <div className="flex justify-between">
                <span>نام باکت R2:</span>
                <span className="font-mono text-[#007E7A]">
                  {infra?.r2.bucketName || 'پیکربندی نشده'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>حجم کل مدیا:</span>
                <span className="font-semibold">{formatBytesReadable(infra?.r2.totalBytes ?? 0)}</span>
              </div>
              <div className="pt-1 border-t border-slate-100 grid grid-cols-2 gap-1 text-[11px]">
                <span>روی R2: {formatNumberFa(infra?.r2.r2AssetsCount ?? 0)}</span>
                <span>محلی: {formatNumberFa(infra?.r2.localAssetsCount ?? 0)}</span>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 pt-1">
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={handleTestR2}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 text-[#454545] rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${busyAction === 'test-r2' ? 'animate-spin' : ''}`} />
              تست اتصال R2
            </button>
            {infra?.syncAvailable !== false && <button
              type="button"
              disabled={busyAction !== null || !infra?.r2.configured}
              onClick={handleSyncR2}
              className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-[#009F9B] text-white rounded-lg hover:bg-[#007E7A] disabled:opacity-50 cursor-pointer"
            >
              انتقال به R2
            </button>}
          </div>
        </div>

        {/* Card 3: Backend Security & API Gateway */}
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 space-y-4 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-lg bg-white border border-[#D9A441]/60 flex items-center justify-center text-[#D9A441]">
                  <Server className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-[#454545]">هسته بک‌اند و گیت‌وی API</h3>
                  <p className="text-[11px] text-[#454545]/65">امنیت لایه‌بندی‌شده و نسخه v1</p>
                </div>
              </div>
              <span className="text-[11px] font-bold text-[#007E7A]">پایدار</span>
            </div>

            <div className="bg-white border border-slate-200 rounded-lg p-3 text-xs space-y-1.5 text-[#454545]/80">
              <div className="flex justify-between">
                <span>نسخه موتور Node:</span>
                <span className="font-mono font-semibold">{infra?.server.nodeVersion}</span>
              </div>
              <div className="flex justify-between">
                <span>محدودکننده نرخ (Rate Limit):</span>
                <span className="font-semibold text-[#007E7A]">
                  {infra?.server.rateLimiterActive ? 'فعال' : 'غیرفعال'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>کنترل امضای باینری مدیا:</span>
                <span className="font-semibold text-[#007E7A]">
                  {infra?.server.magicByteMediaGuard ? 'JPG / PNG / WEBP / AVIF' : 'غیرفعال'}
                </span>
              </div>
              <div className="flex justify-between">
                <span>سرویس نقشه گوگل:</span>
                <span className="font-semibold">
                  {infra?.server.mapsKeyConfigured ? 'پیکربندی شده' : 'بدون کلید نقشه'}
                </span>
              </div>
            </div>
          </div>

          <button
            type="button"
            disabled={loading}
            onClick={loadInfraAndMedia}
            className="w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 text-xs font-semibold bg-white border border-slate-200 text-[#454545] rounded-lg hover:border-[#009F9B] hover:text-[#007E7A] cursor-pointer"
          >
            <ShieldCheck className="w-3.5 h-3.5 text-[#D9A441]" />
            بروزرسانی گزارش زنده زیرساخت
          </button>
        </div>
      </div>

      <section className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
        <div>
          <h3 className="text-sm font-bold text-[#454545]">وضعیت فراداده Secretها</h3>
          <p className="mt-1 text-xs text-[#454545]/70">
            فقط وضعیت پیکربندی نمایش داده می‌شود؛ مقدار هیچ Secretی در داشبورد خوانده یا نمایش داده نمی‌شود.
          </p>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {secrets.map((secret) => (
            <div key={secret.name} className="rounded-lg bg-[#F5F6F6] px-3 py-2 text-xs">
              <div className="flex items-center justify-between gap-3">
                <span className="font-mono font-semibold">{secret.name}</span>
                <span className={secret.configured ? 'text-[#007E7A]' : secret.required ? 'text-red-600' : 'text-slate-500'}>
                  {secret.configured ? 'پیکربندی‌شده' : secret.required ? 'موردنیاز' : 'اختیاری'}
                </span>
              </div>
              <p className="mt-1 text-[#454545]/70">{secret.purpose}</p>
            </div>
          ))}
        </div>
      </section>

      {/* MEDIA API LIBRARY & UPLOADER */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <div className="space-y-1">
            <h3 className="text-base font-extrabold text-[#454545] flex items-center gap-2">
              <ImageIcon className="w-4 h-4 text-[#007E7A]" />
              کتابخانه مدیا و آپلودر R2 ({formatNumberFa(assets.length)} فایل)
            </h3>
            <p className="text-xs text-[#454545]/70">
              فایل‌های آپلودشده با امضای باینری و هش SHA-256 کنترل می‌شوند و در صورت فعال بودن R2 مستقیماً در باکت ابری ذخیره می‌گردند.
            </p>
          </div>

          <label className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer shrink-0">
            <Upload className="w-3.5 h-3.5" />
            {uploadingMedia ? 'در حال آپلود...' : 'آپلود تصویر به سرویس مدیا'}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp,image/avif"
              multiple
              disabled={uploadingMedia}
              onChange={handleDirectMediaUpload}
              className="hidden"
            />
          </label>
        </div>

        {assets.length === 0 ? (
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-8 text-center text-xs text-[#454545]/70">
            هنوز تصویری از طریق آپلودر فایل‌ها بارگذاری نشده است. تصاویر پیش‌فرض فایل‌ها در شاخه دارایی‌های سایت قرار دارند.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {assets.map((asset) => (
              <div
                key={asset.id}
                className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-3 flex items-center gap-3"
              >
                <div className="w-16 h-16 rounded-lg overflow-hidden bg-slate-200 shrink-0">
                  <img
                    src={asset.publicUrl}
                    alt={asset.filename}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>

                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-xs font-bold text-[#454545] truncate">
                      {asset.filename}
                    </span>
                    <span className="text-[10px] font-semibold text-[#007E7A] shrink-0">
                      {asset.storageProvider === 'cloudflare-r2' ? 'R2' : 'محلی'}
                    </span>
                  </div>
                  <div className="text-[11px] text-[#454545]/65 flex items-center gap-2">
                    <span>{formatFileSizeKB(asset.sizeBytes)}</span>
                    <span>·</span>
                    <span className="font-mono">{asset.checksumSha256.slice(0, 8)}</span>
                  </div>
                  <div className="text-[10px] text-[#454545]/55">
                    {formatDateFa(asset.createdAt)}
                  </div>
                  <div className="flex items-center gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => handleCopy(asset.publicUrl)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white border border-slate-200 rounded hover:border-[#009F9B] cursor-pointer"
                    >
                      {copiedText === asset.publicUrl ? (
                        <Check className="w-3 h-3 text-[#007E7A]" />
                      ) : (
                        <Copy className="w-3 h-3 text-[#D9A441]" />
                      )}
                      کپی نشانی
                    </button>
                    <button
                      type="button"
                      disabled={busyAction === `del-${asset.id}`}
                      onClick={() => handleDeleteAsset(asset)}
                      className="inline-flex items-center gap-1 px-2 py-1 text-[11px] font-semibold bg-white border border-slate-200 text-red-600 rounded hover:border-red-300 cursor-pointer"
                    >
                      <Trash2 className="w-3 h-3" />
                      حذف
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* API ENDPOINTS & CONNECTIONS REGISTRY */}
      <section className="bg-white border border-slate-200 rounded-xl p-5 sm:p-6 space-y-4">
        <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-3">
          <div>
            <h3 className="text-base font-extrabold text-[#454545] flex items-center gap-2">
              <HardDrive className="w-4 h-4 text-[#D9A441]" />
              مسیرهای رسمی بک‌اند و اتصالات API (v1)
            </h3>
            <p className="text-xs text-[#454545]/70 mt-0.5">
              تمامی اتصالات از لایه کنترل نرخ درخواست (Rate Limit)، شناسه ردیابی خطا و بررسی اعتبارسنجی ورودی عبور می‌کنند.
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-right text-xs">
            <thead>
              <tr className="bg-[#F5F6F6] text-[#454545] border-b border-slate-200">
                <th className="py-2.5 px-3 font-semibold">متد</th>
                <th className="py-2.5 px-3 font-semibold">نشانی API</th>
                <th className="py-2.5 px-3 font-semibold">سطح دسترسی</th>
                <th className="py-2.5 px-3 font-semibold">شرح عملکرد</th>
                <th className="py-2.5 px-3 font-semibold">کپی</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {(infra?.endpoints || []).map((ep) => (
                <tr key={`${ep.method}-${ep.path}`} className="hover:bg-[#F5F6F6]/60">
                  <td className="py-2.5 px-3 font-mono font-bold text-[#007E7A]">{ep.method}</td>
                  <td className="py-2.5 px-3 font-mono text-[#454545]" dir="ltr">
                    {ep.path}
                  </td>
                  <td className="py-2.5 px-3 text-[#454545]/75">{ep.scope}</td>
                  <td className="py-2.5 px-3 text-[#454545]/80">{ep.description}</td>
                  <td className="py-2.5 px-3">
                    <button
                      type="button"
                      onClick={() => handleCopy(ep.path)}
                      className="p-1.5 rounded bg-[#F5F6F6] border border-slate-200 hover:border-[#009F9B] cursor-pointer"
                      aria-label={`کپی ${ep.path}`}
                    >
                      {copiedText === ep.path ? (
                        <Check className="w-3.5 h-3.5 text-[#007E7A]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5 text-[#454545]/70" />
                      )}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
