// Shared numbers and names from docs/CHARACTER-3D-CONTRACT.md. No three.js import,
// so that asset checks and status logic stay cheap to load.
export const NOMINAL_HEIGHT=1.6;
export const ACTOR_SCALE=1.75;
/** Heading of somebody who looks at the camera, in radians. */
export const FACE_CAMERA=Math.PI/4;
/** One navigation cell (1.6 m) every 0.48 s. */
export const WALK_SPEED=1.6/0.48;

const arm=(side:string)=>[['Shoulder','chest'],['UpperArm',side+'Shoulder'],['LowerArm',side+'UpperArm'],['Hand',side+'LowerArm']]
  .map(([name,parent])=>[side+name,parent] as const);
const leg=(side:string)=>[['UpperLeg','hips'],['LowerLeg',side+'UpperLeg'],['Foot',side+'LowerLeg']]
  .map(([name,parent])=>[side+name,parent] as const);
/** Every required joint with its required parent. `root` has none. */
export const SKELETON:ReadonlyMap<string,string>=new Map<string,string>([
  ['root',''],['hips','root'],['spine','hips'],['chest','spine'],['neck','chest'],['head','neck'],
  ...arm('left'),...arm('right'),...leg('left'),...leg('right')
]);
export const SPRING_PREFIX='spring_';
export const PROP_PREFIX='prop_';
export const LIMITS={bones:48,triangles:24000,materials:6,bytes:1200*1024,clipBytes:1500*1024,minHeight:1.3,maxHeight:1.9};

export const requiredClips=['idle','walk','work','talk','inspect','blocked','success'] as const;
export const clipFallback={wait:'idle',deliver:'talk',offline:'idle',desk:'work',chat:'talk',rest:'idle',nap:'offline',listen:'chat',greet:'idle',clap:'idle',play:'idle',drink:'idle',carry:'walk',gossip:'rest',
  // At a station.
  read:'inspect',observe:'inspect',present:'talk',water:'idle',music:'idle',repair:'idle',workout:'idle',pet:'idle',
  // For two people, facing each other.
  pingpong:'idle',rps:'idle',high_five:'idle',
  // For a group, all in time.
  exercise:'idle',photo:'idle',huddle:'idle',
  // For a change, while idle.
  stretch:'idle',yawn:'idle',dance:'idle',phone:'rest',snack:'rest'} as const;
export type ClipName=typeof requiredClips[number]|keyof typeof clipFallback;
/** What a state looks like on a chair. Other states stand up. */
export const SEATED:Readonly<Record<string,ClipName>>={work:'desk',talk:'chat',idle:'rest',wait:'rest',offline:'nap'};
/** Clips on a chair or sofa, whose `enter` and `exit` sit down and stand up. */
export const CHAIR_CLIPS:readonly string[]=['desk','chat','listen','rest','gossip','nap','phone','snack'];
/** Clips whose hands must meet furniture, so the body does not lean. */
export const UPRIGHT_CLIPS:readonly string[]=['play','water','music','repair','workout','pet','observe','pingpong'];
/** `enter` and `exit` name one-shot clips around a loop, such as sitting down and standing up. */
/** `palm` is where the hand meets another one: metres to the person's left, up and ahead. */
export type ClipInfo={loop:boolean;palm?:number[];speed?:number;props?:string[];enter?:string;exit?:string};
export type ClipManifest={version:number;clips:Record<string,ClipInfo>};

/** The clip to play for a request: itself, its fallback, then idle. */
export function resolveClip(name:string,has:(name:string)=>boolean):string|undefined{
  const fallback=(clipFallback as Record<string,string>)[name];
  return [name,fallback,'idle'].find(clip=>clip!==undefined&&has(clip));
}
export function clipInfo(manifest:ClipManifest|undefined,name:string):ClipInfo{
  return manifest?.clips[name]??{loop:name!=='success'};
}
