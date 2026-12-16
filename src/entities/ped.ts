import {Models} from './models';
import {drawFace,idleShift} from './faces';
import {drawDetailedFace} from './detailedFace';
import {defaultLeadAppearance,drawLeadHair,type LeadAppearance} from './leadAppearance';
import {pedestrianCycle,pedestrianStance,pedestrianStep} from './pedestrianMotion';
import {drawRefinedPedestrian,drawStreetPedestrian} from './refinedPedestrian';
import type {AnchorPose,PedImpactPose} from '../core/realismHooks';
import {HEAD,WAIST,limbIndex} from './struckLimbs';
export const jackets=[0xe5933b,0xb8aaa0,0x456e70,0x995b50,0x7b8171,0xd0a568,0x69819a];
export const skins=[0xb98260,0xdca783,0x966247,0xe3ba92,0xa16c4e];
// A hero's curls, head and hands can consume eight round parts without face detail.
export const fallbackHeroRoundParts=8;
export const detailedHeroRoundParts=29;
const streetWardrobes=[
  {height:1.015,width:1.018,pants:0x424e58,hair:0x36302c,shoe:0x464240,trim:0x363c3e},
  {height:.961,width:.966,pants:0x565147,hair:0x534138,shoe:0x45433c,trim:0x716551},
  {height:1.027,width:1.062,pants:0x39464c,hair:0x3a2b23,shoe:0x3c3a36,trim:0x2b4748},
  {height:.984,width:.950,pants:0x4b515f,hair:0x322c2a,shoe:0x6f5e50,trim:0x60433e},
  {height:.975,width:1.035,pants:0x554d3d,hair:0x58504b,shoe:0x323b3b,trim:0x4e6050},
  {height:.958,width:1.008,pants:0x4b4e50,hair:0x765b45,shoe:0x665346,trim:0x76593f},
  {height:1.009,width:.977,pants:0x44485d,hair:0x40312b,shoe:0x42413c,trim:0x4d6074},
] as const;
export type PedPalette={
  readonly jacket:number;
  readonly trousers:number;
  readonly trim:number;
  readonly skin:number;
  readonly hair:number;
  readonly sleeves?:number;
};
/** Where and how to draw a person this frame. key identifies a visitor when one Ped instance draws several people. */
export type PedPose={x:number;y:number;z:number;yaw:number;stride?:number;pace?:number;roll?:number;pitch?:number;alpha?:number;
  palette?:PedPalette;phone?:boolean;detail?:boolean;key?:number|string;
  /** An authored sidewalk walk advances stride by ground distance at this speed. */
  authoredWalkSpeed?:number;
  /** A talking visitor's signed hand gesture. Zero denotes their attentive partner. */
  conversation?:number};
type PhoneProp={x:number;y:number;z:number};
const handAnchor:AnchorPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
const phoneInHand:PhoneProp={x:0,y:-.05,z:.03};
export class Ped {
  x=0;z=0;y=0;yaw=0;stride=0;pace=0;active=true;stun=0;crouch=false;rider=false;hero=false;cop=false;look=0;
  streetFall=0;streetWard=0;streetDizzy=false;
  /** Seconds of animation, driving blinks and idle weight shifts. */
  life=0;
  /** Extra root motion while a struck person tumbles; set and cleared by impact cues. */
  impact?:PedImpactPose;
  protected heroAppearance:LeadAppearance=defaultLeadAppearance;
  constructor(public variant=0){}
  /** Smoothed ground speed (m/s) the walking cycle is sized for. */
  gaitSpeed=0;
  /**
   * Advances the walking cycle by distance: one cycle per pedestrianCycle(speed) metres, so the
   * feet keep pace with the ground at any speed (riders pedal at a fixed 2 rad per metre).
   */
  animate(dt:number,speed:number){
    this.life+=dt;
    const blend=Math.min(1,dt*14);
    this.gaitSpeed+=(speed-this.gaitSpeed)*blend;
    this.stride+=dt*speed*(this.rider?2:2*Math.PI/pedestrianCycle(Math.max(speed,this.gaitSpeed)));
    this.pace+=((Math.min(1,speed/2.4))-this.pace)*blend;
  }
  draw(m:Models,pose:PedPose=this){
    if(!this.active)return;
    if(m.skinned?.drawPed(this,pose)){
      const phone=pose.phone&&m.skinned.anchor(pose.key??this,'hand_r',handAnchor);
      if(phone)m.at(handAnchor.x,handAnchor.y,handAnchor.z,handAnchor.yaw,handAnchor.roll,handAnchor.pitch);
      this.drawOverlays(m,pose,phone?phoneInHand:undefined);
      return;
    }
    const near=m.hasActorDetail?.(pose.x,pose.y+1,pose.z,17);
    const phase=pose.stride??this.stride,pace=pose.pace??this.pace;
    const grounded=near&&pace>.025&&!this.rider&&!this.crouch&&this.stun<=0&&this.streetFall===0&&m.remaining('sleeve')>=8;
    // A person walking under their own steam (not a pose driven by time) steps in time with the ground.
    const matched=pose.stride===undefined&&!this.rider?this.gaitSpeed:undefined;
    // A struck person's loose limbs (impactCues StruckBody): they take over from the windmill.
    const struck=this.impact,loose=struck?.limbs&&struck.limbs.weight>0?struck.limbs:undefined,lw=loose?loose.weight:0;
    const wind=1-.7*lw;
    const swing=Math.sin(phase)*pace;
    let bob=Math.abs(Math.cos(phase))*pace*(grounded?.025:.045);
    if(matched!==undefined&&grounded){
      // Highest over the supporting foot when walking (vaulting over a straight leg), lowest
      // there when running (the body flies between steps).
      const mid=Math.abs(Math.cos(phase-Math.PI*pedestrianStance(matched)));
      const run=Math.min(1,Math.max(0,(matched-1.9)/1.3));
      // Sit a little lower into a long walking step, and lower again running, so the legs reach
      // a full stride on the ground (the stance ankle stays at the pavement: see pedestrianStep).
      bob=((mid+(1-2*mid)*run)*.025-.012-.045*run)*pace;
    }
    const outfit=this.heroAppearance;
    const named=this.hero||this.cop?undefined:pose.palette;
    const wardrobe=m.regionalActors&&!this.hero&&!this.cop&&!named?streetWardrobes[this.variant%streetWardrobes.length]:undefined;
    const pants=this.cop?0x242d3c:this.hero?outfit.trousers:named?.trousers??wardrobe?.pants??0x45505a;
    const shirt=this.cop?0x36495c:this.hero?outfit.jacket:named?.jacket??jackets[this.variant%jackets.length];
    const skin=(this.hero?outfit.skin:named?.skin)??skins[this.variant%skins.length];
    const hairTint=named?.hair??wardrobe?.hair??0x493a2e;
    const height=(this.hero?outfit.height:wardrobe?.height)??1;
    const width=(this.hero?outfit.bodyWidth:wardrobe?.width)??height;
    const shoe=wardrobe?.shoe??0x383736;
    const faceWidth=(this.hero?outfit.faceWidth:undefined)??1, faceLength=(this.hero?outfit.faceLength:undefined)??1;
    const sleeves=this.hero?outfit.sleeves:undefined;
    const sleeveTint=sleeves??named?.sleeves??shirt;
    const looseHair=this.hero&&outfit.hairStyle!==undefined&&outfit.hairStyle!=='cap';
    const tailored=looseHair||(this.hero&&outfit.bodyWidth!==undefined);
    const fall=this.streetFall,ward=this.streetWard;
    const drop=fall>0?.17*fall:this.stun>0?-.65:this.crouch?-.3:0;
    const time=this.life,seed=this.hero?0:this.variant,still=this.stun<=0&&!this.rider&&!this.crouch;
    const shift=still?idleShift(time,seed,pace):{hip:0,roll:0};
    if(m.refinedActors&&still&&!this.hero&&!this.cop&&!struck&&!fall&&!ward&&!this.streetDizzy&&!pose.phone&&pose.detail!==false){
      const refined=m.claimPedestrianDetail?.(pose.x,pose.y+1,pose.z);
      const street=!refined&&!named&&m.claimStreetPedestrian?.(pose.x,pose.y+1,pose.z);
      if(refined||street){
        const replicaDetail=m.replicaActorDetail&&!named;
        // RenderMotion and scripted sidewalk routes both supply distance-driven phase.
        const groundSpeed=replicaDetail?pose.authoredWalkSpeed??(pose.alpha!==undefined?this.gaitSpeed:matched):matched;
        const draw=refined?drawRefinedPedestrian:drawStreetPedestrian;
        draw(m,pose,{shirt,pants,skin,hair:hairTint,shoe,height,width,
          trim:named?.trim??wardrobe?.trim??0x323c40,sleeves:named?.sleeves,
          variant:this.variant,life:time,phase,pace,idleSway:shift.hip,speed:groundSpeed,replicaDetail});
        return;
      }
    }
    const detail=this.stun<=0&&pose.detail!==false&&m.claimFaceDetail?.(pose.x,pose.y+drop+1.67*height,pose.z);
    const lean=fall>0?(this.variant%2?-1:1)*fall*1.44:this.stun>0?1.15:(pose.roll??0)+shift.roll;
    if(struck){
      const bx=pose.x+Math.cos(pose.yaw)*shift.hip,by=pose.y+drop+bob+struck.lift,bz=pose.z-Math.sin(pose.yaw)*shift.hip;
      const yaw=pose.yaw+struck.spin,roll=lean+struck.roll,pitch=(pose.pitch??0)+struck.pitch;
      m.at(bx,by,bz,yaw,roll,pitch,height,width);
      if(loose){
        // The upper body bends over the hips and the head on the neck: their parts are drawn in those frames.
        euler(bodyFrame,bx,by,bz,yaw,roll,pitch);
        child(waistFrame,bodyFrame,0,1.1,0,height,width,loose.pitch[WAIST]*lw,loose.splay[WAIST]*lw);
        child(headFrame,waistFrame,0,1.56,.02,height,width,loose.pitch[HEAD]*lw,loose.splay[HEAD]*lw);
      }
    }
    else m.at(pose.x+Math.cos(pose.yaw)*shift.hip,pose.y+drop+bob,pose.z-Math.sin(pose.yaw)*shift.hip,pose.yaw,lean,pose.pitch??0,height,width);
    m.part('box',0,.99,0,.35,.28,.24,pants);
    if(loose)place(m,waistFrame,height,width);
    m.part('box',0,1.29,.007,.43,.46,.29,shirt,this.crouch?.24:0);
    if(detail&&!m.compactFaceDetail){
      for(let side=-1;side<=1;side+=2)m.part('round',side*.222,1.44,.007,.079,.090,.083,sleeveTint,0,0,side*.2);
    }
    m.part('box',0,1.12,0,.426,.062,.294,tailored?outfit.trim:this.hero?0x99623b:named?.trim??wardrobe?.trim??0x323c40);
    if(wardrobe&&near&&m.remaining('box')>91){
      m.part('box',0,1.50,.043,.186,.030,.137,wardrobe.trim);
      if(this.variant%3!==2)m.part('box',-.107,1.355,.151,.083,.042,.011,wardrobe.trim,0,0,.05);
      else m.part('box',0,1.309,.152,.017,.264,.011,wardrobe.trim);
    }
    if(tailored){
      m.part('box',0,1.30,.154,.018,.394,.013,0xc9bda1);
      m.part('box',.116,1.37,.154,.085,.021,.014,outfit.trim);
    }
    m.part('box',0,1.53,.025,.135,.1,.13,skin);
    if(loose)place(m,headFrame,height,width);
    const bareHead=detail&&!this.hero&&!this.cop;
    if(detail)drawDetailedFace(m,{x:0,y:1.685,z:.04,yaw:0,roll:0,width:faceWidth,length:faceLength,
      skin,hair:looseHair?outfit.hair:bareHead?hairTint:undefined,bareHead,seed:this.variant,time,pace});
    else m.part('round',0,1.685,.035,.15*faceWidth,.19*faceLength,.14,skin);
    if(looseHair)drawLeadHair(m,outfit,0,1.722,.052,0,0,swing*.16);
    else if(!bareHead){
      m.part('box',0,1.827,.016,.27,.12,.23,this.cop?0x222e3a:this.hero?outfit.cap:hairTint);
      if(this.hero||this.cop)m.part('box',0,1.795,.135,.283,.035,.135,this.cop?0x222e3a:outfit.cap);
    }
    if(!detail){
      m.part('box',0,1.675,.165,.062,.065,.045,skin);
      drawFace(m,0,1.71,.174,(faceWidth+faceLength)/2,seed,this.stun>0?0:time);
    }
    if(loose)place(m,waistFrame,height,width);
    if(this.hero&&outfit.backpack!==false){m.part('box',0,1.31,-.175,.325,.34,.14,outfit.pack);m.part('box',-.134,1.37,.147,.044,.32,.018,0x365155);m.part('box',.134,1.37,.147,.044,.32,.018,0x365155);m.part('box',0,1.36,-.253,.16,.055,.014,0xe6bd76)}
    if(this.cop)m.part('lamp',.12,1.395,.157,.052,.068,.012,0xf4c15b);
    let phone:PhoneProp|undefined;
    for(let s=-1;s<=1;s+=2){
      if(grounded){
        const step=pedestrianStep(phase,pace,bob,s,matched),x=s*.106;
        m.segment('sleeve',x,step.hipHeight,0,x,step.kneeY,step.kneeZ,.173,.194,pants);
        m.segment('sleeve',x,step.kneeY,step.kneeZ,x,step.ankleY,step.ankleZ,.147,.157,pants);
        m.part('box',x,step.ankleY-.045,step.ankleZ+.052,.16,.115,.268,shoe,step.pitch,s*.071);
      }else{
        let hip=this.rider?-.88+swing*s*.38:-s*swing*(this.crouch?.35:.72)*wind-(this.crouch?.65:0),knee=this.rider?1.34:this.crouch?1.1:Math.max(0,-s*Math.cos(phase))*.94*pace*wind;
        if(loose){
          const i=limbIndex('leg',s);
          child(limbFrame,bodyFrame,s*.108,.92,0,height,width,0,loose.splay[i]*lw);place(m,limbFrame,height,width);
          hip+=loose.pitch[i]*lw;knee+=loose.flex[i]*lw;
        }
        const z1=-Math.sin(hip)*.39,y1=.92-Math.cos(hip)*.39,z2=z1-Math.sin(hip+knee)*.39,y2=y1-Math.cos(hip+knee)*.39;
        m.part('box',s*.108,(.92+y1)/2,z1/2,.17,.405,.195,pants,hip);
        m.part('box',s*.108,(y1+y2)/2,(z1+z2)/2,.14,.4,.155,pants,hip+knee);
        m.part('box',s*.109,y2-.045,z2+.052,.17,.115,.283,shoe);
      }
      const calling=pose.phone&&s===1;
      let arm=calling?-1.13:this.rider?-1.04:s*swing*.62*wind-(this.crouch?.4:.08)-ward*.99-fall*.36,flex=0;
      if(loose){
        const i=limbIndex('arm',s);
        child(limbFrame,waistFrame,s*.271,1.447,0,height,width,0,loose.splay[i]*lw);place(m,limbFrame,height,width);
        arm+=loose.pitch[i]*lw;flex=loose.flex[i]*lw;
      }
      const bend=calling?-2.55:arm-(this.rider?.32:.33+pace*.49)-ward*.25-flex,ay=1.447-Math.cos(arm)*.255,az=-Math.sin(arm)*.255;
      const armShape=grounded?'sleeve':'box';
      m.part(armShape,s*.271,(1.447+ay)/2,az/2,.142,.27,.159,sleeveTint,arm);
      if(sleeves!==undefined){
        m.part(armShape,s*.271,ay-Math.cos(bend)*.089,az-Math.sin(bend)*.089,.12,.207,.123,sleeves,bend);
        m.part('round',s*.271,ay-Math.cos(bend)*.21,az-Math.sin(bend)*.21,.055,.067,.059,skin,bend);
      }else m.part(armShape,s*.271,ay-Math.cos(bend)*.107,az-Math.sin(bend)*.107,.12,.24,.123,skin,bend);
      if(calling)phone={x:.271,y:ay-Math.cos(bend)*.235,z:az-Math.sin(bend)*.235};
    }
    this.drawOverlays(m,pose,phone);
  }
  /** The phone prop, in the frame Models.at() last set, and the dizzy lamps. Shared by the primitive and skinned paths. */
  private drawOverlays(m:Models,pose:PedPose,phone?:PhoneProp){
    if(phone)m.part('box',phone.x,phone.y,phone.z,.082,.137,.028,0x334343,-.3);
    if(this.streetDizzy){
      const sideways=this.variant%2?1:-1;
      m.at(pose.x+Math.cos(pose.yaw)*sideways*1.58,pose.y+.76,pose.z-Math.sin(pose.yaw)*sideways*1.58,0);
      for(let i=0;i<3;i++){
        const orbit=this.life*3.8+i*Math.PI*2/3;
        m.part('lamp',Math.sin(orbit)*.24,Math.sin(orbit*2+i)*.05,Math.cos(orbit)*.24,.065,.065,.047,i===1?0x76e7e5:0xffce76,0,0,orbit);
      }
    }
  }
}

/** A drawing frame for Models.at(): position and rotation (body to world, as a quaternion). */
type Frame={x:number;y:number;z:number;qx:number;qy:number;qz:number;qw:number};
const frame=():Frame=>({x:0,y:0,z:0,qx:0,qy:0,qz:0,qw:1});
const bodyFrame=frame(),waistFrame=frame(),headFrame=frame(),limbFrame=frame();
/** Sets f from Models.at()'s position and Euler angles (order YXZ: yaw, then pitch, then lean). */
function euler(f:Frame,x:number,y:number,z:number,yaw:number,lean:number,pitch:number){
  const c1=Math.cos(pitch/2),s1=Math.sin(pitch/2),c2=Math.cos(yaw/2),s2=Math.sin(yaw/2),c3=Math.cos(lean/2),s3=Math.sin(lean/2);
  f.x=x;f.y=y;f.z=z;
  f.qx=s1*c2*c3+c1*s2*s3;f.qy=c1*s2*c3-s1*c2*s3;f.qz=c1*c2*s3-s1*s2*c3;f.qw=c1*c2*c3+s1*s2*s3;
}
/** Rotates (x,y,z) by q into out. */
function rotate(q:Frame,x:number,y:number,z:number,out:number[]){
  const tx=2*(q.qy*z-q.qz*y),ty=2*(q.qz*x-q.qx*z),tz=2*(q.qx*y-q.qy*x);
  out[0]=x+q.qw*tx+q.qy*tz-q.qz*ty;out[1]=y+q.qw*ty+q.qz*tx-q.qx*tz;out[2]=z+q.qw*tz+q.qx*ty-q.qy*tx;
  return out;
}
const local=frame(),offset=[0,0,0];
/**
 * out = parent turned about the joint at (px,py,pz) (parent frame, before its scale) by
 * Rz(splay)·Rx(pitch). The scale stays the parent's (sy up, sxz across): exact for an even
 * scale, and the people's widths differ from their heights by a few per cent at most.
 */
function child(out:Frame,parent:Frame,px:number,py:number,pz:number,sy:number,sxz:number,pitch:number,splay:number){
  const sx=Math.sin(pitch/2),cx=Math.cos(pitch/2),sz=Math.sin(splay/2),cz=Math.cos(splay/2);
  local.qx=cz*sx;local.qy=sz*sx;local.qz=sz*cx;local.qw=cz*cx;
  const jx=px*sxz,jy=py*sy,jz=pz*sxz,r=rotate(local,jx,jy,jz,offset);
  const w=rotate(parent,jx-r[0],jy-r[1],jz-r[2],offset);
  out.x=parent.x+w[0];out.y=parent.y+w[1];out.z=parent.z+w[2];
  const {qx:ax,qy:ay,qz:az,qw:aw}=parent,{qx:bx,qy:by,qz:bz,qw:bw}=local;
  out.qx=aw*bx+ax*bw+ay*bz-az*by;out.qy=aw*by-ax*bz+ay*bw+az*bx;out.qz=aw*bz+ax*by-ay*bx+az*bw;out.qw=aw*bw-ax*bx-ay*by-az*bz;
}
/** Makes f the frame the next parts are drawn in. */
function place(m:Models,f:Frame,sy:number,sxz:number){
  const {qx:x,qy:y,qz:z,qw:w}=f;
  const m13=2*(x*z+y*w),m23=2*(y*z-x*w),m33=1-2*(x*x+y*y),m21=2*(x*y+z*w),m22=1-2*(x*x+z*z),m31=2*(x*z-y*w),m11=1-2*(y*y+z*z);
  const pitch=Math.asin(-Math.max(-1,Math.min(1,m23)));
  let yaw:number,lean:number;
  if(Math.abs(m23)<.9999999){yaw=Math.atan2(m13,m33);lean=Math.atan2(m21,m22)}
  else{yaw=Math.atan2(-m31,m11);lean=0}
  m.at(f.x,f.y,f.z,yaw,lean,pitch,sy,sxz);
}
