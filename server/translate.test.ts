// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { translateMissing, translationInput } from './translate';

const input = { title: 'Test', paragraphs: [{ id: 'one', english: 'First.', translation: '已有译文' }, { id: 'two', english: 'Second.', translation: '' }] };
const response = (translations: unknown) => new Response(JSON.stringify({ choices: [{ finish_reason: 'stop', message: { content: JSON.stringify({ translations }) } }] }));
it('returns only missing translations and uses the existing article as context', async () => {
  const request = vi.fn().mockResolvedValue(response([{ id: 'two', text: '第二段。' }]));
  expect(await translateMissing(input, 'test-key', undefined, request)).toEqual([{ id: 'two', text: '第二段。' }]);
  expect(JSON.parse(request.mock.calls[0][1].body).messages[1].content).toContain('已有译文');
});
it.each([[], [{ id: 'one', text: '不能覆盖' }], [{ id: 'two', text: '' }]])('rejects partial or misassigned translations', async values => {
  await expect(translateMissing(input, 'test-key', undefined, vi.fn().mockResolvedValue(response(values)))).rejects.toThrow('完整对应');
});
it('rejects invalid input and skips calls when translations already exist', async () => {
  expect(() => translationInput({ ...input, paragraphs: [input.paragraphs[0], input.paragraphs[0]] })).toThrow();
  const request = vi.fn();
  expect(await translateMissing({ title: 'Test', paragraphs: [input.paragraphs[0]] }, 'test-key', undefined, request)).toEqual([]);
  expect(request).not.toHaveBeenCalled();
});
