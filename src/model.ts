export interface Paragraph {
  id: string;
  html: string;
  translation: string;
  notes: string;
  vocabularyEdits?: { original: string; text: string }[];
}

export interface Article {
  id: string;
  title: string;
  source: string;
  url: string;
  createdAt: string;
  paragraphs: Paragraph[];
  referenceText: string;
  unmatchedReference: string;
  sample?: boolean;
}

export interface ImportDraft {
  title: string;
  source: string;
  url: string;
  body: string;
  reference: string;
}

export type MarkKind = 'bold' | 'underline' | 'highlight' | 'note';

export interface TextAnchor {
  paragraphId: string;
  start: number;
  end: number;
  quote: string;
  prefix: string;
  suffix: string;
}

export interface Annotation {
  id: string;
  articleId: string;
  kind: MarkKind;
  anchors: TextAnchor[];
  note: string;
  createdAt: string;
  updatedAt: string;
}

export interface KnowledgeEntry {
  id: string;
  expression: string;
  meaning: string;
  familiarity: 'unfamiliar' | 'familiar' | 'mastered';
  createdAt: string;
  updatedAt: string;
}

export interface Occurrence {
  id: string;
  entryId: string;
  annotationId: string;
  articleId: string;
  createdAt: string;
  reference?: { original: string; annotation: Annotation };
}
