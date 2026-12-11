import {spotifyImage,spotifyConnected,spotifyPerformance,spotifyBlocked} from './spotify.js?v=0.3.8.4';
const wiki={'Radiohead':'Radiohead','Queens of the Stone Age':'Queens_of_the_Stone_Age','Arctic Monkeys':'Arctic_Monkeys','Pink Floyd':'Pink_Floyd','Nirvana':'Nirvana_(band)','Soundgarden':'Soundgarden','Massive Attack':'Massive_Attack','Portishead':'Portishead_(band)','Miles Davis':'Miles_Davis','Daft Punk':'Daft_Punk','Tool':'Tool_(band)','Kyuss':'Kyuss'};
const clean=s=>s.replace(/["\\]/g,' ');
const norm=s=>String(s||'').normalize('NFKC').trim().toLowerCase();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const lanes=new Map();
function paced(name,ms,fn){const prev=lanes.get(name)||Promise.resolve();const task=prev.then(fn);lanes.set(name,task.catch(()=>{}).then(()=>pause(ms)));return task;}
async function json(url){const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(!r.ok)throw Error('HTTP '+r.status);return r.json();}
async function mb(path,params){const u=new URL('https://musicbrainz.org/ws/2/'+path);u.search=new URLSearchParams({...params,fmt:'json'});return paced('mb',1100,()=>json(u));}
async function audioArtist(a){const u=new URL('https://www.theaudiodb.com/api/v1/json/123/search.php');u.searchParams.set('s',a);const j=await paced('audio',2100,()=>json(u));const hits=(j.artists||[]).filter(x=>norm(x.strArtist)===norm(a));if(hits.length!==1)return null;return hits[0];}
async function fanArtist(a,record){const k=sessionStorage.getItem('atlas-fanart-key');if(!k)return null;let id=record?.strMusicBrainzID;if(!id){const j=await mb('artist/',{query:`artist:"${clean(a)}"`,limit:'10'});const exact=(j.artists||[]).filter(x=>norm(x.name)===norm(a));if(exact.length!==1)return null;id=exact[0].id;}if(!/^[a-f0-9-]{36}$/i.test(id||''))return null;const u=new URL('https://webservice.fanart.tv/v3/music/'+id);u.searchParams.set('api_key',k);const j=await paced('fanart',1100,()=>json(u));const image=(j.artistthumb||[]).sort((a,b)=>Number(b.likes)-Number(a.likes))[0];return image?.url?{url:image.url.replace(/^http:/,'https:'),credit:'https://fanart.tv/artist/'+id+'/',source:'fanart'}:null;}
async function wikiArtist(artist){const p=wiki[artist]||artist;const u=new URL('https://en.wikipedia.org/w/api.php');u.search=new URLSearchParams({action:'query',titles:p,redirects:'1',prop:'pageimages|pageprops|description',piprop:'thumbnail|name',pithumbsize:'320',format:'json',origin:'*',pilicense:'free'});const j=await json(u);const page=Object.values(j.query.pages)[0];return page.thumbnail&&!page.pageprops?.disambiguation&&(wiki[artist]||/band|music|singer|rapper|musician|DJ|record producer|guitarist|composer|vocalist|hip hop|rock group/i.test(page.description||''))?{url:page.thumbnail.source,credit:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(page.pageimage),source:'wikimedia'}:null;}
async function cover(artist,album){const j=await mb('release-group/',{query:`releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`,limit:'10'});const hits=(j['release-groups']||[]).filter(x=>norm(x.title)===norm(album)&&x['artist-credit']?.some(a=>norm(a.name)===norm(artist)));if(hits.length!==1)return null;const g=hits[0];return {url:`https://coverartarchive.org/release-group/${g.id}/front-250`,credit:`https://musicbrainz.org/release-group/${g.id}`,source:'coverart',edition:'canonical'};}
async function fallback(artist,album){if(album)return cover(artist,album);return wikiArtist(artist);}
async function primaryArtist(artist){let record=null;try{record=await audioArtist(artist);if(record?.strArtistThumb&&/^https:\/\//.test(record.strArtistThumb))return {url:record.strArtistThumb,credit:'https://www.theaudiodb.com/artist/'+encodeURIComponent(record.idArtist),source:'theaudiodb'};}catch{}try{return await fanArtist(artist,record);}catch{return null;}}
// Metadata only, short-lived, bounded, and never shared with a real-history Spotify lookup.
const STORAGE='atlas-image-cache-0384',TTL=12*60*60*1000,MAX=384;
const metadata=new Map(),negative=new Map();let flushTimer=null;
const stats={memoryHits:0,persistentHits:0,sharedJobs:0,lookups:0,spotifyLookups:0,fallbackLookups:0,lookupMs:0,imagesLoaded:0,imageMs:0,imageErrors:0};
function prune(){const now=Date.now();for(const [k,e] of metadata)if(e.until<=now)metadata.delete(k);for(const [k,t] of negative)if(t<=now)negative.delete(k);while(metadata.size>MAX)metadata.delete(metadata.keys().next().value);}
function flush(){if(flushTimer!==null){clearTimeout(flushTimer);flushTimer=null;}prune();try{localStorage.setItem(STORAGE,JSON.stringify([...metadata].map(([k,e])=>[k,{until:e.until,info:e.info}])));}catch{/* Storage unavailable: in-memory cache still works. */}}
function saveSoon(){if(flushTimer===null)flushTimer=setTimeout(flush,150);}
try{for(const [k,e] of JSON.parse(localStorage.getItem(STORAGE)||localStorage.getItem('atlas-image-cache-0383')||'[]'))if(typeof k==='string'&&(!k.startsWith('["fallback",')||e.info?.source)&&e?.until>Date.now()&&e?.info?.url&&e.info.credit)metadata.set(k,{...e,persisted:true});}catch{}prune();flush();
window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else {prune();saveSoon();}});
const key=(sp,a,b)=>JSON.stringify([sp?'spotify':'fallback',a,b]);
function get(k){const e=metadata.get(k);if(!e)return null;if(e.until<=Date.now()){metadata.delete(k);saveSoon();return null;}stats[e.persisted?'persistentHits':'memoryHits']++;e.persisted=false;metadata.delete(k);metadata.set(k,e);return e.info;}
function put(k,info){if(!info)return;metadata.delete(k);metadata.set(k,{until:Date.now()+TTL,info,persisted:false});negative.delete(k);prune();saveSoon();}
function remove(k){metadata.delete(k);saveSoon();}
function purgeSpotify(){for(const k of metadata.keys())if(k.startsWith('["spotify",'))metadata.delete(k);for(const k of negative.keys())if(k.startsWith('["spotify",'))negative.delete(k);flush();}
function enabled(){return localStorage.getItem('atlas-images')==='yes'||(document.body.dataset.spotifyDemo==='yes'&&spotifyConnected());}
function useSpotify(){return document.body.dataset.spotifyDemo==='yes'&&spotifyConnected();}
let epoch=0,lastConnected=spotifyConnected(),lastMode=null,lastExternal=null;
const jobs=new Map(),waiting=new Set(),pending=new Set(),elementJobs=new WeakMap();let workers=0,pumpScheduled=false;
const fallbackTasks=new Map();let mbQueue=Promise.resolve();
function fallbackShared(a,b){const k=key(false,a,b),hot=get(k);if(hot)return Promise.resolve(hot);if((negative.get(k)||0)>Date.now())return Promise.resolve(null);if(fallbackTasks.has(k)){stats.sharedJobs++;return fallbackTasks.get(k);}const run=async()=>{if(localStorage.getItem('atlas-images')!=='yes')return null;stats.fallbackLookups++;try{const result=await fallback(a,b);if(result&&localStorage.getItem('atlas-images')==='yes')put(k,result);else negative.set(k,Date.now()+60000);return result;}catch(e){negative.set(k,Date.now()+20000);return null;}};const task=b?mbQueue.then(run):Promise.resolve().then(run);if(b)mbQueue=task.then(()=>new Promise(r=>setTimeout(r,1100)));fallbackTasks.set(k,task);task.finally(()=>{if(fallbackTasks.get(k)===task)fallbackTasks.delete(k);});return task;}
function chooseImage(info,el){const rect=el.getBoundingClientRect(),dpr=Math.max(1,window.devicePixelRatio||1),target=Math.ceil(Math.max(rect.width,rect.height,44)*dpr);const variants=(info.images||[]).filter(x=>x.url&&x.width>0&&x.height>0).sort((a,b)=>Math.min(a.width,a.height)-Math.min(b.width,b.height));return (variants.find(x=>Math.min(x.width,x.height)>=target)||variants.at(-1))?.url||info.url;}
function valid(el,j){return el.isConnected&&enabled()&&epoch===j.epoch&&elementJobs.get(el)===j&&useSpotify()===j.sp;}
function paint(el,j,info){return new Promise(resolve=>{
 if(!info||!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
 const url=chooseImage(info,el);if(el.dataset.imageUrl===url&&el.querySelector('img:not(.spotify-mark)')){resolve(true);return;}
 const img=new Image(),start=performance.now();img.alt=j.a+(j.b?' · '+j.b:'');img.loading='eager';img.decoding='async';img.referrerPolicy='no-referrer';
 img.onerror=()=>{stats.imageErrors++;resolve(false);};
 img.onload=()=>{if(!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
  stats.imagesLoaded++;stats.imageMs+=performance.now()-start;
  const link=document.createElement('a');link.href=info.credit;link.target='_blank';link.rel='noopener noreferrer';link.title=info.spotify?'Fuente: Spotify · Abrir en Spotify':'Fuente alternativa · Ver atribución';link.append(img);
  if(info.spotify){link.className='spotify-art';const mark=document.createElement('img');mark.className='spotify-mark';mark.alt='Spotify';mark.src='https://developer-assets.spotifycdn.com/images/guidelines/design/icon-framed.svg';mark.onerror=()=>mark.replaceWith(document.createTextNode('Spotify'));const credit=document.createElement('span');credit.className='spotify-credit';credit.append(mark);link.append(credit);}
  el.replaceChildren(link);el.dataset.imageSource=info.spotify?'spotify':info.source||'wikimedia';el.dataset.imageUrl=url;resolve(true);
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
 waiting.add(j);schedulePump();
}
function schedulePump(){if(!pumpScheduled){pumpScheduled=true;queueMicrotask(()=>{pumpScheduled=false;pump();});}}
function finish(j){if(jobs.get(j.k)===j)jobs.delete(j.k);for(const el of j.els)if(elementJobs.get(el)===j)elementJobs.delete(el);}
function pump(){
 while(workers<3&&waiting.size){
  let best=null,priority=Infinity;
  for(const j of waiting){
   if(j.epoch!==epoch){waiting.delete(j);finish(j);continue;}
   for(const el of j.els){if(!valid(el,j)){j.els.delete(el);continue;}const r=el.getBoundingClientRect();if(r.top>window.innerHeight+200||r.bottom< -200||r.left>window.innerWidth+200||r.right< -200){j.els.delete(el);if(elementJobs.get(el)===j)elementJobs.delete(el);observe(el);}}
   if(!j.els.size){waiting.delete(j);finish(j);continue;}
   const p=Math.min(...[...j.els].map(position));if(p<priority){priority=p;best=j;}
  }
  if(!best)return;waiting.delete(best);workers++;
  // Release lookup slots before downloading images or waiting for slower fallback providers.
  lookup(best).then(info=>deliver(best,info),()=>deliver(best,null)).finally(()=>{workers--;schedulePump();});
 }
}
async function lookup(j){
 if(!j.b&&localStorage.getItem('atlas-images')==='yes'){const pk=JSON.stringify(['primary-artist',j.a]);const saved=get(pk);if(saved)return saved;if(!(negative.get(pk)>Date.now())){const primary=await primaryArtist(j.a);if(primary){put(pk,primary);return primary;}negative.set(pk,Date.now()+60000);}}
 const hot=get(j.k);if(hot)return hot;
 if(!j.sp||spotifyBlocked()||(negative.get(j.k)||0)>Date.now())return null;
 const start=performance.now();stats.lookups++;stats.spotifyLookups++;
 try{const info=await spotifyImage(j.a,j.b);if(j.epoch===epoch&&useSpotify()){if(info)put(j.k,info);else negative.set(j.k,Date.now()+60000);}return info;}
 catch(e){if(j.epoch===epoch&&!/429|Límite|cuota/i.test(e.message))negative.set(j.k,Date.now()+20000);console.debug('[ATLAS images] Spotify:',e.message);return null;}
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
  while(true){const els=[...j.els].filter(el=>!painted.has(el)&&valid(el,j));if(!els.length)break;els.forEach(el=>painted.add(el));await Promise.all(els.map(async el=>{const ok=await paint(el,j,info);if(!ok&&info.spotify&&valid(el,j)&&localStorage.getItem('atlas-images')==='yes'){try{await paint(el,j,await fallbackShared(j.a,j.b));}catch{}}}));}
 })().catch(e=>console.debug('[ATLAS images]',e.message)).finally(()=>finish(j));
}
const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);pending.delete(entry.target);enqueue(entry.target);}}},{rootMargin:'160px'});
function resetEpoch(){epoch++;for(const j of waiting){finish(j);}waiting.clear();for(const el of pending)observer.unobserve(el);pending.clear();}
document.addEventListener('atlas-spotify-status',()=>{const connected=spotifyConnected();if(connected!==lastConnected){lastConnected=connected;if(!connected)purgeSpotify();resetEpoch();hydrateImages(document);}});
export function hydrateImages(root){
 const mode=document.body.dataset.spotifyDemo,external=localStorage.getItem('atlas-images')==='yes';
 if(mode!==lastMode||external!==lastExternal){if(lastMode!==null){resetEpoch();if(mode!=='yes')purgeSpotify();if(!external){for(const k of metadata.keys())if(k.startsWith('["fallback",')||k.startsWith('["primary-artist",'))metadata.delete(k);flush();}}lastMode=mode;lastExternal=external;}
 for(const el of pending)if(!el.isConnected){observer.unobserve(el);pending.delete(el);}
 if(!enabled())return;
 for(const el of root.querySelectorAll('[data-image-artist]')){
  if(el.dataset.imageSource==='spotify'&&useSpotify()&&el.dataset.imageUrl)continue;
  observe(el);
 }
 schedulePump();
}
// Diagnostics are local counters only; no telemetry or listening data is sent.
globalThis.atlasPerformance=()=>({images:{...stats,cacheEntries:metadata.size,queued:waiting.size,active:workers,avgSpotifyLookupMs:Math.round(stats.lookupMs/Math.max(1,stats.spotifyLookups)),avgImageLoadMs:Math.round(stats.imageMs/Math.max(1,stats.imagesLoaded))},spotify:spotifyPerformance()});
