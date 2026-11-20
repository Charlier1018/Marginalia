import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleFromSemanticPlan } from '../src/semanticArticle';
import { articleVocabulary } from '../src/vocabulary';

it('records malformed JSON and checks the next real result independently', () => {
  const first = JSON.parse(readFileSync('verification/outage-live-result.json', 'utf8'));
  expect(() => JSON.parse(first.content)).toThrow();
  const second = JSON.parse(readFileSync('verification/outage-live-result-2.json', 'utf8'));
  const plan = JSON.parse(second.content);
  const article = articleFromSemanticPlan(second.text, plan);
  const entries = [...articleVocabulary(article).entries.values()].flat();
  const report = { first: { httpStatus: first.status, finishReason: first.finish, issue: 'invalid-json-missing-string-terminator-near-herd' }, second: { paragraphs: article.paragraphs.length, aiVocabulary: plan.paragraphs.flatMap((p: { vocabulary: unknown[] }) => p.vocabulary).length, sourceVerifiedVocabulary: entries.length, clickableVocabulary: entries.filter(e => e.anchors.length).length, unmatched: article.unmatchedReference, originalPreserved: article.referenceText === second.text } };
  writeFileSync('verification/outage-summary.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ first: report.first, second: { ...report.second, unmatched: report.second.unmatched.length } }));
  expect(article.paragraphs).toHaveLength(10);
  expect(report.second.originalPreserved).toBe(true);
});
