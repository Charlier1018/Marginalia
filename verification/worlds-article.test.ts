import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { articleFromAIPlan } from '../src/aiImporter';
import { articleVocabulary } from '../src/vocabulary';
import { textOf } from '../src/importer';

it('verifies the user-provided Worlds article through AI conversion and vocabulary anchoring', () => {
  const input = JSON.parse(readFileSync('verification/worlds-article-result.json', 'utf8'));
  const plan = JSON.parse(readFileSync('verification/worlds-article-raw-plan.json', 'utf8'));
  const article = articleFromAIPlan(input.text, plan);
  const vocabulary = articleVocabulary(article);
  const report = {
    title: article.title, source: article.source,
    paragraphs: article.paragraphs.map(p => ({ english: textOf(p.html), translation: p.translation, notes: p.notes, vocabulary: vocabulary.entries.get(p.id)?.map(e => ({ term: e.term, anchors: e.anchors.map(a => a.quote) })) })),
    entries: [...vocabulary.entries.values()].flat().length,
    clickableEntries: [...vocabulary.entries.values()].flat().filter(e => e.anchors.length).length,
    unmatched: article.unmatchedReference,
    originalPreserved: article.referenceText === input.text,
  };
  writeFileSync('verification/worlds-article-report.json', JSON.stringify(report, null, 2));
  console.log(JSON.stringify({ paragraphs: report.paragraphs.length, entries: report.entries, clickableEntries: report.clickableEntries, unmatchedCharacters: report.unmatched.length, terms: report.paragraphs.map(p => p.vocabulary) }, null, 2));
  expect(article.paragraphs).toHaveLength(8);
  expect(report.originalPreserved).toBe(true);
  expect(report.entries).toBe(27);
  expect(report.clickableEntries).toBe(27);
  expect(article.paragraphs.map(p => textOf(p.html))).toEqual([2, 35, 51, 53, 65, 71, 85, 110].map(i => input.text.split(/\r\n?|\n/)[i]));
  expect(report.unmatched).toBe('');
});
