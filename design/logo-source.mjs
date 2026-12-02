// Lệ Xuân — Aqua Flow v5. Two flowing ribbons; pale blue background, no letters or ice.
const colors={bg:'#EAF6FE',highlight:'#F7FCFF',blue:'#287FB8',aqua:'#65BDE8'};
const round=(x,y,w,h,r,fill)=>({kind:'round',x,y,w,h,r,fill});
const polygon=(points,fill)=>({kind:'poly',points,fill});
function ribbon(start,segments,fill){
  const points=[start];
  let [x0,y0]=start;
  for(const [x1,y1,x2,y2,x3,y3] of segments){
    for(let i=1;i<=16;i++){
      const t=i/16,u=1-t;
      points.push([+(u*u*u*x0+3*u*u*t*x1+3*u*t*t*x2+t*t*t*x3).toFixed(3),+(u*u*u*y0+3*u*u*t*y1+3*u*t*t*y2+t*t*t*y3).toFixed(3)]);
    }
    [x0,y0]=[x3,y3];
  }
  return polygon(points,fill);
}
function artwork(variant='logo'){
  const full=variant==='maskable'||variant==='apple';
  const scale=variant==='maskable'?.80:variant==='apple'?.93:1;
  const shapes=[round(0,0,64,64,full?0:16,colors.bg)];
  if(!full)shapes.push(round(1.2,1.2,61.6,61.6,15,colors.highlight),round(2.4,2.4,59.2,59.2,14,colors.bg));
  // Two complementary fluid ribbons, with a light negative-space channel.
  const mark=[
    ribbon([13,37],[[12,27,22,18,31,12],[32,19,40,24,41,29],[32,24,23,29,13,37]],colors.aqua),
    ribbon([13,42],[[24,34,31,28,43,33],[48,35,51,29,50,23],[57,33,52,48,42,52],[29,58,17,51,13,42]],colors.blue),
    ribbon([20,43],[[29,37,35,35,43,39],[37,45,28,48,20,43]],colors.bg)
  ];
  const tr=([x,y])=>[+(32+(x-32)*scale).toFixed(3),+(32+(y-32)*scale).toFixed(3)];
  shapes.push(...mark.map(s=>({...s,points:s.points.map(tr)})));
  return shapes;
}
function svg(variant){
 const body=artwork(variant).map(s=>s.kind==='round'?'<rect x="'+s.x+'" y="'+s.y+'" width="'+s.w+'" height="'+s.h+'" rx="'+s.r+'" fill="'+s.fill+'"/>':s.kind==='poly'?'<polygon points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="'+s.fill+'"/>':'<polyline points="'+s.points.map(p=>p.join(',')).join(' ')+'" fill="none" stroke="'+s.fill+'" stroke-width="'+s.width+'" stroke-linejoin="round" stroke-linecap="round"/>').join('');
 return '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Nước đá Lệ Xuân">'+body+'</svg>\n';
}
export { artwork, svg };
export const LOGO=svg('logo'),FAVICON=svg('favicon'),MASKABLE=svg('maskable'),APPLE=svg('apple');
