import { act, StrictMode } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FALLBACK_QUOTE, fetchHitokoto, useHitokoto } from './useHitokoto';

let root: Root, host: HTMLDivElement;
const request = vi.fn();
beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.stubGlobal('fetch', request); request.mockReset();
  host = document.createElement('div'); document.body.append(host); root = createRoot(host);
});
afterEach(async () => { await act(async () => root.unmount()); host.remove(); vi.unstubAllGlobals(); });

describe('one-time Hitokoto request', () => {
  it('formats text with its source and uses the documented HTTPS endpoint', async () => {
    request.mockResolvedValue({ ok: true, json: async () => ({ hitokoto: ' 一句话。 ', from: ' 出处 ' }) });
    expect(await fetchHitokoto()).toBe('一句话。 —— 出处');
    expect(request).toHaveBeenCalledWith('https://v1.hitokoto.cn/', expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('shows only the quote when source is missing or blank', async () => {
    for (const from of [undefined, null, '', '   ']) {
      request.mockResolvedValueOnce({ ok: true, json: async () => ({ hitokoto: '一句话。', from }) });
      expect(await fetchHitokoto()).toBe('一句话。');
    }
  });
  it('falls back on HTTP errors, network failures, timeouts and invalid JSON', async () => {
    request.mockResolvedValueOnce({ ok: false }).mockRejectedValueOnce(new TypeError('offline'))
      .mockRejectedValueOnce(new DOMException('timed out', 'TimeoutError'))
      .mockResolvedValueOnce({ ok: true, json: async () => { throw new SyntaxError('invalid JSON'); } });
    for (let n = 0; n < 4; n++) expect(await fetchHitokoto()).toBe(FALLBACK_QUOTE);
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('falls back when the returned body is missing, blank or not a string', async () => {
    for (const data of [null, {}, { hitokoto: 42 }, { hitokoto: '  ' }]) {
      request.mockResolvedValueOnce({ ok: true, json: async () => data });
      expect(await fetchHitokoto()).toBe(FALLBACK_QUOTE);
    }
  });
  it('shows loading then binds literal text, with one request in StrictMode and on rerender', async () => {
    let resolve!: (value: unknown) => void;
    request.mockImplementation(() => new Promise(done => { resolve = done; }));
    function Harness() { return <p>{useHitokoto()}</p>; }
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    expect(host.textContent).toBe('加载中…'); expect(request).toHaveBeenCalledTimes(1);
    await act(async () => resolve({ ok: true, json: async () => ({ hitokoto: '<img src=x onerror=alert(1)>', from: '来源' }) }));
    expect(host.textContent).toBe('<img src=x onerror=alert(1)> —— 来源'); expect(host.querySelector('img')).toBeNull();
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('shows fallback without retrying a rejected request', async () => {
    request.mockRejectedValue(new Error('offline'));
    function Harness() { return <p>{useHitokoto()}</p>; }
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    expect(host.textContent).toBe(FALLBACK_QUOTE); expect(request).toHaveBeenCalledTimes(1);
    await act(async () => root.render(<StrictMode><Harness /></StrictMode>));
    expect(request).toHaveBeenCalledTimes(1);
  });
});
