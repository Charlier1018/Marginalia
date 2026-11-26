import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { expect, it, vi } from 'vitest';
import { CLIP_STORAGE_KEY, consumeClip } from './clipImport';

const script = readFileSync('clip-extension/extract.js', 'utf8');
function extract(html: string, url = 'https://example.com/article') {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return runInNewContext(script, { document: doc, location: new URL(url), getComputedStyle: window.getComputedStyle.bind(window) });
}

it('preserves English, translation and vocabulary in the WeChat teaching container', () => {
  const text = 'An original paragraph about a small garden and the people who share it. '.repeat(3);
  const result = extract(`<h1 id="activity-name">精读标题</h1><span id="js_name">测试公众号</span><section id="js_content"><p>${text}</p><section>这是已有中文译文。</section><p>garden</p><p>这里说的是花园。</p><p hidden>不应读取的隐藏内容</p><script>secret()</script></section>`);
  expect(result.title).toBe('精读标题');
  expect(result.source).toBe('测试公众号');
  expect(result.text).toContain('这是已有中文译文。');
  expect(result.text).toContain('garden\n\n这里说的是花园。');
  expect(result.text).not.toContain('隐藏内容');
  expect(result.text).not.toContain('secret');
  expect(result.method).toBe('#js_content');
});

it('uses only the article region and rejects challenge pages or pages without an article', () => {
  const result = extract('<nav>导航</nav><article><p>' + 'A complete visible article. '.repeat(8) + '</p><aside>广告推荐</aside></article><footer>站点页脚</footer>');
  expect(result.text).not.toMatch(/导航|广告推荐|站点页脚/);
  expect(() => extract('<body>环境异常，完成验证后即可继续访问。</body>')).toThrow('验证或访问提示页');
  expect(() => extract('<body>没有明确文章</body>')).toThrow('未找到明确的文章区域');
});

it('extracts the saved China Daily content without pulling site navigation', () => {
  const result = extract(readFileSync('verification/link-import-probe/link-2.html', 'utf8'), 'https://www.chinadaily.com.cn/a/202611/13/WS6af66345e4b03ebf8519c282.html');
  expect(result.method).toBe('#Content');
  expect(result.text).toContain('The selected works');
  expect(result.text).toContain('The pursuit of the common good');
  expect(result.text).not.toContain('HOMECHINA');
});

it('consumes a bounded plain-text payload once, without saving an article or making an API request', () => {
  const storage = { getItem: vi.fn().mockReturnValue(JSON.stringify({ title: 'Title', source: 'Source', url: 'https://example.com/article', text: 'English text.' })), removeItem: vi.fn() };
  expect(consumeClip(storage)).toBe('标题：Title\n来源：Source\n链接：https://example.com/article\n\nEnglish text.');
  expect(storage.removeItem).toHaveBeenCalledWith(CLIP_STORAGE_KEY);
  expect(() => consumeClip({ getItem: () => '{bad', removeItem: vi.fn() })).toThrow('格式损坏');
  expect(() => consumeClip({ getItem: () => JSON.stringify({ title: '', source: '', url: 'javascript:alert(1)', text: 'text' }), removeItem: vi.fn() })).toThrow('无效');
});

it('delivers the clip to the HTTPS website with mocked Chrome APIs', async () => {
  let clicked: ((tab: { id: number; url: string }) => Promise<void>) | undefined;
  const payload = { title: 'Test', source: 'Example', url: 'https://example.com/article', text: 'Visible article. '.repeat(10) };
  const chrome = {
    action: { onClicked: { addListener: (handler: typeof clicked) => { clicked = handler; } }, setBadgeText: vi.fn(), setTitle: vi.fn() },
    scripting: { executeScript: vi.fn().mockResolvedValueOnce([{ result: payload }]).mockResolvedValueOnce([]) },
    tabs: { create: vi.fn().mockResolvedValue({ id: 9 }), get: vi.fn().mockResolvedValue({ status: 'complete' }), reload: vi.fn(), onUpdated: { addListener: vi.fn(), removeListener: vi.fn() } },
  };
  runInNewContext(readFileSync('clip-extension/worker.js', 'utf8'), { chrome, setTimeout, clearTimeout });
  await clicked!({ id: 1, url: payload.url });
  expect(chrome.tabs.create).toHaveBeenCalledWith({ url: 'https://marginalia.icu/', active: true });
  expect(chrome.scripting.executeScript.mock.calls[0][0].files).toEqual(['extract.js']);
  expect(chrome.scripting.executeScript.mock.calls[1][0].args).toEqual([payload]);
  expect(chrome.tabs.reload).toHaveBeenCalledWith(9);
  expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 1, text: '✓' });
  const manifest = JSON.parse(readFileSync('clip-extension/manifest.json', 'utf8'));
  expect(manifest.host_permissions).toEqual(['https://marginalia.icu/*']);
  expect(manifest.permissions).toEqual(['activeTab', 'scripting']);
  chrome.tabs.create.mockClear();
  chrome.scripting.executeScript.mockClear();
  await clicked!({ id: 2, url: 'https://marginalia.icu/#/library' });
  expect(chrome.tabs.create).not.toHaveBeenCalled();
  expect(chrome.scripting.executeScript).not.toHaveBeenCalled();
  expect(chrome.action.setBadgeText).toHaveBeenLastCalledWith({ tabId: 2, text: '!' });
});
