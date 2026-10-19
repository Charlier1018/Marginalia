import { useEffect, useState } from 'react';

export function articleFromHash(hash = window.location.hash): string | null {
  const match = /^#\/article\/([^/]+)$/.exec(hash);
  if (!match) return null;
  try { return decodeURIComponent(match[1]) || null; } catch { return null; }
}
const baseURL = () => window.location.pathname + window.location.search;
const articleURL = (id: string) => `${baseURL()}#/article/${encodeURIComponent(id)}`;

export function initializeNavigation() {
  window.history.scrollRestoration = 'manual';
  const id = articleFromHash();
  if (id && window.history.state?.marginalia !== 'article') {
    window.history.replaceState({ marginalia: 'library' }, '', baseURL());
    window.history.pushState({ marginalia: 'article' }, '', articleURL(id));
  } else if (!id) window.history.replaceState({ marginalia: 'library' }, '', baseURL());
}

export function useNavigation() {
  const [articleId, setArticleId] = useState<string | null>(() => articleFromHash());
  useEffect(() => {
    initializeNavigation();
    const update = () => { initializeNavigation(); setArticleId(articleFromHash()); };
    window.addEventListener('popstate', update); window.addEventListener('hashchange', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); };
  }, []);
  function navigate(id: string | null) {
    if (id === articleFromHash()) return;
    if (!id) {
      if (window.history.state?.marginalia === 'article') window.history.back();
      else { window.history.replaceState({ marginalia: 'library' }, '', baseURL()); setArticleId(null); }
    } else {
      const method = articleFromHash() ? 'replaceState' : 'pushState';
      window.history[method]({ marginalia: 'article' }, '', articleURL(id));
      setArticleId(id);
    }
  }
  function reset() {
    window.history.replaceState({ marginalia: 'library' }, '', baseURL()); setArticleId(null);
  }
  return { articleId, navigate, reset };
}
