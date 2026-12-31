import type { ProgressDB } from './accountProgress';
import { db } from './db';
import { addDays, dayKey, dayStart, mergeIntervals, type ActivityInterval } from './journey';

export const cycle = 300000;
export const dayThreshold = 300000;
export const unlockDays = 7;
export const flowerGrowthMs = 120 * 60000;
export const items = {
  sapling: { name: '树苗', seeds: 0, dew: 1, wood: 0, stone: 0 },
  rock: { name: '岩石', seeds: 0, dew: 2, wood: 0, stone: 0 },
  sprout: { name: '野花幼苗', seeds: 1, dew: 0, wood: 0, stone: 0 },
  house: { seeds: 0, name: '小木屋', dew: 0, wood: 5, stone: 3 },
};
export type Product = keyof typeof items;
export type Kind = Product | 'tree' | 'flowers';
export type Region = 0 | 1;
export type SceneObject = { id: string; kind: Kind; fixed?: boolean; plantedAt?: number; growthMs?: number; x: number; region: Region };
export const resources = ['dew', 'wood', 'stone', 'seeds'] as const;
export const labels = { dew: '露珠', wood: '木材', stone: '石材', seeds: '花种' };
const growthCost = 2, woodYield = 5, stoneYield = 3;
export { growthCost, woodYield, stoneYield };
function landscape(region: Region): SceneObject[] {
  return (['tree', 'flowers', 'rock'] as const).map((kind, i) => ({ kind, fixed: true, x: [24, 45, 76][i], id: crypto.randomUUID(), region }));
}
export function newWorld() {
  return { version: 1, seeds: 0, dew: 0, wood: 0, stone: 0, days: 0, remainder: 0,
    zone: Intl.DateTimeFormat().resolvedOptions().timeZone,
    intervals: {} as Record<string, ActivityInterval[]>, objects: landscape(0) };
}
export type World = ReturnType<typeof newWorld>;
const key = 'little-world-v1';
export async function readWorld(store: ProgressDB = db) {
  const entry = await store.meta.get(key);
  if (!entry) return undefined;
  const world = JSON.parse(entry.value) as World;
  world.seeds ??= 0;
  // Earlier saves only recorded the original object's kind, position and insertion order.
  const originals = new Set<string>();
  for (const obj of world.objects) {
    const slot = obj.region + ':' + obj.kind;
    if (obj.fixed === undefined) {
      obj.fixed = !originals.has(slot) && ((obj.kind === 'tree' && obj.x === 24)
        || (obj.kind === 'flowers' && obj.x === 45) || (obj.kind === 'rock' && obj.x === 76));
    }
    if (obj.fixed) originals.add(slot);
  }
  return world;
}
export function changeWorld<T>(change: (world: World) => T, store: ProgressDB = db) {
  return store.transaction('rw', store.meta, async () => {
    const world = await readWorld(store) ?? newWorld();
    const result = change(world);
    await store.meta.put({ key, value: JSON.stringify(world) });
    return result;
  });
}
export function credit(world: World, start: number, end: number) {
  let gained = 0;
  while (start < end) {
    const date = dayKey(start, world.zone);
    const stop = dayKey(end - 1, world.zone) === date ? end : dayStart(addDays(date, 1), world.zone);
    const prior = world.intervals[date] ?? [];
    const merged = mergeIntervals([...prior, { id: date, start, end: stop }], Infinity);
    const duration = (ranges: {start: number; end: number}[]) => ranges.reduce((n, r) => n + r.end - r.start, 0);
    const before = duration(prior), after = duration(merged);
    world.intervals[date] = merged.map(r => ({ ...r, id: date }));
    if (before < dayThreshold && after >= dayThreshold && ++world.days === unlockDays) world.objects.push(...landscape(1));
    for (const flower of world.objects) {
      if (flower.kind !== 'sprout' || flower.plantedAt === undefined) continue;
      const from = Math.max(start, flower.plantedAt);
      if (from >= stop) continue;
      const counted = prior.reduce((sum, r) => sum + Math.max(0, Math.min(stop, r.end) - Math.max(from, r.start)), 0);
      flower.growthMs = (flower.growthMs ?? 0) + stop - from - counted;
      if (flower.growthMs >= flowerGrowthMs) {
        flower.kind = 'flowers';
        delete flower.plantedAt;
        delete flower.growthMs;
      }
    }
    gained += after - before;
    start = stop;
  }
  const total = world.remainder + gained, dew = Math.floor(total / cycle);
  world.remainder = total % cycle;
  world.dew += dew;
  return dew;
}
export function place(world: World, product: Product, region: Region, x: number) {
  const cost = items[product];
  if (region === 1 && world.days < unlockDays) throw Error('这块领地尚未开放');
  if (resources.some(r => world[r] < cost[r])) throw Error('资源不足');
  for (const r of resources) world[r] -= cost[r];
  world.objects.push({ kind: product, ...(product === 'sprout' ? { plantedAt: Date.now(), growthMs: 0 } : {}), fixed: false, id: crypto.randomUUID(), region, x: Math.max(5, Math.min(95, x)) });
}
export function interact(world: World, id: string, expected: Kind) {
  const object = world.objects.find(o => o.id === id);
  if (!object || object.kind !== expected) throw Error('物体状态已更新');
  if (expected === 'sapling') {
    if (world.dew < growthCost) throw Error('催生需要更多露珠');
    world.dew -= growthCost;
    object.kind = 'tree';
  } else if (expected === 'house') {
    for (const r of resources) world[r] += items.house[r];
    world.objects = world.objects.filter(o => o.id !== id);
  } else if (expected === 'flowers') {
    world.seeds += 2;
    world.objects = world.objects.filter(o => o.id !== id);
  } else if (expected === 'tree' || expected === 'rock') {
    if (expected === 'tree') world.wood += woodYield;
    else world.stone += stoneYield;
    world.objects = world.objects.filter(o => o.id !== id);
  }
}
