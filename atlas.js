const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const taxonomy={'Rock alternativo':['Rock','Alternativo'],'Indie rock':['Rock','Alternativo','Indie rock'],'Rock progresivo':['Rock','Progresivo'],'Grunge':['Rock','Alternativo','Grunge'],'Stoner rock':['Rock','Stoner rock'],'Trip hop':['Electrónica','Trip hop'],'Jazz':['Jazz','Sin subgénero'],'Electrónica':['Electrónica','Sin subgénero'],'Metal progresivo':['Metal','Progresivo']};
const palette=[['Rock',8],['Metal',278],['Electrónica',208],['Jazz',156],['Pop',43],['Hip hop',326]];
const hue=s=>palette.find(x=>x[0]===s)?.[1]??([...s].reduce((a,c)=>(a*31+c.charCodeAt(0))>>>0,0)%360);
export const radii=[0, .5,.75,.875,.9375,.96875];
export function buildAtlas(rows,metric){const root={id:'root',name:'ATLAS',depth:0,children:new Map(),v:0,events:0};const nodes=new Map([[root.id,root]]);for(const r of rows){if(r.ms<=0)continue;const tags=r.subgenre?[r.genre,r.subgenre,r.subsubgenre]:taxonomy[r.genre]??[r.genre||'Sin clasificar','Sin subgénero'];const chain=[[tags[0]||'Sin clasificar',1],[tags[1]||'Sin subgénero',2],...(tags[2]?[[tags[2],3]]:[]),[r.artist,4],[r.album,5]];let p=root;const v=metric==='ms'?r.ms:metric==='events'?1:Number(r.ms>=30000);p.v+=v;p.events++;for(const [name,depth] of chain){const id=JSON.stringify([p.id,depth,name]);if(!p.children.has(depth+":"+name)){const n={id,name,depth,children:new Map(),v:0,events:0,parent:p,artist:r.artist,h:depth===1?hue(name):p.h};p.children.set(depth+":"+name,n);nodes.set(id,n);}p=p.children.get(depth+":"+name);p.v+=v;p.events++;}}
const leaves=[];function collect(n){n.children=[...n.children.values()].sort((a,b)=>a.name.localeCompare(b.name,'es'));if(n.depth===5)leaves.push(n);else n.children.forEach(collect);}collect(root);let total=0;for(let i=0;i<leaves.length;i++){const n=leaves[i],next=leaves[(i+1)%leaves.length];n.pos=total;total+=n.parent===next.parent?1:n.parent.parent===next.parent.parent?2.8:4.2;}for(const n of leaves)n.a=n.pos/total*2*Math.PI-Math.PI/2;function center(n){n.children.forEach(center);if(n.children.length)n.a=(n.children[0].a+n.children.at(-1).a)/2;}center(root);return {root,nodes};}
const fmt=(n,m)=>m==='ms'?`${(n.v/3600000).toLocaleString('es-ES',{maximumFractionDigits:1})} h`:`${n.v.toLocaleString('es-ES')} ${m==='plays'?'escuchas ≥30 s':'eventos'}`;
// ATLAS · canal de piedra y metal fundido. Sin dependencias ni cambios de datos.
const C=400,R=355,TAU=2*Math.PI;
const pt=(r,a)=>[C+r*Math.cos(a),C+r*Math.sin(a)];
const rr=n=>R*radii[n.depth];
const num=x=>Number(x.toFixed(3));
const xy=p=>p.map(num).join(' ');
const arc=(r,a,b)=>`M ${xy(pt(r,a))} A ${r} ${r} 0 ${b-a>Math.PI?1:0} 1 ${xy(pt(r,b))}`;
const line=(r,a,s)=>`M ${xy(pt(r,a))} L ${xy(pt(s,a))}`;
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const shade=(n,delta=0)=>{const k=n.parent?.children.indexOf(n)??0;const h=(n.h+((n.depth>1)?((k%5)-2)*4:0)+360)%360;return `hsl(${h} ${[0,78,73,65,58,50][n.depth]}% ${clamp([0,47,51,55,59,63][n.depth]+(n.depth>1?((k%3)-1)*6:0)+delta,12,93)}%)`;};
const widths=[0,24,10,6,3.8,2.4];
const sizes=[0,18,12,8,5.5,4];
let serial=0;
function camera(f,root){if(f===root)return [0,0,800,800];const pts=[];function add(n){pts.push(pt(rr(n),n.a));const by=new Map();for(const k of n.children){if(!by.has(k.depth))by.set(k.depth,[]);by.get(k.depth).push(k);add(k);}for(const [d,ks] of by){const a=Math.min(n.a,...ks.map(k=>k.a)),b=Math.max(n.a,...ks.map(k=>k.a));for(let i=0;i<=Math.max(1,Math.ceil((b-a)*40));i++){const t=i/Math.max(1,Math.ceil((b-a)*40));pts.push(pt(R*radii[d],a+(b-a)*t));}}}add(f);const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);const loX=Math.min(...xs),hiX=Math.max(...xs),loY=Math.min(...ys),hiY=Math.max(...ys);const w=Math.max(48,(hiX-loX)*1.24+28,(hiY-loY)*1.24+28);return [(loX+hiX-w)/2,(loY+hiY-w)/2,w,w];}
const css=`<style>
.atlas-shell{--atlas-bg:#101827;--atlas-ink:#e0e9fa;position:relative;min-width:0;color:var(--atlas-ink);background:var(--atlas-bg);border:1px solid #334964;box-shadow:3px 3px 0 #8297b2;padding:10px;overflow:hidden}
.atlas-shell .radial-atlas{background:var(--atlas-bg);width:100%;height:auto;max-height:72vh;aspect-ratio:1;display:block;touch-action:manipulation;transition:none;overflow:hidden}
.atlas-shell .atlas-controls,.atlas-shell .atlas-legend,.atlas-shell .atlas-children{gap:6px;margin:6px 0;align-items:center}
.atlas-shell button{background:#1d2c43;color:#e0e9fa;border:1px solid #587197;border-radius:0;box-shadow:1px 1px 0 #09101c;padding:5px 8px;cursor:pointer}
.atlas-shell button:hover,.atlas-shell button:focus-visible{background:#344a67;outline:1px solid #9dbce5}
.atlas-shell button:disabled{opacity:.5;cursor:default}
.atlas-shell .atlas-controls span,.atlas-shell .atlas-caption{color:#b4c6df;font-size:11px;overflow-wrap:anywhere}
.atlas-shell .atlas-children{max-height:160px;overflow:auto;padding:2px}
.atlas-shell .atlas-node{outline:none;cursor:pointer}
.atlas-shell .atlas-node .atlas-hit{stroke:none!important;fill:transparent!important}
.atlas-shell .atlas-node:hover .atlas-gem,.atlas-shell .atlas-node:focus-visible .atlas-gem{stroke:#fff!important;stroke-width:1.6!important}
.atlas-shell .atlas-dim{opacity:.045;pointer-events:none;transition:opacity 320ms ease}
.atlas-shell .atlas-bright{opacity:1;transition:opacity 320ms ease}
.atlas-shell .atlas-dim text{opacity:0}
.atlas-shell .atlas-label{font-family:monospace;font-size:11px;fill:#dce7f7!important;pointer-events:none;paint-order:stroke;stroke:#101827;stroke-width:3px;stroke-linejoin:round}
.atlas-shell .atlas-rail{pointer-events:none}
.atlas-shell .atlas-node:focus-visible{outline:none}
.atlas-shell .atlas-focus-title{font-size:13px;font-weight:bold;color:#f0f5ff}
.atlas-shell .atlas-caption{margin:8px 0 0}
@media(prefers-reduced-motion:reduce){.atlas-shell .atlas-dim,.atlas-shell .atlas-bright{transition:none}}
</style>`;
export function atlas(rows,metric,focus='root'){
 const {root,nodes}=buildAtlas(rows,metric),f=nodes.get(focus)||root;
 if(!root.children.length)return '<p>Sin música registrada.</p>';
 const prefix=`molten-${++serial}`,global=f===root,focusIds=new Set();function select(n){focusIds.add(n.id);n.children.forEach(select);}select(f);
 const all=[...nodes.values()].filter(n=>n!==root), state=n=>focusIds.has(n.id)?'atlas-bright':'atlas-dim';
 const rails=[],defs=[];let dots='',labels='';
 // All stone channels are drawn first, then the recessed liquid and its reflection.
 // This prevents stone rims from closing the junctions where a radial line meets an arc.
 function rail(d,w,n,end=n,ring=false,geom=null){const id=`${prefix}-g${defs.length}`,p1=pt(rr(n),n.a),p2=pt(rr(end),end.a);let x1=p1[0],y1=p1[1],x2=p2[0],y2=p2[1];if(Math.hypot(x2-x1,y2-y1)<1){x1-=10;y1-=10;x2+=10;y2+=10;}defs.push(`<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${num(x1)}" y1="${num(y1)}" x2="${num(x2)}" y2="${num(y2)}"><stop offset="0" stop-color="${shade(n,-8)}"/><stop offset=".38" stop-color="${shade(n,9)}"/><stop offset=".64" stop-color="${shade(end,-4)}"/><stop offset="1" stop-color="${shade(end,10)}"/></linearGradient>`);rails.push({d,w,id,n,ring,geom,cls:ring?(global?'atlas-bright':'atlas-dim'):state(n)});}
 // The inner ring is continuous; each color occupies a sector between neighboring genres.
 const genres=root.children;const first=genres[0].a;
 for(let i=0;i<genres.length;i++){const n=genres[i],next=genres[(i+1)%genres.length];const a=n.a,b=i===genres.length-1?first+TAU:next.a;if(b-a>=TAU-1e-8){rail(arc(rr(n),a,a+Math.PI),widths[1],n,n,true,[rr(n),a,a+Math.PI]);rail(arc(rr(n),a+Math.PI,a+TAU),widths[1],n,n,true,[rr(n),a+Math.PI,a+TAU]);}else rail(arc(rr(n),a,b),widths[1],n,next,true,[rr(n),a,b]);}
 for(const n of all){if(!n.children.length)continue;const by=new Map();for(const k of n.children){if(!by.has(k.depth))by.set(k.depth,[]);by.get(k.depth).push(k);}for(const [d,ks] of by){const rad=R*radii[d],w=widths[d],a=Math.min(n.a,...ks.map(k=>k.a)),b=Math.max(n.a,...ks.map(k=>k.a));rail(line(rr(n),n.a,rad),w,n,ks[Math.floor(ks.length/2)],false,[rr(n),n.a,rad,n.a]);if(b-a>1e-8)rail(arc(rad,a,b),w,n,ks.at(-1),false,[rad,a,b]);}}
 // Stone lips each take 1/3 of the liquid width. Highlights are layered, not a neon halo.
 const layers=[{mul:5/3,stroke:()=> '#292b3b'},{mul:1.53,stroke:()=> '#9296a6'},{mul:1.25,stroke:()=> '#c3c4ce'},{mul:1.12,stroke:()=> '#484857'},{mul:1,stroke:q=>`url(#${q.id})`}];
 let paths='';for(const l of layers){for(const q of rails){paths+=`<path class="atlas-rail ${q.cls}" d="${q.d}" fill="none" stroke="${l.stroke(q)}" stroke-width="${num(q.w*l.mul)}" stroke-linecap="${l.dash?'butt':'round'}" stroke-linejoin="round" ${l.dash?`stroke-opacity=".72" stroke-dasharray="${num(q.w*1.35)} ${num(q.w*2.7)} ${num(q.w*.45)} ${num(q.w*1.9)}"`:''}/>`;}}
 // Organic liquid highlights: a tapered, undulating ribbon, static and contained in the channel.
 for(const q of rails){if(!q.geom)continue;const [r,a,b,d]=q.geom,isArc=d===undefined,len=isArc?r*(b-a):Math.abs(b-r);if(len<2)continue;const steps=Math.max(5,Math.min(180,Math.ceil(len/Math.max(1.2,q.w*.18))));const left=[],right=[];const phase=(q.n.name.length%9)*.71;for(let i=0;i<=steps;i++){const t=i/steps,u=t*len/Math.max(9,q.w*3.2);const offset=q.w*.22*Math.sin(u*2.7+phase);const half=q.w*(.035+.13*Math.pow(.5+.5*Math.sin(u*4.3+phase),3))*Math.min(1,t*12,(1-t)*12);const ang=isArc?a+(b-a)*t:a,rad=isArc?r:r+(b-r)*t;const base=pt(rad,ang),nx=isArc?Math.cos(ang):-Math.sin(ang),ny=isArc?Math.sin(ang):Math.cos(ang);left.push([base[0]+nx*(offset-half),base[1]+ny*(offset-half)]);right.push([base[0]+nx*(offset+half),base[1]+ny*(offset+half)]);}paths+=`<path class="atlas-rail ${q.cls}" d="M ${left.map(xy).join(' L ')} L ${right.reverse().map(xy).join(' L ')} Z" fill="${shade(q.n,39)}" opacity=".8"/>`;}
 for(const n of all){const [x,y]=pt(rr(n),n.a),s=sizes[n.depth],tip=`${n.name} · ${fmt(n,metric)} · ${['','Género','Subgénero','Subsubgénero','Artista','Álbum'][n.depth]}`,active=focusIds.has(n.id),attrs=`data-atlas-id="${esc(n.id)}" data-tip="${esc(tip)}" ${n.depth===5?`data-album="${esc(JSON.stringify([n.artist,n.name]))}"`:''}`;dots+=`<g class="atlas-node ${state(n)}" tabindex="${active?0:-1}" role="button" aria-label="${esc(tip)}" ${attrs} transform="translate(${num(x)} ${num(y)})"><rect x="${-s*.68}" y="${-s*.68}" width="${s*1.36}" height="${s*1.36}" fill="#343647"/><rect x="${-s*.57}" y="${-s*.57}" width="${s*1.14}" height="${s*1.14}" fill="#b7bac5"/><rect x="${-s*.43}" y="${-s*.43}" width="${s*.86}" height="${s*.86}" fill="#434652"/><rect class="atlas-gem" x="${-s*.34}" y="${-s*.34}" width="${s*.68}" height="${s*.68}" fill="${shade(n,7)}"/><path d="M ${-s*.23} ${s*.1} V ${-s*.23} H ${s*.1}" stroke="${shade(n,37)}" stroke-width="${s*.13}" fill="none"/><circle class="atlas-hit" r="${Math.max(s*.75,3.2)}" fill="transparent"/></g>`;if(global&&n.depth===1){const [tx,ty]=pt(rr(n)-28,n.a);labels+=`<text class="atlas-label" x="${num(tx)}" y="${num(ty)}" text-anchor="middle" dominant-baseline="central">${esc(n.name)}</text>`;}}
 const ancestors=[];for(let n=f;n&&n!==root;n=n.parent)ancestors.unshift(n);
 const button=n=>`<button data-atlas-id="${esc(n.id)}" ${n.depth===5?`data-album="${esc(JSON.stringify([n.artist,n.name]))}"`:''}>${esc(n.name)} · ${esc(fmt(n,metric))}</button>`;
 const box=camera(f,root).map(num).join(' ');
 return `${css}<div class="atlas-shell" data-atlas-focus="${esc(f.id)}"><div class="atlas-controls"><button data-atlas-id="root" ${global?'disabled':''}>Vista global</button>${!global?`<button data-atlas-id="${esc(f.parent.id)}">← Atrás</button>`:''}<span>${ancestors.map(n=>`<button data-atlas-id="${esc(n.id)}" ${n===f?'disabled':''}>${esc(n.name)}</button>`).join(' / ')||'Biblioteca completa'}</span></div><svg class="radial-atlas" xmlns="http://www.w3.org/2000/svg" viewBox="${box}" data-camera="${box}" aria-label="Atlas musical interactivo"><defs>${defs.join('')}</defs>${paths}${dots}${labels}</svg>${global?`<div class="atlas-legend">${genres.map(n=>`<button data-atlas-id="${esc(n.id)}"><i style="background:${shade(n)}"></i>${esc(n.name)}</button>`).join('')}</div>`:`<div class="atlas-focus-title">${esc(f.name)} · ${esc(fmt(f,metric))}</div><div class="atlas-children">${f.children.map(button).join('')}</div>`}<p class="atlas-caption">Selecciona un nodo para acercarte · Álbumes: abrir ficha · Cinco alturas fijas · Taxonomía provisional</p></div>`;
}
// Hook into the existing app's delegated click. app.js still owns navigation,
// filters, modal and IndexedDB. Capture the old camera, let its normal render
// finish synchronously, then animate the new SVG between the two cameras.
if(typeof document!=='undefined'){
 document.addEventListener('click',event=>{
  const target=event.target.closest?.('[data-atlas-id]'),shell=target?.closest('.atlas-shell');
  if(!shell||target.disabled||target.dataset.album||target.dataset.atlasId===shell.dataset.atlasFocus)return;
  const old=shell.querySelector('svg.radial-atlas');if(!old)return;
  const start=old.getAttribute('viewBox').split(/\s+/).map(Number);
  queueMicrotask(()=>{
   const fresh=document.querySelector('#content .atlas-shell svg.radial-atlas');if(!fresh||fresh===old)return;
   const finish=fresh.dataset.camera.split(/\s+/).map(Number);
   if(matchMedia('(prefers-reduced-motion: reduce)').matches||start.some(x=>!Number.isFinite(x)))return;
   if(start.every((v,i)=>Math.abs(v-finish[i])<.01))return;
   const forward=finish[2]<start[2];const dim=[...fresh.querySelectorAll('.atlas-dim')];
   // Keep the surrounding branches briefly visible during the zoom, then fade them.
   if(forward)dim.forEach(el=>{el.style.transition='none';el.style.opacity='.7';});
   fresh.setAttribute('viewBox',start.join(' '));const t0=performance.now(),duration=540;
   function frame(now){if(!fresh.isConnected)return;const t=clamp((now-t0)/duration,0,1),e=t<.5?4*t*t*t:1-Math.pow(-2*t+2,3)/2;const w=Math.exp(Math.log(start[2])*(1-e)+Math.log(finish[2])*e);const cx=(start[0]+start[2]/2)*(1-e)+(finish[0]+finish[2]/2)*e,cy=(start[1]+start[3]/2)*(1-e)+(finish[1]+finish[3]/2)*e;fresh.setAttribute('viewBox',`${cx-w/2} ${cy-w/2} ${w} ${w}`);if(forward){const o=.7*(1-clamp((t-.25)/.65,0,1))+.045*clamp((t-.25)/.65,0,1);dim.forEach(el=>el.style.opacity=String(o));}if(t<1)requestAnimationFrame(frame);else{fresh.setAttribute('viewBox',fresh.dataset.camera);dim.forEach(el=>{el.style.removeProperty('opacity');el.style.removeProperty('transition');});}}
   requestAnimationFrame(frame);
  });
 },true);
}
