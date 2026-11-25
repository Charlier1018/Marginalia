const { chromium } = require('C:/Users/任齐翔/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    const requests = [];
    await page.route('**/api/assistant-chat', route => {
      requests.push(route.request().postDataJSON());
      return route.fulfill({ contentType: 'application/x-ndjson', body: '{"delta":"这是浏览器交互验证用的模拟回答，依据第1段。"}\n{"done":true}\n' });
    });
    await page.context().addCookies([{ name: 'marginalia_welcome', value: '1', url: 'http://127.0.0.1:5173/' }]);
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('button', { name: /开始阅读/ }).click();
    await page.getByRole('button', { name: '打开阅读助手', exact: true }).click();
    await page.getByRole('button', { name: '梳理文章的主要观点', exact: true }).click();
    if (await page.getByRole('textbox', { name: '向阅读助手提问' }).inputValue() !== '梳理文章的主要观点') throw new Error('Prompt not inserted');
    await page.getByRole('button', { name: '发送问题', exact: true }).click();
    await page.getByText('这是浏览器交互验证用的模拟回答，依据第1段。', { exact: true }).waitFor();
    await page.screenshot({ path: path.join(__dirname, 'assistant-chat-desktop.png') });
    await page.getByRole('textbox', { name: '向阅读助手提问' }).fill('可以再解释一下吗？');
    await page.getByRole('button', { name: '发送问题', exact: true }).click();
    await page.locator('.assistant-answer[aria-busy="false"]').nth(1).waitFor();
    if (requests[1].history[0].answer !== '这是浏览器交互验证用的模拟回答，依据第1段。') throw new Error('Follow-up history missing');
    await page.getByRole('button', { name: '关闭阅读助手', exact: true }).click();
    await page.locator('[data-paragraph-id]').first().scrollIntoViewIfNeeded();
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.locator('[data-paragraph-id]').first().evaluate(el => {
      const range = document.createRange(); range.selectNodeContents(el);
      const s = window.getSelection(); s.removeAllRanges(); s.addRange(range);
      el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    });
    await page.getByRole('button', { name: '引用选区问阅读助手', exact: true }).click();
    await page.locator('.assistant-quote').waitFor();
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(__dirname, 'assistant-chat-mobile.png') });
    const b = await page.locator('.assistant-panel').boundingBox();
    if (b.x < 0 || b.x + b.width > 390 || b.y < 0 || b.y + b.height > 844) throw new Error('Mobile panel outside viewport');
    await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
    await page.screenshot({ path: path.join(__dirname, 'assistant-chat-dark.png') });
    await page.getByRole('button', { name: '移除引用原文', exact: true }).click();
    if (await page.locator('.assistant-quote').count()) throw new Error('Quote not removed');
    await page.getByRole('textbox', { name: '向阅读助手提问' }).press('Escape');
    if (await page.locator('.assistant-panel').count()) throw new Error('Panel not closed');
    if (requests.length !== 2) throw new Error('Unexpected request count');
    console.log('Verified: launcher, two mocked chat turns with history, selection quote/removal, Escape, mobile bounds, dark rendering; no real API calls.');
  } finally { await browser.close(); }
})();
