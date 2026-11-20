import { expect, it } from 'vitest';
import { validateSemanticPlan } from './semanticImport';

const plan = { version: 3, title: '', source: '', url: '', paragraphs: [{ english: 'Example.', translation: '', notes: [], vocabulary: [] }], unmatched: [] };

it('accepts absent optional content represented by empty text or lists', () => {
  expect(validateSemanticPlan(plan)).toEqual(plan);
});

it.each([
  [{ ...plan, source: null }, '来源字段'],
  [{ ...plan, paragraphs: [] }, '没有识别出英文正文'],
  [{ ...plan, paragraphs: [{ ...plan.paragraphs[0], vocabulary: null }] }, '第 1 段缺少词汇列表'],
  [{ ...plan, paragraphs: [{ ...plan.paragraphs[0], vocabulary: [{ term: 'word', expressionInText: '', explanation: '解释' }] }] }, '第 1 段第 1 个词条缺少正文中的实际表达'],
  [{ ...plan, unmatched: undefined }, '待确认内容'],
])('reports a specific location and a recovery action', (input, detail) => {
  expect(() => validateSemanticPlan(input)).toThrow(String(detail));
  expect(() => validateSemanticPlan(input)).toThrow('原始输入仍保留');
  expect(() => validateSemanticPlan(input)).toThrow('基础整理');
});
