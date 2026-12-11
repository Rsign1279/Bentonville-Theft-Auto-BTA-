import {clamp} from '../core/time';

const cycleLength=2*Math.PI;
const stanceLength=.59;
const hipHeight=.90;
const upperLength=.456;
const lowerLength=.449;
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a),0,1);return t*t*(3-2*t)};

/**
 * Metres a street person covers per walking cycle (two steps) at a speed: about 1.4 m at an
 * everyday 1.0-1.7 m/s walk, lengthening into a run (2.6 m at a cop's 4.8 m/s chase).
 */
export function pedestrianCycle(speed:number){
  return speed<=1.8?1.30+.11*speed:1.498+(speed-1.8)*.36;
}
/** Fraction of a cycle each foot is on the ground: about 0.59 walking, 0.38 running. */
export function pedestrianStance(speed:number){
  return stanceLength-.21*smooth(1.9,3.2,speed);
}

/**
 * Nearby ambient walk cycle. The stance foot slides backwards relative to
 * the pelvis while remaining grounded. The knee bends to reach the lifting
 * foot without stretching the leg.
 *
 * With speed (m/s) the step matches the ground: the phase (Ped.animate) turns once per
 * pedestrianCycle(speed) metres, and a stance foot sweeps back exactly as far as the body
 * moves, so it stays put on the pavement (the older stride slid forward at about 40% of the
 * walking speed). Without it (poses driven by time alone) the older fixed stride is used.
 */
export function pedestrianStep(phase:number,pace:number,bob:number,side:number,speed?:number){
  const cycle=phase/cycleLength+(side===1?.5:0);
  const progress=cycle-Math.floor(cycle);
  const matched=speed!==undefined;
  const stance=matched?pedestrianStance(speed):stanceLength;
  const run=matched?smooth(1.9,3.2,speed):0;
  const swing=clamp((progress-stance)/(1-stance),0,1);
  const arc=Math.sin(Math.PI*swing);
  // Short shuffling steps fade in over the first metre per second.
  const reach=matched?stance*pedestrianCycle(speed)/2*clamp(pace/.42,0,1):.355*pace;
  const travel=progress<stance?1-progress/stance*2:-1+2*swing*swing*(3-2*swing);
  const ankleY=.1025-bob+(.19+.13*run)*pace*arc*arc;
  const dy=ankleY-hipHeight;
  const maxReach=Math.sqrt(Math.max(0,(upperLength+lowerLength-.002)**2-dy**2));
  const ankleZ=clamp(reach*travel,-maxReach,maxReach);
  const length=Math.hypot(dy,ankleZ);
  const along=(upperLength**2-lowerLength**2+length*length)/(2*length);
  const bend=Math.sqrt(upperLength**2-along**2);
  const kneeY=hipHeight+(dy*along+ankleZ*bend)/length;
  const kneeZ=(ankleZ*along-dy*bend)/length;
  const pitch=(.24+.3*run)*pace*arc*Math.cos(swing*Math.PI);
  return {hipHeight,kneeY,kneeZ,ankleY,ankleZ,pitch};
}
