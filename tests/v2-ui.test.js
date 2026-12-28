import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const read = p => readFileSync(new URL(p, import.meta.url), 'utf8');

test('V2 manifest installs the distinct route, preserves V1 identity and icons', () => {
  const v1 = JSON.parse(read('../public/manifest.webmanifest'));
  const v2 = JSON.parse(read('../public/v2/manifest.webmanifest'));
  assert.equal(v1.start_url, '/');
  assert.deepEqual([v2.id,v2.start_url,v2.scope], ['/v2/','/v2/','/v2/']);
  for (const key of Object.keys(v1).filter(k => !['id','start_url','scope','background_color','theme_color'].includes(k))) assert.deepEqual(v2[key],v1[key]);
});
test('V2 and root navigation cache independently, including offline fallback', async () => {
  const handlers = new Map(); const store = new Map(); let online = true;
  const cache = { match: async req => store.get(typeof req === 'string' ? req : req.url)?.clone(), put: async (req,res) => store.set(typeof req === 'string' ? req : req.url,res) };
  runInNewContext(read('../public/sw.js'), {
    self:{ location:{origin:'https://example.invalid'}, addEventListener:(k,v)=>handlers.set(k,v) }, URL, Response,
    caches:{open:async()=>cache,keys:async()=>[],match:async req=>cache.match(req)},
    fetch:async req=>{if(!online)throw Error('offline');return new Response(new URL(req.url).pathname.startsWith('/v2')?'V2':'V1',{headers:{'content-type':'text/html'}});}
  });
  async function navigate(path) { let result;const pending=[];handlers.get('fetch')({request:{url:'https://example.invalid'+path,mode:'navigate',method:'GET'},respondWith:r=>result=r,waitUntil:p=>pending.push(p)});const res=await result;await Promise.all(pending);return res.text(); }
  assert.equal(await navigate('/'),'V1'); assert.equal(await navigate('/v2/'),'V2'); online=false;
  assert.equal(await navigate('/'),'V1'); assert.equal(await navigate('/v2'),'V2');
});
