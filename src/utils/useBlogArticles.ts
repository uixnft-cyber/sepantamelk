import { useEffect, useState } from 'react';
import type { BlogArticle } from '../data/blogArticles';
import { apiFetch } from './format';
export function useBlogArticles() {
  const [articles,setArticles]=useState<BlogArticle[]>([]);
  const [loading,setLoading]=useState(true);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    apiFetch<{articles:BlogArticle[]}>('/api/cms/blog',{cache:'no-store'}).then(data=>{if(active)setArticles(data.articles)}).catch(()=>{if(active)setError(true)}).finally(()=>{if(active)setLoading(false)});
    return ()=>{active=false};
  },[]);
  return {articles,loading,error};
}
