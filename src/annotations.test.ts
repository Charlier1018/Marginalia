import { afterEach, describe, expect, it } from 'vitest';
import { decorateParagraph, makeAnchor, newAnnotation, selectionAnchors, styleCovered, toggleStyle, validAnchor } from './annotations';
import { readBackup } from './backup';
import { prepareArticle } from './importer';

const article = () => prepareArticle({ title: 'Reading', source: 'Test', url: '', body: '<p>ditch <strong>ditch</strong> again.</p><p>Another paragraph.</p>', reference: '' });

afterEach(() => { window.getSelection()?.removeAllRanges(); document.body.innerHTML = ''; });

describe('stable text anchors', () => {
  it('distinguishes a repeated expression and renders only its second occurrence across inline HTML', () => {
    const a = article();
    const anchor = makeAnchor(a.paragraphs[0], 6, 11);
    const mark = newAnnotation(a.id, 'highlight', [anchor]);
    const doc = new DOMParser().parseFromString(decorateParagraph(a.paragraphs[0], [mark]), 'text/html');
    expect(doc.body.textContent).toBe('ditch ditch again.');
    expect(doc.querySelectorAll('.user-highlight')).toHaveLength(1);
    expect(doc.querySelector('strong .user-highlight')?.textContent).toBe('ditch');
    expect(validAnchor(a.paragraphs[0], anchor)).toBe(true);
    expect(validAnchor({ ...a.paragraphs[0], html: '<p>changed</p>' }, anchor)).toBe(false);
  });
  it('supports overlapping styles and notes without changing source formatting or text', () => {
    const a = article(), p = a.paragraphs[0];
    const records = [newAnnotation(a.id, 'bold', [makeAnchor(p, 0, 9)]), newAnnotation(a.id, 'underline', [makeAnchor(p, 3, 14)]), newAnnotation(a.id, 'note', [makeAnchor(p, 6, 11)], 'my understanding')];
    const doc = new DOMParser().parseFromString(decorateParagraph(p, records), 'text/html');
    expect(doc.body.textContent).toBe('ditch ditch again.');
    expect(doc.querySelector('.user-bold.user-underline.user-note')).not.toBeNull();
    expect(doc.querySelector('strong')).not.toBeNull();
    expect(p.html).toBe('<p>ditch <strong>ditch</strong> again.</p>');
  });
  it('records cross-paragraph selections without paragraph numbers or reference translations', () => {
    const a = article();
    document.body.innerHTML = `<div id="reader"><div data-paragraph-id="${a.paragraphs[0].id}">${a.paragraphs[0].html}</div><details><summary>查看译文</summary>中文</details><div data-paragraph-id="${a.paragraphs[1].id}">${a.paragraphs[1].html}</div></div>`;
    const root = document.getElementById('reader')!;
    const paragraphs = root.querySelectorAll('[data-paragraph-id]');
    const range = document.createRange();
    range.setStart(paragraphs[0].querySelector('strong')!.firstChild!, 0);
    range.setEnd(paragraphs[1].querySelector('p')!.firstChild!, 7);
    const selection = window.getSelection()!; selection.addRange(range);
    const anchors = selectionAnchors(root, selection, a);
    expect(anchors.map(anchor => anchor.quote)).toEqual(['ditch again.', 'Another']);
    expect(anchors[0].start).toBe(6);
    expect(anchors.every(anchor => validAnchor(a.paragraphs.find(p => p.id === anchor.paragraphId), anchor))).toBe(true);
  });
  it('does not annotate a selection starting in reference content', () => {
    const a = article(); document.body.innerHTML = '<div id="reader"><p>Reference</p></div>';
    const root = document.getElementById('reader')!, range = document.createRange(); range.selectNodeContents(root.querySelector('p')!);
    const selection = window.getSelection()!; selection.addRange(range);
    expect(selectionAnchors(root, selection, a)).toEqual([]);
  });
});

describe('independent style operations', () => {
  it('removes only the selected portion of a highlight, preserving other styles and notes', () => {
    const a = article(), p = a.paragraphs[0];
    const original = [newAnnotation(a.id, 'highlight', [makeAnchor(p, 0, 11)]), newAnnotation(a.id, 'note', [makeAnchor(p, 0, 11)], 'keep my note'), newAnnotation(a.id, 'underline', [makeAnchor(p, 0, 11)])];
    const next = toggleStyle(a, original, [makeAnchor(p, 3, 8)], 'highlight');
    expect(next.find(r => r.kind === 'highlight')?.anchors.map(x => [x.start, x.end])).toEqual([[0, 3], [8, 11]]);
    expect(next.find(r => r.kind === 'note')).toEqual(original[1]);
    expect(next.find(r => r.kind === 'underline')).toEqual(original[2]);
    expect(original[0].anchors).toHaveLength(1);
  });
  it('adds only uncovered text and toggles a union of adjacent marks off', () => {
    const a = article(), p = a.paragraphs[0];
    let records = toggleStyle(a, [], [makeAnchor(p, 0, 5)], 'bold');
    records = toggleStyle(a, records, [makeAnchor(p, 3, 11)], 'bold');
    expect(records.flatMap(r => r.anchors).map(x => [x.start, x.end])).toEqual([[0, 5], [5, 11]]);
    expect(styleCovered(records, [makeAnchor(p, 0, 11)], 'bold')).toBe(true);
    expect(toggleStyle(a, records, [makeAnchor(p, 0, 11)], 'bold')).toHaveLength(0);
  });
  it('supports cross-paragraph formatting and refuses stale selections', () => {
    const a = article();
    const anchors = a.paragraphs.map(p => makeAnchor(p, 0, 5));
    expect(toggleStyle(a, [], anchors, 'underline')[0].anchors).toHaveLength(2);
    expect(() => toggleStyle(a, [], [{ ...anchors[0], quote: 'wrong' }], 'underline')).toThrow('选区');
  });
});

describe('annotation backups', () => {
  it('restores legacy article-only backups and round-trips all annotation data in v2', () => {
    const a = article(); const records = [newAnnotation(a.id, 'note', [makeAnchor(a.paragraphs[0], 6, 11)], '<script>plain note text</script>')];
    const result = readBackup(JSON.parse(JSON.stringify({ version: 2, articles: [a], annotations: records })));
    expect(result.annotations).toEqual(records);
    expect(readBackup({ version: 1, articles: [a] }).annotations).toEqual([]);
  });
  it('rejects orphan, duplicate, out-of-bounds and text-mismatched annotations', () => {
    const a = article(), record = newAnnotation(a.id, 'highlight', [makeAnchor(a.paragraphs[0], 0, 5)]);
    const read = (annotations: unknown) => readBackup({ version: 2, articles: [a], annotations });
    expect(() => read([{ ...record, articleId: 'missing' }])).toThrow();
    expect(() => read([record, record])).toThrow();
    expect(() => read([{ ...record, anchors: [{ ...record.anchors[0], end: 999 }] }])).toThrow();
    expect(() => read([{ ...record, anchors: [{ ...record.anchors[0], quote: 'wrong' }] }])).toThrow();
    expect(() => read(undefined)).toThrow();
  });
});
