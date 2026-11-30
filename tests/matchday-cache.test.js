import test from 'node:test';
import assert from 'node:assert/strict';
import {createSnapshotCache} from '../public/matchday-cache.js';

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
