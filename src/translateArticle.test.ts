import { expect, it } from 'vitest';
import { prepareArticle, validateBackup } from './importer';
import { applyTranslations } from './translateArticle';

it('fills only empty paragraphs, preserves source text and stores AI provenance through backup', () => {
  const original = prepareArticle({ title: 'Test', source: '', url: '', body: '<p>First.</p><p>Second.</p>', reference: '' });
  original.paragraphs[0].translation = '已有译文';
  const updated = applyTranslations(original, original.paragraphs.map(p => ({ id: p.id, text: 'AI 生成译文' })));
  expect(updated.paragraphs[0].translation).toBe('已有译文');
  expect(updated.paragraphs[0].translationOrigin).toBeUndefined();
  expect(updated.paragraphs[1].translationOrigin).toBe('ai');
  expect(original.paragraphs[1].translation).toBe('');
  expect(updated.paragraphs.map(p => p.html)).toEqual(original.paragraphs.map(p => p.html));
  expect(validateBackup({ version: 1, articles: [updated] })[0].paragraphs).toEqual(updated.paragraphs);
});
