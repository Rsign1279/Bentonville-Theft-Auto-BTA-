// Round three, Package C: small props shared by several places (tables, racks,
// benches, bollards, lamp heads). Each draws into a Kit.
// Round seven, Package D: once public/props/props.glb is loaded (glbProps.ts),
// each prop appends its Sculta-authored model (two LODs, vertex coloured) into
// the same buckets instead; the box versions below stay as the fallback while
// the pack loads or if it fails. Solids are unchanged (layout.ts).
import {frame,type Kit} from './kit';
import {placeProp} from './glbProps';

export type GroundAt=(x:number,z:number)=>number;

export const steel=0x2f3336,galv=0x9aa1a3,timber=0x7a5a3e,darkTimber=0x5a4231,concrete=0xb9b4a8,limestone=0xcfc5ae;
export const warm=0xffc46e,warmWhite=0xffe2b0;

/** A picnic table (two benches joined), facing yaw. */
export function picnicTable(k:Kit,x:number,y:number,z:number,yaw:number,wood=timber){
  const f=frame(x,y,z,yaw);
  if(wood===timber&&placeProp(k,'picnic',f))return;
  k.box('matte',0,.74,0,1.9,.06,.78,wood,f);
  for(const s of [-1,1]){
    k.box('matte',0,.44,s*.66,1.9,.05,.3,wood,f);
    k.bar('matte',[s*.7,0,-.75],[s*.7,.72,0],.07,darkTimber,f,4);
    k.bar('matte',[s*.7,0,.75],[s*.7,.72,0],.07,darkTimber,f,4);
  }
}

/** A cafe table with a market umbrella. */
export function umbrellaTable(k:Kit,x:number,y:number,z:number,yaw:number,canvas:number){
  picnicTable(k,x,y,z,yaw);
  k.cyl('matte',x,y+.7,z,.035,1.9,0xdedbd2,undefined,6);
  k.cyl('matte',x,y+2.25,z,1.55,.4,canvas,undefined,8,.06);
  k.cyl('matte',x,y+2.17,z,1.56,.08,canvas,undefined,8);
}

/** A park bench (timber slats on steel ends), front facing yaw. */
export function bench(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'bench',f))return;
  for(const s of [-1,1]){k.box('matte',s*.82,.24,0,.07,.48,.5,steel,f);k.box('matte',s*.82,.62,-.24,.07,.5,.07,steel,f)}
  for(let i=0;i<3;i++)k.box('matte',0,.46,.18-i*.17,1.85,.045,.13,timber,f);
  for(let i=0;i<2;i++)k.box('matte',0,.66+i*.17,-.27,1.85,.12,.04,timber,f,{pitch:-.2});
}

/** An inverted-U bike rack, its plane along yaw. */
export function bikeRack(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw),r=.36,steps=6;
  if(placeProp(k,'bikerack',f))return;
  const pt=(i:number):[number,number,number]=>{const a=Math.PI*i/steps;return [0,.62+Math.sin(a)*r*.5,Math.cos(a)*r]};
  k.bar('sheen',[0,0,r],[0,.62,r],.05,galv,f,5);k.bar('sheen',[0,0,-r],[0,.62,-r],.05,galv,f,5);
  for(let i=0;i<steps;i++)k.bar('sheen',pt(i),pt(i+1),.05,galv,f,5);
}

/** A short lit bollard. */
export function bollard(k:Kit,x:number,y:number,z:number){
  if(placeProp(k,'bollard',frame(x,y,z),{night:warmWhite}))return;
  k.cyl('matte',x,y,z,.12,.78,0x34393a,undefined,8);
  k.box('lit',x,y+.84,z,.2,.12,.2,0xbfb8a6,undefined,{night:warmWhite});
  k.cyl('matte',x,y+.9,z,.14,.06,0x34393a,undefined,8);
}

/** A steel light pole with a downward lantern; returns the head height. */
export function lightPole(k:Kit,x:number,y:number,z:number,h:number,yaw=0){
  // The model is authored 7 m tall; its shaft stretches to h (nothing but the
  // shaft spans 3 m, so lifting everything above it keeps the head intact).
  if(placeProp(k,'lightpole',frame(x,y,z,yaw),{stretch:{above:3,by:h-7},night:warmWhite}))return h-.25;
  k.cyl('matte',x,y,z,.11,h,steel,undefined,8,.08);
  k.cyl('matte',x,y,z,.2,.5,steel,undefined,8);
  const f=frame(x,y,z,yaw);
  k.box('matte',0,h-.1,.35,.12,.08,.8,steel,f);
  k.box('lit',0,h-.25,.72,.32,.12,.32,0x9a9488,f,{night:warmWhite});
  return h-.25;
}

/** A tall planter of rough limestone with a shrub ball. */
export function planter(k:Kit,x:number,y:number,z:number){
  if(placeProp(k,'planter',frame(x,y,z)))return;
  k.box('matte',x,y+.36,z,1.3,.72,1.3,limestone);
  k.box('matte',x,y+.74,z,1.4,.06,1.4,0xd8cfba);
  k.box('matte',x,y+.76,z,1.15,.04,1.15,0x4a3b2c);
  k.cyl('matte',x,y+.76,z,.48,.5,0x4f6b3a,undefined,7,.3);
  k.cyl('matte',x+.2,y+.76,z-.15,.32,.62,0x5d7a42,undefined,6,.15);
}

/** Rough boulder (a squashed, irregular cylinder). */
export function boulder(k:Kit,x:number,y:number,z:number,r:number,seed:number,color=0xa59d8d){
  if(placeProp(k,seed%2?'boulder_b':'boulder_a',frame(x,y-.05,z,seed*1.7),{scale:r,tint:color}))return;
  k.cyl('matte',x,y-.05,z,r,r*.7,color,undefined,6+(seed%3),r*.55);
}

// Round seven: further street props from the pack. Not placed by any place
// yet (layout.ts owns placements and solids); each keeps a box fallback.

/** A litter bin (0.56 m drum, 1 m tall). */
export function litterBin(k:Kit,x:number,y:number,z:number,yaw=0){
  if(placeProp(k,'bin',frame(x,y,z,yaw)))return;
  k.cyl('matte',x,y,z,.26,.88,0x2a4739,undefined,8);
  k.cyl('matte',x,y+.88,z,.28,.13,0x2a4739,undefined,8,.08);
}

/** A kerbside mailbox on a timber post; the door faces yaw. */
export function mailbox(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'mailbox',f))return;
  k.box('matte',0,.51,-.12,.1,1.02,.1,timber,f);
  k.box('matte',0,1.15,.04,.2,.22,.5,0x2e3338,f);
}

/** A fire hydrant; its pumper nozzle faces yaw. */
export function hydrant(k:Kit,x:number,y:number,z:number,yaw=0){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'hydrant',f))return;
  k.cyl('matte',x,y,z,.11,.58,0xa8211a,undefined,6);
  k.cyl('matte',x,y+.575,z,.115,.155,0xccc7b8,undefined,6,.04);
  k.box('matte',0,.4,0,.4,.08,.08,0xa8211a,f);
  k.box('matte',0,.37,.15,.12,.12,.14,0xa8211a,f);
}

/** A 3.6 m bus shelter, open side facing yaw (glass back in sheen, lit advert end). */
export function busShelter(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'shelter',f,{night:warmWhite}))return;
  for(const sx of [-1,1])for(const sz of [-1,1])k.box('matte',sx*1.62,1.18,sz*.62,.08,2.36,.08,0x383d40,f);
  k.box('matte',0,2.42,.02,3.6,.12,1.6,0x4d5154,f);
  k.box('sheen',0,1.17,-.62,3.16,1.86,.04,0x8ca3a8,f);
  k.box('sheen',1.62,1.17,0,.04,1.86,1.16,0x8ca3a8,f);
  k.box('lit',-1.62,1.2,0,.16,1.7,1.04,0xdbd9cc,f,{night:warmWhite});
}

/** A two-post trail sign frame (the panel is drawn by the place on its front, local +z). */
export function signBoard(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'signboard',f))return;
  for(const s of [-1,1])k.box('matte',s*.72,1,0,.1,2,.1,darkTimber,f);
  k.box('matte',0,1.43,0,1.42,.94,.06,0x3d3329,f);
  k.box('matte',0,2.04,0,1.7,.1,.5,0x4a4f4d,f);
}

/** A single-post wayfinding frame with a hanging blade toward local +z. */
export function signPost(k:Kit,x:number,y:number,z:number,yaw:number){
  const f=frame(x,y,z,yaw);
  if(placeProp(k,'signpost',f))return;
  k.cyl('matte',x,y,z,.045,2.7,steel,undefined,5);
  k.box('matte',0,2.5,.33,.03,.03,.66,steel,f);
  k.box('matte',0,2.21,.37,.04,.4,.54,0x294d3d,f);
}
