export const CLIP_STORAGE_KEY = 'marginalia:clip';

export function consumeClip(storage: Pick<Storage, 'getItem' | 'removeItem'>): string | undefined {
  const saved = storage.getItem(CLIP_STORAGE_KEY);
  if (!saved) return;
  storage.removeItem(CLIP_STORAGE_KEY);
  let p;
  try { p = JSON.parse(saved); } catch { throw new Error('剪藏材料格式损坏，请返回文章页面重新剪藏。'); }
  if (!p || !['title', 'source', 'url', 'text'].every(key => typeof p[key] === 'string') || !/^https?:\/\//i.test(p.url) || !p.text.trim() || saved.length > 60000) throw new Error('剪藏材料无效或过长，请检查原页面后重试。');
  const material = `标题：${p.title}\n来源：${p.source}\n链接：${p.url}\n\n${p.text}`;
  if (material.length > 60000) throw new Error('剪藏材料过长，请分篇导入。');
  return material;
}
