// Hãng đá Lệ Xuân — Ice Blue v3. Single vector source for logo, favicon and PWA.
const colors={bg:'#17669E',rim:'#2E86BC',top:'#E5F8FF',left:'#79D0F3',right:'#2698D1',edge:'#F5FCFF',ink:'#155782'};
const poly=(points,fill)=>({kind:'poly',points,fill});
const line=(points,fill,width)=>({kind:'line',points,fill,width});
const round=(x,y,w,h,r,fill)=>({kind:'round',x,y,w,h,r,fill});
function artwork(variant='logo'){
  const full=variant==='maskable'||variant==='apple';
  const simple=variant==='favicon';
  const scale=variant==='maskable'?.81:variant==='apple'?.92:1;
  const shapes=[round(0,0,64,64,full?0:15,colors.bg)];
  if(!full) shapes.push(round(1.5,1.5,61,61,14,colors.rim),round(3,3,58,58,12,colors.bg));
  const ice=[
    poly([[32,9],[52,20.5],[32,32],[12,20.5]],colors.top),
    poly([[12,20.5],[32,32],[32,55],[12,43.5]],colors.left),
    poly([[32,32],[52,20.5],[52,43.5],[32,55]],colors.right),
    line([[32,9],[52,20.5],[52,43.5],[32,55],[12,43.5],[12,20.5],[32,9]],colors.edge,1.7),
    line([[12,20.5],[32,32],[52,20.5]],colors.edge,1.5),
    line([[32,32],[32,55]],colors.edge,1.5)
  ];
  if(!simple)ice.push(
    line([[20,30],[20,41],[27,45]],colors.ink,3.2),
    line([[38,34],[46,42]],colors.edge,2.8),
    line([[46,29],[38,47]],colors.edge,2.8),
    line([[32,15],[32,26]],colors.ink,1.2),
    line([[27,18],[37,23]],colors.ink,1.2),
    line([[27,23],[37,18]],colors.ink,1.2)
  );
  const tr=([x,y])=>[32+(x-32)*scale,32+(y-32)*scale];
  shapes.push(...ice.map(s=>({...s,points:s.points.map(tr),width:s.width? s.width*scale:undefined})));
  if(!simple&&variant!=='maskable')shapes.push(line([[54,8],[54,14]],colors.edge,1.4),line([[51,11],[57,11]],colors.edge,1.4));
  return shapes;
}
function svg(variant){
 const body=artwork(variant).map(s=>s.kind==='round'?'<rect x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" rx="'+s.r+'" fill="'+s.fill+'"/>':s.kind==='poly'?'<polygon points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="'+s.fill+'"/>':'<polyline points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+s.fill+'" stroke-width="'+s.width+'" stroke-linejoin="round" stroke-linecap="round"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Nước đá Lệ Xuân">'+body+'</svg>\n';
}
export { artwork, svg };
export const LOGO=svg('logo'),FAVICON=svg('favicon'),MASKABLE=svg('maskable'),APPLE=svg('apple');
