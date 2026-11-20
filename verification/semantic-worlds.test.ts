import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleFromSemanticPlan } from '../src/semanticArticle';
import { articleVocabulary } from '../src/vocabulary';
import { textOf } from '../src/importer';

it('checks the complete authorized article using the semantic plan without vocabulary recovery', () => {
  const r = JSON.parse(readFileSync('verification/semantic-worlds-live.json', 'utf8'));
  const article = articleFromSemanticPlan(r.text, r.plan);
  const vocabulary = [...articleVocabulary(article).entries.values()].flat();
  const report = { seconds: r.seconds, paragraphs: article.paragraphs.length, aiTerms: r.plan.paragraphs.flatMap((p: { vocabulary: unknown[] }) => p.vocabulary).length, acceptedTerms: vocabulary.length, clickableTerms: vocabulary.filter(e => e.anchors.length).length, terms: vocabulary.map(e => ({ term: e.term, expressions: e.anchors.map(a => a.quote) })), unmatched: article.unmatchedReference, originalPreserved: article.referenceText === r.text, localVocabularyRecovery: false };
  writeFileSync('verification/semantic-worlds-summary.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ ...report, unmatched: report.unmatched.length }));
  expect(article.paragraphs).toHaveLength(8);
  expect(article.paragraphs.map(p => textOf(p.html))).toEqual([2, 35, 51, 53, 65, 71, 85, 110].map(i => r.text.split(/\r\n?|\n/)[i]));
  expect(report.acceptedTerms).toBe(report.aiTerms);
  expect(report.clickableTerms).toBe(report.aiTerms);
  expect(report.originalPreserved).toBe(true);
  expect(report.unmatched).toBe('');
  expect(vocabulary.find(e => e.term === 'bounce back')?.explanation).toContain('bounce /');
});
