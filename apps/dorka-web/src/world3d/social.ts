import type {Placement} from './engine/index.ts';

/** What the others can notice about a worker. `clip` is the state asked for and `shown` the clip on screen. */
export type Person={id:string;zone:string;x:number;z:number;clip:string;shown:string;seated:boolean;use?:string;walking:boolean;resting:boolean};
type Aside=Placement['aside'];

/** Seconds one person speaks at a table. */
const TURN=[11,14],GOSSIP={seconds:12,turns:3,pause:30},COFFEE={every:47,seconds:12};
/** How near, how long and how often, in metres and seconds. */
const WAVE={reach:3.4,seconds:1.8,rest:25},CLAP={reach:6,seconds:2.4};
/** People look at a neighbour up to this many metres away. */
const NEIGHBOUR=7;
const IDLE:readonly string[]=['idle','wait'];
const between=(a:Person,b:Person)=>Math.hypot(a.x-b.x,a.z-b.z);
const relaxed=(p:Person)=>p.seated&&p.use!=='play'&&p.zone==='lounge'&&IDLE.includes(p.clip);

/**
 * The small things people do around each other: taking turns at a table, telling stories on the
 * sofa, waving, clapping, a coffee or a game. None of it changes a worker's state.
 */
export class Social {
  private people=new Map<string,Person>();
  private readonly speakers=new Map<string,{id:string;until:number}>();
  private readonly signs=new Map<string,{to:string;at:number;act:'greet'|'clap'}>();
  /** Who tells a story on the sofa. Quiet breaks have no `id`. */
  private story={id:'',until:20,turns:0};
  private clock=0;
  private readonly random:()=>number;
  constructor(random:()=>number=Math.random){this.random=random;}

  update(seconds:number,people:readonly Person[]){
    this.clock+=seconds;
    this.people=new Map(people.map(person=>[person.id,person]));
    for(const id of this.signs.keys())if(!this.people.has(id))this.signs.delete(id);
    this.takeTurns(people);
    this.tellStories(people.filter(relaxed));
    this.noticeOthers(people);
  }
  /** What a worker does on top of its state, if anything. */
  aside(id:string):Aside{
    const person=this.people.get(id);
    if(!person)return;
    if(person.seated){
      if(person.use==='play')return IDLE.includes(person.clip)?'play':undefined;
      if(person.clip==='talk')return (this.speakers.get(person.zone)?.id??id)===id?undefined:'listen';
      return this.story.id===id?'gossip':undefined;
    }
    if(person.resting)return this.sign(id)?.act??(this.thirsty(person)?'drink':undefined);
  }
  /** Whom a worker looks at: who is greeted or cheered, who speaks, or for a speaker the nearest person. */
  partner(id:string):string|undefined{
    const person=this.people.get(id);
    if(!person)return;
    const speaker=!person.seated?'':person.clip==='talk'?this.speakers.get(person.zone)?.id:relaxed(person)?this.story.id:'';
    const other=this.sign(id)?.to??(speaker!==id?speaker:'');
    if(other)return other;
    if(person.clip!=='talk'&&person.clip!=='deliver'&&this.story.id!==id)return;
    let best:string|undefined,nearest=NEIGHBOUR;
    for(const there of this.people.values()){
      const distance=between(person,there);
      if(there!==person&&distance<nearest){nearest=distance;best=there.id;}
    }
    return best;
  }

  private takeTurns(people:readonly Person[]){
    const tables=new Map<string,Person[]>();
    for(const p of people)if(p.seated&&p.clip==='talk')tables.set(p.zone,[...tables.get(p.zone)??[],p]);
    for(const zone of this.speakers.keys())if(!tables.has(zone))this.speakers.delete(zone);
    for(const [zone,table] of tables){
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
  private sign(id:string){
    const sign=this.signs.get(id);
    return sign&&this.clock-sign.at<(sign.act==='clap'?CLAP:WAVE).seconds?sign:undefined;
  }
  /** Now and then an idle worker has a cup of coffee, each at a different time. */
  private thirsty({id,clip}:Person){
    const phase=[...id].reduce((sum,c)=>sum*31+c.charCodeAt(0),7)%COFFEE.every;
    return IDLE.includes(clip)&&(this.clock+phase)%COFFEE.every<COFFEE.seconds;
  }
}
