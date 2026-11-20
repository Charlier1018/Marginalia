const { chromium } = require('C:/Users/任齐翔/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true, colorScheme: 'light' });
    await page.goto('http://127.0.0.1:5173/');
    await page.locator('#welcome-enter').waitFor({ state: 'visible' });
    await page.evaluate(() => document.fonts.ready);
    await page.screenshot({ path: path.join(__dirname, 'mobile-welcome.png') });
    await page.locator('#welcome-enter').click();
    await page.locator('#welcome-screen').waitFor({ state: 'hidden' });
    await page.screenshot({ path: path.join(__dirname, 'mobile-home.png'), fullPage: true });
    console.log(JSON.stringify(await page.evaluate(() => ({ viewport: innerWidth, contentWidth: document.documentElement.scrollWidth, title: document.title }))));
  } finally { await browser.close(); }
})();
