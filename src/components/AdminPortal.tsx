import { PasswordInput } from './PasswordInput';
import { AdminChatPanel, ChatNotificationButton, useAdminChat } from './AdminChatPanel';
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
import { apiFetch, formatDateFa, formatNumberFa, formatToman, generateTotpSecret, toPersianDigits } from '../utils/format';
import { AdminInfraPanel } from './AdminInfraPanel';
import { PropertyFormModal } from './PropertyFormModal';
import { PWAInstallButton } from './PWAInstallButton';
import { TurnstileChallenge } from './TurnstileChallenge';
import { NewsManagementPanel } from './NewsManagementPanel';
import { WebsiteContentPanel } from './WebsiteContentPanel';

interface AdminPortalProps {
  authUser: AuthUser | null;
  token: string | null;
  quickActionSignal?: { action: string; seq: number } | null;
  onAuthSuccess: (user: AuthUser, token: string) => void;
  onLogout: () => void;
  onNavigate: (path: string) => void;
  onPublicDataChanged: () => void;
}

type AdminTab = 'properties' | 'approvals' | 'consultants' | 'inquiries' | 'content' | 'news' | 'infra' | 'chat';

interface ApprovalRequest {
  id: string;
  propertyId: string;
  revisionId: string | null;
  status: string;
  reviewNote: string | null;
  createdAt: string;
  title: string;
  code: string;
  agentName: string;
  revision: Record<string, unknown> | null;
}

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
  const [secretLoginAvailable, setSecretLoginAvailable] = useState(false);
  const [bootstrapKey, setBootstrapKey] = useState('');
  const [adminFullName, setAdminFullName] = useState('');
  const [adminEmail, setAdminEmail] = useState('');
  const [adminUsername, setAdminUsername] = useState('');
  const [adminIdentifier, setAdminIdentifier] = useState(() => { try { return localStorage.getItem('sepanta-admin-username') || ''; } catch { return ''; } });
  const [adminTotpSecret, setAdminTotpSecret] = useState('');
  const [adminTotpCode, setAdminTotpCode] = useState('');
  const [loginTotpCode, setLoginTotpCode] = useState('');
  const [bootstrapTurnstileToken, setBootstrapTurnstileToken] = useState('');
  const [loginTurnstileToken, setLoginTurnstileToken] = useState('');
  const [turnstileGeneration, setTurnstileGeneration] = useState(0);
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [authError, setAuthError] = useState('');
  const [authLoading, setAuthLoading] = useState(false);

  // Dashboard data
  const [activeTab, setActiveTab] = useState<AdminTab>('properties');
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [editingAgent,setEditingAgent] = useState<ConsultantPublic|null>(null);
  const [consultants, setConsultants] = useState<ConsultantPublic[]>([]);
  const [inquiries, setInquiries] = useState<InquiryItem[]>([]);
  const [approvals, setApprovals] = useState<ApprovalRequest[]>([]);
  const [approvalNote, setApprovalNote] = useState('');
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
  const chat = useAdminChat(isAdmin);
  const setBootstrapChallenge = useCallback((value: string) => setBootstrapTurnstileToken(value), []);
  const setLoginChallenge = useCallback((value: string) => setLoginTurnstileToken(value), []);

  useEffect(() => {
    if (!quickActionSignal || !isAdmin) return;
    if (quickActionSignal.action === 'add') {
      setModalState({ open: true, mode: 'create', property: null });
    } else if (
      quickActionSignal.action === 'properties' ||
      quickActionSignal.action === 'approvals' ||
      quickActionSignal.action === 'consultants' ||
      quickActionSignal.action === 'inquiries'
    ) {
      setActiveTab(quickActionSignal.action);
    }
  }, [quickActionSignal, isAdmin]);

  useEffect(() => {
    if (!isAdmin) {
      apiFetch<{ needsSetup: boolean; secretLoginAvailable?: boolean }>('/api/auth/admin/status')
        .then((res) => { setNeedsSetup(res.needsSetup); setSecretLoginAvailable(res.secretLoginAvailable === true); })
        .catch(() => setNeedsSetup(false));
    }
  }, [isAdmin]);

  const loadOverview = useCallback(async () => {
    if (!token || authUser?.role !== 'admin') return;
    setLoadingData(true);
    try {
      const [res, approvalRes] = await Promise.all([
        apiFetch<{
          properties: PropertyItem[];
          consultants: ConsultantPublic[];
          inquiries: InquiryItem[];
        }>('/api/admin/overview', {}, token),
        apiFetch<{ approvals: ApprovalRequest[] }>('/api/admin/approvals', {}, token),
      ]);
      setProperties(res.properties);
      setConsultants(res.consultants);
      setInquiries(res.inquiries);
      setApprovals(approvalRes.approvals);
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
    if (!adminTotpSecret || !/^\d{6}$/.test(adminTotpCode)) {
      setAuthError('ابتدا رمز TOTP را ایجاد و کد شش‌رقمی آن را وارد کنید.');
      return;
    }
    setAuthLoading(true);
    try {
      await apiFetch<{ user: AuthUser }>('/api/auth/admin/bootstrap', {
        method: 'POST',
        headers: { 'X-Admin-Bootstrap-Key': bootstrapKey },
        body: JSON.stringify({
          fullName: adminFullName,
          email: adminEmail,
          username: adminUsername,
          password,
          totpSecret: adminTotpSecret,
          totpCode: adminTotpCode,
          turnstileToken: bootstrapTurnstileToken,
        }),
      });
      setNeedsSetup(false);
      setPassword('');
      setConfirmPassword('');
      setBootstrapKey('');
      setAuthError('حساب مدیر ایجاد شد. برای ورود، رمز عبور و کد TOTP را وارد کنید.');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در تنظیم رمز مدیر کل');
    } finally {
      setAuthLoading(false);
      setTurnstileGeneration((generation) => generation + 1);
    }
  };

  const handleLogin = async (e: FormEvent) => {
    e.preventDefault();
    const fields = new FormData(e.currentTarget as HTMLFormElement);
    const loginName = String(fields.get('username') || '');
    const loginSecret = String(fields.get('password') || '');
    setAuthError('');
    setAuthLoading(true);
    try {
      const res = await apiFetch<{ user: AuthUser }>('/api/auth/admin/login', {
        method: 'POST',
        body: JSON.stringify({
          identifier: loginName,
          password: loginSecret,
          totpCode: loginTotpCode,
          turnstileToken: loginTurnstileToken,
        }),
      });
      try { localStorage.setItem('sepanta-admin-username', loginName); } catch {}
      setAdminIdentifier(loginName);
      setPassword('');
      onAuthSuccess(res.user, 'cookie-session');
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'خطا در ورود مدیر کل');
    } finally {
      setAuthLoading(false);
      setTurnstileGeneration((generation) => generation + 1);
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

  const handleApprovalDecision = async (
    approval: ApprovalRequest,
    status: 'approved' | 'rejected' | 'changes_requested',
  ) => {
    if (!token) return;
    try {
      await apiFetch(`/api/admin/approvals/${approval.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, note: approvalNote }),
      }, token);
      setApprovalNote('');
      setFeedbackBanner(
        status === 'approved'
          ? 'درخواست ملک تایید و نسخه جدید منتشر شد.'
          : status === 'rejected'
            ? 'درخواست ملک رد شد و دلیل برای مشاور ثبت گردید.'
            : 'درخواست اصلاح برای مشاور ثبت شد.',
      );
      await loadOverview();
      onPublicDataChanged();
    } catch (err) {
      setFeedbackBanner(err instanceof Error ? err.message : 'ثبت تصمیم تایید ناموفق بود.');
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
      setConsultants((prev) => prev.map((item) => (item.id === c.id ? {...item,...res.consultant} : item)));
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
                ? 'برای راه‌اندازی پنل مدیریت دپارتمان املاک سپنتا، رمز عبور اختصاصی مدیر کل را تعیین نمایید.'
                : 'برای کنترل فایل‌های مشاوران و تایید انتشار آگهی‌ها وارد شوید.'}
            </p>
          </div>

          {needsSetup === null ? (
            <div className="h-32 bg-white/60 rounded-xl animate-pulse" />
          ) : needsSetup ? (
            <form onSubmit={handleSetup} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  کلید راه‌اندازی یک‌باره
                </label>
                <PasswordInput
                  aria-label="کلید راه‌اندازی یک‌باره"
                  required
                  autoComplete="off"
                  value={bootstrapKey}
                  onChange={(e) => setBootstrapKey(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div className="space-y-2">
                <label className="block text-xs font-semibold text-[#454545]">
                  احراز هویت دومرحله‌ای (الزامی)
                </label>
                {!adminTotpSecret ? (
                  <button
                    type="button"
                    onClick={() => setAdminTotpSecret(generateTotpSecret())}
                    className="px-3 py-2 text-xs font-semibold text-white bg-[#009F9B] rounded-lg"
                  >
                    ایجاد کلید TOTP
                  </button>
                ) : (
                  <>
                    <p className="rounded-lg bg-white border border-slate-200 p-3 font-mono text-sm break-all select-all">
                      {adminTotpSecret}
                    </p>
                    <p className="text-[11px] text-slate-600">
                      کلید را به برنامه احراز هویت اضافه کنید، سپس کد فعلی را وارد نمایید.
                    </p>
                    <input
                      type="text"
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      pattern="[0-9]{6}"
                      maxLength={6}
                      required
                      value={adminTotpCode}
                      onChange={(e) => setAdminTotpCode(e.target.value)}
                      placeholder="کد شش‌رقمی TOTP"
                      className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg"
                    />
                  </>
                )}
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  نام کامل مدیر
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  value={adminFullName}
                  onChange={(e) => setAdminFullName(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  ایمیل مدیر
                </label>
                <input
                  type="email"
                  required
                  value={adminEmail}
                  onChange={(e) => setAdminEmail(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  نام کاربری
                </label>
                <input
                  type="text"
                  required
                  minLength={3}
                  pattern="[a-zA-Z0-9._-]{3,32}"
                  value={adminUsername}
                  onChange={(e) => setAdminUsername(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  رمز عبور جدید مدیر کل (حداقل ۱۲ کاراکتر)
                </label>
                <PasswordInput
                  aria-label="رمز عبور"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  تکرار رمز عبور
                </label>
                <PasswordInput
                  aria-label="تکرار رمز عبور"
                  required
                  minLength={12}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <TurnstileChallenge key={`bootstrap-${turnstileGeneration}`} onToken={setBootstrapChallenge} />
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
                  نام کاربری یا ایمیل مدیر کل
                </label>
                <input
                  type="text"
                  required
                  autoComplete="username"
                  name="username" value={adminIdentifier}
                  onChange={(e) => setAdminIdentifier(e.target.value)}
                  placeholder="نام کاربری یا ایمیل"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  رمز عبور مدیر کل
                </label>
                <PasswordInput
                  aria-label="رمز عبور"
                  required
                  name="password" autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="رمز عبور مدیریت را وارد کنید"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-[#009F9B]"
                />
              </div>
              {!secretLoginAvailable && (
              <div>
                <label className="block text-xs font-semibold text-[#454545] mb-1.5">
                  کد تایید دومرحله‌ای
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  pattern="[0-9]{6}"
                  maxLength={6}
                  required
                  value={loginTotpCode}
                  onChange={(e) => setLoginTotpCode(e.target.value)}
                  placeholder="کد شش‌رقمی"
                  className="w-full px-3.5 py-2.5 text-sm bg-white border border-slate-200 rounded-lg"
                />
              </div>
              )}
              <TurnstileChallenge key={`login-${turnstileGeneration}`} onToken={setLoginChallenge} />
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
              پنل مدیریت کل دپارتمان املاک سپنتا
            </h1>
            <p className="text-xs text-[#454545]/70">
              کنترل فایل‌های ارسالی مشاوران، تایید انتشار در بخش‌های سایت و مدیریت دسترسی‌ها
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2.5 flex-wrap">
          <ChatNotificationButton chat={chat} onOpen={() => setActiveTab("chat")} />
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
          onClick={() => setActiveTab('approvals')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'approvals'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          مرکز تایید ({formatNumberFa(approvals.filter((approval) => approval.status === 'pending').length)})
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
        <button type="button" onClick={() => setActiveTab('chat')} className={`px-4 py-2 text-xs font-semibold rounded-lg ${activeTab==='chat'?'bg-[#009F9B] text-white':'bg-[#F5F6F6]'}`}>گفتگوها و سوالات متداول ({formatNumberFa(chat.sync.unread)})</button>
        <button type="button" onClick={() => setActiveTab('news')} className={`px-4 py-2 text-xs font-semibold rounded-lg ${activeTab==='news'?'bg-[#009F9B] text-white':'bg-[#F5F6F6]'}`}>اخبار و وبلاگ</button>
        <button
          type="button"
          onClick={() => setActiveTab('content')}
          className={`px-4 py-2 text-xs font-semibold rounded-lg transition-colors cursor-pointer whitespace-nowrap ${
            activeTab === 'content'
              ? 'bg-[#009F9B] text-white'
              : 'bg-[#F5F6F6] text-[#454545] hover:bg-slate-200'
          }`}
        >
          محتوای وب‌سایت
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
                <option value="land">مشارکت و ساخت</option>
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
        <><div className="bg-white rounded-xl border p-4 space-y-2">
          <h2 className="font-bold">مدیریت کاربران مشاور</h2>
          {editingAgent && <form className="grid sm:grid-cols-2 gap-3" onSubmit={async e=>{e.preventDefault();try{await apiFetch('/api/admin/users/'+editingAgent.id+'/profile',{method:'PUT',body:JSON.stringify(editingAgent)},token);setConsultants(old=>old.map(c=>c.id===editingAgent.id?editingAgent:c));setEditingAgent(null);setFeedbackBanner('پروفایل ذخیره شد.')}catch(e){setFeedbackBanner(e instanceof Error?e.message:'خطا در ذخیره')}}}>
            {([['fullName','نام'],['email','ایمیل'],['username','نام کاربری'],['phone','تلفن'],['specialty','تخصص'],['licenseCode','کد عضویت']] as const).map(([key,label])=><label key={key} className="text-xs">{label}<input className="w-full border p-2 rounded-lg" value={editingAgent[key]||''} onChange={e=>setEditingAgent({...editingAgent,[key]:e.target.value})}/></label>)}
            <button className="bg-[#009F9B] text-white rounded-lg p-2">ذخیره پروفایل</button><button type="button" className="border rounded-lg p-2" onClick={()=>setEditingAgent(null)}>انصراف</button>
          </form>}
          {editingAgent && <section className="space-y-2 border-t pt-3">
            <h3 className="font-bold">فایل‌های {editingAgent.fullName} ({formatNumberFa(properties.filter(p=>p.consultantId===editingAgent.id).length)})</h3>
            {properties.filter(p=>p.consultantId===editingAgent.id).map(p=><div key={p.id} className="flex flex-wrap items-center gap-3 border rounded-lg p-3 text-sm"><span>{p.title} · {p.code}</span><span>{p.status==='approved'?'منتشر شده':p.status==='pending'?'در انتظار تایید':'پنهان'}</span><button onClick={()=>setModalState({open:true,mode:'edit',property:p})} className="border rounded p-2">ویرایش</button><button onClick={()=>handlePropertyStatus(p.id,p.status==='approved'?'rejected':'approved','تغییر وضعیت توسط مدیر')} className="border rounded p-2">{p.status==='approved'?'پنهان کردن':'انتشار'}</button><button onClick={()=>{if(window.confirm('این فایل حذف شود؟'))void handleDeleteProperty(p.id);}} className="text-red-700">حذف</button></div>)}
          </section>}
        </div><div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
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
                        <button type="button" onClick={()=>setEditingAgent(c)} className="flex items-center gap-2 font-bold text-[#454545]">{c.photoUrl && <img src={c.photoUrl} alt="" className="w-10 h-10 rounded-full object-cover"/>}{c.fullName}</button>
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
                        <button type="button" className="border rounded-lg p-2 text-xs ml-1" onClick={()=>setEditingAgent(c)}>ویرایش پروفایل</button>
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
        </div></>
      )}

      {activeTab === 'approvals' && (
        <section className="space-y-3">
          {approvals.filter((approval) => approval.status === 'pending').length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-sm text-slate-600">
              درخواست تایید بازی وجود ندارد.
            </div>
          ) : approvals.filter((approval) => approval.status === 'pending').map((approval) => (
            <article key={approval.id} className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h3 className="font-bold text-[#454545]">{approval.title} ({approval.code})</h3>
                  <p className="mt-1 text-xs text-slate-600">
                    مشاور: {approval.agentName} · {formatDateFa(approval.createdAt)}
                    {approval.revisionId ? ' · نسخه اصلاح‌شده' : ' · آگهی جدید'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate(`/property/${approval.propertyId}`)}
                  className="inline-flex items-center gap-1 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold"
                >
                  <Eye className="h-3.5 w-3.5" /> مشاهده
                </button>
              </div>
              {approval.revision && (
                <pre className="max-h-48 overflow-auto rounded-lg bg-[#F5F6F6] p-3 text-left text-xs" dir="ltr">
                  {JSON.stringify(approval.revision, null, 2)}
                </pre>
              )}
              <label className="grid gap-1 text-xs font-semibold text-slate-700">
                توضیح رد یا اصلاح (اختیاری)
                <input
                  value={approvalNote}
                  onChange={(event) => setApprovalNote(event.target.value)}
                  maxLength={500}
                  className="rounded-lg border border-slate-200 px-3 py-2 font-normal"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button type="button" onClick={() => void handleApprovalDecision(approval, 'approved')} className="rounded-lg bg-[#009F9B] px-3 py-2 text-xs font-semibold text-white">
                  تایید و انتشار
                </button>
                <button type="button" onClick={() => void handleApprovalDecision(approval, 'changes_requested')} className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800">
                  درخواست اصلاح
                </button>
                <button type="button" onClick={() => void handleApprovalDecision(approval, 'rejected')} className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700">
                  رد درخواست
                </button>
              </div>
            </article>
          ))}
        </section>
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
      {activeTab === 'chat' && <AdminChatPanel chat={chat} />}
      {activeTab === 'content' && <WebsiteContentPanel />}
      {activeTab === 'news' && <NewsManagementPanel />}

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
