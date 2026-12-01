// Compare the last ten completed regulation results for the two teams.
export function hockeyResultPicks(fixtures, history, market, now=Date.now()){
 const candidates=[];
 for(const g of fixtures){
  if(g.fixture.status.short!=='NS'||!(Date.parse(g.fixture.date)>now))continue;
  function form(id){
   const seen=new Set();
   return history.filter(row=>{
    if(!row.id||seen.has(row.id)||!(Date.parse(row.date)<now)||![row.home,row.away].includes(id))return false;
    if(!['home','away','draw'].includes(row.result))return false;
    seen.add(row.id);return true;
   }).sort((a,b)=>Date.parse(b.date)-Date.parse(a.date)).slice(0,10)
    .map(row=>row.result==='draw'?0:row[row.result]===id?1:-1);
  }
  const home=form(g.teams.home.id),away=form(g.teams.away.id);
  if(Math.min(home.length,away.length)<3)continue;
  const rate=(rows,n)=>rows.filter(x=>x===n).length/rows.length;
  const advantage=(rate(home,1)-rate(home,-1)-rate(away,1)+rate(away,-1))/2;
  if(market==='win'&&Math.abs(advantage)<.001)continue;
  const draw=market==='draw',side=advantage>0?'home':'away';
  const strength=draw?(rate(home,0)+rate(away,0))/2:Math.abs(advantage);
  candidates.push({fixtureId:g.fixture.id,kickoff:g.fixture.date,league:g.league.name,
   match:g.teams.home.name+' – '+g.teams.away.name,team:draw?'X':(side==='home'?'1 · ':'2 · ')+g.teams[side].name,
   type:draw?'Unentschieden':side==='home'?'Heimsieg':'Auswärtssieg',sport:g.sport,
   score:Math.round(100*strength),dataQuality:'Ergebnisform',reason:'Nach 60 Minuten: Heimteam '+home.filter(x=>x===1).length+' Siege und '+home.filter(x=>x===0).length+' Remis aus '+home.length+' Spielen, Gastteam '+away.filter(x=>x===1).length+' Siege und '+away.filter(x=>x===0).length+' Remis aus '+away.length+' Spielen.'});
 }
 return candidates.sort((a,b)=>b.score-a.score||Date.parse(a.kickoff)-Date.parse(b.kickoff));
}
