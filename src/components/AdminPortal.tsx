import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  LogOut,
  Plus,
  Search,
  Server,
  ShieldCheck,
  Sparkles,
  Star,
  Trash2,
  Users,
  XCircle,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  type AuthUser,
  type ConsultantPublic,
  type InquiryItem,
  type PropertyCategory,
  type PropertyItem,
  type PropertyStatus,
} from '../types';
import { apiFetch, formatDateFa, formatNumberFa, formatToman, toPersianDigits } from '../utils/format';
import { AdminInfraPanel } from './AdminInfraPanel';
import { PropertyFormModal } from './PropertyFormModal';
import { PWAInstallButton } from './PWAInstallButton';

interface AdminPortalProps {
  authUser: AuthUser | null;
  token: string | null;
  quickActionSignal?: { action: string; seq: number } | null;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
  onPublicDataChanged: () => void;
}

type AdminTab = 'properties' | 'consultants' | 'inquiries' | 'infra';

export function AdminPortal({
  authUser,
  token,
  quickActionSignal,
  onAuthSuccess,
  onLogout,
  onNavigate,
  onPublicDataChanged,
}: AdminPortalProps) {
  const [needsSetup, setNeedsSetup] = useState<boolean | null>(null);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Dashboard data
  const [activeTab, setActiveTab] = useState<AdminTab>('properties');
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [consultants, setConsultants] = useState<ConsultantPublic[]>([]);
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [loadingData, setLoadingData] = useState(false);

  // Filters
  const [statusFilter, setStatusFilter] = useState<'all' | PropertyStatus>('all');
  const [categoryFilter, setCategoryFilter] = useState<'all' | PropertyCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');

  // Inline Moderation / Modals
  const [rejectingId, setRejectingId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    property?: PropertyItem | null;
  }>({ open: false, mode: 'create', property: null });
  const [feedbackBanner, setFeedbackBanner] = useState('');

  const isAdmin = authUser?.role === 'admin' && Boolean(token);

  useEffect(() => {
    if (!quickActionSignal || !isAdmin) return;
    if (quickActionSignal.action === 'add') {
      setModalState({ open: true, mode: 'create', property: null });
    } else if (
      quickActionSignal.action === 'properties' ||
      quickActionSignal.action === 'consultants' ||
      quickActionSignal.action === 'inquiries'
    ) {
      setActiveTab(quickActionSignal.action);
    }
  }, [quickActionSignal, isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      apiFetch<{ needsSetup: boolean }>('/api/auth/admin/status')
        .then((res) => setNeedsSetup(res.needsSetup))
        .catch(() => setNeedsSetup(false));
    }
  }, [isAdmin]);

  const loadOverview = useCallback(async () => {
    if (!token || authUser?.role !== 'admin') return;
    setLoadingData(true);
    try {
      const res = await apiFetch<{
        properties: PropertyItem[];
        consultants: ConsultantPublic[];
        inquiries: InquiryItem[];
      }>('/api/admin/overview', {}, token);
      setProperties(res.properties);
      setConsultants(res.consultants);
      setInquiries(res.inquiries);
    } catch {
      // handled cleanly
    } finally {
      setLoadingData(false);
    }
  }, [token, authUser?.role]);

  useEffect(() => {
    if (isAdmin) {
      loadOverview();
    }
  }, [isAdmin, loadOverview]);

  const handleSetup = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    if (password !== confirmPassword) {
      setAuthError('رمز عبور و تکرار آن یکسان نیستند.');
      return;
    }
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/admin/setup', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      onAuthSuccess(res.user, res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در تنظیم رمز مدیر کل');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ token: string; user: AuthUser }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({ password }),
      });
      onAuthSuccess(res.user, res.token);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در ورود مدیر کل');
    } finally {
      setAuthLoading(false);
    }
  };

  const handlePropertyStatus = async (
    id: string,
    status: PropertyStatus,
    adminNote = '',
  ) => {
    if (!token) return;
    try {
      const res = await apiFetch<{ property: PropertyItem }>(
        `/api/admin/properties/${id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status, adminNote }),
        },
        token,
      );
      setProperties((prev) => prev.map((p) => (p.id === id ? res.property : p)));
      setRejectingId(null);
      setRejectReason('');
      setFeedbackBanner(
        status === 'approved'
          ? 'فایل تایید شد و اکنون در لندینگ و صفحه دسته‌بندی نمایش داده می‌شود.'
          : status === 'rejected'
            ? 'فایل رد شد و یادداشت اصلاح برای مشاور ثبت گردید.'
            : 'وضعیت فایل به حالت انتظار تغییر یافت.',
      );
      onPublicDataChanged();
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : 'خطا در تغییر وضعیت');
    }
  };

  const handleToggleHighlight = async (
    prop: PropertyItem,
    field: 'featured' | 'isNew',
  ) => {
    if (!token) return;
    const nextVal = field === 'featured' ? !prop.featured : !Boolean(prop.isNew);
    try {
      const res = await apiFetch<{ property: PropertyItem }>(
        `/api/admin/properties/${prop.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ [field]: nextVal }),
        },
        token,
      );
      setProperties((prev) => prev.map((p) => (p.id === prop.id ? res.property : p)));
      setFeedbackBanner(
        field === 'featured'
          ? nextVal
            ? `فایل ${prop.code} در بخش برترین‌ها با ستاره و فریم طلایی فعال شد.`
            : `فایل ${prop.code} از بخش برترین‌ها خارج شد.`
          : nextVal
            ? `فایل ${prop.code} به عنوان تازه‌ترین با ستاره فعال شد.`
            : `برچسب تازه‌ترین فایل ${prop.code} برداشته شد.`,
      );
      onPublicDataChanged();
    } catch {
      // silent fallback
    }
  };

  const handleDeleteProperty = async (id: string) => {
    if (!token) return;
    try {
      await apiFetch(`/api/admin/properties/${id}`, { method: 'DELETE' }, token);
      setProperties((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      setFeedbackBanner('فایل ملکی به صورت کامل حذف شد.');
      onPublicDataChanged();
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : 'خطا در حذف فایل');
    }
  };

  const handleToggleConsultantStatus = async (c: ConsultantPublic) => {
    if (!token) return;
    const nextStatus = c.status === 'active' ? 'suspended' : 'active';
    try {
      const res = await apiFetch<{ consultant: ConsultantPublic }>(
        `/api/admin/consultants/${c.id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
        token,
      );
      setConsultants((prev) => prev.map((item) => (item.id === c.id ? res.consultant : item)));
      setFeedbackBanner(
        nextStatus === 'active'
          ? `دسترسی مشاور ${c.fullName} فعال شد.`
          : `دسترسی مشاور ${c.fullName} موقتاً مسدود شد.`,
      );
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : 'خطا در تغییر وضعیت مشاور');
    }
  };

  const handleInquiryStatus = async (inq: InquiryItem) => {
    if (!token) return;
    const nextStatus = inq.status === 'pending' ? 'contacted' : 'pending';
    try {
      const res = await apiFetch<{ inquiry: InquiryItem }>(
        `/api/admin/inquiries/${inq.id}`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status: nextStatus }),
        },
        token,
      );
      setInquiries((prev) => prev.map((item) => (item.id === inq.id ? res.inquiry : item)));
    } catch {
      // ignore
    }
  };

  const stats = useMemo(() => {
    return {
      total: properties.length,
      pending: properties.filter((p) => p.status === 'pending').length,
      approved: properties.filter((p) => p.status === 'approved').length,
      consultantsActive: consultants.filter((c) => c.status === 'active').length,
      inquiriesPending: inquiries.filter((i) => i.status === 'pending').length,
    };
  }, [properties, consultants, inquiries]);

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.neighborhood.toLowerCase().includes(q) ||
        p.consultantName.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [properties, statusFilter, categoryFilter, searchQuery]);

  // If logged in as consultant, inform cleanly
  if (authUser?.role === 'consultant') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-[#F5F6F6] border border-[#D9A441]/50 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#454545]">
            شما با حساب مشاور وارد شده‌اید
          </h1>
          <p className="text-sm text-[#454545]/75">
            برای ورود به پنل مدیر کل، ابتدا از حساب مشاور خود خارج شوید.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/consultant')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
            >
              بازگشت به کارتابل مشاور
            </button>
            <button
              type="button"
              onClick={onLogout}
              className="px-4 py-2 text-xs font-semibold text-[#454545] bg-white border border-slate-200 rounded-lg hover:bg-slate-100 cursor-pointer"
            >
              خروج از حساب
            </button>
          </div>
        </div>
      </div>
    );
  }

  // ADMIN LOGIN OR FIRST-RUN SETUP PAGE
  if (!isAdmin) {
    return (
      <div className="max-w-md mx-auto px-4 py-14">
        <div className="bg-[#F5F6F6] border border-[#D9A441]/60 rounded-2xl p-7 sm:p-8 space-y-6">
          <div className="space-y-2 text-center">
            <div className="w-12 h-12 mx-auto rounded-xl bg-white border border-[#D9A441] flex items-center justify-center text-[#D9A441]">
              <ShieldCheck className="w-6 h-6" />
            </div>
            <h1 className="text-xl font-extrabold text-[#454545]">
              {needsSetup ? 'تنظیم رمز عبور مدیر کل (اولین ورود)' : 'ورود به پنل مدیر کل'}
            </h1>
            <p className="text-xs text-[#454545]/75 leading-relaxed">
              {needsSetup
                ? 'برای راه‌اندازی پنل مدیریت املاک سپنتا، رمز عبور اختصاصی مدیر کل را تعیین نمایید.'
                : 'برای کنترل فایل‌های مشاوران و تایید انتشار آگهی‌ها وارد شوید.'}
            </p>
          </div>

          {needsSetup === null ? (
            <div className="h-32 bg-white/60 rounded-xl animate-pulse" />
          ) : needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  رمز عبور جدید مدیر کل (حداقل ۶ کاراکتر)
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  تکرار رمز عبور
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              {authError && <p className="text-xs text-red-600 font-semibold">{authError}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {authLoading ? 'در حال ثبت...' : 'ثبت رمز عبور و ورود به مدیریت'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  رمز عبور مدیر کل
                </label>
                <input
                  type="password"
                  required
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور مدیریت را وارد کنید"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              {authError && <p className="text-xs text-red-600 font-semibold">{authError}</p>}
              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {authLoading ? 'در حال بررسی...' : 'ورود به پنل مدیر کل'}
              </button>
            </form>
          )}

          <div className="pt-3 border-t border-slate-200 flex justify-center">
            <PWAInstallButton label="نصب اپلیکیشن مدیریت (ویندوز و موبایل)" variant="outline" />
          </div>
        </div>
      </div>
    );
  }

  // GENERAL MANAGER DASHBOARD
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Header Bar */}
      <div className="bg-[#F5F6F6] border border-[#D9A441]/50 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white border border-[#D9A441] flex items-center justify-center text-[#D9A441]">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#454545]">
              پنل مدیریت کل املاک سپنتا
            </h1>
            <p className="text-xs text-[#454545]/70">
              کنترل فایل‌های ارسالی مشاوران، تایید انتشار در بخش‌های سایت و مدیریت دسترسی‌ها
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <PWAInstallButton label="نصب اپلیکیشن مدیریت (ویندوز و گوشی)" variant="compact" />
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: 'create', property: null })}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            افزودن فایل جدید
          </button>
          <button
            type="button"
            onClick={onLogout}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-[#454545] bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            خروج
          </button>
        </div>
      </div>

      {feedbackBanner && (
        <div className="bg-[#009F9B]/10 border border-[#009F9B]/40 rounded-xl px-4 py-3 text-xs font-semibold text-[#007E7A] flex items-center justify-between">
          <span>{feedbackBanner}</span>
          <button
            type="button"
            onClick={() => setFeedbackBanner('')}
            className="underline cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4">
          <span className="block text-xs text-[#454545]/65">در انتظار تایید</span>
          <span className="text-2xl font-extrabold text-[#B7791F] tabular-nums mt-1 block">
            {formatNumberFa(stats.pending)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4">
          <span className="block text-xs text-[#454545]/65">تاییدشده (منتشر)</span>
          <span className="text-2xl font-extrabold text-[#007E7A] tabular-nums mt-1 block">
            {formatNumberFa(stats.approved)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4">
          <span className="block text-xs text-[#454545]/65">کل فایل‌های سامانه</span>
          <span className="text-2xl font-extrabold text-[#454545] tabular-nums mt-1 block">
            {formatNumberFa(stats.total)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4">
          <span className="block text-xs text-[#454545]/65">مشاوران فعال</span>
          <span className="text-2xl font-extrabold text-[#454545] tabular-nums mt-1 block">
            {formatNumberFa(stats.consultantsActive)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4">
          <span className="block text-xs text-[#454545]/65">درخواست بازدید جدید</span>
          <span className="text-2xl font-extrabold text-[#007E7A] tabular-nums mt-1 block">
            {formatNumberFa(stats.inquiriesPending)}
          </span>
        </div>
      </div>

      {/* Main Section Tabs */}
      <div className="flex items-center flex-wrap gap-2 border-b border-slate-200 pb-3">
        <button
          type="button"
          onClick={() => setActiveTab('properties')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'properties'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          کنترل و مدیریت همه فایل‌ها ({formatNumberFa(properties.length)})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('consultants')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'consultants'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          <Users className="w-3.5 h-3.5" />
          مدیریت مشاوران ({formatNumberFa(consultants.length)})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('inquiries')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'inquiries'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          درخواست‌های بازدید و مشاوره ({formatNumberFa(inquiries.length)})
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('infra')}
          className={`inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'infra'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          <Server className="w-3.5 h-3.5" />
          زیرساخت D1 / R2 و مدیا API
        </button>
      </div>

      {/* TAB 1: PROPERTIES MODERATION & CONTROL */}
      {activeTab === 'properties' && (
        <div className="space-y-5">
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-4 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div className="flex items-center flex-wrap gap-1.5 bg-white p-1 rounded-lg border border-slate-200">
              {(
                [
                  { key: 'all', label: 'همه وضعیت‌ها' },
                  { key: 'pending', label: 'در انتظار تایید' },
                  { key: 'approved', label: 'تاییدشده' },
                  { key: 'rejected', label: 'ردشده' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.key}
                  type="button"
                  onClick={() => setStatusFilter(tab.key)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    statusFilter === tab.key
                      ? 'bg-[#009F9B] text-white font-semibold'
                      : 'text-[#454545] hover:bg-[#F5F6F6]'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex flex-col sm:flex-row gap-3">
              <select
                value={categoryFilter}
                onChange={(e) => setCategoryFilter(e.target.value as 'all' | PropertyCategory)}
                className="px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
              >
                <option value="all">همه بخش‌ها</option>
                <option value="sale">فروش</option>
                <option value="rent">اجاره</option>
                <option value="land">زمین</option>
                <option value="other">تجاری و سایر</option>
              </select>

              <div className="relative w-full sm:w-64">
                <Search className="w-4 h-4 text-[#D9A441] absolute right-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="جستجو در عنوان، مشاور یا کد..."
                  className="w-full pr-9 pl-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
            </div>
          </div>

          {loadingData ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <div key={i} className="h-24 bg-[#F5F6F6] rounded-xl animate-pulse" />
              ))}
            </div>
          ) : filteredProperties.length === 0 ? (
            <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-10 text-center text-sm text-[#454545]/75">
              فایلی با فیلترهای انتخابی وجود ندارد.
            </div>
          ) : (
            <div className="space-y-3">
              {filteredProperties.map((prop) => (
                <div
                  key={prop.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 space-y-4"
                >
                  <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                    <div className="flex items-start gap-4">
                      <img
                        src={prop.images?.[0] || '/src/assets/images/hero_sepanta_architecture_1797409349009.jpg'}
                        alt={prop.title}
                        referrerPolicy="no-referrer"
                        className="w-24 h-20 rounded-lg object-cover bg-[#F5F6F6] border border-slate-200 shrink-0"
                      />
                      <div className="space-y-1.5">
                        <div className="flex items-center flex-wrap gap-2 text-xs text-[#454545]/65">
                          <span className="font-mono tabular-nums font-bold text-[#454545]">
                            {prop.code}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#007E7A]">
                            {CATEGORY_LABELS[prop.category]}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{prop.propertyType}</span>
                          <span aria-hidden="true">·</span>
                          <span>
                            {prop.city}، {prop.neighborhood}
                          </span>
                        </div>
                        <h3 className="text-base font-bold text-[#454545]">{prop.title}</h3>
                        <div className="flex items-center flex-wrap gap-3 text-xs text-[#454545]/75 tabular-nums">
                          <span>مشاور: {prop.consultantName}</span>
                          <span aria-hidden="true">·</span>
                          <span>{formatNumberFa(prop.area)} متر</span>
                          <span aria-hidden="true">·</span>
                          <span className="font-semibold text-[#454545]">
                            {prop.category === 'rent'
                              ? `رهن ${formatToman(prop.deposit ?? 0)} / اجاره ${formatToman(prop.monthlyRent ?? 0)}`
                              : formatToman(prop.price)}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Status & Controls */}
                    <div className="flex flex-col sm:flex-row lg:flex-col items-start sm:items-center lg:items-end gap-3 shrink-0">
                      <div className="text-xs font-bold">
                        {prop.status === 'approved' && (
                          <span className="inline-flex items-center gap-1.5 text-[#007E7A]">
                            <CheckCircle2 className="w-4 h-4" />
                            تایید شده و منتشر در سایت
                          </span>
                        )}
                        {prop.status === 'pending' && (
                          <span className="inline-flex items-center gap-1.5 text-[#B7791F]">
                            <Clock className="w-4 h-4" />
                            در انتظار تایید مدیر کل
                          </span>
                        )}
                        {prop.status === 'rejected' && (
                          <span className="inline-flex items-center gap-1.5 text-red-700">
                            <XCircle className="w-4 h-4" />
                            رد شده
                          </span>
                        )}
                      </div>

                      <div className="flex items-center flex-wrap gap-2">
                        {prop.status !== 'approved' && (
                          <button
                            type="button"
                            onClick={() => handlePropertyStatus(prop.id, 'approved')}
                            className="px-3 py-1.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
                          >
                            تایید و انتشار
                          </button>
                        )}
                        {prop.status !== 'rejected' && (
                          <button
                            type="button"
                            onClick={() => {
                              setRejectingId(prop.id);
                              setRejectReason(prop.adminNote || '');
                            }}
                            className="px-3 py-1.5 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 cursor-pointer"
                          >
                            رد فایل
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleToggleHighlight(prop, 'featured')}
                          title="تنظیم به عنوان برترین (ستاره و فریم طلایی)"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            prop.featured
                              ? 'bg-[#D9A441] border-[#D9A441] text-white'
                              : 'border-slate-200 text-[#454545]/75 hover:border-[#D9A441]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${prop.featured ? 'fill-current' : ''}`} />
                          <span>برترین</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleHighlight(prop, 'isNew')}
                          title="تنظیم به عنوان تازه‌ترین (ستاره و فریم ویژه)"
                          className={`inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            prop.isNew
                              ? 'bg-[#009F9B] border-[#009F9B] text-white'
                              : 'border-slate-200 text-[#454545]/75 hover:border-[#009F9B]'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>تازه‌ترین</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => onNavigate(`/property/${prop.id}`)}
                          title="مشاهده"
                          className="p-2 rounded-lg border border-slate-200 text-[#454545] hover:border-[#009F9B] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalState({ open: true, mode: 'edit', property: prop })
                          }
                          title="ویرایش"
                          className="p-2 rounded-lg border border-slate-200 text-[#454545] hover:border-[#D9A441] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === prop.id ? (
                          <button
                            type="button"
                            onClick={() => handleDeleteProperty(prop.id)}
                            className="px-2.5 py-1.5 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                          >
                            تایید حذف
                          </button>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteId(prop.id)}
                            title="حذف"
                            className="p-2 rounded-lg border border-slate-200 text-[#454545] hover:border-red-400 hover:text-red-600 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Inline Reject Reason Form */}
                  {rejectingId === prop.id && (
                    <div className="pt-3 border-t border-slate-200 flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        value={rejectReason}
                        onChange={(e) => setRejectReason(e.target.value)}
                        placeholder="دلیل رد یا مورد نیازمند اصلاح را برای مشاور بنویسید..."
                        className="flex-1 px-3 py-2 text-xs bg-[#F5F6F6] border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                      />
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handlePropertyStatus(prop.id, 'rejected', rejectReason)}
                          className="px-4 py-2 text-xs font-semibold text-white bg-red-600 rounded-lg hover:bg-red-700 cursor-pointer"
                        >
                          ثبت رد فایل
                        </button>
                        <button
                          type="button"
                          onClick={() => setRejectingId(null)}
                          className="px-3 py-2 text-xs font-semibold text-[#454545] bg-[#F5F6F6] rounded-lg cursor-pointer"
                        >
                          انصراف
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: CONSULTANTS MANAGEMENT */}
      {activeTab === 'consultants' && (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F5F6F6] border-b border-slate-200 text-xs text-[#454545]/75">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">نام مشاور</th>
                  <th className="py-3.5 px-4 font-semibold">شماره تماس / ایمیل</th>
                  <th className="py-3.5 px-4 font-semibold">حوزه تخصصی</th>
                  <th className="py-3.5 px-4 font-semibold">تعداد فایل‌ها</th>
                  <th className="py-3.5 px-4 font-semibold">وضعیت دسترسی</th>
                  <th className="py-3.5 px-4 font-semibold text-left">کنترل دسترسی</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {consultants.map((c) => {
                  const totalFiles = properties.filter((p) => p.consultantId === c.id).length;
                  const approvedFiles = properties.filter(
                    (p) => p.consultantId === c.id && p.status === 'approved',
                  ).length;
                  return (
                    <tr key={c.id} className="hover:bg-[#F5F6F6]/60">
                      <td className="py-4 px-4">
                        <p className="font-bold text-[#454545]">{c.fullName}</p>
                        <span className="text-xs font-mono text-[#454545]/60">{c.licenseCode}</span>
                      </td>
                      <td className="py-4 px-4 text-xs tabular-nums">
                        <span className="block font-semibold text-[#454545]">
                          {toPersianDigits(c.phone)}
                        </span>
                        <span className="block text-[#454545]/65">{c.email}</span>
                      </td>
                      <td className="py-4 px-4 text-xs text-[#454545]/80">{c.specialty}</td>
                      <td className="py-4 px-4 text-xs tabular-nums">
                        <span className="font-bold text-[#454545]">{formatNumberFa(totalFiles)}</span>{' '}
                        <span className="text-[#007E7A]">({formatNumberFa(approvedFiles)} تاییدشده)</span>
                      </td>
                      <td className="py-4 px-4 text-xs font-semibold">
                        {c.status === 'active' ? (
                          <span className="text-[#007E7A]">فعال</span>
                        ) : (
                          <span className="text-red-700">مسدود شده</span>
                        )}
                      </td>
                      <td className="py-4 px-4 text-left">
                        <button
                          type="button"
                          onClick={() => handleToggleConsultantStatus(c)}
                          className={`px-3 py-1.5 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            c.status === 'active'
                              ? 'text-red-700 border-red-200 bg-red-50 hover:bg-red-100'
                              : 'text-[#007E7A] border-[#009F9B]/30 bg-[#009F9B]/10 hover:bg-[#009F9B]/20'
                          }`}
                        >
                          {c.status === 'active' ? 'مسدود کردن' : 'فعال‌سازی مجدد'}
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 3: CLIENT INQUIRIES */}
      {activeTab === 'inquiries' && (
        <div className="space-y-3">
          {inquiries.length === 0 ? (
            <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-10 text-center text-sm text-[#454545]/75">
              هنوز درخواستی ثبت نشده است.
            </div>
          ) : (
            inquiries.map((inq) => (
              <div
                key={inq.id}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center flex-wrap gap-2 text-xs text-[#454545]/70">
                    <span className="font-bold text-[#454545]">{inq.visitorName}</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-semibold text-[#007E7A]">
                      {toPersianDigits(inq.visitorPhone)}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{formatDateFa(inq.createdAt)}</span>
                  </div>
                  {inq.propertyTitle && (
                    <p className="text-xs font-semibold text-[#007E7A]">
                      مربوط به ملک: {inq.propertyTitle} ({inq.propertyCode})
                    </p>
                  )}
                  <p className="text-sm text-[#454545]/85">{inq.message}</p>
                  <p className="text-xs text-[#454545]/60">زمان پیشنهادی: {inq.preferredTime}</p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  <span
                    className={`text-xs font-bold ${
                      inq.status === 'contacted' ? 'text-[#007E7A]' : 'text-[#B7791F]'
                    }`}
                  >
                    {inq.status === 'contacted' ? 'پیگیری شده' : 'در انتظار تماس'}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleInquiryStatus(inq)}
                    className="px-3.5 py-2 text-xs font-semibold bg-[#F5F6F6] border border-slate-200 rounded-lg hover:border-[#009F9B] cursor-pointer"
                  >
                    {inq.status === 'contacted' ? 'بازگردانی به انتظار' : 'ثبت به عنوان پیگیری شده'}
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* TAB 4: CLOUDFLARE D1, R2 MEDIA & API GATEWAY */}
      {activeTab === 'infra' && token && (
        <AdminInfraPanel
          token={token}
          onNotifyBanner={(msg) => setFeedbackBanner(msg)}
        />
      )}

      {/* Admin Direct Create / Edit Property Modal */}
      {modalState.open && token && (
        <PropertyFormModal
          mode={modalState.mode}
          role="admin"
          token={token}
          initialProperty={modalState.property}
          onClose={() => setModalState({ open: false, mode: 'create', property: null })}
          onSaved={(saved) => {
            setModalState({ open: false, mode: 'create', property: null });
            setProperties((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
            });
            setFeedbackBanner('تغییرات فایل ملکی با موفقیت ذخیره شد.');
            onPublicDataChanged();
          }}
        />
      )}
    </div>
  );
}
