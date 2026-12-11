import {clamp} from '../core/time';
import {faceMotion} from './detailedFace';
import type {Models} from './models';
import {pedestrianCycle,pedestrianStance} from './pedestrianMotion';

const cycleLength=2*Math.PI,defaultStance=.64;
const idleHipHeight=.995,walkingHipHeight=.902,upperLeg=.464,lowerLeg=.451;
const ankleAtRest=.103;

/**
 * One leg of the nearby walk. With speed (m/s; the phase then turns once per pedestrianCycle
 * metres, see Ped.animate) a stance foot sweeps back exactly as far as the body moves, so it
 * stays planted; without it the older fixed stride (poses driven by time alone).
 */
export function refinedPedestrianStride(phase:number,pace:number,side:number,speed?:number){
  const effort=clamp(pace*2.5,0,1);
  const matched=speed!==undefined;
  const run=matched?clamp((speed-1.9)/1.3,0,1):0;
  const hipHeight=idleHipHeight+(walkingHipHeight-idleHipHeight)*effort;
  // A fast stride sweeps further than the leg reaches along the ground (4.8 m/s: 0.51 m against
  // 0.44 m), and the clamped foot slid at 7% of the speed: shorten the stance to what the leg covers.
  const groundReach=Math.sqrt(Math.max(0,(upperLeg+lowerLeg-.002)**2-(ankleAtRest-.016*effort-hipHeight)**2));
  const stanceFraction=matched?Math.min(pedestrianStance(speed)+.01,1.96*groundReach/pedestrianCycle(speed)):defaultStance;
  const time=phase/cycleLength+(side>0?.5:0);
  const cycle=time-Math.floor(time);
  const swing=clamp((cycle-stanceFraction)/(1-stanceFraction),0,1);
  const swingArc=Math.sin(Math.PI*swing);
  const reach=(matched?stanceFraction*pedestrianCycle(speed)/2:.483)*effort;
  const bob=(1-Math.cos(phase*2))*.008*effort;
  const travel=cycle<stanceFraction ? 1-2*cycle/stanceFraction :
    -1+2*swing*swing*(3-2*swing)-2*(1-stanceFraction)/stanceFraction*swing*(1-swing)*(1-2*swing);
  const ankleY=ankleAtRest-bob+(.137+.12*run)*effort*swingArc*swingArc;
  const dy=ankleY-hipHeight;
  const maxForward=Math.sqrt(Math.max(0,(upperLeg+lowerLeg-.002)**2-dy**2));
  const ankleZ=clamp(reach*travel,-maxForward,maxForward);
  const length=Math.hypot(dy,ankleZ);
  const projection=(upperLeg**2-lowerLeg**2+length**2)/(2*length);
  const flex=Math.sqrt(Math.max(0,upperLeg**2-projection**2));
  return {bob,hipHeight,ankleY,ankleZ,
    kneeY:hipHeight+(dy*projection+ankleZ*flex)/length,
    kneeZ:(ankleZ*projection-dy*flex)/length,
    pitch:.32*effort*swingArc*Math.cos(Math.PI*swing)};
}

type WalkPose={x:number;y:number;z:number;yaw:number;roll?:number;pitch?:number};
type WalkStyle={shirt:number;pants:number;skin:number;hair:number;shoe:number;trim:number;sleeves?:number;
  height:number;width:number;variant:number;life:number;phase:number;pace:number;idleSway:number;
  /** Ground speed the phase was advanced for (Ped.animate); omit for a time-driven pose. */
  speed?:number};

function shade(color:number,gain:number){
  const r=Math.min(255,Math.round((color>>16)*gain));
  const g=Math.min(255,Math.round((color>>8&255)*gain));
  const b=Math.min(255,Math.round((color&255)*gain));
  return r<<16|g<<8|b;
}

/** Everyday silhouettes with no callbacks into ambient or story behavior. */
export function drawRefinedPedestrian(m:Models,pose:WalkPose,style:WalkStyle){
  const {shirt,pants,skin,hair,shoe,trim,sleeves,height,width,variant,life,phase,pace,idleSway}=style;
  const left=refinedPedestrianStride(phase,pace,-1,style.speed),right=refinedPedestrianStride(phase,pace,1,style.speed);
  const armSwing=Math.cos(phase)*Math.min(1,pace*1.7);
  const hips=idleSway+armSwing*.011,shoulders=-hips*.49;
  const type=variant%5,sole=shade(shoe,type===4?1.25:.58);
  const longSleeve=sleeves!==undefined||type===1||type===3;
  m.at(pose.x,pose.y+left.bob*height,pose.z,pose.yaw,pose.roll??0,pose.pitch??0,height,width);
  m.part('round',hips,.977,-.025,.173,.143,.122,pants);
  m.part('pedTorso',shoulders,1.266,0,.426,.501,.290,shirt,.036*pace,.11*armSwing,-hips);
  m.part('round',shoulders,1.532,.014,.054,.080,.052,skin);
  m.part('round',shoulders,1.493,.035,.080,.031,.059,trim);
  if(type===1||type===3){
    m.part('box',shoulders,1.286,.141,.012,.251,.011,trim,0,0,-hips*.6);
    m.part('round',shoulders-.087,1.336,.135,.041,.024,.007,shade(shirt,.77));
  }else{
    m.part('round',shoulders-.090,1.366,.130,.038,.029,.010,shade(shirt,1.13));
  }

  const headX=shoulders*.62,headY=1.663,headZ=.014;
  const headW=.191+(type-2)*.004,headH=.232+(type%3-1)*.008;
  const motion=faceMotion(life,variant,pace);
  m.part('pedHead',headX,headY,headZ,headW,headH,.203,skin,.027*pace,0,-hips*.65);
  // Hair follows the crown and occiput. Cut and volume vary within the same palette.
  m.part('round',headX,headY+headH*.43,headZ-.029,headW*.51,headH*.243,.095,hair,0,0,type%2===0?-.067:.095);
  m.part('round',headX+(type%2===0?-.023:.019),headY+headH*.35,headZ+.059,.055,.015,.032,shade(hair,1.10),0,0,type%2===0?-.10:.13);
  if(type===4)m.part('round',headX,headY-.048,headZ-.098,.041,.064,.035,hair,.26);
  for(const side of [-1,1]){
    m.part('round',headX+side*headW*.475,headY-.015,headZ-.013,.016,.029,.023,skin,0,0,side*.14);
    m.part('round',headX+(side*.180+motion.glance)*headW,headY+.012,headZ+.089,.018,.006*motion.open,.008,shade(skin,.34));
    m.part('round',headX+side*headW*.184,headY+.032+motion.brows,headZ+.092,.019,.0036,.008,shade(hair,1.17),0,0,side*.09);
  }
  m.part('round',headX,headY-.061+motion.mouth,headZ+.087,.024,.0045,.008,shade(skin,.69));

  for(const side of [-1,1]){
    const step=side<0?left:right;
    const legX=side*.093,hipX=legX+hips,kneeX=legX+hips*.32;
    m.segment('sleeve',hipX,step.hipHeight,-.017,kneeX,step.kneeY,step.kneeZ,.175,.174,pants);
    m.part('round',kneeX,step.kneeY,step.kneeZ,.066,.072,.068,pants);
    m.segment('sleeve',kneeX,step.kneeY,step.kneeZ,legX,step.ankleY,step.ankleZ,.140,.151,pants);
    m.part('round',legX,step.ankleY-.043,step.ankleZ+.057,.066,.047,.120,shoe,step.pitch,side*.046);
    m.part('round',legX,step.ankleY-.089,step.ankleZ+.067,.069,.014,.123,sole,step.pitch,side*.046);

    const arm=-side*armSwing*.43-.045,bend=arm-.19-(1+side*armSwing)*.10;
    const x=side*.203+shoulders,y=1.426,z=-side*armSwing*.020;
    const elbowX=x+side*.028,elbowY=y-Math.cos(arm)*.280,elbowZ=z-Math.sin(arm)*.280;
    const wristX=elbowX-side*.014,wristY=elbowY-Math.cos(bend)*.237,wristZ=elbowZ-Math.sin(bend)*.237;
    const upperTint=sleeves??shirt,lowerTint=longSleeve?(sleeves??shirt):skin;
    m.part('round',x,y,z,.074,.084,.077,upperTint,arm,0,side*.12);
    m.segment('sleeve',x,y,z,elbowX,elbowY,elbowZ,.127,.132,upperTint);
    m.part('round',elbowX,elbowY+.009,elbowZ,.046,.050,.048,lowerTint,arm);
    m.segment('sleeve',elbowX,elbowY,elbowZ,wristX,wristY,wristZ,.099,.099,lowerTint);
    m.part('round',wristX,wristY-.025,wristZ-Math.sin(bend)*.025,.035,.060,.033,skin,bend,0,-side*.075);
  }
}
