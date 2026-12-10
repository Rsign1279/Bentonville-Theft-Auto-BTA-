// Round three, Package D: every object this package places on the ground,
// for tools/r3-keepout.test.mjs. Keep this module free of three.js imports so the
// test can bundle it; the package's own code builds its placements from it.
//
// Parked cars: parallel slots in the 2.5 m parking lanes of Main Street (x 36)
// and Central Avenue (z 36), the only 12 m streets, plus stalls in the lots
// Package C marks in r3Sites.parkingLots. Occupancy is seeded per slot, so the
// list is the same on every run and every machine.
import {buildings,edges,nodes} from '../world/mapData';
import {ground,parkingJunctionClearance,parkingLots,type KeepoutSite,type StreetStrip} from '../world/r3Sites';
import {sites as placeSites} from '../places/sites';
import {sites as lampSites} from '../nightlights/sites';

/** One parked car. yaw faces the car's nose (+z local) along (sin yaw, cos yaw). */
export type ParkedSlot=KeepoutSite&Readonly<{yaw:number;seed:number;street:string}>;

/** Centre of a parked car from the street centre line: the middle of the 3.5..6 m parking lane. */
export const laneOffset=4.75;
/** Spacing of parallel slots (a 4.6 m car plus room to pull out). */
export const slotPitch=6.4;
/** Half the diagonal of the largest parked body (2.08 x 4.6 m). */
export const carRadius=2.53;
/** Slots keep their centre this far from a junction centre: the 12 m rule plus half a car, so no body reaches the crosswalk. */
export const junctionClear=parkingJunctionClearance+2.4;
/** Slots keep this far (along the street) from a door, garage or driveway facing the street. */
export const doorClear=6;

export const hash=(n:number)=>{
  let h=Math.imul(n^0x9e3779b9,0x85ebca6b);h^=h>>>13;h=Math.imul(h,0xc2b2ae35);h^=h>>>16;
  return (h>>>0)/4294967296;
};

const byId=new Map(nodes.map(n=>[n.id,n]));
/** Nodes where streets of both orientations meet (the keep-out test's junctions). */
export const junctions=nodes.filter(node=>{
  let alongX=false,alongZ=false;
  for(const e of edges){
    if(e.kind!=='street'||(e.a!==node.id&&e.b!==node.id))continue;
    const a=byId.get(e.a)!,b=byId.get(e.b)!;
    if(a.x===b.x)alongZ=true;else if(a.z===b.z)alongX=true;
  }
  return alongX&&alongZ;
});

/** Share of slots taken: busy downtown, thinner in the suburbs, a few cars out of town. */
export function occupancy(x:number,z:number){
  if(Math.abs(x-36)<8&&z>-120&&z<600)return .74;
  if(Math.abs(z-36)<8&&x>-200&&x<620)return .66;
  const r=Math.hypot(x,z);
  return r<900?.42:r<1300?.2:.07;
}

const segDistance=(x:number,z:number,a:{x:number;z:number},b:{x:number;z:number})=>{
  const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
};
const trailSegments=ground.C.trailBands.map(band=>({reach:band.halfWidth+band.band+carRadius+.3,
  segments:edges.filter(e=>e.name===band.trail).map(e=>[byId.get(e.a)!,byId.get(e.b)!] as const)}));
const inStrip=(s:StreetStrip,x:number,z:number,pad:number)=>{
  const across=s.axis==='x'?Math.abs(x-s.at):Math.abs(z-s.at),along=s.axis==='x'?z:x;
  return along>=s.along0-pad&&along<=s.along1+pad&&across>=s.from-pad&&across<=s.to+pad;
};
/** Ground Package C holds (its rects, the bands beside the trails, the Walton lots), with a car's reach as margin. */
export function heldByPlaces(x:number,z:number){
  const pad=carRadius+.3;
  if(Object.values(ground.C.rects).some(r=>x>=r.x0-pad&&x<=r.x1+pad&&z>=r.z0-pad&&z<=r.z1+pad))return true;
  if(inStrip(ground.C.waltonLots,x,z,pad))return true;
  return trailSegments.some(t=>t.segments.some(([a,b])=>segDistance(x,z,a,b)<t.reach));
}

type Street=Readonly<{name:string;axis:'x'|'z';at:number}>;
const streets:readonly Street[]=[
  {name:'Main Street',axis:'x',at:36},
  {name:'Central Avenue',axis:'z',at:36},
];

/** Points along the street where a door, garage or driveway meets the kerb. */
function accessPoints(street:Street){
  const out:number[]=[];
  for(const b of buildings){
    const across=street.axis==='x'?b.x-street.at:b.z-street.at;
    const half=street.axis==='x'?b.w/2:b.d/2;
    const gap=Math.abs(across)-half;
    if(gap>32||gap<0)continue;
    // A front facing the street (or no face given): its door sits mid-front.
    const facing=street.axis==='x'?(across>0?'W':'E'):(across>0?'N':'S');
    if(b.face&&b.face!==facing)continue;
    out.push(street.axis==='x'?b.z:b.x);
  }
  return out;
}

function streetSlots(street:Street,seedBase:number){
  const slots:ParkedSlot[]=[];
  const access=accessPoints(street);
  const span=edges.filter(e=>e.name===street.name&&e.kind==='street').flatMap(e=>{
    const a=byId.get(e.a)!,b=byId.get(e.b)!;
    return street.axis==='x'?[a.z,b.z]:[a.x,b.x];
  });
  const start=Math.min(...span),end=Math.max(...span);
  let index=0;
  for(const side of [-1,1] as const){
    for(let along=start+slotPitch/2;along<=end-slotPitch/2;along+=slotPitch){
      const seed=seedBase+index++;
      const x=street.axis==='x'?street.at+side*laneOffset:along;
      const z=street.axis==='x'?along:street.at+side*laneOffset;
      if(junctions.some(n=>Math.hypot(n.x-x,n.z-z)<junctionClear))continue;
      if(access.some(p=>Math.abs(p-along)<doorClear)||heldByPlaces(x,z))continue;
      if(hash(seed)>occupancy(x,z))continue;
      // Right-hand traffic: a car parks facing the way its side of the street flows.
      // Main Street: the west side faces south (+z, yaw 0), the east side north.
      // Central Avenue: the south side faces east (+x, yaw pi/2), the north side west.
      const yaw=street.axis==='x'?(side<0?0:Math.PI):(side>0?Math.PI/2:-Math.PI/2);
      const jitter=(hash(seed*7+3)-.5)*.05;
      const shift=(hash(seed*13+5)-.5)*.6,lateral=(hash(seed*5+1)-.5)*.16;
      const px=street.axis==='x'?x+lateral:x+shift,pz=street.axis==='x'?z+shift:z+lateral;
      // Package B's kerb-line lamp posts (1.3 m behind the kerb) keep their 0.3 m keep-out gap.
      if(lampSites.some(l=>Math.hypot(l.x-px,l.z-pz)<l.radius+carRadius+.3))continue;
      slots.push({x:px,z:pz,
        radius:carRadius,solid:true,zone:'parking',yaw:yaw+jitter,seed,street:street.name,label:`${street.name} parked car`});
    }
  }
  return slots;
}

/** Stalls in one of C's lots: rows of nose-in bays along the lot's long side, an aisle between row pairs. */
function lotSlots(lot:(typeof parkingLots)[number],seedBase:number){
  const slots:ParkedSlot[]=[];
  const alongX=lot.x1-lot.x0>=lot.z1-lot.z0;
  const length=alongX?lot.x1-lot.x0:lot.z1-lot.z0,depth=alongX?lot.z1-lot.z0:lot.x1-lot.x0;
  const bay=2.75,stall=5.4,aisle=6.6,margin=1.6;
  const rows:{offset:number;face:1|-1}[]=[];
  for(let d=margin+stall/2;d<=depth-margin-stall/2;d+=stall*2+aisle){
    rows.push({offset:d,face:1});
    if(d+stall<=depth-margin-stall/2)rows.push({offset:d+stall,face:-1});
  }
  let index=0;
  for(const row of rows)for(let a=margin+bay/2;a<=length-margin-bay/2;a+=bay){
    const seed=seedBase+index++;
    const x=alongX?lot.x0+a:lot.x0+row.offset,z=alongX?lot.z0+row.offset:lot.z0+a;
    if(hash(seed)>.58)continue;
    // Keep clear of anything Package C stands in the lot.
    if(placeSites.some(s=>s.solid&&Math.hypot(s.x-x,s.z-z)<s.radius+carRadius+.4))continue;
    const yaw=alongX?(row.face>0?0:Math.PI):(row.face>0?Math.PI/2:-Math.PI/2);
    slots.push({x,z,radius:carRadius,solid:true,zone:'lot',yaw:yaw+(hash(seed*3+9)-.5)*.08,seed,street:lot.label,
      label:`${lot.label} lot car`});
  }
  return slots;
}

export const parkedSlots:readonly ParkedSlot[]=[
  ...streets.flatMap((street,i)=>streetSlots(street,(i+1)*100000)),
  ...parkingLots.flatMap((lot,i)=>lotSlots(lot,(i+10)*100000)),
];

export const sites:readonly KeepoutSite[]=parkedSlots;
