// Executed only in the active page after the user clicks the extension.
(() => {
  const visibleText = element => (element.innerText ?? element.textContent ?? '').trim();
  const candidates = ['#js_content', '#Content', 'article', 'main', '[role="main"]'];
  let root;
  let method;
  for (const selector of candidates) {
    const matches = [...document.querySelectorAll(selector)].filter(el => !el.hidden && el.getAttribute('aria-hidden') !== 'true' && getComputedStyle(el).display !== 'none' && getComputedStyle(el).visibility !== 'hidden');
    const best = matches.sort((a, b) => visibleText(b).length - visibleText(a).length)[0];
    if (best && visibleText(best).length >= 100) { root = best; method = selector; break; }
  }
  if (!root) {
    const pageText = visibleText(document.body);
    if (/环境异常|完成验证|verify you are human|checking your browser|access denied/i.test(pageText)) throw new Error('当前仍是验证或访问提示页，请在原网站正常打开文章后再剪藏。');
    throw new Error('未找到明确的文章区域。初版暂不支持这个页面；可先使用整篇粘贴。');
  }
  // Keep the complete teaching container, including definitions, examples and Chinese notes.
  // Copy visible text blocks rather than stripping down to English <p> elements.
  const excluded = 'script,style,noscript,form,button,input,textarea,select,iframe,[hidden],[aria-hidden="true"]' + (method === '#js_content' ? '' : ',nav,aside,footer');
  const clone = root.cloneNode(true);
  const originals = [root, ...root.querySelectorAll('*')];
  const copies = [clone, ...clone.querySelectorAll('*')];
  originals.forEach((el, i) => {
    const style = getComputedStyle(el);
    if (el.matches(excluded) || style.display === 'none' || style.visibility === 'hidden') { copies[i].remove(); return; }
    if (['P', 'DIV', 'SECTION', 'ARTICLE', 'LI', 'H1', 'H2', 'H3', 'BLOCKQUOTE', 'TR'].includes(el.tagName)) copies[i].append(document.createTextNode('\n\n'));
    if (el.tagName === 'BR') copies[i].replaceWith(document.createTextNode('\n'));
  });
  const text = (clone.textContent || '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length < 100) throw new Error('文章区域内容过少，可能尚未加载完整，请确认正文已显示后重试。');
  const title = document.querySelector('#activity-name')?.textContent?.trim() || document.querySelector('meta[property="og:title"]')?.content || document.querySelector('h1')?.textContent?.trim() || document.title;
  const source = document.querySelector('#js_name')?.textContent?.trim() || document.querySelector('meta[property="og:site_name"]')?.content || location.hostname;
  return { title, source, url: location.href, text, method };
})();
