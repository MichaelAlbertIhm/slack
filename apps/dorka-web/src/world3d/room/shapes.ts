import * as THREE from 'three';

export type Attribute='position'|'normal'|'uv2d'|'room'|'color'|'screen';
const WIDTH:Record<Attribute,number>={position:3,normal:3,uv2d:2,room:1,color:3,screen:4};
type Triple=readonly [number,number,number];

/** Triangles of one simple shape, three corners each and no index. Opening the room bakes about two thousand of them. */
export class Shape{
  readonly position:Float32Array;
  readonly normal:Float32Array;
  readonly uv:Float32Array|null;
  readonly size:Triple;
  private readonly middle:Triple;
  private stand:(()=>Shape)|null;
  private outline:((size:Triple)=>Shape)|null;
  /**
   * `stand` gives a plainer shape that throws nearly the same shadow, and `outline` a plainer one for the dark shell.
   */
  constructor(position:Float32Array,normal:Float32Array,uv:Float32Array|null,stand:((size:Triple)=>Shape)|null=null,outline:((size:Triple)=>Shape)|null=null){
    this.position=position;this.normal=normal;this.uv=uv;this.outline=outline;
    const low=[Infinity,Infinity,Infinity],high=[-Infinity,-Infinity,-Infinity];
    for(let i=0;i<position.length;i++){const n=i%3,v=position[i];if(v<low[n])low[n]=v;if(v>high[n])high[n]=v;}
    this.size=[high[0]-low[0],high[1]-low[1],high[2]-low[2]];
    this.middle=[(high[0]+low[0])/2,(high[1]+low[1])/2,(high[2]+low[2])/2];
    this.stand=stand&&(()=>stand(this.size));
  }
  /** The shape for the shadow, or null for parts too small to matter. */
  caster():Shape|null{return Math.max(...this.size)<.3?null:this.stand?this.stand():this;}
  /** The same shape, `rim` metres larger on every side. */
  grown(rim:number):Shape{
    const {size}=this,by=[1+rim*2/size[0],1+rim*2/size[1],1+rim*2/size[2]] as const;
    if(this.outline)return this.outline([size[0]*by[0],size[1]*by[1],size[2]*by[2]]);
    return new Shape(this.position.map((v,i)=>v*by[i%3]),this.normal,null);
  }
}

/** Shape of any three.js geometry, which is used up. */
export function shapeOf(source:THREE.BufferGeometry,stand:((size:Triple)=>Shape)|null=null):Shape{
  const plain=source.index?source.toNonIndexed():source,read=(name:string)=>plain.getAttribute(name)?.array as Float32Array;
  return new Shape(read('position'),read('normal'),read('uv')??null,stand);
}

const cube=shapeOf(new THREE.BoxGeometry(1,1,1));
/** Corners of a box whose edges have one bevel: which corner of the inner box each belongs to, and the direction away from it. */
const bevelled=(()=>{
  const {position}=shapeOf(new THREE.BoxGeometry(1,1,1,3,3,3)),corner=position.map(Math.sign),away=new Float32Array(position.length),v=new THREE.Vector3();
  for(let i=0;i<position.length;i+=3)
    v.set(position[i]-corner[i]/6,position[i+1]-corner[i+1]/6,position[i+2]-corner[i+2]/6).normalize().toArray(away,i);
  return {corner,away};
})();
const plainBox=(size:Triple):Shape=>new Shape(cube.position.map((v,i)=>v*size[i%3]),cube.normal,cube.uv,plainBox,plainBox);
/** Box around the origin. A bevel of up to 8 cm is left out of its outline: the corners look the same. */
export function boxShape(size:Triple,round:number):Shape{
  if(!round)return plainBox(size);
  const {corner,away}=bevelled;
  return new Shape(corner.map((side,i)=>side*(size[i%3]/2-round)+away[i]*round),away,null,plainBox,round<=.08?plainBox:null);
}

const made=new Map<string,Shape>();
const once=(key:string,make:()=>Shape)=>{
  let shape=made.get(key);
  if(!shape)made.set(key,shape=make());
  return shape;
};
/** Upright cylinder or cone around the origin. */
export const tubeShape=(top:number,bottom:number,height:number,sides:number):Shape=>once(`tube ${top} ${bottom} ${height} ${sides}`,()=>
  shapeOf(new THREE.CylinderGeometry(top,bottom,height,sides),size=>tubeShape(top,bottom,height,size[0]>.5?12:6)));
export const ballShape=(radius:number,detail:number,squash:number):Shape=>once(`ball ${radius} ${detail} ${squash}`,()=>
  shapeOf(new THREE.IcosahedronGeometry(radius,detail).scale(1,squash,1),([x,y,z])=>
    shapeOf(new THREE.IcosahedronGeometry(1,x>1?1:0).scale(x/2,y/2,z/2))));

/** Collects placed shapes in plain growing arrays, one per attribute, and turns them into one geometry. */
export class Baker{
  private readonly names:readonly Attribute[];
  private data={} as Record<Attribute,Float32Array>;
  private count=0;
  private space=0;
  constructor(names:readonly Attribute[]){this.names=names;this.clear();}
  clear(){this.count=this.space=0;for(const name of this.names)this.data[name]=new Float32Array(0);}
  private reserve(more:number){
    if(this.count+more<=this.space)return;
    this.space=Math.max(this.count+more,this.space*3,3072);
    for(const name of this.names){
      const grown=new Float32Array(this.space*WIDTH[name]);
      grown.set(this.data[name]);this.data[name]=grown;
    }
  }
  /** Add a shape at `place`, which only turns and moves. Shapes that stay below `above` are left out. */
  add(shape:Shape,place:THREE.Matrix4,tint:THREE.Color,room:number,screen?:readonly number[],above=-Infinity){
    const {position,normal,uv}=shape,e=place.elements,corners=position.length/3,first=this.count;
    this.reserve(corners);
    const {data}=this;
    let highest=-Infinity;
    for(let i=0,to=first*3;i<position.length;i+=3,to+=3){
      const x=position[i],y=position[i+1],z=position[i+2],up=e[1]*x+e[5]*y+e[9]*z+e[13];
      data.position[to]=e[0]*x+e[4]*y+e[8]*z+e[12];data.position[to+1]=up;data.position[to+2]=e[2]*x+e[6]*y+e[10]*z+e[14];
      if(up>highest)highest=up;
    }
    if(highest<=above)return;
    if(data.normal)for(let i=0,to=first*3;i<normal.length;i+=3,to+=3){
      const x=normal[i],y=normal[i+1],z=normal[i+2];
      data.normal[to]=e[0]*x+e[4]*y+e[8]*z;data.normal[to+1]=e[1]*x+e[5]*y+e[9]*z;data.normal[to+2]=e[2]*x+e[6]*y+e[10]*z;
    }
    if(data.uv2d)for(let i=0,to=first*2;i<corners*2;i++)data.uv2d[to+i]=uv![i]*2-1;
    if(data.color)for(let i=0,to=first*3;i<corners;i++,to+=3){data.color[to]=tint.r;data.color[to+1]=tint.g;data.color[to+2]=tint.b;}
    data.room?.fill(room,first,first+corners);
    if(data.screen)for(let i=0;i<corners;i++)data.screen.set(screen!,(first+i)*4);
    this.count+=corners;
  }
  /** Take over the triangles of another collection, only those facing `toward` if it is given. */
  append(other:Baker,toward?:THREE.Vector3){
    this.reserve(other.count);
    const p=other.data.position;
    for(let from=0;from<other.count;from+=3){
      if(toward){
        const i=from*3,ax=p[i],ay=p[i+1],az=p[i+2],bx=p[i+3]-ax,by=p[i+4]-ay,bz=p[i+5]-az,cx=p[i+6]-ax,cy=p[i+7]-ay,cz=p[i+8]-az;
        if((by*cz-bz*cy)*toward.x+(bz*cx-bx*cz)*toward.y+(bx*cy-by*cx)*toward.z<=0)continue;
      }
      for(const name of this.names){
        const wide=WIDTH[name],source=other.data[name],target=this.data[name];
        for(let i=from*wide,to=this.count*wide,end=i+wide*3;i<end;i++,to++)target[to]=source[i];
      }
      this.count+=3;
    }
  }
  geometry(toward?:THREE.Vector3):THREE.BufferGeometry{
    if(toward){
      const seen=new Baker(this.names);
      seen.append(this,toward);
      return seen.geometry();
    }
    const geometry=new THREE.BufferGeometry();
    for(const name of this.names)geometry.setAttribute(name,new THREE.BufferAttribute(this.data[name].slice(0,this.count*WIDTH[name]),WIDTH[name]));
    return geometry;
  }
}
