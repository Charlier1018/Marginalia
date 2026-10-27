import { describe, expect, it } from 'vitest';
import { articleVocabulary, splitVocabulary, vocabularyAnchors } from './vocabulary';
import { sampleArticle } from './sample';
import { decorateParagraph, makeAnchor, newAnnotation, validAnchor } from './annotations';
import type { Paragraph } from './model';

const paragraph = (text: string): Paragraph => ({ id: 'p', html: `<p>${text}</p>`, notes: '', translation: '' });
describe('imported vocabulary entries', () => {
  it('splits sample explanations without losing definitions, examples or links', () => {
    const p = sampleArticle.paragraphs[0]; const parsed = splitVocabulary(p.notes);
    expect(parsed.entries.map(e => e.term)).toEqual(['ditch', 'beverage', 'chain']);
    expect(parsed.entries[0].explanation).toContain('She ditched her boyfriend.');
    expect(parsed.entries[0].explanation).toContain('https://mp.weixin.qq.com');
    expect(parsed.entries[1].explanation).not.toContain('chain /');
  });
  it('recognizes inline definitions, headings without phonetics and keeps unknown content', () => {
    const result = splitVocabulary('补充提醒\nfinely poised表示“形势胶着”。\n\nspot\n1） 表示“地点”。\n2）表示“排名”。');
    expect(result.entries.map(e => e.term)).toEqual(['finely poised', 'spot']);
    expect(result.remainder).toBe('补充提醒');
    expect(result.entries[1].explanation).toContain('2）表示');
    expect(splitVocabulary('这是一段没有词条格式的讲解。')).toEqual({ entries: [], remainder: '这是一段没有词条格式的讲解。' });
  });
  it('matches complete words and common inflections, not substrings', () => {
    const p = paragraph('Beverages, ditch, ditched, ditching, ditcher, trailing.');
    expect(vocabularyAnchors(p, 'beverage').map(a => a.quote)).toEqual(['Beverages']);
    expect(vocabularyAnchors(p, 'ditch').map(a => a.quote)).toEqual(['ditch', 'ditched', 'ditching']);
    expect(vocabularyAnchors(p, 'trail').map(a => a.quote)).toEqual(['trailing']);
  });
  it('matches irregular verbs, wildcard spelling, phrases and separable phrasal verbs', () => {
    const p = paragraph('Pepsi spun off KFC. It spun the business off. She underwent surgery as a wildcard.');
    expect(vocabularyAnchors(p, 'spin something off').map(a => a.quote)).toEqual(['spun off', 'spun the business off']);
    expect(vocabularyAnchors(p, 'undergo').map(a => a.quote)).toEqual(['underwent']);
    expect(vocabularyAnchors(p, 'wild card').map(a => a.quote)).toEqual(['wildcard']);
    expect(vocabularyAnchors(paragraph('finely. poised'), 'finely poised')).toHaveLength(0);
  });
  it('generates all sample entries with valid stable anchors and preserves stored article data', () => {
    const before = JSON.stringify(sampleArticle);
    const first = articleVocabulary(sampleArticle), second = articleVocabulary(sampleArticle);
    expect([...first.entries.values()].flat()).toHaveLength(21);
    expect(first.annotations).toHaveLength(21);
    expect(first.annotations).toEqual(second.annotations);
    expect(first.annotations.every(r => r.anchors.every(a => validAnchor(sampleArticle.paragraphs.find(p => p.id === a.paragraphId), a)))).toBe(true);
    expect(JSON.stringify(sampleArticle)).toBe(before);
  });
  it('keeps unmatched entries readable without creating fake anchors', () => {
    const a = { ...sampleArticle, paragraphs: [{ ...paragraph('Only original text.'), notes: 'unknown\nunknown /ʌn/ 表示“未知”。' }] };
    expect(articleVocabulary(a).entries.get('p')).toHaveLength(1);
    expect(articleVocabulary(a).annotations).toHaveLength(0);
  });
  it('renders source and personal annotations together without altering source text', () => {
    const p = { ...paragraph('A <strong>beverage</strong>.'), notes: 'beverage\nbeverage /bev/ 表示“饮料”。' };
    const source = articleVocabulary({ ...sampleArticle, paragraphs: [p] }).annotations;
    const own = newAnnotation(sampleArticle.id, 'highlight', [makeAnchor(p, 2, 10)]);
    const doc = new DOMParser().parseFromString(decorateParagraph(p, [own], source), 'text/html');
    expect(doc.body.textContent).toBe('A beverage.');
    expect(doc.querySelector('strong .reference-word.user-highlight')).not.toBeNull();
    expect(doc.querySelector('[aria-label="查看原文词汇讲解"]')).not.toBeNull();
  });
});
