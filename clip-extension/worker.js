const destinationURL = 'http://127.0.0.1:5173/';

async function waitForLoad(id) {
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => finish(new Error('本地网页打开超时，请先运行 Start-Marginalia.cmd。')), 20000);
    function finish(error) { clearTimeout(timer); chrome.tabs.onUpdated.removeListener(updated); error ? reject(error) : resolve(); }
    function updated(tabId, info) { if (tabId === id && info.status === 'complete') finish(); }
    chrome.tabs.onUpdated.addListener(updated);
    chrome.tabs.get(id).then(tab => { if (tab.status === 'complete') finish(); }, finish);
  });
}

chrome.action.onClicked.addListener(async tab => {
  if (!tab.id) return;
  await chrome.action.setBadgeText({ tabId: tab.id, text: '…' });
  try {
    if (!/^https?:\/\//i.test(tab.url || '') || tab.url.startsWith(destinationURL)) throw new Error('请在正常打开的文章网页上点击剪藏。');
    const [result] = await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract.js'] });
    const payload = result?.result;
    if (!payload || typeof payload.text !== 'string') throw new Error('文章提取失败，请刷新原网页后重试。');
    if (JSON.stringify(payload).length > 60000) throw new Error('文章超过初版单次容量，请使用整篇粘贴并分篇导入。');
    const destination = await chrome.tabs.create({ url: destinationURL, active: true });
    await waitForLoad(destination.id);
    await chrome.scripting.executeScript({
      target: { tabId: destination.id },
      func: data => { sessionStorage.setItem('marginalia:clip', JSON.stringify(data)); },
      args: [payload],
    });
    await chrome.tabs.reload(destination.id);
    await chrome.action.setBadgeText({ tabId: tab.id, text: '✓' });
    await chrome.action.setTitle({ tabId: tab.id, title: '已送到本地阅读空间，请检查内容后整理。' });
  } catch (error) {
    await chrome.action.setBadgeText({ tabId: tab.id, text: '!' });
    await chrome.action.setTitle({ tabId: tab.id, title: `${error.message || '剪藏失败'} 若本地网页未启动，请先运行 Start-Marginalia.cmd。` });
  }
});
