import {clamp} from '../core/time';

const cycleLength=2*Math.PI;
const stanceLength=.59;
const hipHeight=.90;
const upperLength=.456;
const lowerLength=.449;

/**
 * Nearby ambient walk cycle. The stance foot slides backwards relative to
 * the pelvis while remaining grounded. The knee bends to reach the lifting
 * foot without stretching the leg.
 */
export function pedestrianStep(phase:number,pace:number,bob:number,side:number){
  const cycle=phase/cycleLength+(side===1?.5:0);
  const progress=cycle-Math.floor(cycle);
  const swing=clamp((progress-stanceLength)/(1-stanceLength),0,1);
  const arc=Math.sin(Math.PI*swing);
  const reach=.355*pace;
  const travel=progress<stanceLength?1-progress/stanceLength*2:-1+2*swing*swing*(3-2*swing);
  const ankleY=.1025-bob+.19*pace*arc*arc;
  const dy=ankleY-hipHeight;
  const maxReach=Math.sqrt(Math.max(0,(upperLength+lowerLength-.002)**2-dy**2));
  const ankleZ=clamp(reach*travel,-maxReach,maxReach);
  const length=Math.hypot(dy,ankleZ);
  const along=(upperLength**2-lowerLength**2+length*length)/(2*length);
  const bend=Math.sqrt(upperLength**2-along**2);
  const kneeY=hipHeight+(dy*along+ankleZ*bend)/length;
  const kneeZ=(ankleZ*along-dy*bend)/length;
  const pitch=.24*pace*arc*Math.cos(swing*Math.PI);
  return {hipHeight,kneeY,kneeZ,ankleY,ankleZ,pitch};
}
