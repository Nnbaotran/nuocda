export function lazy(load, name) {
  let pending;
  const preload=()=>pending??=(Promise.resolve().then(load).catch(err=>{pending=null;throw err;}));
  const render=async (root, context)=>{
    const module=await preload();
    if(!context.signal?.aborted&&root.isConnected!==false)return module[name](root,context);
  };
  render.preload=preload;
  return render;
}
