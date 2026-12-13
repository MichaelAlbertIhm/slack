type Watcher=EventTarget&{destroy:()=>void};
export type CloseSupport={CloseWatcher?:new()=>Watcher};

// One active stage per watcher. No navigation entries or rearming a
// declined close while the user is still at the same stage.
export function watchPlatformClose(source:CloseSupport,back:()=>void){
  let watcher:Watcher;
  try{
    if(typeof source.CloseWatcher!=='function')return;
    watcher=new source.CloseWatcher();
  }catch{return;}
  let live=true;
  const close=()=>{
    if(!live)return;
    live=false;
    back();
  };
  watcher.addEventListener('close',close,{once:true});
  return ()=>{
    live=false;
    watcher.removeEventListener('close',close);
    watcher.destroy();
  };
}
