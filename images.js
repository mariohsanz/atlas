import {spotifyImage,spotifyConnected,spotifyPerformance,spotifyBlocked} from './spotify.js?v=0.3.8.5';
const wiki={'Radiohead':'Radiohead','Queens of the Stone Age':'Queens_of_the_Stone_Age','Arctic Monkeys':'Arctic_Monkeys','Pink Floyd':'Pink_Floyd','Nirvana':'Nirvana_(band)','Soundgarden':'Soundgarden','Massive Attack':'Massive_Attack','Portishead':'Portishead_(band)','Miles Davis':'Miles_Davis','Daft Punk':'Daft_Punk','Tool':'Tool_(band)','Kyuss':'Kyuss'};
const clean=s=>s.replace(/["\\]/g,' ');
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const lanes=new Map(),providerStats={};
function metric(name){return providerStats[name]??={requests:0,success:0,errors:0,misses:0,ms:0,queueMs:0,cacheHits:0};}
export function paced(name,ms,fn){
 const prev=lanes.get(name)||Promise.resolve(),queued=performance.now();let next;
 const result=prev.catch(()=>{}).then(async()=>{const m=metric(name);m.queueMs+=performance.now()-queued;const start=performance.now();m.requests++;try{const value=await fn();m.success++;return value;}catch(e){m.errors++;throw e;}finally{m.ms+=performance.now()-start;next=Math.max(0,ms-(performance.now()-start));}});
 lanes.set(name,result.catch(()=>{}).then(()=>pause(next||0)));return result;
}
const backoffs=new Map();
async function json(url){const host=new URL(url).hostname;if((backoffs.get(host)||0)>Date.now())throw Error('Proveedor en pausa');const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(r.status===429||r.status===503){const n=Number(r.headers.get('Retry-After')||60);backoffs.set(host,Date.now()+1000*(Number.isFinite(n)?Math.max(1,n):60));}if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
export function musicbrainzRequest(url){return paced('mb',1100,()=>json(url));}
async function mb(path,params){const u=new URL('https://musicbrainz.org/ws/2/'+path);u.search=new URLSearchParams({...params,fmt:'json'});return musicbrainzRequest(u);}
async function audioArtist(a){const u=new URL('https://www.theaudiodb.com/api/v1/json/123/search.php');u.searchParams.set('s',a);const j=await paced('audio',2100,()=>json(u));const hits=(j.artists||[]).filter(x=>norm(x.strArtist)===norm(a));if(hits.length!==1)return null;return hits[0];}
async function fanArtist(a,record){const k=sessionStorage.getItem('atlas-fanart-key');if(!k)return null;let id=record?.strMusicBrainzID;if(!id){const j=await mb('artist/',{query:`artist:"${clean(a)}"`,limit:'10'});const exact=(j.artists||[]).filter(x=>norm(x.name)===norm(a));if(exact.length!==1)return null;id=exact[0].id;}if(!/^[a-f0-9-]{36}$/i.test(id||''))return null;const u=new URL('https://webservice.fanart.tv/v3/music/'+id);u.searchParams.set('api_key',k);const j=await paced('fanart',1100,()=>json(u));const image=(j.artistthumb||[]).sort((a,b)=>Number(b.likes)-Number(a.likes))[0];return image?.url?{url:image.url.replace(/^http:/,'https:'),credit:'https://fanart.tv/artist/'+id+'/',source:'fanart'}:null;}
async function wikiArtist(artist){const p=wiki[artist]||artist;const u=new URL('https://en.wikipedia.org/w/api.php');u.search=new URLSearchParams({action:'query',titles:p,redirects:'1',prop:'pageimages|pageprops|description',piprop:'thumbnail|name',pithumbsize:'320',format:'json',origin:'*',pilicense:'free'});const j=await paced('wikimedia',350,()=>json(u));const page=Object.values(j.query.pages)[0];return page.thumbnail&&!page.pageprops?.disambiguation&&(wiki[artist]||/band|music|singer|rapper|musician|DJ|record producer|guitarist|composer|vocalist|hip hop|rock group/i.test(page.description||''))?{url:page.thumbnail.source,credit:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(page.pageimage),source:'wikimedia'}:null;}
async function cover(artist,album){const j=await mb('release-group/',{query:`releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`,limit:'10'});const hits=(j['release-groups']||[]).filter(x=>norm(x.title)===norm(album)&&x['artist-credit']?.some(a=>norm(a.name)===norm(artist)));if(hits.length!==1)return null;const g=hits[0];return {url:`https://coverartarchive.org/release-group/${g.id}/front-250`,credit:`https://musicbrainz.org/release-group/${g.id}`,source:'coverart',edition:'canonical'};}
async function fallback(artist,album){if(album)return cover(artist,album);return wikiArtist(artist);}
// Metadata only, short-lived, bounded, and never shared with a real-history Spotify lookup.
const STORAGE='atlas-image-cache-0385',TTL=12*60*60*1000,MAX=1000;
// Conservative temporary lifetimes; third-party artwork is not copied into storage.
const ttlFor=i=>i.spotify?TTL:i.source==='wikimedia'?24*3600000: i.source==='coverart'?24*3600000:TTL;
const NEG='atlas-image-negative-0385';
const metadata=new Map(),negative=new Map();let flushTimer=null;
const stats={memoryHits:0,persistentHits:0,sharedJobs:0,lookups:0,spotifyLookups:0,fallbackLookups:0,lookupMs:0,imagesLoaded:0,imageMs:0,imageErrors:0};
function prune(){const now=Date.now();for(const [k,e] of metadata)if(e.until<=now)metadata.delete(k);for(const [k,t] of negative)if(t<=now)negative.delete(k);while(metadata.size>MAX)metadata.delete(metadata.keys().next().value);}
function flush(){if(flushTimer!==null){clearTimeout(flushTimer);flushTimer=null;}prune();try{localStorage.setItem(STORAGE,JSON.stringify([...metadata].map(([k,e])=>[k,{until:e.until,info:e.info}])));localStorage.setItem(NEG,JSON.stringify([...negative].slice(-2000)));}catch{/* Storage unavailable: in-memory cache still works. */}}
function saveSoon(){if(flushTimer===null)flushTimer=setTimeout(flush,150);}
try{for(const [k,e] of JSON.parse(localStorage.getItem(STORAGE)||localStorage.getItem('atlas-image-cache-0384')||localStorage.getItem('atlas-image-cache-0383')||'[]'))if(typeof k==='string'&&(!k.startsWith('["fallback",')||e.info?.source)&&e?.until>Date.now()&&e?.info?.url&&e.info.credit)metadata.set(k,{...e,persisted:true});}catch{}try{for(const [k,t] of JSON.parse(localStorage.getItem(NEG)||'[]'))if(typeof k==='string'&&t>Date.now())negative.set(k,t);}catch{}prune();flush();
window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else {prune();saveSoon();}});
const key=(sp,a,b)=>JSON.stringify([sp?'spotify':'fallback',a,b]);
function get(k){const e=metadata.get(k);if(!e)return null;if(e.until<=Date.now()){metadata.delete(k);saveSoon();return null;}stats[e.persisted?'persistentHits':'memoryHits']++;e.persisted=false;metadata.delete(k);metadata.set(k,e);return e.info;}
function put(k,info){if(!info)return;metadata.delete(k);metadata.set(k,{until:Date.now()+ttlFor(info),info,persisted:false});negative.delete(k);prune();saveSoon();}
function remove(k){metadata.delete(k);saveSoon();}
function purgeSpotify(){for(const k of metadata.keys())if(k.startsWith('["spotify",'))metadata.delete(k);for(const k of negative.keys())if(k.startsWith('["spotify",'))negative.delete(k);flush();}
function enabled(){return localStorage.getItem('atlas-images')==='yes'||(document.body.dataset.spotifyDemo==='yes'&&spotifyConnected());}
function useSpotify(){return document.body.dataset.spotifyDemo==='yes'&&spotifyConnected();}
let epoch=0,lastConnected=spotifyConnected(),lastMode=null,lastExternal=null;
const jobs=new Map(),waiting=new Set(),pending=new Set(),elementJobs=new WeakMap();let workers=0,pumpScheduled=false;const activeByKind={artist:0,album:0};
const fallbackTasks=new Map();
const providerKey=(name,a,b='')=>JSON.stringify(['provider',name,a,b]);
function rememberMiss(k,ms){negative.set(k,Date.now()+ms);saveSoon();}
function provider(name,a,b,fn){const k=providerKey(name,a,b),hot=get(k);if(hot){metric(name).cacheHits++;return Promise.resolve(hot);}if((negative.get(k)||0)>Date.now())return Promise.resolve(null);if(fallbackTasks.has(k)){stats.sharedJobs++;return fallbackTasks.get(k);}const task=Promise.resolve().then(async()=>{if(localStorage.getItem('atlas-images')!=='yes')return null;try{const result=await fn();if(localStorage.getItem('atlas-images')!=='yes')return null;if(result)put(k,result);else{metric(name).misses++;rememberMiss(k,6*3600000);}return result;}catch(e){console.debug('[ATLAS provider]',name,e.message);return null;}});fallbackTasks.set(k,task);task.finally(()=>{if(fallbackTasks.get(k)===task)fallbackTasks.delete(k);});return task;}
function fallbackShared(a,b){const k=key(false,a,b),hot=get(k);if(hot)return Promise.resolve(hot);return provider(b?'coverart':'wikimedia',a,b,()=>fallback(a,b)).then(info=>{if(info)put(k,info);return info;});}
function audioShared(a){return provider('theaudiodb',a,'',async()=>{const r=await audioArtist(a);if(!r)return null;return {url:/^https:\/\//.test(r.strArtistThumb||'')?r.strArtistThumb:'',credit:'https://www.theaudiodb.com/artist/'+encodeURIComponent(r.idArtist),source:'theaudiodb',spotifyUrl:spotifyURL(r.strSpotifyID,'artist'),mbid:r.strMusicBrainzID};});}
function fanShared(a,r){if(!sessionStorage.getItem('atlas-fanart-key'))return Promise.resolve(null);return provider('fanart',a,'',()=>fanArtist(a,{strMusicBrainzID:r?.mbid}));}
export function spotifyURL(value,type){if(typeof value!=='string')return null;const m=value.match(new RegExp('^(?:https://open\\.spotify\\.com/'+type+'/|spotify:'+type+':)?([A-Za-z0-9]{22})(?:[?#].*)?$'));return m?'https://open.spotify.com/'+type+'/'+m[1]:null;}
export function destination(j,info){const type=j.b?'album':'artist';const known=spotifyURL(info?.spotifyUrl,type)||spotifyURL(info?.spotify?info.credit:null,type)||(j.sp?spotifyURL(get(key(true,j.a,j.b))?.credit,type):null);return known?{url:known,exact:true}:{url:'https://open.spotify.com/search/'+encodeURIComponent(j.a+(j.b?' '+j.b:'')),exact:false};}
function chooseImage(info,el){const rect=el.getBoundingClientRect(),dpr=Math.max(1,window.devicePixelRatio||1),target=Math.ceil(Math.max(rect.width,rect.height,44)*dpr);const variants=(info.images||[]).filter(x=>x.url&&x.width>0&&x.height>0).sort((a,b)=>Math.min(a.width,a.height)-Math.min(b.width,b.height));return (variants.find(x=>Math.min(x.width,x.height)>=target)||variants.at(-1))?.url||info.url;}
function valid(el,j){return el.isConnected&&enabled()&&epoch===j.epoch&&elementJobs.get(el)===j&&useSpotify()===j.sp;}
function paint(el,j,info){return new Promise(resolve=>{
 if(!info||!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
 const url=chooseImage(info,el);if(el.dataset.imageUrl===url&&el.querySelector('img:not(.spotify-mark)')){resolve(true);return;}
 const img=new Image(),start=performance.now();img.alt=j.a+(j.b?' · '+j.b:'');img.loading='eager';img.decoding='async';img.referrerPolicy='no-referrer';
 img.onerror=()=>{stats.imageErrors++;resolve(false);};
 img.onload=()=>{if(!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
  stats.imagesLoaded++;stats.imageMs+=performance.now()-start;
  const link=document.createElement('a'),dest=destination(j,info);link.href=dest.url;link.target='_blank';link.rel='noopener noreferrer';link.title=(dest.exact?'Abrir en Spotify':'Buscar en Spotify')+' · Imagen: '+(info.source||'Spotify');link.append(img);
  if(info.spotify){link.className='spotify-art';const mark=document.createElement('img');mark.className='spotify-mark';mark.alt='Spotify';mark.src='https://developer-assets.spotifycdn.com/images/guidelines/design/icon-framed.svg';mark.onerror=()=>mark.replaceWith(document.createTextNode('Spotify'));const credit=document.createElement('span');credit.className='spotify-credit';credit.append(mark);link.append(credit);}
  el.replaceChildren(link);if(!info.spotify&&info.credit){const credit=document.createElement('a');credit.href=info.credit;credit.target='_blank';credit.rel='noopener noreferrer';credit.className='image-attribution';credit.title='Fuente de la imagen: '+(info.source||'externa');credit.setAttribute('aria-label',credit.title);credit.textContent='↗';el.append(credit);}el.dataset.imageSource=info.spotify?'spotify':info.source||'wikimedia';el.dataset.imageUrl=url;resolve(true);
 };img.src=url;
});}
function position(el){const r=el.getBoundingClientRect(),h=window.innerHeight,w=window.innerWidth,dialog=el.closest('dialog[open]');const distance=Math.max(0,-r.bottom,r.top-h,-r.right,r.left-w);return distance+(dialog? -10000:document.querySelector('dialog[open]')?10000:0);}
function observe(el){if(!pending.has(el)){pending.add(el);observer.observe(el);}}
function enqueue(el){
 if(!el.isConnected||!enabled())return;
 const a=el.dataset.imageArtist,b=el.dataset.imageAlbum||'',sp=useSpotify(),k=key(sp,a,b);
 if(elementJobs.has(el)&&elementJobs.get(el).epoch===epoch)return;
 if(el.dataset.imageSource==='spotify'&&sp&&el.dataset.imageUrl)return;
 const existing=jobs.get(k);if(existing&&existing.epoch===epoch){existing.els.add(el);elementJobs.set(el,existing);stats.sharedJobs++;return;}
 const j={a,b,sp,k,epoch,els:new Set([el])};elementJobs.set(el,j);jobs.set(k,j);
 const hot=cachedImage(j);if(hot?.url){deliver(j,hot);return;}waiting.add(j);schedulePump();
}
function schedulePump(){if(!pumpScheduled){pumpScheduled=true;queueMicrotask(()=>{pumpScheduled=false;pump();});}}
function finish(j){if(jobs.get(j.k)===j)jobs.delete(j.k);for(const el of j.els)if(elementJobs.get(el)===j)elementJobs.delete(el);}
function pump(){
 while(waiting.size){
  let best=null,priority=Infinity;
  for(const j of waiting){
   if(j.epoch!==epoch){waiting.delete(j);finish(j);continue;}
   for(const el of j.els){if(!valid(el,j)){j.els.delete(el);continue;}const r=el.getBoundingClientRect();if(r.top>window.innerHeight+200||r.bottom< -200||r.left>window.innerWidth+200||r.right< -200){j.els.delete(el);if(elementJobs.get(el)===j)elementJobs.delete(el);observe(el);}}
   if(!j.els.size){waiting.delete(j);finish(j);continue;}
   if(activeByKind[j.b?'album':'artist']>=12)continue;const p=Math.min(...[...j.els].map(position));if(p<priority){priority=p;best=j;}
  }
  if(!best)return;waiting.delete(best);workers++;const kind=best.b?'album':'artist';activeByKind[kind]++;
  // Release lookup slots before downloading images or waiting for slower fallback providers.
  lookup(best).then(info=>deliver(best,info),()=>deliver(best,null)).finally(()=>{workers--;activeByKind[kind]--;schedulePump();});
 }
}
function cachedImage(j){const external=localStorage.getItem('atlas-images')==='yes';return (!j.b&&external&&get(JSON.stringify(['primary-artist',j.a])))||get(j.k)||(external&&get(key(false,j.a,j.b)));}
async function lookup(j){
 const external=localStorage.getItem('atlas-images')==='yes',primaryKey=JSON.stringify(['primary-artist',j.a]);
 const hot=cachedImage(j);if(hot?.url)return hot;
 if(!j.b&&external){const audio=await audioShared(j.a);if(j.epoch!==epoch)return null;if(audio?.url){put(primaryKey,audio);return audio;}const fan=await fanShared(j.a,audio);if(j.epoch!==epoch)return null;if(fan?.url){put(primaryKey,fan);return fan;}}
 if(!j.sp||spotifyBlocked()||(negative.get(j.k)||0)>Date.now())return null;
 const start=performance.now();stats.lookups++;stats.spotifyLookups++;
 try{const info=await spotifyImage(j.a,j.b);if(j.epoch===epoch&&useSpotify()){if(info)put(j.k,info);else rememberMiss(j.k,3600000);}return info;}
 catch(e){console.debug('[ATLAS images] Spotify:',e.message);return null;}
 finally{stats.lookupMs+=performance.now()-start;}
}
function deliver(j,info){
 // Deliberately detached from the lookup worker: image downloads and fallback are separate.
 (async()=>{
  if(j.epoch!==epoch)return;
  if(!info&&localStorage.getItem('atlas-images')==='yes')info=await fallbackShared(j.a,j.b);
  if(!info)return;
  const painted=new Set();
  // Consumers can join a shared job while the first image is being decoded.
  while(true){const els=[...j.els].filter(el=>!painted.has(el)&&valid(el,j));if(!els.length)break;els.forEach(el=>painted.add(el));await Promise.all(els.map(async el=>{const ok=await paint(el,j,info);if(!ok&&valid(el,j)&&localStorage.getItem('atlas-images')==='yes'){remove(j.k);remove(key(false,j.a,j.b));remove(JSON.stringify(['primary-artist',j.a]));if(info.source)remove(providerKey(info.source,j.a,j.b));try{if(info.source!=='coverart'&&info.source!=='wikimedia')await paint(el,j,await fallbackShared(j.a,j.b));}catch{}}}));}
 })().catch(e=>console.debug('[ATLAS images]',e.message)).finally(()=>finish(j));
}
const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);pending.delete(entry.target);enqueue(entry.target);}}},{rootMargin:'160px'});
function resetEpoch(){epoch++;for(const j of waiting){finish(j);}waiting.clear();for(const el of pending)observer.unobserve(el);pending.clear();}
document.addEventListener('atlas-spotify-status',()=>{const connected=spotifyConnected();if(connected!==lastConnected){lastConnected=connected;if(!connected)purgeSpotify();resetEpoch();hydrateImages(document);}});
export function hydrateImages(root){
 const mode=document.body.dataset.spotifyDemo,external=localStorage.getItem('atlas-images')==='yes';
 if(mode!==lastMode||external!==lastExternal){if(lastMode!==null){resetEpoch();if(mode!=='yes')purgeSpotify();if(!external){for(const k of metadata.keys())if(!k.startsWith('["spotify",'))metadata.delete(k);flush();}}lastMode=mode;lastExternal=external;}
 for(const el of pending)if(!el.isConnected){observer.unobserve(el);pending.delete(el);}
 if(!enabled())return;
 for(const el of root.querySelectorAll('[data-image-artist]')){
  if(el.dataset.imageSource==='spotify'&&useSpotify()&&el.dataset.imageUrl)continue;
  observe(el);
 }
 schedulePump();
}
// Diagnostics are local counters only; no telemetry or listening data is sent.
globalThis.atlasPerformance=()=>({images:{...stats,cacheEntries:metadata.size,queued:waiting.size,active:workers,avgSpotifyLookupMs:Math.round(stats.lookupMs/Math.max(1,stats.spotifyLookups)),avgImageLoadMs:Math.round(stats.imageMs/Math.max(1,stats.imagesLoaded))},spotify:spotifyPerformance(),providers:Object.fromEntries(Object.entries(providerStats).map(([k,v])=>[k,{...v,avgRequestMs:Math.round(v.ms/Math.max(1,v.requests)),avgQueueMs:Math.round(v.queueMs/Math.max(1,v.requests))}]))});
