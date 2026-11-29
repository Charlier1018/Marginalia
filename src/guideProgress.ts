export type GuideChapter = 'start' | 'knowledge' | 'journey' | 'backup';
export type GuideProgress = Partial<Record<GuideChapter, boolean>>;
export function guideStorageKey(userId: string) { return `marginalia:onboarding:v1:${userId}`; }
export function readGuideProgress(userId: string): GuideProgress {
  try {
    const value = JSON.parse(localStorage.getItem(guideStorageKey(userId)) || '{}');
    return value && typeof value === 'object' ? value : {};
  } catch { return {}; }
}
export function finishGuide(userId: string, chapter: GuideChapter) {
  try { localStorage.setItem(guideStorageKey(userId), JSON.stringify({ ...readGuideProgress(userId), [chapter]: true })); } catch { /* Guides remain available without preference storage. */ }
}
