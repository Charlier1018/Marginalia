import { readFileSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { escapeHTML, prepareArticle, textOf } from '../src/importer';
import { articleVocabulary } from '../src/vocabulary';

it('verifies three real prompt results without invoking AI-import recovery', () => {
  const input = JSON.parse(readFileSync('verification/worlds-article-result.json', 'utf8'));
  const lines: string[] = input.text.split(/\r\n?|\n/);
  const bodyIds = [2, 35, 51, 53, 65, 71, 85, 110];
  const summaries = [1, 2, 3].map(run => {
    const result = JSON.parse(readFileSync(`verification/prompt-v2-run-${run}.json`, 'utf8'));
    expect(result.status).toBe(200);
    const plan = result.plan;
    expect(plan.title).toBe(0);
    expect(plan.source).toBe(1);
    expect(plan.paragraphs.map((p: { english: number[] }) => p.english)).toEqual(bodyIds.map(i => [i]));
    const article = prepareArticle({ title: lines[0], source: lines[1], url: '', body: bodyIds.map(i => `<p>${escapeHTML(lines[i])}</p>`).join(''), reference: '' });
    article.paragraphs = article.paragraphs.map((p, index) => {
      const classified = plan.paragraphs[index];
      expect(classified.translation).toEqual([bodyIds[index] + 1]);
      const end = bodyIds[index + 1] ?? lines.length;
      const expectedNotes = lines.map((_, i) => i).filter(i => i > bodyIds[index] + 1 && i < end && lines[i].trim());
      expect(classified.notes).toEqual(expectedNotes);
      return { ...p, translation: classified.translation.map((id: number) => lines[id]).join('\n'), notes: classified.notes.map((id: number) => lines[id]).join('\n') };
    });
    const vocabulary = articleVocabulary(article);
    const entries = [...vocabulary.entries.values()].flat();
    expect(entries).toHaveLength(27);
    expect(entries.filter(e => e.anchors.length)).toHaveLength(27);
    expect(article.paragraphs.map(p => textOf(p.html))).toEqual(bodyIds.map(i => lines[i]));
    return { run, seconds: result.seconds, paragraphs: 8, translationParagraphs: 8, expectedNoteLines: 81, aiNoteLines: result.rawNotes, vocabularyEntries: entries.length, clickableVocabularyEntries: entries.filter(e => e.anchors.length).length, recoveredByLocalRules: 0 };
  });
  writeFileSync('verification/prompt-v2-summary.json', JSON.stringify(summaries, null, 2));
  console.log(JSON.stringify(summaries));
});
