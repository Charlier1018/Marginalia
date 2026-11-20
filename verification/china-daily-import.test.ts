import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { JSDOM } from 'jsdom';
import { articleFromSemanticPlan } from '../src/semanticArticle';
import { textOf, validateBackup } from '../src/importer';
import { articleVocabulary } from '../src/vocabulary';

it('imports the actual China Daily extraction with empty translations and vocabulary', () => {
  const r = JSON.parse(readFileSync('verification/link-import-probe/china-daily-ai-result.json', 'utf8'));
  expect(r.status).toBe(200);
  const article = articleFromSemanticPlan(r.text, r.plan);
  const english = article.paragraphs.map(p => textOf(p.html));
  const dom = new JSDOM(readFileSync('verification/link-import-probe/link-2.html', 'utf8'));
  const source = [...dom.window.document.querySelectorAll('#Content p')].map(p => p.textContent?.trim()).filter(Boolean) as string[];
  dom.window.close();
  expect(source).toHaveLength(26);
  expect(english.slice(0, 23)).toEqual(source.slice(0, 23));
  expect(article.paragraphs.every(p => p.translation === '' && p.notes === '' && !p.structuredVocabulary?.length)).toBe(true);
  expect(articleVocabulary(article).annotations).toHaveLength(0);
  expect(validateBackup({ version: 1, articles: [article] })[0].paragraphs).toEqual(article.paragraphs);
  const summary = { title: article.title, seconds: r.seconds, paragraphs: article.paragraphs.length, substantiveParagraphsPreserved: 23, translations: 0, vocabulary: 0, extraParagraphs: english.slice(23), unmatched: article.unmatchedReference, originalPreserved: article.referenceText === r.text };
  writeFileSync('verification/link-import-probe/china-daily-import-summary.json', JSON.stringify(summary, null, 2));
  console.log(JSON.stringify(summary));
});
