const { chromium } = require('C:/Users/任齐翔/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 } });
    await page.context().addCookies([{ name: 'marginalia_welcome', value: '1', url: 'http://127.0.0.1:5173/' }]);
    await page.route('**/api/translate-selection', route => route.fulfill({ json: { translation: '这里是用于验证界面交互的模拟译文，不代表真实 AI 翻译结果。' } }));
    await page.goto('http://127.0.0.1:5173/');
    await page.getByRole('button', { name: /开始阅读/ }).click();
    await page.locator('[data-paragraph-id]').first().waitFor();
    async function select() {
      await page.locator('[data-paragraph-id]').first().evaluate(el => {
        const range = document.createRange(); range.selectNodeContents(el);
        const selection = window.getSelection(); selection.removeAllRanges(); selection.addRange(range);
        el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
      });
      await page.getByRole('button', { name: 'AI 翻译选中文本', exact: true }).click();
      await page.locator('.selection-translation-result').waitFor();
    }
    await select();
    await page.screenshot({ path: path.join(__dirname, 'selection-translation-desktop.png') });
    await page.getByRole('button', { name: '关闭 AI 翻译' }).click();
    await page.setViewportSize({ width: 390, height: 844 });
    await select();
    await page.screenshot({ path: path.join(__dirname, 'selection-translation-mobile.png') });
    const bounds = await page.locator('.selection-translation').boundingBox();
    if (bounds.x < 0 || bounds.x + bounds.width > 390 || bounds.y < 0 || bounds.y + bounds.height > 845) throw new Error('Mobile card outside viewport');
    console.log('Desktop and mobile cards rendered; API mocked; no paid calls.');
  } finally { await browser.close(); }
})();
