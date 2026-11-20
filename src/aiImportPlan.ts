export interface ImportPlan {
  title: number | null;
  source: number | null;
  url: number | null;
  paragraphs: { english: number[]; translation: number[]; notes: number[] }[];
}

export const MAX_IMPORT_LENGTH = 60_000;
export const materialLines = (text: string) => text.split(/\r\n?|\n/);

// AI selects source lines; it never supplies replacement article text.
export function validateImportPlan(value: unknown, rawText: string): ImportPlan {
  const fail = () => { throw new Error('AI 整理结果格式或归段无效，请重试或使用基础规则整理。'); };
  if (!value || typeof value !== 'object') return fail();
  const plan = value as ImportPlan;
  const lines = materialLines(rawText);
  const used = new Set<number>();
  function line(id: unknown): number {
    if (typeof id !== 'number' || !Number.isInteger(id) || id < 0 || id >= lines.length || !lines[id].trim() || used.has(id)) return fail();
    used.add(id);
    return id;
  }
  const metadata = (id: unknown) => id === null ? null : line(id);
  const title = metadata(plan.title);
  const source = metadata(plan.source);
  const url = metadata(plan.url);
  if (!Array.isArray(plan.paragraphs) || !plan.paragraphs.length) return fail();
  let previousEnglish = -1;
  const paragraphs = plan.paragraphs.map(p => {
    if (!p || !Array.isArray(p.english) || !p.english.length || !Array.isArray(p.translation) || !Array.isArray(p.notes)) return fail();
    const english = p.english.map(line);
    for (const id of english) {
      if (id <= previousEnglish || !/[a-zA-Z]/.test(lines[id])) return fail();
      previousEnglish = id;
    }
    const translation = p.translation.map(line);
    const notes = p.notes.map(line);
    if (translation.some((id, i) => i > 0 && id <= translation[i - 1]) || notes.some((id, i) => i > 0 && id <= notes[i - 1])) return fail();
    return { english, translation, notes };
  });
  return { title, source, url, paragraphs };
}
