import test from 'node:test';
import assert from 'node:assert/strict';
import {BACKUP_TABLES,inspectSnapshot,encryptSnapshot,decryptSnapshot} from '../src/modules/backup/logic.js';
const fixture=()=>JSON.stringify({format:'lexuan-data-v1',created_at:'2026-12-12T00:00:00Z',tables:Object.fromEntries(BACKUP_TABLES.map(k=>[k,[]])),counts:Object.fromEntries(BACKUP_TABLES.map(k=>[k,0]))});
test('backup authenticated encryption preserves bytes and rejects wrong key/tamper',async()=>{
 const raw=fixture(),pw='fixture-only-strong-passphrase';const a=await encryptSnapshot(raw,pw),b=await encryptSnapshot(raw,pw);
 assert.notDeepEqual(new Uint8Array(await a.arrayBuffer()),new Uint8Array(await b.arrayBuffer()));
 assert.equal((await decryptSnapshot(a,pw)).raw,raw);
 await assert.rejects(decryptSnapshot(a,'fixture-wrong-passphrase'));
 const bytes=new Uint8Array(await a.arrayBuffer());bytes[bytes.length-1]^=1;await assert.rejects(decryptSnapshot(new Blob([bytes]),pw));
});
test('backup requires all tables and matching counts',()=>{const s=JSON.parse(fixture());s.counts.orders=1;assert.throws(()=>inspectSnapshot(JSON.stringify(s)));assert.equal(inspectSnapshot(fixture()).total,0);});
