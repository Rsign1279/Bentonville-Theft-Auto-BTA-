// Planted-foot lock for skinned street people. The walk and run clips are matched to the ground by
// cadence (locomotion.ts), but blends between them, strides stretched past the run clip's own
// speed and small per-person differences still let a planted foot creep a few centimetres. When
// a foot's clips say it is on the ground (the baked contact keys) and its ball has stopped rolling
// down off the heel, it is pinned where it is, and the leg is bent onto that spot (two-bone IK,
// the foot keeping its clip orientation) until it lifts again. Moving people only; no allocation
// per frame.
//
// Round seven: rigs posed every second or third frame (characters/index.ts) lock their feet too.
// Contacts are read on the posed frames; on the frames in between, hold() bends the legs, still
// in their last pose, back onto the pins as the body moves on. A pin the leg cannot reach any
// more (a fast stride, a long gap between poses) is drawn in to the leg's reach instead of
// leaving the foot short of it.
import * as T from 'three';
import {solveTwoBone} from './ik';
import type {BoneMap} from './pose';

/** A pin is let go when the clip's foot has moved this far from it (a turn on the spot, a shove). */
export const maxPinOffset=.25;
/**
 * A foot is pinned once its clip ball moves over the ground slower than this (m/s) plus this share
 * of the body's speed: a foot still rolling down off its heel moves forward fast.
 */
export const settleSpeed=[.35,.3] as const;

const ball=new T.Vector3(),ankle=new T.Vector3(),knee=new T.Vector3(),hip=new T.Vector3(),target=new T.Vector3(),pole=new T.Vector3();
const footWorld=new T.Quaternion(),parentWorld=new T.Quaternion();

type Pin={pinned:boolean;released:boolean;x:number;z:number;lastX:number;lastZ:number;hold:number};

/** Contact share (0..1) at a cycle phase from a clip's per-key contact string ('1' on the ground). */
export function contactAt(keys:string|undefined,phase:number){
  if(!keys||keys.length<2)return 0;
  const n=keys.length-1,at=(phase-Math.floor(phase))*n,i=Math.floor(at),t=at-i;
  const a=keys.charCodeAt(i)===49?1:0,b=keys.charCodeAt(Math.min(n,i+1))===49?1:0;
  return a+(b-a)*t;
}

export class FootLock {
  private readonly pins:[Pin,Pin]=[
    {pinned:false,released:false,x:0,z:0,lastX:NaN,lastZ:NaN,hold:0},
    {pinned:false,released:false,x:0,z:0,lastX:NaN,lastZ:NaN,hold:0}];

  /** Whether either foot is pinned now. */
  get pinned(){return this.pins[0].pinned||this.pins[1].pinned}

  /** Forgets both pins (a new person on the rig, a teleport, a frame that was not continuous). */
  reset(){for(const p of this.pins){p.pinned=p.released=false;p.lastX=p.lastZ=NaN;p.hold=0}}

  /**
   * After the clips have posed the bones (world matrices current). left and right are each foot's
   * on-the-ground share from the clips, already faded by how much the person is walking. dt is
   * the time since the bones were last posed, frames how many rendered frames that spans: over a
   * longer span the ball's speed is an average that still includes the end of the swing, so the
   * settle test allows twice the speed from two frames on.
   */
  apply(group:T.Object3D,bones:BoneMap,dt:number,speed:number,left:number,right:number,frames=1){
    const settle=Math.max(1,Math.min(2,frames));
    for(let i=0;i<2;i++){
      const s=i===0?'l':'r',pin=this.pins[i],weight=i===0?left:right;
      const thigh=bones[`thigh_${s}`],calf=bones[`calf_${s}`],foot=bones[`foot_${s}`],toe=bones[`ball_${s}`];
      if(!thigh||!calf||!foot||!toe)return;
      toe.getWorldPosition(ball);
      const groundSpeed=Math.hypot(ball.x-pin.lastX,ball.z-pin.lastZ)/Math.max(dt,1e-4);
      pin.lastX=ball.x;pin.lastZ=ball.z;
      if(weight<.5){pin.pinned=pin.released=false;continue}
      if(pin.released)continue;
      if(!pin.pinned){
        if(!(groundSpeed<(settleSpeed[0]+settleSpeed[1]*speed)*settle))continue;
        pin.pinned=true;pin.x=ball.x;pin.z=ball.z;continue;
      }
      // Eases in and out over the contact keys at either end of the stance.
      pin.hold=Math.min(1,(weight-.5)*5);
      this.bend(group,thigh,calf,foot,pin);
    }
  }

  /**
   * Between posed frames (bones still in the last pose, the group moved on): bends the legs of
   * pinned feet back onto their pins. Reads no contacts and pins nothing new.
   */
  hold(group:T.Object3D,bones:BoneMap){
    for(let i=0;i<2;i++){
      const s=i===0?'l':'r',pin=this.pins[i];
      if(!pin.pinned)continue;
      const thigh=bones[`thigh_${s}`],calf=bones[`calf_${s}`],foot=bones[`foot_${s}`],toe=bones[`ball_${s}`];
      if(!thigh||!calf||!foot||!toe)return;
      toe.getWorldPosition(ball);
      this.bend(group,thigh,calf,foot,pin,false);
    }
  }

  /** Two-bone IK of one leg onto its pin (ball = the clip's ball of that foot, world). */
  private bend(group:T.Object3D,thigh:T.Bone,calf:T.Bone,foot:T.Bone,pin:Pin,posed=true){
    const dx=pin.x-ball.x,dz=pin.z-ball.z;
    // Let go for the rest of this contact rather than re-pinning mid-stance. Between poses the clip
    // foot is carried along with the body, so only a posed frame judges the offset.
    if(posed&&dx*dx+dz*dz>maxPinOffset*maxPinOffset){pin.pinned=false;pin.released=true;return}
    if(dx*dx+dz*dz<1e-8)return;
    const hold=pin.hold;
    foot.getWorldPosition(ankle);
    calf.getWorldPosition(knee);
    thigh.getWorldPosition(hip);
    target.set(ankle.x+dx*hold,ankle.y,ankle.z+dz*hold);
    // Keep the pin within the leg's reach: drawn in towards the hip, it creeps with the body
    // rather than the foot stopping short of it.
    const reach=(hip.distanceTo(knee)+knee.distanceTo(ankle))*.999;
    const hx=target.x-hip.x,hy=target.y-hip.y,hz=target.z-hip.z,flat=hx*hx+hz*hz;
    if(flat+hy*hy>reach*reach&&reach*reach>hy*hy&&flat>1e-8){
      const scale=Math.sqrt((reach*reach-hy*hy)/flat);
      const sx=hip.x+hx*scale-target.x,sz=hip.z+hz*scale-target.z;
      target.x+=sx;target.z+=sz;
      pin.x+=sx;pin.z+=sz;
    }
    // Keep the knee bending the way the clip bends it: pole ahead of the knee, in the body's forward.
    pole.set(0,0,1).applyQuaternion(group.quaternion).add(knee);
    foot.getWorldQuaternion(footWorld);
    solveTwoBone(thigh,calf,foot,target,pole,1);
    calf.getWorldQuaternion(parentWorld);
    foot.quaternion.copy(parentWorld.invert().multiply(footWorld));
    foot.updateMatrixWorld(true);
  }
}
