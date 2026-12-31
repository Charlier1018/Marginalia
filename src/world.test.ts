import 'fake-indexeddb/auto';
import { beforeEach, expect, it } from 'vitest';
import { db } from './db';
import { changeWorld, credit, cycle, interact, newWorld, place, readWorld } from './world';

beforeEach(async () => { await db.meta.clear(); });
it('opens with enough materials for a cabin and persists the confirmed position', async () => {
  await changeWorld(w => {
    for (const o of [...w.objects]) interact(w, o.id, o.kind);
    place(w, 'house', 0, 61);
  });
  const saved = await readWorld();
  expect(saved).toMatchObject({ wood: 0, stone: 0 });
  expect(saved?.objects.find(o => o.kind === 'house')?.x).toBe(61);
  await expect(changeWorld(w => place(w, 'house', 0, 20))).rejects.toThrow();
  expect(await readWorld()).toEqual(saved);
});
it('settles concurrent harvests exactly once', async () => {
  const tree = await changeWorld(w => w.objects.find(o => o.kind === 'tree')!.id);
  const collect = () => changeWorld(w => interact(w, tree, 'tree'));
  const result = await Promise.allSettled([collect(),collect()]);
  expect(result.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  expect((await readWorld())?.wood).toBe(5);
});
it('carries time across midnight and counts distinct days before unlocking once', () => {
  const w = newWorld();
  w.zone = 'UTC';
  const midnight = Date.UTC(2026, 11, 1);
  credit(w, midnight-cycle/2, midnight+cycle/2);
  expect(w).toMatchObject({ dew: 1, days: 0 });
  expect(() => place(w,'sapling',1,50)).toThrow();
  for (let i=0; i<7; i++) {
    const start = midnight + i*86400000;
    credit(w,start,start+cycle);
    credit(w,start,start+cycle);
  }
  expect(w).toMatchObject({ days: 7, dew: 7, remainder: cycle/2 });
  expect(w.objects.filter(o => o.region === 1)).toHaveLength(3);
  place(w,'sapling',1,50);
  const sapling = w.objects.at(-1)!;
  interact(w,sapling.id,'sapling');
  interact(w,sapling.id,'tree');
  expect(w).toMatchObject({ dew: 4, wood: 5 });
});

it('refunds a previously saved cabin once across concurrent demolition requests', async () => {
  await changeWorld(w => { w.objects.push({ id: 'old-cabin', kind: 'house', x: 52, region: 0 }); });
  const demolish = () => changeWorld(w => interact(w, 'old-cabin', 'house'));
  const results = await Promise.allSettled([demolish(), demolish()]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  const saved = await readWorld();
  expect(saved).toMatchObject({ wood: 5, stone: 3, dew: 0 });
  expect(saved?.objects.some(o => o.id === 'old-cabin')).toBe(false);
});

it('recycles flowers and grows seeds using distinct study time after planting', () => {
  const w = newWorld();
  const flower = w.objects.find(o => o.kind === 'flowers')!;
  interact(w, flower.id, 'flowers');
  expect(w.seeds).toBe(2);
  place(w, 'sprout', 0, 60);
  const sprout = w.objects.at(-1)!;
  const start = sprout.plantedAt!, hour = 3600000;
  credit(w, start - hour, start + hour);
  credit(w, start, start + hour);
  expect(sprout.kind).toBe('sprout');
  expect(sprout.growthMs).toBe(hour);
  credit(w, start + 3*hour, start + 4*hour);
  expect(sprout.kind).toBe('flowers');
  interact(w, sprout.id, 'flowers');
  expect(w.seeds).toBe(3);
});
