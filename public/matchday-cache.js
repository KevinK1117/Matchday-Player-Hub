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
