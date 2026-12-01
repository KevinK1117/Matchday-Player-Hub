import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
const html=readFileSync(new URL('../index.html',import.meta.url),'utf8');
const source=html.slice(html.indexOf('function matchdayLeagueCount('),html.indexOf('function render(){'));
const context=vm.createContext({});vm.runInContext(source,context);
test('matchday count is per competition, includes all statuses and ignores duplicate fixtures',()=>{
 const games=[{league:{id:10000},fixture:{id:1,status:{short:'NS'}}},{league:{id:10000},fixture:{id:2,status:{short:'LIVE'}}},{league:{id:10000},fixture:{id:3,status:{short:'FT'}}},{league:{id:10000},fixture:{id:'1'}},{league:{id:78},fixture:{id:4}}];
 assert.equal(context.matchdayLeagueCount(games,10000),3);
 assert.equal(context.matchdayLeagueCount(games,78),1);
 assert.equal(context.matchdayLeagueCount(games,140),0);
 assert.match(html,/matchdayLeagueCount\(games,list\[0\]\.league\.id\)/);
 assert.match(html,/count===1\?'Spiel':'Spiele'/);
});
