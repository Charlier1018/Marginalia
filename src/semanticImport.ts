export interface SemanticImportPlan {
  version: 3;
  title: string;
  source: string;
  url: string;
  paragraphs: {
    english: string;
    translation: string;
    notes: string[];
    vocabulary: { term: string; expressionInText: string; explanation: string }[];
  }[];
  unmatched: { text: string; reason: string }[];
}

export function validateStructuredVocabulary(value: unknown): value is SemanticImportPlan['paragraphs'][number]['vocabulary'] {
  return Array.isArray(value) && value.every(v => v && typeof v.term === 'string' && v.term.trim() && v.term.length <= 120 && typeof v.expressionInText === 'string' && v.expressionInText.trim() && typeof v.explanation === 'string' && v.explanation.trim());
}

export function validateSemanticPlan(value: unknown): SemanticImportPlan {
  const p = value as SemanticImportPlan;
  function fail(detail: string): never {
    throw new Error(`AI 整理结果未通过检查：${detail}。请重新点击“AI 整理并预览”，或使用基础整理。当前窗口的原始输入仍保留。`);
  }
  if (!p || typeof p !== 'object' || p.version !== 3) fail('AI 没有按要求返回文章整理结果');
  for (const [key, name] of [['title', '标题'], ['source', '来源'], ['url', '来源链接']] as const) {
    if (typeof p[key] !== 'string') fail(`AI 返回的${name}字段缺失或格式错误`);
  }
  if (!Array.isArray(p.paragraphs)) fail('AI 未返回正文段落列表');
  if (!p.paragraphs.length) fail('AI 没有识别出英文正文段落');
  p.paragraphs.forEach((s, i) => {
    const paragraph = `第 ${i + 1} 段`;
    if (!s || typeof s.english !== 'string' || !s.english.trim()) fail(`${paragraph}缺少有效的英文正文`);
    if (typeof s.translation !== 'string') fail(`${paragraph}的译文字段缺失或格式错误`);
    if (!Array.isArray(s.notes) || s.notes.some(n => typeof n !== 'string')) fail(`${paragraph}的补充讲解格式错误`);
    if (!Array.isArray(s.vocabulary)) fail(`${paragraph}缺少词汇列表`);
    s.vocabulary.forEach((v, j) => {
      const word = `${paragraph}第 ${j + 1} 个词条`;
      if (!v || typeof v.term !== 'string' || !v.term.trim()) fail(`${word}缺少词条名称`);
      if (v.term.length > 120) fail(`${word}的名称过长`);
      if (typeof v.expressionInText !== 'string' || !v.expressionInText.trim()) fail(`${word}缺少正文中的实际表达`);
      if (typeof v.explanation !== 'string' || !v.explanation.trim()) fail(`${word}缺少讲解内容`);
    });
  });
  if (!Array.isArray(p.unmatched) || p.unmatched.some(u => !u || typeof u.text !== 'string' || typeof u.reason !== 'string')) fail('AI 返回的待确认内容缺失或格式错误');
  return p;
}

// Resolve source quotes with whitespace tolerance, returning the user's exact characters.
export function sourceQuote(raw: string, quote: string, start = 0): { text: string; start: number; end: number } | null {
  const target = quote.replace(/\s/gu, '');
  if (!target) return null;
  let normalized = '';
  const positions: number[] = [];
  for (let i = start; i < raw.length; i++) {
    if (/\s/u.test(raw[i])) continue;
    normalized += raw[i];
    positions.push(i);
  }
  const index = normalized.indexOf(target);
  if (index < 0) return null;
  const from = positions[index];
  const end = positions[index + target.length - 1] + 1;
  return { text: raw.slice(from, end), start: from, end };
}

export function expressionQuote(english: string, expression: string) {
  let cursor = 0;
  while (cursor < english.length) {
    const found = sourceQuote(english, expression, cursor);
    if (!found) return null;
    if (!/[\p{L}\p{N}]/u.test(english[found.start - 1] || '') && !/[\p{L}\p{N}]/u.test(english[found.end] || '')) return found;
    cursor = found.end;
  }
  return null;
}
