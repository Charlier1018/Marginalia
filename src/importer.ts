import DOMPurify from 'dompurify';
import type { Article, ImportDraft } from './model';
import { validateStructuredVocabulary } from './semanticImport';

export function cleanHTML(html: string): string {
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ['p', 'br', 'strong', 'b', 'em', 'i', 'u', 's', 'h2', 'h3', 'blockquote', 'ul', 'ol', 'li', 'a'],
    ALLOWED_ATTR: ['href', 'title'],
    ALLOW_DATA_ATTR: false,
  });
}

export function textOf(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body.textContent || '';
}

export function escapeHTML(text: string): string {
  return text.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export function plainTextHTML(text: string): string {
  return text.split(/\r\n?|\n/).filter(line => line.trim()).map(line => `<p>${escapeHTML(line)}</p>`).join('');
}

// Normalize formatting containers before sanitizing; never attach clipboard HTML to the live DOM.
export function clipboardHTML(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  doc.querySelectorAll('script,style,iframe,object,svg,math').forEach(el => el.remove());
  // Preserve visibly significant newlines before sanitizing away clipboard styles.
  doc.querySelectorAll<HTMLElement>('pre,[style]').forEach(el => {
    if (el.tagName !== 'PRE' && !/^(pre|pre-wrap|pre-line|break-spaces)$/.test(el.style.whiteSpace)) return;
    const walker = doc.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    const texts: Text[] = [];
    while (walker.nextNode()) texts.push(walker.currentNode as Text);
    for (const text of texts) {
      if (!text.data.includes('\n')) continue;
      const fragment = doc.createDocumentFragment();
      text.data.split('\n').forEach((line, i) => {
        if (i) fragment.append(doc.createElement('br'));
        fragment.append(doc.createTextNode(line));
      });
      text.replaceWith(fragment);
    }
  });
  doc.querySelectorAll('div,section,article').forEach(el => {
    if (!el.querySelector('p,div,section,article,li,h2,h3,blockquote')) {
      const p = doc.createElement('p');
      p.innerHTML = el.innerHTML;
      el.replaceWith(p);
    }
  });
  return cleanHTML(doc.body.innerHTML);
}

function blocks(html: string): string[] {
  const doc = new DOMParser().parseFromString(cleanHTML(html), 'text/html');
  const result: string[] = [];
  const append = (content: string, tag?: string) => {
    const container = doc.createElement('div');
    container.innerHTML = content;
    const breaks = Array.from(container.querySelectorAll('br'));
    const range = doc.createRange();
    range.selectNodeContents(container);
    const save = () => {
      const part = doc.createElement(tag || 'p');
      part.append(range.cloneContents());
      if (part.textContent?.trim()) result.push(part.outerHTML);
    };
    for (const br of breaks) {
      range.setEndBefore(br);
      save();
      range.setStartAfter(br);
      range.setEnd(container, container.childNodes.length);
    }
    save();
  };
  let inline = '';
  const flush = () => {
    if (textOf(inline).trim()) append(inline);
    inline = '';
  };
  for (const node of doc.body.childNodes) {
    if (node instanceof HTMLElement && /^(P|H2|H3|BLOCKQUOTE|UL|OL)$/.test(node.tagName)) {
      flush();
      if (!node.textContent?.trim()) continue;
      // Lists keep their item structure; prose uses explicit breaks as paragraph boundaries.
      if (/^(UL|OL)$/.test(node.tagName)) result.push(node.outerHTML);
      else append(node.innerHTML, node.tagName.toLowerCase());
    } else if (node instanceof HTMLElement && node.tagName === 'BR') {
      flush();
    } else {
      inline += node instanceof HTMLElement ? node.outerHTML : escapeHTML(node.textContent || '');
    }
  }
  flush();
  return result;
}

// Ignore typography, but require the English words and their order to match.
const normalize = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

type Anchor = { start: number; end: number; index: number; sourceStart: number; sourceEnd: number };

function referenceAnchors(article: Article, reference: string): Anchor[] {
  let normalized = '';
  const positions: number[] = [];
  let offset = 0;
  for (const char of reference) {
    const value = normalize(char);
    normalized += value;
    for (let i = 0; i < value.length; i++) positions.push(offset);
    offset += char.length;
  }
  const anchors: Anchor[] = [];
  const segmenter = new Intl.Segmenter('en', { granularity: 'sentence' });
  let cursor = 0;
  article.paragraphs.forEach((paragraph, index) => {
    for (const sentence of segmenter.segment(textOf(paragraph.html))) {
      const target = normalize(sentence.segment);
      if (!target) continue;
      const position = normalized.indexOf(target, cursor);
      if (position < 0) continue;
      let start = positions[position];
      while (start > 0 && /["'“‘*_]/.test(reference[start - 1])) start--;
      const end = positions[position + target.length - 1] + 1;
      const previous = anchors.at(-1);
      if (previous && previous.index === index && previous.sourceEnd === sentence.index && !normalize(reference.slice(previous.end, start))) {
        previous.end = end;
        previous.sourceEnd = sentence.index + sentence.segment.length;
      } else anchors.push({ start, end, index, sourceStart: sentence.index, sourceEnd: sentence.index + sentence.segment.length });
      cursor = position + target.length;
    }
  });
  return anchors;
}

// Split only new, unstructured input, and only when every source character is accounted for.
// Range cloning retains inline formatting rather than replacing the English with reference text.
function recoverParagraphs(article: Article, reference: string): Article {
  if (article.paragraphs.length !== 1) return article;
  const anchors = referenceAnchors(article, reference);
  const original = article.paragraphs[0];
  const source = textOf(original.html);
  if (anchors.length < 2 || anchors[0].sourceStart !== 0 || anchors.at(-1)!.sourceEnd !== source.length ||
    anchors.some((a, i) => i > 0 && a.sourceStart !== anchors[i - 1].sourceEnd)) return article;
  const doc = new DOMParser().parseFromString(original.html, 'text/html');
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: { node: Node; start: number; end: number }[] = [];
  let offset = 0;
  while (walker.nextNode()) {
    const node = walker.currentNode;
    nodes.push({ node, start: offset, end: offset + (node.textContent?.length || 0) });
    offset += node.textContent?.length || 0;
  }
  return { ...article, paragraphs: anchors.map(anchor => {
    const start = nodes.find(n => n.end > anchor.sourceStart)!;
    const end = nodes.find(n => n.end >= anchor.sourceEnd)!;
    const range = doc.createRange();
    range.setStart(start.node, anchor.sourceStart - start.start);
    range.setEnd(end.node, anchor.sourceEnd - end.start);
    const container = doc.createElement('div');
    container.append(range.cloneContents());
    return { id: crypto.randomUUID(), html: cleanHTML(container.innerHTML), translation: '', notes: '' };
  }) };
}

export function associateReferences(article: Article, reference: string): Article {
  const paragraphs = article.paragraphs.map(p => { const { structuredVocabulary: _previousVocabulary, translationOrigin: _previousOrigin, ...rest } = p; return { ...rest, translation: '', notes: '' }; });
  const anchors = referenceAnchors(article, reference);
  const unmatched = [reference.slice(0, anchors[0]?.start ?? reference.length).trim()];
  anchors.forEach((anchor, i) => {
    const section = reference.slice(anchor.end, anchors[i + 1]?.start ?? reference.length)
      .replace(/^[\s.,!?;:)"'”’]+/, '');
    const appendix = section.search(/(?:[-—]\s*)?词汇(?:盘点|助记)/);
    const detail = appendix < 0 ? section : section.slice(0, appendix);
    if (appendix >= 0) unmatched.push(section.slice(appendix).trim());
    const lines = detail.replace(/\r\n?/g, '\n').split(/\n|[ \t\u00a0]{2,}/);
    const first = lines.findIndex(line => line.trim());
    let translationEnd = first;
    const looksLikeTranslation = (line: string) => /\p{Script=Han}/u.test(line) &&
      !/英文解释|举个|作名词|作动词|音标|https?:/.test(line);
    if (first >= 0 && looksLikeTranslation(lines[first])) {
      translationEnd = first + 1;
      while (translationEnd < lines.length && lines[translationEnd].trim() && looksLikeTranslation(lines[translationEnd])) translationEnd++;
      const translation = lines.slice(first, translationEnd).join('\n').replace(/^\s*(?:中文译文|译文|翻译)\s*[:：]\s*/, '').trim();
      paragraphs[anchor.index].translation += (paragraphs[anchor.index].translation ? '\n\n' : '') + translation;
    }
    const notes = lines.slice(translationEnd < 0 ? 0 : translationEnd).join('\n').trim();
    if (notes) paragraphs[anchor.index].notes += (paragraphs[anchor.index].notes ? '\n\n' : '') + notes;
  });
  return { ...article, paragraphs, referenceText: reference, unmatchedReference: unmatched.filter(Boolean).join('\n\n') };
}

export function prepareArticle(draft: ImportDraft): Article {
  if (!draft.title.trim()) throw new Error('请填写文章标题。');
  const paragraphs = blocks(draft.body).map(html => ({ id: crypto.randomUUID(), html, translation: '', notes: '' }));
  if (!paragraphs.length) throw new Error('没有找到有效正文，请粘贴可选中的文章文字。');
  if (draft.url.trim()) {
    let url: URL;
    try { url = new URL(draft.url); } catch { throw new Error('来源链接格式不正确，请填写完整的 http 或 https 链接。'); }
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('来源链接仅支持 http 或 https。');
  }
  const article: Article = {
    id: crypto.randomUUID(), title: draft.title.trim(), source: draft.source.trim(), url: draft.url.trim(),
    createdAt: new Date().toISOString(), paragraphs, referenceText: draft.reference,
    unmatchedReference: '',
  };
  return associateReferences(recoverParagraphs(article, draft.reference), draft.reference);
}

export function wordCount(article: Article): number {
  return article.paragraphs.reduce((sum, p) => sum + (textOf(p.html).match(/[a-zA-Z]+(?:['’-][a-zA-Z]+)*/g)?.length || 0), 0);
}

export function validateBackup(value: unknown): Article[] {
  if (!value || typeof value !== 'object') throw new Error('备份文件格式不正确。');
  const backup = value as { version?: number; articles?: unknown };
  if (backup.version !== 1 || !Array.isArray(backup.articles)) throw new Error('不支持的备份版本或缺少文章数据。');
  const ids = new Set<string>();
  return backup.articles.map((item: unknown) => {
    if (!item || typeof item !== 'object') throw new Error('备份中存在损坏的文章。');
    const a = item as Article;
    if (typeof a.id !== 'string' || !a.id || ids.has(a.id) || typeof a.title !== 'string' || !a.title.trim() ||
      typeof a.source !== 'string' || typeof a.url !== 'string' || typeof a.createdAt !== 'string' || !Number.isFinite(Date.parse(a.createdAt)) ||
      typeof a.referenceText !== 'string' || typeof a.unmatchedReference !== 'string' || !Array.isArray(a.paragraphs) || !a.paragraphs.length) {
      throw new Error('备份中的文章字段缺失、重复或格式不正确。');
    }
    if (a.url && !/^https?:\/\//i.test(a.url)) throw new Error('备份中包含不安全的来源链接。');
    ids.add(a.id);
    const paragraphIds = new Set<string>();
    const paragraphs = a.paragraphs.map(p => {
      if (!p || typeof p.id !== 'string' || !p.id || paragraphIds.has(p.id) || typeof p.html !== 'string' || !textOf(cleanHTML(p.html)).trim() ||
        typeof p.translation !== 'string' || typeof p.notes !== 'string') throw new Error('备份中存在无效的正文段落。');
      paragraphIds.add(p.id);
      if (p.translationOrigin !== undefined && p.translationOrigin !== 'ai') throw new Error('备份中的译文来源无效。');
      if (p.structuredVocabulary !== undefined && !validateStructuredVocabulary(p.structuredVocabulary)) throw new Error('备份中的结构化词汇格式不正确。');
      if (p.vocabularyEdits !== undefined && (!Array.isArray(p.vocabularyEdits) || p.vocabularyEdits.some(edit => !edit || typeof edit.original !== 'string' || !edit.original.trim() || typeof edit.text !== 'string' || !edit.text.trim() || (edit.term !== undefined && (typeof edit.term !== 'string' || !edit.term.trim()))) || new Set(p.vocabularyEdits.map(edit => edit.original)).size !== p.vocabularyEdits.length)) throw new Error('备份中存在无效或重复的词条编辑内容。');
      return { id: p.id, html: cleanHTML(p.html), translation: p.translation, notes: p.notes,
        ...(p.translationOrigin ? { translationOrigin: p.translationOrigin } : {}),
        ...(p.structuredVocabulary ? { structuredVocabulary: p.structuredVocabulary.map(v => ({ term: v.term, expressionInText: v.expressionInText, explanation: v.explanation })) } : {}),
        ...(p.vocabularyEdits ? { vocabularyEdits: p.vocabularyEdits.map(edit => ({ original: edit.original, text: edit.text, ...(edit.term !== undefined ? { term: edit.term } : {}) })) } : {}) };
    });
    if (a.importData && (!['paste-rules', 'deepseek'].includes(a.importData.method) || typeof a.importData.rawText !== 'string' || a.importData.contentOrigin !== 'provided')) throw new Error('备份中的导入记录格式不正确。');
    return { id: a.id, title: a.title, source: a.source, url: a.url, createdAt: a.createdAt, referenceText: a.referenceText,
      unmatchedReference: a.unmatchedReference, paragraphs, sample: a.sample === true, ...(a.importData ? { importData: { method: a.importData.method, rawText: a.importData.rawText, contentOrigin: a.importData.contentOrigin } } : {}) };
  });
}
