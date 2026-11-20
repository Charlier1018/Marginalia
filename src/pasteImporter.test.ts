import { describe, expect, it } from 'vitest';
import { preparePastedArticle } from './pasteImporter';
import { textOf, validateBackup } from './importer';
import { pasteSamples } from './pasteSamples';

describe('whole article paste', () => {
  it.each(pasteSamples)('preserves original input and English for $name', ({ text }) => {
    const a = preparePastedArticle(text);
    expect(a.title).toBe('A small change');
    expect(a.source).toBe('自编样例');
    expect(a.paragraphs.map(p => textOf(p.html))).toEqual(['Small changes can make a difference.', 'A short walk is a good start.']);
    expect(a.referenceText).toBe(text);
    expect(a.importData?.rawText).toBe(text);
    expect(validateBackup({ version: 1, articles: [a] })[0].importData).toEqual(a.importData);
  });
  it('does not generate translations for English-only input', () => {
    expect(preparePastedArticle(pasteSamples[0].text).paragraphs.every(p => !p.translation && !p.notes)).toBe(true);
  });
  it('associates explicit translations and notes, without importing example sentences as body', () => {
    const a = preparePastedArticle(pasteSamples[2].text);
    expect(a.paragraphs.map(p => p.translation)).toEqual(['小小的改变也能带来不同。', '一次短途散步就是好的开始。']);
    expect(a.paragraphs[0].notes).toContain('Example: Your help makes a difference.');
    expect(a.paragraphs[1].notes).toBe('start 在这里是名词。');
    expect(a.unmatchedReference).toBe('文末补充：试着记录自己今天的小改变。');
  });
  it('keeps uncertain material instead of guessing translation or source', () => {
    const a = preparePastedArticle('An English sentence.\n这可能是译文或评论。\nhttps://example.com');
    expect(a.title).toBe('未命名文章');
    expect(a.source).toBe('');
    expect(a.paragraphs[0].translation).toBe('');
    expect(a.unmatchedReference).toBe('这可能是译文或评论。\nhttps://example.com');
  });
  it('escapes pasted markup and rejects inputs without English', () => {
    expect(preparePastedArticle('<script>alert(1)</script>').paragraphs[0].html).not.toContain('<script>');
    expect(() => preparePastedArticle('')).toThrow('粘贴');
    expect(() => preparePastedArticle('只有中文')).toThrow('英文正文');
  });
});
