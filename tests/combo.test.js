import test from 'node:test';import assert from 'node:assert/strict';import {rankScorers} from '../public/combo.js';
const now=Date.now(),games=Array.from({length:10},(_,i)=>({fixture:{id:i+1,date:new Date(now+3600000).toISOString(),status:{short:'NS'}}}));
const base={name:'Player',sport:'football',lineupSource:'last',lineupPosition:'F',appearances:15,minutes:1000,minutesPerGame:75,goals:8,shotsPerGame:2,participation:'Startelf nicht veröffentlicht'};
const players=games.map((g,i)=>({...base,id:i+1,fixtureId:g.fixture.id}));
test('statistical combos accept 2–20 choices, disclose a short selection and never invent prices',()=>{
 for(const n of [2,3,6,8,10,20]){const r=rankScorers(games,players,n,now);assert.equal(r.picks.length,Math.min(n,10));assert.equal(r.complete,n<=10);assert.equal(r.available,10);assert.equal(r.total,undefined)}
 for(const n of [1,21,NaN])assert.throws(()=>rankScorers(games,players,n,now));
});
test('exclude missing evidence, midfielders, bench, insufficient minutes and started matches',()=>{
 for(const patch of [{lineupSource:null},{lineupPosition:'M'},{participation:'Nicht in bestätigter Startelf'},{minutes:100},{shotsPerGame:null},{unavailable:true}])assert.equal(rankScorers(games,players.map(p=>({...p,...patch})),6,now).picks.length,0);
 assert.equal(rankScorers(games.map(g=>({...g,fixture:{...g.fixture,status:{short:'1H'}}})),players,6,now).picks.length,0);
 assert.equal(rankScorers(games,players,6,now,true).picks.length,0);
 assert.equal(rankScorers(games,players.map(p=>({...p,participation:'Startelf bestätigt'})),6,now,true).picks.length,6);
});
test('up to four distinct players per fixture; duplicate rows do not inflate selections',()=>{
 const ps=games.slice(0,2).flatMap(g=>Array.from({length:8},(_,i)=>({...base,id:g.fixture.id*100+i,fixtureId:g.fixture.id})));
 const r=rankScorers(games,[...ps,...ps],10,now);assert.equal(r.picks.length,8);assert.equal(r.complete,false);assert.equal(new Set(r.picks.map(p=>p.player.id)).size,8);
 for(const g of games)assert.ok(r.picks.filter(p=>p.game.fixture.id===g.fixture.id).length<=4);
});

import {rankMatchdayScorers} from '../public/combo.js';
test('matchday combo fills a small day across fixtures while keeping availability filters',()=>{
 const rows=[
  {...base,id:10,fixtureId:1,appearances:3,minutesPerGame:50,goals:1,score:3},
  {...base,id:11,fixtureId:1,score:2},{...base,id:12,fixtureId:2,score:.1},
  {...base,id:13,fixtureId:3,unavailable:true},{...base,id:14,fixtureId:4,participation:'Nicht in bestätigter Startelf'},
  {...base,id:15,fixtureId:5,participation:'Startelf bestätigt',score:1}
 ];
 assert.deepEqual(rankMatchdayScorers(games,rows,8,now,true).picks.map(x=>x.player.id),[15]);
 const result=rankMatchdayScorers(games,[...rows,...rows],8,now);
 assert.equal(result.available,4);assert.equal(result.complete,false);
 assert.equal(new Set(result.picks.slice(0,3).map(x=>x.game.fixture.id)).size,3);
 assert(result.picks.some(x=>x.player.id===10));
});

test('strict 2–10 combo is a prefix of Home top ten',()=>{const rows=players.map((p,i)=>({...p,score:i}));const home=rankScorers(games,rows,10,now);for(let n=2;n<=10;n++)assert.deepEqual(rankScorers(games,rows,n,now).picks,home.picks.slice(0,n));});
