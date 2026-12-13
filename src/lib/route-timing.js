export function routeTiming(path,clock=globalThis.performance){
 const name='nuocda:route:'+String(path).replace(/[^a-zA-Z0-9/:_-]/g,'');
 const start=clock?.now?.();
 return (phase)=>{
  if(!Number.isFinite(start)||!['shell','render'].includes(phase))return;
  const key=name+':'+phase;
  try{clock.clearMeasures(key);clock.measure(key,{start,end:clock.now()});}catch{}
 };
}
