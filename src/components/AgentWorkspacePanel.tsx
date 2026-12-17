import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { PropertyItem } from '../types';
import { apiFetch, formatDateFa, formatNumberFa, formatToman } from '../utils/format';

interface Customer {
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  createdAt: string;
}

interface Activity {
  id: string;
  type: string;
  note: string;
  followUpAt: string | null;
  createdAt: string;
}

interface Appointment {
  id: string;
  customerId: string | null;
  propertyId: string | null;
  startsAt: string;
  status: string;
  note: string;
}

interface Transaction {
  id: string;
  propertyId: string;
  customerId: string | null;
  transactionType: 'sale' | 'rental';
  amount: number;
  status: string;
}

interface Profile {
  fullName: string;
  email: string;
  username: string;
  phone: string;
  specialty: string;
  licenseCode: string | null;
}

type WorkspaceTab = 'customers' | 'appointments' | 'transactions' | 'reports' | 'profile';

export function AgentWorkspacePanel({ token }: { token: string }) {
  const [tab, setTab] = useState<WorkspaceTab>('customers');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [activities, setActivities] = useState<Record<string, Activity[]>>({});
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [activityNote, setActivityNote] = useState('');
  const [followUpAt, setFollowUpAt] = useState('');
  const [selectedCustomer, setSelectedCustomer] = useState('');
  const [appointmentDate, setAppointmentDate] = useState('');
  const [appointmentNote, setAppointmentNote] = useState('');
  const [selectedProperty, setSelectedProperty] = useState('');
  const [transactionType, setTransactionType] = useState<'sale' | 'rental'>('sale');
  const [transactionAmount, setTransactionAmount] = useState('');
  const [report, setReport] = useState<{ properties: Array<{ status: string; count: number }>; transactions: Array<{ type: string; count: number; total: number }>; appointments: number } | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    setMessage('');
    try {
      const [customerResult, appointmentResult, transactionResult, propertyResult, reportResult, profileResult] = await Promise.all([
        apiFetch<{ customers: Customer[] }>('/api/consultant/customers', {}, token),
        apiFetch<{ appointments: Appointment[] }>('/api/consultant/appointments', {}, token),
        apiFetch<{ transactions: Transaction[] }>('/api/consultant/transactions', {}, token),
        apiFetch<{ properties: PropertyItem[] }>('/api/consultant/properties', {}, token),
        apiFetch<typeof report>('/api/consultant/reports', {}, token),
        apiFetch<{ profile: Profile }>('/api/consultant/profile', {}, token),
      ]);
      setCustomers(customerResult.customers);
      setAppointments(appointmentResult.appointments);
      setTransactions(transactionResult.transactions);
      setProperties(propertyResult.properties);
      setReport(reportResult);
      setProfile(profileResult.profile);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'بارگذاری اطلاعات کارتابل ناموفق بود.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const loadActivities = async (customerId: string) => {
    try {
      const result = await apiFetch<{ activities: Activity[] }>(
        `/api/consultant/customers/${encodeURIComponent(customerId)}/activities`,
        {},
        token,
      );
      setActivities((current) => ({ ...current, [customerId]: result.activities }));
      setSelectedCustomer(customerId);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'بارگذاری پیگیری‌ها ناموفق بود.');
    }
  };

  const submit = async (
    event: FormEvent,
    path: string,
    payload: Record<string, unknown>,
    successText: string,
  ) => {
    event.preventDefault();
    setBusy(true);
    setMessage('');
    try {
      await apiFetch(path, { method: 'POST', body: JSON.stringify(payload) }, token);
      await loadData();
      const activityMatch = path.match(/^\/api\/consultant\/customers\/([^/]+)\/activities$/);
      if (activityMatch) await loadActivities(decodeURIComponent(activityMatch[1]));
      setMessage(successText);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'ثبت اطلاعات ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const saveProfile = async (event: FormEvent) => {
    event.preventDefault();
    if (!profile) return;
    setBusy(true);
    setMessage('');
    try {
      await apiFetch('/api/consultant/profile', {
        method: 'PUT',
        body: JSON.stringify(profile),
      }, token);
      setMessage('پروفایل ذخیره شد.');
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'ذخیره پروفایل ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const tabs: Array<{ key: WorkspaceTab; label: string }> = [
    { key: 'customers', label: 'مشتریان و پیگیری' },
    { key: 'appointments', label: 'قرارها' },
    { key: 'transactions', label: 'فروش و اجاره' },
    { key: 'reports', label: 'گزارش عملکرد' },
    { key: 'profile', label: 'پروفایل' },
  ];

  return (
    <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-4 sm:p-6" dir="rtl">
      <nav className="flex flex-wrap gap-2" aria-label="بخش‌های کارتابل">
        {tabs.map((item) => (
          <button
            key={item.key}
            type="button"
            onClick={() => setTab(item.key)}
            className={`rounded-lg px-3 py-2 text-xs font-semibold ${tab === item.key ? 'bg-[#009F9B] text-white' : 'bg-[#F5F6F6] text-[#454545]'}`}
          >
            {item.label}
          </button>
        ))}
        <button type="button" disabled={loading} onClick={() => void loadData()} className="mr-auto rounded-lg border px-3 py-2 text-xs disabled:opacity-50">
          بروزرسانی
        </button>
      </nav>
      {message && <p className="rounded-lg bg-[#F5F6F6] p-3 text-sm text-[#007E7A]" role="status">{message}</p>}
      {loading ? <p className="p-6 text-sm text-slate-500">در حال بارگذاری…</p> : null}

      {tab === 'customers' && (
        <div className="space-y-4">
          <form onSubmit={(event) => void submit(event, '/api/consultant/customers', {
            fullName: customerName,
            phone: customerPhone,
            email: customerEmail,
          }, 'مشتری ثبت شد.')} className="grid gap-3 rounded-lg bg-[#F5F6F6] p-4 sm:grid-cols-4">
            <input required minLength={2} maxLength={100} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="نام مشتری" className="rounded-lg border px-3 py-2 text-sm" />
            <input required pattern="[0-9+\-\s]{8,24}" maxLength={24} value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="شماره تماس" className="rounded-lg border px-3 py-2 text-sm" />
            <input type="email" maxLength={254} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="ایمیل (اختیاری)" className="rounded-lg border px-3 py-2 text-sm" />
            <button disabled={busy} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">ثبت مشتری</button>
          </form>
          {customers.map((customer) => (
            <article key={customer.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{customer.fullName}</h3>
                  <p className="text-xs text-slate-600">{customer.phone}{customer.email ? ` · ${customer.email}` : ''}</p>
                </div>
                <button type="button" onClick={() => void loadActivities(customer.id)} className="rounded-lg border px-3 py-1.5 text-xs">نمایش پیگیری‌ها</button>
              </div>
              {selectedCustomer === customer.id && (
                <div className="space-y-2 border-t pt-3">
                  {(activities[customer.id] || []).map((activity) => (
                    <p key={activity.id} className="text-xs text-slate-700">
                      {activity.note} · {formatDateFa(activity.createdAt)}
                      {activity.followUpAt ? ` · پیگیری: ${formatDateFa(activity.followUpAt)}` : ''}
                    </p>
                  ))}
                  <form onSubmit={(event) => void submit(event, `/api/consultant/customers/${encodeURIComponent(customer.id)}/activities`, {
                    type: 'follow_up',
                    note: activityNote,
                    followUpAt: followUpAt ? new Date(followUpAt).toISOString() : '',
                  }, 'پیگیری ثبت شد.')} className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                    <input required maxLength={1000} value={activityNote} onChange={(event) => setActivityNote(event.target.value)} placeholder="یادداشت پیگیری" className="rounded-lg border px-3 py-2 text-sm" />
                    <input type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} className="rounded-lg border px-3 py-2 text-sm" />
                    <button disabled={busy} className="rounded-lg bg-[#009F9B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">ثبت پیگیری</button>
                  </form>
                </div>
              )}
            </article>
          ))}
          {!customers.length && <p className="p-5 text-center text-sm text-slate-500">مشتری ثبت‌شده‌ای ندارید.</p>}
        </div>
      )}

      {tab === 'appointments' && (
        <div className="space-y-4">
          <form onSubmit={(event) => void submit(event, '/api/consultant/appointments', {
            startsAt: appointmentDate ? new Date(appointmentDate).toISOString() : '',
            customerId: selectedCustomer || '',
            note: appointmentNote,
          }, 'قرار ثبت شد.')} className="grid gap-3 rounded-lg bg-[#F5F6F6] p-4 sm:grid-cols-3">
            <input required type="datetime-local" value={appointmentDate} onChange={(event) => setAppointmentDate(event.target.value)} className="rounded-lg border px-3 py-2 text-sm" />
            <select value={selectedCustomer} onChange={(event) => setSelectedCustomer(event.target.value)} className="rounded-lg border px-3 py-2 text-sm">
              <option value="">بدون مشتری مرتبط</option>
              {customers.map((customer) => <option key={customer.id} value={customer.id}>{customer.fullName}</option>)}
            </select>
            <input maxLength={1000} value={appointmentNote} onChange={(event) => setAppointmentNote(event.target.value)} placeholder="توضیحات" className="rounded-lg border px-3 py-2 text-sm" />
            <button disabled={busy} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-3">ثبت قرار</button>
          </form>
          {appointments.map((appointment) => (
            <div key={appointment.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              {formatDateFa(appointment.startsAt)} · {appointment.status}{appointment.note ? ` · ${appointment.note}` : ''}
            </div>
          ))}
        </div>
      )}

      {tab === 'transactions' && (
        <div className="space-y-4">
          <form onSubmit={(event) => void submit(event, '/api/consultant/transactions', {
            propertyId: selectedProperty,
            customerId: selectedCustomer || '',
            transactionType,
            amount: Number(transactionAmount),
          }, 'معامله ثبت شد.')} className="grid gap-3 rounded-lg bg-[#F5F6F6] p-4 sm:grid-cols-4">
            <select required value={selectedProperty} onChange={(event) => setSelectedProperty(event.target.value)} className="rounded-lg border px-3 py-2 text-sm">
              <option value="">انتخاب ملک</option>
              {properties.map((property) => <option key={property.id} value={property.id}>{property.code} · {property.title}</option>)}
            </select>
            <select value={transactionType} onChange={(event) => setTransactionType(event.target.value as 'sale' | 'rental')} className="rounded-lg border px-3 py-2 text-sm">
              <option value="sale">فروش</option><option value="rental">اجاره</option>
            </select>
            <input required min="0" type="number" value={transactionAmount} onChange={(event) => setTransactionAmount(event.target.value)} placeholder="مبلغ به تومان" className="rounded-lg border px-3 py-2 text-sm" />
            <button disabled={busy} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">ثبت معامله</button>
          </form>
          {transactions.map((transaction) => (
            <div key={transaction.id} className="rounded-lg border border-slate-200 p-3 text-sm">
              {transaction.transactionType === 'sale' ? 'فروش' : 'اجاره'} · {formatToman(transaction.amount)} · {transaction.status}
            </div>
          ))}
        </div>
      )}

      {tab === 'reports' && report && (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="rounded-lg bg-[#F5F6F6] p-4 text-sm">
            <p className="font-semibold">وضعیت فایل‌ها</p>
            {report.properties.map((item) => <p key={item.status} className="mt-2">{item.status}: {formatNumberFa(Number(item.count))}</p>)}
          </div>
          <div className="rounded-lg bg-[#F5F6F6] p-4 text-sm">
            <p className="font-semibold">عملکرد معاملات</p>
            {report.transactions.map((item) => <p key={item.type} className="mt-2">{item.type}: {formatNumberFa(Number(item.count))} · {formatToman(Number(item.total || 0))}</p>)}
          </div>
          <div className="rounded-lg bg-[#F5F6F6] p-4 text-sm">
            <p className="font-semibold">قرارهای ثبت‌شده</p>
            <p className="mt-2">{formatNumberFa(Number(report.appointments))}</p>
          </div>
        </div>
      )}

      {tab === 'profile' && profile && (
        <form onSubmit={(event) => void saveProfile(event)} className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-xs">نام کامل<input required minLength={3} maxLength={100} value={profile.fullName} onChange={(event) => setProfile({ ...profile, fullName: event.target.value })} className="rounded-lg border px-3 py-2 text-sm" /></label>
          <label className="grid gap-1 text-xs">شماره تماس<input required pattern="[0-9+\-\s]{8,24}" value={profile.phone} onChange={(event) => setProfile({ ...profile, phone: event.target.value })} className="rounded-lg border px-3 py-2 text-sm" /></label>
          <label className="grid gap-1 text-xs">حوزه تخصصی<input required maxLength={100} value={profile.specialty} onChange={(event) => setProfile({ ...profile, specialty: event.target.value })} className="rounded-lg border px-3 py-2 text-sm" /></label>
          <label className="grid gap-1 text-xs">نام کاربری<input disabled value={profile.username} className="rounded-lg border bg-slate-50 px-3 py-2 text-sm" /></label>
          <label className="grid gap-1 text-xs">ایمیل<input disabled value={profile.email} className="rounded-lg border bg-slate-50 px-3 py-2 text-sm" /></label>
          <button disabled={busy} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50 sm:col-span-2">ذخیره پروفایل</button>
        </form>
      )}
    </section>
  );
}
