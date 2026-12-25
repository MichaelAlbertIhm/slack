import {CanvasTexture,Object3D,Sprite,SpriteMaterial,SRGBColorSpace,Vector3} from 'three';

type Sign='alert'|'sleep'|'talk1'|'talk2'|'talk3';
/** Which clips get a sign next to the head. Faces are small on a phone; these still read. */
const SIGNS:Record<string,readonly Sign[]>={blocked:['alert'],nap:['sleep'],offline:['sleep'],talk:['talk1','talk2','talk3'],chat:['talk1','talk2','talk3'],gossip:['talk1','talk2','talk3']};
const SIZE=0.8,RIGHT=new Vector3(1,0,-1).normalize(),UP=new Vector3(0,1,0);
/** Metres from the middle of the head to the middle of the sign, and how far below the top of the head. */
export const SIGN_AT={side:0.86,down:0.22};
const materials=new Map<string,SpriteMaterial>();

function draw(sign:Sign,side:number){
  const canvas=document.createElement('canvas'),size=canvas.width=canvas.height=128,g=canvas.getContext('2d')!;
  const outline='#1d1424';
  g.lineJoin=g.lineCap='round';
  if(sign==='sleep'){
    g.beginPath();g.moveTo(40,36);g.lineTo(88,36);g.lineTo(40,92);g.lineTo(88,92);
    g.lineWidth=30;g.strokeStyle=outline;g.stroke();
    g.lineWidth=15;g.strokeStyle='#cfe4ff';g.stroke();
  }else{
    // A speech bubble with its tail towards the head.
    const x=(at:number)=>side>0?at:size-at;
    const bubble=new Path2D(),tail=new Path2D();
    bubble.roundRect(14,14,size-28,78,30);
    tail.moveTo(x(30),80);tail.lineTo(x(18),114);tail.lineTo(x(58),88);
    g.lineWidth=12;g.strokeStyle=outline;g.fillStyle=sign==='alert'?'#ff5a5f':'#ffffff';
    // Separate fills: as one shape the two would cancel out where they overlap.
    for(const part of [bubble,tail])g.stroke(part);
    for(const part of [bubble,tail])g.fill(part);
    if(sign==='alert'){
      g.beginPath();g.moveTo(64,32);g.lineTo(64,56);g.moveTo(64,74);g.lineTo(64,74.1);
      g.lineWidth=12;g.strokeStyle='#ffffff';g.stroke();
    }else for(let i=0;i<Number(sign.at(-1));i++){
      g.beginPath();g.arc(38+i*26,53,8,0,7);g.fillStyle=outline;g.fill();
    }
  }
  const map=new CanvasTexture(canvas);
  map.colorSpace=SRGBColorSpace;
  return new SpriteMaterial({map,transparent:true,depthTest:false,toneMapped:false});
}
function materialFor(sign:Sign,side:number){
  const key=`${sign}${side}`;
  let material=materials.get(key);
  if(!material){material=draw(sign,side);materials.set(key,material);}
  return material;
}

/** A comic sign beside the head for states that a small face cannot show. */
export class Emote {
  readonly sprite=new Sprite();
  /** 1 puts the sign right of the head, -1 left. */
  side=1;
  private clip='';
  private time=0;
  private readonly offset=new Vector3();
  constructor(){
    this.sprite.visible=false;
    this.sprite.renderOrder=20;
  }
  /** `head` is the top of the head in world metres above the floor, `body` the turned and scaled actor. */
  update(seconds:number,clip:string,body:Object3D,head:number,still:boolean){
    const signs=SIGNS[clip],{sprite}=this;
    if(clip!==this.clip){this.clip=clip;this.time=0;}
    sprite.visible=!!signs;
    if(!signs)return;
    const t=this.time+=still?0:seconds,sleeping=signs[0]==='sleep',cycle=sleeping&&!still?t%2.4/2.4:0.35;
    sprite.material=materialFor(signs[Math.floor(t/0.35)%signs.length],this.side);
    // Pops out a little too large and settles.
    const pop=still?1:Math.min(1,t/0.22),scale=SIZE*(sleeping?0.45+cycle*0.55:pop*(1+0.35*Math.sin(pop*Math.PI)));
    this.offset.copy(RIGHT).multiplyScalar(this.side*(sleeping?0.6+cycle*0.3:SIGN_AT.side))
      .addScaledVector(UP,head-SIGN_AT.down+(sleeping?cycle*0.75:still?0:Math.sin(t*3)*0.03));
    sprite.position.copy(this.offset.applyAxisAngle(UP,-body.rotation.y)).divideScalar(body.scale.x);
    sprite.scale.setScalar(Math.max(scale,0.001)/body.scale.x);
  }
}

/** A head on the screen, in metres: `x` to the right, `top` upwards, and the height of the whole character. */
export type Head={x:number;top:number;height:number};
/** Half a head as a part of the height, and half a sign in metres. */
const HALF_HEAD=0.27,HALF_SIGN=0.35;
/** The side of the head where a sign hides less of other people. The side in use needs a clear reason to change. */
export function signSide(own:Head,others:readonly Head[],now:number){
  const cost=(side:number)=>others.reduce((sum,{x,top,height})=>{
    const half=height*HALF_HEAD;
    return sum+Math.max(0,half+HALF_SIGN-Math.hypot(own.x+side*SIGN_AT.side-x,own.top-SIGN_AT.down-top+half));
  },side===now?0:0.2);
  return cost(-now)<cost(now)?-now:now;
}
