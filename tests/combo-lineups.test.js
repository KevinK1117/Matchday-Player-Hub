import test from 'node:test';
import assert from 'node:assert/strict';
import {createComboLineupCheck} from '../public/combo-lineups.js';

const date='2026-11-30';
const game={
 fixture:{id:42,date:date+'T18:00:00Z'},
 teams:{home:{id:1,name:'Home',abbrev:'HME'},away:{id:2,name:'Away',abbrev:'AWY'}}
};
const starters=Array.from({length:11},(_,i)=>({player:{id:i+10}}));

test('football checks published starters per team and uses the last lineup for the other team',async()=>{
 const calls=[];
 const isInLineup=createComboLineupCheck({...game,sport:'football'},date,async query=>{
  calls.push(query);
  if(query.action==='lineups')return {data:{lineups:[{team:{id:1},startXI:starters,substitutes:[{player:{id:99}}]}]}};
  return {data:{side:{startXI:starters.map(({player})=>({player:{id:player.id+20}}))}}};
 });
 assert.equal(await isInLineup({teamId:'1',id:99}),false);
 assert.equal(await isInLineup({teamId:1,id:'10'}),true);
 assert.equal(await isInLineup({teamId:2,id:10}),false);
 assert.equal(await isInLineup({teamId:2,id:30}),true);
 assert.deepEqual(calls,[{action:'lineups',id:42},{action:'lineup-reference',id:42,team:2}]);
});

test('NHL requires a listed forward and skips a team when lineup data is unavailable',async()=>{
 const isInLineup=createComboLineupCheck({...game,sport:'nhl'},date,async ({team})=>{
  if(team==='AWY')throw Error('Unavailable');
  return {data:{side:{forwards:[{playerId:10}],defense:[{playerId:11}]}}};
 });
 assert.equal(await isInLineup({teamAbbrev:'HME',id:'10'}),true);
 assert.equal(await isInLineup({teamAbbrev:'HME',id:11}),false);
 assert.equal(await isInLineup({teamAbbrev:'AWY',id:10}),false);
});

test('DEL accepts listed players from current or last lineups and rejects season rosters',async()=>{
 let calls=0;
 const isInLineup=createComboLineupCheck({...game,sport:'del'},date,async ()=>{
  calls++;
  return {lineups:[{source:'current',rows:[{id:'p_10'}]},{source:'last',rows:[{id:'p_20'}],roster:[{id:'p_21'}]}]};
 });
 assert.equal(await isInLineup({teamId:1,id:'p_10'}),true);
 assert.equal(await isInLineup({teamId:2,id:'p_20'}),true);
 assert.equal(await isInLineup({teamId:2,id:'p_21'}),false);
 assert.equal(calls,1);
 const seasonOnly=createComboLineupCheck({...game,sport:'del'},date,async ()=>({
  lineups:[{source:'season',rows:[{id:'p_10'}]}]
 }));
 assert.equal(await seasonOnly({teamId:1,id:'p_10'}),false);
});
