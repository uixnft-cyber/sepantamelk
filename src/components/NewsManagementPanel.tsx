import { useEffect, useState } from 'react';
import { BLOG_CATEGORIES, type BlogArticle } from '../data/blogArticles';
import { apiFetch } from '../utils/format';
type Article = BlogArticle & {status:'published'|'draft'|'hidden'|'deleted';seoTitle?:string;seoDescription?:string};
const blank = ():Article => ({id:'',slug:'',title:'',summary:'',category:'اخبار',readTime:'',legalBasis:'',image:'',sections:[{heading:'',body:''}],keyTakeaways:[],status:'draft'});
const field='w-full border border-slate-300 rounded-lg p-2 bg-white text-sm';
const action='px-3 py-2 rounded-lg border border-slate-300 text-sm font-semibold hover:bg-slate-100 disabled:opacity-50';
export function NewsManagementPanel(){
  const [items,setItems]=useState<Article[]>([]),[form,setForm]=useState<Article|null>(null),[original,setOriginal]=useState(''),[busy,setBusy]=useState(false),[message,setMessage]=useState(''),[query,setQuery]=useState('');
  async function refresh(){const data=await apiFetch<{articles:Article[]}>('/api/admin/news');setItems(data.articles)}
  useEffect(()=>{refresh().catch(e=>setMessage(e.message))},[]);
  const update=(part:Partial<Article>)=>setForm(old=>old?{...old,...part}:old);
  async function act(fn:()=>Promise<unknown>){setBusy(true);setMessage('');try{await fn();await refresh();setMessage('تغییرات ذخیره شد.')}catch(e){setMessage(e instanceof Error?e.message:'خطا در ذخیره تغییرات')}finally{setBusy(false)}}
  async function save(){if(!form)return;await act(async()=>{await apiFetch(original?'/api/admin/news/'+original:'/api/admin/news',{method:original?'PUT':'POST',body:JSON.stringify(form)});setForm(null)})}
  async function state(a:Article,status:Article['status']){await act(()=>apiFetch('/api/admin/news/'+a.slug,{method:status==='deleted'?'DELETE':'PUT',...(status==='deleted'?{}:{body:JSON.stringify({...a,status})})}))}
  async function upload(file:File){if(!file || file.type!=='image/jpeg'||file.size>=1000000){setMessage('تصویر JPEG و کوچک‌تر از یک مگابایت انتخاب کنید.');return}setBusy(true);try{const dataUrl=await new Promise<string>((resolve,reject)=>{const r=new FileReader();r.onload=()=>resolve(String(r.result));r.onerror=reject;r.readAsDataURL(file)});const result=await apiFetch<{url:string}>('/api/v1/media/upload',{method:'POST',body:JSON.stringify({filename:file.name,dataUrl})});update({image:result.url});setMessage('تصویر آماده ذخیره است.')}catch(e){setMessage(e instanceof Error?e.message:'خطا در بارگذاری تصویر')}finally{setBusy(false)}}
  const labels={published:'منتشرشده',draft:'پیش‌نویس',hidden:'پنهان',deleted:'حذف‌شده'};
  return <section dir="rtl" className="space-y-5 rounded-xl bg-white border border-slate-200 p-4 sm:p-6">
    <div className="flex flex-wrap justify-between items-center gap-3"><h2 className="font-bold text-lg">مدیریت اخبار و وبلاگ</h2><button className="bg-[#009F9B] text-white px-4 py-2 rounded-lg" disabled={busy} onClick={()=>{setOriginal('');setForm(blank())}}>افزودن مطلب جدید</button></div>
    {message&&<p role="status" className="bg-slate-100 p-3 rounded-lg text-sm">{message}</p>}
    {form&&<form className="space-y-3 border p-4 rounded-xl" onSubmit={e=>{e.preventDefault();void save()}}>
      <div className="grid sm:grid-cols-2 gap-3">{([['title','عنوان'],['slug','نشانی انگلیسی (مثال: market-news)'],['readTime','زمان مطالعه'],['legalBasis','مستند قانونی (اختیاری)'],['seoTitle','عنوان سئو'],['seoDescription','توضیح سئو'],['image','نشانی تصویر']] as const).map(([k,label])=><label key={k} className="text-sm">{label}<input className={field} value={form[k]||''} required={k==='title'||k==='slug'} readOnly={k==='slug'&&!!original} onChange={e=>update({[k]:e.target.value})}/></label>)}
      <label className="text-sm">دسته<select className={field} value={form.category} onChange={e=>update({category:e.target.value as Article['category']})}>{BLOG_CATEGORIES.map(c=><option key={c}>{c}</option>)}</select></label>
      <label className="text-sm">وضعیت<select className={field} value={form.status} onChange={e=>update({status:e.target.value as Article['status']})}>{Object.entries(labels).filter(([k])=>k!=='deleted'||form.status==='deleted').map(([k,v])=><option key={k} value={k}>{v}</option>)}</select></label>
      <label className="text-sm">بارگذاری تصویر<input type="file" accept="image/jpeg" className={field} disabled={busy} onChange={e=>{const f=e.target.files?.[0];if(f)void upload(f)}}/></label></div>
      {form.image&&<img src={form.image} alt="" className="h-24 rounded-lg object-cover"/>}
      <label className="block text-sm">خلاصه<textarea className={field} rows={3} value={form.summary} onChange={e=>update({summary:e.target.value})}/></label>
      {form.sections.map((s,i)=><div key={i} className="space-y-2 border p-3 rounded-lg"><input className={field} placeholder="تیتر بخش" value={s.heading} onChange={e=>update({sections:form.sections.map((x,j)=>j===i?{...x,heading:e.target.value}:x)})}/><textarea className={field} rows={5} placeholder="متن بخش" value={s.body} onChange={e=>update({sections:form.sections.map((x,j)=>j===i?{...x,body:e.target.value}:x)})}/><button type="button" className={action} onClick={()=>update({sections:form.sections.filter((_,j)=>j!==i)})}>حذف بخش</button></div>)}
      <button type="button" className={action} onClick={()=>update({sections:[...form.sections,{heading:'',body:''}]})}>افزودن بخش متن</button>
      <label className="block text-sm">نکات کلیدی (هر نکته در یک خط)<textarea className={field} rows={4} value={form.keyTakeaways.join('\n')} onChange={e=>update({keyTakeaways:e.target.value.split('\n')})}/></label>
      <div className="flex gap-2"><button className="bg-[#009F9B] text-white px-4 py-2 rounded-lg disabled:opacity-50" disabled={busy}>ذخیره مطلب</button><button type="button" className={action} onClick={()=>setForm(null)}>انصراف</button></div>
    </form>}
    <input className={field} placeholder="جستجوی اخبار و مقاله‌ها" value={query} onChange={e=>setQuery(e.target.value)}/>
    <div className="divide-y">{items.filter(a=>a.title.includes(query)||a.slug.includes(query)).map(a=><article key={a.slug} className="py-3 flex flex-wrap items-center gap-3"><div className="flex-1 min-w-48"><h3 className="font-semibold">{a.title}</h3><span className="text-xs text-slate-600">{a.category} · {labels[a.status]}</span></div><div className="flex flex-wrap gap-2"><button className={action} disabled={busy} onClick={()=>{setOriginal(a.slug);setForm({...a});window.scrollTo({top:0,behavior:'smooth'})}}>ویرایش</button>{a.status==='published'?<button className={action} disabled={busy} onClick={()=>void state(a,'hidden')}>پنهان</button>:<button className={action} disabled={busy} onClick={()=>void state(a,'published')}>انتشار / بازیابی</button>}{a.status!=='deleted'&&<button className={action+' text-red-700'} disabled={busy} onClick={()=>{if(window.confirm('مطلب از سایت حذف شود؟ بازیابی آن از پنل ممکن است.'))void state(a,'deleted')}}>حذف</button>}</div></article>)}</div>
  </section>
}
