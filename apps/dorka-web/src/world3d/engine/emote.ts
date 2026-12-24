import {CanvasTexture,Object3D,Sprite,SpriteMaterial,SRGBColorSpace,Vector3} from 'three';

type Sign='alert'|'sleep'|'talk1'|'talk2'|'talk3';
/** Which clips get a sign next to the head. Faces are small on a phone; these still read. */
const SIGNS:Record<string,readonly Sign[]>={blocked:['alert'],nap:['sleep'],offline:['sleep'],talk:['talk1','talk2','talk3'],chat:['talk1','talk2','talk3'],gossip:['talk1','talk2','talk3']};
const SIZE=0.8,RIGHT=new Vector3(1,0,-1).normalize(),UP=new Vector3(0,1,0);
const materials=new Map<Sign,SpriteMaterial>();

function draw(sign:Sign){
  const canvas=document.createElement('canvas'),size=canvas.width=canvas.height=128,g=canvas.getContext('2d')!;
  const outline='#1d1424';
  g.lineJoin=g.lineCap='round';
  if(sign==='sleep'){
    g.beginPath();g.moveTo(40,36);g.lineTo(88,36);g.lineTo(40,92);g.lineTo(88,92);
    g.lineWidth=30;g.strokeStyle=outline;g.stroke();
    g.lineWidth=15;g.strokeStyle='#cfe4ff';g.stroke();
  }else{
    // A speech bubble with its tail towards the head, down and to the left.
    g.beginPath();g.roundRect(14,14,size-28,78,30);
    g.moveTo(30,80);g.lineTo(18,114);g.lineTo(58,88);
    g.lineWidth=12;g.strokeStyle=outline;g.stroke();
    g.fillStyle=sign==='alert'?'#ff5a5f':'#ffffff';g.fill();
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
function materialFor(sign:Sign){
  let material=materials.get(sign);
  if(!material){material=draw(sign);materials.set(sign,material);}
  return material;
}

/** A comic sign beside the head for states that a small face cannot show. */
export class Emote {
  readonly sprite=new Sprite();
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
    sprite.material=materialFor(signs[Math.floor(t/0.35)%signs.length]);
    // Pops out a little too large and settles.
    const pop=still?1:Math.min(1,t/0.22),scale=SIZE*(sleeping?0.45+cycle*0.55:pop*(1+0.35*Math.sin(pop*Math.PI)));
    this.offset.copy(RIGHT).multiplyScalar(sleeping?0.6+cycle*0.3:0.86)
      .addScaledVector(UP,head-0.22+(sleeping?cycle*0.75:still?0:Math.sin(t*3)*0.03));
    sprite.position.copy(this.offset.applyAxisAngle(UP,-body.rotation.y)).divideScalar(body.scale.x);
    sprite.scale.setScalar(Math.max(scale,0.001)/body.scale.x);
  }
}
