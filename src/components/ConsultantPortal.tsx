import { PasswordInput } from './PasswordInput';
import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import {
  CheckCircle2,
  Clock,
  Edit3,
  Eye,
  LogOut,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
  UserCheck,
  XCircle,
} from 'lucide-react';
import { CATEGORY_LABELS, type AuthUser, type PropertyItem, type PropertyStatus } from '../types';
import { apiFetch, formatDateFa, formatNumberFa, formatToman } from '../utils/format';
import { PropertyFormModal } from './PropertyFormModal';
import { PWAInstallButton } from './PWAInstallButton';
import { AgentWorkspacePanel } from './AgentWorkspacePanel';

interface ConsultantPortalProps {
  authUser: AuthUser | null;
  token: string | null;
  quickActionSignal?: { action: string; seq: number } | null;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
  onPublicDataChanged: () => void;
}

export function ConsultantPortal({
  authUser,
  token,
  quickActionSignal,
  onAuthSuccess,
  onLogout,
  onNavigate,
  onPublicDataChanged,
}: ConsultantPortalProps) {
  const [authTab, setAuthTab] = useState<'login' | 'register'>('login');
  const [identifier, setIdentifier] = useState(() => { try { return localStorage.getItem('sepanta-agent-username') || ''; } catch { return ''; } });
  const [loginPassword, setLoginPassword] = useState('');

  // Registration fields
  const [fullName, setFullName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [specialty, setSpecialty] = useState('خرید، فروش و اجاره مسکونی');
  const [regPassword, setRegPassword] = useState('');

  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Dashboard state
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);
  const [statusFilter, setStatusFilter] = useState<'all' | PropertyStatus>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [modalState, setModalState] = useState<{
    open: boolean;
    mode: 'create' | 'edit';
    property?: PropertyItem | null;
  }>({ open: false, mode: 'create', property: null });
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [dashboardTab, setDashboardTab] = useState<'properties' | 'business'>('properties');

  const isConsultant = authUser?.role === 'consultant' && Boolean(token);
  const pendingApproval = authUser?.status === 'pending';

  useEffect(() => {
    if (isConsultant) return;
    const viewport = window.visualViewport;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const keepFieldVisible = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const field = document.activeElement;
        if (!(field instanceof HTMLInputElement) || !field.closest('.consultant-auth')) return;
        const rect = field.getBoundingClientRect();
        const top = viewport?.offsetTop ?? 0;
        const bottom = top + (viewport?.height ?? window.innerHeight);
        if (rect.bottom > bottom - 24 || rect.top < top + 16) {
          field.scrollIntoView({ block: 'center', behavior: 'instant' });
        }
      }, 100);
    };
    document.addEventListener('focusin', keepFieldVisible);
    viewport?.addEventListener('resize', keepFieldVisible);
    window.addEventListener('resize', keepFieldVisible);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('focusin', keepFieldVisible);
      viewport?.removeEventListener('resize', keepFieldVisible);
      window.removeEventListener('resize', keepFieldVisible);
    };
  }, [isConsultant]);

  useEffect(() => {
    if (!quickActionSignal || !isConsultant) return;
    if (quickActionSignal.action === 'add' && !pendingApproval) {
      setDashboardTab('properties');
      setModalState({ open: true, mode: 'create', property: null });
    } else if (quickActionSignal.action === 'all') {
      setDashboardTab('properties');
      setStatusFilter('all');
    } else if (quickActionSignal.action === 'approved') {
      setDashboardTab('properties');
      setStatusFilter('approved');
    }
  }, [quickActionSignal, isConsultant, pendingApproval]);

  const loadConsultantProperties = useCallback(async () => {
    if (!token || authUser?.role !== 'consultant') return;
    setLoadingList(true);
    try {
      const res = await apiFetch<{ properties: PropertyItem[] }>(
        '/api/consultant/properties',
        {},
        token,
      );
      setProperties(res.properties);
    } catch {
      // handled cleanly in list view
    } finally {
      setLoadingList(false);
    }
  }, [token, authUser?.role]);

  useEffect(() => {
    if (isConsultant) {
      loadConsultantProperties();
    }
  }, [isConsultant, loadConsultantProperties]);

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget as HTMLFormElement);
    const loginName = String(fields.get('username') || '');
    const loginSecret = String(fields.get('password') || '');
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/consultant/login', {
        method: 'POST',
        body: JSON.stringify({ identifier: loginName, password: loginSecret }),
      });
      try { localStorage.setItem('sepanta-agent-username', loginName); } catch {}
      setIdentifier(loginName);
      setLoginPassword('');
      onAuthSuccess(res.user, 'cookie-session');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در ورود به پنل مشاور');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleRegister = async (e: FormEvent) => {
    e.preventDefault();
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser; pendingApproval: boolean; message: string }>(
        '/api/auth/consultant/register',
        {
          method: 'POST',
          body: JSON.stringify({
            fullName,
            phone,
            email,
            username,
            specialty,
            password: regPassword,
          }),
        },
      );
      if (res.user) { try { localStorage.setItem('sepanta-agent-username', username); } catch {} setIdentifier(username); setLoginPassword(''); setRegPassword(''); setAuthTab('login'); onAuthSuccess(res.user, 'cookie-session'); }
      else setAuthError(res.message);
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در ثبت‌نام مشاور');
    } finally {
      setAuthLoading(false);
    }
  };

  const handleDelete = async (id: string) => {
    if (!token) return;
    try {
      await apiFetch(`/api/consultant/properties/${id}`, { method: 'DELETE' }, token);
      setProperties((prev) => prev.filter((p) => p.id !== id));
      setConfirmDeleteId(null);
      setActionMessage('فایل ملکی حذف شد.');
      onPublicDataChanged();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'خطا در حذف فایل');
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
        `/api/consultant/properties/${prop.id}/highlight`,
        {
          method: 'PATCH',
          body: JSON.stringify({ [field]: nextVal }),
        },
        token,
      );
      setProperties((prev) => prev.map((p) => (p.id === prop.id ? res.property : p)));
      setActionMessage(
        field === 'featured'
          ? nextVal
            ? `فایل ${prop.code} به عنوان «برترین» با ستاره و فریم طلایی تنظیم شد.`
            : `فایل ${prop.code} از حالت برترین خارج شد.`
          : nextVal
            ? `فایل ${prop.code} به عنوان «تازه‌ترین» تنظیم شد.`
            : `برچسب تازه‌ترین فایل ${prop.code} برداشته شد.`,
      );
      onPublicDataChanged();
    } catch (err) {
      setActionMessage(err instanceof Error ? err.message : 'خطا در به‌روزرسانی برچسب');
    }
  };

  const stats = useMemo(() => {
    return {
      total: properties.length,
      approved: properties.filter((p) => p.status === 'approved').length,
      pending: properties.filter((p) => p.status === 'pending').length,
      rejected: properties.filter((p) => p.status === 'rejected').length,
    };
  }, [properties]);

  const filteredProperties = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return properties.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.neighborhood.toLowerCase().includes(q) ||
        p.code.toLowerCase().includes(q)
      );
    });
  }, [properties, statusFilter, searchQuery]);

  // If logged in as admin, inform cleanly
  if (authUser?.role === 'admin') {
    return (
      <div className="max-w-lg mx-auto px-4 py-16">
        <div className="bg-[#F5F6F6] border border-[#D9A441]/50 rounded-2xl p-8 text-center space-y-4">
          <h1 className="text-xl font-extrabold text-[#454545]">
            شما با دسترسی مدیر کل وارد شده‌اید
          </h1>
          <p className="text-sm text-[#454545]/75">
            برای ورود یا ثبت‌نام به عنوان مشاور، ابتدا از حساب مدیر کل خارج شوید یا به پنل مدیریت بازگردید.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => onNavigate('/admin')}
              className="px-4 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
            >
              بازگشت به پنل مدیر کل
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

  // AUTH VIEW (Dedicated Consultant Login & Registration Page)
  if (!isConsultant) {
    return (
      <div className="consultant-auth max-w-[1040px] mx-auto px-4 sm:px-6 py-5 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-8 items-start">
        <div className="order-2 lg:order-1 lg:col-span-5 space-y-4 pt-2">
          <p className="text-xs font-semibold text-[#007E7A]">پورتال اختصاصی مشاوران دپارتمان املاک سپنتا</p>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-[#454545] leading-snug">
            ثبت‌نام، ورود و بارگذاری فایل‌های ملکی
          </h1>
          <p className="text-sm text-[#454545]/75 leading-relaxed">
            مشاوران گرامی می‌توانند در این صفحه حساب کاربری خود را ایجاد کرده و فایل‌های فروش، اجاره، زمین و تجاری را با کد اختصاصی ملک و تا ۱۰ تصویر فشرده‌شده ثبت کنند.
          </p>
          <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5 space-y-3 text-xs text-[#454545]/80">
            <p className="font-bold text-[#454545]">قوانین انتشار فایل و اپلیکیشن مشاور:</p>
            <p>۱. تمامی فایل‌های بارگذاری‌شده با وضعیت «در انتظار تایید» به کارتابل مدیر کل ارسال می‌شوند.</p>
            <p>۲. بلافاصله پس از تایید مدیر کل، فایل در بخش مربوطه و صفحه اصلی سایت منتشر می‌گردد.</p>
            <div className="pt-2">
              <PWAInstallButton
                label="نصب اپلیکیشن مشاور (گوشی و ویندوز)"
                variant="outline"
              />
            </div>
          </div>
        </div>

        <div className="order-1 lg:order-2 lg:col-span-7 bg-[#F5F6F6] border border-[#D9A441]/40 rounded-2xl p-4 sm:p-8 space-y-4">
          <div className="flex justify-center"><div className="bg-[#FFFFFF] px-3 py-1 rounded-lg"><img src="/sepanta-logo.webp" alt="دپارتمان املاک سپنتا" className="h-11 w-auto max-w-[175px] object-contain" /></div></div>
          <div className="grid grid-cols-2 gap-1.5 bg-white p-1 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => {
                setAuthTab('login');
                setAuthError('');
              }}
              className={`py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                authTab === 'login'
                  ? 'bg-[#009F9B] text-white'
                  : 'text-[#454545] hover:bg-[#F5F6F6]'
              }`}
            >
              ورود مشاور
            </button>
            <button
              type="button"
              onClick={() => {
                setAuthTab('register');
                setAuthError('');
              }}
              className={`py-2.5 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                authTab === 'register'
                  ? 'bg-[#009F9B] text-white'
                  : 'text-[#454545] hover:bg-[#F5F6F6]'
              }`}
            >
              ثبت‌نام مشاور جدید
            </button>
          </div>

          {authTab === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  نام کاربری یا ایمیل
                </label>
                <input
                  type="text"
                  required
                  name="username" autoComplete="username" value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  placeholder="نام کاربری یا email@example.com"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">رمز عبور</label>
                <PasswordInput
                  aria-label="رمز عبور ورود"
                  required
                  name="password" autoComplete="current-password" value={loginPassword}
                  onChange={(e) => setLoginPassword(e.target.value)}
                  placeholder="رمز عبور حساب خود را وارد کنید"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              {authError && <p className="text-xs text-red-600 font-semibold">{authError}</p>}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {authLoading ? 'در حال بررسی...' : 'ورود به پنل مشاور'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    نام و نام خانوادگی *
                  </label>
                  <input
                    type="text"
                    required
                    name="fullName" autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="نام کامل مشاور"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    شماره موبایل *
                  </label>
                  <input
                    type="tel"
                    required
                    name="phone" autoComplete="tel"
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="09120000000"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B] tabular-nums"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                    نام کاربری *
                  </label>
                  <input
                    type="text"
                    required
                    minLength={3}
                    maxLength={32}
                    pattern="[a-zA-Z0-9._-]{3,32}"
                    name="username" autoComplete="username" value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder="۳ تا ۳۲ نویسه لاتین"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-[#454545] mb-1.5">ایمیل *</label>
                  <input
                    type="email"
                    required
                    name="email" autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="advisor@example.com"
                    className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  رمز عبور (حداقل ۱۲ کاراکتر) *
                </label>
                <PasswordInput
                  aria-label="رمز عبور ثبت‌نام"
                  required
                  minLength={12}
                  name="password" autoComplete="new-password" value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  placeholder="حداقل ۱۲ کاراکتر"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  حوزه تخصصی و مناطق فعالیت
                </label>
                <input
                  type="text"
                  value={specialty}
                  onChange={(e) => setSpecialty(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>

              {authError && <p className="text-xs text-red-600 font-semibold">{authError}</p>}

              <button
                type="submit"
                disabled={authLoading}
                className="w-full py-3 text-sm font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] disabled:opacity-60 transition-colors cursor-pointer"
              >
                {authLoading ? 'در حال ثبت‌نام...' : 'تکمیل ثبت‌نام و ورود به کارتابل'}
              </button>
            </form>
          )}
        </div>
      </div>
    );
  }

  // CONSULTANT DASHBOARD VIEW
  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      {/* Top Bar */}
      <div className="bg-[#F5F6F6] border border-[#D9A441]/40 rounded-2xl p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-white border border-[#D9A441]/50 flex items-center justify-center text-[#009F9B]">
            <UserCheck className="w-6 h-6" />
          </div>
          <div>
            <h1 className="text-xl font-extrabold text-[#454545]">
              کارتابل مشاور: {authUser?.name}
            </h1>
            <p className="text-xs text-[#454545]/70">
              {authUser?.specialty || 'مشاور دپارتمان املاک سپنتا'} · {authUser?.phone}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <PWAInstallButton label="نصب اپلیکیشن مشاور (موبایل و ویندوز)" variant="compact" />
          <button
            type="button"
            disabled={pendingApproval}
            onClick={() => setModalState({ open: true, mode: 'create', property: null })}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4" />
            اضافه کردن فایل جدید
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

      {actionMessage && (
        <div className="bg-[#009F9B]/10 border border-[#009F9B]/30 rounded-xl px-4 py-3 text-xs font-semibold text-[#007E7A] flex items-center justify-between">
          <span>{actionMessage}</span>
          <button
            type="button"
            onClick={() => setActionMessage('')}
            className="underline cursor-pointer"
          >
            بستن
          </button>
        </div>
      )}

      {pendingApproval && <p role="status" className="bg-amber-50 text-amber-900 border border-amber-200 p-4 rounded-xl">حساب شما در انتظار تایید مدیر است. تا زمان تایید، کارتابل خصوصی قابل مشاهده است اما ثبت یا انتشار فایل فعال نیست.</p>}
      {/* KPI Summary Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5">
          <span className="block text-xs text-[#454545]/65">کل فایل‌های ثبت‌شده</span>
          <span className="text-2xl font-extrabold text-[#454545] tabular-nums mt-1 block">
            {formatNumberFa(stats.total)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5">
          <span className="block text-xs text-[#454545]/65">تاییدشده و منتشر در سایت</span>
          <span className="text-2xl font-extrabold text-[#007E7A] tabular-nums mt-1 block">
            {formatNumberFa(stats.approved)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5">
          <span className="block text-xs text-[#454545]/65">در انتظار تایید مدیر کل</span>
          <span className="text-2xl font-extrabold text-[#B7791F] tabular-nums mt-1 block">
            {formatNumberFa(stats.pending)}
          </span>
        </div>
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-xl p-5">
          <span className="block text-xs text-[#454545]/65">نیازمند اصلاح / رد شده</span>
          <span className="text-2xl font-extrabold text-red-700 tabular-nums mt-1 block">
            {formatNumberFa(stats.rejected)}
          </span>
        </div>
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="بخش‌های کارتابل مشاور">
        <button
          type="button"
          onClick={() => setDashboardTab('properties')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${dashboardTab === 'properties' ? 'bg-[#009F9B] text-white' : 'bg-[#F5F6F6] text-[#454545]'}`}
        >
          فایل‌های ملکی
        </button>
        <button
          type="button"
          onClick={() => setDashboardTab('business')}
          className={`rounded-lg px-4 py-2 text-xs font-semibold ${dashboardTab === 'business' ? 'bg-[#009F9B] text-white' : 'bg-[#F5F6F6] text-[#454545]'}`}
        >
          مشتریان، قرارها و گزارش‌ها
        </button>
      </nav>

      {dashboardTab === 'business' && token && <AgentWorkspacePanel token={token} />}

      {dashboardTab === 'properties' && (
        <>
      {/* Filter & Search Bar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="flex items-center flex-wrap gap-1.5 bg-[#F5F6F6] p-1 rounded-lg border border-slate-200">
          {(
            [
              { key: 'all', label: 'همه فایل‌ها' },
              { key: 'pending', label: 'در انتظار تایید' },
              { key: 'approved', label: 'تایید شده' },
              { key: 'rejected', label: 'رد شده' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.key}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                statusFilter === tab.key
                  ? 'bg-[#009F9B] text-white font-semibold'
                  : 'text-[#454545] hover:bg-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="w-4 h-4 text-[#D9A441] absolute right-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="جستجو بر اساس عنوان، محله یا کد..."
            className="w-full pr-9 pl-3 py-2 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
          />
        </div>
      </div>

      {/* Properties List */}
      {loadingList ? (
        <div className="space-y-3">
          {[1, 2, 3].map((i) => (
            <div key={i} className="h-20 bg-[#F5F6F6] rounded-xl animate-pulse" />
          ))}
        </div>
      ) : filteredProperties.length === 0 ? (
        <div className="bg-[#F5F6F6] border border-slate-200 rounded-2xl p-12 text-center space-y-4">
          <h2 className="text-lg font-bold text-[#454545]">هنوز فایلی در این بخش ثبت نکرده‌اید</h2>
          <p className="text-sm text-[#454545]/70 max-w-md mx-auto">
            روی دکمه «اضافه کردن فایل جدید» کلیک کنید تا اولین فایل فروش، اجاره، مشارکت و ساخت یا تجاری خود را برای بررسی مدیر کل ثبت نمایید.
          </p>
          <button
            type="button"
            onClick={() => setModalState({ open: true, mode: 'create', property: null })}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold text-white bg-[#009F9B] rounded-lg hover:bg-[#007E7A] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            اضافه کردن اولین فایل ملکی
          </button>
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-right text-sm">
              <thead className="bg-[#F5F6F6] border-b border-slate-200 text-xs text-[#454545]/75">
                <tr>
                  <th className="py-3.5 px-4 font-semibold">کد / ملک</th>
                  <th className="py-3.5 px-4 font-semibold">بخش</th>
                  <th className="py-3.5 px-4 font-semibold">متراژ و قیمت</th>
                  <th className="py-3.5 px-4 font-semibold">وضعیت تایید مدیر</th>
                  <th className="py-3.5 px-4 font-semibold">برترین و تازه‌ترین</th>
                  <th className="py-3.5 px-4 font-semibold">تاریخ</th>
                  <th className="py-3.5 px-4 font-semibold text-left">عملیات</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredProperties.map((prop) => (
                  <tr key={prop.id} className="hover:bg-[#F5F6F6]/60 transition-colors">
                    <td className="py-4 px-4">
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 text-xs text-[#454545]/60">
                          <span className="font-mono tabular-nums font-semibold">{prop.code}</span>
                          <span aria-hidden="true">·</span>
                          <span>{prop.neighborhood}</span>
                        </div>
                        <p className="font-bold text-[#454545] line-clamp-1">{prop.title}</p>
                        {prop.status === 'rejected' && prop.adminNote && (
                          <p className="text-xs text-red-700">توضیح مدیر: {prop.adminNote}</p>
                        )}
                      </div>
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap text-xs font-medium text-[#454545]">
                      {CATEGORY_LABELS[prop.category]} · {prop.propertyType}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap tabular-nums text-xs">
                      <span className="block font-semibold text-[#454545]">
                        {formatNumberFa(prop.area)} متر
                      </span>
                      <span className="block text-[#007E7A]">
                        {prop.category === 'rent'
                          ? `رهن ${formatToman(prop.deposit ?? 0)}`
                          : formatToman(prop.price)}
                      </span>
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap text-xs font-semibold">
                      {prop.status === 'approved' && (
                        <span className="inline-flex items-center gap-1.5 text-[#007E7A]">
                          <CheckCircle2 className="w-4 h-4" />
                          تایید و منتشرشده
                        </span>
                      )}
                      {prop.status === 'pending' && (
                        <span className="inline-flex items-center gap-1.5 text-[#B7791F]">
                          <Clock className="w-4 h-4" />
                          در انتظار تایید مدیر
                        </span>
                      )}
                      {prop.status === 'rejected' && (
                        <span className="inline-flex items-center gap-1.5 text-red-700">
                          <XCircle className="w-4 h-4" />
                          رد شده / نیازمند اصلاح
                        </span>
                      )}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleHighlight(prop, 'featured')}
                          title="نمایش در بخش برترین‌ها با فریم ستاره‌دار"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            prop.featured
                              ? 'bg-[#D9A441] border-[#D9A441] text-white'
                              : 'border-slate-200 text-[#454545]/70 hover:border-[#D9A441]'
                          }`}
                        >
                          <Star className={`w-3.5 h-3.5 ${prop.featured ? 'fill-current' : ''}`} />
                          <span>برترین</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleHighlight(prop, 'isNew')}
                          title="علامت‌گذاری به عنوان تازه‌ترین فایل"
                          className={`inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold rounded-lg border cursor-pointer transition-colors ${
                            prop.isNew
                              ? 'bg-[#009F9B] border-[#009F9B] text-white'
                              : 'border-slate-200 text-[#454545]/70 hover:border-[#009F9B]'
                          }`}
                        >
                          <Sparkles className="w-3.5 h-3.5" />
                          <span>تازه‌ترین</span>
                        </button>
                      </div>
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap text-xs text-[#454545]/65 tabular-nums">
                      {formatDateFa(prop.updatedAt)}
                    </td>
                    <td className="py-4 px-4 whitespace-nowrap">
                      <div className="flex items-center justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => onNavigate(`/property/${prop.id}`)}
                          title="مشاهده"
                          className="p-2 rounded-lg border border-slate-200 text-[#454545] hover:border-[#009F9B] hover:text-[#007E7A] cursor-pointer"
                        >
                          <Eye className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setModalState({ open: true, mode: 'edit', property: prop })
                          }
                          title="ویرایش"
                          className="p-2 rounded-lg border border-slate-200 text-[#454545] hover:border-[#D9A441] hover:text-[#007E7A] cursor-pointer"
                        >
                          <Edit3 className="w-4 h-4" />
                        </button>
                        {confirmDeleteId === prop.id ? (
                          <button
                            type="button"
                            onClick={() => handleDelete(prop.id)}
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
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
        </>
      )}

      {/* Property Upload / Edit Modal */}
      {modalState.open && token && (
        <PropertyFormModal
          mode={modalState.mode}
          role="consultant"
          token={token}
          initialProperty={modalState.property}
          onClose={() => setModalState({ open: false, mode: 'create', property: null })}
          onSaved={(saved) => {
            setModalState({ open: false, mode: 'create', property: null });
            setProperties((prev) => {
              const exists = prev.some((p) => p.id === saved.id);
              return exists ? prev.map((p) => (p.id === saved.id ? saved : p)) : [saved, ...prev];
            });
            setActionMessage('فایل با موفقیت ذخیره و برای تایید مدیر کل ارسال شد.');
            onPublicDataChanged();
          }}
        />
      )}
    </div>
  );
}
