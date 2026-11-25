const { chromium } = require('C:/Users/任齐翔/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage();
    await page.context().addCookies([{ name: 'marginalia_welcome', value: '1', url: 'http://127.0.0.1:5173/' }]);
    for (const [label, width, height] of [['desktop', 1440, 960], ['mobile', 390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.goto('http://127.0.0.1:5173/');
      await page.getByRole('button', { name: /开始阅读|继续阅读/ }).click();
      await page.locator('.article-appendix').scrollIntoViewIfNeeded();
      if (await page.locator('.article-appendix details').count()) throw new Error('Appendix still rendered');
      if (await page.locator('.topbar').innerText().then(t => t.includes('仅保存在此浏览器'))) throw new Error('Storage hint remains');
      await page.screenshot({ path: path.join(__dirname, `copy-cleanup-reader-${label}.png`) });
      await page.getByRole('button', { name: '知识库', exact: true }).click();
      await page.locator('.kb-hero').waitFor();
      if ((await page.locator('.kb-hero').innerText()).includes('听过簌簌')) throw new Error('Knowledge copy remains');
      await page.screenshot({ path: path.join(__dirname, `copy-cleanup-knowledge-${label}.png`) });
      await page.getByRole('button', { name: '学习历程', exact: true }).click();
      await page.locator('.lj-trend').scrollIntoViewIfNeeded();
      if ((await page.locator('.lj-trend').innerText()).includes('按日查看有效学习时长')) throw new Error('Trend copy remains');
      await page.screenshot({ path: path.join(__dirname, `copy-cleanup-journey-${label}.png`) });
      const overflow = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
      if (overflow) throw new Error(`${label} horizontal overflow`);
    }
    console.log('Verified four requested removals and three page layouts at desktop/mobile widths; no AI calls.');
  } finally { await browser.close(); }
})();
