import { expect, it } from 'vitest';
import { articleFromSemanticPlan } from './semanticArticle';
import { articleVocabulary } from './vocabulary';
import { associateReferences, textOf, validateBackup } from './importer';
import { decorateParagraph } from './annotations';

const raw = 'They claimed the prize. 他们赢得了奖项。这里的 claim 是赢得的意思。';
const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'They claimed the prize.', translation: '他们赢得了奖项。', notes: [], vocabulary: [{ term: 'claim', expressionInText: 'claimed', explanation: '这里的 claim 是赢得的意思。' }] }], unmatched: [] };

it('uses AI vocabulary from a single mixed line without dictionary-format parsing', () => {
  const article = articleFromSemanticPlan(raw, plan);
  const vocabulary = articleVocabulary(article);
  expect(article.paragraphs).toHaveLength(1);
  expect(textOf(article.paragraphs[0].html)).toBe(plan.paragraphs[0].english);
  expect(vocabulary.annotations[0].anchors[0].quote).toBe('claimed');
  expect(vocabulary.annotations[0].note).toBe('这里的 claim 是赢得的意思。');
  const html = decorateParagraph(article.paragraphs[0], [], vocabulary.annotations);
  expect(html).toContain('查看原文词汇讲解');
  expect(article.unmatchedReference).toBe('');
  expect(article.referenceText).toBe(raw);
  expect(validateBackup({ version: 1, articles: [article] })[0].paragraphs[0].structuredVocabulary).toEqual(article.paragraphs[0].structuredVocabulary);
});

it('matches irregular expressions directly instead of guessing the lemma inflection', () => {
  const text = 'She went through a difficult week. 这次经历很辛苦，go through 在这里是经历的意思。';
  const article = articleFromSemanticPlan(text, { ...plan, paragraphs: [{ english: 'She went through a difficult week.', translation: '', notes: [], vocabulary: [{ term: 'go through', expressionInText: 'went through', explanation: '这次经历很辛苦，go through 在这里是经历的意思。' }] }] });
  expect(articleVocabulary(article).annotations[0].anchors[0].quote).toBe('went through');
});

it('preserves unclassified input and rejects invented explanations or expressions', () => {
  const input = { ...plan, paragraphs: [{ ...plan.paragraphs[0], vocabulary: [{ term: 'claim', expressionInText: 'invented', explanation: '这里的 claim 是赢得的意思。' }] }] };
  const article = articleFromSemanticPlan(raw + '\n未分类的额外提醒。', input);
  expect(articleVocabulary(article).annotations).toHaveLength(0);
  expect(article.unmatchedReference).toContain('这里的 claim 是赢得的意思。');
  expect(article.unmatchedReference).toContain('未分类的额外提醒。');
  const fabricated = articleFromSemanticPlan(raw, { ...plan, paragraphs: [{ ...plan.paragraphs[0], vocabulary: [{ ...plan.paragraphs[0].vocabulary[0], explanation: '这是AI新写的解释。' }] }] });
  expect(fabricated.paragraphs[0].structuredVocabulary).toEqual([]);
  expect(fabricated.unmatchedReference).toContain('未通过原文核对');
});

it('keeps explicit empty structured vocabulary empty and invalidates it on legacy re-association', () => {
  const article = articleFromSemanticPlan(raw, plan);
  article.paragraphs[0].structuredVocabulary = [];
  article.paragraphs[0].notes = 'claim 表示赢得。';
  expect(articleVocabulary(article).annotations).toEqual([]);
  const updated = associateReferences(article, 'They claimed the prize.\n他们赢得了奖项。\n\nclaim\nclaim 表示赢得。');
  expect(updated.paragraphs[0].structuredVocabulary).toBeUndefined();
});

it('does not accept rewritten English as original text', () => {
  expect(() => articleFromSemanticPlan(raw, { ...plan, paragraphs: [{ ...plan.paragraphs[0], english: 'They won a prize.' }] })).toThrow('无法与原始材料对应');
});

it('restores original line breaks when the model concatenates a multi-line explanation', () => {
  const explanation = '第一条释义。\n第二条释义。';
  const article = articleFromSemanticPlan('They claimed the prize.\n' + explanation, { ...plan, paragraphs: [{ english: 'They claimed the prize.', translation: '', notes: [], vocabulary: [{ term: 'claim', expressionInText: 'claimed', explanation: '第一条释义。第二条释义。' }] }] });
  expect(article.paragraphs[0].structuredVocabulary?.[0].explanation).toBe(explanation);
  expect(article.unmatchedReference).toBe('');
});
