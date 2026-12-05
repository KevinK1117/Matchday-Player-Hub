import test from 'node:test';
import assert from 'node:assert/strict';
import {createScorerArchive} from '../public/scorer-archive.js';
import {footballResult,nhlResult} from '../api/scorer-results.js';
test('archives first pregame pick only, persists, settles and separates sports and ranks',async()=>{
 let time=1000000000;const values=new Map(),storage={getItem:k=>values.get(k),setItem:(k,v)=>values.set(k,v)};
 const options={storage,now:()=>time,fetchResult:async()=>({status:'final',scorerIds:['1']})};
 let archive=createScorerArchive(options);
 const row=id=>({player:{id,name:'P'},game:{fixture:{id:2,date:new Date(time+3600000).toISOString(),status:{short:'NS'}}}});
 archive.record([row(1),row(3)],'football');archive.record([row(3),row(1)],'football');archive.record([row(1)],'nhl');
 archive=createScorerArchive(options);assert.equal(archive.summary(7)[0].pending,2);
 time+=4*3600000;await archive.refresh();
 const [f,n]=archive.summary(7);assert.equal(f.hits,1);assert.equal(f.settled,2);assert.equal(f.ranks[0].hits,1);assert.equal(n.hits,1);
});
test('incomplete goal evidence stays pending and own goals not credited',()=>{
 const fixture={fixture:{status:{short:'FT'}},goals:{home:2,away:0}};
 assert.equal(footballResult(fixture,[]).status,'pending');
 assert.deepEqual(footballResult(fixture,[{type:'Goal',detail:'Normal Goal',player:{id:1}},{type:'Goal',detail:'Own Goal',player:{id:2}}]),{status:'final',scorerIds:['1']});
});
test('NHL shootout excluded; incomplete boxscore pending',()=>{
 const box={gameState:'OFF',homeTeam:{score:2},awayTeam:{score:1},gameOutcome:{lastPeriodType:'SO'},playerByGameStats:{homeTeam:{forwards:[{playerId:1,goals:1}],defense:[]},awayTeam:{forwards:[{playerId:2,goals:1}],defense:[]}}};
 assert.deepEqual(nhlResult(box),{status:'final',scorerIds:['1','2']});assert.equal(nhlResult({...box,playerByGameStats:null}).status,'pending');
});
