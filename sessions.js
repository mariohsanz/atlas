// Listening sessions and local time. Pure functions: no DOM, testable in Node.
// Spotify's `ts` is when playback ENDED, so each event starts at ts - ms_played.

// ---------- Local time by connection country ----------
// One default zone per country; countries with several zones can be overridden in Settings/Hábitos.
const ZONES={ES:'Europe/Madrid',PT:'Europe/Lisbon',FR:'Europe/Paris',GB:'Europe/London',IE:'Europe/Dublin',DE:'Europe/Berlin',IT:'Europe/Rome',NL:'Europe/Amsterdam',BE:'Europe/Brussels',CH:'Europe/Zurich',AT:'Europe/Vienna',HU:'Europe/Budapest',PL:'Europe/Warsaw',CZ:'Europe/Prague',GR:'Europe/Athens',SE:'Europe/Stockholm',NO:'Europe/Oslo',DK:'Europe/Copenhagen',FI:'Europe/Helsinki',RO:'Europe/Bucharest',HR:'Europe/Zagreb',TR:'Europe/Istanbul',MA:'Africa/Casablanca',EG:'Africa/Cairo',ZA:'Africa/Johannesburg',US:'America/New_York',CA:'America/Toronto',MX:'America/Mexico_City',PR:'America/Puerto_Rico',CU:'America/Havana',DO:'America/Santo_Domingo',CO:'America/Bogota',PE:'America/Lima',CL:'America/Santiago',AR:'America/Argentina/Buenos_Aires',UY:'America/Montevideo',BR:'America/Sao_Paulo',VE:'America/Caracas',EC:'America/Guayaquil',JP:'Asia/Tokyo',KR:'Asia/Seoul',CN:'Asia/Shanghai',HK:'Asia/Hong_Kong',TW:'Asia/Taipei',TH:'Asia/Bangkok',VN:'Asia/Ho_Chi_Minh',ID:'Asia/Jakarta',SG:'Asia/Singapore',IN:'Asia/Kolkata',AE:'Asia/Dubai',IL:'Asia/Jerusalem',AU:'Australia/Sydney',NZ:'Pacific/Auckland',RU:'Europe/Moscow'};
export const ZONE_CHOICES={US:['America/New_York','America/Chicago','America/Denver','America/Phoenix','America/Los_Angeles','America/Anchorage','Pacific/Honolulu'],CA:['America/St_Johns','America/Halifax','America/Toronto','America/Winnipeg','America/Edmonton','America/Vancouver'],MX:['America/Mexico_City','America/Cancun','America/Chihuahua','America/Tijuana'],BR:['America/Sao_Paulo','America/Manaus','America/Fortaleza'],AU:['Australia/Sydney','Australia/Brisbane','Australia/Adelaide','Australia/Perth'],RU:['Europe/Moscow','Asia/Yekaterinburg','Asia/Novosibirsk','Asia/Vladivostok'],ES:['Europe/Madrid','Atlantic/Canary'],PT:['Europe/Lisbon','Atlantic/Azores']};
export const DEFAULT_ZONE='Europe/Madrid';
const OVERRIDES='atlas-timezones';
let overrides={};
try{overrides=JSON.parse(globalThis.localStorage?.getItem(OVERRIDES)||'{}')||{};}catch{overrides={};}
export function zoneFor(country){return overrides[country]||ZONES[country]||DEFAULT_ZONE;}
export function setZoneOverride(country,zone){if(!country)return;if(!zone||zone===ZONES[country])delete overrides[country];else overrides[country]=zone;try{globalThis.localStorage?.setItem(OVERRIDES,JSON.stringify(overrides));}catch{}offsets.clear();sessionCache.clear();}
export function zoneOptions(country){return [...new Set([zoneFor(country),...(ZONE_CHOICES[country]||[ZONES[country]||DEFAULT_ZONE]),DEFAULT_ZONE])];}

// UTC offset per zone and UTC hour, cached: ~100k distinct hours for 12 years instead of one Intl call per event.
const offsets=new Map(),formatters=new Map();
function formatter(zone){let f=formatters.get(zone);if(!f){try{f=new Intl.DateTimeFormat('en-US',{timeZone:zone,hourCycle:'h23',year:'numeric',month:'numeric',day:'numeric',hour:'numeric',minute:'numeric'});}catch{f=formatter(DEFAULT_ZONE);}formatters.set(zone,f);}return f;}
function offsetMs(zone,ms){
 const h=Math.floor(ms/3600000);let byHour=offsets.get(zone);if(!byHour)offsets.set(zone,byHour=new Map());
 let o=byHour.get(h);
 if(o===undefined){const p={};for(const x of formatter(zone).formatToParts(new Date(h*3600000)))p[x.type]=x.value;o=Date.UTC(+p.year,+p.month-1,+p.day,+p.hour%24,+p.minute)-h*3600000;byHour.set(h,o);}
 return o;
}
// Local wall-clock parts. `day` is 0 = Monday … 6 = Sunday.
export function localTime(ms,country){const zone=zoneFor(country),t=ms+offsetMs(zone,ms),d=new Date(t);return {zone,day:(d.getUTCDay()+6)%7,hour:d.getUTCHours(),minute:d.getUTCMinutes(),date:d.toISOString().slice(0,10),year:d.getUTCFullYear()};}

// ---------- Sessions ----------
export const GAPS=[15,30,60];
export const DEFAULT_GAP=30;
const CHOSEN=new Set(['clickrow','playbtn']); // started by you, not by the queue
const sessionCache=new Map();
function signature(rows,gap){return [rows.length,rows[0]?.ts,rows.at(-1)?.ts,gap,JSON.stringify(overrides)].join('|');}
function mostCommon(map){let best=null,n=-1;for(const [k,v] of map)if(v>n){best=k;n=v;}return best;}

// Groups events into sessions: a new session starts when the silence since the previous event ends exceeds `gapMin`.
// Overlapping events (two devices at once) stay in the same session.
export function buildSessions(rows,gapMin=DEFAULT_GAP){
 const sig=signature(rows,gapMin);if(sessionCache.has(sig))return sessionCache.get(sig);
 const items=[];
 for(const r of rows){const end=Date.parse(r.ts);if(!Number.isFinite(end))continue;items.push({r,start:end-Math.max(0,r.ms||0),end});}
 items.sort((a,b)=>a.start-b.start||a.end-b.end);
 const gap=gapMin*60000,groups=[];let g=null;
 for(const it of items){if(!g||it.start-g.end>gap){g={start:it.start,end:it.end,rows:[]};groups.push(g);}g.rows.push(it.r);if(it.end>g.end)g.end=it.end;}
 const sessions=groups.map((g,i)=>summarize(g,i));
 sessionCache.clear();sessionCache.set(sig,sessions);
 return sessions;
}
function summarize(g,id){
 const artists=new Map(),countries=new Map();let plays=0,ms=0,skipKnown=0,skipped=0,chosen=0,shuffleKnown=0,shuffled=0;
 for(const r of g.rows){
  artists.set(r.artist,(artists.get(r.artist)||0)+1);if(r.country)countries.set(r.country,(countries.get(r.country)||0)+1);
  if(r.ms>=30000)plays++;ms+=r.ms||0;
  if(typeof r.skipped==='boolean'){skipKnown++;skipped+=r.skipped;}
  if(typeof r.shuffle==='boolean'){shuffleKnown++;shuffled+=r.shuffle;}
  if(CHOSEN.has(r.reasonStart))chosen++;
 }
 const country=mostCommon(countries),top=[...artists].sort((a,b)=>b[1]-a[1]);
 return {id,start:g.start,end:g.end,duration:g.end-g.start,events:g.rows.length,plays,ms,rows:g.rows,
  artists,distinct:artists.size,topArtist:top[0]?.[0]||null,topShare:top.length?top[0][1]/g.rows.length:0,top:top.slice(0,3).map(x=>x[0]),
  first:g.rows[0],country,local:localTime(g.start,country),skipKnown,skipped,chosen,shuffleKnown,shuffled};
}

// ---------- Statistics ----------
export const DURATION_BUCKETS=[[0,5,'< 5 min'],[5,15,'5–15 min'],[15,30,'15–30 min'],[30,60,'30–60 min'],[60,120,'1–2 h'],[120,240,'2–4 h'],[240,Infinity,'> 4 h']];
export function median(values){if(!values.length)return 0;const s=[...values].sort((a,b)=>a-b),m=s.length>>1;return s.length%2?s[m]:(s[m-1]+s[m])/2;}
// Kind by how concentrated the session is: one artist ≥ 70 % of events, up to 3 artists, or varied.
export function sessionKind(s){if(s.events<3)return 'short';if(s.topShare>=.7)return 'mono';if(s.distinct<=3)return 'focused';return 'varied';}
export function sessionStats(sessions){
 const totalMs=sessions.reduce((a,s)=>a+s.ms,0)||1;
 const buckets=DURATION_BUCKETS.map(([lo,hi,label])=>{const inB=sessions.filter(s=>s.duration>=lo*60000&&s.duration<hi*60000);return {label,count:inB.length,ms:inB.reduce((a,s)=>a+s.ms,0)};});
 const startHour=Array(24).fill(0),startHourWeekend=Array(24).fill(0);
 for(const s of sessions)(s.local.day>=5?startHourWeekend:startHour)[s.local.hour]++;
 const years=new Map();
 for(const s of sessions){const y=s.local.year;if(!years.has(y))years.set(y,[]);years.get(y).push(s);}
 const byYear=[...years].sort((a,b)=>a[0]-b[0]).map(([year,list])=>({year,count:list.length,medianEvents:median(list.map(s=>s.events)),medianDuration:median(list.map(s=>s.duration)),ms:list.reduce((a,s)=>a+s.ms,0),mono:list.filter(s=>sessionKind(s)==='mono').length/list.length}));
 const kinds={short:0,mono:0,focused:0,varied:0};for(const s of sessions)kinds[sessionKind(s)]++;
 const openers=new Map();for(const s of sessions){if(s.events<3)continue;const a=s.first.artist;openers.set(a,(openers.get(a)||0)+1);}
 const longest=[...sessions].sort((a,b)=>b.duration-a.duration).slice(0,10);
 const long=sessions.filter(s=>s.duration>=3600000);
 return {count:sessions.length,medianEvents:median(sessions.map(s=>s.events)),medianDuration:median(sessions.map(s=>s.duration)),
  medianArtists:median(sessions.filter(s=>s.events>=3).map(s=>s.distinct)),longShare:long.reduce((a,s)=>a+s.ms,0)/totalMs,longCount:long.length,
  buckets,startHour,startHourWeekend,byYear,kinds,openers:[...openers].sort((a,b)=>b[1]-a[1]).slice(0,10),longest,totalMs};
}
// Weekly heatmap in local time: 7 × 24 bins, Monday first.
export function weeklyBins(rows,valueOf){const bins=Array(168).fill(0);for(const r of rows){const end=Date.parse(r.ts);if(!Number.isFinite(end))continue;const l=localTime(end-Math.max(0,r.ms||0),r.country);bins[l.day*24+l.hour]+=valueOf(r);}return bins;}
export function countryCounts(rows){const m=new Map();for(const r of rows){const c=r.country||'';m.set(c,(m.get(c)||0)+1);}return [...m].sort((a,b)=>b[1]-a[1]);}
