import type { Annotation, Article, MarkKind, Paragraph, TextAnchor } from './model';
import { cleanHTML, textOf } from './importer';

export function makeAnchor(paragraph: Paragraph, start: number, end: number): TextAnchor {
  const text = textOf(paragraph.html);
  return { paragraphId: paragraph.id, start, end, quote: text.slice(start, end),
    prefix: text.slice(Math.max(0, start - 24), start), suffix: text.slice(end, end + 24) };
}

export function validAnchor(paragraph: Paragraph | undefined, anchor: TextAnchor): boolean {
  if (!paragraph || !Number.isInteger(anchor.start) || !Number.isInteger(anchor.end)) return false;
  const text = textOf(paragraph.html);
  return anchor.start >= 0 && anchor.end > anchor.start && anchor.end <= text.length &&
    text.slice(anchor.start, anchor.end) === anchor.quote &&
    text.slice(Math.max(0, anchor.start - 24), anchor.start) === anchor.prefix &&
    text.slice(anchor.end, anchor.end + 24) === anchor.suffix;
}

export function newAnnotation(articleId: string, kind: MarkKind, anchors: TextAnchor[], note = ''): Annotation {
  const now = new Date().toISOString();
  return { id: crypto.randomUUID(), articleId, kind, anchors, note, createdAt: now, updatedAt: now };
}

function subtract(anchor: TextAnchor, cuts: TextAnchor[], paragraph: Paragraph): TextAnchor[] {
  let intervals = [[anchor.start, anchor.end]];
  for (const cut of cuts.filter(c => c.paragraphId === anchor.paragraphId)) {
    intervals = intervals.flatMap(([start, end]) => cut.end <= start || cut.start >= end ? [[start, end]] :
      [[start, Math.min(end, cut.start)], [Math.max(start, cut.end), end]].filter(([a, b]) => a < b));
  }
  return intervals.map(([start, end]) => makeAnchor(paragraph, start, end));
}

export function styleCovered(records: Annotation[], selection: TextAnchor[], kind: MarkKind): boolean {
  return selection.length > 0 && selection.every(anchor => {
    const spans = records.filter(r => r.kind === kind).flatMap(r => r.anchors)
      .filter(a => a.paragraphId === anchor.paragraphId && a.end > anchor.start && a.start < anchor.end)
      .sort((a, b) => a.start - b.start);
    let end = anchor.start;
    for (const span of spans) {
      if (span.start > end) return false;
      end = Math.max(end, span.end);
      if (end >= anchor.end) return true;
    }
    return false;
  });
}

export function toggleStyle(article: Article, records: Annotation[], selection: TextAnchor[], kind: Exclude<MarkKind, 'note'>): Annotation[] {
  if (!selection.length || selection.some(a => !validAnchor(article.paragraphs.find(p => p.id === a.paragraphId), a))) throw new Error('选区已变化，请重新选择原文。');
  if (styleCovered(records, selection, kind)) {
    return records.map(record => record.kind !== kind ? record : {
      ...record, updatedAt: new Date().toISOString(),
      anchors: record.anchors.flatMap(a => subtract(a, selection, article.paragraphs.find(p => p.id === a.paragraphId)!)),
    }).filter(record => record.anchors.length > 0);
  }
  const existing = records.filter(r => r.kind === kind).flatMap(r => r.anchors);
  const uncovered = selection.flatMap(a => subtract(a, existing, article.paragraphs.find(p => p.id === a.paragraphId)!));
  return uncovered.length ? [...records, newAnnotation(article.id, kind, uncovered)] : records;
}

// Offsets always refer to the original paragraph's text, including across inline HTML nodes.
export function decorateParagraph(paragraph: Paragraph, records: Annotation[], references: Annotation[] = []): string {
  const doc = new DOMParser().parseFromString(cleanHTML(paragraph.html), 'text/html');
  const referenceIds = new Set(references.map(r => r.id));
  const spans = [...records, ...references].flatMap(record => record.anchors.filter(a => a.paragraphId === paragraph.id && validAnchor(paragraph, a)).map(anchor => ({ record, anchor })));
  if (!spans.length) return doc.body.innerHTML;
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  let offset = 0;
  for (const node of nodes) {
    const start = offset;
    offset += node.length;
    const relevant = spans.filter(s => s.anchor.start < offset && s.anchor.end > start);
    if (!relevant.length) continue;
    const boundaries = [...new Set([0, node.length, ...relevant.flatMap(s => [Math.max(0, s.anchor.start - start), Math.min(node.length, s.anchor.end - start)])])].sort((a, b) => a - b);
    const fragment = doc.createDocumentFragment();
    for (let i = 0; i < boundaries.length - 1; i++) {
      const from = boundaries[i], to = boundaries[i + 1];
      const active = relevant.filter(s => s.anchor.start <= start + from && s.anchor.end >= start + to);
      const text = node.data.slice(from, to);
      if (!active.length) { fragment.append(doc.createTextNode(text)); continue; }
      const span = doc.createElement('span');
      span.textContent = text;
      span.className = [...new Set(active.map(s => referenceIds.has(s.record.id) ? 'reference-word' : `user-${s.record.kind}`))].join(' ');
      span.dataset.annotationIds = [...new Set(active.map(s => s.record.id))].join(' ');
      span.setAttribute('role', 'button'); span.tabIndex = 0;
      span.setAttribute('aria-label', active.some(s => referenceIds.has(s.record.id)) ? '查看原文词汇讲解' : active.some(s => s.record.kind === 'note') ? '查看此处批注' : '查看此处标记');
      fragment.append(span);
    }
    node.replaceWith(fragment);
  }
  return doc.body.innerHTML;
}

export function selectionAnchors(root: HTMLElement, selection: Selection, article: Article): TextAnchor[] {
  if (selection.isCollapsed || !selection.rangeCount) return [];
  const range = selection.getRangeAt(0);
  const startElement = range.startContainer.nodeType === Node.ELEMENT_NODE ? range.startContainer as Element : range.startContainer.parentElement;
  const endElement = range.endContainer.nodeType === Node.ELEMENT_NODE ? range.endContainer as Element : range.endContainer.parentElement;
  if (!startElement?.closest('[data-paragraph-id]') || !endElement?.closest('[data-paragraph-id]')) return [];
  const anchors: TextAnchor[] = [];
  root.querySelectorAll<HTMLElement>('[data-paragraph-id]').forEach(el => {
    if (!range.intersectsNode(el)) return;
    const part = document.createRange(); part.selectNodeContents(el);
    if (el.contains(range.startContainer)) part.setStart(range.startContainer, range.startOffset);
    if (el.contains(range.endContainer)) part.setEnd(range.endContainer, range.endOffset);
    const before = document.createRange(); before.selectNodeContents(el); before.setEnd(part.startContainer, part.startOffset);
    const start = before.toString().length, end = start + part.toString().length;
    const paragraph = article.paragraphs.find(p => p.id === el.dataset.paragraphId);
    if (paragraph && end > start && part.toString().trim()) anchors.push(makeAnchor(paragraph, start, end));
  });
  return anchors;
}
