import type { Annotation, Article, Occurrence, Paragraph, TextAnchor } from './model';
import { makeAnchor } from './annotations';
import { textOf } from './importer';

export interface VocabularyEntry {
  id: string;
  term: string;
  explanation: string;
  originalExplanation: string;
  anchors: TextAnchor[];
}

const bareTerm = /^[a-zA-Z][a-zA-Z'’ -]{0,65}$/;
const definition = /^([a-zA-Z][a-zA-Z'’ -]{0,65}?)\s*(?=\/[^/\n]{1,90}\/|(?:\d+[）)])?\s*(?:表示|作名词|作动词|熟词僻义|常指|英文解释))/;
const normalize = (word: string) => word.toLowerCase().replace(/’/g, "'");

export function splitVocabulary(notes: string): { entries: { term: string; explanation: string }[]; remainder: string } {
  const lines = notes.replace(/\r\n?/g, '\n').split('\n');
  // Match pasted Markdown hard breaks as formatting, while retaining the original explanation text.
  const matchLine = (line: string) => line.trim().replace(/\\$/, '').trim().replace(/^\*\*(.*?)\*\*$/, '$1');
  const headings: { line: number; term: string }[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = matchLine(lines[i]);
    let next = i + 1;
    while (next < lines.length && !matchLine(lines[next])) next++;
    const nextLine = matchLine(lines[next] || '');
    const contextualDefinition = /\p{Script=Han}/u.test(nextLine) && /指|解释|表示/.test(nextLine) && normalize(nextLine).includes(normalize(line));
    if (bareTerm.test(line) && (definition.test(nextLine) || /^(?:\d+[）)]\s*)?(?:表示|作名词|作动词|英文解释)/.test(nextLine) || contextualDefinition)) {
      headings.push({ line: i, term: line }); i = next;
    } else {
      const match = definition.exec(line);
      if (match) headings.push({ line: i, term: match[1].trim() });
    }
  }
  return { entries: headings.map((h, index) => ({ term: h.term, explanation: lines.slice(h.line, headings[index + 1]?.line ?? lines.length).join('\n').trim() })),
    remainder: lines.slice(0, headings[0]?.line ?? lines.length).join('\n').trim() };
}

function forms(word: string): Set<string> {
  const base = normalize(word);
  const values = new Set([base, base + 's', base + 'es', base + 'ed', base + 'ing']);
  if (base.endsWith('e')) { values.add(base + 'd'); values.add(base.slice(0, -1) + 'ing'); }
  if (/[^aeiou]y$/.test(base)) { values.add(base.slice(0, -1) + 'ies'); values.add(base.slice(0, -1) + 'ied'); }
  const irregular: Record<string, string[]> = { spin: ['spun', 'spinning'], undergo: ['underwent', 'undergone', 'undergoing'], shake: ['shook', 'shaken'], leap: ['leapt'], reel: ['reeled'], win: ['won', 'winning'] };
  irregular[base]?.forEach(value => values.add(value));
  return values;
}

export function vocabularyAnchors(paragraph: Paragraph, term: string): TextAnchor[] {
  const text = textOf(paragraph.html);
  const tokens = [...text.matchAll(/[a-zA-Z]+(?:['’\-][a-zA-Z]+)*/g)];
  const words = term.toLowerCase().match(/[a-z]+(?:['’\-][a-z]+)*/g) || [];
  const placeholder = words.findIndex(w => ['something', 'someone', 'sb', 'sth'].includes(w));
  const targets = words.filter((_, i) => i !== placeholder).map(forms);
  if (!targets.length) return [];
  const anchors: TextAnchor[] = [];
  tokens.forEach((token, i) => {
    // A dictionary's “wild card” can appear as “wildcard” in the article.
    if (words.join(' ') === 'wild card' && forms('wildcard').has(normalize(token[0]))) {
      anchors.push(makeAnchor(paragraph, token.index!, token.index! + token[0].length)); return;
    }
    if (!targets[0].has(normalize(token[0]))) return;
    let end = i;
    for (let j = 1; j < targets.length; j++) {
      const limit = placeholder === j ? 6 : 1;
      let found = -1;
      for (let step = 1; step <= limit && end + step < tokens.length; step++) {
        const candidate = tokens[end + step];
        const gap = text.slice(tokens[end].index! + tokens[end][0].length, candidate.index!);
        if (/[.!?;\n]/.test(gap)) break;
        if (targets[j].has(normalize(candidate[0]))) { found = end + step; break; }
      }
      if (found < 0) return;
      end = found;
    }
    anchors.push(makeAnchor(paragraph, token.index!, tokens[end].index! + tokens[end][0].length));
  });
  return anchors;
}

function exactExpressionAnchors(paragraph: Paragraph, expression: string): TextAnchor[] {
  const text = textOf(paragraph.html);
  const anchors: TextAnchor[] = [];
  let cursor = 0;
  while (expression && cursor < text.length) {
    const start = text.indexOf(expression, cursor);
    if (start < 0) break;
    const end = start + expression.length;
    if (!/[a-zA-Z]/.test(text[start - 1] || '') && !/[a-zA-Z]/.test(text[end] || '')) anchors.push(makeAnchor(paragraph, start, end));
    cursor = end;
  }
  return anchors;
}

export function articleVocabulary(article: Article): { entries: Map<string, VocabularyEntry[]>; annotations: Annotation[] } {
  const entries = new Map<string, VocabularyEntry[]>(), annotations: Annotation[] = [];
  article.paragraphs.forEach(paragraph => {
    const sourceEntries = paragraph.structuredVocabulary ?? splitVocabulary(paragraph.notes).entries;
    const vocabulary = sourceEntries.map((entry, index) => ({ ...entry,
      term: paragraph.vocabularyEdits?.find(edit => edit.original === entry.explanation)?.term ?? entry.term,
      originalExplanation: entry.explanation,
      explanation: paragraph.vocabularyEdits?.find(edit => edit.original === entry.explanation)?.text ?? entry.explanation,
      id: `reference-${article.id}-${paragraph.id}-${index}`, anchors: 'expressionInText' in entry && typeof entry.expressionInText === 'string' ? exactExpressionAnchors(paragraph, entry.expressionInText) : vocabularyAnchors(paragraph, entry.term) }));
    entries.set(paragraph.id, vocabulary);
    vocabulary.filter(entry => entry.anchors.length).forEach(entry => annotations.push({ id: entry.id, articleId: article.id, kind: 'note', term: entry.term, anchors: entry.anchors, note: entry.explanation, createdAt: article.createdAt, updatedAt: article.createdAt }));
  });
  return { entries, annotations };
}

export function resolveKnowledgeSource(source: Occurrence, articles: Article[], notes: Annotation[]): Annotation | undefined {
  if (!source.reference) return notes.find(n => n.id === source.annotationId);
  const saved = source.reference.annotation;
  const article = articles.find(a => a.id === source.articleId);
  const entry = article && articleVocabulary(article).entries.get(saved.anchors[0].paragraphId)?.find(e => e.originalExplanation === source.reference!.original);
  // Keep the saved source readable even if reference content is reorganized later.
  return entry?.anchors.length ? { ...saved, id: entry.id, term: entry.term, note: entry.explanation, anchors: entry.anchors } : saved;
}
