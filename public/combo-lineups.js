export function createComboLineupCheck(game, date, get) {
 const sp=game.sport;
 const {home,away}=game.teams;
 const byTeam=new Map();
 let sharedLineups;
 return async scorer=>{
  const side=['home','away'].find(side=>{
   const team=game.teams[side];
   return sp==='nhl'
    ?team.abbrev!=null&&team.abbrev===scorer.teamAbbrev
    :team.id!=null&&String(team.id)===String(scorer.teamId);
  });
  if(!side||scorer.id==null)return false;
  if(!byTeam.has(side)){
   const team=game.teams[side];
   const players=(async()=>{
    if(sp==='del'){
     sharedLineups??=get({action:'ice-del-detail',date,home:home.name,away:away.name,start:game.fixture.date},sp);
     const lineup=(await sharedLineups).lineups?.[side==='home'?0:1];
     return ['current','last'].includes(lineup?.source)?lineup.rows.map(p=>p.id):[];
    }
    const id=game.fixture.id;
    if(sp==='nhl'){
     const r=await get({action:'lineup-reference',id,team:team.abbrev},sp);
     return (r.data?.side?.forwards||[]).map(p=>p.playerId);
    }
    sharedLineups??=get({action:'lineups',id},sp);
    const published=(await sharedLineups).data?.lineups?.find(row=>String(row.team?.id)===String(team.id)&&row.startXI?.length===11);
    if(published)return published.startXI.map(p=>p.player?.id);
    const r=await get({action:'lineup-reference',id,team:team.id},sp);
    return (r.data?.side?.startXI||[]).map(p=>p.player?.id);
   })().then(ids=>new Set(ids.filter(id=>id!=null).map(String))).catch(()=>new Set());
   byTeam.set(side,players);
  }
  return (await byTeam.get(side)).has(String(scorer.id));
 };
}
