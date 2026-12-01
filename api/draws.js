import {getFootballEvidence,externalTeamForm} from '../lib/football-evidence.js';
import {isDrawCompetition} from '../public/competitions.js';
import {getFlashscoreEvidence} from '../lib/flashscore-evidence.js';
const ROOT='https://v3.football.api-sports.io';
const cache=new Map(),pending=new Map(),failed=new Map();
let activeRequests=0,providerCooldownUntil=0;const waiters=[];
async function providerSlot(){
 if(activeRequests<2)activeRequests++;
 else await new Promise(resolve=>waiters.push(resolve));
 return ()=>{const next=waiters.shift();if(next)next();else activeRequests--};
}
const failureMessage=errors=>JSON.stringify(errors).slice(0,220);
function blockProvider(message,seconds){
 const until=Date.now()+seconds*1000;
 providerCooldownUntil=Math.max(providerCooldownUntil,until);
 return message;
}
async function api(path,key){
 const now=Date.now();
 const cached=cache.get(path);
 if(cached&&cached.until>now)return cached.value;
 const blocked=failed.get(path);
 if(blocked&&blocked.until>now)throw Error(blocked.message);
 if(pending.has(path))return pending.get(path);
 if(providerCooldownUntil>now)throw Error('API_PAUSED: Anbieter-Anfragen vorübergehend pausiert');
 const work=(async()=>{
  const release=await providerSlot();
  try{
   if(providerCooldownUntil>Date.now())throw Error('API_PAUSED: Anbieter-Anfragen vorübergehend pausiert');
   const response=await fetch(ROOT+path,{headers:{'x-apisports-key':key},signal:AbortSignal.timeout(12000)});
   if(!response.ok){
    const message='API-Sports HTTP '+response.status;
    if(response.status===429)blockProvider(message,90);
    if([401,403,429].includes(response.status))failed.set(path,{message,until:Date.now()+(response.status===429?90000:300000)});
    throw Error(message);
   }
   const body=await response.json();
   if(body.errors&&(Array.isArray(body.errors)?body.errors.length:Object.keys(body.errors).length)){
    const errorText=failureMessage(body.errors),message='API-Sports Antwortfehler: '+errorText;
    if(/rate.limit|too many|quota|requests.limit/i.test(errorText))blockProvider(message,90);
    failed.set(path,{message,until:Date.now()+120000});
    throw Error(message);
   }
   const value=body.response||[];
   // Historical team results rarely change. Upcoming fixtures require fresher updates.
   const ttl=/^\/fixtures\?date=/.test(path)?120000:/^\/fixtures\?team=/.test(path)?3600000:/^\/standings\?/.test(path)?1800000:/^\/predictions\?/.test(path)?900000:600000;
   cache.set(path,{value,until:Date.now()+ttl});
   if(cache.size>750)cache.delete(cache.keys().next().value);
   if(failed.has(path))failed.delete(path);
   return value;
  }finally{release()}
 })();
 pending.set(path,work);
 try{return await work}finally{pending.delete(path)}
}

function providerPercent(value){
 if(value==null||!String(value).replace('%','').trim())return null;
 const n=Number(String(value).replace('%','').trim());
 return Number.isFinite(n)&&n>=0&&n<=100?n/100:null;
}
const provisional='Vorläufig – nicht unabhängig bestätigt';

async function predictionPick(game,key,market){
 const rows=await api('/predictions?fixture='+game.fixture.id,key);
 const values=rows?.[0]?.predictions?.percent;
 if(!values)return null;
 const [home,draw,away]=['home','draw','away'].map(side=>providerPercent(values[side]));
 if([home,draw,away].some(p=>p==null)||Math.abs(home+draw+away-1)>.025)return null;
 if(market==='win'&&home===away)return null;
 const side=market==='draw'?'draw':home>away?'home':'away';
 const team=side==='draw'?'X':(side==='home'?'1 · ':'2 · ')+game.teams[side].name;
 const probability={home,draw,away}[side];
 if(probability<=0)return null;
 return {type:side==='draw'?'Unentschieden':side==='home'?'Heimsieg':'Auswärtssieg',team,
  fixtureId:game.fixture.id,kickoff:game.fixture.date,match:game.teams.home.name+' – '+game.teams.away.name,
  league:game.league.name,country:game.league.country,score:Math.round(probability*100),
  modelProbability:Math.round(probability*1000)/10,dataQuality:'Anbieterprognose',providerPrediction:Math.round(probability*1000)/10,
  reason:'API-Sports-Prognose für die reguläre Spielzeit. Für das eigene Tormodell fehlen ausreichende Ergebnisdaten.'};
}
const regulationScore=g=>g.score?.fulltime?.home!=null&&g.score?.fulltime?.away!=null?g.score.fulltime:g.fixture?.status?.short==='FT'?g.goals:null;
const completed=g=>['FT','AET','PEN'].includes(g.fixture?.status?.short)&&regulationScore(g)?.home!=null&&regulationScore(g)?.away!=null;
export function form(rows,id,date){
 const games=rows.filter(g=>completed(g)&&[g.teams?.home?.id,g.teams?.away?.id].some(team=>String(team)===String(id))&&String(g.fixture?.date||'').slice(0,10)<date).sort((a,b)=>Date.parse(b.fixture.date)-Date.parse(a.fixture.date)).slice(0,10);
 const details=games.map(g=>{const score=regulationScore(g);const home=Number(g.teams.home.id)===Number(id),scored=Number(home?score.home:score.away),conceded=Number(home?score.away:score.home);return {home,scored,conceded,points:scored>conceded?3:scored===conceded?1:0,draw:scored===conceded}});
 const avg=(arr,key)=>arr.length?arr.reduce((n,x)=>n+x[key],0)/arr.length:null;
 const home=details.filter(x=>x.home),away=details.filter(x=>!x.home);
 return {last5Points:details.slice(0,5).reduce((n,x)=>n+x.points,0),last5Played:details.slice(0,5).length,played:details.length,points:details.reduce((n,x)=>n+x.points,0),drawRate:avg(details,'draw'),scored:avg(details,'scored'),conceded:avg(details,'conceded'),homePlayed:home.length,awayPlayed:away.length,homePoints:avg(home,'points'),awayPoints:avg(away,'points'),homeScored:avg(home,'scored'),awayScored:avg(away,'scored'),homeConceded:avg(home,'conceded'),awayConceded:avg(away,'conceded'),last5Scored:avg(details.slice(0,5),'scored'),last5Conceded:avg(details.slice(0,5),'conceded')};
}
function ranks(standings,id){
 const groups=standings?.[0]?.league?.standings||[];
 const row=groups.flat().find(x=>Number(x.team?.id)===Number(id));
 return row?{rank:row.rank,points:row.points,played:row.all?.played,goalDiff:row.goalsDiff}:null;
}
async function evaluate(g,key,date,independent,additional,market){
 const h=g.teams.home,a=g.teams.away,isCup=g.league?.type==='Cup'||[1,2,3,4,5,81].includes(Number(g.league?.id));
 const historyPath=id=>'/fixtures?team='+id+(isCup?'&last=20':'&league='+g.league.id+'&season='+g.league.season+'&last=20');
 // Two required team histories; standings and H2H are optional, never a reason
 // to discard an otherwise analyzable fixture when the provider rate-limits.
 const [home,away]=await Promise.allSettled([api(historyPath(h.id),key),api(historyPath(a.id),key)]);
 if(home.status!=='fulfilled'||away.status!=='fulfilled')return {status:'providerError',picks:[],errorCode:String(home.status==='rejected'?home.reason?.message:away.reason?.message||'unknown').slice(0,160)};
 const allowable=rows=>rows.filter(x=>isDrawCompetition(x.league)&&(isCup||Number(x.league?.id)===Number(g.league.id)));
 const hf=form(allowable(home.value),h.id,date),af=form(allowable(away.value),a.id,date);
 // Only ask for optional standings when both sides have enough history.
 if(hf.played<3||af.played<3)return {status:'insufficientData',picks:[]};
 const standings=await api('/standings?league='+g.league.id+'&season='+g.league.season,key).catch(()=>[]);
 const hr=ranks(standings,h.id),ar=ranks(standings,a.id);


 const homeRate=hf.last5Points/Math.max(1,hf.last5Played*3),awayRate=af.last5Points/Math.max(1,af.last5Played*3);
 // Empirical pre-match Poisson estimate. Venue splits, season form and recent games
 // are shrunk toward neutral scoring rates to guard against small samples.
 const shrunk=(venue,overall,venueCount,recent)=>{
   const base=Number.isFinite(overall)?overall:1.3;
   const local=venueCount>=3&&Number.isFinite(venue)?venue:base;
   const measured=.58*local+.28*base+.14*(Number.isFinite(recent)?recent:base);
   const reliability=Math.min(1,(hf.played+af.played)/28);
   return measured*reliability+1.3*(1-reliability);
 };
 const hAttack=shrunk(hf.homeScored,hf.scored,hf.homePlayed,hf.last5Scored);
 const aDefence=shrunk(af.awayConceded,af.conceded,af.awayPlayed,af.last5Conceded);
 const aAttack=shrunk(af.awayScored,af.scored,af.awayPlayed,af.last5Scored);
 const hDefence=shrunk(hf.homeConceded,hf.conceded,hf.homePlayed,hf.last5Conceded);
 const bound=(v,lo,hi)=>Math.max(lo,Math.min(hi,v));
 let lambdaHome=bound((hAttack*.52+aDefence*.48)*1.06,.25,3.6);
 let lambdaAway=bound((aAttack*.52+hDefence*.48)*.95,.25,3.6);
 // When a separately authorized, reliably mapped second source is configured,
 // require reasonable agreement rather than blindly increasing a prediction score.
 const externalHome=externalTeamForm(additional,h.name,g.league.id,date,g.league.name,g.league.country),externalAway=externalTeamForm(additional,a.name,g.league.id,date,g.league.name,g.league.country);
 if(externalHome&&externalAway){lambdaHome=bound(lambdaHome*.85+(externalHome.scored+externalAway.conceded)/2*.15,.25,3.6);lambdaAway=bound(lambdaAway*.85+(externalAway.scored+externalHome.conceded)/2*.15,.25,3.6);}
 const independentFixture=independent?.fixtures?.get(String(g.fixture.id))||null;
 if(independentFixture){
   if(Math.abs(lambdaHome-independentFixture.expectedHomeGoals)>1.25||
      Math.abs(lambdaAway-independentFixture.expectedAwayGoals)>1.25)
     return {status:'sourceConflict',picks:[]};
   lambdaHome=bound(lambdaHome*.75+independentFixture.expectedHomeGoals*.25,.25,3.6);
   lambdaAway=bound(lambdaAway*.75+independentFixture.expectedAwayGoals*.25,.25,3.6);
 }
 const poisson=(n,lambda)=>{let p=Math.exp(-lambda);for(let k=1;k<=n;k++)p*=lambda/k;return p};
 let probHome=0,probDraw=0,probAway=0,weight=0;
 for(let x=0;x<=9;x++)for(let y=0;y<=9;y++){
  const p=poisson(x,lambdaHome)*poisson(y,lambdaAway);
  weight+=p;if(x>y)probHome+=p;else if(x===y)probDraw+=p;else probAway+=p;
 }
 if(!(weight>.98))return {status:'insufficientData',picks:[]};
 probHome/=weight;probDraw/=weight;probAway/=weight;
 const winProbs={home:probHome,draw:probDraw,away:probAway};
 const drawRate=(hf.drawRate+af.drawRate)/2;
 const picks=[];
 if(market==='win'){
  if(Math.abs(probHome-probAway)>.001){
   const home=probHome>probAway,probability=home?probHome:probAway;
   picks.push({type:home?'Heimsieg':'Auswärtssieg',team:(home?'1 · ':'2 · ')+(home?h.name:a.name),
    score:Math.round(probability*100),modelProbability:Math.round(probability*1000)/10,
    reason:'Erwartete Tore Heim/Gast '+lambdaHome.toFixed(2)+' / '+lambdaAway.toFixed(2)+' · Form aus '+hf.played+' und '+af.played+' Spielen.'});
  }
 }else{
  const score=100*(.80*probDraw+.15*drawRate+.05*(1-Math.abs(homeRate-awayRate)));
  picks.push({type:'Unentschieden',team:'X',score:Math.round(score),modelProbability:Math.round(probDraw*1000)/10,
   reason:'Erwartete Tore Heim/Gast '+lambdaHome.toFixed(2)+' / '+lambdaAway.toFixed(2)+' · Remisanteil der letzten Spiele '+Math.round(drawRate*100)+' %.'});
 const homeUnderdog=hr&&ar?Number(hr.rank)>=Number(ar.rank)+3:probHome+.15<probAway&&probHome<.4;
 const awayUnderdog=hr&&ar?Number(ar.rank)>=Number(hr.rank)+3:probAway+.15<probHome&&probAway<.4;
 // Outsiders are identified from standings or model strength differences.
 // Home/away momentum must support an upset; no purely high-price bets.
 if((homeUnderdog)&&hf.homePlayed>=3&&af.awayPlayed>=3&&hf.homePoints>=1.35&&hf.last5Points>=6&&probHome>=.21){
  const momentum=hf.homePoints-af.awayPoints;
  if(momentum>=.1){
   const rating=Math.min(84,42+(probHome-.21)*110+Math.min(8,momentum*8));
   picks.push({type:'Außenseiter-Sieg',team:'1 · '+h.name,score:Math.round(rating),modelProbability:Math.round(probHome*1000)/10,
    reason:'Tormodell Heimsieg '+Math.round(probHome*100)+' % (unkalibriert) · Heimform '+hf.homePoints.toFixed(2)+' gegen Auswärtsform '+af.awayPoints.toFixed(2)+' Pkt/Spiel · '+(hr&&ar?'Tabelle '+hr.rank+'/'+ar.rank:'Ohne verfügbare Ligatabelle')});
  }
 }
 if((awayUnderdog)&&af.awayPlayed>=3&&hf.homePlayed>=3&&af.awayPoints>=1.35&&af.last5Points>=6&&probAway>=.19){
  const momentum=af.awayPoints-hf.homePoints;
  if(momentum>=.1){
   const rating=Math.min(84,40+(probAway-.19)*115+Math.min(8,momentum*8));
   picks.push({type:'Außenseiter-Sieg',team:'2 · '+a.name,score:Math.round(rating),modelProbability:Math.round(probAway*1000)/10,
    reason:'Tormodell Auswärtssieg '+Math.round(probAway*100)+' % (unkalibriert) · Auswärtsform '+af.awayPoints.toFixed(2)+' gegen Heimform '+hf.homePoints.toFixed(2)+' Pkt/Spiel · '+(hr&&ar?'Tabelle '+hr.rank+'/'+ar.rank:'Ohne verfügbare Ligatabelle')});
  }
 }
 }
 return {status:picks.length?'candidate':'noSignal',picks:picks.map(p=>{
  // Poisson estimate is uncalibrated; H2H remains descriptive rather than an additive probability.
  // An analysis index of 100 could be mistaken for certainty; avoid that visual implication.
  return {...p,dataQuality:provisional,country:g.league.country,score:Math.max(0,Math.min(88,p.score)),externalForm:externalHome&&externalAway?{sources:[...new Set([...externalHome.sources,...externalAway.sources])],homeMatches:externalHome.played,awayMatches:externalAway.played,weight:.15}:null,independentEvidence:!!independentFixture,teamIds:{home:h.id,away:a.id},fixtureId:g.fixture.id,match:h.name+' – '+a.name,league:g.league.name,kickoff:g.fixture.date,homeForm:hf,awayForm:af,table:{home:hr,away:ar},goalModel:{home:lambdaHome,away:lambdaAway,probabilities:winProbs},h2h:null};
 }).sort((x,y)=>y.score-x.score)};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','s-maxage=900, stale-while-revalidate=300');
 const date=String(req.query?.date||''),count=Number(req.query?.count||6);
 const market=String(req.query?.market||'draw');
 if(!['draw','win'].includes(market))return res.status(400).json({error:'Unbekannte Auswahl'});
 if(!Number.isInteger(count)||count<(market==='win'?1:6)||count>20)return res.status(400).json({error:'6–20 Auswahlen wählen'});
 if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return res.status(400).json({error:'Ungültiges Datum'});
 const key=process.env.API_SPORTS_KEY;
 if(!key)return res.status(200).json({configured:false,picks:[],notice:'API-Sports-Zugang fehlt.'});
 try{
  const [independent,additional]=await Promise.all([getFlashscoreEvidence(date,'football'),getFootballEvidence(date)]);
  const fixtures=(await api('/fixtures?date='+date+'&timezone=Europe%2FBerlin',key)).filter(g=>isDrawCompetition(g.league)&&(!Number(req.query?.league)||Number(g.league.id)===Number(req.query.league))&&g.fixture?.status?.short==='NS'&&Date.parse(g.fixture.date)>Date.now());
  // Include all fixtures from the strict approved competition list, not only top-ranked leagues.
  const preferred=[78,79,135,39,61,140,307,2,3,1,4,5,88,94,40,136,62,141,203,179,180,113,114];
  const groups=new Map();
  for(const fixture of fixtures){
   const id=Number(fixture.league.id);
   if(!groups.has(id))groups.set(id,[]);
   groups.get(id).push(fixture);
  }
  const order=[...groups.keys()].sort((a,b)=>{
   const ai=preferred.indexOf(a),bi=preferred.indexOf(b);
   return (ai<0?999:ai)-(bi<0?999:bi)||a-b;
  });
  // All enabled competitions enter one common pool. Rotate over every league
  // before requesting another fixture from a league; do not omit small leagues.
  const selected=[];
  while(order.some(id=>groups.get(id).length)){
   for(const id of order){
    const fixture=groups.get(id).shift();
    if(fixture)selected.push(fixture);
   }
  }
  // Strict server budget avoids a 60-second HTTP timeout on busy days.
  // Unchecked fixtures remain visible as 'not_checked', never reported as analyzed.
  const results=new Array(selected.length);
  const started=Date.now(),budgetMs=42000,maxWorkers=2;
  let next=0;
  await Promise.all(Array.from({length:Math.min(maxWorkers,selected.length)},async()=>{
   while(next<selected.length){
    if(Date.now()-started>budgetMs-12500||providerCooldownUntil>Date.now())break;
    const index=next++;
    try{
     const game=selected[index];
     let result=await evaluate(game,key,date,independent,additional,market);
     if(result.status==='insufficientData'||result.status==='providerError'){
      const pick=await predictionPick(game,key,market).catch(()=>null);
      if(pick)result={status:'candidate',picks:[pick]};
     }
     results[index]={status:'fulfilled',value:result};
    }
    catch(reason){results[index]={status:'rejected',reason:String(reason?.message||reason).slice(0,160)}}
   }
  }));
  const considered=results.filter(Boolean).length;
  const leagueCoverage=order.map(id=>{
   const total=fixtures.filter(g=>Number(g.league.id)===id).length;
   const settled=selected.map((g,i)=>Number(g.league.id)===id?results[i]:null).filter(Boolean);
   const checked=settled.length;
   const evaluated=settled.filter(r=>r.status==='fulfilled'&&r.value?.status!=='providerError').length;
   const dataErrors=settled.filter(r=>r.status==='rejected'||r.value?.status==='providerError').length;
   return {leagueId:id,league:fixtures.find(g=>Number(g.league.id)===id)?.league?.name||'Liga',
    fixtures:total,checked,evaluated,dataErrors,
    status:checked===0?'not_checked':checked<total||dataErrors?'partial':'covered'};
  });
  const settledResults=results.filter(Boolean);
  const diagnostics={providerPaused:providerCooldownUntil>Date.now(),unprocessed:selected.length-considered,providerErrors:settledResults.filter(r=>r.status==='rejected'||r.value?.status==='providerError').length,insufficientData:settledResults.filter(r=>r.status==='fulfilled'&&r.value?.status==='insufficientData').length,noSignal:settledResults.filter(r=>r.status==='fulfilled'&&r.value?.status==='noSignal').length,sourceConflict:settledResults.filter(r=>r.status==='fulfilled'&&r.value?.status==='sourceConflict').length};
  const errorGroups=new Map();
  for(const result of settledResults){
   const raw=result.status==='rejected'?String(result.reason||'Unbekannt'):result.value?.status==='providerError'?String(result.value.errorCode||'Unbekannt'):null;
   if(!raw)continue;
   const type=/API_PAUSED/i.test(raw)?'Anbieterpause (nicht erneut angefragt)':/HTTP 429|rate.limit|requests limit/i.test(raw)?'Anfragelimit (429)':/HTTP 403|HTTP 401|subscription|plan|access/i.test(raw)?'API-Zugriff/Abonnement':/timeout|abort/i.test(raw)?'Zeitüberschreitung':/HTTP 5\d\d/i.test(raw)?'Anbieter-Serverfehler':/Antwortfehler/i.test(raw)?'API-Antwortfehler':raw.slice(0,95);
   errorGroups.set(type,(errorGroups.get(type)||0)+1);
  }
  diagnostics.errorReasons=[...errorGroups].sort((a,b)=>b[1]-a[1]).slice(0,6).map(([reason,count])=>({reason,count}));
  const preliminary=settledResults.filter(r=>r.status==='fulfilled').flatMap(r=>r.value?.picks||[]).sort((a,b)=>b.score-a.score);
  const seen=new Set();
  const candidates=preliminary.filter(p=>{
   if(seen.has(p.fixtureId)||Date.parse(p.kickoff)<=Date.now())return false;
   seen.add(p.fixtureId);return true;
  }).slice(0,count);
  const complete=candidates.length===count;
  const provisionalCandidates=candidates.filter(p=>p.dataQuality===provisional);
  const providerCandidates=candidates.filter(p=>p.dataQuality==='Anbieterprognose');
  const notice=!fixtures.length?'Keine kommenden Spiele in den ausgewählten Wettbewerben.':
   !candidates.length?diagnostics.providerErrors?'Spieldaten konnten nicht vollständig abgerufen werden.':'Für die kommenden Spiele fehlen verwertbare Form- oder Prognosedaten.':
   candidates.length+' von '+count+' ausgewählt · '+provisionalCandidates.length+' vorläufige Modellkandidaten.';
  return res.status(200).json({configured:true,date,market,additionalProviders:additional.providers,
   picks:complete?candidates:[],candidates,verifiedCandidates:[],provisionalCandidates:candidates,
   available:candidates.length,complete,count,diagnostics,leagueCoverage,coverageComplete:leagueCoverage.every(x=>x.status==='covered'),
   considered,totalFixtures:fixtures.length,updatedAt:new Date().toISOString(),notice:notice+(providerCandidates.length?' Davon '+providerCandidates.length+' aus Anbieterprognosen.':'')});
 }catch(e){return res.status(502).json({error:'Analyse derzeit nicht verfügbar',detail:String(e.message).slice(0,120)})}
}
