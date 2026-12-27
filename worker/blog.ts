import { BLOG_ARTICLES, BLOG_CATEGORIES, type BlogArticle } from '../src/data/blogArticles';

export type ManagedArticle = BlogArticle & { status: 'published' | 'draft' | 'hidden' | 'deleted'; seoTitle?: string; seoDescription?: string };
type Row = { id: string; slug: string; title: string; summary: string; body: string; status: string };
type DB = { prepare(sql: string): { all<T>(): Promise<{results: T[]}>; bind(...args: unknown[]): {run(): Promise<unknown>} } };
const str = (x: unknown, max: number) => typeof x === 'string' ? x.trim().slice(0,max) : '';
export function parseArticle(value: unknown, slug: string): ManagedArticle | null {
  if (!value || typeof value !== 'object' || !/^[a-z0-9-]{2,180}$/.test(slug)) return null;
  const v = value as Record<string, unknown>, title = str(v.title,180), status = v.status;
  if (!title || !['published','draft','hidden','deleted'].includes(String(status))) return null;
  const category = BLOG_CATEGORIES.find(c => c === v.category);
  if (!category) return null;
  const image = str(v.image,2048);
  if (image && !/^\/(?:src\/assets\/images|assets|api\/v1\/media\/file)\/[a-zA-Z0-9._/-]+$/.test(image) && !/^https:\/\/[^\s]+$/.test(image)) return null;
  const sections = Array.isArray(v.sections) ? v.sections.slice(0,30).flatMap(x => x && typeof x === 'object' ? [{heading:str(x.heading,200),body:str(x.body,12000)}] : []).filter(x => x.body) : [];
  if (status === 'published' && !sections.length) return null;
  return { id: 'news-'+slug, slug, title, status: status as ManagedArticle['status'], category, summary:str(v.summary,1000), readTime:str(v.readTime,50), legalBasis:str(v.legalBasis,1000), image, sections, keyTakeaways:Array.isArray(v.keyTakeaways) ? v.keyTakeaways.slice(0,30).map(x=>str(x,1000)).filter(Boolean) : [], seoTitle:str(v.seoTitle,180), seoDescription:str(v.seoDescription,320) };
}
export async function listArticles(db: DB, admin: boolean): Promise<ManagedArticle[]> {
  const records = await db.prepare('SELECT id,slug,title,summary,body,status FROM news_articles ORDER BY updated_at DESC').all<Row>();
  const items = new Map<string, ManagedArticle>(BLOG_ARTICLES.map(a=>[a.slug,{...a,status:'published'}]));
  for (const row of records.results) {
    const seed = items.get(row.slug);
    let data: unknown;
    try { data=JSON.parse(row.body); } catch { data=null; }
    const status = ['published','draft','hidden','deleted'].includes(row.status) ? row.status : 'hidden';
    const parsed = parseArticle({...(seed||{}),...(data && typeof data==='object' && !Array.isArray(data) ? data : {sections:[{heading:'',body:row.body}]}),title:row.title,summary:row.summary,status,category:(data as any)?.category || seed?.category || 'اخبار'},row.slug);
    // A saved non-public override must never fall back to its original static article.
    if (parsed) items.set(row.slug,parsed); else items.delete(row.slug);
  }
  return [...items.values()].filter(a=>admin || a.status==='published');
}
export async function saveArticle(db: DB, article: ManagedArticle, actor: string) {
  const now=new Date().toISOString();
  await db.prepare(`INSERT INTO news_articles (id,slug,title,summary,body,status,author_id,published_at,created_at,updated_at)
  VALUES (?,?,?,?,?,?,?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title,summary=excluded.summary,body=excluded.body,status=excluded.status,published_at=CASE WHEN excluded.status='published' THEN COALESCE(news_articles.published_at,excluded.published_at) ELSE NULL END,updated_at=excluded.updated_at`).bind(crypto.randomUUID(),article.slug,article.title,article.summary,JSON.stringify(article),article.status,actor,article.status==='published'?now:null,now,now).run();
}
