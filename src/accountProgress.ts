import Dexie, { type Table } from 'dexie';
import { db } from './db';
import { mergeIntervals, type ActivityInterval, type JourneyConfig } from './journey';
import type { World } from './world';

export type ProgressDB = Pick<typeof db, 'meta' | 'activity'> & Pick<Dexie, 'transaction'>;
export class AccountDB extends Dexie {
  meta!: Table<{key: string; value: string}, string>;
  activity!: Table<ActivityInterval, string>;
  constructor(user: string) {
    super('marginalia-progress-' + user);
    this.version(1).stores({ meta: 'key', activity: 'id,start,end' });
  }
}
export type Snapshot = { version: 1; world: World | null; journey: JourneyConfig | null; activity: [number, number][] };
export async function snapshot(store: ProgressDB): Promise<Snapshot> {
  return store.transaction('r', store.meta, store.activity, async () => {
    const [w, j] = await store.meta.bulkGet(['little-world-v1','journey']);
    const ranges = mergeIntervals(await store.activity.toArray(), Infinity);
    return { version: 1, world: w ? JSON.parse(w.value) : null, journey: j ? JSON.parse(j.value) : null,
      activity: ranges.map(r => [r.start, r.end] as [number, number]) };
  });
}
export async function restore(store: ProgressDB, data: Snapshot) {
  if (data.version !== 1 || !Array.isArray(data.activity)) throw Error('存档版本不兼容');
  await store.transaction('rw', store.meta, store.activity, async () => {
    await store.meta.bulkDelete(['little-world-v1','journey']);
    if (data.world) await store.meta.put({key:'little-world-v1',value:JSON.stringify(data.world)});
    if (data.journey) await store.meta.put({key:'journey',value:JSON.stringify(data.journey)});
    await store.activity.clear();
    await store.activity.bulkAdd(data.activity.map(([start,end]) => ({id:crypto.randomUUID(),start,end})));
  });
}
// Postgres JSONB can reorder object keys.
export function signature(data: Snapshot) {
  return JSON.stringify(data, (_key, value) => value && typeof value === 'object' && !Array.isArray(value)
    ? Object.fromEntries(Object.keys(value).sort().map(k => [k,value[k]])) : value);
}
