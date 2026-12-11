// A proportional, trackless scrollbar; native scrolling remains available.
export function mountScrollbars(root){
 for(const rail of root.querySelectorAll('.chart-scrollbar')){
  const wrap=rail.nextElementSibling, chart=wrap.querySelector('.chart'), thumb=rail.firstElementChild;
  if(!chart)continue;
  const max=()=>Math.max(0,chart.scrollWidth-chart.clientWidth);
  function sync(){if(!rail.isConnected){observer.disconnect();return;}const overflow=max();rail.hidden=overflow<1;rail.style.marginLeft=chart.offsetLeft-wrap.offsetLeft+'px';const w=rail.clientWidth, size=w*chart.clientWidth/Math.max(1,chart.scrollWidth);thumb.style.width=size+'px';thumb.style.left=(overflow?chart.scrollLeft/overflow*(w-size):0)+'px';rail.setAttribute('aria-valuemin','0');rail.setAttribute('aria-valuemax',String(Math.round(overflow)));rail.setAttribute('aria-valuenow',String(Math.round(chart.scrollLeft)));}
  const observer=new ResizeObserver(sync);observer.observe(chart);chart.addEventListener('scroll',sync,{passive:true});
  let grab=null;function move(e){const rect=rail.getBoundingClientRect(), travel=rect.width-thumb.offsetWidth;if(travel>0)chart.scrollLeft=Math.max(0,Math.min(1,(e.clientX-rect.left-grab)/travel))*max();}
  rail.addEventListener('pointerdown',e=>{if(e.button!==0)return;e.preventDefault();grab=e.target===thumb?e.clientX-thumb.getBoundingClientRect().left:thumb.offsetWidth/2;rail.setPointerCapture(e.pointerId);move(e);});
  rail.addEventListener('pointermove',e=>{if(grab!==null)move(e)});for(const type of ['pointerup','pointercancel','lostpointercapture'])rail.addEventListener(type,()=>{grab=null});
  rail.addEventListener('keydown',e=>{const delta={ArrowLeft:-24,ArrowRight:24,PageUp:-chart.clientWidth,PageDown:chart.clientWidth,Home:-max(),End:max()}[e.key];if(delta!==undefined){e.preventDefault();chart.scrollLeft+=delta;}});sync();
 }
}
