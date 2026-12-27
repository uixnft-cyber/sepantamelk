import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Bell, BellRing, MessageCircle, Send, Volume2, VolumeX } from 'lucide-react';
import { apiFetch, formatNumberFa } from '../utils/format';
import type { ChatFaq, ChatMessage, ChatSync } from '../types-chat';

const emptySync: ChatSync = { threads: [], unread: 0, latest: 0 };
function playSound(context: AudioContext) {
  if (context.state !== 'running') return;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  const start = context.currentTime;
  oscillator.type = 'sine';
  oscillator.frequency.setValueAtTime(650, start);
  oscillator.frequency.setValueAtTime(920, start + 0.14);
  gain.gain.setValueAtTime(0.12, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + 0.45);
  oscillator.connect(gain); gain.connect(context.destination);
  oscillator.start(start); oscillator.stop(start + 0.46);
}
export function useAdminChat(enabled: boolean) {
  const [sync, setSync] = useState<ChatSync>(emptySync);
  const [available, setAvailable] = useState(true);
  const [connected, setConnected] = useState(false);
  const [sound, setSound] = useState(false);
  const audio = useRef<AudioContext | null>(null);
  const last = useRef(0);
  const soundRef = useRef(false);
  const inFlight = useRef(false);
  const enabledRef = useRef(enabled);
  const availableRef = useRef(available);
  enabledRef.current = enabled;
  availableRef.current = available;
  const refresh = async () => {
    if (!enabledRef.current || inFlight.current) return;
    inFlight.current = true;
    try {
      const result = await apiFetch<ChatSync>('/api/admin/chat/sync', { method: 'POST', body: JSON.stringify({available: availableRef.current}) });
      if (!enabledRef.current) return;
      if (result.latest > last.current && result.unread && soundRef.current && audio.current) playSound(audio.current);
      last.current = Math.max(last.current, result.latest);
      setSync(result); setConnected(true);
    } catch { if (enabledRef.current) setConnected(false); }
    finally { inFlight.current = false; }
  };
  useEffect(() => {
    if (!enabled) { setSync(emptySync); setConnected(false); last.current = 0; return; }
    void refresh();
    const timer = setInterval(() => { void refresh(); }, 8000);
    return () => clearInterval(timer);
  }, [enabled, available]);
  useEffect(() => () => { void audio.current?.close().catch(() => {}); }, []);
  const toggleSound = async () => {
    if (soundRef.current) { soundRef.current = false; setSound(false); return; }
    try {
      audio.current ||= new AudioContext();
      await audio.current.resume();
      if (audio.current.state !== 'running') return;
      soundRef.current = true; setSound(true); playSound(audio.current);
    } catch { soundRef.current = false; setSound(false); }
  };
  return { sync, available, connected, sound, setAvailable, toggleSound, refresh };
}

export function ChatNotificationButton({ chat, onOpen }: { chat: ReturnType<typeof useAdminChat>; onOpen: () => void }) {
  return <div className="flex flex-wrap items-center gap-2">
    <button type="button" onClick={onOpen} className="relative flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold" aria-label={`گفتگوها، ${chat.sync.unread} پیام خوانده‌نشده`}>
      {chat.sync.unread ? <BellRing size={18} className="text-[#007E7A]"/> : <Bell size={18}/>} گفتگوها
      {chat.sync.unread > 0 && <span className="rounded-full bg-red-600 px-2 py-0.5 text-white">{formatNumberFa(chat.sync.unread)}</span>}
    </button>
    <button type="button" onClick={() => void chat.toggleSound()} aria-pressed={chat.sound} className="flex items-center gap-1 rounded-lg border border-slate-200 px-2 py-2 text-xs">{chat.sound ? <Volume2 size={16}/> : <VolumeX size={16}/>} {chat.sound ? 'صدا روشن' : 'فعال کردن صدا'}</button>
    <span className="text-xs text-[#454545]" role="status">{chat.connected ? chat.available ? 'آنلاین' : 'آفلاین' : 'اتصال نامشخص'}</span>
  </div>;
}
const formDefault = { question: '', answer: '', sortOrder: 10, enabled: true };
export function AdminChatPanel({ chat }: { chat: ReturnType<typeof useAdminChat> }) {
  const [selected, setSelected] = useState('');
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [reply, setReply] = useState('');
  const [faqs, setFaqs] = useState<ChatFaq[]>([]);
  const [editing, setEditing] = useState('');
  const [form, setForm] = useState(formDefault);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mode, setMode] = useState<'threads' | 'faqs'>('threads');
  const replyId = useRef<{text:string;id:string;thread:string}|null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const lastRead = useRef(0);
  const activeThread = useRef(selected);
  activeThread.current = selected;
  const lastMessage = messages.at(-1)?.id;
  useEffect(() => { if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [lastMessage, selected]);
  useEffect(() => {
    setMessages([]); lastRead.current = 0; setReply(''); replyId.current = null;
    if (!selected || mode !== 'threads') return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const load = async () => {
      try {
        const result = await apiFetch<{ messages: ChatMessage[] }>(`/api/admin/chat/threads/${selected}`);
        if (!active) return;
        setMessages(result.messages);
        const through = Math.max(0,...result.messages.filter(m => m.sender === 'visitor').map(m => m.id));
        if (through > lastRead.current && document.visibilityState === 'visible') {
          await apiFetch(`/api/admin/chat/threads/${selected}/read`, {method:'POST', body:JSON.stringify({through})});
          if (active) {lastRead.current = through; void chat.refresh();}
        }
      } catch (cause) { if (active) setError(cause instanceof Error ? cause.message : 'خطا در دریافت گفتگو'); }
      finally { if (active) timer = setTimeout(load, 5000); }
    };
    void load();
    return () => { active = false; clearTimeout(timer); };
  }, [selected, mode]);
  const loadFaqs = async () => {
    try { setFaqs((await apiFetch<{faqs: ChatFaq[]}>('/api/admin/chat/faqs')).faqs); }
    catch (cause) { setError(cause instanceof Error ? cause.message : 'خطا در دریافت سوالات'); }
  };
  useEffect(() => { if (mode === 'faqs') void loadFaqs(); }, [mode]);
  const send = async (event: FormEvent) => {
    event.preventDefault(); const body = reply.trim(); const id = selected;
    if (!body || !id || busy) return;
    setBusy(true); setError('');
    try {
      const clientId = replyId.current?.text === body && replyId.current.thread === id ? replyId.current.id : crypto.randomUUID();
      replyId.current = {text:body,id:clientId,thread:id};
      const result = await apiFetch<{messages:ChatMessage[]}>(`/api/admin/chat/threads/${id}/reply`, {method:'POST',body:JSON.stringify({body,clientId})});
      if (activeThread.current === id) {setMessages(result.messages);setReply('');replyId.current=null;}
      void chat.refresh();
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'ارسال پاسخ ناموفق بود.');}
    finally {setBusy(false);}
  };
  const saveFaq = async (event: FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      await apiFetch('/api/admin/chat/faqs'+(editing ? '/'+editing : ''), {method:editing?'PUT':'POST',body:JSON.stringify(form)});
      setForm(formDefault); setEditing(''); await loadFaqs();
    } catch (cause) {setError(cause instanceof Error ? cause.message : 'ثبت سؤال ناموفق بود.');}
    finally {setBusy(false);}
  };
  const deleteFaq = async (id: string) => {
    if (!window.confirm('این سؤال متداول حذف شود؟')) return;
    setBusy(true);setError('');
    try {await apiFetch('/api/admin/chat/faqs/'+id,{method:'DELETE'}); if (editing===id) {setEditing('');setForm(formDefault);} await loadFaqs();}
    catch (cause) {setError(cause instanceof Error ? cause.message : 'حذف ناموفق بود.');}
    finally {setBusy(false);}
  };
  return <section className="space-y-4 rounded-xl border border-slate-200 p-4 sm:p-6">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h2 className="text-lg font-bold">مدیریت گفتگوی آنلاین</h2>
      <label className="flex gap-2 text-sm"><input type="checkbox" checked={chat.available} onChange={e=>chat.setAvailable(e.target.checked)}/> نمایش وضعیت آنلاین هنگام حضور در پنل</label>
    </div>
    <p className="text-xs text-[#454545]">پیام‌ها خودکار به‌روز می‌شوند. برای شنیدن اعلان، یک بار دکمه فعال کردن صدا را در سربرگ بزنید.</p>
    <nav className="flex gap-2">{([['threads','صندوق گفتگوها'],['faqs','سؤالات متداول']] as const).map(([k,label])=><button type="button" key={k} onClick={()=>{setMode(k);setError('');}} className={`rounded-lg px-4 py-2 text-sm ${mode===k?'bg-[#007E7A] text-white':'bg-[#F5F6F6]'}`}>{label}</button>)}</nav>
    {error && <p className="text-sm text-red-600" role="alert">{error}</p>}
    {mode === 'threads' ? <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,2fr)]">
      <div className="max-h-[30rem] space-y-2 overflow-y-auto">
        {chat.sync.threads.map(thread=><button type="button" key={thread.id} onClick={()=>{setSelected(thread.id);setError('');}} className={`block w-full rounded-lg border p-3 text-right ${selected===thread.id?'border-[#007E7A] bg-[#009F9B]/10':'border-slate-200'}`}>
          <span className="flex items-center justify-between text-xs font-semibold"><span><MessageCircle className="inline" size={14}/> گفتگو {thread.id.slice(0,6)}</span>{thread.unread>0&&<span className="rounded bg-red-600 px-2 text-white">{formatNumberFa(thread.unread)}</span>}</span>
          <p className="mt-2 line-clamp-2 break-words text-sm">{thread.preview}</p>
          <span className="text-xs text-[#454545]">{new Date(thread.updatedAt).toLocaleString('fa-IR')}</span>
        </button>)}
        {!chat.sync.threads.length && <p className="p-3 text-sm">هنوز گفتگویی دریافت نشده است.</p>}
      </div>
      <div className="flex min-h-72 flex-col rounded-xl border border-slate-200">
        {selected ? <>
          <div ref={scrollRef} className="max-h-96 min-h-60 flex-1 space-y-3 overflow-y-auto p-4" aria-live="polite">
            {messages.map(m=><div key={m.id} className={`max-w-[92%] rounded-lg p-3 text-sm ${m.sender==='admin'?'mr-auto bg-[#007E7A] text-white':'ml-auto bg-[#F5F6F6]'}`}><p className="text-xs font-semibold">{m.sender==='admin'?'پشتیبانی':'بازدیدکننده'}</p><p className="whitespace-pre-wrap break-words">{m.body}</p><p className="mt-1 text-xs">{new Date(m.createdAt).toLocaleString('fa-IR')}</p></div>)}
          </div>
          <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-200 p-3"><textarea required aria-label="پاسخ مدیر" maxLength={2000} rows={2} value={reply} onChange={e=>setReply(e.target.value)} className="min-w-0 flex-1 rounded-lg border p-2 bg-white" placeholder="پاسخ خود را بنویسید"/><button disabled={busy||!reply.trim()} className="rounded-lg bg-[#007E7A] px-3 py-2 text-white disabled:opacity-50"><Send size={16}/> ارسال</button></form>
        </> : <p className="m-auto p-5 text-sm">یک گفتگو را انتخاب کنید.</p>}
      </div>
    </div> : <div className="space-y-4">
      <form onSubmit={saveFaq} className="grid gap-3 rounded-xl border border-slate-200 p-4">
        <h3 className="font-semibold">{editing?'ویرایش سؤال':'افزودن سؤال متداول'}</h3>
        <input required maxLength={200} aria-label="سؤال" placeholder="متن سؤال" value={form.question} onChange={e=>setForm({...form,question:e.target.value})} className="rounded border p-2 bg-white"/>
        <textarea required maxLength={2000} aria-label="پاسخ" placeholder="پاسخ" value={form.answer} onChange={e=>setForm({...form,answer:e.target.value})} rows={3} className="rounded border p-2 bg-white"/>
        <div className="flex flex-wrap gap-3 items-center"><label className="flex items-center gap-2 text-sm">ترتیب <input type="number" min={0} max={10000} value={form.sortOrder} onChange={e=>setForm({...form,sortOrder:Number(e.target.value)})} className="w-24 rounded border p-2 bg-white"/></label><label className="flex gap-2 text-sm"><input type="checkbox" checked={form.enabled} onChange={e=>setForm({...form,enabled:e.target.checked})}/> نمایش عمومی</label></div>
        <div className="flex gap-2"><button disabled={busy} className="rounded-lg bg-[#007E7A] px-4 py-2 text-white disabled:opacity-50">ذخیره</button>{editing&&<button type="button" onClick={()=>{setEditing('');setForm(formDefault);}} className="rounded-lg border px-3">لغو</button>}</div>
      </form>
      {faqs.map(faq=><article key={faq.id} className="space-y-2 rounded-xl border border-slate-200 p-4"><div className="flex items-center justify-between"><h3 className="font-semibold">{faq.question}</h3><span className="text-xs">{faq.enabled?'نمایش داده می‌شود':'پنهان'}</span></div><p className="whitespace-pre-wrap break-words text-sm">{faq.answer}</p><div className="flex gap-2"><button type="button" onClick={()=>{setEditing(faq.id);setForm({question:faq.question,answer:faq.answer,sortOrder:faq.sortOrder,enabled:Boolean(faq.enabled)});}} className="rounded border px-3 py-1 text-xs">ویرایش / پنهان‌سازی</button><button type="button" disabled={busy} onClick={()=>void deleteFaq(faq.id)} className="rounded border border-red-200 px-3 py-1 text-xs text-red-600">حذف</button></div></article>)}
    </div>}
  </section>;
}
