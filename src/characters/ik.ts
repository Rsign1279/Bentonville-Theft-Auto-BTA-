// Analytic two-bone IK on three.js bones (arms for phone and warding poses;
// package G can use it for legs). It places the middle joint on the circle
// the two lengths allow, on the pole's side, then aims each bone with the
// smallest rotation, so it composes with whatever the clips set before it.
import * as T from 'three';

const a=new T.Vector3(),b=new T.Vector3(),c=new T.Vector3(),goal=new T.Vector3();
const u=new T.Vector3(),side=new T.Vector3(),elbow=new T.Vector3(),from=new T.Vector3(),to=new T.Vector3();
const world=new T.Quaternion(),parent=new T.Quaternion(),delta=new T.Quaternion();
const startA=new T.Quaternion(),startB=new T.Quaternion(),solvedA=new T.Quaternion(),solvedB=new T.Quaternion();

/** Rotates bone (in world terms) so the direction from its origin to `tip` turns toward `aim`. */
function aimBone(bone:T.Bone,origin:T.Vector3,tip:T.Vector3,aim:T.Vector3){
  from.subVectors(tip,origin);to.subVectors(aim,origin);
  if(from.lengthSq()<1e-12||to.lengthSq()<1e-12)return;
  delta.setFromUnitVectors(from.normalize(),to.normalize());
  bone.getWorldQuaternion(world);
  world.premultiply(delta);
  if(bone.parent)bone.parent.getWorldQuaternion(parent);else parent.identity();
  bone.quaternion.copy(parent.invert().multiply(world));
  bone.updateMatrixWorld(true);
}

/**
 * Bends upper and lower so that end's origin reaches target, with the middle
 * joint toward pole (world points). weight blends from the incoming pose (0)
 * to the solved pose (1). The chain's world matrices must be current.
 */
export function solveTwoBone(upper:T.Bone,lower:T.Bone,end:T.Bone,target:T.Vector3,pole:T.Vector3,weight=1){
  if(weight<=0)return;
  upper.getWorldPosition(a);lower.getWorldPosition(b);end.getWorldPosition(c);
  const lab=a.distanceTo(b),lbc=b.distanceTo(c);
  if(lab<1e-5||lbc<1e-5)return;
  u.subVectors(target,a);
  const reach=Math.max(Math.abs(lab-lbc)+1e-4,Math.min(u.length(),(lab+lbc)*.999));
  if(u.lengthSq()<1e-10)return;
  u.normalize();
  goal.copy(a).addScaledVector(u,reach);
  side.subVectors(pole,a);side.addScaledVector(u,-side.dot(u));
  if(side.lengthSq()<1e-10){side.subVectors(b,a);side.addScaledVector(u,-side.dot(u))}
  if(side.lengthSq()<1e-10)return;
  side.normalize();
  const cosA=Math.max(-1,Math.min(1,(lab*lab+reach*reach-lbc*lbc)/(2*lab*reach)));
  elbow.copy(a).addScaledVector(u,lab*cosA).addScaledVector(side,lab*Math.sqrt(1-cosA*cosA));
  startA.copy(upper.quaternion);startB.copy(lower.quaternion);
  aimBone(upper,a,b,elbow);
  lower.getWorldPosition(b);end.getWorldPosition(c);
  aimBone(lower,b,c,goal);
  if(weight<1){
    // slerpQuaternions copies its first argument into the target before reading
    // the second, so the solved rotations must be copied out first.
    solvedA.copy(upper.quaternion);solvedB.copy(lower.quaternion);
    upper.quaternion.slerpQuaternions(startA,solvedA,weight);
    lower.quaternion.slerpQuaternions(startB,solvedB,weight);
    upper.updateMatrixWorld(true);
  }
}
