import { afterEach, describe, expect, it, vi } from 'vitest';
import { articleFromAIPlan, prepareAIArticle } from './aiImporter';
import { textOf, validateBackup } from './importer';
import { articleVocabulary } from './vocabulary';
import { aiVocabularyFixture } from './aiVocabularyFixture';

const raw = '标题：Test\n来源：自编\n原文：First sentence.\n译文：已有译文。\n讲解：已有讲解。\nAnother sentence.\n未归段的评论\nhttps://example.com';
const plan = { title: 0, source: 1, url: 7, paragraphs: [{ english: [2], translation: [3], notes: [4] }, { english: [5], translation: [], notes: [] }] };
afterEach(() => vi.unstubAllGlobals());

it('accepts streamed status lines and the complete plan without changing the source', async () => {
  const body = JSON.stringify({ status: 'processing' }) + '\n' + JSON.stringify({ plan }) + '\n';
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } })));
  const article = await prepareAIArticle(raw, new AbortController().signal);
  expect(article.referenceText).toBe(raw);
  expect(article.paragraphs).toHaveLength(2);
});

it.each([
  ['{"status":"processing"}\n', '连接中断'],
  ['{"status":"processing"}\n{"error":"DeepSeek 余额不足"}\n', '余额不足'],
  ['{"status":"processing"}\nnot json\n', '数据不完整'],
])('reports interrupted or failed streams: %s', async (body, message) => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response(body, { headers: { 'Content-Type': 'application/x-ndjson' } })));
  await expect(prepareAIArticle(raw, new AbortController().signal)).rejects.toThrow(message);
});

it('explains network failure without automatically issuing another paid request', async () => {
  const request = vi.fn().mockRejectedValue(new TypeError('Failed to fetch'));
  vi.stubGlobal('fetch', request);
  await expect(prepareAIArticle(raw, new AbortController().signal)).rejects.toThrow('原始材料仍保留');
  expect(request).toHaveBeenCalledTimes(1);
});
describe('AI line classification', () => {
  it('recovers clearly formatted vocabulary when AI leaves an entire notes block unassigned', () => {
    const article = articleFromAIPlan(aiVocabularyFixture, { title: null, source: null, url: null, paragraphs: [{ english: [0], translation: [1], notes: [] }] });
    expect(articleVocabulary(article).annotations).toHaveLength(5);
    expect(article.unmatchedReference).toBe('');
    expect(article.referenceText).toBe(aiVocabularyFixture);
  });
  it('turns AI-classified vocabulary headings into clickable source annotations, including pasted hard breaks', () => {
    const classified = { title: null, source: null, url: null, paragraphs: [{ english: [0], translation: [1], notes: [3, 5, 7, 9, 11, 13, 14, 16, 18, 19, 21, 23] }] };
    for (const text of [aiVocabularyFixture, aiVocabularyFixture.split('\n').map(line => line + '\\').join('\n')]) {
      const article = articleFromAIPlan(text, classified);
      const vocabulary = articleVocabulary(article);
      expect([...vocabulary.entries.values()].flat().map(e => e.term)).toEqual(['Grim Reaper', 'quarterfinal', 'knock out', 'defending champion', 'semifinal']);
      expect(vocabulary.annotations).toHaveLength(5);
      expect(article.referenceText).toBe(text);
    }
  });
  it('retrieves source text without rewriting, and retains omitted lines and raw material in backups', () => {
    const a = articleFromAIPlan(raw, plan);
    expect(a.title).toBe('Test');
    expect(a.paragraphs.map(p => textOf(p.html))).toEqual(['First sentence.', 'Another sentence.']);
    expect(a.paragraphs[0].translation).toBe('已有译文。');
    expect(a.paragraphs[0].notes).toBe('已有讲解。');
    expect(a.paragraphs[1].translation).toBe('');
    expect(a.url).toBe('https://example.com');
    expect(a.unmatchedReference).toBe('未归段的评论');
    expect(validateBackup({ version: 1, articles: [a] })[0].importData).toEqual({ method: 'deepseek', rawText: raw, contentOrigin: 'provided' });
  });
  it('keeps unselected English visible for review rather than silently dropping it', () => {
    const a = articleFromAIPlan(raw, { ...plan, paragraphs: [plan.paragraphs[0]] });
    expect(a.unmatchedReference).toContain('Another sentence.');
  });
  it.each([
    { ...plan, title: 99 },
    { ...plan, paragraphs: [{ english: [2], translation: [2], notes: [] }] },
    { ...plan, paragraphs: [{ english: [5, 2], translation: [], notes: [] }] },
    { ...plan, paragraphs: [] },
    { ...plan, paragraphs: [{ english: [-1], translation: [], notes: [] }] },
  ])('rejects invalid or duplicate references: %j', value => {
    expect(() => articleFromAIPlan(raw, value)).toThrow('归段无效');
  });
  it('escapes markup and preserves unsafe URL lines as unmatched text', () => {
    const a = articleFromAIPlan('A <script>word</script>.\njavascript:alert(1)', { title: null, source: null, url: 1, paragraphs: [{ english: [0], translation: [], notes: [] }] });
    expect(a.paragraphs[0].html).not.toContain('<script>');
    expect(a.url).toBe('');
    expect(a.unmatchedReference).toContain('javascript:alert(1)');
  });
  it('passes only text to the local server and reports setup failures', async () => {
    const request = vi.fn().mockResolvedValue(new Response(JSON.stringify({ error: '尚未配置 DeepSeek 密钥' }), { status: 503, headers: { 'Content-Type': 'application/json' } }));
    vi.stubGlobal('fetch', request);
    await expect(prepareAIArticle(raw, new AbortController().signal)).rejects.toThrow('尚未配置');
    expect(request.mock.calls[0][0]).toBe('/api/import-article');
    expect(JSON.parse(request.mock.calls[0][1].body)).toEqual({ text: raw });
  });
});
