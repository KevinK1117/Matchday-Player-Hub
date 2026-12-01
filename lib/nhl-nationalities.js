// NHL Stats REST explicitly distinguishes nationalityCode from birthCountryCode.
const cache=new Map();
export async function nhlNationalities(season){
 const key=String(season||'');if(!/^\d{8}$/.test(key))return new Map();
 const hit=cache.get(key);if(hit&&hit.until>Date.now())return hit.promise;
 const promise=(async()=>{
  try{
   const params=new URLSearchParams({limit:'-1',start:'0',cayenneExp:'seasonId='+key+' and gameTypeId=2'});
   const response=await fetch('https://api.nhle.com/stats/rest/en/skater/bios?'+params,{headers:{Accept:'application/json'},signal:AbortSignal.timeout(5000)});
   if(!response.ok)throw Error('NHL bios unavailable');
   const data=await response.json();
   return new Map((data.data||[]).filter(p=>p.playerId&&p.nationalityCode).map(p=>[String(p.playerId),p.nationalityCode]));
  }catch{cache.delete(key);return new Map()}
 })();
 cache.set(key,{until:Date.now()+6*60*60*1000,promise});return promise;
}
