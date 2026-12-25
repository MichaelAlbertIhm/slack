// TypeScript port of apps/cowork-desktop/src/navigation.rs. Keep the two in step:
// one shared movement clock, exclusive destinations and whole-cell reservations.
// This is presentation state only: movement never submits or completes an LLM task.
import {cellToWorld,officeMap,seats,placesOf,type OfficeMap} from './map.ts';

export const STEP_SECONDS=.48;
const ROOM_CAPACITY=6,USE_EVERY=3;
/** Whoever cannot get past a parked worker walks up to it, but keeps this many cells free for it to leave. */
const APPROACH=2;
export type NavActor={id:string;/** The cell before `cell`: the walk is drawn half a cell behind the grid. */last:number;cell:number;next:number;goal:number;zone:string;waiting:boolean;heading:number;seated:boolean;
  /** The clip that belongs to the place while `seated`, if it is not a chair: 'play' at the arcade machine. */
  use?:string;
  /** Stays where it is until this is cleared, to stand up first. */
  hold?:boolean};
/** `seat` asks for a chair in the zone, and `uses` names the stations that would do as well. Without a free one the worker gets a standing place. */
export type NavRequest={id:string;zone:string;seat?:boolean;uses?:readonly string[]};
/** `speed` is in metres a second. */
export type NavPose={x:number;z:number;heading:number;speed:number;state:'walking'|'waiting'|'arrived'};

export class Navigation{
  readonly map:OfficeMap;
  actors:NavActor[]=[];
  phase=0;rounds=0;moves=0;waits=0;
  private readonly walkable:Set<number>;
  private readonly places:ReturnType<typeof placesOf>;
  /** Chairs and stations: only entered by whoever goes there. */
  private readonly chairs:Map<number,typeof seats[number]|ReturnType<typeof placesOf>[number]>;
  private readonly fronts=new Map(seats.flatMap(s=>s.front===undefined?[]:[[s.cell,s.front] as const]));
  /** Every cell to stand on: no chairs, and nothing that can only be reached across a chair. */
  private readonly open:number[];
  private readonly standing=new Map<string,number[]>();
  private sitters=new Set<string>();
  private uses=new Map<string,readonly string[]>();
  private room='';
  private desired=new Map<string,string>();
  private overrides=new Map<string,string>();
  /** Workers who stepped aside for someone, and the cell they still want. */
  private aside=new Map<string,number>();

  constructor(map:OfficeMap=officeMap){this.map=map;this.places=placesOf(map);this.chairs=new Map([...seats,...this.places].map(s=>[s.cell,s]));this.walkable=new Set(map.walkable);
    this.open=map.walkable.filter(c=>!this.chairs.has(c)&&this.path(map.spawn[0],c,new Set()));
    for(const {id,cells} of map.rooms)this.standing.set(id,cells.filter(c=>this.open.includes(c)&&!map.hidden.includes(c)));
  }

  sync(room:string,requests:NavRequest[]){
    if(this.room!==room){
      this.actors=[];this.desired.clear();this.overrides.clear();this.sitters.clear();this.uses.clear();this.aside.clear();this.phase=0;this.room=room;
    }
    const ids=new Set(requests.map(r=>r.id));
    this.actors=this.actors.filter(a=>ids.has(a.id));
    for(const saved of [this.desired,this.overrides,this.aside,this.uses])for(const id of [...saved.keys()])if(!ids.has(id))saved.delete(id);
    for(const id of this.sitters)if(!ids.has(id))this.sitters.delete(id);
    const {spawn}=this.map;
    for(const {id,zone:wanted,seat=false,uses=[]} of requests){
      const previous=this.desired.get(id);
      if(previous!==undefined&&previous!==wanted)this.overrides.delete(id);
      this.desired.set(id,wanted);
      if(!this.actors.some(a=>a.id===id)){
        const occupied=new Set(this.actors.flatMap(a=>[a.cell,a.next]));
        const offset=this.actors.length*17%spawn.length;
        const cell=[...spawn.slice(offset),...spawn.slice(0,offset)].find(c=>!occupied.has(c));
        if(cell!==undefined)this.actors.push({id,last:cell,cell,next:cell,goal:cell,zone:'',waiting:false,heading:0,seated:false});
      }
      const zone=this.overrides.get(id)??wanted;
      const changed=this.sitters.has(id)!==seat||(this.uses.get(id)??[]).join()!==uses.join();
      this.uses.set(id,uses);
      if(seat)this.sitters.add(id);else this.sitters.delete(id);
      if(this.actors.some(a=>a.id===id&&(a.zone!==zone||changed)))this.setGoal(id,zone);
    }
  }

  moveTo(id:string,zone:string){this.overrides.set(id,zone);this.setGoal(id,zone);}

  /** Sends somebody who has had enough of a chair to a station, or back. False if there is nowhere else to go. */
  wander(id:string){
    const actor=this.actors.find(a=>a.id===id);
    if(!actor||actor.cell!==actor.goal||actor.next!==actor.goal)return false;
    const {goal}=actor;
    this.setGoal(id,actor.zone,actor.use?'leave':'use');
    return actor.goal!==goal;
  }

  /** Two people change places, when everything there is to do is taken. False if one of the places does not suit the other. */
  trade(first:string,second:string){
    const [a,b]=[first,second].map(id=>this.actors.find(a=>a.id===id&&a.cell===a.goal&&a.next===a.goal));
    if(!a||!b||a===b||this.chairs.get(a.cell)?.use===this.chairs.get(b.cell)?.use)return false;
    const suits=({id,zone}:NavActor,cell:number)=>{
      const place=this.chairs.get(cell);
      if(place&&'partner' in place&&place.partner!==undefined)return false;
      if(place?.use)return !!this.uses.get(id)?.includes(place.use);
      // When a room is full some already stand in another one, and there may be somebody else as well.
      return !place||place.room===zone&&this.sitters.has(id);
    };
    if(!suits(a,b.cell)||!suits(b,a.cell))return false;
    const {cell}=a;
    this.send(a,b.cell);this.send(b,cell);
    return true;
  }
  /** Sends people to stand on `floor`, each to the nearest cell. Returns those who found one: all of them, or nobody if there is no room for `least`. */
  gather(ids:readonly string[],floor:readonly number[],least:number):string[]{
    const goals=new Set(this.actors.filter(a=>!ids.includes(a.id)).map(a=>a.goal)),free=new Set(floor.filter(c=>!goals.has(c)&&!this.chairs.has(c)&&this.walkable.has(c)));
    const plan:[NavActor,number][]=[];
    // Whoever already stands there stays.
    const there=(id:string)=>Number(free.has(this.actors.find(a=>a.id===id)?.goal??-1));
    for(const id of [...ids].sort((a,b)=>there(b)-there(a))){
      const actor=this.actors.find(a=>a.id===id);
      const [best]=actor?[...free].flatMap(cell=>{const path=this.path(actor.next,cell,new Set());return path?[{cell,far:path.length}]:[];}).sort((a,b)=>a.far-b.far):[];
      if(best){free.delete(best.cell);plan.push([actor!,best.cell]);}
    }
    if(plan.length<least)return [];
    for(const [actor,cell] of plan){this.aside.delete(actor.id);this.send(actor,cell);}
    return plan.map(([actor])=>actor.id);
  }
  /** Sends somebody who stands anywhere back to a place of their own. */
  dismiss(id:string){
    const actor=this.actors.find(a=>a.id===id);
    if(actor)this.setGoal(id,actor.zone);
  }
  /** Sends two people to a place that takes both, such as a table for a game. False if there is no free one. */
  pair(first:string,second:string){
    const two=[first,second].map(id=>this.actors.find(a=>a.id===id)),goals=new Set(this.actors.map(a=>a.goal));
    const side=this.places.find(p=>p.partner!==undefined&&!goals.has(p.cell)&&!goals.has(p.partner));
    if(!side||first===second||!two[0]||!two[1])return false;
    // The nearer side for the first one, and no walk around the other.
    const far=(a:NavActor,cell:number)=>this.path(a.next,cell,new Set())?.length??Infinity,[a,b]=two as NavActor[];
    const ahead=far(a,side.cell)+far(b,side.partner!),across=far(a,side.partner!)+far(b,side.cell),straight=ahead<=across;
    if(Math.min(ahead,across)===Infinity)return false;
    for(const [actor,cell] of [[a,straight?side.cell:side.partner!],[b,straight?side.partner!:side.cell]] as const){this.aside.delete(actor.id);this.send(actor,cell);}
    return true;
  }
  /** Sends somebody away from a place for two. */
  part(id:string){
    const actor=this.actors.find(a=>a.id===id);
    if(actor&&this.partnerOf(actor)!==undefined)this.setGoal(id,actor.zone);
  }
  /** Who stands at the other side of a place for two, once both are there. */
  opposite(id:string){
    const actor=this.actors.find(a=>a.id===id),cell=actor?.seated?this.partnerOf(actor):undefined;
    return cell===undefined?undefined:this.actors.find(a=>a.cell===cell&&a.seated);
  }
  private partnerOf(actor:NavActor){return this.places.find(p=>p.cell===actor.goal)?.partner;}

  private distance(a:number,b:number){
    const width=this.map.columns;
    return Math.abs(a%width-b%width)+Math.abs(Math.floor(a/width)-Math.floor(b/width));
  }

  private hash(id:string){return new TextEncoder().encode(id).reduce((h,b)=>BigInt.asUintN(64,h*31n+BigInt(b)),0n);}

  /** Whether someone at one of the cells stands in front of the other, as the camera looks along the diagonal. */
  private covers(a:number,b:number){
    const width=this.map.columns,dx=a%width-b%width,dy=Math.floor(a/width)-Math.floor(b/width);
    return Math.abs(dx-dy)<=1&&Math.abs(dx+dy)<=3;
  }

  private setGoal(id:string,zone:string,change?:'use'|'leave'){
    const actor=this.actors.find(a=>a.id===id);
    if(!actor||!this.map.rooms.some(r=>r.id===zone))return;
    this.aside.delete(id);
    const used=new Set(this.actors.filter(a=>a.id!==id).map(a=>a.goal));
    const kept=this.places.filter(p=>used.has(p.cell)).map(p=>p.clear);
    const sits=this.sitters.has(id),free=sits?seats.filter(s=>s.room===zone&&!used.has(s.cell)&&!kept.includes(s.cell)):[],uses=this.uses.get(id)??[];
    const open=this.places.filter(s=>s.partner===undefined&&uses.includes(s.use)&&!used.has(s.cell)),here=open.filter(s=>s.room===zone),turn=this.hash(id)+BigInt(this.rounds>>6);
    const chairs=free.filter(s=>!s.use),others=[...free.filter(s=>s.use),...here],some=<T>(list:T[])=>list[Number(turn/BigInt(USE_EVERY)%BigInt(list.length||1))];
    // Chairs come first. Now and then someone prefers something else to do. Stations in other rooms are for when this one is full, or for a change.
    const place=change==='use'?some([...others,...open.filter(s=>s.room!==zone)]):change==='leave'?chairs[0]
      :(sits&&turn%BigInt(USE_EVERY)!==0n?chairs[0]:undefined)??some(others)??chairs[0]??open[0];
    if(place){
      this.send(actor,place.cell);actor.zone=zone;
      const clear=this.places.find(p=>p===place)?.clear,hiding=this.actors.find(a=>a.goal===clear);
      if(hiding)this.setGoal(hiding.id,hiding.zone);
      return;
    }
    // Nothing else to do, so stay.
    if(change==='use'||change==='leave'&&sits)return;
    // Extra workers use the least occupied office instead of filling doorways or trapping peers.
    const rooms=this.map.rooms.map(room=>({cells:this.standing.get(room.id)!,id:room.id,count:room.cells.filter(c=>used.has(c)).length}))
      .filter(r=>r.count<ROOM_CAPACITY)
      .sort((a,b)=>Number(a.id!==zone)-Number(b.id!==zone)||a.count-b.count);
    const hash=this.hash(id);
    const now=this.roomOf(actor.next)?.id;
    for(const {id:room,cells} of rooms){
      const offset=Number(hash%BigInt(cells.length));
      // Whoever is already in the room takes the nearest place; arrivals spread out by their id.
      const steps=(c:number)=>this.path(actor.next,c,new Set())?.length??Infinity;
      const order=room===now?cells.map(c=>({c,far:steps(c)})).sort((a,b)=>a.far-b.far||a.c-b.c).map(x=>x.c):[...cells.slice(offset),...cells.slice(0,offset)];
      const free=order.filter(c=>[...used].every(g=>this.distance(c,g)>=2));
      // A few more steps are worth it when nobody hides behind anybody.
      const goal=free.find(c=>![...used].some(g=>this.covers(c,g)))??free[0];
      if(goal!==undefined){this.send(actor,goal);actor.zone=zone;return;}
    }
  }

  private send(actor:NavActor,goal:number){
    actor.goal=goal;
    actor.seated=this.chairs.has(goal)&&actor.last===goal&&actor.cell===goal&&actor.next===goal;
    actor.use=actor.seated?this.chairs.get(goal)!.use:undefined;
  }

  /** Whether somebody has only stepped aside and is still on the way. */
  strayed(id:string){return this.aside.has(id);}

  neighbors(cell:number){
    const width=this.map.columns,near:number[]=[];
    if(cell%width>0)near.push(cell-1);
    if(cell%width+1<width)near.push(cell+1);
    if(cell>=width)near.push(cell-width);
    near.push(cell+width);
    return near.filter(c=>this.walkable.has(c));
  }

  // Unit-weight grid BFS is a shortest-path search; neighbors never cut corners.
  // A chair is entered only to sit on it, never crossed.
  path(start:number,goal:number,blocked:ReadonlySet<number>):number[]|null{
    if(start===goal)return [];
    const queue=[start],parent=new Map([[start,start]]);
    for(let head=0;head<queue.length;head++){
      const cell=queue[head];
      for(const next of this.neighbors(cell)){
        if(blocked.has(next)||parent.has(next)||next!==goal&&this.chairs.has(next))continue;
        // Nobody climbs over the back of the sofa.
        if((this.fronts.get(cell)??next)!==next||(this.fronts.get(next)??cell)!==cell)continue;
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
    for(const a of this.actors){a.last=a.cell;a.cell=a.next;}
    // Whoever is left alone at a place for two goes as well.
    for(const a of this.actors){const other=this.partnerOf(a);if(other!==undefined&&!this.actors.some(b=>b.goal===other))this.setGoal(a.id,a.zone);}
    const occupied=new Set(this.actors.map(a=>a.cell)),reserved=new Set<number>();
    const count=this.actors.length;
    for(let offset=0;offset<count;offset++){
      const a=this.actors[(offset+this.rounds)%count];
      // Destination claims prohibit shared cells; occupied start cells prohibit swaps
      // and enforce a whole-cell following gap throughout interpolated movement.
      const blocked=new Set([...occupied].filter(c=>c!==a.cell).concat([...reserved]));
      const next=a.hold?a.cell:(this.path(a.cell,a.goal,blocked)??this.approach(a,occupied,reserved))?.[0]??a.cell;
      reserved.add(next);
      a.waiting=next===a.cell&&a.cell!==a.goal;
      if(a.waiting)this.waits++;
      if(next!==a.cell){
        this.moves++;
        const from=cellToWorld(a.cell),to=cellToWorld(next);
        a.heading=Math.atan2(to.x-from.x,to.z-from.z);
      }
      a.next=next;
      const chair=next===a.cell&&a.cell===a.goal&&a.last===a.cell?this.chairs.get(a.cell):undefined;
      a.seated=!!chair;a.use=chair?.use;
      if(chair)a.heading=chair.heading;
    }
    if(this.rounds%8===0){
      for(const [id,cell] of [...this.aside]){
        const actor=this.actors.find(a=>a.id===id&&a.cell===a.goal&&a.next===a.goal);
        if(!actor)continue;
        // Back to the same place, unless somebody has taken it.
        if(this.actors.some(a=>a!==actor&&a.goal===cell))this.setGoal(id,actor.zone);
        else{this.aside.delete(id);this.send(actor,cell);}
      }
      this.clearParkedBlocker();
    }
  }

  /** The way for someone who is shut in or out by people further along: no reason to stand still until they have moved. */
  private approach(actor:NavActor,occupied:ReadonlySet<number>,reserved:ReadonlySet<number>){
    const path=this.path(actor.cell,actor.goal,new Set());
    return path?.slice(0,APPROACH+1).some(c=>occupied.has(c)||reserved.has(c))?null:path;
  }

  /** Cells of those who have arrived and will not move by themselves. */
  private parked(){return new Set(this.actors.filter(a=>a.cell===a.goal&&a.next===a.goal).map(a=>a.cell));}

  private roomOf(cell:number){return this.map.rooms.find(r=>r.cells.includes(cell));}

  private clearParkedBlocker(){
    // Arrival means reaching a free spot in the requested office, not a fixed chair.
    // Prefer a reachable nearby spot when other workers occupy its aisle.
    const parked=this.parked(),stuck=new Set(this.actors.filter(a=>a.waiting||a.cell!==a.goal&&!this.path(a.cell,a.goal,parked)));
    for(const waiter of stuck){
      // Nobody gives up a chair: whoever stands in front of it moves instead.
      if(this.chairs.has(waiter.goal))continue;
      const room=this.roomOf(waiter.goal);
      if(!room)continue;
      const others=this.actors.filter(a=>a.id!==waiter.id);
      const used=new Set(others.map(a=>a.goal)),occupied=new Set(others.flatMap(a=>[a.cell,a.next]));
      const choice=this.standing.get(room.id)!.filter(c=>!used.has(c))
        .flatMap(c=>{const p=this.path(waiter.cell,c,occupied);return p?[{length:p.length,cell:c}]:[];})
        .sort((a,b)=>a.length-b.length||a.cell-b.cell)[0];
      if(choice){this.send(waiter,choice.cell);return;}
    }
    // Nobody is sent onto a cell that another waiting worker needs, and every worker gets a turn to be helped first.
    const waiters=[...stuck],turn=waiters.length?this.rounds/8%waiters.length:0;
    const routes=[...waiters.slice(turn),...waiters.slice(0,turn)].map(waiter=>({waiter,path:this.path(waiter.cell,waiter.goal,new Set())??[]}));
    const needed=new Set(routes.flatMap(r=>r.path));
    const nearest=(mover:NavActor,cells:number[])=>{
      const used=new Set(this.actors.filter(a=>a!==mover).flatMap(a=>[a.cell,a.next,a.goal]));
      return cells.filter(c=>!used.has(c)&&!needed.has(c)&&c!==mover.cell)
        .sort((a,b)=>this.distance(a,mover.cell)-this.distance(b,mover.cell))
        .find(c=>this.path(mover.cell,c,used));
    };
    for(const {path} of routes){
      // Nearest first: a parked worker further along may have nowhere to go.
      for(const cell of path){
        const blocker=this.actors.find(a=>a.cell===cell&&a.cell===a.goal),room=blocker&&this.roomOf(cell);
        if(!blocker||!room)continue;
        // A packed room can seal itself off, so other rooms are the last resort.
        const goal=nearest(blocker,this.standing.get(room.id)!)??nearest(blocker,[...this.standing.values()].flat());
        if(goal!==undefined){this.send(blocker,goal);return;}
      }
    }
    // Two waiting workers can stand in each other's way. One steps aside and sets out again afterwards.
    for(const {waiter,path} of routes){
      const blocker=waiters.find(a=>a!==waiter&&path.includes(a.cell)),goal=blocker&&nearest(blocker,this.open);
      if(goal!==undefined){if(!this.aside.has(blocker!.id))this.aside.set(blocker!.id,blocker!.goal);this.send(blocker!,goal);return;}
    }
  }

  pose(actor:NavActor):NavPose{
    // From the middle of the last step to the middle of the next one, bent over the cell between them:
    // corners come out round, and people gather speed and slow down.
    const last=cellToWorld(actor.last),at=cellToWorld(actor.cell),next=cellToWorld(actor.next),f=Math.min(this.phase,1),g=1-f;
    const move=(a:number,b:number,c:number)=>b+(a-b)*g*g/2+(c-b)*f*f/2,rate=(a:number,b:number,c:number)=>(b-a)*g+(c-b)*f;
    const dx=rate(last.x,at.x,next.x),dz=rate(last.z,at.z,next.z),pace=Math.hypot(dx,dz);
    return {x:move(last.x,at.x,next.x),z:move(last.z,at.z,next.z),heading:pace>.01?Math.atan2(dx,dz):actor.heading,speed:pace/STEP_SECONDS,
      state:actor.last!==actor.cell||actor.cell!==actor.next?'walking':actor.waiting?'waiting':'arrived'};
  }
}
