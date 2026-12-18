import { PGlite } from '../.sites-runtime/quota-tests/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';

// Disposable, in-memory PostgreSQL. Never reads .env or connects to Supabase.
const db = new PGlite();
const migration = await readFile(new URL('../supabase/migrations/202612_product_analytics.sql', import.meta.url), 'utf8');
await db.exec('create role anon; create role authenticated; create role service_role bypassrls;');
await db.exec(migration); await db.exec(migration);
const event = (name='app_opened', visitor=randomUUID(), attempt) => ({id:randomUUID(),visitor_id:visitor,session_id:randomUUID(),name,occurred_at:new Date().toISOString(),is_test:true,...(attempt?{import_id:attempt,method:'paste'}:{})});
const capture = async e => (await db.query('select public.record_product_event($1::jsonb) as result',[JSON.stringify(e)])).rows[0].result;
const e = event();
await db.exec('set role service_role');
assert.equal(await capture(e),'inserted'); assert.equal(await capture(e),'duplicate');
const start=event('import_started',randomUUID(),randomUUID());
assert.equal(await capture(start),'inserted'); assert.equal(await capture({...start,id:randomUUID()}),'duplicate');
await db.exec('reset role');
assert.equal(Number((await db.query('select count(*) as n from public.product_events where id=$1',[e.id])).rows[0].n),1);
for(const role of ['anon','authenticated']) {
  await db.exec('set role '+role);
  await assert.rejects(()=>db.query('select * from public.product_events'));
  await assert.rejects(()=>capture(event()));
  await assert.rejects(()=>db.query('select * from public.product_analytics_daily'));
  await db.exec('reset role');
}
const floodVisitor=randomUUID();
await db.exec('set role service_role');
for(let i=0;i<60;i++) assert.equal(await capture(event('app_opened',floodVisitor)),'inserted');
assert.equal(await capture(event('app_opened',floodVisitor)),'limited'); await db.exec('reset role');

const a=randomUUID(), b=randomUUID(), c=randomUUID(), test=randomUUID(), session=randomUUID(), attempt=randomUUID();
async function fixture(visitor,name,time,isTest=false,importId=null) {
  await db.query('insert into public.product_events(id,visitor_id,session_id,name,occurred_at,received_at,is_test,import_id,method) values($1,$2,$3,$4,$5,$5,$6,$7,$8)',[randomUUID(),visitor,session,name,time,isTest,importId,importId?'paste':null]);
}
for(const v of [a,b,c]) await fixture(v,'app_opened','2026-01-01T08:00:00Z');
await fixture(a,'reading_active','2026-01-01T08:01:00Z');
await fixture(a,'import_started','2026-01-01T15:50:00Z',false,attempt);
await fixture(a,'import_saved','2026-01-01T16:10:00Z',false,attempt);
await fixture(c,'import_started','2026-01-01T10:00:00Z',false,randomUUID());
await fixture(c,'annotation_saved','2026-01-01T10:01:00Z');
await fixture(a,'reading_active','2026-01-02T08:00:00Z');
await fixture(a,'reading_active','2026-01-08T08:00:00Z');
await fixture(test,'reading_active','2026-01-01T08:00:00Z',true);
const daily=(await db.query("select * from public.product_analytics_daily where day='2026-01-01'")).rows[0];
assert.equal(Number(daily.opened_visitors),3);assert.equal(Number(daily.active_visitors),2);assert.equal(Number(daily.reading_visitors),1);assert.equal(Number(daily.import_starts),2);assert.equal(Number(daily.import_saves),0);
const funnel=(await db.query("select * from public.product_analytics_import_funnel where day='2026-01-01'")).rows[0];
assert.equal(Number(funnel.starts),2);assert.equal(Number(funnel.completed_within_24h),1);assert.equal(Number(funnel.completion_rate),0.5);
const retention=(await db.query("select * from public.product_analytics_retention where first_day='2026-01-01'")).rows[0];
assert.equal(Number(retention.cohort_size),2);assert.equal(Number(retention.day1_retention),0.5);assert.equal(Number(retention.day7_retention),0.5);
console.log(JSON.stringify({passed:true,checks:['migration repeatable','event and import deduplication','anonymous and authenticated access denied','60/minute write limit','test traffic excluded','Beijing midnight boundary','24h import cohort 1/2','day1 and day7 retention 1/2'],demo:{opened:3,active:2,reading:1,importStarts:2,completed:1,completionRate:0.5,day1:0.5,day7:0.5}},null,2));
await db.close();
