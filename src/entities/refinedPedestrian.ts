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
  speed?:number;replicaDetail?:boolean};

function shade(color:number,gain:number){
  const r=Math.min(255,Math.round((color>>16)*gain));
  const g=Math.min(255,Math.round((color>>8&255)*gain));
  const b=Math.min(255,Math.round((color&255)*gain));
  return r<<16|g<<8|b;
}

const outerwear = [
  {kind:'fielder',body:.442,hem:.523,boot:true,longSleeve:true,bag:false},
  {kind:'windbreaker',body:.415,hem:.508,boot:false,longSleeve:true,bag:true},
  {kind:'tee',body:.399,hem:.474,boot:false,longSleeve:false,bag:false},
  {kind:'overshirt',body:.418,hem:.542,boot:true,longSleeve:true,bag:false},
  {kind:'fleece',body:.440,hem:.509,boot:false,longSleeve:true,bag:true},
  {kind:'polo',body:.405,hem:.471,boot:false,longSleeve:false,bag:false},
] as const;

/** The shoulder and head counter the movement of the supporting hip. */
function walkingBalance(phase:number,pace:number,variant:number){
  const force=Math.min(1,pace*1.7);
  const weight=Math.sin(phase-.78)*force;
  const rotation=(Math.cos(phase-.17)+.085*Math.sin(2*phase+.24*variant))*force;
  return {
    weight:weight*.020,
    torsoYaw:rotation*(.104+(variant%3)*.018),
    headYaw:-rotation*.044,
    shoulderRoll:weight*.045,
    armSwing:rotation*(.86+(variant%3)*.059),
  };
}

/** Everyday silhouettes with no callbacks into ambient or story behavior. */
export function drawRefinedPedestrian(m:Models,pose:WalkPose,style:WalkStyle){
  const {skin,hair,shoe,trim,sleeves,height,width,variant,life,phase,pace,idleSway}=style;
  // Nearby replica people get a small per-person value shift so a crowd is not a set of identical swatches.
  const toned=!!style.replicaDetail;
  const shirt=toned?shade(style.shirt,.92+(variant*7%5)*.035):style.shirt;
  const pants=toned?shade(style.pants,.88+(variant*3%4)*.05):style.pants;
  const left=refinedPedestrianStride(phase,pace,-1,style.speed),right=refinedPedestrianStride(phase,pace,1,style.speed);
  const garmentGeometry=toned&&m.streetPedestrianGeometry;
  const balance=garmentGeometry?walkingBalance(phase,pace,variant):undefined;
  const armSwing=balance?.armSwing??Math.cos(phase)*Math.min(1,pace*1.7);
  const coat=style.replicaDetail?outerwear[variant%outerwear.length]:undefined;
  const motion=faceMotion(life,variant,pace);
  const hips=idleSway+(balance?.weight??armSwing*.011),shoulders=-hips*.49;
  const type=variant%5,sole=shade(shoe,coat ? (coat.boot ? .62 : 1.43) : type===4 ? 1.25 : .58);
  const longSleeve=sleeves!==undefined||(coat?.longSleeve??(type===1||type===3));
  const breathing=coat ? motion.breath : 0;
  const torsoYaw=balance?.torsoYaw??armSwing*(coat?.kind==='windbreaker' ? .087 : .11);
  m.at(pose.x,pose.y+left.bob*height,pose.z,pose.yaw,pose.roll??0,pose.pitch??0,height,width);
  m.part('round',hips,.977,-.025,.173,.143,.122,pants);
  m.part('pedTorso',shoulders,1.266+breathing,0,coat?.body??.426,coat?.hem??.501,
    coat?.kind==='fleece' ? .309 : .290,shirt,.036*pace,torsoYaw,balance?.shoulderRoll??-hips);
  m.part('round',shoulders,1.532+breathing,.014,.054,.080,.052,skin);
  const raisedCollar=coat?.kind==='windbreaker'||coat?.kind==='fleece';
  m.part('round',shoulders,1.493+breathing,raisedCollar ? .004 : .035,.080,raisedCollar ? .059 : .031,raisedCollar ? .087 : .059,trim);
  if(coat){
    const front=.145,zip=coat.kind==='windbreaker'||coat.kind==='fleece';
    const extraBoxes=m.remaining('box');
    if(coat.bag){
      const canvas=shade(trim,.80);
      m.part('round',shoulders,1.324+breathing,-.205,.143,.183,.091,canvas,.06,torsoYaw,-hips);
      if(extraBoxes>13){
        for(const side of [-1,1])
          m.part('box',shoulders+side*.111,1.343+breathing,front,.026,.283,.020,canvas,.06,torsoYaw,side*.068);
      }
    }else{
      const patch=coat.kind==='fielder'||coat.kind==='overshirt';
      m.part('round',shoulders-.092,1.352+breathing,front-.011,.040,.029,.016,shade(shirt,patch ? .81 : 1.13));
      if(patch&&extraBoxes>10)
        m.part('box',shoulders-.091,1.368+breathing,front+.005,.079,.018,.017,trim,.04,torsoYaw);
    }
    if((zip||coat.longSleeve)&&extraBoxes>18)
      m.part('box',shoulders,(zip ? 1.403 : 1.297)+breathing,front+.009,.017,zip ? .130 : .324,.020,trim,.05,torsoYaw,-hips*.5);
  }else if(type===1||type===3){
    m.part('box',shoulders,1.286,.141,.012,.251,.011,trim,0,0,-hips*.6);
    m.part('round',shoulders-.087,1.336,.135,.041,.024,.007,shade(shirt,.77));
  }else{
    m.part('round',shoulders-.090,1.366,.130,.038,.029,.010,shade(shirt,1.13));
  }

  const headX=shoulders*.62,headY=1.663+breathing,headZ=.014;
  const headW=.191+(type-2)*.004,headH=.232+(type%3-1)*.008;
  const headYaw=balance?.headYaw??0;
  const headRoll=-hips*.65;
  m.part('pedHead',headX,headY,headZ,headW,headH,.203,skin,.027*pace,headYaw,headRoll);
  // Hair follows the crown and occiput. Cut and volume vary within the same palette.
  if(garmentGeometry)drawStreetHair(m,headX,headY,headZ,headW,headH,variant,hair,headYaw,headRoll,armSwing);
  else{
    m.part('round',headX,headY+headH*.43,headZ-.029,headW*.51,headH*.243,.095,hair,0,0,type%2===0?-.067:.095);
    m.part('round',headX+(type%2===0?-.023:.019),headY+headH*.35,headZ+.059,.055,.015,.032,shade(hair,1.10),0,0,type%2===0?-.10:.13);
  }
  if(type===4&&!garmentGeometry)m.part('round',headX,headY-.048,headZ-.098,.041,.064,.035,hair,.26);
  const headCos=Math.cos(headYaw),headSin=Math.sin(headYaw);
  const accent=(u:number,v:number,d:number,w:number,h:number,depth:number,tint:number,roll=0)=>
    m.part('round',headX+u*headCos+d*headSin,headY+v,headZ-u*headSin+d*headCos,w,h,depth,tint,0,headYaw,
      roll+(garmentGeometry?headRoll:0));
  for(const side of [-1,1]){
    accent(side*headW*.475,-.015,-.013,.016,.029,.023,skin,side*.14);
    accent((side*.180+motion.glance)*headW,.012,garmentGeometry ? .087 : .089,.018,.006*motion.open,.008,shade(skin,.34));
    accent(side*headW*.184,.032+motion.brows,.092,.019,.0036,.008,shade(hair,1.17),side*.09);
  }
  accent(0,-.061+motion.mouth,.087,.024,.0045,.008,shade(skin,.69));

  for(const side of [-1,1]){
    const step=side<0?left:right;
    const legX=side*.093,hipX=legX+hips,kneeX=legX+hips*.32;
    if(!garmentGeometry||!m.jointedGarment(
      [hipX,step.hipHeight+.022,-.017],[kneeX,step.kneeY,step.kneeZ],[legX,step.ankleY,step.ankleZ],
      coat?.boot?.188:.173,.179,pants)){
      m.segment('sleeve',hipX,step.hipHeight,-.017,kneeX,step.kneeY,step.kneeZ,.175,.174,pants);
      m.part('round',kneeX,step.kneeY,step.kneeZ,.066,.072,.068,pants);
      m.segment('sleeve',kneeX,step.kneeY,step.kneeZ,legX,step.ankleY,step.ankleZ,.140,.151,pants);
    }
    const outsoleLength=coat?.boot ? .124 : .123;
    const footYaw=side*(coat?.boot ? .108 : .046);
    if(garmentGeometry){
      m.part('pedShoe',legX,step.ankleY-(coat?.boot ? .045 : .053),step.ankleZ+.052,
        coat?.boot ? .140 : .130,coat?.boot ? .116 : .100,coat?.boot ? .260 : .242,shoe,step.pitch,footYaw);
    }else{
      m.part('round',legX,step.ankleY-(coat?.boot ? .036 : .043),step.ankleZ+.057,
        coat?.boot ? .063 : .066,coat?.boot ? .054 : .047,coat?.boot ? .115 : .120,shoe,step.pitch,footYaw);
      m.part('round',legX,step.ankleY-.089,step.ankleZ+.067,.069,.014,outsoleLength,sole,step.pitch,footYaw);
    }
    if(coat&&m.remaining('box')>10){
      const sin=Math.sin(step.pitch),cos=Math.cos(step.pitch);
      m.part('box',legX,step.ankleY+.011*cos-.068*sin,step.ankleZ+.011*sin+.068*cos,
        .058,.014,.032,shade(shoe,coat.boot ? 1.43 : 2.02),step.pitch,footYaw);
    }

    const arm=-side*armSwing*(coat?.bag ? .30 : .43)-.045,bend=arm-.19-(1+side*armSwing)*.10;
    const x=side*(coat?coat.body*.48:.203)+shoulders,y=1.426+breathing,z=-side*armSwing*.020;
    const elbowX=x+side*.028,elbowY=y-Math.cos(arm)*.280,elbowZ=z-Math.sin(arm)*.280;
    const wristX=elbowX-side*.014,wristY=elbowY-Math.cos(bend)*.237,wristZ=elbowZ-Math.sin(bend)*.237;
    const upperTint=sleeves??shirt,lowerTint=longSleeve?(sleeves??shirt):skin;
    m.part('round',x,y,z,.074,.084,.077,upperTint,arm,0,side*.12);
    if(!garmentGeometry||!longSleeve||!m.jointedGarment(
      [x,y,z],[elbowX,elbowY,elbowZ],[wristX,wristY,wristZ],.134,.137,upperTint)){
      m.segment('sleeve',x,y,z,elbowX,elbowY,elbowZ,.127,.132,upperTint);
      m.part('round',elbowX,elbowY+.009,elbowZ,.046,.050,.048,lowerTint,arm);
      m.segment('sleeve',elbowX,elbowY,elbowZ,wristX,wristY,wristZ,.099,.099,lowerTint);
    }
    m.part('round',wristX,wristY-.025,wristZ-Math.sin(bend)*.025,
      coat ? .030 : .035,coat ? .056 : .060,.033,skin,bend,coat?side*.18:0,-side*.075);
  }
}

const cuts=[
  {height:1.01,width:1.054,yaw:-.07,pitch:0,nape:0},
  {height:1.19,width:1.059,yaw:.08,pitch:-.03,nape:0},
  {height:1.00,width:1.015,yaw:.01,pitch:-.04,nape:0},
  {height:1.13,width:1.113,yaw:.04,pitch:.018,nape:1},
  {height:1.10,width:1.101,yaw:-.09,pitch:.02,nape:2},
  {height:1.09,width:1.057,yaw:.14,pitch:-.02,nape:0},
] as const;

export function drawStreetHair(m:Models,x:number,y:number,z:number,width:number,height:number,variant:number,hair:number,
  yaw:number,roll:number,swing:number){
  const cut=cuts[variant%cuts.length];
  const crown=.006;
  m.part('pedHair',x-Math.sin(yaw)*crown,y+.008,z-Math.cos(yaw)*crown,width*cut.width,height*cut.height,.213,hair,
    cut.pitch,yaw+cut.yaw,roll);
  if(cut.nape){
    const behind=cut.nape===1?.085:.112;
    m.part('round',x-Math.sin(yaw)*behind,y-(cut.nape===1?.065:.113),z-Math.cos(yaw)*behind,
      cut.nape===1?.079:.034,cut.nape===1?.077:.106,.041,hair,.19+swing*.11,yaw,roll);
  }
}

/** An economical street LOD with sewn, tapered silhouettes instead of flat boxes. */
export function drawStreetPedestrian(m:Models,pose:WalkPose,style:WalkStyle){
  const {shirt,pants,skin,hair,shoe,trim,sleeves,height,width,variant,phase,pace,idleSway,speed,life}=style;
  const garment=outerwear[variant%outerwear.length];
  const balance=walkingBalance(phase,pace,variant),phaseSwing=balance.armSwing;
  const hips=idleSway+balance.weight,shoulders=-hips*.55;
  const waistYaw=phaseSwing*.062,torsoYaw=-balance.torsoYaw;
  const yaw=pose.yaw,lean=(pose.roll??0)+balance.shoulderRoll*.5;
  const left=refinedPedestrianStride(phase,pace,-1,speed),right=refinedPedestrianStride(phase,pace,1,speed);
  const breath=pace<.033?Math.sin(life*1.8+variant)*.004:0;
  const headX=shoulders*.83,headWidth=.186+variant%3*.006,headHeight=.234-variant%2*.011;
  const headY=1.679+breath,headZ=.024;
  m.at(pose.x,pose.y+left.bob*height,pose.z,yaw,lean,pose.pitch??0,height,width);
  m.part('round',hips,.974,-.028,.166,.120,.120,pants,0,waistYaw);
  m.part('pedTorso',shoulders,1.265+breath,.009*pace,garment.body,garment.hem,garment.kind==='fleece'?.306:.277,shirt,
    pace*.052,torsoYaw,-hips);
  m.part('round',shoulders,1.536+breath,.014,.055,.078,.049,skin);
  m.part('round',shoulders,1.488+breath,.033,.089,.042,.066,trim);
  m.part('pedHead',headX,headY,headZ,headWidth,headHeight,.196,skin,-pace*.042,balance.headYaw);
  drawStreetHair(m,headX,headY,headZ,headWidth,headHeight,variant,hair,balance.headYaw,-hips*.7,phaseSwing);
  if(garment.bag)m.part('round',shoulders,1.311+breath,-.192,.144,.176,.078,shade(trim,.82),.11,torsoYaw);

  for(let side=-1;side<=1;side+=2){
    const step=side<0?left:right;
    const x=side*.093,hipX=x+hips,kneeX=x+hips*.26;
    const thighWidth=garment.boot?.182:.167;
    m.segment('pedLimb',hipX,step.hipHeight,-.016,kneeX,step.kneeY,step.kneeZ,thighWidth,.166,pants);
    m.segment('pedLimb',kneeX,step.kneeY,step.kneeZ,x,step.ankleY,step.ankleZ,garment.boot?.146:.132,.146,pants);
    m.part('round',kneeX,step.kneeY,step.kneeZ,.057,.058,.060,pants);
    m.part('pedShoe',x,step.ankleY-.053,step.ankleZ+.058,.128,.100,.242,shoe,step.pitch,side*(garment.boot?.090:.056));

    const swing=side*phaseSwing;
    const arm=-swing*(garment.bag?.29:.43)-.045,elbow=arm-.23-(1+swing)*pace*.15;
    const shoulderX=side*garment.body*.48+shoulders,shoulderY=1.433+breath,shoulderZ=-swing*.024;
    const elbowX=shoulderX+side*.031,elbowY=shoulderY-Math.cos(arm)*.280,elbowZ=shoulderZ-Math.sin(arm)*.280;
    const wristX=elbowX-side*.014,wristY=elbowY-Math.cos(elbow)*.229,wristZ=elbowZ-Math.sin(elbow)*.229;
    const upperTint=sleeves??shirt,lowerTint=garment.longSleeve||sleeves!==undefined?upperTint:skin;
    m.part('round',shoulderX,shoulderY,shoulderZ,.063,.066,.066,upperTint,arm,0,side*.12);
    m.segment('pedLimb',shoulderX,shoulderY,shoulderZ,elbowX,elbowY,elbowZ,.129,.130,upperTint);
    m.segment('pedLimb',elbowX,elbowY,elbowZ,wristX,wristY,wristZ,.100,.102,lowerTint);
    m.part('round',wristX,wristY-.028,wristZ-Math.sin(elbow)*.026,.030,.054,.031,skin,elbow,side*.12);
  }
}
