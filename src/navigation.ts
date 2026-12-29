import { useEffect, useState } from 'react';

function route(hash = window.location.hash) {
  const match = /^#\/article\/([^/]+)(?:\/(organize)|\/note\/([^/]+))?$/.exec(hash);
  try {
    return { articleId: match ? decodeURIComponent(match[1]) || null : null,
      page: hash === '#/world' ? 'world' : hash === '#/journey' ? 'journey' : hash === '#/knowledge' ? 'knowledge' : match?.[2] ? 'organize' : match ? 'reader' : hash === '#/library' ? 'library' : 'home',
      annotationId: match?.[3] ? decodeURIComponent(match[3]) : undefined };
  } catch { return { articleId: null, page: 'home', annotationId: undefined }; }
}
export function articleFromHash(hash = window.location.hash): string | null { return route(hash).articleId; }
const baseURL = () => window.location.pathname + window.location.search;
const articlePath = (id: string) => `#/article/${encodeURIComponent(id)}`;

export function initializeNavigation() {
  window.history.scrollRestoration = 'manual';
  const current = route();
  if (current.page !== 'home' && !window.history.state?.marginalia) {
    const path = window.location.hash;
    window.history.replaceState({ marginalia: 'home' }, '', baseURL());
    window.history.pushState({ marginalia: current.page === 'reader' ? 'article' : current.page }, '', baseURL() + path);
  } else if (current.page === 'home') window.history.replaceState({ marginalia: 'home' }, '', baseURL());
}

export function useNavigation() {
  const [current, setCurrent] = useState(() => route());
  useEffect(() => {
    initializeNavigation();
    const update = () => { initializeNavigation(); setCurrent(route()); };
    window.addEventListener('popstate', update); window.addEventListener('hashchange', update);
    return () => { window.removeEventListener('popstate', update); window.removeEventListener('hashchange', update); };
  }, []);
  function go(hash: string) {
    if (hash === window.location.hash) return;
    window.history.pushState({ marginalia: hash === '#/world' ? 'world' : hash === '#/journey' ? 'journey' : hash === '#/library' ? 'library' : hash ? hash.includes('article') ? 'article' : 'knowledge' : 'home' }, '', baseURL() + hash);
    setCurrent(route());
  }
  function navigate(id: string | null) { go(id ? articlePath(id) : '#/library'); }
  function reset() { window.history.replaceState({ marginalia: 'home' }, '', baseURL()); setCurrent(route()); }
  return { ...current, navigate, reset, openHome: () => go(''), openJourney: () => go('#/journey'), openKnowledge: () => go('#/knowledge'), openOrganize: (id: string) => go(articlePath(id) + '/organize'),
    openSource: (id: string, annotationId?: string) => go(articlePath(id) + (annotationId ? '/note/' + encodeURIComponent(annotationId) : '')) };
}
