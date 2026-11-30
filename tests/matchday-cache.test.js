import test from 'node:test';
import assert from 'node:assert/strict';
import {createMatchdayReader,createSnapshotCache} from '../public/matchday-cache.js';

test('snapshots survive reloads, expire and can be invalidated',()=>{
 const entries=new Map();
 const storage={getItem:key=>entries.get(key),setItem:(key,value)=>entries.set(key,value)};
 let now=1000;
 const cache=createSnapshotCache(storage,()=>now);
 cache.write('fixtures:football:today',{games:[1]});
 const reloaded=createSnapshotCache(storage,()=>now);
 assert.deepEqual(reloaded.read('fixtures:football:today'),{games:[1]});
 assert.equal(reloaded.read('fixtures:nhl:today'),null);
 reloaded.write('home:football:today',{rows:[2]});
 reloaded.remove('home:football:today');
 assert.equal(createSnapshotCache(storage,()=>now).read('home:football:today'),null);
 now+=120_000;
 assert.equal(reloaded.read('fixtures:football:today'),null);
});

test('snapshots remain usable in memory when storage is blocked',()=>{
 const storage={getItem(){throw Error('Blocked')},setItem(){throw Error('Blocked')}};
 const cache=createSnapshotCache(storage);
 cache.write('fixtures',{games:[]});
 assert.deepEqual(cache.read('fixtures'),{games:[]});
});

test('parallel reads share a request, while live responses are fetched again',async()=>{
 let calls=0,now=0;
 const read=createMatchdayReader(async()=>({ok:true,json:async()=>({sequence:++calls})}),()=>now);
 const [a,b]=await Promise.all([read({action:'table',league:78},'football'),read({league:78,action:'table'},'football')]);
 assert.deepEqual(a,b);
 assert.equal((await read({action:'table',league:78},'football')).sequence,1);
 now+=120_000;
 assert.equal((await read({action:'table',league:78},'football')).sequence,2);
 assert.equal((await read({action:'lineups',id:123},'football')).sequence,3);
 assert.equal((await read({action:'lineups',id:123},'football')).sequence,4);
});

test('a failed request can be retried immediately',async()=>{
 let calls=0;
 const read=createMatchdayReader(async()=>{
  if(++calls===1)throw Error('offline');
  return {ok:true,json:async()=>({configured:true})};
 });
 await assert.rejects(read({action:'player',id:1}),/offline/);
 assert.equal((await read({action:'player',id:1})).configured,true);
});
