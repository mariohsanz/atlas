// Optional catalog-only experiment. No account scopes; session-only credentials.
const CLIENT='88c61b8ca93143338d0682ea712053c1', REDIRECT='https://mariohsanz.github.io/atlas/';
const KEY='atlas-spotify-session', PENDING='atlas-spotify-pkce';
let tokens=null, refreshing=null, generation=0, blockedUntil=0, error='';
try{tokens=JSON.parse(sessionStorage.getItem(KEY)||'null')}catch{}
const random=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const store=t=>{tokens=t;if(t)sessionStorage.setItem(KEY,JSON.stringify(t));else sessionStorage.removeItem(KEY);};
function notify(){document.dispatchEvent(new Event('atlas-spotify-status'))}
export function spotifyConnected(){return !!tokens?.access_token}
export function spotifyStatus(){return error|| (spotifyConnected()?'Conectado · sesión de navegador':'No conectado')}
export async function connectSpotify(){if(location.origin+location.pathname!==REDIRECT)throw Error('Abre ATLAS en su URL de GitHub Pages registrada.');const verifier=random(),state=random();const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(verifier)));const challenge=btoa(String.fromCharCode(...hash)).replace(/=/g,'').replace(/\+/g,'-').replace(/\//g,'_');sessionStorage.setItem(PENDING,JSON.stringify({verifier,state,created:Date.now()}));const p=new URLSearchParams({client_id:CLIENT,response_type:'code',redirect_uri:REDIRECT,state,code_challenge_method:'S256',code_challenge:challenge});location.assign('https://accounts.spotify.com/authorize?'+p);}
async function exchange(params){const r=await fetch('https://accounts.spotify.com/api/token',{method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},body:new URLSearchParams({client_id:CLIENT,...params}),signal:AbortSignal.timeout(15000),cache:'no-store'});if(!r.ok)throw Error('Spotify: autorización no disponible ('+r.status+').');const t=await r.json();if(!t.access_token)throw Error('Respuesta de autorización incompleta');return t;}
export async function finishSpotify(){const u=new URL(location.href),code=u.searchParams.get('code'),denied=u.searchParams.get('error'),state=u.searchParams.get('state');if(!code&&!denied)return;let p;try{p=JSON.parse(sessionStorage.getItem(PENDING)||'null')}catch{}sessionStorage.removeItem(PENDING);for(const k of ['code','state','error','error_description'])u.searchParams.delete(k);history.replaceState(null,'',u.pathname+u.search+u.hash);const g=generation;try{if(!p||p.state!==state||Date.now()-p.created>600000)throw Error('Sesión de autorización inválida o caducada.');if(denied)throw Error('Autorización cancelada.');const t=await exchange({grant_type:'authorization_code',code,redirect_uri:REDIRECT,code_verifier:p.verifier});if(g===generation){store({...t,expires:Date.now()+1000*t.expires_in});error='';}}catch(e){error=e.message;}notify();}
export function disconnectSpotify(){generation++;store(null);sessionStorage.removeItem(PENDING);error='';blockedUntil=0;refreshing=null;notify();}
async function token(force=false){if(!tokens)throw Error('Spotify desconectado');if(!force&&tokens.expires>Date.now()+60000)return tokens.access_token;if(!refreshing){const g=generation,old=tokens.refresh_token;refreshing=(async()=>{try{if(!old)throw Error('Reconecta Spotify');const t=await exchange({grant_type:'refresh_token',refresh_token:old});if(g!==generation)throw Error('Sesión cerrada');store({...t,refresh_token:t.refresh_token||old,expires:Date.now()+1000*t.expires_in});return t.access_token;}catch(e){if(g===generation){store(null);error='Vuelve a conectar Spotify.';notify();}throw e;}finally{if(g===generation)refreshing=null;}})();}return refreshing;}
async function api(path){if(Date.now()<blockedUntil)throw Error('Límite temporal de Spotify');const g=generation;let t=await token();const request=access=>fetch('https://api.spotify.com/v1/'+path,{headers:{Authorization:'Bearer '+access},signal:AbortSignal.timeout(10000),cache:'no-store'});let r=await request(t);if(r.status===401){t=await token(true);r=await request(t);}if(g!==generation)throw Error('Sesión cerrada');if(r.status===429){blockedUntil=Date.now()+1000*Math.max(1,Number(r.headers.get('Retry-After'))||60);error='Límite de peticiones · se usarán alternativas temporalmente';notify();}if(!r.ok)throw Error('Spotify '+r.status);return r.json();}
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
function info(x){const url=x?.images?.find(i=>i.width>=300)?.url||x?.images?.[0]?.url,credit=x?.external_urls?.spotify;if(!url||!credit||!/^https:\/\/[^/]+\//.test(url)||!/^https:\/\/open\.spotify\.com\//.test(credit))return null;return {url,credit,spotify:true};}
export async function spotifyImage(artist,album){const type=album?'album':'artist';const q=album?`album:"${safe(album)}" artist:"${safe(artist)}"`:`artist:"${safe(artist)}"`;const params=new URLSearchParams({q,type,limit:'10',market:'ES'});const j=await api('search?'+params);return info(matchCatalog(j[type+'s']?.items,artist,album));}
