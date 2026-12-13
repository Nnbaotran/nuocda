import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const profile={id:'fixture-owner',role:'OWNER',is_active:true};
const user={id:profile.id,email:'fixture@example.invalid'};
async function fixture({cached=true,slow=true}={}){
 const src=(await readFile(new URL('../src/modules/auth/session.js',import.meta.url),'utf8')).replace(/^import[^\n]*\n/gm,'').replace(/^export /gm,'');
 const storage=new Map();if(cached){storage.set('lexuan-profile',JSON.stringify(profile));storage.set('session',JSON.stringify({user,access_token:'fixture'}));}
 let release,watcher,watchCount=0,logoutRelease;
 const localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)};
 const sb={auth:{onAuthStateChange(fn){watcher=fn;watchCount++;},getSession:async()=>({data:{session:{user}}}),signInWithPassword:async()=>({data:{user}}),signOut:()=>new Promise(r=>logoutRelease=r)},from:()=>({select:()=>({eq:()=>({maybeSingle:()=>slow?new Promise(r=>release=r):Promise.resolve({data:profile})})})})};
 const deps={db:async()=>sb,friendlyError:e=>e?.message??'',preloadDb(){},sessionStorageKey:()=> 'session',localStorage};
 const api=new Function(...Object.keys(deps),src+'\nreturn {initSession,signIn,signOut,currentProfile,verifiedOwnerId,onSessionChange};')(...Object.values(deps));
 return {api,storage,releaseProfile:()=>release({data:profile}),finishLogout:()=>logoutRelease(),remoteSignOut:()=>watcher('SIGNED_OUT',null),count:()=>watchCount};
}
async function flush(){for(let i=0;i<20;i++)await Promise.resolve();}
test('V10 cached verification cannot resurrect a logged-out session',async()=>{
 const x=await fixture();await x.api.initSession();await flush();assert.equal(x.api.currentProfile().id,profile.id);
 let changes=0;x.api.onSessionChange(()=>changes++);const pending=x.api.signOut();assert.equal(x.api.currentProfile(),null);assert.equal(x.storage.has('lexuan-profile'),false);assert.equal(changes,1);
 await flush();x.releaseProfile();await flush();assert.equal(x.api.currentProfile(),null);x.finishLogout();await pending;assert.equal(x.count(),1);
});
test('V10 remote signout during fresh login rejects delayed profile',async()=>{
 const x=await fixture({cached:false});await x.api.initSession();const pending=x.api.signIn('x','fixture');const rejected=assert.rejects(pending);await flush();x.remoteSignOut();x.releaseProfile();await rejected;assert.equal(x.api.currentProfile(),null);assert.equal(x.count(),1);
});
