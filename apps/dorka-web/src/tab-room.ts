type TabStorage=Pick<Storage,'getItem'|'setItem'|'removeItem'>;

// A tab-local preference, never proof of membership. Store no names, content or auth material.
export class TabRoom{
  private readonly key:string;
  private readonly storage:()=>TabStorage;
  private closed=false;
  constructor(owner:string,storage=():TabStorage=>window.sessionStorage){
    this.key='dorka.room.v1.'+owner;
    this.storage=storage;
  }
  read(){
    if(this.closed)return '';
    try{return this.storage().getItem(this.key)??'';}catch{return '';}
  }
  save(id:string){
    if(this.closed)return;
    try{this.storage().setItem(this.key,id);}catch{this.clear();}
  }
  clear(){
    if(this.closed)return;
    try{this.storage().removeItem(this.key);}catch{/* Browsers can disable tab storage. */}
  }
  close(){this.clear();this.closed=true;}
}
