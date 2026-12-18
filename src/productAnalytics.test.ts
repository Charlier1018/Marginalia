import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProductAnalytics, ReadingActivityClock } from './productAnalytics';
beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });
it('does not collect without the feature flag, after opt-out, or if storage is unavailable', () => {
  const send = vi.fn(); new ProductAnalytics(false, send).track('app_opened');
  localStorage.setItem('marginalia:analytics:mode','off'); new ProductAnalytics(true,send).track('app_opened');
  localStorage.clear(); vi.spyOn(Storage.prototype,'getItem').mockImplementation(() => { throw new Error('blocked'); });
  new ProductAnalytics(true,send).track('app_opened'); expect(send).not.toHaveBeenCalled();
});
it('keeps a browser ID and session ID, counts opening once, and transmits no content fields', async () => {
  const send = vi.fn().mockResolvedValue({status:204}); const a = new ProductAnalytics(true,send);
  a.track('app_opened'); a.track('app_opened'); a.track('collection_saved');
  expect(send).toHaveBeenCalledTimes(2);
  const events=send.mock.calls.map(call=>JSON.parse(call[1].body));
  expect(events[0].visitor_id).toBe(events[1].visitor_id); expect(events[0].session_id).toBe(events[1].session_id);
  expect(events[0].is_test).toBe(true);
  expect(Object.keys(events[0]).sort()).toEqual(['id','is_test','name','occurred_at','session_id','visitor_id']);
});
it('retries a temporary failure once using the exact same event ID', async () => {
  vi.useFakeTimers(); const send=vi.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValue({status:204});
  new ProductAnalytics(true,send).track('annotation_saved'); await vi.advanceTimersByTimeAsync(2000);
  expect(send).toHaveBeenCalledTimes(2); expect(send.mock.calls[0][1].body).toBe(send.mock.calls[1][1].body);
});
it('does not retry a rejected event', async () => {
  vi.useFakeTimers(); const send=vi.fn().mockResolvedValue({status:400});
  new ProductAnalytics(true,send).track('annotation_saved'); await vi.advanceTimersByTimeAsync(10000); expect(send).toHaveBeenCalledTimes(1);
});
it('requires an interaction and thirty seconds of focused reading and reports only once', () => {
  const clock=new ReadingActivityClock(); for(let i=0;i<40000;i+=1000) expect(clock.tick(i,true)).toBe(false);
  clock.operate(40000); let count=0; for(let i=40000;i<=100000;i+=1000) if(clock.tick(i,true)) count++;
  expect(count).toBe(1);
});
it('does not count hidden, suspended, or idle periods', () => {
  const clock=new ReadingActivityClock(); clock.operate(0); clock.tick(0,true);
  for(let i=1000;i<20000;i+=1000) expect(clock.tick(i,true)).toBe(false);
  clock.tick(20000,false); clock.tick(60000,false); expect(clock.tick(61000,true)).toBe(false);
  expect(clock.tick(120000,true)).toBe(false);
});

it('honors opt-out before a queued retry', async () => {
  vi.useFakeTimers(); const send=vi.fn().mockRejectedValue(new Error('offline'));
  new ProductAnalytics(true,send).track('annotation_saved');
  await vi.advanceTimersByTimeAsync(1);localStorage.setItem('marginalia:analytics:mode','off');
  await vi.advanceTimersByTimeAsync(3000);expect(send).toHaveBeenCalledTimes(1);
});
