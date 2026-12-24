// TypeScript port of apps/cowork-desktop/src/navigation.rs. Keep the two in step:
// one shared movement clock, exclusive destinations and whole-cell reservations.
// This is presentation state only: movement never submits or completes an LLM task.
import {cellToWorld,officeMap,type OfficeMap} from './map.ts';

export const STEP_SECONDS=.48;
const ROOM_CAPACITY=6;
export type NavActor={id:string;cell:number;next:number;goal:number;zone:string;waiting:boolean;heading:number};
export type NavRequest={id:string;zone:string};
export type NavPose={x:number;z:number;heading:number;state:'walking'|'waiting'|'arrived'};

export class Navigation{
  readonly map:OfficeMap;
  actors:NavActor[]=[];
  phase=0;rounds=0;moves=0;waits=0;
  private readonly walkable:Set<number>;
  private room='';
  private desired=new Map<string,string>();
  private overrides=new Map<string,string>();

  constructor(map:OfficeMap=officeMap){this.map=map;this.walkable=new Set(map.walkable);}

  sync(room:string,requests:NavRequest[]){
    if(this.room!==room){
      this.actors=[];this.desired.clear();this.overrides.clear();this.phase=0;this.room=room;
    }
    const ids=new Set(requests.map(r=>r.id));
    this.actors=this.actors.filter(a=>ids.has(a.id));
    for(const saved of [this.desired,this.overrides])for(const id of [...saved.keys()])if(!ids.has(id))saved.delete(id);
    const {spawn}=this.map;
    for(const {id,zone:wanted} of requests){
      const previous=this.desired.get(id);
      if(previous!==undefined&&previous!==wanted)this.overrides.delete(id);
      this.desired.set(id,wanted);
      if(!this.actors.some(a=>a.id===id)){
        const occupied=new Set(this.actors.flatMap(a=>[a.cell,a.next]));
        const offset=this.actors.length*17%spawn.length;
        const cell=[...spawn.slice(offset),...spawn.slice(0,offset)].find(c=>!occupied.has(c));
        if(cell!==undefined)this.actors.push({id,cell,next:cell,goal:cell,zone:'',waiting:false,heading:0});
      }
      const zone=this.overrides.get(id)??wanted;
      if(this.actors.some(a=>a.id===id&&a.zone!==zone))this.setGoal(id,zone);
    }
  }

  moveTo(id:string,zone:string){this.overrides.set(id,zone);this.setGoal(id,zone);}

  private distance(a:number,b:number){
    const width=this.map.columns;
    return Math.abs(a%width-b%width)+Math.abs(Math.floor(a/width)-Math.floor(b/width));
  }

  private setGoal(id:string,zone:string){
    const actor=this.actors.find(a=>a.id===id);
    if(!actor||!this.map.rooms.some(r=>r.id===zone))return;
    const used=new Set(this.actors.filter(a=>a.id!==id).map(a=>a.goal));
    // Extra workers use the least occupied office instead of filling doorways or trapping peers.
    const rooms=this.map.rooms.map(room=>({room,count:room.cells.filter(c=>used.has(c)).length}))
      .filter(r=>r.count<ROOM_CAPACITY)
      .sort((a,b)=>Number(a.room.id!==zone)-Number(b.room.id!==zone)||a.count-b.count);
    const hash=new TextEncoder().encode(id).reduce((h,b)=>BigInt.asUintN(64,h*31n+BigInt(b)),0n);
    for(const {room:{cells}} of rooms){
      const offset=Number(hash%BigInt(cells.length));
      const goal=[...cells.slice(offset),...cells.slice(0,offset)].find(c=>[...used].every(g=>this.distance(c,g)>=2));
      if(goal!==undefined){actor.goal=goal;actor.zone=zone;return;}
    }
  }

  neighbors(cell:number){
    const width=this.map.columns,near:number[]=[];
    if(cell%width>0)near.push(cell-1);
    if(cell%width+1<width)near.push(cell+1);
    if(cell>=width)near.push(cell-width);
    near.push(cell+width);
    return near.filter(c=>this.walkable.has(c));
  }

  // Unit-weight grid BFS is a shortest-path search; neighbors never cut corners.
  path(start:number,goal:number,blocked:ReadonlySet<number>):number[]|null{
    if(start===goal)return [];
    const queue=[start],parent=new Map([[start,start]]);
    for(let head=0;head<queue.length;head++){
      const cell=queue[head];
      for(const next of this.neighbors(cell)){
        if(blocked.has(next)||parent.has(next))continue;
        parent.set(next,cell);
        if(next===goal){
          const path=[next];
          for(let step=parent.get(next)!;step!==start;step=parent.get(step)!)path.push(step);
          return path.reverse();
        }
        queue.push(next);
      }
    }
    return null;
  }

  tick(seconds:number){
    this.phase+=Math.min(Math.max(seconds,0),.2)/STEP_SECONDS;
    if(this.phase<1)return;
    this.phase=0;this.rounds++;
    for(const a of this.actors)a.cell=a.next;
    const occupied=new Set(this.actors.map(a=>a.cell)),reserved=new Set<number>();
    const count=this.actors.length;
    for(let offset=0;offset<count;offset++){
      const a=this.actors[(offset+this.rounds)%count];
      // Destination claims prohibit shared cells; occupied start cells prohibit swaps
      // and enforce a whole-cell following gap throughout interpolated movement.
      const blocked=new Set([...occupied].filter(c=>c!==a.cell).concat([...reserved]));
      const next=this.path(a.cell,a.goal,blocked)?.[0]??a.cell;
      reserved.add(next);
      a.waiting=next===a.cell&&a.cell!==a.goal;
      if(a.waiting)this.waits++;
      if(next!==a.cell){
        this.moves++;
        const from=cellToWorld(a.cell),to=cellToWorld(next);
        a.heading=Math.atan2(to.x-from.x,to.z-from.z);
      }
      a.next=next;
    }
    if(this.rounds%8===0)this.clearParkedBlocker();
  }

  private roomOf(cell:number){return this.map.rooms.find(r=>r.cells.includes(cell));}

  private clearParkedBlocker(){
    // Arrival means reaching a free spot in the requested office, not a fixed chair.
    // Prefer a reachable nearby spot when other workers occupy its aisle.
    for(const waiter of this.actors){
      if(!waiter.waiting)continue;
      const room=this.roomOf(waiter.goal);
      if(!room)continue;
      const others=this.actors.filter(a=>a.id!==waiter.id);
      const used=new Set(others.map(a=>a.goal)),occupied=new Set(others.flatMap(a=>[a.cell,a.next]));
      const choice=room.cells.filter(c=>!used.has(c))
        .flatMap(c=>{const p=this.path(waiter.cell,c,occupied);return p?[{length:p.length,cell:c}]:[];})
        .sort((a,b)=>a.length-b.length||a.cell-b.cell)[0];
      if(choice){waiter.goal=choice.cell;return;}
    }
    for(const waiter of this.actors){
      if(!waiter.waiting)continue;
      const path=this.path(waiter.cell,waiter.goal,new Set());
      const blocker=path&&this.actors.find(a=>a.cell===a.goal&&path.includes(a.cell));
      const room=blocker&&this.roomOf(blocker.cell);
      if(!path||!blocker||!room)continue;
      const used=new Set(this.actors.filter(a=>a.id!==blocker.id).flatMap(a=>[a.cell,a.next,a.goal]));
      const goal=room.cells.filter(c=>!used.has(c)&&!path.includes(c))
        .sort((a,b)=>this.distance(a,blocker.cell)-this.distance(b,blocker.cell))
        .find(c=>this.path(blocker.cell,c,used));
      if(goal!==undefined){blocker.goal=goal;return;}
    }
  }

  pose(actor:NavActor):NavPose{
    const from=cellToWorld(actor.cell),to=cellToWorld(actor.next),f=Math.min(this.phase,1);
    return {x:from.x+(to.x-from.x)*f,z:from.z+(to.z-from.z)*f,heading:actor.heading,
      state:actor.cell!==actor.next?'walking':actor.waiting?'waiting':'arrived'};
  }
}
