import {spotifyImage,spotifyConnected} from './spotify.js?v=0.3.8.1';
// Remote lookups are opt-in. No listening counts or dates are transmitted.
const wiki={'Radiohead':'Radiohead','Queens of the Stone Age':'Queens_of_the_Stone_Age','Arctic Monkeys':'Arctic_Monkeys','Pink Floyd':'Pink_Floyd','Nirvana':'Nirvana_(band)','Soundgarden':'Soundgarden','Massive Attack':'Massive_Attack','Portishead':'Portishead_(band)','Miles Davis':'Miles_Davis','Daft Punk':'Daft_Punk','Tool':'Tool_(band)','Kyuss':'Kyuss'};
const cache=new Map();let epoch=0,lastConnected=spotifyConnected();document.addEventListener('atlas-spotify-status',()=>{const connected=spotifyConnected();if(connected!==lastConnected){lastConnected=connected;epoch++;cache.clear();hydrateImages(document);}});let queue=Promise.resolve();
const clean=s=>s.replace(/["\\]/g,' ');
async function fallback(artist,album){if(!album){const p=wiki[artist]||artist;const u=new URL('https://en.wikipedia.org/w/api.php');u.search=new URLSearchParams({action:'query',titles:p,redirects:'1',prop:'pageimages|pageprops|description',piprop:'thumbnail|name',pithumbsize:'100',format:'json',origin:'*',pilicense:'free'});const j=await (await fetch(u,{signal:AbortSignal.timeout(8000)})).json();const page=Object.values(j.query.pages)[0];return page.thumbnail&&!page.pageprops?.disambiguation&&(wiki[artist]||/band|music|singer|rapper|musician|DJ|record producer|guitarist|composer|vocalist|hip hop|rock group/i.test(page.description||''))?{url:page.thumbnail.source,credit:'https://commons.wikimedia.org/wiki/File:'+encodeURIComponent(page.pageimage)}:null;}
const u=new URL('https://musicbrainz.org/ws/2/release-group/');u.search=new URLSearchParams({query:`releasegroup:"${clean(album)}" AND artist:"${clean(artist)}"`,fmt:'json',limit:'5'});const j=await (await fetch(u,{signal:AbortSignal.timeout(8000)})).json();const g=j['release-groups']?.find(x=>x.title.toLowerCase()===album.toLowerCase()&&x['artist-credit']?.some(a=>a.name.toLowerCase()===artist.toLowerCase()));return g?{url:`https://coverartarchive.org/release-group/${g.id}/front-250`,credit:`https://musicbrainz.org/release-group/${g.id}`} :null;}
function enabled(){return localStorage.getItem('atlas-images')==='yes'||(document.body.dataset.spotifyDemo==='yes'&&spotifyConnected());}
const jobs=new WeakMap();
function loadImage(el){
 if(!el.isConnected||!enabled())return;
 const a=el.dataset.imageArtist,b=el.dataset.imageAlbum||'',sp=document.body.dataset.spotifyDemo==='yes'&&spotifyConnected(),g=epoch,k=JSON.stringify([sp,a,b]);
 if(el.dataset.imageSource==='spotify'&&sp)return;
 if(jobs.get(el)===k)return; jobs.set(el,k);
 const valid=()=>el.isConnected&&enabled()&&g===epoch&&jobs.get(el)===k&&(!sp||(spotifyConnected()&&document.body.dataset.spotifyDemo==='yes'));
 if(!cache.has(k)){
  const task=queue.then(async()=>{if(g!==epoch)return null;if(sp&&spotifyConnected()&&document.body.dataset.spotifyDemo==='yes'){try{const result=await spotifyImage(a,b);if(result)return result;console.debug('[ATLAS images] Spotify: no match',a,b);}catch(e){console.debug('[ATLAS images] Spotify:',e.message,a,b);}}return localStorage.getItem('atlas-images')==='yes'?fallback(a,b):null;}).catch(e=>{console.debug('[ATLAS images] fallback:',e.message);return null;});
  cache.set(k,task);task.then(info=>{if((!info||(sp&&!info.spotify))&&cache.get(k)===task)cache.delete(k)});queue=task.then(()=>new Promise(r=>setTimeout(r,sp?250:1100)));
 }
 function paint(info){return new Promise(resolve=>{
  if(!info||!valid()||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
  const img=new Image();img.alt=a+(b?' · '+b:'');img.loading='eager';img.referrerPolicy='no-referrer';
  img.onerror=()=>{console.warn('[ATLAS images] Image load failed',info.spotify?'spotify':'fallback',a,b);resolve(false);};
  img.onload=()=>{if(!valid()||(el.dataset.imageSource==='spotify'&&!info.spotify)){resolve(false);return;}
   const link=document.createElement('a');link.href=info.credit;link.target='_blank';link.rel='noopener noreferrer';link.title=info.spotify?'Fuente: Spotify · Abrir en Spotify':'Fuente alternativa · Ver atribución';link.append(img);
   if(info.spotify){link.className='spotify-art';const mark=document.createElement('img');mark.className='spotify-mark';mark.alt='Spotify';mark.src='https://developer-assets.spotifycdn.com/images/guidelines/design/icon-framed.svg';mark.onerror=()=>{mark.replaceWith(document.createTextNode('Spotify'))};const credit=document.createElement('span');credit.className='spotify-credit';credit.append(mark);link.append(credit);}
   el.replaceChildren(link);el.dataset.imageSource=info.spotify?'spotify':b?'musicbrainz':'wikimedia';resolve(true);
  };img.src=info.url;
 });}
 cache.get(k).then(async info=>{if(!valid())return;const ok=await paint(info);if(!ok&&info?.spotify&&valid()&&localStorage.getItem('atlas-images')==='yes'){try{await paint(await fallback(a,b));}catch{}}}).finally(()=>{if(jobs.get(el)===k)jobs.delete(el);});
}
const pending=new Set();
const observer=new IntersectionObserver(entries=>{for(const entry of entries){if(entry.isIntersecting){observer.unobserve(entry.target);pending.delete(entry.target);loadImage(entry.target);}}},{rootMargin:'160px'});
export function hydrateImages(root){for(const el of pending){if(!el.isConnected){observer.unobserve(el);pending.delete(el);}}if(!enabled())return;for(const el of root.querySelectorAll('[data-image-artist]')){if(!pending.has(el)){pending.add(el);observer.observe(el);}}}
