const KEY='matchday-scorer-archive-v1', DAY=86400000;
const validSport=s=>s==='football'||s==='nhl';
export function createScorerArchive({storage,fetchResult,now=()=>Date.now()}){
 let entries=[],storageFailed=false,busy=false;
 try{const raw=JSON.parse(storage.getItem(KEY)||'[]');if(Array.isArray(raw))entries=raw.filter(x=>x&&validSport(x.sport)&&x.fixtureId&&x.playerId&&Number.isFinite(x.kickoff)&&Number.isInteger(x.rank)&&x.rank>=1&&x.rank<=10)}catch{storageFailed=true}
 function save(){try{storage.setItem(KEY,JSON.stringify(entries));storageFailed=false}catch{storageFailed=true}}
 function record(rows,sport){
  if(!validSport(sport)||!Array.isArray(rows))return;
  const time=now(),keys=new Set(entries.map(x=>x.sport+':'+x.fixtureId+':'+x.playerId));let changed=false;
  rows.slice(0,10).forEach((row,i)=>{
   const g=row.game,p=row.player,kickoff=Date.parse(g?.fixture?.date),fixtureId=String(g?.fixture?.id||''),playerId=String(p?.id||'');
   if(!/^\d{1,12}$/.test(fixtureId)||!/^\d{1,12}$/.test(playerId)||!Number.isFinite(kickoff)||kickoff<=time+300000||g.fixture.status?.short!=='NS'||row.seasonal||p.unavailable||p.exclusionReason)return;
   const key=sport+':'+fixtureId+':'+playerId;if(keys.has(key))return;keys.add(key);
   entries.push({sport,fixtureId,playerId,name:String(p.name||''),rank:i+1,kickoff,recordedAt:time,result:'pending'});changed=true;
  });
  if(changed)save();
 }
 function summary(days){
  const time=now(),cutoff=time-days*DAY;
  return ['football','nhl'].map(sport=>{
   const rows=entries.filter(x=>x.sport===sport&&x.kickoff>=cutoff&&x.recordedAt<=time);
   const tally=rs=>{const hits=rs.filter(x=>x.result==='hit').length,misses=rs.filter(x=>x.result==='miss').length,settled=hits+misses;return {hits,settled,rate:settled?100*hits/settled:null,pending:rs.filter(x=>x.result==='pending').length,void:rs.filter(x=>x.result==='void').length}};
   return {sport,...tally(rows),ranks:Array.from({length:10},(_,i)=>tally(rows.filter(x=>x.rank===i+1)))};
  });
 }
 async function refresh(){
  if(busy)return;busy=true;
  try{
   const time=now(),groups=new Map();
   for(const x of entries)if(x.result==='pending'&&x.kickoff+2*3600000<=time&&x.kickoff>=time-90*DAY&&(!x.checkedAt||time-x.checkedAt>=15*60000)){const k=x.sport+':'+x.fixtureId;if(!groups.has(k))groups.set(k,[]);groups.get(k).push(x)}
   for(const rows of [...groups.values()].sort((a,b)=>(a[0].checkedAt||0)-(b[0].checkedAt||0)).slice(0,8)){
    try{
     const data=await fetchResult(rows[0].sport,rows[0].fixtureId);
     if(data?.status==='final'&&Array.isArray(data.scorerIds)){const ids=new Set(data.scorerIds.map(String));for(const x of rows)x.result=ids.has(x.playerId)?'hit':'miss'}
     else if(data?.status==='void')for(const x of rows)x.result='void';
    }catch{/* leave pending */}
    for(const x of rows)x.checkedAt=time;save();
   }
  }finally{busy=false}
 }
 return {record,summary,refresh,get storageFailed(){return storageFailed}};
}
