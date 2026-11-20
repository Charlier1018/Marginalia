import { escapeHTML, prepareArticle } from './importer';
import type { Article } from './model';

// Only explicit labels are assigned automatically. Ambiguous material stays available for review.
export function preparePastedArticle(rawText: string): Article {
  if (!rawText.trim()) throw new Error('请先粘贴文章内容。');
  let title = '';
  let source = '';
  let url = '';
  let section: 'body' | 'translation' | 'notes' = 'body';
  const paragraphs: { text: string; translation: string; notes: string }[] = [];
  const unmatched: string[] = [];
  for (const original of rawText.split(/\r\n?|\n/)) {
    const line = original.trim();
    if (!line) { section = 'body'; continue; }
    const metadata = line.match(/^(标题|来源|链接|Title|Source|From|URL)\s*[:：]\s*(.+)$/i);
    if (metadata && !paragraphs.length) {
      const [, label, value] = metadata;
      if (/标题|title/i.test(label) && !title) title = value;
      else if (/来源|source|from/i.test(label) && !source) source = value;
      else if (/链接|url/i.test(label) && !url && /^https?:\/\//i.test(value)) url = value;
      else unmatched.push(original);
      continue;
    }
    if (!title && !paragraphs.length && /^#\s+/.test(line)) { title = line.replace(/^#\s+/, ''); continue; }
    const label = line.match(/^(英文原文|原文|译文|中文译文|翻译|词汇讲解|词汇|讲解|批注|注释)\s*[:：]\s*(.*)$/);
    if (label) {
      section = /原文/.test(label[1]) ? 'body' : /译文|翻译/.test(label[1]) ? 'translation' : 'notes';
      if (!label[2]) continue;
    }
    const content = label ? label[2] : original;
    const paragraph = paragraphs.at(-1);
    if (section !== 'body') {
      if (paragraph) paragraph[section] += (paragraph[section] ? '\n' : '') + content;
      else unmatched.push(original);
    } else if (/[a-zA-Z]/.test(content) && !/\p{Script=Han}/u.test(content) && !/^https?:\/\//i.test(content.trim())) {
      paragraphs.push({ text: content, translation: '', notes: '' });
    } else unmatched.push(original);
  }
  if (!paragraphs.length) throw new Error('基础规则未找到明确的英文正文。内容仍保留，可调整原文标签或切换手动导入。');
  const article = prepareArticle({ title: title || '未命名文章', source, url, body: paragraphs.map(p => `<p>${escapeHTML(p.text)}</p>`).join(''), reference: '' });
  article.paragraphs = article.paragraphs.map((p, i) => ({ ...p, translation: paragraphs[i].translation, notes: paragraphs[i].notes }));
  article.referenceText = rawText;
  article.unmatchedReference = unmatched.join('\n');
  article.importData = { method: 'paste-rules', rawText, contentOrigin: 'provided' };
  return article;
}
