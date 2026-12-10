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
