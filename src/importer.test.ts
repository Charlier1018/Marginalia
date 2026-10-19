import { describe, expect, it } from 'vitest';
import { associateReferences, cleanHTML, clipboardHTML, plainTextHTML, prepareArticle, textOf, validateBackup } from './importer';
import { sampleArticle } from './sample';
import type { ImportDraft } from './model';

const draft: ImportDraft = { title: 'Test reading', source: 'CNBC', url: '', body: '<p>First <strong>paragraph</strong>.<br>Next line.</p><p>Second paragraph.</p>', reference: '' };

describe('article import', () => {
  it('splits explicit line breaks into paragraphs and keeps safe inline formatting', () => {
    const article = prepareArticle({ ...draft, body: `<script>alert(1)</script>${draft.body}<img src=x onerror=alert(1)>` });
    expect(article.paragraphs).toHaveLength(3);
    expect(article.paragraphs[0].html).toContain('<strong>paragraph</strong>.');
    expect(textOf(article.paragraphs[1].html)).toBe('Next line.');
    expect(JSON.stringify(article)).not.toContain('<script>');
    expect(cleanHTML('<a href="javascript:alert(1)" onclick="alert(1)">link</a><iframe src="https://example.com"></iframe>')).toBe('<a>link</a>');
  });
  it('preserves paragraph boundaries from clipboard section and div containers', () => {
    const html = clipboardHTML('<section><section>First<br>line.</section><div><b>Second.</b></div></section>');
    expect(prepareArticle({ ...draft, body: html }).paragraphs.map(p => textOf(p.html))).toEqual(['First', 'line.', 'Second.']);
  });
  it.each(['\n', '\r\n', '\r'])('recognizes single %j line breaks without blank lines or indentation', newline => {
    const body = plainTextHTML(`First paragraph.${newline}Second paragraph.${newline}${newline}Third paragraph.`);
    const a = prepareArticle({ ...draft, body });
    expect(a.paragraphs.map(p => textOf(p.html))).toEqual(['First paragraph.', 'Second paragraph.', 'Third paragraph.']);
  });
  it('splits breaks inside nested rich text without losing bold, links or words', () => {
    const body = clipboardHTML('<section><span><strong>First<br>Second</strong><br><a href="https://example.com">Third</a></span><br><br>Fourth</section>');
    const a = prepareArticle({ ...draft, body });
    expect(a.paragraphs.map(p => textOf(p.html))).toEqual(['First', 'Second', 'Third', 'Fourth']);
    expect(a.paragraphs[0].html).toContain('<strong>First</strong>');
    expect(a.paragraphs[1].html).toContain('<strong>Second</strong>');
    expect(a.paragraphs[2].html).toContain('<a href="https://example.com">Third</a>');
  });
  it('preserves existing paragraph and list boundaries without splitting at inline formatting or HTML indentation', () => {
    const a = prepareArticle({ ...draft, body: '<p>First <strong>sentence.</strong>\nSecond sentence.</p>\n<p>Another paragraph.</p><ul><li>One<br>continued</li><li>Two</li></ul>' });
    expect(a.paragraphs).toHaveLength(3);
    expect(textOf(a.paragraphs[0].html)).toBe('First sentence.\nSecond sentence.');
    expect(a.paragraphs[2].html).toContain('<ul><li>One<br>continued</li><li>Two</li></ul>');
  });
  it.each(['<pre>First.\nSecond.</pre>', '<div style="white-space:pre-wrap"><strong>First.\nSecond.</strong></div>'])('preserves visible newlines in preformatted clipboard HTML: %s', html => {
    const a = prepareArticle({ ...draft, body: clipboardHTML(html) });
    expect(a.paragraphs.map(p => textOf(p.html))).toEqual(['First.', 'Second.']);
  });
  it('matches reference content after splitting single-line-separated original paragraphs', () => {
    const a = prepareArticle({ ...draft, body: plainTextHTML('First paragraph.\nSecond paragraph.'),
      reference: 'First paragraph.\n第一段译文\n\nSecond paragraph.\n第二段译文\n\nword\n词汇讲解' });
    expect(a.paragraphs).toHaveLength(2);
    expect(a.paragraphs.map(p => p.translation)).toEqual(['第一段译文', '第二段译文']);
    expect(a.paragraphs[1].notes).toBe('word\n词汇讲解');
  });
  it('rejects title-only or image-only articles and unsafe source links', () => {
    expect(() => prepareArticle({ ...draft, body: '<img src=x>' })).toThrow('有效正文');
    expect(() => prepareArticle({ ...draft, body: '<ul><li><br></li></ul>' })).toThrow('有效正文');
    expect(() => prepareArticle({ ...draft, title: ' ' })).toThrow('标题');
    expect(() => prepareArticle({ ...draft, url: 'javascript:alert(1)' })).toThrow('http');
  });
  it('associates repeated English blocks in order and retains unmatched reference text', () => {
    const reference = 'Heading\n\nRepeated text.\n\n第一段译文\n\nword\n释义与英文例句\n\nRepeated text.\n第二段译文\n词汇盘点\nword';
    const a = prepareArticle({ ...draft, body: '<p>Repeated text.</p><p>Repeated text.</p>', reference });
    expect(a.paragraphs[0].translation).toBe('第一段译文');
    expect(a.paragraphs[1].translation).toBe('第二段译文');
    expect(a.paragraphs[0].id).not.toBe(a.paragraphs[1].id);
    expect(a.paragraphs[0].notes).toContain('释义与英文例句');
    expect(a.unmatchedReference).toContain('Heading');
    expect(a.unmatchedReference).toContain('词汇盘点');
    expect(a.referenceText).toBe(reference);
  });
  it('includes all ten source paragraphs, ten translations and twenty-one vocabulary explanations in the sample', () => {
    expect(sampleArticle.paragraphs).toHaveLength(10);
    expect(sampleArticle.paragraphs.every(p => p.translation)).toBe(true);
    const expected = ['ditch', 'beverage', 'chain', 'acquisition', 'fountain', 'trail', 'spin something off', 'iconic', 'diner', 'rival', 'memo', 'franchisee', 'option', 'refresher', 'unveil', 'shake', 'tussle', 'unprecedented', 'poach', 'woo', 'notable'];
    const notes = sampleArticle.paragraphs.map(p => p.notes).join('\n');
    expected.forEach(word => expect(notes.split('\n')).toContain(word));
  });
  it('matches a paragraph copied across lines with typography and invisible character changes', () => {
    const a = prepareArticle({ ...draft,
      body: '<p>“The feeling was incredible,” she said — it was a dream.</p>',
      reference: '"The feeling was\nincredible," she said – it was a\u200bdream.\n\n“这种感觉妙不可言，”她说。\n这也是梦想成真的一刻。\n\ndream\ndream 表示“梦想”，英文解释为“a hope”。',
    });
    expect(a.paragraphs[0].translation).toBe('“这种感觉妙不可言，”她说。\n这也是梦想成真的一刻。');
    expect(a.paragraphs[0].notes).toContain('dream 表示');
    expect(a.unmatchedReference).toBe('');
  });
  it('recovers missing paragraph breaks from the actual Zheng sample and preserves inline formatting', () => {
    const first = 'Zheng Qinwen became the first Chinese woman to win the China Open by beating Mirra Andreeva in Beijing.';
    const second = "Zheng, who entered the tournament as a wildcard ranked number 54 in the world, saved three set points in Sunday's opener before overcoming fourth seed Andreeva 7-5 6-4.";
    const third = 'The 24-year-old fell to the floor after converting match point and treated the raucous home crowd to some karaoke following her victory speech.';
    const reference = `Karaoke-singing Zheng makes history with China Open win  From: BBC  ${first}  郑钦文在北京击败米拉·安德烈耶娃，成为首位夺冠的中国女选手。  ${second}  郑钦文以世界排名第54位的外卡身份出战，挽救了三个盘点。  tournament  tournament /ˈtʊənəmənt/表示“锦标赛”，英文解释为“a competition”。  对比：championship表示“冠军赛”。  wildcard  wild card 表示“持外卡的选手”。  ${third}  这位24岁的姑娘在兑现赛点的一刻瘫倒在地，又唱起了卡拉OK。  convert  convert 表示“转变”。  match point  match point 表示“赛点”。- 词汇盘点 -tournament、wildcard、convert`;
    const a = prepareArticle({ ...draft, body: `<p>${first} ${second.replace('tournament', '<strong>tournament</strong>')} ${third}</p>`, reference });
    expect(a.paragraphs).toHaveLength(3);
    expect(a.paragraphs.every(p => p.translation)).toBe(true);
    expect(a.paragraphs[0].notes).toBe('');
    expect(a.paragraphs[1].notes).toContain('wildcard');
    expect(a.paragraphs[1].notes).not.toContain('convert 表示');
    expect(a.paragraphs[2].notes).toContain('match point 表示');
    expect(a.paragraphs[1].html).toContain('<strong>tournament</strong>');
    expect(a.paragraphs.map(p => textOf(p.html)).join('').replace(/\s/g, '')).toBe(`${first}${second}${third}`.replace(/\s/g, ''));
    expect(a.unmatchedReference).toContain('From: BBC');
    expect(a.unmatchedReference).toContain('词汇盘点');
    expect(a.referenceText).toBe(reference);
  });
  it('combines reference sections for an existing paragraph without changing stored IDs or HTML', () => {
    const a = prepareArticle({ ...draft, body: '<p>First paragraph. Second paragraph.</p>' });
    const updated = associateReferences(a, 'First paragraph.  第一段译文。  Second paragraph.  第二段译文。');
    expect(updated.id).toBe(a.id);
    expect(updated.paragraphs[0].id).toBe(a.paragraphs[0].id);
    expect(updated.paragraphs[0].html).toBe(a.paragraphs[0].html);
    expect(updated.paragraphs[0].translation).toContain('第一段译文。');
    expect(updated.paragraphs[0].translation).toContain('第二段译文。');
    expect(a.paragraphs[0].translation).toBe('');
  });
  it('reassociates the complete KFC sample without losing any translation', () => {
    const updated = associateReferences(sampleArticle, sampleArticle.referenceText);
    expect(updated.paragraphs.map(p => p.translation)).toEqual(sampleArticle.paragraphs.map(p => p.translation));
    expect(updated.paragraphs.map(p => p.notes)).toEqual(sampleArticle.paragraphs.map(p => p.notes));
  });
  it('keeps unmatched content when English words differ rather than guessing a source', () => {
    const reference = 'A completely different paragraph.\n这是别的文章。';
    const a = prepareArticle({ ...draft, reference });
    expect(a.paragraphs.every(p => !p.translation && !p.notes)).toBe(true);
    expect(a.unmatchedReference).toBe(reference);
  });
});

describe('backup validation', () => {
  it('round-trips article IDs, paragraph IDs and reference associations', () => {
    const a = prepareArticle(draft);
    expect(validateBackup(JSON.parse(JSON.stringify({ version: 1, articles: [a] })))).toEqual([{ ...a, sample: false }]);
  });
  it('rejects corrupt records and duplicate IDs', () => {
    expect(() => validateBackup({ version: 2, articles: [] })).toThrow();
    expect(() => validateBackup({ version: 1, articles: [{ title: 'broken' }] })).toThrow();
    expect(() => validateBackup({ version: 1, articles: [sampleArticle, sampleArticle] })).toThrow();
  });
  it('cleans HTML again when restoring an external backup', () => {
    const a = prepareArticle(draft);
    a.paragraphs[0].html = '<p onclick="alert(1)">Safe</p><script>alert(1)</script>';
    expect(validateBackup({ version: 1, articles: [a] })[0].paragraphs[0].html).toBe('<p>Safe</p>');
  });
});
