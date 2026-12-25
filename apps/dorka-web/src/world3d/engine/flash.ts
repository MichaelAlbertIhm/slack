import {AdditiveBlending,Mesh,PlaneGeometry,ShaderMaterial,Vector3} from 'three';

/** Seconds until the light of a camera has faded. */
const FADE=0.3,SIZE=9,BRIGHT=0.75;
const VIEW=new Vector3(1,1,1).normalize();

/** The soft white light of a camera on a group of people. */
export class Flash{
  readonly mesh=new Mesh(new PlaneGeometry(SIZE,SIZE),new ShaderMaterial({transparent:true,depthTest:false,depthWrite:false,blending:AdditiveBlending,uniforms:{uLight:{value:0}},
    vertexShader:'varying vec2 vAt;void main(){vAt=uv*2.-1.;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:'uniform float uLight;varying vec2 vAt;void main(){float d=1.-smoothstep(0.,1.,length(vAt));gl_FragColor=vec4(vec3(1.,.98,.94)*d*d*uLight,1.);}'}));
  constructor(){
    this.mesh.name='flash';
    this.mesh.visible=false;
    this.mesh.renderOrder=20;
    // Flat to the camera, whose direction never changes.
    this.mesh.lookAt(VIEW);
  }
  /** `since` is the time since the camera went off, in seconds. */
  show(x:number,y:number,z:number,since:number){
    const left=1-since/FADE;
    this.mesh.visible=left>0;
    if(left<=0)return;
    this.mesh.position.set(x,y,z);
    this.mesh.material.uniforms.uLight.value=BRIGHT*left*left;
  }
  hide(){this.mesh.visible=false;}
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();}
}
