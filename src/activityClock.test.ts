import { describe, expect, it } from 'vitest';
import { ActivityClock } from './activityClock';
function setup() {
  const spans: number[][] = [];
  return { spans, clock: new ActivityClock((start, end) => spans.push([start, end]), 0, 0), total: () => spans.reduce((sum, [a, b]) => sum + b - a, 0) };
}
describe('foreground activity clock', () => {
  it('does not count page opening; stops at exactly 60 seconds of inactivity', () => {
    const { clock, total } = setup();
    clock.tick(15000, 15000, true); expect(total()).toBe(0);
    clock.operation(15000, 15000);
    for (let n = 30000; n <= 315000; n += 15000) clock.tick(n, n, true);
    expect(total()).toBe(60000); expect(clock.active).toBe(false);
  });
  it('stops on blur and requires a new operation to resume', () => {
    const { clock, total } = setup();
    clock.operation(0, 0); clock.stop(5000, 5000);
    clock.tick(20000, 20000, true); expect(total()).toBe(5000);
    clock.operation(21000, 21000); clock.stop(22000, 22000); expect(total()).toBe(6000);
  });
  it('never infers suspended or changed-clock time', () => {
    const { clock, total } = setup();
    clock.operation(0, 0); clock.tick(15000, 15000, true);
    clock.tick(300000, 300000, true); expect(total()).toBe(15000);
    clock.operation(300001, 300001); clock.tick(315001, 300010, true);
    expect(total()).toBe(15000);
  });
  it('extends activity on interaction without overlapping heartbeats', () => {
    const { clock, total } = setup(); clock.operation(0, 0);
    clock.tick(15000, 15000, true); clock.operation(20000, 20000);
    for (let n = 30000; n <= 90000; n += 15000) clock.tick(n, n, true);
    expect(total()).toBe(80000);
  });
});
