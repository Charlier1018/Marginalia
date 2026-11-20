import { escapeHTML, prepareArticle } from './importer';
import { expressionQuote, sourceQuote, validateSemanticPlan } from './semanticImport';
import type { Article } from './model';

export function articleFromSemanticPlan(raw: string, value: unknown): Article {
  const plan = validateSemanticPlan(value);
  const spans: { start: number; end: number }[] = [];
  const issues: string[] = [];
  const take = (quote: string, field: string, start = 0) => {
    if (!quote.trim()) return '';
    const found = sourceQuote(raw, quote, start);
    if (!found) { issues.push(`${field}未通过原文核对，已留待确认。`); return ''; }
    spans.push(found);
    return found.text;
  };
  const title = take(plan.title, '标题') || '未命名文章';
  const source = take(plan.source, '来源');
  let url = take(plan.url, '来源链接');
  if (url && !/^https?:\/\//i.test(url)) { issues.push('来源链接格式无效。'); url = ''; }
  let cursor = 0;
  const paragraphs = plan.paragraphs.flatMap((p, index) => {
    const found = sourceQuote(raw, p.english, cursor);
    if (!found) { issues.push(`第 ${index + 1} 段英文未通过原文核对，已留待确认。`); return []; }
    spans.push(found);
    cursor = found.end;
    const translation = take(p.translation, `第 ${index + 1} 段译文`);
    const vocabulary = p.vocabulary.flatMap(v => {
      // Validate the expression in the English paragraph, not by guessing inflections.
      const expression = expressionQuote(found.text, v.expressionInText);
      const explanation = sourceQuote(raw, v.explanation);
      if (!expression || !explanation) { issues.push(`词条 ${v.term} 的正文位置或讲解未通过原文核对，已留待确认。`); return []; }
      spans.push(explanation);
      // An exact label immediately preceding its quoted explanation is already accounted for.
      let labelCursor = 0;
      while (labelCursor < explanation.start) {
        const label = sourceQuote(raw, v.term, labelCursor);
        if (!label || label.start >= explanation.start) break;
        if (!raw.slice(label.end, explanation.start).trim()) spans.push(label);
        labelCursor = label.end;
      }
      return [{ term: v.term.trim(), expressionInText: expression.text, explanation: explanation.text }];
    });
    return [{ english: found.text, translation, notes: p.notes.map(n => take(n, `第 ${index + 1} 段补充`)).filter(Boolean).join('\n\n'), vocabulary }];
  });
  if (!paragraphs.length) throw new Error('AI 返回的英文正文无法与原始材料对应，暂时无法预览。请重新点击“AI 整理并预览”，或使用基础整理。当前窗口的原始输入仍保留。');
  const article = prepareArticle({ title, source, url, body: paragraphs.map(p => `<p>${escapeHTML(p.english)}</p>`).join(''), reference: '' });
  article.paragraphs = article.paragraphs.map((p, i) => ({ ...p, translation: paragraphs[i].translation, notes: paragraphs[i].notes, structuredVocabulary: paragraphs[i].vocabulary }));
  // All unreferenced source text survives, including material AI forgot to mention.
  let offset = 0;
  const remaining: string[] = [];
  spans.sort((a, b) => a.start - b.start).forEach(s => {
    if (s.start > offset) remaining.push(raw.slice(offset, s.start));
    offset = Math.max(offset, s.end);
  });
  remaining.push(raw.slice(offset));
  const unassigned = remaining.filter(s => /[\p{L}\p{N}]/u.test(s)).join('\n\n');
  const reasons = plan.unmatched.filter(u => sourceQuote(raw, u.text)).map(u => `AI 待确认：${u.reason}`);
  article.unmatchedReference = [unassigned, ...issues, ...reasons].filter(Boolean).join('\n\n');
  article.referenceText = raw;
  article.importData = { method: 'deepseek', rawText: raw, contentOrigin: 'provided' };
  return article;
}
