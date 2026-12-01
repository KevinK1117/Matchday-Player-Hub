// Birth country is not nationality. Never substitute nationality for a missing birthplace.
const cache=new Map();
export async function nhlBirthCountries(season){
 const key=String(season||'');if(!/^\d{8}$/.test(key))return new Map();
 const hit=cache.get(key);if(hit&&hit.until>Date.now())return hit.promise;
 const promise=(async()=>{
  try{
   const params=new URLSearchParams({limit:'-1',start:'0',cayenneExp:'seasonId='+key+' and gameTypeId=2'});
   const response=await fetch('https://api.nhle.com/stats/rest/en/skater/bios?'+params,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw Error('NHL bios unavailable');
   const data=await response.json();
   return new Map((data.data||[]).filter(p=>p.playerId&&(p.birthCountryCode||p.birthCountry)).map(p=>[String(p.playerId),p.birthCountryCode||p.birthCountry]));
  }catch{cache.delete(key);return new Map()}
 })();
 cache.set(key,{until:Date.now()+6*60*60*1000,promise});return promise;
}

 // The current NHL roster is a fallback only for clubs with missing birthplaces.
export async function fillNhlBirthCountries(players,countries,fetchJson){
 for(const player of players)player.birthCountry=player.birthCountry||countries.get(String(player.id))||null;
 const clubs=[...new Set(players.filter(p=>!p.birthCountry&&/^[A-Z]{3}$/.test(p.team||'')).map(p=>p.team))];
 let next=0;
 await Promise.all(Array.from({length:Math.min(2,clubs.length)},async()=>{
  while(next<clubs.length){
   const club=clubs[next++];
   try{
    const roster=await fetchJson('/roster/'+club+'/current');
    const map=new Map([...(roster.forwards||[]),...(roster.defensemen||[]),...(roster.goalies||[])].filter(p=>p.id||p.playerId).map(p=>[String(p.id||p.playerId),p.birthCountry||p.birthCountryCode||null]));
    for(const p of players)if(p.team===club&&!p.birthCountry)p.birthCountry=map.get(String(p.id))||null;
   }catch{/* Unavailable birthplace is left unknown. */}
  }
 }));
}
