export type ActivityInterval = { id: string; start: number; end: number };
export type JourneyConfig = { startedAt: number; timeZone: string; version: 1 };
export type Period = 'week' | 'month';

export function dayKey(timestamp: number, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(timestamp);
  return ['year', 'month', 'day'].map(type => parts.find(part => part.type === type)!.value).join('-');
}
export function addDays(key: string, amount: number): string {
  const date = new Date(`${key}T12:00:00Z`); date.setUTCDate(date.getUTCDate() + amount);
  return date.toISOString().slice(0, 10);
}
export function addMonths(key: string, amount: number): string {
  const date = new Date(`${key.slice(0, 7)}-01T12:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + amount);
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(Number(key.slice(8)), last));
  return date.toISOString().slice(0, 10);
}
// Find the first instant of a date in the fixed statistics zone, including DST days.
export function dayStart(key: string, zone: string): number {
  const center = Date.parse(`${key}T00:00:00Z`);
  let low = center - 36 * 3600000, high = center + 36 * 3600000;
  while (high - low > 1) { const mid = Math.floor((low + high) / 2); if (dayKey(mid, zone) < key) low = mid; else high = mid; }
  return high;
}
export function mergeIntervals(intervals: ActivityInterval[], now = Date.now()): { start: number; end: number }[] {
  const valid = intervals.filter(i => Number.isFinite(i.start) && Number.isFinite(i.end) && i.end > i.start && i.start <= now && i.end <= now).sort((a, b) => a.start - b.start);
  const merged: { start: number; end: number }[] = [];
  for (const interval of valid) {
    const last = merged[merged.length - 1];
    if (last && interval.start <= last.end) last.end = Math.max(last.end, interval.end);
    else merged.push({ start: interval.start, end: interval.end });
  }
  return merged;
}
export function duration(intervals: { start: number; end: number }[], start: number, end: number): number {
  return intervals.reduce((total, i) => total + Math.max(0, Math.min(i.end, end) - Math.max(i.start, start)), 0);
}
export function dailyTotals(intervals: ActivityInterval[], zone: string, now = Date.now()): Record<string, number> {
  const totals: Record<string, number> = {};
  for (const interval of mergeIntervals(intervals, now)) {
    let start = interval.start;
    while (start < interval.end) {
      const key = dayKey(start, zone), end = Math.min(interval.end, dayStart(addDays(key, 1), zone));
      totals[key] = (totals[key] ?? 0) + end - start; start = end;
    }
  }
  return totals;
}
export function periodStart(key: string, period: Period): string {
  if (period === 'month') return `${key.slice(0, 7)}-01`;
  const weekday = new Date(`${key}T12:00:00Z`).getUTCDay();
  return addDays(key, -((weekday + 6) % 7));
}
export function periodNext(key: string, period: Period, amount: number): string {
  return period === 'week' ? addDays(key, amount * 7) : addMonths(key, amount);
}
export function comparison(key: string, period: Period, now: number, zone: string) {
  const today = dayKey(now, zone), current = periodStart(today, period) === key;
  const next = periodNext(key, period, 1), previous = periodNext(key, period, -1);
  const end = current ? now : dayStart(next, zone);
  let previousEnd = dayStart(key, zone), unequal = false;
  if (current) {
    const target = period === 'week' ? addDays(today, -7) : addMonths(today, -1);
    unequal = period === 'month' && target.slice(8) !== today.slice(8);
    if (!unequal) {
      const time = new Intl.DateTimeFormat('en-GB', { timeZone: zone, hourCycle: 'h23', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(now);
      // Convert matching local wall time, rather than adding a fixed 24-hour duration.
      const wall = Date.parse(`${target}T${time}Z`);
      previousEnd = wall;
      for (let n = 0; n < 4; n++) {
        const parts = new Intl.DateTimeFormat('sv-SE', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit' }).format(previousEnd);
        previousEnd += wall - Date.parse(parts.replace(' ', 'T') + 'Z');
      }
    }
  }
  return { start: dayStart(key, zone), end, previousStart: dayStart(previous, zone), previousEnd, unequal, current };
}
export function formatMinutes(ms: number): string { return ms > 0 && ms < 6000 ? '<0.1' : (ms / 60000).toFixed(1); }
export function heatLevel(ms: number): number { return ms === 0 ? 0 : ms < 900000 ? 1 : ms < 1800000 ? 2 : ms < 3600000 ? 3 : 4; }
