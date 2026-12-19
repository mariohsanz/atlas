// Optional catalog-only experiment. No account scopes; session-only credentials.
const CLIENT='88c61b8ca93143338d0682ea712053c1', REDIRECT='https://mariohsanz.github.io/atlas/';
const KEY='atlas-spotify-session', PENDING='atlas-spotify-pkce';
let tokens=null, refreshing=null, generation=0, blockedUntil=0, quotaBlocked=false, error='';
try{const b=JSON.parse(localStorage.getItem('atlas-spotify-backoff')||sessionStorage.getItem('atlas-spotify-backoff')||'null');if(b?.until>Date.now()){blockedUntil=b.until;quotaBlocked=!!b.quota;}}catch{}
try{tokens=JSON.parse(sessionStorage.getItem(KEY)||'null')}catch{}
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const store=t=>{tokens=t;if(t)sessionStorage.setItem(KEY,JSON.stringify(t));else sessionStorage.removeItem(KEY);};
function notify(){document.dispatchEvent(new Event('atlas-spotify-status'))}
export function spotifyConnected(){return !!tokens?.access_token}
export function spotifyStatus(){return Date.now()<blockedUntil?(quotaBlocked?'Cuota Spotify agotada · espera hasta '+new Date(blockedUntil).toLocaleString('es-ES'):'Spotify · pausa temporal por límite de peticiones'):(error|| (spotifyConnected()?'Conectado · sesión de navegador':'No conectado'))}
export async function connectSpotify(){if(location.origin+location.pathname!==REDIRECT)throw Error('Abre ATLAS en su URL de GitHub Pages registrada.');const verifier=random(),state=random();const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const challenge=btoa(String.fromCharCode(...hash)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');sessionStorage.setItem(PENDING,JSON.stringify({verifier,state,created:Date.now()}));const p=new URLSearchParams({client_id:CLIENT,response_type:'code',redirect_uri:REDIRECT,state,code_challenge_method:'S256',code_challenge:challenge});location.assign('https://accounts.spotify.com/authorize?'+p);}
async function exchange(params){const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:CLIENT,...params}),signal:AbortSignal.timeout(15000),cache:'no-store'});if(!r.ok)throw Error('Spotify: autorización no disponible ('+r.status+').');const t=await r.json();if(!t.access_token)throw Error('Respuesta de autorización incompleta');return t;}
export async function finishSpotify(){const u=new URL(location.href),code=u.searchParams.get('code'),denied=u.searchParams.get('error'),state=u.searchParams.get('state');if(!code&&!denied)return;let p;try{p=JSON.parse(sessionStorage.getItem(PENDING)||'null')}catch{}sessionStorage.removeItem(PENDING);for(const k of ['code','state','error','error_description'])u.searchParams.delete(k);history.replaceState(null,'',u.pathname+u.search+u.hash);const g=generation;try{if(!p||p.state!==state||Date.now()-p.created>600000)throw Error('Sesión de autorización inválida o caducada.');if(denied)throw Error('Autorización cancelada.');const t=await exchange({grant_type:'authorization_code',code,redirect_uri:REDIRECT,code_verifier:p.verifier});if(g===generation){store({...t,expires:Date.now()+1000*t.expires_in});error='';}}catch(e){error=e.message;}notify();}
export function disconnectSpotify(){generation++;store(null);sessionStorage.removeItem(PENDING);error='';refreshing=null;catalogCache.clear();trackCache.clear();searchCache.clear();pumpRequests();notify();}
async function token(force=false){if(!tokens)throw Error('Spotify desconectado');if(!force&&tokens.expires>Date.now()+60000)return tokens.access_token;if(!refreshing){const g=generation,old=tokens.refresh_token;refreshing=(async()=>{try{if(!old)throw Error('Reconecta Spotify');const t=await exchange({grant_type:'refresh_token',refresh_token:old});if(g!==generation)throw Error('Sesión cerrada');store({...t,refresh_token:t.refresh_token||old,expires:Date.now()+1000*t.expires_in});return t.access_token;}catch(e){if(g===generation){store(null);error='Vuelve a conectar Spotify.';notify();}throw e;}finally{if(g===generation)refreshing=null;}})();}return refreshing;}
// Request-level scheduling: bounded concurrency, paced starts, shared backoff.
const REQUEST_CONCURRENCY=1, REQUEST_INTERVAL=350;
const requests=[],inflight=new Map();let activeRequests=0,nextStart=0,requestTimer=null;
const metrics={requests:0,sharedRequests:0,rateLimits:0,quotaLimits:0,requestMs:0,peakConcurrent:0};
export function spotifyPerformance(){return {...metrics,active:activeRequests,queued:requests.length,blockedUntil:blockedUntil>Date.now()?new Date(blockedUntil).toISOString():null};}
export function spotifyBlocked(){return blockedUntil>Date.now();}
window.addEventListener('storage',e=>{if(e.key==='atlas-spotify-backoff'&&e.newValue){try{const b=JSON.parse(e.newValue);if(b.until>blockedUntil){blockedUntil=b.until;quotaBlocked=!!b.quota;notify();pumpRequests();}}catch{}}});
function limitError(){return Error(quotaBlocked?'Spotify 429 · cuota agotada':'Spotify 429 · límite temporal');}
function pumpRequests(){
 if(requestTimer!==null){clearTimeout(requestTimer);requestTimer=null;}
 while(requests.length&&requests[0].generation!==generation)requests.shift().reject(Error('Sesión cerrada'));
 if(!requests.length||activeRequests>=REQUEST_CONCURRENCY)return;
 const now=Date.now();
 if(blockedUntil>now&&(quotaBlocked||blockedUntil-now>60000)){while(requests.length)requests.shift().reject(limitError());return;}
 const delay=Math.max(0,nextStart-now,blockedUntil-now);
 if(delay){requestTimer=setTimeout(pumpRequests,delay);return;}
 const j=requests.shift();activeRequests++;nextStart=now+REQUEST_INTERVAL;metrics.peakConcurrent=Math.max(metrics.peakConcurrent,activeRequests);
 Promise.resolve().then(j.run).then(j.resolve,j.reject).finally(()=>{activeRequests--;pumpRequests();});
 pumpRequests();
}
function scheduleRequest(run,g){return new Promise((resolve,reject)=>{if(g!==generation)return reject(Error('Sesión cerrada'));requests.push({run,resolve,reject,generation:g});pumpRequests();});}
async function attempt(path,g,forceToken){
 return scheduleRequest(async()=>{
  if(g!==generation)throw Error('Sesión cerrada');
  const access=await token(forceToken);if(g!==generation)throw Error('Sesión cerrada');
  // Token refresh may have overlapped a backoff in another request.
  if(Date.now()<blockedUntil)throw limitError();
  const start=performance.now();metrics.requests++;
  let r;try{r=await fetch('https://api.spotify.com/v1/'+path,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000),cache:'no-store'});}finally{metrics.requestMs+=performance.now()-start;}
  if(g!==generation)throw Error('Sesión cerrada');
  if(r.status===429){
   const seconds=Number(r.headers.get('Retry-After')||NaN),body=await r.json().catch(()=>({}));
   const quota=body.error?.reason==='QUOTA_EXCEEDED';metrics[quota?'quotaLimits':'rateLimits']++;
   const until=Date.now()+1000*Math.max(1,Number.isFinite(seconds)&&seconds>=0?seconds:60);
   quotaBlocked=(blockedUntil>Date.now()&&quotaBlocked)||quota;blockedUntil=Math.max(blockedUntil,until);
   try{localStorage.setItem('atlas-spotify-backoff',JSON.stringify({until:blockedUntil,quota:quotaBlocked}));}catch{}
   notify();return {status:429};
  }
  if(r.status===401)return {status:401,access};
  if(!r.ok)throw Error('Spotify '+r.status);
  return {status:r.status,data:await r.json()};
 },g);
}
async function apiRequest(path,g){
 let refreshed=false,force=false,retries=0;
 for(;;){
  if(g!==generation)throw Error('Sesión cerrada');
  const r=await attempt(path,g,force);force=false;
  if(r.status===401){if(refreshed)throw Error('Spotify 401 · reconecta Spotify');refreshed=true;force=tokens?.access_token===r.access;continue;}
  if(r.status===429){if(quotaBlocked||blockedUntil-Date.now()>60000||retries++>=2)throw limitError();continue;}
  if(blockedUntil&&blockedUntil<=Date.now()){blockedUntil=0;quotaBlocked=false;try{localStorage.removeItem('atlas-spotify-backoff');sessionStorage.removeItem('atlas-spotify-backoff');}catch{}notify();}
  return r.data;
 }
}
function api(path){const g=generation,k=JSON.stringify([g,path]);if(inflight.has(k)){metrics.sharedRequests++;return inflight.get(k);}const task=apiRequest(path,g);inflight.set(k,task);const done=()=>{if(inflight.get(k)===task)inflight.delete(k);};task.then(done,done);return task;}
// Shared entry point for batched ID lookups (spotifyBatch.js): same queue, token and backoff.
export function spotifyApi(path){return api(path);}
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
const safe=s=>String(s).replace(/["\\]/g,' ');
// Remove only recognized edition suffixes; retain meaningful title qualifiers.
const edition=/^(?:(?:\d{4}|\d{2}(?:st|nd|rd|th))\s+)?(?:remaster(?:ed)?|(?:stereo|mono|original|new)\s+mix|deluxe|expanded|anniversary|special|super deluxe)(?:\s+(?:edition|version|mix|remaster(?:ed)?|\d{4}|\d{2}(?:st|nd|rd|th)))*$/i;
function baseTitle(s){let t=norm(s),prev;do{prev=t;t=t.replace(/\s*[([]([^\])]+)[\])]\s*$/, (m,q)=>edition.test(q.trim())?'':m).replace(/\s+[-–—]\s+(.+)$/, (m,q)=>edition.test(q.trim())?'':m).trim();}while(t!==prev);return t;}
export function matchCatalog(items,artist,album){
 const candidates=(items||[]).filter(x=>info(x));
 if(!album){const exact=candidates.filter(x=>norm(x.name)===norm(artist));return exact.length===1?exact[0]:null;}
 const byArtist=candidates.filter(x=>x.artists?.some(a=>norm(a.name)===norm(artist)));
 const exact=byArtist.filter(x=>norm(x.name)===norm(album));
 const compatible=exact.length?exact:byArtist.filter(x=>baseTitle(x.name)===baseTitle(album));
 return compatible.find(x=>x.album_type==='album')||compatible[0]||null;
}
function info(x){const images=(x?.images||[]).filter(i=>/^https:\/\/[^/]+\//.test(i.url||'')).map(i=>({url:i.url,width:Number(i.width)||0,height:Number(i.height)||0}));const url=images.find(i=>i.width>=300)?.url||images[0]?.url,credit=x?.external_urls?.spotify;if(!url||!/^https:\/\/open\.spotify\.com\//.test(credit||''))return null;return {url,images,credit,spotify:true};}
const catalogCache=new Map(),trackCache=new Map(),searchCache=new Map();
// Only short-lived in-memory catalog results. Image URLs have a separate bounded cache.
function cached(map,key,fn,ttl=15*60000){
 const now=Date.now(),old=map.get(key);if(old&&old.until>now)return old.task;
 for(const [k,v] of map)if(v.until<=now)map.delete(k);
 const entry={until:Infinity,task:Promise.resolve().then(fn)};map.set(key,entry);
 entry.task.then(v=>{if(map.get(key)!==entry)return;if(!v){map.delete(key);return;}entry.until=Date.now()+ttl;while(map.size>256){const victim=[...map].find(([,e])=>e.until!==Infinity);if(!victim)break;map.delete(victim[0]);}},()=>{if(map.get(key)===entry)map.delete(key);});return entry.task;
}
// The context is populated only for the synthetic demo by the application.
let contextRows=null, context=new Map();
export function setCatalogContext(rows){if(rows===contextRows)return;contextRows=rows;context=new Map();catalogCache.clear();trackCache.clear();searchCache.clear();for(const r of rows){const a=norm(r.artist);if(!context.has(a))context.set(a,new Map());const albums=context.get(a),b=norm(r.album);if(!albums.has(b))albums.set(b,{title:r.album,uris:new Set()});if(/^spotify:track:[A-Za-z0-9]{22}$/.test(r.uri||''))albums.get(b).uris.add(r.uri.slice(14));}}
async function search(q,type,offset=0){const params=new URLSearchParams({q,type,limit:'10',market:'ES',offset:String(offset)});return (await api('search?'+params))[type+'s']||{};}
function albumSearch(artist,album){return cached(searchCache,JSON.stringify([generation,norm(artist),norm(album)]),async()=>(await search(`album:"${safe(album)}" artist:"${safe(artist)}"`,'album')).items||[]);}
async function byTrack(artist,album){const albums=context.get(norm(artist));const entries=album?[albums?.get(norm(album))]:[...(albums?.values()||[])];for(const e of entries.filter(Boolean).slice(0,3)){for(const id of [...e.uris].slice(0,2)){try{const t=await api('tracks/'+encodeURIComponent(id)+'?market=ES');const a=t.artists?.find(x=>norm(x.name)===norm(artist))||t.album?.artists?.find(x=>norm(x.name)===norm(artist));if(album&&t.album?.id&&a&&baseTitle(t.album.name)===baseTitle(album))return t.album;if(!album&&a?.id)return await api('artists/'+encodeURIComponent(a.id));}catch(e){if(/429|Límite|401|403/.test(e.message))throw e;}}}return null;}
async function resolveArtist(artist){const q=`artist:"${safe(artist)}"`;const first=await search(q,'artist');const exact=(first.items||[]).filter(x=>norm(x.name)===norm(artist));if(exact.length===1&&info(exact[0]))return exact[0];const albums=[...(context.get(norm(artist))?.values()||[])].slice(0,3);const ids=new Set();for(const a of albums){const matches=(await albumSearch(artist,a.title)).filter(x=>baseTitle(x.name)===baseTitle(a.title));const found=new Set(matches.flatMap(x=>(x.artists||[]).filter(y=>norm(y.name)===norm(artist)).map(y=>y.id)).filter(Boolean));if(found.size===1)ids.add([...found][0]);}if(ids.size===1){const id=[...ids][0];return exact.find(x=>x.id===id)||await api('artists/'+encodeURIComponent(id));}if(ids.size>1)return null;if(exact.length===1)return exact[0];const withImage=exact.filter(info);return withImage.length===1?withImage[0]:null;}
function catalog(artist,album){return cached(catalogCache,JSON.stringify([generation,artist,album||'']),async()=>{const direct=await byTrack(artist,album);if(direct)return direct;if(album)return matchCatalog(await albumSearch(artist,album),artist,album);return resolveArtist(artist);});}
export async function spotifyImage(artist,album){return info(await catalog(artist,album));}
export async function spotifyTracklist(artist,album){
 if(!spotifyConnected())throw Error('Spotify desconectado');
 const g=generation;const release=await catalog(artist,album);if(!release?.id)throw Error('No se encontró una edición compatible');
 return cached(trackCache,JSON.stringify([g,release.id]),async()=>{let offset=0,tracks=[];for(let page=0;page<100;page++){if(g!==generation)throw Error('Sesión cerrada');const j=await api(`albums/${encodeURIComponent(release.id)}/tracks?market=ES&limit=50&offset=${offset}`);if(!Array.isArray(j.items))throw Error('Respuesta incompleta');tracks.push(...j.items);if(!j.next)break;if(!j.items.length||page===99)throw Error('Tracklist incompleto');offset+=j.items.length;}if(!tracks.length||tracks.length<release.total_tracks)throw Error('Tracklist incompleto');tracks.sort((a,b)=>a.disc_number-b.disc_number||a.track_number-b.track_number);const multi=tracks.some(t=>t.disc_number>1);return {source:'Spotify',id:release.id,title:release.name,date:release.release_date||'',url:release.external_urls.spotify,tracks:tracks.map(t=>({title:t.name,length:t.duration_ms,number:multi?`${t.disc_number}.${t.track_number}`:t.track_number,uri:t.uri,url:t.external_urls?.spotify}))};});
}
