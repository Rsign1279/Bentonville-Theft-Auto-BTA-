// Gait state for one skinned person, driven only by where the person is drawn.
// Phase advances with distance travelled over stride length, so the feet stay
// planted whatever speed the game moves the person at. Pure (unit tested).

export type GaitClips=Readonly<{
  /** Native clip speeds (m/s) and per-cycle stride (m) of this body at scale 1. */
  walkSpeed:number;walkStride:number;
  runSpeed:number;runStride:number;
  backSpeed:number;backStride:number;
}>;

export type GaitWeights={idle:number;walk:number;run:number;back:number};

export const idleToWalk=[.15,.9] as const;
export const walkToRun=[2.2,4.2] as const;
/** Moves longer than this in one frame are teleports: no phase, no speed. */
export const teleport=3;
/** Run strides stretch at most this much above the clip's own speed. */
export const runStretch=1.15;

const smooth=(a:number,b:number,x:number)=>{const t=Math.max(0,Math.min(1,(x-a)/(b-a)));return t*t*(3-2*t)};
const wrapAngle=(a:number)=>a-Math.PI*2*Math.round(a/(Math.PI*2));

export class Locomotion {
  x=0;z=0;yaw=0;
  /** Smoothed ground speed (m/s) and signed forward speed. */
  speed=0;forward=0;
  /** Cycle phase 0..1, left-foot contact at 0. Walk and run share it. */
  phase=0;
  /** Smoothed yaw rate (rad/s) and the resulting lean into the turn (rad, + leans right). */
  yawRate=0;lean=0;
  readonly weights:GaitWeights={idle:1,walk:0,run:0,back:0};
  private started=false;

  /** Forgets the person; the next update starts over where they are. */
  forget(phase=0){this.started=false;this.phase=phase-Math.floor(phase)}

  /** Starts over at a position, as when a rig is handed to a new person. */
  reset(x:number,z:number,yaw:number,phase=0){
    this.x=x;this.z=z;this.yaw=yaw;this.phase=phase-Math.floor(phase);
    this.speed=this.forward=this.yawRate=this.lean=0;
    Object.assign(this.weights,{idle:1,walk:0,run:0,back:0});
    this.started=true;
  }

  /**
   * One rendered frame. scale is the rig's uniform scale, strideScale a small per-person variation
   * (Rig passes none; see Appearance.stride). Returns the distance moved (0 on a teleport).
   */
  update(x:number,z:number,yaw:number,dt:number,clips:GaitClips,scale=1,strideScale=1){
    if(!this.started){this.reset(x,z,yaw,this.phase);return 0}
    const dx=x-this.x,dz=z-this.z,moved=Math.hypot(dx,dz);
    const turn=wrapAngle(yaw-this.yaw);
    this.x=x;this.z=z;this.yaw=yaw;
    if(moved>teleport){this.speed=this.forward=0;this.yawRate=0;return 0}
    if(!(dt>0))return 0;
    const step=Math.min(dt,.25);
    const blend=1-Math.exp(-step/.12);
    const along=dx*Math.sin(yaw)+dz*Math.cos(yaw);
    this.speed+=(moved/dt-this.speed)*blend;
    this.forward+=(along/dt-this.forward)*blend;
    this.yawRate+=(turn/dt-this.yawRate)*(1-Math.exp(-step/.2));
    // Centripetal lean, atan(v*w/g), clamped.
    const lean=Math.max(-.14,Math.min(.14,-Math.atan(this.speed*this.yawRate/9.81)));
    this.lean+=(lean-this.lean)*(1-Math.exp(-step/.15));

    const w=this.weights,v=this.speed;
    const moving=smooth(idleToWalk[0],idleToWalk[1],v);
    const backward=this.forward<-.25*v&&v<walkToRun[0]?1:0;
    const run=smooth(walkToRun[0],walkToRun[1],v)*(1-backward);
    w.idle=1-moving;
    w.back=moving*backward;
    w.run=moving*(1-backward)*run;
    w.walk=moving*(1-backward)*(1-run);
    this.phase=advancePhase(this.phase,moved,strideLength(v,w,clips,scale*strideScale));
    return moved;
  }
}

/**
 * Metres per gait cycle at speed v. Blending toward idle shortens the feet's
 * travel, so the stride shortens with it; above the run clip's speed the run
 * stride stretches a little and cadence covers the rest.
 */
export function strideLength(v:number,w:GaitWeights,clips:GaitClips,scale:number){
  const moving=w.walk+w.run+w.back;
  if(moving<=0)return 0;
  const run=w.run/moving,back=w.back/moving;
  let stride=(clips.walkStride*(1-run-back)+clips.runStride*run+clips.backStride*back)*scale;
  const runSpeed=clips.runSpeed*scale;
  if(run>0&&v>runSpeed)stride*=1+(Math.min(runStretch,Math.sqrt(v/runSpeed))-1)*run;
  return stride*Math.max(.3,moving);
}

export function advancePhase(phase:number,moved:number,stride:number){
  if(!(stride>0))return phase;
  const next=phase+moved/stride;
  return next-Math.floor(next);
}
