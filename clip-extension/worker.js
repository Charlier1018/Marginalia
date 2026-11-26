const destinationURL = 'https://marginalia.icu/';

async function waitForLoad(id) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('Marginalia 网站打开超时，请检查网络，确认 https://marginalia.icu/ 可以访问后重试。')), 20000);
    function finish(error) { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(updated); error ? reject(error) : resolve(); }
    function updated(tabId, info) { if (tabId === id && info.status === 'complete') finish(); }
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.get(id).then(tab => { if (tab.status === 'complete') finish(); }, finish);
  });
}

chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  await chrome.action.setBadgeText({ tabId: tab.id, text: '…' });
  await chrome.action.setTitle({ tabId: tab.id, title: '正在提取文章并打开 Marginalia…' });
  try {
    if (!/^https?:\/\//i.test(tab.url || '') || tab.url.startsWith(destinationURL)) throw new Error('请在正常打开的文章网页上点击剪藏。');
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract.js'] });
    const payload = result?.result;
    if (!payload || typeof payload.text !== 'string') throw new Error('文章提取失败，请刷新原网页后重试。');
    if (JSON.stringify(payload).length > 60000) throw new Error('文章超过单次导入容量，请复制内容后使用整篇粘贴，或拆分导入。');
    const destination = await chrome.tabs.create({ url: destinationURL, active: true });
    await waitForLoad(destination.id);
    await chrome.scripting.executeScript({
      target: { tabId: destination.id },
      func: data => { sessionStorage.setItem('marginalia:clip', JSON.stringify(data)); },
      args: [payload],
    });
    await chrome.tabs.reload(destination.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: '✓' });
    await chrome.action.setTitle({ tabId: tab.id, title: '文章已送入 Marginalia，请在新打开的页面检查并保存。' });
  } catch (error) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: error.message || '剪藏失败，请确认 Marginalia 网站可以访问后重试。' });
  }
});
