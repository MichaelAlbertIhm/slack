import type {Placement} from './engine/index.ts';
import type {ClipName} from './engine/contract.ts';

/** What the others can notice about a worker. `clip` is the state asked for and `shown` the clip on screen. */
export type Person={id:string;zone:string;x:number;z:number;clip:string;shown:string;seated:boolean;use?:string;/** Who is at the other side of a place for two. */with?:string;walking:boolean;resting:boolean};
type Aside=Placement['aside'];

/** Seconds one person speaks at a table. */
const TURN=[11,14],GOSSIP={seconds:12,turns:3,pause:30};
/** What an idle worker does now and then, one after the other. */
const BREAK=47,STANDING:readonly ClipName[]=['drink','stretch','dance','yawn'],ON_SOFA:readonly ClipName[]=['phone','snack'];
/** Seconds for each: whole rounds of the clip. */
const LENGTH:Readonly<Partial<Record<ClipName,number>>>={drink:12,stretch:6,dance:16,yawn:5,phone:20,snack:16};
/** The stations that suit a state. */
const USES:Readonly<Record<string,readonly ClipName[]>>={idle:['play','water','music','drink','workout','pet','observe'],wait:['repair'],inspect:['read']};
/** Someone at the board speaks to at least this many others, and then sits down again. */
const AUDIENCE=2,PRESENT=[50,80];
/** Seconds between two people who change their place, and how long everybody stays at least. */
const WANDER=[9,16],STAY=30;
/** A game for two: seconds from one to the next, how long it lasts, and how long the players may take to get there. */
const GAME={rest:[25,50],seconds:[30,45],arrive:30};
/** What several people do together, all in time: how many, seconds from one to the next, and how long it lasts in whole rounds of the clip. */
const TOGETHER={exercise:{people:[3,4],rest:[150,240],seconds:32},dance:{people:[2,3],rest:[70,130],seconds:16},rps:{people:[2,2],rest:[50,90],seconds:19.2},photo:{people:[3,4],rest:[180,300],seconds:8},huddle:{people:[3,3],rest:[200,320],seconds:4.8}} as const;
export type Together=keyof typeof TOGETHER;
/** Seconds for the step towards an opponent. */
const STEP_UP=0.5;
/** A team cheer soon after a meeting of so many people, and the seconds for the steps into the ring and out of it. */
const CHEER={after:8,people:3,step:0.3};
/** A photo soon after somebody's success, and when the camera goes off. */
const PHOTO_AFTER=6,SHOTS=[2.4,6];
/** Every second game of rock, paper, scissors ends with a high five of so many seconds. */
const FIVE=2;
/** How near, how long and how often, in metres and seconds. */
const WAVE={reach:3.4,seconds:1.8,rest:25},CLAP={reach:6,seconds:2.4};
/** People look at a neighbour up to this many metres away. */
const NEIGHBOUR=7;
const IDLE:readonly string[]=['idle','wait'];
const between=(a:Person,b:Person)=>Math.hypot(a.x-b.x,a.z-b.z);
const relaxed=(p:Person)=>p.seated&&!p.use&&p.zone==='lounge'&&IDLE.includes(p.clip);

/**
 * The small things people do around each other: taking turns at a table, telling stories on the
 * sofa, waving, clapping, a coffee, a game or the plants. None of it changes a worker's state.
 */
export class Social {
  private people=new Map<string,Person>();
  private readonly speakers=new Map<string,{id:string;until:number}>();
  private readonly signs=new Map<string,{to:string;at:number;act:'greet'|'clap'}>();
  /** Who tells a story on the sofa. Quiet breaks have no `id`. */
  private story={id:'',until:20,turns:0};
  private presenter={id:'',until:0};
  private nextWalk=WANDER[1];
  private game={ids:[] as string[],until:0,on:false};
  private nextGame=GAME.rest[0];
  private group={clip:'' as Together|'',ids:[] as string[],keep:'',from:0,until:0,on:false};
  private fives=false;
  /** A meeting that is still going on. */
  private meeting=false;
  private readonly nextGroup:Record<Together,number>={exercise:TOGETHER.exercise.rest[0]/2,dance:TOGETHER.dance.rest[0]/2,rps:TOGETHER.rps.rest[0]/2,photo:TOGETHER.photo.rest[0]/2,huddle:TOGETHER.huddle.rest[0]/2};
  /** When somebody was sent to the present place. */
  private readonly moved=new Map<string,number>();
  private clock=0;
  private readonly random:()=>number;
  private readonly can:(clip:ClipName)=>boolean;
  /** `can` tells which clips there are. */
  constructor(random:()=>number=Math.random,can:(clip:ClipName)=>boolean=clip=>clip==='play'||clip==='drink'){this.random=random;this.can=can;}

  /** The stations somebody may go to. */
  uses(id:string,clip:string):readonly ClipName[]{
    return id===this.presenter.id&&clip==='talk'?['present']:(USES[clip]??[]).filter(this.can);
  }
  /** Chooses who stands at the board, from those who talk at the table. True if that has changed. */
  appoint(talkers:readonly string[]){
    const now=this.presenter,at=talkers.indexOf(now.id),enough=talkers.length>AUDIENCE&&this.can('present');
    if(!enough&&!now.id||enough&&at>=0&&this.clock<now.until)return false;
    this.presenter={id:enough?talkers[(at+1)%talkers.length]:'',until:this.clock+PRESENT[0]+this.random()*(PRESENT[1]-PRESENT[0])};
    return this.presenter.id!==now.id;
  }
  /** Those who have been at their place for a while and could go to another one, the longest first. */
  settled(){
    const since=(p:Person)=>this.moved.get(p.id)??0;
    return [...this.people.values()].filter(p=>p.resting&&!this.busy(p.id)&&p.clip in USES&&this.uses(p.id,p.clip).length&&this.clock-since(p)>STAY)
      .sort((a,b)=>since(a)-since(b)).map(p=>p.id);
  }
  /** Somebody goes to another place now. */
  leaves(id:string){this.moved.set(id,this.clock);}
  /** Now and then somebody who has been at a place for a while: time for another one. */
  restless():string|undefined{
    if(this.clock<this.nextWalk)return;
    this.nextWalk=this.clock+WANDER[0]+this.random()*(WANDER[1]-WANDER[0]);
    const ready=this.settled();
    // Of two picked by chance, the one who has been there longer.
    const pick=()=>ready[Math.floor(this.random()*ready.length)],since=(who?:string)=>this.moved.get(who??'')??0;
    const [id]=[pick(),pick()].sort((a,b)=>since(a)-since(b));
    if(id!==undefined)this.moved.set(id,this.clock);
    return id;
  }

  /** Seconds on the clock that everybody shares, for clips that two people play together. */
  get beat(){return this.clock;}
  /** Now and then two idle people who go and play a game. `able` tells who can. */
  challenge(able:(id:string)=>boolean):[string,string]|undefined{
    if(this.game.ids.length||this.clock<this.nextGame)return;
    const ready=[...this.people.values()].filter(p=>p.resting&&!this.busy(p.id)&&p.clip==='idle'&&this.clock-(this.moved.get(p.id)??-STAY)>=STAY&&able(p.id)).map(p=>p.id);
    if(ready.length<2){this.nextGame=this.clock+GAME.rest[0]/5;return;}
    const [first]=ready.splice(Math.floor(this.random()*ready.length),1),second=ready[Math.floor(this.random()*ready.length)];
    this.game={ids:[first,second],until:this.clock+GAME.arrive,on:false};
    return [first,second];
  }
  /** The players of a game that has just ended, or that never began. */
  finished():readonly string[]{
    const {game,clock}=this,{ids}=game;
    if(!ids.length)return ids;
    const on=ids.every((id,i)=>this.people.get(id)?.with===ids[1-i]);
    if(on&&!game.on){game.on=true;game.until=clock+GAME.seconds[0]+this.random()*(GAME.seconds[1]-GAME.seconds[0]);}
    if(clock<game.until&&(on||!game.on))return [];
    if(game.on&&on)this.applaud(ids[0]);
    this.game={ids:[],until:0,on:false};
    this.nextGame=clock+GAME.rest[0]+this.random()*(GAME.rest[1]-GAME.rest[0]);
    for(const id of ids)this.moved.set(id,clock);
    return ids;
  }

  /** Now and then several idle people for something to do together. Tell `gathered` who can come. `able` tells who can do it. */
  invite(able:(id:string,clip:Together)=>boolean):{clip:Together;ids:string[];least:number}|undefined{
    if(this.group.clip)return;
    // What has been due the longest comes first.
    for(const clip of (Object.keys(TOGETHER) as Together[]).sort((a,b)=>this.nextGroup[a]-this.nextGroup[b])){
      if(this.clock<this.nextGroup[clip])continue;
      const [least,most]=TOGETHER[clip].people,player=[...this.people.values()].find(p=>p.shown==='music'&&!this.busy(p.id));
      const ready=[...this.people.values()].filter(p=>p!==player&&p.resting&&!this.busy(p.id)&&p.clip==='idle'&&able(p.id,clip)).map(p=>p.id);
      // Some stay where they are, so that the sofa is not empty. There is no dancing without music.
      const count=Math.min(most,Math.floor(ready.length*0.6));
      if(count<least||clip==='dance'&&!player){this.nextGroup[clip]=this.clock+GAME.rest[0]/5;continue;}
      const ids=Array.from({length:count},()=>ready.splice(Math.floor(this.random()*ready.length),1)[0]);
      this.group={clip,ids,keep:clip==='dance'?player!.id:'',from:0,until:this.clock+GAME.arrive,on:false};
      return {clip,ids,least};
    }
  }
  /** Those of the invited who are on their way. */
  gathered(ids:string[]){this.group.ids=ids;}
  /** Seconds since everybody was there and began, for somebody in a group. */
  together(id:string){const {group}=this;return group.on&&this.clock>=group.from&&group.ids.includes(id)?this.clock-group.from:undefined;}
  /** Those in a ring, how far they are in it, from 0 to 1, and which way they walk: 1 in, -1 out, 0 not at all. */
  ring():{ids:readonly string[];near:number;way:number}|undefined{
    const {clip,ids,on,from,until}=this.group,{step}=CHEER;
    if(!on||clip!=='huddle')return;
    const into=(this.clock-from)/step+1,out=(until-this.clock)/step;
    return {ids,near:Math.max(0,Math.min(1,into,out)),way:into<1?1:out<1?-1:0};
  }
  /** Those in one photo, and how close they have moved up to each other, from 0 to 1. */
  photo():{ids:readonly string[];near:number;/** Seconds since the camera went off. */flash:number}|undefined{
    const {clip,ids,on,from,until}=this.group;
    if(!on||clip!=='photo')return;
    const time=this.clock-from,shot=SHOTS.filter(s=>s<=time).at(-1);
    return {ids,near:Math.max(0,Math.min(1,time/STEP_UP,(until-this.clock)/STEP_UP)),flash:shot===undefined?Infinity:time-shot};
  }
  /** The other one, for two people who play rock, paper, scissors, whether this one is first, how far they have stepped up to each other, from 0 to 1, and whether it has come to the high five. */
  opponent(id:string):{id:string;first:boolean;near:number;five:boolean}|undefined{
    const {clip,ids,on,from,until}=this.group,at=ids.indexOf(id);
    if(!on||clip!=='rps'||at<0||ids.length!==2)return;
    return {id:ids[1-at],first:at===0,near:Math.max(0,Math.min(1,(this.clock-from)/STEP_UP,(until-this.clock)/STEP_UP)),five:this.clock-from>=TOGETHER.rps.seconds};
  }
  /** The people who may go: those of a group that is over, and those who came too late. Whoever is called to work drops out before. */
  parted():readonly string[]{
    const {group,clock}=this;
    if(!group.clip)return [];
    const {people:[least],rest,seconds}=TOGETHER[group.clip];
    group.ids=group.ids.filter(id=>this.people.get(id)?.clip==='idle');
    const began=!group.on,there=group.ids.filter(id=>this.people.get(id)!.resting),late=group.ids.filter(id=>!there.includes(id));
    // Whoever has not got through after a while is not waited for.
    if(!group.on&&there.length>=least&&(!late.length||clock>=group.until)){group.on=true;group.ids=there;group.from=clock;group.until=clock+seconds;if(group.clip==='rps'&&(this.fives=!this.fives)&&this.can('high_five'))group.until+=FIVE;if(group.clip==='huddle'){group.from+=CHEER.step;group.until+=2*CHEER.step;}}
    if(clock<group.until&&group.ids.length>=least)return began&&group.on?late:[];
    this.nextGroup[group.clip]=clock+rest[0]+this.random()*(rest[1]-rest[0]);
    this.group={clip:'',ids:[],keep:'',from:0,until:0,on:false};
    for(const id of group.ids)this.moved.set(id,clock);
    return group.ids;
  }
  private busy(id:string){return this.game.ids.includes(id)||this.group.ids.includes(id)||this.group.keep===id;}

  update(seconds:number,people:readonly Person[]){
    this.clock+=seconds;
    this.people=new Map(people.map(person=>[person.id,person]));
    for(const known of [this.signs,this.moved])for(const id of known.keys())if(!this.people.has(id))known.delete(id);
    const talking=people.filter(p=>p.seated&&p.clip==='talk').length;
    if(talking>=CHEER.people)this.meeting=true;
    else if(!talking&&this.meeting){this.meeting=false;this.nextGroup.huddle=Math.min(this.nextGroup.huddle,this.clock+CHEER.after);}
    this.takeTurns(people);
    this.tellStories(people.filter(relaxed));
    this.noticeOthers(people);
  }
  /** What a worker does on top of its state, if anything. */
  aside(id:string):Aside{
    const person=this.people.get(id);
    if(!person)return;
    if(person.seated){
      const use=person.use as ClipName|undefined;
      if(person.with)return use;
      if(use)return use==='play'&&person.clip==='wait'||this.uses(id,person.clip).includes(use)?use:undefined;
      if(person.clip==='talk')return (this.speakers.get(person.zone)?.id??id)===id?undefined:'listen';
      return this.story.id===id?'gossip':relaxed(person)?this.pastime(person,ON_SOFA):undefined;
    }
    if(this.group.on&&this.group.ids.includes(id)&&!this.ring()?.way)return this.opponent(id)?.five?'high_five':this.group.clip as Together;
    if(this.group.ids.includes(id))return;
    if(person.resting)return this.sign(id)?.act??this.pastime(person,STANDING);
  }
  /** Whom a worker looks at: who is greeted or cheered, who speaks, or for a speaker the nearest person. */
  partner(id:string):string|undefined{
    const person=this.people.get(id);
    if(!person)return;
    const other=person.with??this.opponent(id)?.id;
    if(other)return other;
    const speaker=!person.seated?'':person.clip==='talk'?this.speakers.get(person.zone)?.id:relaxed(person)?this.story.id:'';
    const there=this.sign(id)?.to??(speaker!==id?speaker:'');
    if(there)return there;
    if(person.clip!=='talk'&&person.clip!=='deliver'&&this.story.id!==id)return;
    let best:string|undefined,nearest=NEIGHBOUR;
    for(const next of this.people.values()){
      const distance=between(person,next);
      if(next!==person&&distance<nearest){nearest=distance;best=next.id;}
    }
    return best;
  }

  private takeTurns(people:readonly Person[]){
    const tables=new Map<string,Person[]>();
    for(const p of people)if(p.seated&&p.clip==='talk')tables.set(p.zone,[...tables.get(p.zone)??[],p]);
    for(const zone of this.speakers.keys())if(!tables.has(zone))this.speakers.delete(zone);
    for(const [zone,table] of tables){
      const board=table.find(p=>p.use);
      if(board){this.speakers.set(zone,{id:board.id,until:this.clock});continue;}
      const now=this.speakers.get(zone),at=table.findIndex(p=>p.id===now?.id);
      if(now&&at>=0&&this.clock<=now.until)continue;
      this.speakers.set(zone,{id:table[(at+1)%table.length].id,until:this.clock+TURN[0]+this.random()*(TURN[1]-TURN[0])});
    }
  }
  private tellStories(sofa:readonly Person[]){
    const {story,clock}=this,at=sofa.findIndex(p=>p.id===story.id);
    if(sofa.length<2){this.story={id:'',until:clock+GOSSIP.pause/2,turns:0};return;}
    if(clock<=story.until&&(!story.id||at>=0))return;
    const turns=story.turns+1;
    this.story=turns>GOSSIP.turns?{id:'',until:clock+GOSSIP.pause*(0.7+this.random()*0.6),turns:0}
      :{id:sofa[at<0?Math.floor(this.random()*sofa.length):(at+1)%sofa.length].id,until:clock+GOSSIP.seconds,turns};
  }
  private noticeOthers(people:readonly Person[]){
    const walkers=people.filter(p=>p.walking),heroes=people.filter(p=>p.shown==='success');
    if(heroes.length)this.nextGroup.photo=Math.min(this.nextGroup.photo,this.clock+PHOTO_AFTER);
    if(!walkers.length&&!heroes.length)return;
    for(const person of people){
      const idle=IDLE.includes(person.clip),last=this.signs.get(person.id);
      if(person.seated||!person.resting||!idle&&person.clip!=='inspect')continue;
      const near=(others:Person[],reach:number)=>others.find(other=>other!==person&&between(person,other)<reach);
      const hero=near(heroes,CLAP.reach);
      if(hero&&last?.to!==hero.id&&!this.sign(person.id)){this.signs.set(person.id,{to:hero.id,at:this.clock,act:'clap'});continue;}
      if(!idle||last&&this.clock-last.at<WAVE.rest)continue;
      const walker=near(walkers,WAVE.reach);
      if(walker)this.signs.set(person.id,{to:walker.id,at:this.clock,act:'greet'});
    }
  }
  /** Whoever stands idle near the table claps for a game. */
  private applaud(player:string){
    const hero=this.people.get(player);
    if(hero)for(const p of this.people.values())if(!p.seated&&p.resting&&!this.busy(p.id)&&IDLE.includes(p.clip)&&between(p,hero)<CLAP.reach)this.signs.set(p.id,{to:player,at:this.clock,act:'clap'});
  }
  private sign(id:string){
    const sign=this.signs.get(id);
    return sign&&this.clock-sign.at<(sign.act==='clap'?CLAP:WAVE).seconds?sign:undefined;
  }
  /** Now and then an idle worker does something small, each at a different time. */
  private pastime({id,clip}:Person,choice:readonly ClipName[]):ClipName|undefined{
    const phase=[...id].reduce((sum,c)=>sum*31+c.charCodeAt(0),7)%(BREAK*choice.length),time=this.clock+phase;
    const known=choice.filter(this.can),act=known[Math.floor(time/BREAK)%known.length];
    return IDLE.includes(clip)&&act&&time%BREAK<LENGTH[act]!?act:undefined;
  }
}
