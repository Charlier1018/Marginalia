import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleFromSemanticPlan } from '../src/semanticArticle';
import { validateSemanticPlan } from '../src/semanticImport';
import { articleVocabulary } from '../src/vocabulary';

const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));
const norm = (s: string) => s.replace(/\s/gu, '');

it('evaluates saved mode-comparison calls without issuing any new requests', () => {
  const worlds = read('verification/worlds-article-result.json').text;
  const outage = read('verification/outage-live-result.json').text;
  const china = readFileSync('verification/link-import-probe/china-daily-extracted.txt', 'utf8');
  const samples = [
    { name: 'china-daily', text: china, expected: read('verification/link-import-probe/china-daily-ai-result.json').plan.paragraphs.slice(0, 23).map((p: { english: string }) => p.english), referenceTerms: 0 },
    { name: 'worlds', text: worlds, expected: [2, 35, 51, 53, 65, 71, 85, 110].map(i => worlds.split(/\r\n?|\n/)[i]), referenceTerms: 26 },
    { name: 'outage', text: outage, expected: JSON.parse(read('verification/outage-live-result-2.json').content).paragraphs.map((p: { english: string }) => p.english), referenceTerms: 30 },
  ];
  const report = samples.flatMap(sample => ['A-current', 'B-structure-first', 'C-structure-thinking'].map(mode => {
    const record = read(`verification/import-mode-comparison/${sample.name}-${mode}.json`);
    const result: Record<string, unknown> = { sample: sample.name, mode, status: record.status, seconds: record.seconds, usage: record.usage, finishReason: record.finishReason, referenceTerms: sample.referenceTerms };
    if (record.error) return { ...result, stage: 'request-failed', error: record.error };
    let plan;
    try { plan = JSON.parse(record.content); } catch { return { ...result, stage: 'invalid-json' }; }
    try { validateSemanticPlan(plan); } catch (e) { return { ...result, stage: 'invalid-structure', error: (e as Error).message }; }
    result.rawParagraphs = plan.paragraphs.length;
    result.matchedExpectedParagraphs = sample.expected.filter((expected: string) => plan.paragraphs.some((p: { english: string }) => norm(p.english) === norm(expected))).length;
    result.expectedParagraphs = sample.expected.length;
    result.extraParagraphs = plan.paragraphs.filter((p: { english: string }) => !sample.expected.some((e: string) => norm(e) === norm(p.english))).map((p: { english: string }) => p.english);
    result.rawVocabulary = plan.paragraphs.flatMap((p: { vocabulary: unknown[] }) => p.vocabulary).length;
    try {
      const article = articleFromSemanticPlan(sample.text, plan);
      const entries = [...articleVocabulary(article).entries.values()].flat();
      result.acceptedVocabulary = entries.length;
      result.clickableVocabulary = entries.filter(e => e.anchors.length).length;
      result.unmatchedCharacters = article.unmatchedReference.length;
      result.stage = 'checked';
    } catch (e) { result.stage = 'source-check-failed'; result.error = (e as Error).message; }
    return result;
  }));
  expect(report).toHaveLength(9);
  writeFileSync('verification/import-mode-comparison/summary.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report));
});
