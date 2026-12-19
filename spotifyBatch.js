// Spotify catalogue images resolved in batches from the track URIs already in the imported history.
// One representative track per album → GET /tracks (50 ids) → album art + artist ids → GET /artists (50 ids).
// No searches: every request is by ID, so a full history needs a few hundred calls instead of thousands.
// All calls go through spotify.js (same scheduler, token refresh and 429 backoff).
import {spotifyApi,spotifyConnected,spotifyBlocked} from './spotify.js?v=0.3.8.8';

const TTL=12*3600000;      // Positive results. Adjust to what Spotify's developer terms allow.
const MISS_TTL=12*3600000; // Tracks removed from Spotify, artists without images, etc.
const TRACKS=50, ARTISTS=50, WAIT=30;
const norm=s=>String(s||'').normalize('NFKC').replace(/[‘’]/g,"'").trim().toLowerCase();
const albumKey=(a,b)=>'album\u0000'+norm(a)+'\u0000'+norm(b);
const artistKey=a=>'artist\u0000'+norm(a);
const idKey=a=>'artist-id\u0000'+norm(a);
const URI=/^spotify:track:([A-Za-z0-9]{22})$/,SPOTIFY_ID=/^[A-Za-z0-9]{22}$/;

// ---------- Context: built from the imported rows ----------
let contextRows=null;
let albumTracks=new Map();   // albumKey → up to 2 track ids, most played first
let artistAlbums=new Map();  // norm(artist) → up to 3 albumKeys, most played first
let albumOrder=[];           // [{key,artist,album}] by plays, for the full build
export function hasBatchContext(){return albumTracks.size>0;}
export function canBatch(artist,album){return album?albumTracks.has(albumKey(artist,album)):artistAlbums.has(norm(artist));}
export function setBatchContext(rows){
 if(rows===contextRows)return;contextRows=rows;
 const plays=new Map(),meta=new Map();
 for(const r of rows||[]){
  const m=URI.exec(r.uri||'');if(!m||!r.artist||!r.album)continue;
  const k=albumKey(r.artist,r.album);let t=plays.get(k);
  if(!t){t=new Map();plays.set(k,t);meta.set(k,{artist:r.artist,album:r.album,n:0});}
  t.set(m[1],(t.get(m[1])||0)+1);meta.get(k).n++;
 }
 albumTracks=new Map();artistAlbums=new Map();
 albumOrder=[...meta].sort((a,b)=>b[1].n-a[1].n).map(([k,v])=>({key:k,artist:v.artist,album:v.album}));
 for(const {key:k,artist} of albumOrder){
  albumTracks.set(k,[...plays.get(k)].sort((a,b)=>b[1]-a[1]).slice(0,2).map(x=>x[0]));
  const a=norm(artist),list=artistAlbums.get(a)||[];if(list.length<3)list.push(k);artistAlbums.set(a,list);
 }
}

// ---------- Storage: IndexedDB with an in-memory mirror ----------
// Only URLs and IDs are stored here, never image files.
const DB='atlas-spotify-index';let dbPromise=null,loaded=null,writeTimer=null,pendingWrites=[];
const mem=new Map();
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('entries',{keyPath:'key'});r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('IndexedDB bloqueada'));});}
function load(){return loaded??=(async()=>{try{
 const d=await db();const rows=await new Promise((resolve,reject)=>{const q=d.transaction('entries').objectStore('entries').getAll();q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});
 const now=Date.now(),expired=[];for(const e of rows){if(e.until>now)mem.set(e.key,e);else expired.push(e.key);}
 if(expired.length){const s=d.transaction('entries','readwrite').objectStore('entries');for(const k of expired)s.delete(k);}
}catch{/* Storage unavailable: memory only. */}})();}
function recall(key){const e=mem.get(key);if(!e)return undefined;if(e.until<=Date.now()){mem.delete(key);return undefined;}return e.value;}
function remember(key,value,ttl){const e={key,value,until:Date.now()+ttl};mem.set(key,e);pendingWrites.push(e);writeTimer??=setTimeout(writeAll,500);}
async function writeAll(){writeTimer=null;const batch=pendingWrites;pendingWrites=[];if(!batch.length)return;try{const s=(await db()).transaction('entries','readwrite').objectStore('entries');for(const e of batch)s.put(e);}catch{}}
export async function clearSpotifyIndex(){mem.clear();pendingWrites=[];jobs.clear();try{(await db()).transaction('entries','readwrite').objectStore('entries').clear();}catch{}}

// ---------- Batching: many callers, one request per 50 ids ----------
function batcher(size,run){
 const queue=new Map();let timer=null,running=false;
 function flush(){
  timer=null;if(running||!queue.size)return;running=true;
  const ids=[...queue.keys()].slice(0,size),waiters=ids.map(id=>{const w=queue.get(id);queue.delete(id);return w;});
  run(ids).then(found=>ids.forEach((id,i)=>waiters[i].forEach(w=>w.resolve(found.get(id)??null))),
   e=>waiters.forEach(ws=>ws.forEach(w=>w.reject(e))))
  .finally(()=>{running=false;if(queue.size)timer??=setTimeout(flush,queue.size>=size?0:WAIT);});
 }
 return id=>new Promise((resolve,reject)=>{
  if(!SPOTIFY_ID.test(id||''))return resolve(null);
  let ws=queue.get(id);if(!ws)queue.set(id,ws=[]);ws.push({resolve,reject});
  if(running)return;
  if(queue.size>=size){clearTimeout(timer);timer=null;flush();}else timer??=setTimeout(flush,WAIT);
 });
}
// Spotify returns the objects in the same order as the ids (null for unknown ids).
const fetchTrack=batcher(TRACKS,async ids=>{const j=await spotifyApi('tracks?ids='+ids.join(','));const out=new Map();(j?.tracks||[]).forEach((t,i)=>{if(t)out.set(ids[i],t);});return out;});
const fetchArtist=batcher(ARTISTS,async ids=>{const j=await spotifyApi('artists?ids='+ids.join(','));const out=new Map();(j?.artists||[]).forEach((a,i)=>{if(a)out.set(ids[i],a);});return out;});

// ---------- Resolution ----------
function toInfo(x){
 const images=(x?.images||[]).filter(i=>/^https:\/\/[^/]+\//.test(i.url||'')).map(i=>({url:i.url,width:Number(i.width)||0,height:Number(i.height)||0}));
 const url=images.find(i=>i.width>=300)?.url||images[0]?.url,credit=x?.external_urls?.spotify;
 if(!url||!/^https:\/\/open\.spotify\.com\//.test(credit||''))return null;
 return {url,images,credit,spotify:true};
}
function artistIn(t,artist){const a=norm(artist);return t?.artists?.find(x=>norm(x.name)===a)||t?.album?.artists?.find(x=>norm(x.name)===a)||null;}
const jobs=new Map();
function once(key,fn){if(jobs.has(key))return jobs.get(key);const p=fn().finally(()=>{if(jobs.get(key)===p)jobs.delete(key);});jobs.set(key,p);return p;}
// Read one track: store its album art and the artist id it reveals.
function learn(t,artist,albumK){
 const a=artistIn(t,artist);if(a?.id)remember(idKey(artist),a.id,TTL);
 const info=toInfo(t?.album);if(info&&albumK&&recall(albumK)===undefined)remember(albumK,info,TTL);
 return {info,artistId:a?.id||null};
}
async function resolveAlbum(artist,album){
 const k=albumKey(artist,album);await load();const known=recall(k);if(known!==undefined)return known;
 return once(k,async()=>{
  for(const id of albumTracks.get(k)||[]){const t=await fetchTrack(id);if(!t?.album)continue;const {info}=learn(t,artist,null);if(info){remember(k,info,TTL);return info;}}
  remember(k,null,MISS_TTL);return null;
 });
}
async function resolveArtist(artist){
 const k=artistKey(artist);await load();const known=recall(k);if(known!==undefined)return known;
 return once(k,async()=>{
  let id=recall(idKey(artist));
  if(!id)search:for(const ak of artistAlbums.get(norm(artist))||[])for(const tid of albumTracks.get(ak)||[]){const t=await fetchTrack(tid);if(!t)continue;id=learn(t,artist,ak).artistId;if(id)break search;}
  const info=id?toInfo(await fetchArtist(id)):null;
  remember(k,info,info?TTL:MISS_TTL);return info;
 });
}
// Returns {url,images,credit,spotify:true} or null. Throws on 429/401 so the caller can back off.
export async function spotifyBatchImage(artist,album){
 if(!spotifyConnected()||!canBatch(artist,album))return null;
 return album?resolveAlbum(artist,album):resolveArtist(artist);
}

// ---------- Optional full build: every album, then every artist ----------
// From the console: await atlasSpotifyIndex(p=>console.log(p))
let building=null;
const WINDOW=400; // Tasks in flight: enough that retries and stragglers share full 50-id batches.
async function pool(tasks,state,report,ok){
 let next=0;
 const worker=async()=>{while(next<tasks.length&&!state.stopped){if(!ok()){state.stopped=true;break;}const fn=tasks[next++];try{await fn();}catch{state.errors++;}state.done++;if(state.done%50===0)report();}};
 await Promise.all(Array.from({length:Math.min(WINDOW,tasks.length)},worker));report();
}
export function buildSpotifyIndex(onProgress=()=>{}){
 return building??=(async()=>{
  const artists=[...new Map(albumOrder.map(x=>[norm(x.artist),x.artist])).values()];
  const state={done:0,total:albumOrder.length+artists.length,albums:albumOrder.length,artists:artists.length,errors:0,stopped:false};
  const report=()=>{try{onProgress({...state});}catch{}};
  const ok=()=>spotifyConnected()&&!spotifyBlocked();
  try{
   await load();
   await pool(albumOrder.map(x=>()=>resolveAlbum(x.artist,x.album)),state,report,ok);
   if(!state.stopped)await pool(artists.map(a=>()=>resolveArtist(a)),state,report,ok);
  }finally{building=null;}
  return state;
 })();
}
globalThis.atlasSpotifyIndex=buildSpotifyIndex;
