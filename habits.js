// Hábitos tab: weekly activity in local time + listening sessions.
import {buildSessions,sessionStats,weeklyBins,countryCounts,zoneFor,zoneOptions,GAPS,DEFAULT_GAP} from './sessions.js?v=0.4.0';

export function sessionGap(){const v=Number(globalThis.localStorage?.getItem('atlas-session-gap'));return GAPS.includes(v)?v:DEFAULT_GAP;}
export function setSessionGap(v){try{localStorage.setItem('atlas-session-gap',String(v));}catch{}}

const DAYS=['L','M','X','J','V','S','D'];
const pad=n=>String(n).padStart(2,'0');
function duration(ms){const min=Math.round(ms/60000);if(min<60)return `${min} min`;const h=Math.floor(min/60);return `${h} h ${pad(min%60)} min`;}
const pct=(x,f=1)=>(100*x).toLocaleString('es-ES',{maximumFractionDigits:f})+' %';

// h = helpers from app.js: {panel, esc, nf, value, hours}
export function habitsHTML(rows,metric,h){
 const {panel,esc,nf,value,hours}=h;
 const gap=sessionGap(),sessions=buildSessions(rows,gap),st=sessionStats(sessions);
 const card=(label,big,small='')=>`<div class="card"><span>${label}</span><strong>${big}</strong>${small?`<small>${small}</small>`:''}</div>`;

 // 1. Weekly heatmap in local time
 const bins=weeklyBins(rows,x=>metric==='ms'?x.ms:metric==='events'?1:Number(x.ms>=30000)),max=Math.max(1,...bins);
 const countries=countryCounts(rows).filter(([c])=>c);
 const zoneRows=countries.slice(0,12).map(([c,n])=>`<tr><td>${esc(c)}</td><td>${nf.format(n)}</td><td><select data-zone-country="${esc(c)}" aria-label="Zona horaria para ${esc(c)}">${zoneOptions(c).map(z=>`<option value="${esc(z)}" ${z===zoneFor(c)?'selected':''}>${esc(z.replace(/_/g,' '))}</option>`).join('')}</select></td></tr>`).join('');
 const heat=panel('Actividad semanal · hora local',
  `<div class="heat"><span></span>${Array.from({length:24},(_,i)=>`<span>${i%3===0?i:''}</span>`).join('')}${DAYS.map((d,i)=>`<span>${d}</span>${bins.slice(i*24,i*24+24).map((v,hr)=>`<i data-tip="${d} ${hr}:00 · ${value({[metric]:v},metric)}" style="background:rgba(211,75,50,${.06+.94*v/max})"></i>`).join('')}`).join('')}</div>`+
  `<details class="zones"><summary>Hora local según el país de conexión · ${countries.length} ${countries.length===1?'país':'países'}</summary><div class="scroll"><table><thead><tr><th>País</th><th>Eventos</th><th>Zona horaria</th></tr></thead><tbody>${zoneRows}</tbody></table></div><p class="muted">Cada escucha usa la zona de su país de conexión. Los países con varias zonas (EE. UU., Canadá, México…) usan una por defecto: cámbiala si estuviste en otra.</p></details>`);

 if(!sessions.length)return heat;

 // 2. Session summary
 const longest=st.longest[0];
 const summary=panel('Sesiones de escucha',
  `<div class="session-controls"><label>Nueva sesión tras <select id="sessionGap">${GAPS.map(g=>`<option value="${g}" ${g===gap?'selected':''}>${g} min</option>`).join('')}</select> de silencio</label></div>`+
  `<div class="cards">${card('Sesiones',nf.format(st.count))+card('Canciones por sesión',nf.format(st.medianEvents),'mediana')+card('Duración típica',duration(st.medianDuration),'mediana')+card('Sesión más larga',duration(longest.duration),`${longest.local.date} · ${nf.format(longest.events)} canciones`)}</div>`+
  `<p class="muted">${pct(st.longShare)} de tu tiempo de escucha ocurre en sesiones de una hora o más (${nf.format(st.longCount)} sesiones). Las sesiones incluyen todos los eventos, también los saltados.</p>`);

 // 3. Duration distribution: how many sessions vs how much listening time
 const maxCount=Math.max(1,...st.buckets.map(b=>b.count)),maxMs=Math.max(1,...st.buckets.map(b=>b.ms));
 const dist=panel('Duración de las sesiones',
  `<div class="hbars"><span></span><small>Sesiones</small><small>Tiempo escuchado</small>${st.buckets.map(b=>`<span>${b.label}</span><div class="hbar" data-tip="${b.label} · ${nf.format(b.count)} sesiones"><i style="width:${100*b.count/maxCount}%"></i><em>${nf.format(b.count)}</em></div><div class="hbar alt" data-tip="${b.label} · ${hours(b.ms)}"><i style="width:${100*b.ms/maxMs}%"></i><em>${pct(b.ms/st.totalMs,0)}</em></div>`).join('')}</div>`+
  `<p class="muted">Muchas sesiones cortas no pesan casi nada: el tiempo se concentra en las largas.</p>`);

 // 4. Start hour, weekdays vs weekend
 const maxH=Math.max(1,...st.startHour,...st.startHourWeekend);
 const col=(n,hr,label)=>`<i style="height:${Math.max(2,100*n/maxH)}%" data-tip="${label} · ${hr}:00 · ${nf.format(n)} sesiones"></i>`;
 const starts=panel('A qué hora empiezas',
  `<div class="hours"><div class="hours-row"><small>L–V</small><div class="hours-cols">${st.startHour.map((n,hr)=>col(n,hr,'Entre semana')).join('')}</div></div><div class="hours-row weekend"><small>S–D</small><div class="hours-cols">${st.startHourWeekend.map((n,hr)=>col(n,hr,'Fin de semana')).join('')}</div></div><div class="hours-axis"><small></small><div>${Array.from({length:24},(_,i)=>`<span>${i%3===0?i:''}</span>`).join('')}</div></div></div>`+
  `<p class="muted">Hora local de inicio de cada sesión.</p>`);

 // 5. Kind of session: the bridge to constellations
 const k=st.kinds,meaningful=Math.max(1,st.count-k.short);
 const kinds=panel('Cómo son tus sesiones',
  `<div class="cards">${card('Un solo artista',pct(k.mono/meaningful,0),'un artista ≥ 70 % de la sesión')+card('Enfocadas',pct(k.focused/meaningful,0),'2–3 artistas')+card('Variadas',pct(k.varied/meaningful,0),'4 artistas o más')+card('Artistas por sesión',nf.format(st.medianArtists),'mediana')}</div>`+
  `<p class="muted">Sobre ${nf.format(meaningful)} sesiones de 3 canciones o más; ${nf.format(k.short)} sesiones más cortas no cuentan aquí.</p>`);

 // 6. By year
 const years=panel('Sesiones por año',
  `<div class="scroll"><table><thead><tr><th>Año</th><th>Sesiones</th><th>Canciones / sesión</th><th>Duración típica</th><th>Tiempo total</th><th>Un solo artista</th></tr></thead><tbody>${[...st.byYear].reverse().map(y=>`<tr><td>${y.year}</td><td>${nf.format(y.count)}</td><td>${nf.format(y.medianEvents)}</td><td>${duration(y.medianDuration)}</td><td>${hours(y.ms)}</td><td>${pct(y.mono,0)}</td></tr>`).join('')}</tbody></table></div><p class="muted">Canciones y duración: medianas.</p>`);

 // 7. Openers and longest sessions
 const openersMax=st.openers[0]?.[1]||1;
 const openers=panel('Con qué artista abres',
  st.openers.map(([a,n],i)=>`<div class="rank"><small>${i+1}</small><span class="thumb" data-image-artist="${esc(a)}" data-image-album="">♟</span><div><button class="detail" data-kind="artist" data-name="${esc(a)}">${esc(a)}</button><div class="bar"><i style="width:${100*n/openersMax}%"></i></div></div><span class="value">${nf.format(n)} sesiones</span></div>`).join('')+
  `<p class="muted">Primer artista de cada sesión de 3 canciones o más.</p>`);
 const longestTable=panel('Sesiones más largas',
  `<div class="scroll"><table><thead><tr><th>Fecha</th><th>Inicio</th><th>Duración</th><th>Canciones</th><th>Artistas principales</th></tr></thead><tbody>${st.longest.map(s=>`<tr><td>${s.local.date}</td><td>${pad(s.local.hour)}:${pad(s.local.minute)}</td><td>${duration(s.duration)}</td><td>${nf.format(s.events)}</td><td>${esc(s.top.join(' · '))}</td></tr>`).join('')}</tbody></table></div>`);

 return heat+summary+`<div class="grid">${dist}${starts}</div>`+kinds+`<div class="grid">${openers}${longestTable}</div>`+years;
}
