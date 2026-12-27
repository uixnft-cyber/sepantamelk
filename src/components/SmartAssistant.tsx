import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageCircle, Send, X, ChevronDown } from 'lucide-react';
import { answerInquiry, type AssistantReply } from '../utils/assistant';
import { apiFetch } from '../utils/format';
import type { PropertyItem } from '../types';
import type { PublicChat, ChatMessage } from '../types-chat';

export function SmartAssistant({ properties, officePhone, onNavigate }: { properties: PropertyItem[]; officePhone: string; onNavigate: (path: string) => void }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [data, setData] = useState<PublicChat | null>(null);
  const [expandedFaq, setExpandedFaq] = useState('');
  const [autoReply, setAutoReply] = useState<AssistantReply | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [connected, setConnected] = useState(false);
  const [unread, setUnread] = useState(0);
  const [everOpened, setEverOpened] = useState(false);
  const latestAdmin = useRef(0);
  const latestRequest = useRef(0);
  const scrollRef = useRef<HTMLDivElement>(null);
  const pendingId = useRef<{text:string;id:string}|null>(null);
  useEffect(() => {
    if (!everOpened || busy) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      const seq = ++latestRequest.current;
      try {
        const response = await apiFetch<PublicChat>('/api/chat');
        if (!active || seq !== latestRequest.current) return;
        const max = Math.max(0, ...response.messages.filter(m => m.sender === 'admin').map(m => m.id));
        if (open) { latestAdmin.current = max; setUnread(0); }
        else setUnread(response.messages.filter(m => m.sender === 'admin' && m.id > latestAdmin.current).length);
        setData(response); setConnected(true);
      } catch { if (active) setConnected(false); }
      finally { if (active) timer = setTimeout(poll, open ? 6500 : 20000); }
    };
    void poll();
    return () => { active = false; clearTimeout(timer); };
  }, [open, everOpened, busy]);

  const lastMessage = data?.messages.at(-1)?.id;
  useEffect(() => { if (scrollRef.current && open) scrollRef.current.scrollTop = scrollRef.current.scrollHeight; }, [lastMessage, open, autoReply]);

  const send = async (event: FormEvent) => {
    event.preventDefault();
    const question = query.trim();
    if (!question || busy) return;
    ++latestRequest.current;
    setBusy(true); setError('');
    try {
      const clientId = pendingId.current?.text === question ? pendingId.current.id : crypto.randomUUID();
      pendingId.current = {text: question, id: clientId};
      const result = await apiFetch<{messages:ChatMessage[]}>('/api/chat/messages', { method: 'POST', body: JSON.stringify({body: question, clientId}) });
      setData(previous => ({online: previous?.online || false, faqs: previous?.faqs || [], messages: result.messages}));
      setAutoReply(answerInquiry(question, properties, officePhone));
      setQuery(''); pendingId.current = null; setConnected(true);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'ارسال پیام ناموفق بود.'); }
    finally { setBusy(false); }
  };
  const navigate = (path: string) => { setOpen(false); onNavigate(path); };
  return <div className="fixed bottom-[4.5rem] right-3 z-[45] md:bottom-5 md:right-5" dir="rtl">
    {open ? <section aria-label="گفتگوی آنلاین سپنتا" className="flex w-[min(24rem,calc(100vw-1.5rem))] max-h-[min(36rem,calc(100dvh-10rem))] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-xl">
      <header className="flex items-center justify-between bg-[#007E7A] px-4 py-3 text-white">
        <div><h2 className="font-semibold">گفتگوی آنلاین سپنتا</h2>
          <p className="mt-1 flex items-center gap-1.5 text-xs"><span className={`h-2 w-2 rounded-full ${connected && data?.online ? 'bg-green-300' : 'bg-slate-300'}`}/>{!connected ? 'در حال بررسی اتصال' : data?.online ? 'پشتیبانی آنلاین' : 'پشتیبانی آفلاین؛ پیام شما ذخیره می‌شود'}</p>
        </div>
        <button type="button" onClick={() => setOpen(false)} aria-label="بستن گفتگو" className="rounded p-1"><X size={19}/></button>
      </header>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3 text-sm leading-7">
        <p>سلام! سؤال خود را برای دپارتمان املاک سپنتا ارسال کنید.</p>
        {Boolean(data?.faqs.length) && <section className="space-y-2">
          <h3 className="font-semibold text-[#007E7A]">سؤالات متداول</h3>
          {data!.faqs.map(faq => <div key={faq.id} className="rounded-lg border border-slate-200">
            <button type="button" aria-expanded={expandedFaq === faq.id} onClick={() => setExpandedFaq(previous => previous === faq.id ? '' : faq.id)} className="flex w-full items-center justify-between gap-2 p-2.5 text-right font-medium">{faq.question}<ChevronDown size={14}/></button>
            {expandedFaq === faq.id && <p className="whitespace-pre-wrap break-words border-t border-slate-200 p-3">{faq.answer}</p>}
          </div>)}
        </section>}
        <div className="space-y-2" aria-live="polite">
          {data?.messages.map(message => <div key={message.id} className={`max-w-[92%] rounded-xl p-3 ${message.sender === 'visitor' ? 'mr-auto bg-[#007E7A] text-white' : 'ml-auto bg-[#F5F6F6]'}`}>
            <span className="block text-xs font-medium">{message.sender === 'admin' ? 'پشتیبانی' : 'شما'}</span>
            <p className="whitespace-pre-wrap break-words">{message.body}</p>
          </div>)}
          {autoReply && <div className="rounded-xl border border-slate-200 p-3">
            <p className="font-semibold text-[#007E7A] text-xs">راهنمای خودکار (پیام شما برای مدیر هم ثبت شد)</p>
            <p className="whitespace-pre-line">{autoReply.text}</p>
            {autoReply.links?.map(link => <button key={link.path} type="button" onClick={() => navigate(link.path)} className="block text-right font-medium text-[#007E7A] underline">{link.label}</button>)}
            {autoReply.path && <button type="button" onClick={() => navigate(autoReply.path!)} className="mt-2 block font-medium text-[#007E7A] underline">مشاهده صفحه مرتبط</button>}
          </div>}
        </div>
      </div>
      {!connected && <p className="px-3 pb-1 text-xs text-[#454545]">در صورت قطعی ارتباط، شماره‌های تماس در صفحه تماس با ما در دسترس است.</p>}
      {error && <p className="px-3 py-1 text-xs text-red-600" role="alert">{error}</p>}
      <form onSubmit={send} className="flex items-center gap-2 border-t border-slate-200 p-3">
        <input aria-label="پیام شما" maxLength={2000} value={query} onChange={e => setQuery(e.target.value)} placeholder="پیام خود را بنویسید" className="min-w-0 flex-1 rounded-lg border border-slate-200 bg-white p-2 text-sm"/>
        <button type="submit" disabled={!query.trim() || busy} aria-label="ارسال پیام" className="rounded-lg bg-[#007E7A] p-2.5 text-white disabled:opacity-50"><Send size={18}/></button>
      </form>
    </section> : <button type="button" onClick={() => { setEverOpened(true); setOpen(true); setUnread(0); }} className="flex items-center gap-2 rounded-full bg-[#007E7A] px-4 py-3 text-sm font-semibold text-white shadow-lg" aria-label="باز کردن گفتگوی سپنتا"><MessageCircle size={20}/> گفتگو و سوالات متداول {unread > 0 && <span className="rounded-full bg-red-600 px-2">{unread.toLocaleString('fa-IR')}</span>}</button>}
  </div>;
}
