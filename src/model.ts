export interface Paragraph {
  id: string;
  html: string;
  translation: string;
  notes: string;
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
