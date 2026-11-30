import {recentScorerForm, stabilizedShootingRate} from '../lib/scorer-analysis.js';
import {getPlayerXg} from '../lib/player-metrics.js';
import {buildNhlLines, hasNhlLineup} from '../public/nhl-lines.js';
import {nhlReference,scorerRole} from '../lib/lineup-reference.js';
const ROOT='https://api-web.nhle.com/v1';
const cache=new Map();
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms));
export const fetchJson=async(path)=>{const now=Date.now();const stored=cache.get(path);if(stored&&stored.expires>now)return stored.data;let r=await fetch(ROOT+path,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(12000)});if(r.status===429){if(stored)return stored.data;const err=new Error('NHL API 429: temporäre Anfragelimitierung');err.rateLimited=true;throw err}if(!r.ok){if(stored)return stored.data;throw Error(`NHL API ${r.status}`)}const data=await r.json();cache.set(path,{data,expires:now+(path.startsWith('/gamecenter/')?20000:path.startsWith('/score/')?30000:1800000)});if(cache.size>300)cache.delete(cache.keys().next().value);return data};
export const value=o=>typeof o==='string'?o:o?.default||o?.en||'';
const sec=v=>{if(typeof v==='number')return v;const m=/^(\d+):(\d\d)$/.exec(String(v||''));return m?+m[1]*60 + +m[2]:null};
export async function fetchBerlinSchedule(date){
 const d=new Date(date+'T12:00:00Z');if(!Number.isFinite(+d))throw Error('Ungültiges Datum');d.setUTCDate(d.getUTCDate()-1);
 const results=await Promise.allSettled([fetchJson('/score/'+date),fetchJson('/score/'+d.toISOString().slice(0,10))]);
 if(results.every(r=>r.status==='rejected'))throw results[0].reason;
 const games=[...new Map(results.filter(r=>r.status==='fulfilled').flatMap(r=>r.value.games||[]).map(g=>[g.id,g])).values()].filter(g=>new Intl.DateTimeFormat('en-CA',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(g.startTimeUTC))===date);
 return {games,partial:results.some(r=>r.status==='rejected')};
}
export default async function handler(req,res){
 res.setHeader('Cache-Control','s-maxage=900, stale-while-revalidate=1200');
 const count=Math.min(20,Math.max(6,Number.parseInt(req.query.count,10)||8));const date=String(req.query.date||'');if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return res.status(400).json({error:'Ungültiges Datum'});
 try{
  const schedule=await fetchBerlinSchedule(date);const games=(schedule.games||[]).map(g=>({id:g.id, start:g.startTimeUTC, state:g.gameState, away:g.awayTeam?.abbrev,home:g.homeTeam?.abbrev,awayName:value(g.awayTeam?.name)||g.awayTeam?.abbrev,homeName:value(g.homeTeam?.name)||g.homeTeam?.abbrev,awayScore:g.awayTeam?.score,homeScore:g.homeTeam?.score}));
  const upcoming=games.filter(g=>['FUT','PRE','SCHEDULED'].includes(g.state));
  const clubs=[...new Set(upcoming.flatMap(g=>[g.home,g.away]))].filter(Boolean);
  const clubStats=await Promise.allSettled(clubs.map(async club=>({club,data:await fetchJson('/club-stats/'+club+'/now')})));
  const players=[];
  for (let i=0;i<clubStats.length;i++){
   let r=clubStats[i];if(r.status!=='fulfilled')continue; const club=r.value.club;
   for(const p of r.value.data.skaters||[]){const gp=Number(p.gamesPlayed)||0,goals=Number(p.goals)||0,shots=p.shots==null?null:Number(p.shots);const ppgoals=p.powerPlayGoals==null?null:Number(p.powerPlayGoals);
    if(gp<1)continue;
    const goalsPerGame=goals/gp, shotsPerGame=shots==null?null:shots/gp;
    // Shrink early-season shooting percentage toward a conservative 10% baseline.
    // This avoids overrating players with a few goals on very few shots.
    const adjustedRate=stabilizedShootingRate({goals,shots},[],Infinity);
    const expectedGoalsPerGame=shotsPerGame==null?0:shotsPerGame*Math.min(.20,adjustedRate);
    const ppRole=ppgoals==null?0:Math.min(.12,ppgoals/Math.max(gp,1)*.20);
    const score=expectedGoalsPerGame;
    players.push({photo:p.headshot||null,id:p.playerId,firstName:value(p.firstName),lastName:value(p.lastName),name:[value(p.firstName),value(p.lastName)].filter(Boolean).join(' '),team:club,position:p.positionCode,GP:gp,goals,shots,ppgoals,goalsPerGame,shotsPerGame,score, xg:null,ppToi:null,toi:null});
   }
  }
  // Additional official NHL source: standings provide opponent goals against per game.
  // Optional, so a temporary NHL API outage does not fabricate an easy/hard opponent.
  let opponentDefenseAvailable=false;
  try{
    const table=await fetchJson('/standings/now');
    const defence=new Map();
    for(const row of table.standings||[]){
      const team=value(row.teamAbbrev)||value(row.teamName);
      const gp=Number(row.gamesPlayed),ga=Number(row.goalAgainst);
      if(team&&gp>0&&Number.isFinite(ga)&&ga>=0)defence.set(team,ga/gp);
    }
    for(const p of players){
      const game=upcoming.find(g=>g.home===p.team||g.away===p.team);
      const opp=game?(game.home===p.team?game.away:game.home):null;
      const goalsAgainst=opp?defence.get(opp):null;
      p.opponentGoalsAgainstPerGame=goalsAgainst??null;
      if(goalsAgainst!=null){
        const factor=Math.max(.83,Math.min(1.17,.84+goalsAgainst*.065));
        p.score*=factor;
        p.defenseAdjustment=Number(factor.toFixed(3));
        opponentDefenseAvailable=true;
      }
    }
  }catch{}
  players.sort((a,b)=>b.score-a.score || b.goals-a.goals);
  // A small worker pool keeps the NHL enrichment bounded and stops dispatching on rate limits.
  const shortlist=players.filter(p=>['L','R','LW','RW'].includes(p.position)).slice(0,24);
  const yr=Number(date.slice(0,4))-(Number(date.slice(5,7))<7?1:0);
  let stoppedForRateLimit=false;
  let nextPlayer=0;
  await Promise.all(Array.from({length:Math.min(2,shortlist.length)},async()=>{
   while(!stoppedForRateLimit&&nextPlayer<shortlist.length){
    const p=shortlist[nextPlayer++];
    try{
      const log=await fetchJson(`/player/${p.id}/game-log/${yr}${yr+1}/2`);
      Object.assign(p,recentScorerForm(log.gameLog||[],date));
      const entries=p.last10.slice(0,5);
      const landing=await fetchJson(`/player/${p.id}/landing`).catch(()=>null);
      if(landing?.currentTeamAbbrev){p.rosterChecked=true;if(landing.currentTeamAbbrev!==p.team){p.exclusionReason='Aktueller NHL-Kader widerspricht Teamzuordnung';p.rosterMismatch=true;}}
      p.shootingRate=stabilizedShootingRate(p,landing?.seasonTotals||[],Number(`${yr}${yr+1}`));
      if(p.shotsPerGame!=null){const defense=p.defenseAdjustment??1;p.score=p.shotsPerGame*p.shootingRate*defense;}
      p.xg=await getPlayerXg(p.id,'nhl',`${yr}${yr+1}`);
      p.xGPerGame=p.xg?.xGPerGame??null;
      p.highDangerChancesPerGame=p.xg?.highDangerChancesPerGame??null;
      // Optional shot-quality evidence; keep the estimate explicitly uncalibrated.
      if(p.xGPerGame!=null)p.score=.75*p.score+.25*p.xGPerGame;
      p.last5=entries.map(g=>({date:g.gameDate,goals:g.goals??null,shots:g.shots??null,toi:g.toi??null,powerPlayToi:g.powerPlayToi??null}));
      const times=entries.map(g=>sec(g.toi)).filter(v=>v!==null);
      p.toiLast5=times.length?times.reduce((a,b)=>a+b,0)/times.length:null;
      const power=entries.map(g=>sec(g.powerPlayToi)).filter(v=>v!==null);
      p.ppToiLast5=power.length?power.reduce((a,b)=>a+b,0)/power.length:null;
      p.last5Shots=entries.length&&entries.every(g=>g.shots!=null)?entries.reduce((a,g)=>a+Number(g.shots),0):null;
      p.last5Goals=entries.length&&entries.every(g=>g.goals!=null)?entries.reduce((a,g)=>a+Number(g.goals),0):null;
      p.participation=(log.gameLog||[]).some(g=>games.some(m=>String(m.id)===String(g.gameId)))?'Bestätigter Einsatz':'Einsatz nicht bestätigt';
    }catch(err){p.participation='Einsatz nicht bestätigt';p.last5=[];p.toiLast5=null;p.ppToiLast5=null;if(err.rateLimited)stoppedForRateLimit=true;}
    if(!stoppedForRateLimit)await pause(120);
   }
  }));
  // Re-rank with recent verified form and usage; unavailable detail adds no imaginary advantage.
  for(const p of players){
    if(p.last10?.length>=3){
      const n=p.last10.length;
      const shots=p.last10Shots==null?null:p.last10Shots/n;
      // Recent shooting volume matters more than a short-term scoring streak.
      const recentShotRate=shots==null?null:Math.min(8,shots);
      const seasonShotRate=p.shotsPerGame??0;
      if(recentShotRate!=null)p.score*=Math.max(.78,Math.min(1.25,.80+.20*recentShotRate/Math.max(1,seasonShotRate)));
      // Shot volume already reflects usage; do not penalize efficient forwards twice.
      // Power-play shots are already included in observed shot volume.
      // Recent goals are supporting evidence, not a dominant ranking driver.
      // Do not treat a short scoring streak as an independent shooting advantage.
    }
  }
  players.sort((a,b)=>b.score-a.score||b.goals-a.goals);
  for(const p of players){
    if(!p.participation)p.participation='Einsatz nicht bestätigt';
    const match=upcoming.find(g=>g.home===p.team||g.away===p.team);
    p.opponent=match?(match.home===p.team?match.away:match.home):null;p.fixtureId=match?.id??null;
  }
  const references=new Map(), projectedLines=new Map();let refNext=0;
  await Promise.all(Array.from({length:2},async()=>{
   while(refNext<clubs.length){
    const club=clubs[refNext++],game=upcoming.find(g=>g.home===club||g.away===club);
    const box=await fetchJson('/gamecenter/'+game.id+'/boxscore').catch(()=>null);
    const side=box?.playerByGameStats?.[box.homeTeam?.abbrev===club?'homeTeam':'awayTeam'];
    const previous=await nhlReference(club,game.start,fetchJson).catch(()=>null);
    references.set(club,side?.forwards?.length?{source:'current',side,date:game.start}:previous);
    // The pregame Aufstellungen tab uses the previous game as its reference.
    if(hasNhlLineup(previous?.side)){
     const lines=buildNhlLines(previous.side.forwards,previous.side.defense);
     projectedLines.set(club,new Map(lines.flatMap((line,index)=>line.forwards.filter(Boolean).map(player=>[String(player.playerId||player.id),index+1]))));
    }
   }
  }));
  for(const p of players){
   const ref=references.get(p.team),slot=ref?.side.forwards?.find(x=>String(x.playerId)===String(p.id));
   p.inLineup=Boolean(slot);
   p.lineupPosition=slot?.position||slot?.positionCode||p.position||null;
   p.lineupSource=slot?ref.source:'season';
   p.lineupReferenceDate=ref?.date||null;
   p.projectedLine=projectedLines.get(p.team)?.get(String(p.id))??null;
   if(p.lineupSource==='season')p.participation='Aufstellung offen · Saisonposition';
   if(!scorerRole(p,'nhl'))p.exclusionReason='Kein Außenstürmer in verfügbaren Kaderdaten';
  }
  const eligiblePlayers=players.filter(p=>p.inLineup&&!p.exclusionReason&&p.fixtureId!=null&&p.GP>=10&&p.goals>=3&&p.shotsPerGame>=1.5&&(req.query.confirmed!=='1'||p.participation==='Bestätigter Einsatz'));

  // Preserve the verified thresholds; show provider and selection coverage explicitly.
  const picked=eligiblePlayers.slice(0,count);
  const diagnostics={scheduledGames:upcoming.length,clubsRequested:clubs.length,clubsWithStats:clubStats.filter(x=>x.status==='fulfilled').length,clubsFailed:clubStats.flatMap((x,i)=>x.status==='rejected'?[clubs[i]]:[]),playersReceived:players.length,eligiblePlayers:eligiblePlayers.length,excludedPlayers:players.filter(p=>p.exclusionReason).length};
  return res.status(200).json({date,games,players:picked,allPlayers:players,eligible:eligiblePlayers.length,requested:count,diagnostics,method:'Schussbasiertes Modell mit langfristig geglätteter Trefferquote mit Schussvolumen der letzten zehn Spiele, Gegner-Gegentoren und optional verifiziertem Spieler-xG. Nur Außenstürmer zugelassen. Rangfolge und Poisson-Schätzung verwenden dieselbe erwartete Torrate; nicht kalibriert.',sources:['NHL Score API','NHL Club Stats API','NHL Player Game Logs',...(opponentDefenseAvailable?['NHL Official Standings: Gegentore']:[])],notice:'Teilnahme vor Spielbeginn nicht bestätigt. Letzte zehn Spiele nur soweit NHL API verfügbar; bei Limitierung fehlen einzelne Detailwerte. xG und hochwertige Torchancen nur bei verifizierten Anbieterwerten. Saisondurchschnitt ist aktueller API-Stand. Nur Spieler aus dem Spielkader oder aus der Aufstellung des letzten Spiels mit ausreichender Saisonstichprobe; keine erzwungene Spielverteilung.',issues:clubStats.filter(s=>s.status==='rejected').length,updatedAt:new Date().toISOString()});
 }catch(e){const limited=!!e.rateLimited;res.setHeader('Retry-After',limited?'180':'30');return res.status(limited?503:502).json({error:limited?'NHL API Anfragelimit erreicht':'NHL-Daten konnten nicht geladen werden',detail:limited?'NHL hat vorübergehend zu viele Anfragen registriert. Bitte in einigen Minuten erneut laden.':String(e.message||e)})}
}


