import {fetchJson} from '../api/nhl.js';
const ROOT='https://v3.football.api-sports.io';
const pending=()=>({status:'pending'});
export function footballResult(fixture,events){
 const status=fixture?.fixture?.status?.short;
 if(['CANC','ABD','AWD','WO','PST'].includes(status))return {status:'void'};
 if(!['FT','AET','PEN'].includes(status))return pending();
 const h=fixture?.goals?.home,a=fixture?.goals?.away;
 if(!Number.isInteger(h)||!Number.isInteger(a)||h<0||a<0||!Array.isArray(events))return pending();
 const goals=events.filter(e=>e?.type==='Goal'&&!/missed|shootout|penalty shoot/i.test(String(e.detail||'')));
 if(goals.length!==h+a)return pending();
 const normal=goals.filter(e=>!/own goal/i.test(String(e.detail||'')));
 if(normal.some(e=>!e.player?.id))return pending();
 return {status:'final',scorerIds:[...new Set(normal.map(e=>String(e.player.id)))]};
}
export function nhlResult(box){
 if(!['FINAL','OFF'].includes(box?.gameState))return pending();
 const stats=box.playerByGameStats,h=box.homeTeam?.score,a=box.awayTeam?.score;
 if(!stats||!Number.isInteger(h)||!Number.isInteger(a))return pending();
 const sides=['homeTeam','awayTeam'].map(k=>{const s=stats[k];return Array.isArray(s?.forwards)&&Array.isArray(s?.defense)?[...s.forwards,...s.defense]:[]});
 if(sides.some(s=>!s.length)||sides.flat().some(p=>!p.playerId||!Number.isInteger(p.goals)))return pending();
 const rows=sides.flat(),shootout=box.gameOutcome?.lastPeriodType==='SO'||box.periodDescriptor?.periodType==='SO';
 const total=rows.reduce((n,p)=>n+p.goals,0);
 if(total!==h+a-(shootout?1:0))return pending();
 return {status:'final',scorerIds:[...new Set(rows.filter(p=>p.goals>0).map(p=>String(p.playerId)))]};
}
async function football(path,key){
 const r=await fetch(ROOT+path,{headers:{'x-apisports-key':key},signal:AbortSignal.timeout(10000)});
 if(!r.ok)throw Error('Anbieterfehler');
 const data=await r.json();
 if(data.errors&&Object.keys(data.errors).length||!Array.isArray(data.response))throw Error('Daten fehlen');
 return data.response;
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','no-store');
 const {sport,id}=req.query||{};
 if(!['football','nhl'].includes(sport)||!/^\d{1,12}$/.test(String(id||'')))return res.status(400).json({error:'Ungültige Begegnung'});
 try{
  if(sport==='nhl')return res.status(200).json(nhlResult(await fetchJson('/gamecenter/'+id+'/boxscore')));
  const key=process.env.API_SPORTS_KEY;if(!key)return res.status(503).json({error:'Datenzugang fehlt'});
  const fixture=(await football('/fixtures?id='+id,key))[0];
  if(!fixture)return res.status(200).json(pending());
  const status=fixture.fixture?.status?.short;
  if(!['FT','AET','PEN'].includes(status))return res.status(200).json(footballResult(fixture,[]));
  const events=await football('/fixtures/events?fixture='+id,key);
  return res.status(200).json(footballResult(fixture,events));
 }catch{return res.status(502).json({error:'Ergebnis noch nicht verifizierbar'})}
}
