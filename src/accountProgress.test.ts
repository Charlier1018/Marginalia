import 'fake-indexeddb/auto';
import { expect, it } from 'vitest';
import { AccountDB, restore, snapshot } from './accountProgress';
import { newWorld } from './world';
import { dailyTotals } from './journey';

it('restores the garden and heatmap from portable JSON after losing the source', async () => {
  const source = new AccountDB('test-source'), target = new AccountDB('test-target');
  try {
    const world = newWorld();
    world.seeds = 2;
    world.objects.push({id:'cabin',kind:'house',region:0,x:68},
      {id:'seedling',kind:'sprout',region:0,x:31,growthMs:3456000,plantedAt:1704038400000});
    const journey = {version:1,timeZone:'Asia/Shanghai',startedAt:1704038400000};
    const start = journey.startedAt;
    await source.meta.bulkPut([{key:'journey',value:JSON.stringify(journey)},
      {key:'little-world-v1',value:JSON.stringify(world)}]);
    await source.activity.bulkPut([{id:'a',start,end:start+120000},
      {id:'b',start:start+60000,end:start+180000},{id:'c',start:start+86400000,end:start+86460000}]);
    const portable = JSON.stringify(await snapshot(source));
    await source.delete();
    expect((await snapshot(target)).world).toBeNull();
    await restore(target, JSON.parse(portable));
    const saved = await snapshot(target);
    expect(saved.world).toEqual(world);
    expect(saved.journey).toEqual(journey);
    expect(dailyTotals(await target.activity.toArray(), journey.timeZone, Infinity)).toEqual({'2024-01-01':180000,'2024-01-02':60000});
  } finally { await source.delete(); await target.delete(); }
});
