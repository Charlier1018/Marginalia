import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleFromSemanticPlan } from '../src/semanticArticle';
import { articleVocabulary } from '../src/vocabulary';
import { validateBackup } from '../src/importer';

it('verifies saved real API outputs through source checking, vocabulary anchors and backup restore', () => {
  const results = JSON.parse(readFileSync('verification/semantic-live-results.json', 'utf8'));
  const summaries = results.map((r: { name: string; text: string; status: number; seconds: number; expectedParagraphs: number; expectedTerms: string[]; plan: unknown }) => {
    expect(r.status).toBe(200);
    const article = articleFromSemanticPlan(r.text, r.plan);
    const vocabulary = articleVocabulary(article);
    const entries = [...vocabulary.entries.values()].flat();
    expect(article.paragraphs).toHaveLength(r.expectedParagraphs);
    expect(entries.map(e => e.term)).toEqual(r.expectedTerms);
    expect(vocabulary.annotations).toHaveLength(r.expectedTerms.length);
    expect(article.referenceText).toBe(r.text);
    expect(article.unmatchedReference).toBe('');
    const restored = validateBackup({ version: 1, articles: [article] })[0];
    expect(articleVocabulary(restored).annotations).toEqual(vocabulary.annotations);
    if (!r.expectedTerms.length) expect(article.paragraphs.every(p => !p.translation)).toBe(true);
    return { name: r.name, seconds: r.seconds, paragraphs: article.paragraphs.length, terms: entries.map(e => e.term), expressions: entries.flatMap(e => e.anchors.map(a => a.quote)), sourceChecksPassed: true, unmatchedCharacters: article.unmatchedReference.length, localVocabularyRecovery: false };
  });
  writeFileSync('verification/semantic-live-summary.json', JSON.stringify(summaries, null, 2));
  console.log(JSON.stringify(summaries));
});
