import { useCallback, useEffect, useState, type FormEvent } from 'react';
import type { PropertyItem } from '../types';
import { apiFetch, formatDateFa, formatNumberFa, formatToman } from '../utils/format';

interface Customer {
  id: string;
  fullName: string;
  email: string | null;
  phone: string;
  createdAt: string;
  status: string;
  requirements?: string;
}

type FollowupStatus = "pending" | "approved" | "rejected";
const FOLLOWUP_LABELS: Record<FollowupStatus,string> = {pending:"در انتظار",approved:"تأیید شده",rejected:"رد شده"};
interface Activity {
  id: string;
  type: string;
  note: string;
  followUpAt: string | null;
  status: FollowupStatus;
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
  photoUrl?: string;
  photoKey?: string;
}

type WorkspaceTab = 'customers' | 'appointments' | 'transactions' | 'reports' | 'profile';

export function AgentWorkspacePanel({ token }: { token: string }) {
  const [tab, setTab] = useState<WorkspaceTab>('customers');
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [activities, setActivities] = useState<Record<string, Activity[]>>({});
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [transactions, setTransactions] = useState<Transaction[]>([]);
  const [properties, setProperties] = useState<PropertyItem[]>([]);
  const [photoPreview,setPhotoPreview] = useState('');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [customerEmail, setCustomerEmail] = useState('');
  const [activityNote, setActivityNote] = useState('');
  const [activityType,setActivityType] = useState('call');
  const [activityStatus,setActivityStatus] = useState<FollowupStatus>('pending');
  const [customerRequirements,setCustomerRequirements] = useState('');
  const [customerSearch,setCustomerSearch] = useState('');
  const [archiveFilter,setArchiveFilter] = useState<'active'|'archived'|'all'>('active');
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
      if (activityMatch) { await loadActivities(decodeURIComponent(activityMatch[1])); setActivityNote(''); setFollowUpAt(''); setActivityStatus('pending'); }
      if (path === '/api/consultant/customers') { setCustomerName(''); setCustomerPhone(''); setCustomerEmail(''); setCustomerRequirements(''); }
      setMessage(successText);
    } catch (cause) {
      setMessage(cause instanceof Error ? cause.message : 'ثبت اطلاعات ناموفق بود.');
    } finally {
      setBusy(false);
    }
  };

  const updateCustomerStatus = async (customer: Customer) => {
    setBusy(true); setMessage('');
    try {
      await apiFetch(`/api/consultant/customers/${encodeURIComponent(customer.id)}/status`, { method: 'PATCH', body: JSON.stringify({status:customer.status==='archived'?'active':'archived'}) },token);
      await loadData(); setMessage(customer.status==='archived'?'مشتری بازیابی شد.':'مشتری به بایگانی منتقل شد؛ تاریخچه حفظ شده است.');
    } catch (cause) {setMessage(cause instanceof Error?cause.message:'تغییر وضعیت ناموفق بود.');}
    finally {setBusy(false);}
  };
  const updateActivityStatus = async (customerId: string, activityId: string, status: FollowupStatus) => {
    setBusy(true); setMessage('');
    try {
      await apiFetch(`/api/consultant/customers/${encodeURIComponent(customerId)}/activities/${encodeURIComponent(activityId)}/status`,{method:'PATCH',body:JSON.stringify({status})},token);
      await loadActivities(customerId);setMessage('وضعیت پیگیری ذخیره شد.');
    } catch (cause) {setMessage(cause instanceof Error?cause.message:'تغییر وضعیت ناموفق بود.');}
    finally {setBusy(false);}
  };
  const filteredCustomers = customers.filter(customer => (archiveFilter==='all'||(archiveFilter==='archived'?customer.status==='archived':customer.status!=='archived')) && [customer.fullName,customer.phone,customer.email||''].some(value=>value.toLowerCase().includes(customerSearch.trim().toLowerCase())));
  const customerDescription = (customer: Customer) => {try {const text=JSON.parse(customer.requirements||'{}').description;return typeof text==='string'?text:'';}catch{return '';}};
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
      const result=await apiFetch<{profile:Profile}>('/api/consultant/profile',{},token);setProfile(result.profile);setPhotoPreview('');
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
            requirements:{description:customerRequirements.trim()},
          }, 'مشتری ثبت شد.')} className="grid gap-3 rounded-lg bg-[#F5F6F6] p-4 sm:grid-cols-4">
            <input required minLength={2} maxLength={100} value={customerName} onChange={(event) => setCustomerName(event.target.value)} placeholder="نام مشتری" className="rounded-lg border px-3 py-2 text-sm" />
            <input required pattern="[0-9+\-\s]{8,24}" maxLength={24} value={customerPhone} onChange={(event) => setCustomerPhone(event.target.value)} placeholder="شماره تماس" className="rounded-lg border px-3 py-2 text-sm" />
            <input type="email" maxLength={254} value={customerEmail} onChange={(event) => setCustomerEmail(event.target.value)} placeholder="ایمیل (اختیاری)" className="rounded-lg border px-3 py-2 text-sm" />
            <textarea maxLength={1000} value={customerRequirements} onChange={e=>setCustomerRequirements(e.target.value)} placeholder="نیاز مشتری، نوع ملک و توضیحات تماس" className="rounded-lg border px-3 py-2 text-sm sm:col-span-3 bg-white"/>
            <button disabled={busy} className="rounded-lg bg-[#009F9B] px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">ثبت مشتری</button>
          </form>
          <div className="flex flex-wrap items-center gap-2">
            <input value={customerSearch} onChange={e=>setCustomerSearch(e.target.value)} placeholder="جستجوی نام، شماره یا ایمیل مشتری" className="min-w-0 flex-1 rounded-lg border px-3 py-2 text-sm bg-white"/>
            {([['active','مشتریان فعال'],['archived','بایگانی'],['all','همه']] as const).map(([key,label])=><button key={key} type="button" onClick={()=>setArchiveFilter(key)} className={`rounded-lg px-3 py-2 text-xs ${archiveFilter===key?'bg-[#007E7A] text-white':'bg-[#F5F6F6]'}`}>{label}</button>)}
          </div>
          {filteredCustomers.map((customer) => (
            <article key={customer.id} className="space-y-3 rounded-lg border border-slate-200 p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="font-bold">{customer.fullName}</h3>
                  <p className="text-xs text-[#454545]"><a href={`tel:${customer.phone.replace(/[^0-9+]/g,"")}`} dir="ltr" className="text-[#007E7A] underline">{customer.phone}</a>{customer.email ? ` · ${customer.email}` : ''}</p>
                  {customerDescription(customer)&&<p className="mt-1 text-sm whitespace-pre-wrap break-words">{customerDescription(customer)}</p>}
                  <p className="text-xs text-[#454545]">{customer.status==="archived"?"بایگانی‌شده":"فعال"} · {formatDateFa(customer.createdAt)}</p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button type="button" onClick={() => {setActivityNote('');setFollowUpAt('');setActivityStatus('pending');void loadActivities(customer.id);}} className="rounded-lg border px-3 py-1.5 text-xs">یادداشت‌ها و تاریخچه تماس</button>
                  <button type="button" disabled={busy} onClick={()=>void updateCustomerStatus(customer)} className="rounded-lg border px-3 py-1.5 text-xs">{customer.status==='archived'?'بازیابی مشتری':'انتقال به بایگانی'}</button>
                </div>
              </div>
              {selectedCustomer === customer.id && (
                <div className="space-y-2 border-t pt-3">
                  {(activities[customer.id] || []).map((activity) => (
                    <div key={activity.id} className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
                      <p className="whitespace-pre-wrap break-words">{activity.note}</p>
                      <p className="text-xs text-[#454545]">{activity.type==='call'?'تماس تلفنی':activity.type==='meeting'?'جلسه / بازدید':'یادداشت پیگیری'} · {formatDateFa(activity.createdAt)}{activity.followUpAt ? ` · پیگیری: ${new Date(activity.followUpAt).toLocaleString('fa-IR')}` : ''}</p>
                      <label className="flex items-center gap-2 text-xs">وضعیت:
                        <select aria-label="وضعیت یادداشت" disabled={busy} value={activity.status||'pending'} onChange={e=>void updateActivityStatus(customer.id,activity.id,e.target.value as FollowupStatus)} className="rounded border bg-white p-1.5">{Object.entries(FOLLOWUP_LABELS).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select>
                      </label>
                    </div>
                  ))}
                  <form onSubmit={(event) => void submit(event, `/api/consultant/customers/${encodeURIComponent(customer.id)}/activities`, {
                    type: activityType,
                    status:activityStatus,
                    note: activityNote,
                    followUpAt: followUpAt ? new Date(followUpAt).toISOString() : '',
                  }, 'پیگیری ثبت شد.')} className="grid gap-2 rounded-lg bg-[#F5F6F6] p-3 sm:grid-cols-2">
                    <textarea required maxLength={1000} rows={3} value={activityNote} onChange={(event) => setActivityNote(event.target.value)} placeholder="یادداشت تماس یا پیگیری مشتری" className="rounded-lg border px-3 py-2 text-sm bg-white sm:col-span-2" />
                    <select aria-label="نوع پیگیری" value={activityType} onChange={e=>setActivityType(e.target.value)} className="rounded-lg border px-3 py-2 text-sm bg-white"><option value="call">تماس تلفنی</option><option value="follow_up">یادداشت پیگیری</option><option value="meeting">جلسه یا بازدید</option></select>
                    <select aria-label="نتیجه پیگیری" value={activityStatus} onChange={e=>setActivityStatus(e.target.value as FollowupStatus)} className="rounded-lg border px-3 py-2 text-sm bg-white">{Object.entries(FOLLOWUP_LABELS).map(([value,label])=><option value={value} key={value}>{label}</option>)}</select>
                    <label className="text-xs">تاریخ پیگیری بعدی<input type="datetime-local" value={followUpAt} onChange={(event) => setFollowUpAt(event.target.value)} className="block w-full rounded-lg border px-3 py-2 text-sm bg-white" /></label>
                    <button disabled={busy} className="rounded-lg bg-[#009F9B] px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">ثبت پیگیری</button>
                  </form>
                </div>
              )}
            </article>
          ))}
          {!filteredCustomers.length && <p className="p-5 text-center text-sm text-[#454545]">مشتری مطابق فیلتر یافت نشد.</p>}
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
          <div className="sm:col-span-2 flex items-center gap-4">
            {(photoPreview||profile.photoUrl) && <img src={photoPreview||profile.photoUrl} alt="عکس مشاور" className="h-20 w-20 rounded-full object-cover"/>}
            <label className="text-sm">عکس پروفایل (JPEG کمتر از یک مگابایت)
              <input type="file" accept="image/jpeg" disabled={busy} className="block mt-2" onChange={async e=>{
                const file=e.target.files?.[0];if(!file)return;setBusy(true);
                try {if(file.type!=='image/jpeg'||file.size>=1000000)throw new Error('فقط JPEG کمتر از یک مگابایت مجاز است.');
                  const dataUrl=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file);});
                  const result=await apiFetch<{asset:{objectKey:string}}>('/api/v1/media/upload',{method:'POST',body:JSON.stringify({dataUrl,filename:file.name,private:true})},token);
                  setProfile(old=>old?{...old,photoKey:result.asset.objectKey}:old);setPhotoPreview(dataUrl);setMessage('برای ثبت عکس، ذخیره پروفایل را بزنید.');
                } catch(cause){setMessage(cause instanceof Error?cause.message:'خطا در تصویر');}finally{setBusy(false);e.target.value='';}
              }}/>
            </label>
            <button type="button" onClick={()=>{setProfile({...profile,photoKey:'',photoUrl:''});setPhotoPreview('');}} className="text-red-700 text-xs">برداشتن عکس</button>
          </div>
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
