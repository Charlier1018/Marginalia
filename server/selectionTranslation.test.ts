// @vitest-environment node
import { expect, it, vi } from 'vitest';
import { selectionInput, translateSelection } from './selectionTranslation';
const input = { title: 'Match', text: 'They swept T1.', context: 'BLG reached the finals. They swept T1.' };
const completion = (content: string, finish_reason = 'stop') => new Response(JSON.stringify({ choices: [{ finish_reason, message: { content } }] }));
it('sends selected text separately from context with structured output and thinking disabled', async () => {
  const request = vi.fn().mockResolvedValue(completion('{"translation":"他们横扫了 T1。"}'));
  expect(await translateSelection(selectionInput(input), 'test', undefined, request)).toBe('他们横扫了 T1。');
  const body = JSON.parse(request.mock.calls[0][1].body);
  expect(JSON.parse(body.messages[1].content)).toEqual(input);
  expect(body.messages[0].content).toContain('只翻译text');
  expect(body.thinking.type).toBe('disabled');
});
it.each([null, { ...input, text: '' }, { ...input, text: 'a'.repeat(6001) }, { ...input, context: 'a'.repeat(24001) }])('rejects invalid or oversized material', value => {
  expect(() => selectionInput(value)).toThrow();
});
it.each([completion('{}'), completion('not json'), completion('{"translation":"partial"}', 'length')])('rejects empty, malformed or incomplete results', async response => {
  await expect(translateSelection(input, 'test', undefined, vi.fn().mockResolvedValue(response))).rejects.toThrow();
});
