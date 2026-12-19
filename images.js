import {storedImage,cacheImage,discardImage,imagePolicy,identityGet,identityPut,clearImages,pruneImages,binaryMetrics} from './imageStore.js?v=0.3.8.8';
import {spotifyImage,spotifyConnected,spotifyPerformance,spotifyBlocked} from './spotify.js?v=0.3.8.8';
import {spotifyBatchImage,canBatch,hasBatchContext,clearSpotifyIndex} from './spotifyBatch.js?v=0.4.0';
const wiki={'Radiohead':'Radiohead','Queens of the Stone Age':'Queens_of_the_Stone_Age','Arctic Monkeys':'Arctic_Monkeys','Pink Floyd':'Pink_Floyd','Nirvana':'Nirvana_(band)','Soundgarden':'Soundgarden','Massive Attack':'Massive_Attack','Portishead':'Portishead_(band)','Miles Davis':'Miles_Davis','Daft Punk':'Daft_Punk','Tool':'Tool_(band)','Kyuss':'Kyuss'};
const clean=s=>s.replace(/["\\]/g,' ');
const norm=s=>String(s||'').normalize('NFKC').replace(/[‘’]/g,"'").trim().toLowerCase();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const lanes=new Map(),providerStats={};
function metric(name){return providerStats[name]??={requests:0,success:0,errors:0,misses:0,ms:0,queueMs:0,cacheHits:0,paused:0};}
export function paced(name,ms,fn){
 const prev=lanes.get(name)||Promise.resolve(),queued=performance.now();let next;
 const result=prev.catch(()=>{}).then(async()=>{const m=metric(name),wait=performance.now()-queued,start=performance.now();let skipped=false;m.requests++;try{const value=await fn();m.success++;return value;}catch(e){if(e.code==='BACKOFF'){skipped=true;m.requests--;m.paused++;}else m.errors++;throw e;}finally{if(!skipped){m.queueMs+=wait;m.ms+=performance.now()-start;}next=skipped?0:Math.max(0,ms-(performance.now()-start));}});
 lanes.set(name,result.catch(()=>{}).then(()=>pause(next||0)));return result;
}
const backoffs=new Map(), failures=new Map();
const retryTimers=new Map();
function failure(a,b,source,reason,retryAt=0){const k=JSON.stringify([a,b,source]);failures.set(k,{artist:a,album:b,source,reason:String(reason),retryAt,at:new Date().toISOString()});while(failures.size>300)failures.delete(failures.keys().next().value);}
function recovered(a,b,source){failures.delete(JSON.stringify([a,b,source]));if(source==='resolution'){for(const [k,e] of failures)if(e.artist===a&&e.album===b)failures.delete(k);}}
async function json(url){const host=new URL(url).hostname;if((backoffs.get(host)||0)>Date.now())throw Object.assign(Error('Proveedor en pausa'),{code:'BACKOFF',retryAt:backoffs.get(host),host});const r=await fetch(url,{signal:AbortSignal.timeout(8000)});if(r.status===429||r.status===503){const value=r.headers.get('Retry-After'),n=value===null?60:Number(value),date=Date.parse(value||'');const ms=Number.isFinite(n)?Math.max(1000,n*1000):Number.isFinite(date)?Math.max(1000,date-Date.now()):60000;backoffs.set(host,Date.now()+ms);}if(!r.ok)throw Object.assign(Error('HTTP '+r.status),{retryAt:backoffs.get(host)||0,host});return r.json();}
export function musicbrainzRequest(url){return paced('mb',1100,()=>json(url));}
async function mb(path,params){const u=new URL('https://musicbrainz.org/ws/2/'+path);u.search=new URLSearchParams({...params,fmt:'json'});return musicbrainzRequest(u);}
async function audioArtist(a){const u=new URL('https://www.theaudiodb.com/api/v1/json/123/search.php');u.searchParams.set('s',a);const j=await paced('audio',2100,()=>json(u));const hits=(j.artists||[]).filter(x=>norm(x.strArtist)===norm(a));if(hits.length!==1)return null;return hits[0];}
async function fanArtist(a,record){const k=sessionStorage.getItem('atlas-fanart-key');if(!k)return null;let id=record?.strMusicBrainzID||await identityGet(JSON.stringify(['artist',norm(a)]));if(!id){const j=await mb('artist/',{query:`artist:"${clean(a)}"`,limit:'10'});const exact=(j.artists||[]).filter(x=>norm(x.name)===norm(a));if(exact.length!==1)return null;id=exact[0].id;await identityPut(JSON.stringify(['artist',norm(a)]),id);}if(!/^[a-f0-9-]{36}$/i.test(id||''))return null;const u=new URL('https://webservice.fanart.tv/v3/music/'+id);u.searchParams.set('api_key',k);const j=await paced('fanart',1100,()=>json(u));const image=(j.artistthumb||[]).sort((a,b)=>Number(b.likes)-Number(a.likes))[0];return image?.url?{url:image.url.replace(/^http:/,'https:'),credit:'https://fanart.tv/artist/'+id+'/',source:'fanart'}:null;}
async function wikiArtist(artist){const p=wiki[artist]||artist;const u=new URL('https://en.wikipedia.org/w/api.php');u.search=new URLSearchParams({action:'query',titles:p,redirects:'1',prop:'pageimages|pageprops|description',piprop:'thumbnail|name',pithumbsize:'320',format:'json',origin:'*',pilicense:'free'});const j=await paced('wikimedia',350,()=>json(u));const page=Object.values(j.query.pages)[0];return page.thumbnail&&!page.pageprops?.disambiguation&&(wiki[artist]||/band|music|singer|rapper|musician|DJ|record producer|guitarist|composer|vocalist|hip hop|rock group/i.test(page.description||''))?{url:page.thumbnail.source,credit:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(page.pageimage),source:'wikimedia'}:null;}
const licenseJobs=new Map();
const licenseMiss=new Map();
export function commonsLicense(meta){
 const value=k=>String(meta?.[k]?.value||'').trim();
 const license=value('LicenseShortName'),url=value('LicenseUrl');
 if(value('Restrictions'))return null;
 const plain=s=>new DOMParser().parseFromString(s,'text/html').body.textContent.trim();
 const author=plain(value('Attribution')||value('Artist'));
 const pd=/^(CC0(?: 1\.0)?|Public domain)$/i.test(license);
 const cc=/^CC BY(?:-SA)? [1-4]\.[05]$/i.test(license)&&/^https?:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\//i.test(url)&&!!author;
 if(!pd&&!cc)return null;
 return {localAuthorized:true,compressAuthorized:pd,license,licenseUrl:url,author};
}
export function sameCommonsFile(thumbnail,original){try{const a=new URL(thumbnail),b=new URL(original);if(a.hostname!=='upload.wikimedia.org'||b.hostname!==a.hostname||!b.pathname.startsWith('/wikipedia/commons/'))return false;const path=a.pathname.replace('/commons/thumb/','/commons/');return path===b.pathname||path.startsWith(b.pathname+'/');}catch{return false;}}
function verifyCommons(info){
 if(info.source!=='wikimedia'||info.localAuthorized||!info.credit?.startsWith('https://commons.wikimedia.org/wiki/File:'))return Promise.resolve(info);
 const k=info.credit;if((licenseMiss.get(k)||0)>Date.now())return Promise.resolve(info);
 if(licenseJobs.has(k))return licenseJobs.get(k);
 const task=(async()=>{try{const u=new URL('https://commons.wikimedia.org/w/api.php');u.search=new URLSearchParams({action:'query',titles:'File:'+decodeURIComponent(k.split('/wiki/File:')[1]),prop:'imageinfo',iiprop:'extmetadata|url',format:'json',origin:'*',redirects:'1'});const j=await paced('commons-license',350,()=>json(u));const file=Object.values(j.query?.pages||{})[0]?.imageinfo?.[0];const grant=commonsLicense(file?.extmetadata);if(!grant||!file?.url||!sameCommonsFile(info.url,file.url)){licenseMiss.set(k,Date.now()+86400000);return info;}return {...info,...grant};}catch{licenseMiss.set(k,Date.now()+600000);return info;}})();licenseJobs.set(k,task);task.finally(()=>licenseJobs.delete(k));return task;
}
async function cover(artist,album){const startedEpoch=epoch;const ik=JSON.stringify(['release-group',norm(artist),norm(album)]);const known=await identityGet(ik);if(known)return coverInfo(known);const j=await mb('release-group/',{query:`releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`,limit:'10'});const hits=(j['release-groups']||[]).filter(x=>norm(x.title)===norm(album)&&x['artist-credit']?.some(a=>norm(a.name)===norm(artist)));if(hits.length!==1){failure(artist,album,'coverart',hits.length?'Varias coincidencias exactas':'Sin coincidencia exacta en MusicBrainz');return null;}const g=hits[0];if(startedEpoch===epoch)await identityPut(ik,g.id);return coverInfo(g.id);}
function coverInfo(id){return {url:`https://coverartarchive.org/release-group/${id}/front-250`,credit:`https://musicbrainz.org/release-group/${id}`,source:'coverart',edition:'canonical',mbid:id};}
async function fallback(artist,album){if(album)return cover(artist,album);return wikiArtist(artist);}
// Metadata only, short-lived, bounded, and never shared with a real-history Spotify lookup.
const STORAGE='atlas-image-cache-0385',TTL=12*60*60*1000,MAX=1000;
// References have their own lifetimes; binary eligibility is handled separately by imageStore.
const ttlFor=i=>i.spotify?TTL:i.source==='wikimedia'?(i.localAuthorized?30*24:24)*3600000: i.source==='coverart'?7*24*3600000:i.source==='theaudiodb'?30*24*3600000:TTL;
const NEG='atlas-image-negative-0388'; // Discard legacy negative results once; preserve positive metadata.
const metadata=new Map(),negative=new Map();let flushTimer=null;
const stats={memoryHits:0,persistentHits:0,sharedJobs:0,lookups:0,spotifyLookups:0,fallbackLookups:0,lookupMs:0,imagesLoaded:0,imageMs:0,imageErrors:0};
function prune(){const now=Date.now();for(const [k,e] of metadata)if(e.until<=now)metadata.delete(k);for(const [k,t] of negative)if(t<=now)negative.delete(k);while(metadata.size>MAX)metadata.delete(metadata.keys().next().value);}
function flush(){if(flushTimer!==null){clearTimeout(flushTimer);flushTimer=null;}prune();try{localStorage.setItem(STORAGE,JSON.stringify([...metadata].map(([k,e])=>[k,{until:e.until,info:e.info}])));localStorage.setItem(NEG,JSON.stringify([...negative].slice(-2000)));}catch{/* Storage unavailable: in-memory cache still works. */}}
function saveSoon(){if(flushTimer===null)flushTimer=setTimeout(flush,150);}
try{for(const [k,e] of JSON.parse(localStorage.getItem(STORAGE)||localStorage.getItem('atlas-image-cache-0384')||localStorage.getItem('atlas-image-cache-0383')||'[]'))if(typeof k==='string'&&(!k.startsWith('["fallback",')||e.info?.source)&&e?.info?.url&&e.info.credit){const parts=JSON.parse(k);if(e.info.source==='coverart'){const id=e.info.mbid||e.info.url.match(/release-group\/([a-f0-9-]{36})\//i)?.[1];const a=parts.at(-2),b=parts.at(-1);if(id&&a&&b)void identityPut(JSON.stringify(['release-group',norm(a),norm(b)]),id);}if(e.until>Date.now())metadata.set(k,{...e,persisted:true});}}catch{}try{for(const [k,t] of JSON.parse(localStorage.getItem(NEG)||'[]'))if(typeof k==='string'&&t>Date.now())negative.set(k,t);}catch{}prune();flush();
window.addEventListener('pagehide',flush);document.addEventListener('visibilitychange',()=>{if(document.hidden)flush();else {prune();saveSoon();hydrateImages(document);}});
const key=(sp,a,b)=>JSON.stringify([sp?'spotify':'fallback',a,b]);
function get(k){const e=metadata.get(k);if(!e)return null;if(e.until<=Date.now()){metadata.delete(k);saveSoon();return null;}stats[e.persisted?'persistentHits':'memoryHits']++;e.persisted=false;metadata.delete(k);metadata.set(k,e);return e.info;}
function put(k,info){if(!/^https:\/\//.test(info?.url||''))return;metadata.delete(k);metadata.set(k,{until:Date.now()+ttlFor(info),info,persisted:false});negative.delete(k);prune();saveSoon();}
function remove(k){metadata.delete(k);saveSoon();}
function purgeSpotify(){void clearImages('spotify');void clearSpotifyIndex();for(const k of metadata.keys())if(k.startsWith('["spotify",'))metadata.delete(k);for(const k of negative.keys())if(k.startsWith('["spotify",'))negative.delete(k);flush();}
function enabled(){return localStorage.getItem('atlas-images')==='yes'||useSpotify();}
function useSpotify(){return spotifyConnected()&&(document.body.dataset.spotifyDemo==='yes'||hasBatchContext());}
let epoch=0,lastConnected=spotifyConnected(),lastMode=null,lastExternal=null;
const jobs=new Map(),waiting=new Set(),pending=new Set(),elementJobs=new WeakMap();let workers=0,pumpScheduled=false;const activeByKind={artist:0,album:0};
const fallbackTasks=new Map();
const providerKey=(name,a,b='')=>JSON.stringify(['provider',name,a,b]);
function rememberMiss(k,ms){negative.set(k,Date.now()+ms);saveSoon();}
function provider(name,a,b,fn){const k=providerKey(name,a,b),hot=get(k);if(hot){metric(name).cacheHits++;return Promise.resolve(hot);}if((negative.get(k)||0)>Date.now()){if(!failures.has(JSON.stringify([a,b,name])))failure(a,b,name,'Sin resultado (caché negativa)');return Promise.resolve(null);}if(fallbackTasks.has(k)){stats.sharedJobs++;return fallbackTasks.get(k);}const startedEpoch=epoch;const task=Promise.resolve().then(async()=>{if(startedEpoch!==epoch||localStorage.getItem('atlas-images')!=='yes')return null;try{const result=await fn();if(startedEpoch!==epoch||localStorage.getItem('atlas-images')!=='yes')return null;if(result?.url){put(k,result);recovered(a,b,name);}else{metric(name).misses++;rememberMiss(k,24*3600000);if(!failures.has(JSON.stringify([a,b,name])))failure(a,b,name,'Sin imagen coincidente');}return result;}catch(e){failure(a,b,name,e.message,e.retryAt||0);console.debug('[ATLAS provider]',name,e.message);return null;}});fallbackTasks.set(k,task);task.finally(()=>{if(fallbackTasks.get(k)===task)fallbackTasks.delete(k);});return task;}
async function fallbackShared(a,b){const k=key(false,a,b),hot=get(k);if(hot)return hot; if(b){const id=await identityGet(JSON.stringify(['release-group',norm(a),norm(b)]));if(id){const info=coverInfo(id);put(k,info);return info;}}const info=await provider(b?'coverart':'wikimedia',a,b,()=>fallback(a,b));if(info?.url)put(k,info);return info;}
function audioShared(a){return provider('theaudiodb',a,'',async()=>{const r=await audioArtist(a);if(!r)return null;await identityPut(JSON.stringify(['artist',norm(a)]),r.strMusicBrainzID);const license=String(r.strCreativeCommons||'').trim();return {localAuthorized:/^(yes|true|cc0|public domain|cc by(?:-sa)?(?: [0-9.]+)?)$/i.test(license),compressAuthorized:/^(cc0|public domain)$/i.test(license),url:/^https:\/\//.test(r.strArtistThumb||'')?r.strArtistThumb:'',credit:'https://www.theaudiodb.com/artist/'+encodeURIComponent(r.idArtist),source:'theaudiodb',spotifyUrl:spotifyURL(r.strSpotifyID,'artist'),mbid:r.strMusicBrainzID};});}
function fanShared(a,r){if(!sessionStorage.getItem('atlas-fanart-key'))return Promise.resolve(null);return provider('fanart',a,'',()=>fanArtist(a,{strMusicBrainzID:r?.mbid}));}
export function spotifyURL(value,type){if(typeof value!=='string')return null;const m=value.match(new RegExp('^(?:https://open\\.spotify\\.com/'+type+'/|spotify:'+type+':)?([A-Za-z0-9]{22})(?:[?#].*)?$'));return m?'https://open.spotify.com/'+type+'/'+m[1]:null;}
export function destination(j,info){const type=j.b?'album':'artist';const known=spotifyURL(info?.spotifyUrl,type)||spotifyURL(info?.spotify?info.credit:null,type)||(j.sp?spotifyURL(get(key(true,j.a,j.b))?.credit,type):null);return known?{url:known,exact:true}:{url:'https://open.spotify.com/search/'+encodeURIComponent(j.a+(j.b?' '+j.b:'')),exact:false};}
function chooseImage(info,el){const rect=el.getBoundingClientRect(),dpr=Math.max(1,window.devicePixelRatio||1),target=Math.ceil(Math.max(rect.width,rect.height,44)*dpr);const variants=(info.images||[]).filter(x=>x.url&&x.width>0&&x.height>0).sort((a,b)=>Math.min(a.width,a.height)-Math.min(b.width,b.height));return (variants.find(x=>Math.min(x.width,x.height)>=target)||variants.at(-1))?.url||info.url;}
function valid(el,j){return el.isConnected&&enabled()&&epoch===j.epoch&&elementJobs.get(el)===j&&useSpotify()===j.sp;}
async function paint(el,j,info){
 if(!info?.url||!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify))return false;
 const url=chooseImage(info,el);if(el.dataset.imageUrl===url&&el.querySelector('img:not(.spotify-mark)'))return true;
 const policy=imagePolicy(info,!!j.b);const blob=await storedImage(url,policy);if(!valid(el,j))return false;
 const objectUrl=blob?URL.createObjectURL(blob):null;
 return new Promise(resolve=>{
 const img=new Image(),start=performance.now();img.alt=j.a+(j.b?' · '+j.b:'');img.loading='eager';img.decoding='async';img.referrerPolicy='no-referrer';
 let triedRemote=!objectUrl;const release=()=>{if(objectUrl)URL.revokeObjectURL(objectUrl);};
 img.onerror=()=>{release();if(!triedRemote&&valid(el,j)){triedRemote=true;void discardImage(url,policy);img.src=url;return;}stats.imageErrors++;failure(j.a,j.b,info.source||'spotify','No se pudo cargar el archivo de imagen');resolve(false);};
 img.onload=()=>{release();if(!valid(el,j)||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
  recovered(j.a,j.b,info.source||'spotify');recovered(j.a,j.b,'resolution');if(triedRemote){if(info.source==='wikimedia'&&!policy){void verifyCommons(info).then(licensed=>{if(j.epoch!==epoch)return;if(localStorage.getItem('atlas-images')!=='yes')return;if(licensed.localAuthorized){put(key(false,j.a,j.b),licensed);put(providerKey('wikimedia',j.a,j.b),licensed);const credit=el.querySelector('.image-attribution');if(credit){credit.title=[licensed.author,licensed.license,'Wikimedia Commons'].filter(Boolean).join(' · ');credit.setAttribute('aria-label',credit.title);}}void cacheImage(url,imagePolicy(licensed,!!j.b),licensed.source);});}else void cacheImage(url,policy,info.source||'spotify');}stats.imagesLoaded++;stats.imageMs+=performance.now()-start;
  const link=document.createElement('a'),dest=destination(j,info);link.href=dest.url;link.target='_blank';link.rel='noopener noreferrer';link.title=(dest.exact?'Abrir en Spotify':'Buscar en Spotify')+' · Imagen: '+(info.source||'Spotify');link.append(img);
  if(info.spotify){link.className='spotify-art';const mark=document.createElement('img');mark.className='spotify-mark';mark.alt='Spotify';mark.src='https://developer-assets.spotifycdn.com/images/guidelines/design/icon-framed.svg';mark.onerror=()=>mark.replaceWith(document.createTextNode('Spotify'));const credit=document.createElement('span');credit.className='spotify-credit';credit.append(mark);link.append(credit);}
  el.replaceChildren(link);if(!info.spotify&&info.credit){const credit=document.createElement('a');credit.href=info.credit;credit.target='_blank';credit.rel='noopener noreferrer';credit.className='image-attribution';credit.title=[info.author,info.license,'Fuente de la imagen: '+(info.source||'externa')].filter(Boolean).join(' · ');credit.setAttribute('aria-label',credit.title);credit.textContent='↗';el.append(credit);}el.dataset.imageSource=info.spotify?'spotify':info.source||'wikimedia';el.dataset.imageUrl=url;resolve(true);
 };img.src=objectUrl||url;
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
 // One pass: read every rect first (no reflow between reads), then start jobs nearest the viewport.
 const vw=window.innerWidth,vh=window.innerHeight,modal=!!document.querySelector('dialog[open]'),ready=[];
 for(const j of waiting){
  if(j.epoch!==epoch){waiting.delete(j);finish(j);continue;}
  let p=Infinity;
  for(const el of j.els){
   if(!valid(el,j)){j.els.delete(el);continue;}
   const r=el.getBoundingClientRect();
   if(r.top>vh+200||r.bottom< -200||r.left>vw+200||r.right< -200){j.els.delete(el);if(elementJobs.get(el)===j)elementJobs.delete(el);observe(el);continue;}
   const d=Math.max(0,-r.bottom,r.top-vh,-r.right,r.left-vw)+(el.closest('dialog[open]')?-10000:modal?10000:0);if(d<p)p=d;
  }
  if(!j.els.size){waiting.delete(j);finish(j);continue;}
  ready.push([p,j]);
 }
 ready.sort((x,y)=>x[0]-y[0]);
 for(const [,j] of ready){
  const kind=j.b?'album':'artist';if(activeByKind[kind]>=SLOTS)continue;
  waiting.delete(j);workers++;activeByKind[kind]++;
  // Release lookup slots before downloading images or waiting for slower fallback providers.
  lookup(j).then(info=>deliver(j,info),()=>deliver(j,null)).finally(()=>{workers--;activeByKind[kind]--;schedulePump();});
 }
}
// Enough in-flight lookups to fill a 50-id Spotify batch; other providers are paced per lane anyway.
const SLOTS=60;
function cachedImage(j){const external=localStorage.getItem('atlas-images')==='yes';return get(j.k)||(!j.b&&external&&get(JSON.stringify(['primary-artist',j.a])))||(external&&get(key(false,j.a,j.b)));}
async function lookup(j){
 const external=localStorage.getItem('atlas-images')==='yes',primaryKey=JSON.stringify(['primary-artist',j.a]);
 const hot=cachedImage(j);if(hot?.url)return hot;
 // 1. Spotify: by track/artist ID when the history has URIs; name search only in the demo.
 const batch=hasBatchContext()&&canBatch(j.a,j.b),demo=document.body.dataset.spotifyDemo==='yes';
 if(j.sp&&(batch||demo)){
  if(spotifyBlocked())failure(j.a,j.b,'spotify','429 · Spotify en pausa por cuota/límite');
  else if(!((negative.get(j.k)||0)>Date.now())){
   const start=performance.now();stats.lookups++;stats.spotifyLookups++;
   try{const info=batch?await spotifyBatchImage(j.a,j.b):await spotifyImage(j.a,j.b);if(j.epoch!==epoch||!useSpotify())return null;if(info){put(j.k,info);return info;}rememberMiss(j.k,3600000);}
   catch(e){failure(j.a,j.b,'spotify',e.message);console.debug('[ATLAS images] Spotify:',e.message);}
   finally{stats.lookupMs+=performance.now()-start;}
  }
 }
 // 2. Artists without a Spotify image: TheAudioDB, then fanart.tv. Albums fall back in deliver().
 if(!j.b&&external){const audio=await audioShared(j.a);if(j.epoch!==epoch)return null;if(audio?.url){put(primaryKey,audio);return audio;}const fan=await fanShared(j.a,audio);if(j.epoch!==epoch)return null;if(fan?.url){put(primaryKey,fan);return fan;}}
 return null;
}
function deliver(j,info){
 // Deliberately detached from the lookup worker: image downloads and fallback are separate.
 (async()=>{
  if(j.epoch!==epoch)return;
  if(!info&&localStorage.getItem('atlas-images')==='yes')info=await fallbackShared(j.a,j.b);
  if(!info?.url){const retryAt=retryTime(j.a,j.b);failure(j.a,j.b,'resolution',retryAt?'Pendiente de reintento':'Sin imagen disponible; consulta detalles por proveedor',retryAt);scheduleRetry(j);return;}
  const painted=new Set();
  // Consumers can join a shared job while the first image is being decoded.
  while(true){const els=[...j.els].filter(el=>!painted.has(el)&&valid(el,j));if(!els.length)break;els.forEach(el=>painted.add(el));await Promise.all(els.map(async el=>{const ok=await paint(el,j,info);if(!ok&&valid(el,j)&&localStorage.getItem('atlas-images')==='yes'){remove(j.k);remove(key(false,j.a,j.b));remove(JSON.stringify(['primary-artist',j.a]));if(info.source)remove(providerKey(info.source,j.a,j.b));try{if(info.source!=='coverart'&&info.source!=='wikimedia'){const alternative=await fallbackShared(j.a,j.b);if(alternative?.url)await paint(el,j,alternative);else scheduleRetry(j);}else if(info.source==='coverart')scheduleRetry(j);}catch{}}}));}
 })().catch(e=>console.debug('[ATLAS images]',e.message)).finally(()=>finish(j));
}
function retryTime(a,b){return Math.max(0,...[...failures.values()].filter(e=>e.artist===a&&e.album===b&&e.source!=='resolution'&&e.source!=='spotify'&&/503|429|pausa|timeout|fetch/i.test(e.reason)).map(e=>e.retryAt||Date.now()+65000));}
function scheduleRetry(j){const k=j.k;const transient=[...failures.values()].filter(e=>e.artist===j.a&&e.album===j.b&&e.source!=='spotify'&&/503|429|pausa|timeout|fetch/i.test(e.reason));if(!transient.length||retryTimers.has(k))return;
 const until=Math.max(Date.now()+5000,...transient.map(e=>e.retryAt||Date.now()+65000));
 const retry=()=>{retryTimers.delete(k);if(j.epoch!==epoch||!enabled())return;if(document.hidden){retryTimers.set(k,setTimeout(retry,15000));return;}if(Date.now()<until){retryTimers.set(k,setTimeout(retry,Math.min(600000,until-Date.now()+1000)));return;}for(const el of document.querySelectorAll('[data-image-artist]'))if(el.dataset.imageArtist===j.a&&(el.dataset.imageAlbum||'')===j.b&&!el.dataset.imageUrl)observe(el);};
 retryTimers.set(k,setTimeout(retry,Math.min(600000,Math.max(1000,until-Date.now()+1000))));
}
export function refreshImages(){for(const t of retryTimers.values())clearTimeout(t);retryTimers.clear();negative.clear();failures.clear();saveSoon();hydrateImages(document);}
const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);pending.delete(entry.target);enqueue(entry.target);}}},{rootMargin:'160px'});
export function clearImageMetadata(){resetEpoch();metadata.clear();negative.clear();failures.clear();flush();}
function resetEpoch(){epoch++;for(const t of retryTimers.values())clearTimeout(t);retryTimers.clear();for(const j of waiting){finish(j);}waiting.clear();for(const el of pending)observer.unobserve(el);pending.clear();}
document.addEventListener('atlas-spotify-status',()=>{const connected=spotifyConnected();if(connected!==lastConnected){lastConnected=connected;if(!connected)purgeSpotify();resetEpoch();hydrateImages(document);}});
export function hydrateImages(root){
 const mode=document.body.dataset.spotifyDemo,external=localStorage.getItem('atlas-images')==='yes';
 if(mode!==lastMode||external!==lastExternal){if(lastMode!==null){resetEpoch();if(mode!=='yes')purgeSpotify();if(!external){void clearImages('theaudiodb');void clearImages('wikimedia');for(const k of metadata.keys())if(!k.startsWith('["spotify",'))metadata.delete(k);flush();}}lastMode=mode;lastExternal=external;}
 for(const el of pending)if(!el.isConnected){observer.unobserve(el);pending.delete(el);}
 if(!enabled())return;
 for(const el of root.querySelectorAll('[data-image-artist]')){
  if(el.dataset.imageSource==='spotify'&&useSpotify()&&el.dataset.imageUrl)continue;
  observe(el);
 }
 schedulePump();
}
// Diagnostics are local counters only; no telemetry or listening data is sent.
void pruneImages();
globalThis.atlasMissingImages=()=>[...failures.values()];
globalThis.atlasPerformance=()=>({binary:binaryMetrics(),missing:[...failures.values()],images:{...stats,cacheEntries:metadata.size,queued:waiting.size,active:workers,avgSpotifyLookupMs:Math.round(stats.lookupMs/Math.max(1,stats.spotifyLookups)),avgImageLoadMs:Math.round(stats.imageMs/Math.max(1,stats.imagesLoaded))},spotify:spotifyPerformance(),providers:Object.fromEntries(Object.entries(providerStats).map(([k,v])=>[k,{...v,avgRequestMs:Math.round(v.ms/Math.max(1,v.requests)),avgQueueMs:Math.round(v.queueMs/Math.max(1,v.requests))}]))});

// Explicit, foreground-only catalogue pass. One entity at a time; no hidden bulk requests.
let buildState=null,buildSequence=0;
export function visualBuildStatus(){return buildState?{...buildState}:null;}
export function stopVisualBuild(){buildSequence++;if(buildState)buildState.running=false;}
function probeImage(url){return new Promise(resolve=>{const img=new Image();let done=false;const finish=ok=>{if(done)return;done=true;clearTimeout(timer);img.onload=img.onerror=null;if(!ok)img.removeAttribute('src');resolve(ok);};const timer=setTimeout(()=>finish(false),12000);img.onload=()=>finish(true);img.onerror=()=>finish(false);img.referrerPolicy='no-referrer';img.src=url;});}
export async function buildVisualArchive(rows,onProgress=()=>{}){
 if(buildState?.running||!enabled()||document.hidden)return visualBuildStatus();
 const counts=new Map();for(const r of rows){if(!r.artist)continue;for(const b of ['',r.album].filter((b,i)=>i===0||b)){const k=JSON.stringify([r.artist,b]);counts.set(k,(counts.get(k)||0)+1);}}
 const items=[...counts].sort((a,b)=>b[1]-a[1]).map(([k])=>JSON.parse(k));
 const run=++buildSequence,startEpoch=epoch;const state=buildState={running:true,total:items.length,checked:0,available:0,local:0,missing:0,deferred:0,notStored:0,current:''};
 const alive=()=>run===buildSequence&&startEpoch===epoch&&enabled()&&!document.hidden;
 const report=()=>{if(buildState!==state)return;try{onProgress({...state});}catch{}};report();
 try{for(const [a,b] of items){if(!alive())break;state.current=a+(b?' · '+b:'');report();const sp=useSpotify(),j={a,b,sp,k:key(sp,a,b),epoch:startEpoch};let info;
 try{info=await lookup(j);if(!info&&localStorage.getItem('atlas-images')==='yes')info=await fallbackShared(a,b);if(!alive())break;
 if(!info?.url){if(retryTime(a,b)||sp&&spotifyBlocked())state.deferred++;else state.missing++;continue;}
 const url=chooseImage(info,{getBoundingClientRect:()=>({width:110,height:110})});
 let policy=imagePolicy(info,!!b);if(info.source==='wikimedia'&&!policy){info=await verifyCommons(info);if(!alive())break;if(info.localAuthorized){put(key(false,a,b),info);put(providerKey('wikimedia',a,b),info);}policy=imagePolicy(info,!!b);}
 let blob=await storedImage(url,policy);if(!alive())break;
 if(!blob){if(!await probeImage(url)){failure(a,b,info.source||'spotify','No se pudo cargar el archivo de imagen');state.deferred++;continue;}if(!alive())break;await cacheImage(url,policy,info.source||'spotify');blob=await storedImage(url,policy);}
 if(!alive())break;state.available++;if(blob)state.local++;else state.notStored++;recovered(a,b,'resolution');
 }catch(e){if(!alive())break;state.deferred++;failure(a,b,'archive',e.message);}finally{if(alive()){state.checked++;report();}}}
 }finally{state.running=false;state.current='';report();if(run===buildSequence&&startEpoch===epoch)hydrateImages(document);}return {...state};
}
