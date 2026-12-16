// Fit modal to the visible viewport, including the soft keyboard and PWA offsets.
export function bindModalViewport(el,host=window){
 const vv=host.visualViewport;
 if(!vv)return ()=>{};
 let frame=0,disposed=false,last='';
 function update(){
  frame=0;if(disposed)return;
  const {width,height,offsetTop,offsetLeft}=vv;
  if(![width,height,offsetTop,offsetLeft].every(Number.isFinite)||width<=0||height<=0)return;
  const key=[width,height,offsetTop,offsetLeft].join(':');if(key===last)return;last=key;
  Object.assign(el.style,{width:width+'px',height:height+'px',top:offsetTop+'px',left:offsetLeft+'px',right:'auto',bottom:'auto'});
 }
 function schedule(){if(!disposed&&!frame)frame=host.requestAnimationFrame(update);}
 vv.addEventListener('resize',schedule);vv.addEventListener('scroll',schedule);
 host.addEventListener('resize',schedule);
 update();
 return ()=>{if(disposed)return;disposed=true;if(frame)host.cancelAnimationFrame(frame);frame=0;vv.removeEventListener('resize',schedule);vv.removeEventListener('scroll',schedule);host.removeEventListener('resize',schedule);};
}
