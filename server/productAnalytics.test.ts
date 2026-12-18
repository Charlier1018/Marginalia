import { afterEach, expect, it, vi } from 'vitest';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { productEvents, validateProductEvent } from './productAnalytics';
const rpc=vi.hoisted(()=>vi.fn());
vi.mock('@supabase/supabase-js',()=>({createClient:()=>({rpc})}));
const event=()=>({id:crypto.randomUUID(),visitor_id:crypto.randomUUID(),session_id:crypto.randomUUID(),name:'app_opened',occurred_at:new Date().toISOString(),is_test:false});
afterEach(()=>{vi.unstubAllEnvs();rpc.mockReset();});
async function post(body:unknown, headers:Record<string,string>={}) {
  const res={writeHead:vi.fn(),end:vi.fn()};
  await productEvents({method:'POST',headers:{origin:'http://127.0.0.1:5173','content-type':'application/json',...headers},body} as unknown as IncomingMessage,res as unknown as ServerResponse);
  return res;
}
it('rejects content fields, unknown events, bad IDs and future/stale timestamps',()=>{
  for(const patch of [{text:'private article'},{name:'click_everything'},{id:'bad'},{occurred_at:'invalid'},{occurred_at:'2000-01-01'},{occurred_at:'2099-01-01'}]) expect(()=>validateProductEvent({...event(),...patch})).toThrow();
});
it('requires a valid import ID and source, and rejects import details for other events',()=>{
  expect(()=>validateProductEvent({...event(),name:'import_started'})).toThrow();
  expect(()=>validateProductEvent({...event(),name:'import_saved',import_id:crypto.randomUUID(),method:'paste'})).not.toThrow();
  expect(()=>validateProductEvent({...event(),method:'paste'})).toThrow();
});
it('blocks missing or foreign origins even when disabled',async()=>{
  expect((await post(event(),{origin:'https://foreign.example'})).writeHead.mock.calls[0][0]).toBe(403);
  expect(rpc).not.toHaveBeenCalled();
});
it('keeps disabled collection inert and rejects malformed or unconfigured collection',async()=>{
  expect((await post(event())).writeHead.mock.calls[0][0]).toBe(204);
  vi.stubEnv('PRODUCT_ANALYTICS_ENABLED','true');
  expect((await post({})).writeHead.mock.calls[0][0]).toBe(400);
  expect((await post(event())).writeHead.mock.calls[0][0]).toBe(503);
});
it('marks local traffic as test, accepts duplicates, and handles limits and RPC failures',async()=>{
  vi.stubEnv('PRODUCT_ANALYTICS_ENABLED','true'); vi.stubEnv('VITE_SUPABASE_URL','https://demo.example');vi.stubEnv('ANALYTICS_SUPABASE_SECRET_KEY','server-only-test-key');
  rpc.mockResolvedValueOnce({data:'duplicate',error:null});expect((await post(event())).writeHead.mock.calls[0][0]).toBe(204);
  expect(rpc.mock.calls[0][1].p_event.is_test).toBe(true);
  rpc.mockResolvedValueOnce({data:'limited',error:null});expect((await post(event())).writeHead.mock.calls[0][0]).toBe(429);
  rpc.mockResolvedValueOnce({error:{message:'database unavailable'}});expect((await post(event())).writeHead.mock.calls[0][0]).toBe(503);
});
