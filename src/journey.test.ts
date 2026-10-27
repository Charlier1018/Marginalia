import { describe, expect, it } from 'vitest';
import { addMonths, comparison, dailyTotals, dayStart, duration, formatMinutes, heatLevel, mergeIntervals } from './journey';

const zone = 'Asia/Shanghai';
const interval = (start: string, end: string, id = start) => ({ id, start: Date.parse(start), end: Date.parse(end) });
describe('learning journey statistics', () => {
  it('unions overlapping and duplicate intervals, including across windows', () => {
    const a = interval('2026-10-21T10:00:00+08:00', '2026-10-21T10:10:00+08:00');
    const b = interval('2026-10-21T10:05:00+08:00', '2026-10-21T10:15:00+08:00');
    expect(duration(mergeIntervals([a, b, a], Infinity), 0, Infinity)).toBe(15 * 60000);
  });
  it('splits midnight into separate days without losing time', () => {
    expect(dailyTotals([interval('2026-10-20T23:58:00+08:00', '2026-10-21T00:03:00+08:00')], zone, Infinity)).toEqual({ '2026-10-20': 120000, '2026-10-21': 180000 });
  });
  it('respects DST day lengths', () => {
    expect(dayStart('2026-03-09', 'America/New_York') - dayStart('2026-03-08', 'America/New_York')).toBe(23 * 3600000);
    expect(dayStart('2026-11-02', 'America/New_York') - dayStart('2026-11-01', 'America/New_York')).toBe(25 * 3600000);
  });
  it('compares current weeks at the same wall time', () => {
    const result = comparison('2026-10-19', 'week', Date.parse('2026-10-21T14:23:00+08:00'), zone);
    expect(result.previousEnd).toBe(Date.parse('2026-10-14T14:23:00+08:00'));
    expect(result.previousStart).toBe(Date.parse('2026-10-12T00:00:00+08:00'));
  });
  it('handles short previous months and leap years', () => {
    const result = comparison('2026-03-01', 'month', Date.parse('2026-03-31T14:00:00+08:00'), zone);
    expect(result.unequal).toBe(true);
    expect(result.previousEnd).toBe(Date.parse('2026-03-01T00:00:00+08:00'));
    expect(addMonths('2024-03-31', -1)).toBe('2024-02-29');
  });
  it('uses exact heat thresholds and does not round away short active days', () => {
    expect([0, 1000, 900000, 1800000, 3600000].map(heatLevel)).toEqual([0, 1, 2, 3, 4]);
    expect(formatMinutes(1000)).toBe('<0.1');
  });
  it('rejects future, reversed and invalid intervals', () => {
    expect(mergeIntervals([{ id: 'future', start: 10, end: 30 }, { id: 'bad', start: 5, end: 1 }, { id: 'nan', start: NaN, end: 2 }], 20)).toEqual([]);
  });
  it('clips totals to exact comparison endpoints', () => {
    expect(duration([{ start: 0, end: 100 }, { start: 200, end: 300 }], 50, 250)).toBe(100);
  });
});
