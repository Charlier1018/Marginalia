// Run after installing @electric-sql/pglite in .sites-runtime/quota-tests.
import { PGlite } from '../.sites-runtime/quota-tests/node_modules/@electric-sql/pglite/dist/index.js';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const db = new PGlite();
const user = '67269daa-0141-40b8-b2c4-e37abe4d6fe9';
try {
  await db.exec(`create role anon; create role authenticated; create schema auth;
    create table auth.users(id uuid primary key);
    create function auth.uid() returns uuid language sql as $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
    insert into auth.users values ('${user}');
    select set_config('request.jwt.claim.sub', '${user}', false);`);
  const migration = await readFile(new URL('../supabase/migrations/20261125_ai_quota.sql', import.meta.url), 'utf8');
  await db.exec(migration);
  await db.exec(migration); // Re-running setup must preserve counters.
  const consume = async () => (await db.query('select public.consume_ai_quota() as result')).rows[0].result;
  for (let i = 0; i < 5; i++) assert.equal((await consume()).allowed, true);
  const sixth = await consume(); assert.equal(sixth.allowed, false); assert.equal(sixth.limit, 'minute');
  assert.ok(sixth.retry_after > 0 && sixth.retry_after <= 60);
  assert.equal((await db.query('select daily_count from public.ai_request_quota')).rows[0].daily_count, 5);
  // Expired timestamps and other users must not consume the current minute.
  await db.exec("update public.ai_request_quota set recent_requests = array[clock_timestamp() - interval '61 seconds']");
  assert.equal((await consume()).allowed, true);
  await db.exec('update public.ai_request_quota set daily_count = 49, recent_requests = \'{}\'');
  assert.equal((await consume()).allowed, true);
  const fiftyFirst = await consume(); assert.equal(fiftyFirst.allowed, false); assert.equal(fiftyFirst.limit, 'day');
  assert.ok(fiftyFirst.retry_after >= 1 && fiftyFirst.retry_after <= 86400);
  // Midnight resets only the day; the last 60 seconds still apply.
  await db.exec("update public.ai_request_quota set usage_day = (clock_timestamp() at time zone 'Asia/Shanghai')::date - 1, recent_requests = array_fill(clock_timestamp(), array[5])");
  assert.equal((await consume()).limit, 'minute');
  await db.exec("update public.ai_request_quota set recent_requests = '{}'");
  assert.equal((await consume()).allowed, true);
  assert.equal((await db.query('select daily_count from public.ai_request_quota')).rows[0].daily_count, 1);
  await db.exec("update public.ai_request_quota set daily_count = 0, recent_requests = '{}'");
  const burst = await Promise.all(Array.from({ length: 12 }, consume));
  assert.equal(burst.filter(r => r.allowed).length, 5);
  const privileges = (await db.query(`select has_table_privilege('authenticated', 'public.ai_request_quota', 'UPDATE') as editable,
    has_function_privilege('anon', 'public.consume_ai_quota()', 'EXECUTE') as anonymous,
    has_function_privilege('authenticated', 'public.consume_ai_quota()', 'EXECUTE') as logged_in`)).rows[0];
  assert.deepEqual(privileges, { editable: false, anonymous: false, logged_in: true });
  await db.exec("select set_config('request.jwt.claim.sub', '', false)");
  await assert.rejects(consume, /Authentication required/);
  console.log('Quota SQL passed: 5/60s, 50/day, rollover, burst, permissions and repeat migration.');
} finally { await db.close(); }
