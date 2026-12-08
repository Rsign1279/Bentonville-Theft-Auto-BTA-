import {faceMotion} from './detailedFace';
import type {Models} from './models';

type LeadFace={
  x:number;y:number;z:number;yaw:number;roll:number;width:number;length:number;
  skin:number;hair?:number;seed:number;time:number;pace:number;
};

function shade(color:number,gain:number){
  const red=Math.min(255,Math.round((color>>16)*gain));
  const green=Math.min(255,Math.round((color>>8&255)*gain));
  const blue=Math.min(255,Math.round((color&255)*gain));
  return red<<16|green<<8|blue;
}

/** Face cues sit on the sculpted skull and follow the lead's existing gaze and blink. */
export function drawRefinedLeadFace(m:Models,face:LeadFace){
  const {x,y,z,yaw,roll,width,length,skin,hair,seed,time,pace}=face;
  const sin=Math.sin(yaw),cos=Math.cos(yaw),motion=faceMotion(time,seed,pace);
  const place=(u:number,v:number,d:number,w:number,h:number,depth:number,tint:number,tilt=0)=>{
    const across=u*width;
    m.part('round',x+across*cos+d*sin,y+v*length,z-across*sin+d*cos,
      w*width,h*length,depth,tint,0,yaw,roll+tilt);
  };

  m.part('pedHead',x,y,z,.238*width,.300*length,.255,skin,0,yaw,roll);
  const brow=hair===undefined?0x47322a:shade(hair,1.15);
  for(const side of [-1,1]){
    place(side*.109,-.021,-.014,.019,.033,.018,skin,side*.18);
    place(side*.047,.016,.105,.018,.007*motion.open,.010,0xcfc4b8);
    place(side*.047+.75*motion.glance,.017,.114,.008,.0058*motion.open,.004,0x382b24);
    place(side*.049,.043+motion.brows,.105,.023,.004,.008,brow,side*.10);
  }
  place(0,-.075+motion.mouth,.109,.026,.004,.007,shade(skin,.71));
}
