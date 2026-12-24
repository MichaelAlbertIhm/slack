/** Seconds of a frame that is too slow, and of one that leaves room for more. */
const SLOW=1/28,FAST=1/45;
/** Slow frames in a row before a step down, and smooth seconds before a step back up. */
const SLOW_FRAMES=45,SMOOTH=20;
/** A step up that fails within this many seconds doubles the wait for the next one. */
const TRIAL=10,LONGEST=SMOOTH*8;

/** Picks how much to draw from how long frames take. Level 0 is everything. */
export class Pace {
  level=0;
  private slow=0;
  private smooth=0;
  private wait=SMOOTH;
  private sinceUp=Infinity;
  private readonly lightest:number;
  constructor(lightest:number){this.lightest=lightest;}

  /** True when the level changed. Frames while models load say nothing about the device. */
  frame(seconds:number,loading:boolean):boolean{
    if(loading){this.slow=this.smooth=0;return false;}
    this.sinceUp+=seconds;
    this.slow=seconds>SLOW?this.slow+1:Math.max(0,this.slow-2);
    this.smooth=seconds<FAST?this.smooth+seconds:Math.max(0,this.smooth-seconds*10);
    if(this.slow>=SLOW_FRAMES&&this.level<this.lightest){
      if(this.sinceUp<TRIAL)this.wait=Math.min(LONGEST,this.wait*2);
      this.slow=this.smooth=0;this.sinceUp=Infinity;
      this.level++;
      return true;
    }
    if(this.smooth>=this.wait&&this.level>0){
      this.slow=this.smooth=this.sinceUp=0;
      this.level--;
      return true;
    }
    return false;
  }
}
