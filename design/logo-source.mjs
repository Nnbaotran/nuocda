// Lệ Xuân — LX Aqua v4. Original lettermark and water flow; no ice-cube motif.
const colors={bg:'#176AA6',rim:'#419CD0',white:'#F5FCFF',wave:'#83D9F6'};
const line=(points,fill,width)=>({kind:'line',points,fill,width});
const round=(x,y,w,h,r,fill)=>({kind:'round',x,y,w,h,r,fill});
function artwork(variant='logo'){
  const full=variant==='maskable'||variant==='apple';
  const scale=variant==='maskable'?.80:variant==='apple'?.92:1;
  const shapes=[round(0,0,64,64,full?0:16,colors.bg)];
  if(!full) shapes.push(round(1.2,1.2,61.6,61.6,15,colors.rim),round(2.8,2.8,58.4,58.4,13.4,colors.bg));
  // A unified L/X monogram, with a distinct water-flow underline.
  const mark=[
    line([[15,17],[15,37],[28,37]],colors.white,5.6),
    line([[34,17],[49,37]],colors.white,5.6),
    line([[49,17],[34,37]],colors.white,5.6),
    line(Array.from({length:25},(_,i)=>{const x=15+i*34/24;return [x,46-2.5*Math.sin((x-15)*2*Math.PI/34)];}),colors.wave,3.9)
  ];
  const tr=([x,y])=>[32+(x-32)*scale,32+(y-32)*scale];
  shapes.push(...mark.map(s=>({...s,points:s.points.map(tr),width:s.width*scale})));
  return shapes;
}
function svg(variant){
 const body=artwork(variant).map(s=>s.kind==='round'?'<rect x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" rx="'+s.r+'" fill="'+s.fill+'"/>':s.kind==='poly'?'<polygon points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="'+s.fill+'"/>':'<polyline points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+s.fill+'" stroke-width="'+s.width+'" stroke-linejoin="round" stroke-linecap="round"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Nước đá Lệ Xuân">'+body+'</svg>\n';
}
export { artwork, svg };
export const LOGO=svg('logo'),FAVICON=svg('favicon'),MASKABLE=svg('maskable'),APPLE=svg('apple');
