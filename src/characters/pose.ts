// Procedural layers applied after the clips: struck/fallen poses, warding
// arms and the phone call, all on top of the sampled animation.
import * as T from 'three';
import {solveTwoBone} from './ik';

export type BoneMap=Readonly<Record<string,T.Bone>>;

const axis=new T.Vector3(),q=new T.Quaternion(),groupQ=new T.Quaternion(),parentQ=new T.Quaternion(),world=new T.Quaternion();
const target=new T.Vector3(),pole=new T.Vector3(),head=new T.Vector3(),chest=new T.Vector3();
const right=new T.Vector3(),forward=new T.Vector3(),up=new T.Vector3();

/** Rotates a bone about an axis given in the character's own frame (+X left, +Y up, +Z forward). */
export function bendBody(group:T.Object3D,bone:T.Bone,ax:number,ay:number,az:number,angle:number){
  if(angle===0)return;
  group.getWorldQuaternion(groupQ);
  axis.set(ax,ay,az).normalize().applyQuaternion(groupQ);
  bone.getWorldQuaternion(world);
  q.setFromAxisAngle(axis,angle);
  world.premultiply(q);
  if(bone.parent)bone.parent.getWorldQuaternion(parentQ);else parentQ.identity();
  bone.quaternion.copy(parentQ.invert().multiply(world));
}

/** A passer-by leads a turn with their eyes and occasionally looks to one side. */
export function pedestrianLook(time:number,identity:number,turnRate:number,walking:number){
  // A long quiet interval and a slow look-return, staggered across a crowd.
  const phase=time*.17+identity,cycle=phase-Math.floor(phase);
  const progress=(cycle-.29)/.37;
  const glance=progress>0&&progress<1?Math.sin(Math.PI*progress)**2:0;
  const side=Math.sin(identity*77)>0?1:-1;
  const lead=Math.max(-.21,Math.min(.21,turnRate*.12));
  return {yaw:lead+side*glance*(.14+.18*walking),pitch:glance*.065,roll:-lead*.19};
}

/** Mild counter-rotation through the rib cage at foot contact, using the existing gait phase. */
export function pedestrianCounterSwing(phase:number,walking:number,identity:number){
  return Math.cos(2*Math.PI*phase-.34)*walking*(.073+.048*identity);
}

function frame(group:T.Object3D){
  group.getWorldQuaternion(groupQ);
  right.set(-1,0,0).applyQuaternion(groupQ);
  forward.set(0,0,1).applyQuaternion(groupQ);
  up.set(0,1,0).applyQuaternion(groupQ);
}

/** Legs drawn up and arms loose, for a person lying on their side or tumbling. */
export function slump(group:T.Object3D,bones:BoneMap,amount:number,side:number){
  if(amount<=0)return;
  const k=amount;
  bendBody(group,bones.thigh_l,1,0,0,-.55*k);bendBody(group,bones.calf_l,1,0,0,.95*k);
  bendBody(group,bones.thigh_r,1,0,0,-.35*k);bendBody(group,bones.calf_r,1,0,0,.75*k);
  bendBody(group,bones.spine_02,1,0,0,.25*k);
  bendBody(group,bones.neck_01,0,0,1,-.3*k*side);
  bendBody(group,bones.upperarm_l,1,0,0,-.6*k);bendBody(group,bones.lowerarm_l,1,0,0,-.7*k);
  bendBody(group,bones.upperarm_r,0,0,1,.5*k);bendBody(group,bones.lowerarm_r,1,0,0,-.4*k);
  group.updateMatrixWorld(true);
}

/** Both forearms up in front of the face (streetWard 0..1). */
export function ward(group:T.Object3D,bones:BoneMap,amount:number){
  if(amount<=0)return;
  frame(group);
  bones.head.getWorldPosition(head);
  for(const s of [1,-1]){
    const left=s>0;
    target.copy(head).addScaledVector(up,-.12).addScaledVector(forward,.32).addScaledVector(right,left?-.13:.13);
    pole.copy(head).addScaledVector(up,-.6).addScaledVector(right,left?-.6:.6).addScaledVector(forward,-.1);
    solveTwoBone(bones[left?'upperarm_l':'upperarm_r'],bones[left?'lowerarm_l':'lowerarm_r'],bones[left?'hand_l':'hand_r'],target,pole,amount);
  }
}

/** Right hand to the ear for a phone call. */
export function phoneCall(group:T.Object3D,bones:BoneMap,amount=1){
  if(amount<=0)return;
  frame(group);
  bones.head.getWorldPosition(head);
  bones.spine_03.getWorldPosition(chest);
  const scale=group.scale.y;
  target.copy(head).addScaledVector(right,.085*scale).addScaledVector(forward,.035*scale).addScaledVector(up,-.04*scale);
  pole.copy(chest).addScaledVector(right,.5).addScaledVector(up,-.5).addScaledVector(forward,-.05);
  solveTwoBone(bones.upperarm_r,bones.lowerarm_r,bones.hand_r,target,pole,amount);
}

/** An open, low conversational hand, with a small listening nod between turns. */
export function sidewalkConversation(group:T.Object3D,bones:BoneMap,gesture:number,time:number,offset:number){
  const amount=Math.abs(gesture);
  const tilt=gesture*.052;
  const nod=Math.sin(time*2.1+offset*6)*.024*(1-amount) - .046*amount;
  bendBody(group,bones.head,1,0,0,nod);
  bendBody(group,bones.head,0,0,1,tilt);
  bones.head.updateMatrixWorld(true);
  if(amount<.015)return;
  frame(group);
  bones.spine_03.getWorldPosition(chest);
  const scale=group.scale.y,side=gesture>0?-1:1;
  target.copy(chest).addScaledVector(forward,.29*scale)
    .addScaledVector(up,(-.22+.036*Math.sin(time*3.4))*scale).addScaledVector(right,side*.19*scale);
  pole.copy(chest).addScaledVector(right,side*.57*scale).addScaledVector(up,-.44*scale);
  const hand=side>0?'r':'l';
  solveTwoBone(bones[`upperarm_${hand}`],bones[`lowerarm_${hand}`],bones[`hand_${hand}`],target,pole,amount);
}

/** Running arms: the elbow bend (radians between upper arm and forearm) jogging arms are lifted to, and the hand's curl toward the palm. */
export const RUN_ELBOW=1.4,RUN_CURL=.8;
/** Hand bone scale (x, y along the fingers, z) of the loose fist. */
export const RUN_FIST=[1.05,.68,1.12] as const;
const shoulder=new T.Vector3(),elbowAt=new T.Vector3(),wrist=new T.Vector3(),upper=new T.Vector3(),fore=new T.Vector3();
const hinge=new T.Vector3(),fingers=new T.Vector3(),medial=new T.Vector3(),left=new T.Vector3();

/** Rotates a bone by angle about a world axis (unit), keeping its parent. */
function turnWorld(bone:T.Bone,worldAxis:T.Vector3,angle:number){
  bone.getWorldQuaternion(world);
  q.setFromAxisAngle(worldAxis,angle);
  world.premultiply(q);
  if(bone.parent)bone.parent.getWorldQuaternion(parentQ);else parentQ.identity();
  bone.quaternion.copy(parentQ.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

/**
 * Jogging and running arms (amount 0..1): the elbows bend to about RUN_ELBOW or more, so a
 * half-blended walk/run never reaches forward with a straight arm, and each hand curls
 * toward its palm (palms face the body when running) like a loose fist. The baked hands
 * have no finger joints, so the curl is a wrist flexion. Matrices must be current.
 */
export function runArms(group:T.Object3D,bones:BoneMap,amount:number){
  // The fist's squash is a bone scale the clips never reset: put it back whenever the arms are off.
  if(amount<=0){
    for(const s of ['l','r'] as const){const hand=bones[`hand_${s}`];if(hand.scale.y!==1)hand.scale.set(1,1,1)}
    return;
  }
  group.getWorldQuaternion(groupQ);
  left.set(1,0,0).applyQuaternion(groupQ);
  for(const s of ['l','r'] as const){
    const lower=bones[`lowerarm_${s}`],hand=bones[`hand_${s}`];
    bones[`upperarm_${s}`].getWorldPosition(shoulder);lower.getWorldPosition(elbowAt);hand.getWorldPosition(wrist);
    upper.subVectors(elbowAt,shoulder);fore.subVectors(wrist,elbowAt);
    const bend=upper.angleTo(fore);
    // A soft floor: bends under RUN_ELBOW+0.2 move 80% of the way there, so the swing keeps some play.
    const floor=RUN_ELBOW+.2;
    if(bend<floor){
      hinge.crossVectors(upper,fore);
      // A straight arm has no hinge plane: bend it forward (about the body's right).
      if(hinge.lengthSq()<1e-8*upper.lengthSq()*fore.lengthSq())hinge.copy(left).negate();
      turnWorld(lower,hinge.normalize(),(floor-bend)*.8*amount);
    }
    // Fingers (the hand's +Y) fold toward the body's midline, where the palm faces.
    fingers.set(0,1,0).applyQuaternion(hand.getWorldQuaternion(world));
    medial.copy(left).multiplyScalar(s==='l'?-1:1);
    hinge.crossVectors(fingers,medial);
    if(hinge.lengthSq()>1e-6)turnWorld(hand,hinge.normalize(),Math.min(RUN_CURL,.8*fingers.angleTo(medial))*amount);
    // The merged fingers fold short: the hand squashes along its length into a loose fist.
    hand.scale.set(1+(RUN_FIST[0]-1)*amount,1+(RUN_FIST[1]-1)*amount,1+(RUN_FIST[2]-1)*amount);
    hand.updateMatrixWorld(true);
  }
}

