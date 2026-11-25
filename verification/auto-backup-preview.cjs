const { chromium } = require('C:/Users/任齐翔/.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright');
const path = require('node:path');
(async () => {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', headless: true });
  try {
    const page = await browser.newPage({ viewport: { width: 1440, height: 960 } });
    await page.context().addCookies([{ name: 'marginalia_welcome', value: '1', url: 'http://127.0.0.1:5173/' }]);
    // Simulate the picker with an isolated browser-owned file; no access to personal files.
    await page.addInitScript(() => { window.showSaveFilePicker = async () => (await navigator.storage.getDirectory()).getFileHandle('backup-test.json', { create: true }); });
    await page.goto('http://127.0.0.1:5173/');
    const before = await page.locator('.main-scroll').boundingBox();
    await page.getByRole('button', { name: '本地存储与备份', exact: true }).click();
    const after = await page.locator('.main-scroll').boundingBox();
    if (before.y !== after.y || before.height !== after.height) throw new Error('Dialog shifted page');
    const dialog = page.getByRole('dialog', { name: '本地存储与备份' });
    await dialog.waitFor();
    if (await dialog.getByRole('button', { name: '导出备份', exact: true }).count() !== 1 || await dialog.getByRole('button', { name: '恢复备份', exact: true }).count() !== 1) throw new Error('Manual actions unavailable while off');
    if (await page.locator('#backup-auto-details').count()) throw new Error('Details shown while off');
    const [download] = await Promise.all([page.waitForEvent('download'), dialog.getByRole('button', { name: '导出备份', exact: true }).click()]);
    if (!download.suggestedFilename().endsWith('.json')) throw new Error('Manual export failed');
    const [chooser] = await Promise.all([page.waitForEvent('filechooser'), dialog.getByRole('button', { name: '恢复备份', exact: true }).click()]);
    await chooser.setFiles([]);
    await page.screenshot({ path: path.join(__dirname, 'backup-dialog-off.png') });
    await page.getByRole('switch', { name: '自动备份', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '备份已更新' }).waitFor();
    if (!(await page.getByRole('switch', { name: '自动备份' }).isChecked())) throw new Error('Switch not enabled');
    await page.getByRole('button', { name: '立即备份', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '备份已更新' }).waitFor();
    const read = () => page.evaluate(async () => JSON.parse(await (await (await navigator.storage.getDirectory()).getFileHandle('backup-test.json')).getFile().then(f => f.text())));
    const first = await read(); if (first.version !== 3 || !first.articles.length) throw new Error('Invalid backup');
    await page.getByRole('button', { name: '关闭备份面板' }).click();
    await page.evaluate(async () => { const { db } = await import('/src/db.ts'); const a = await db.articles.toCollection().first(); await db.articles.update(a.id, { title: 'Automatic backup verification' }); });
    await page.waitForFunction(async () => {
      const file = await (await (await navigator.storage.getDirectory()).getFileHandle('backup-test.json')).getFile();
      return JSON.parse(await file.text()).articles.some(a => a.title === 'Automatic backup verification');
    });
    await page.reload();
    await page.getByRole('button', { name: '本地存储与备份', exact: true }).click();
    await page.getByRole('status').filter({ hasText: '备份已更新' }).waitFor();
    await page.screenshot({ path: path.join(__dirname, 'backup-dialog-desktop.png') });
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: path.join(__dirname, 'backup-dialog-mobile.png') });
    await page.getByRole('switch', { name: '自动备份', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[role="switch"]').getAttribute('aria-checked') === 'false');
    if (await dialog.getByRole('button', { name: '导出备份', exact: true }).count() !== 1 || await dialog.getByRole('button', { name: '恢复备份', exact: true }).count() !== 1) throw new Error('Manual actions unavailable after disabling');
    await page.getByRole('button', { name: '关闭备份面板' }).click();
    await dialog.waitFor({ state: 'hidden' });
    await page.getByRole('button', { name: '本地存储与备份', exact: true }).click();
    await dialog.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    console.log('Verified modal does not shift page; switch, conditional details, permanent manual actions, immediate backup, file write/change/reload, desktop/mobile and close/Escape. Simulated picker + isolated OPFS; native picker not tested.');
  } finally { await browser.close(); }
})();
