// Separate visual cache; never part of history backups. All operations fail open.
const DB='atlas-visual-archive', LIMIT=100*1024*1024, DAY=86400000;
const metrics={hits:0,writes:0,networkFallbacks:0,expired:0,evicted:0,compressed:0,skipped:0,skippedBySource:{},failuresByReason:{}};
const skippedKeys=new Set();
let dbPromise,serial=Promise.resolve(),generation=0;const inflight=new Map();
function db(){return dbPromise??=new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>{r.result.createObjectStore('images',{keyPath:'url'});r.result.createObjectStore('identities',{keyPath:'key'});};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('IndexedDB bloqueada'));});}
async function op(store,mode,fn){const d=await db();return new Promise((resolve,reject)=>{const t=d.transaction(store,mode),r=fn(t.objectStore(store));t.oncomplete=()=>resolve(r.result);t.onerror=t.onabort=()=>reject(t.error||r.error);});}
const all=()=>op('images','readonly',s=>s.getAll());
const del=url=>op('images','readwrite',s=>s.delete(url));
function locked(fn){const run=serial.catch(()=>{}).then(fn);serial=run.catch(()=>{});return run;}
export function imagePolicy(info,album){if(info.spotify)return album?{source:'spotify',ttl:12*3600000,compress:false}:null;
 // TheAudioDB permits copying its API artwork for development; third-party rights still apply.
 // Only explicitly CC0/public-domain artwork is recompressed, no cropping or overlays.
 if(info.source==='theaudiodb'&&globalThis.localStorage?.getItem('atlas-audio-local')==='yes'&&/^https:\/\/(?:www\.)?theaudiodb\.com\/artist\//.test(info.credit||''))return {source:'theaudiodb',ttl:7*DAY,compress:info.compressAuthorized===true};
 if(['theaudiodb','wikimedia'].includes(info.source)&&info.localAuthorized)return {source:info.source,ttl:30*DAY,compress:info.compressAuthorized===true};
 return null;
}
export async function identityGet(key){try{return (await op('identities','readonly',s=>s.get(key)))?.id||null;}catch{return null;}}
export async function identityPut(key,id){if(!/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(id||''))return;try{await op('identities','readwrite',s=>s.put({key,id}));}catch{}}
async function pruneUnlocked(extra=0){const rows=await all(),now=Date.now();let bytes=0;const good=[];for(const e of rows){if(e.until<=now){await del(e.url);metrics.expired++;}else{bytes+=e.blob.size;good.push(e);}}good.sort((a,b)=>a.access-b.access);for(const e of good){if(bytes+extra<=LIMIT)break;await del(e.url);bytes-=e.blob.size;metrics.evicted++;}return bytes;}
export async function pruneImages(){try{await locked(()=>pruneUnlocked());}catch{}}
export async function clearImages(source){generation++;try{await locked(async()=>{for(const e of await all())if(!source||e.source===source)await del(e.url);});}catch{}}
export async function clearArchive(){await clearImages();try{await op('identities','readwrite',s=>s.clear());}catch{}}
async function compress(blob){if(!globalThis.createImageBitmap)return blob;let bitmap;try{bitmap=await createImageBitmap(blob);const f=Math.min(1,256/Math.max(bitmap.width,bitmap.height));const c=document.createElement('canvas');c.width=Math.max(1,Math.round(bitmap.width*f));c.height=Math.max(1,Math.round(bitmap.height*f));c.getContext('2d').drawImage(bitmap,0,0,c.width,c.height);const out=await new Promise(r=>c.toBlob(r,'image/webp',.8));if(out?.type==='image/webp'&&out.size<blob.size){metrics.compressed++;return out;}return blob;}catch{return blob;}finally{bitmap?.close();}}
export async function storedImage(url,policy){if(!policy)return null;const key=policy.source+'|'+url;try{const e=await op('images','readonly',s=>s.get(key));if(e&&e.until>Date.now()&&e.source===policy.source){metrics.hits++;const gen=generation;if(Date.now()-e.access>60000)locked(async()=>{const current=await op('images','readonly',s=>s.get(key));if(current&&current.until===e.until&&gen===generation)await op('images','readwrite',s=>s.put({...current,access:Date.now()}));}).catch(()=>{});return e.blob;}}catch{}return null;}
const failedUntil=new Map();let downloads=0;const queue=[];
function pump(){while(downloads<3&&queue.length){const next=queue.shift();downloads++;next().finally(()=>{downloads--;pump();});}}
export function cacheImage(url,policy,source='unknown'){if(!policy){const k=source+' · licencia o política no habilitada',unique=k+'|'+url;if(!skippedKeys.has(unique)){skippedKeys.add(unique);metrics.skipped++;metrics.skippedBySource[k]=(metrics.skippedBySource[k]||0)+1;}return Promise.resolve();}const key=policy.source+'|'+url;if(inflight.has(key))return inflight.get(key);if((failedUntil.get(key)||0)>Date.now())return Promise.resolve();const gen=generation;
 const work=new Promise(resolve=>{queue.push(async()=>{try{if(gen!==generation)return;const e=await op('images','readonly',s=>s.get(key));if(e?.until>Date.now())return;
 const response=await fetch(url,{mode:'cors',credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.timeout(6000)});if(!response.ok)throw Error('HTTP '+response.status);let blob=await response.blob();if(!/^image\/(jpeg|png|webp|gif|avif)$/i.test(blob.type)||!blob.size||blob.size>5*1024*1024)throw Error('Formato o tamaño no admitido');if(policy.compress)blob=await compress(blob);if(gen===generation)await locked(async()=>{if(gen!==generation)return;await pruneUnlocked(blob.size);if(gen!==generation)return;await op('images','readwrite',s=>s.put({url:key,source:policy.source,blob,until:Date.now()+policy.ttl,access:Date.now()}));metrics.writes++;});
 }catch(e){metrics.networkFallbacks++;const reason=String(e?.message||e);const k=policy.source+' · '+reason;metrics.failuresByReason[k]=(metrics.failuresByReason[k]||0)+1;failedUntil.set(key,Date.now()+3600000);while(failedUntil.size>2000)failedUntil.delete(failedUntil.keys().next().value);}finally{resolve();}});});inflight.set(key,work);work.finally(()=>{if(inflight.get(key)===work)inflight.delete(key);});pump();return work;}
export async function discardImage(url,policy){if(!policy)return;try{await locked(()=>del(policy.source+'|'+url));}catch{}}
export async function archiveStatus(){await pruneImages();try{const rows=await all();const identities=await op('identities','readonly',s=>s.count());return {...metrics,entries:rows.length,bytes:rows.reduce((n,e)=>n+e.blob.size,0),limit:LIMIT,identities,persistent:await navigator.storage?.persisted?.()||false,bySource:rows.reduce((o,e)=>(o[e.source]=(o[e.source]||0)+1,o),{})};}catch{return {...metrics,entries:0,bytes:0,limit:LIMIT,identities:0,unavailable:true};}}
export async function requestPersistence(){try{return await navigator.storage?.persist?.()||false;}catch{return false;}}
export const binaryMetrics=()=>({...metrics});
