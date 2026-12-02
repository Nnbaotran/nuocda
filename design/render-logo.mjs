import {artwork,LOGO,FAVICON} from './logo-source.mjs';
import {writeFileSync,mkdirSync} from 'node:fs';
// Rasterize the same vector geometry with 2x2 supersampling; no external dependency.
function raster(art,size){
 const rgba=hex=>[parseInt(hex.slice(1,3),16),parseInt(hex.slice(3,5),16),parseInt(hex.slice(5,7),16),255];
 const shapes=art.map(s=>({...s,rgba:rgba(s.fill)}));
 function inside(s,x,y){
  if(s.kind==='round'){
   if(x<s.x||y<s.y||x>s.x+s.w||y>s.y+s.h)return false;
   const dx=Math.max(s.x+s.r-x,0,x-(s.x+s.w-s.r)),dy=Math.max(s.y+s.r-y,0,y-(s.y+s.h-s.r));
   return dx*dx+dy*dy<=s.r*s.r;
  }
  if(s.kind==='poly'){
   let a=false;for(let i=0,j=s.points.length-1;i<s.points.length;j=i++){
    const [xi,yi]=s.points[i],[xj,yj]=s.points[j];
    if((yi>y)!==(yj>y)&&x<(xj-xi)*(y-yi)/(yj-yi)+xi)a=!a;
   }return a;
  }
  for(let i=1;i<s.points.length;i++){
   const [a,b]=s.points[i-1],[c,d]=s.points[i],dx=c-a,dy=d-b;
   const t=Math.max(0,Math.min(1,((x-a)*dx+(y-b)*dy)/(dx*dx+dy*dy||1)));
   if((x-a-t*dx)**2+(y-b-t*dy)**2<=(s.width/2)**2)return true;
  }return false;
 }
 const palette=[],lookup=new Map(),data=[];
 const get=(x,y)=>{for(let i=shapes.length-1;i>=0;i--)if(inside(shapes[i],x,y))return shapes[i].rgba;return [0,0,0,0];};
 for(let y=0;y<size;y++){
  data.push(0);
  for(let x=0;x<size;x++){
   let r=0,g=0,b=0,a=0;
   for(const v of [.25,.75])for(const u of [.25,.75]){
    const c=get((x+u)*64/size,(y+v)*64/size);r+=c[0]*c[3];g+=c[1]*c[3];b+=c[2]*c[3];a+=c[3];
   }
   const c=a?[Math.round(r/a),Math.round(g/a),Math.round(b/a),Math.round(a/4)]:[0,0,0,0],key=c.join(',');
   let k=lookup.get(key);
   if(k===undefined){if(palette.length<256){k=palette.length;palette.push(c);}else{k=palette.reduce((best,v,i)=>{const dist=z=>z.reduce((sum,n,j)=>sum+(n-c[j])**2,0);return dist(v)<dist(palette[best])?i:best;},0);}lookup.set(key,k);}
   data.push(k);
  }
 }return {palette,data};
}
function png(art,size){
 const {palette,data}=raster(art,size);
 const be=n=>[(n>>>24)&255,(n>>>16)&255,(n>>>8)&255,n&255];
 function chunk(name,bytes){const body=[...name].map(s=>s.charCodeAt(0)).concat(bytes);let crc=0xffffffff;for(const b of body){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0);}return be(bytes.length).concat(body,be((crc^0xffffffff)>>>0));}
 // Fixed-Huffman deflate, using distance=1 runs. Valid zlib wrapper and Adler32.
 let bits=0,n=0,out=[0x78,0x01];
 function put(v,k){bits|=v<<n;n+=k;while(n>=8){out.push(bits&255);bits>>>=8;n-=8;}}
 function rev(v,k){let r=0;while(k--){r=(r<<1)|(v&1);v>>>=1;}return r;}
 function sym(s){if(s<144)put(rev(0x30+s,8),8);else if(s<256)put(rev(0x190+s-144,9),9);else if(s<280)put(rev(s-256,7),7);else put(rev(0xc0+s-280,8),8);}
 const bases=[3,4,5,6,7,8,9,10,11,13,15,17,19,23,27,31,35,43,51,59,67,83,99,115,131,163,195,227,258],extras=[0,0,0,0,0,0,0,0,1,1,1,1,2,2,2,2,3,3,3,3,4,4,4,4,5,5,5,5,0];
 put(1,1);put(1,2);
 for(let i=0;i<data.length;){let run=0;if(i&&data[i]===data[i-1])while(run<258&&i+run<data.length&&data[i+run]===data[i-1])run++;
  if(run>=3){let j=bases.length-1;while(bases[j]>run)j--;sym(257+j);put(run-bases[j],extras[j]);put(0,5);i+=run;}else sym(data[i++]);}
 sym(256);if(n)out.push(bits&255);let a=1,b=0;for(const v of data){a=(a+v)%65521;b=(b+a)%65521;}out.push(...be((b<<16)|a));
 return [137,80,78,71,13,10,26,10].concat(chunk('IHDR',be(size).concat(be(size),[8,3,0,0,0])),chunk('PLTE',palette.flatMap(c=>c.slice(0,3))),chunk('tRNS',palette.map(c=>c[3])),chunk('IDAT',out),chunk('IEND',[]));
}

const assets=new URL('../public/assets/',import.meta.url);
mkdirSync(new URL('icons/',assets),{recursive:true});
writeFileSync(new URL('logo-v5.svg',assets),LOGO);
writeFileSync(new URL('favicon-v5.svg',assets),FAVICON);
for(const [file,variant,size] of [["favicon-32-v5.png","favicon",32],["icon-192-v5.png","logo",192],["icon-512-v5.png","logo",512],["icon-maskable-512-v5.png","maskable",512],["apple-touch-icon-v5.png","apple",180]])writeFileSync(new URL('icons/'+file,assets),Uint8Array.from(png(artwork(variant),size)));
