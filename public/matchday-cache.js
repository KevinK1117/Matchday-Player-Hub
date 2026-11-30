const MAX_AGE=120_000;
const MAX_ENTRIES=8;
const STORAGE_KEY='matchday-snapshots-v1';

export function createSnapshotCache(storage, clock=Date.now){
 let entries={};
 try{entries=JSON.parse(storage?.getItem(STORAGE_KEY))||{}}catch{}
 return {
  read(key){
   const entry=entries[key];
   return entry&&clock()-entry.savedAt<MAX_AGE?entry.data:null;
  },
  write(key,data){
   entries[key]={savedAt:clock(),data};
   entries=Object.fromEntries(Object.entries(entries).filter(([,entry])=>clock()-entry.savedAt<MAX_AGE)
    .sort(([,a],[,b])=>b.savedAt-a.savedAt).slice(0,MAX_ENTRIES));
   try{storage?.setItem(STORAGE_KEY,JSON.stringify(entries))}catch{}
  },
  remove(key){
   delete entries[key];
   try{storage?.setItem(STORAGE_KEY,JSON.stringify(entries))}catch{}
  }
 };
}

const readTtl=new Map([
 ['table',120_000],['scorers',120_000],['leagues',300_000],['squad',120_000],
 ['del-standings',120_000],['lineup-reference',60_000],['player',120_000],
 ['player-form',120_000],['h2h-first-goal',120_000],['del-first-goal',120_000],
 ['openliga',30_000]
]);

export function createMatchdayReader(fetchResponse,clock=Date.now){
 const cache=new Map(),pending=new Map();
 return function read(query,sport){
  const endpoint=sport==='nhl'||sport==='del'?'/api/nhlcenter':'/api/matchcenter';
  const params=new URLSearchParams();
  for(const [key,value] of Object.entries(query||{}))if(value!=null)params.set(key,String(value));
  params.sort();
  const url=endpoint+'?'+params;
  const action=params.get('action');
  const ttl=action==='detail'&&params.get('formOnly')==='1'?60_000:readTtl.get(action)||0;
  const stored=cache.get(url);
  if(stored&&stored.expires>clock())return Promise.resolve(stored.data);
  if(pending.has(url))return pending.get(url);
  const work=(async()=>{
   let response;
   try{response=await fetchResponse(url,{cache:'no-store',credentials:'same-origin'})}
   catch(error){throw Error('API-Verbindung fehlgeschlagen ('+endpoint+'): '+String(error?.message||error))}
   let data;
   try{data=await response.json()}
   catch{throw Error('Ungültige API-Antwort ('+response.status+')')}
   if(!response.ok||data.error)throw Error(data.error||'Datenabruf fehlgeschlagen ('+response.status+')');
   if(ttl&&data.configured!==false){
    cache.delete(url);
    cache.set(url,{data,expires:clock()+ttl});
    if(cache.size>80)cache.delete(cache.keys().next().value);
   }
   return data;
  })().finally(()=>pending.delete(url));
  pending.set(url,work);
  return work;
 };
}
