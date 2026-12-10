// Round three, Package C: where every place puts things, as plain data (no
// three.js), shared by the builders (index.ts) and the keep-out list (sites.ts).
// World metres, x east, z south. Original names only (plan section 2.3).
import {edges,greenwayDetour,greenwayPoints,type Point} from '../world/mapData';

export type PlaceId='momentary'|'market'|'museum'|'coler'|'greenway'|'walton'|'mainStreet';

/** Something a place stands on the ground. Boxes are w (local x) by d (local z), turned by yaw. */
export type Placement=Readonly<{
  place:PlaceId;label:string;x:number;z:number;w:number;d:number;h:number;yaw:number;
  /** A collider through WorldContext.addSolid. */
  solid:boolean;shape?:'box'|'cylinder';
  /** Lowest detail level that shows it (1 shells/big props, 2 full, 3 small props). */
  level:1|2|3;
}>;

const P=(place:PlaceId,label:string,x:number,z:number,w:number,d:number,h:number,yaw=0,solid=true,level:1|2|3=1,shape:'box'|'cylinder'='box'):Placement=>
  ({place,label,x,z,w,d,h,yaw,solid,level,shape});

/** Place centres (for the 320 m show range). */
export const placeCentres:Readonly<Record<PlaceId,Point&{radius:number}>>={
  momentary:{x:450,z:480,radius:95},
  market:{x:450,z:535,radius:60},
  museum:{x:420,z:-625,radius:70},
  coler:{x:-1010,z:1020,radius:90},
  greenway:{x:140,z:-255,radius:420},
  walton:{x:-350,z:281,radius:400},
  mainStreet:{x:36,z:290,radius:240},
};
export const showRange=320;

// ---------------------------------------------------------------------------
// Arts district: The Momentary (x 415..487, z 445..489) and the 8th Street Market
// (x 413.5..480.5, z 505..527). Existing paved strip x 408..492, z 485.5..494.5.

export const momentary={
  tower:{x:401,z:457,w:9,d:9,h:21.5},
  canopy:{x0:397.5,x1:413.4,z0:465,z1:483,h:5.6},
  lot:{x0:382,x1:411,z0:498,z1:526},
  mast:{x:386,z:494.5},
  stage:{x:512,z:468,w:6.5,d:11,h:1.05},
  green:{x0:488,x1:518,z0:442,z1:500},
  /** An original light-field installation on the lawn by 8th Street: slender poles with glowing tips. */
  field:[401.5,404,406.5,409,411.5].flatMap((x,i)=>[530.5,533.5,536.5].map((z,j)=>({x:x+((i*7+j*3)%5-2)*.15,z:z+((i*3+j*5)%5-2)*.15+Math.sin(i*.9)*.6,h:.95+((i*5+j*7)%6)*.12,tone:(i+j)%3}))),
};
export const market={
  pergola:{x0:418,x1:478,z0:535,z1:543,h:3.7},
  trucks:[
    {x:455,z:547.6,id:'tacos'},{x:466,z:547.6,id:'dogs'},{x:477,z:547.6,id:'crepes'},
  ] as const,
  arch:{x:428,z:551,span:7.5,h:5.4},
};

// ---------------------------------------------------------------------------
// Museum entry lawn (C's museumEntry x 360..500, z -720..-585).
export const museum={
  stone:{x:419.4,z:-625,yaw:.26},
  bollards:[[421,-598],[421,-604],[421,-610],[421,-616],[421,-633],[437,-600],[437,-606]] as const,
  sculptures:[
    {x:409,z:-627,kind:'loop'},{x:397,z:-611,kind:'cairn'},{x:401,z:-643,kind:'spheres'},
    {x:445,z:-604,kind:'arch'},{x:461,z:-606,kind:'blades'},{x:389,z:-627,kind:'knot'},
  ] as const,
};

// ---------------------------------------------------------------------------
// Coler trailhead (x -1040..-960, z 990..1070) and the 6 m band beside the loop.
export const coler={
  kiosk:{x:-978,z:995,yaw:-2.35},
  cabin:{x:-1015,z:1007,yaw:Math.PI*.92},
  lot:{x0:-1003,x1:-969,z0:1026,z1:1048},
  ramp:{x:-1036,z:996.5,yaw:-.9},
  blade:{x:-990.5,z:1016,yaw:.6},
  lotSign:{x:-967.8,z:1027,yaw:Math.PI/2},
};

/** A point beside a polyline segment a→b at fraction t, `offset` metres to the right of travel. */
export function beside(a:Point,b:Point,t:number,offset:number){
  const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
  return {x:a.x+dx*t-dz/len*offset,z:a.z+dz*t+dx/len*offset,yaw:Math.atan2(dx,dz),len};
}
const colerLine:Point[]=[{x:-963,z:965},{x:-1030,z:984},{x:-1100,z:1040}];

// ---------------------------------------------------------------------------
// Greenway furniture: [segment index into greenwayPoints, t, offset, kind].
export type GreenwayKind='blade'|'bench'|'repair'|'mural'|'mile'|'beacon';
export const greenwayItems:readonly (readonly [number,number,number,GreenwayKind,string?])[]=[
  [9,.13,3.7,'blade','blade-north'],[9,.19,-4.3,'bench'],[9,.235,3.5,'repair'],[9,.31,-6.1,'mural','mural-wheels'],
  [9,.405,3.4,'beacon'],[9,.522,-3.4,'beacon'],[9,.6,-4.2,'bench'],[9,.72,-3.1,'mile','mile-2'],[9,.86,-4.3,'bench'],
  [8,.3,3.7,'blade','blade-south'],[8,.55,-4.3,'bench'],[8,.8,3.2,'mile','mile-1'],
  [12,.3,-3.6,'repair'],[11,.4,4.3,'bench'],[12,.5,3.2,'mile','mile-3'],
  [5,.3,3.7,'blade','blade-south'],[5,.5,4.3,'bench'],
];
export function greenwaySpot(i:number,t:number,offset:number){return beside(greenwayPoints[i],greenwayPoints[i+1],t,offset)}

/**
 * Where the Greenway crosses a street: the crossing point, the street's unit
 * direction (ux,uz), its width and the trail's unit direction. Zebra paint only
 * (no solids), so it may sit on the carriageway.
 */
export const greenwayCrossings:readonly {x:number;z:number;ux:number;uz:number;width:number;tx:number;tz:number}[]=(()=>{
  const line=[...greenwayPoints.slice(0,6),...greenwayDetour,...greenwayPoints.slice(8)];
  const at=(id:string)=>{const [x,z]=id.split(':').map(Number);return {x,z}};
  const out:{x:number;z:number;ux:number;uz:number;width:number;tx:number;tz:number}[]=[];
  for(const e of edges){
    if(e.kind==='trail')continue;
    const a=at(e.a),b=at(e.b),ex=b.x-a.x,ez=b.z-a.z;
    for(let i=1;i<line.length;i++){
      const p=line[i-1],q=line[i],dx=q.x-p.x,dz=q.z-p.z,den=dx*ez-dz*ex;
      if(Math.abs(den)<1e-6)continue;
      const t=((a.x-p.x)*ez-(a.z-p.z)*ex)/den,u=((a.x-p.x)*dz-(a.z-p.z)*dx)/den;
      if(t<0||t>1||u<0||u>1)continue;
      const el=Math.hypot(ex,ez),tl=Math.hypot(dx,dz);
      // Skip crossings at a junction (the junction box has its own markings).
      if(u*el<e.width||(1-u)*el<e.width)continue;
      const X=p.x+dx*t,Z=p.z+dz*t;
      if(out.some(o=>Math.hypot(o.x-X,o.z-Z)<1))continue;
      out.push({x:X,z:Z,ux:ex/el,uz:ez/el,width:e.width,tx:dx/tl,tz:dz/tl});
    }
  }
  return out;
})();

// ---------------------------------------------------------------------------
// Walton Blvd / US-71B strip (lots 13..75 m off x -360). Kerbs at x -369 and -351.
export const walton={
  // Corner fuel station on the west side, just past the Central Avenue junction.
  fuel:{x:-378,z:54.5,w:15,d:11,h:5.3},
  feed:{x:-381.5,z:77.5,w:13,d:19,h:6.4},
  tire:{x:-336,z:82,w:12,d:15,h:5.6},
  corral:{x0:-346,x1:-309,z0:176,z1:218},
  storage:{x:-383,z:146,w:9,d:20,h:3.3},
  chapel:{x:-338,z:-100,w:11,d:17,h:6.5},
  monument:{x:-345,z:662,yaw:Math.PI},
  poles:[[-371.5,65.5,'ozark-fuel'],[-371.5,90,'feed-seed'],[-345.5,94,'hilltop-tire'],[-346.5,178,'truck-corral']] as const,
};

// ---------------------------------------------------------------------------
// Main Street (sidewalks 6..12 m off x 36, z 60..520).
const mainJunctions=[103,166,240,388,559];
export const mainStreet={
  grates:[] as {x:number;z:number}[],
  planters:[] as {x:number;z:number}[],
  racks:[] as {x:number;z:number}[],
  mural:{x:47.15,z:148.6,w:11,h:4.6,y:2.6,yaw:-Math.PI/2},
  plaques:[{x:44.4,z:72},{x:27.6,z:120}],
  /** Wider paver walks south of the downtown paving, by side, clear of cross streets and the Greenway crossing. */
  walks:[
    {side:-1,z0:246,z1:321},{side:-1,z0:337,z1:381},{side:-1,z0:395,z1:520},
    {side:1,z0:246,z1:289},{side:1,z0:305,z1:381},{side:1,z0:395,z1:520},
  ] as {side:-1|1;z0:number;z1:number}[],
};
{
  // Grates every 16 m, 8.6 m off the centre line, clear of junctions and existing lamps.
  // The downtown globe lamps on Main Street south of the Square (city.ts lamp rule).
  const lamps=[[28.7,56],[43.3,88],[28.7,123],[28.7,186],[43.3,218]];
  const lampClear=(x:number,z:number)=>lamps.every(([lx,lz])=>Math.hypot(lx-x,lz-z)>=3.5);
  for(const side of [-1,1])for(let z=74;z<=512;z+=16){
    if(mainJunctions.some(j=>Math.abs(j-z)<14))continue;
    const x=36+side*8.6;
    // Two west-side storefronts stand within 2 m of the grate line.
    // Two west-side storefronts stand within 2 m of the grate line; the Greenway crosses at z 297 (east) and 329 (west).
    if(!lampClear(x,z)||side<0&&(z===138||z===218||z===330)||side>0&&z===298)continue;
    mainStreet.grates.push({x,z});
  }
  for(const side of [-1,1])for(const z of [80,130,196,262,300,350,420,470,505]){
    if(mainJunctions.some(j=>Math.abs(j-z)<14))continue;
    mainStreet.planters.push({x:36+side*10.6,z:z+side*3});
  }
  for(const [x,z] of [[44.6,112],[27.4,175],[44.6,250],[27.4,318],[44.6,398],[27.4,450]] as const)mainStreet.racks.push({x,z});
}

/** Street-name blades on the two corners of each Main Street junction that carry no signal post. */
export const mainBlades:readonly {x:number;z:number;cross:string}[]=([[103,'birch'],[166,'cedar'],[240,'park'],[388,'pine']] as const)
  .flatMap(([z,cross])=>[-1,1].map(s=>({x:36+s*7.05,z:z-s*7.05,cross})));

/** +1 when x is east of Walton Blvd's centre line (x -360), -1 when west: the direction away from the road. */
export const awayFromWalton=(x:number)=>x>-360?1:-1;

/** Every placement, by place. */
export function placements():Placement[]{
  const out:Placement[]=[];
  const m=momentary;
  out.push(P('momentary','tower',m.tower.x,m.tower.z,m.tower.w,m.tower.d,m.tower.h));
  for(const x of [m.canopy.x0+.4,(m.canopy.x0+m.canopy.x1)/2,m.canopy.x1-.4])for(const z of [m.canopy.z0+.4,m.canopy.z1-.4])
    out.push(P('momentary','canopy column',x,z,.36,.36,m.canopy.h,0,true,1,'cylinder'));
  out.push(P('momentary','mast sign',m.mast.x,m.mast.z,.5,.5,10.5,0,true,1,'cylinder'));
  out.push(P('momentary','lawn stage',m.stage.x,m.stage.z,m.stage.w,m.stage.d,m.stage.h));
  for(const x of [490,503,516])for(const z of [446,471,496])if(!(x===516&&z===471))out.push(P('momentary','festoon pole',x,z,.24,.24,6.2,0,true,1,'cylinder'));
  for(const p of m.field)out.push(P('momentary','light-field pole',p.x,p.z,.08,.08,p.h,0,false,1,'cylinder'));
  for(let i=0;i<4;i++)out.push(P('momentary','bike rack',399.8+i*1.4,486.4,.12,.9,.9,0,false,2));
  for(let i=0;i<5;i++)out.push(P('momentary','picnic table',494+(i%3)*6,452+Math.floor(i/3)*7+((i%2)*2),1.9,1.7,.78,.3*i,false,2));

  const k=market;
  for(let x=k.pergola.x0;x<=k.pergola.x1+.01;x+=7.5)for(const z of [k.pergola.z0+.3,k.pergola.z1-.3])
    out.push(P('market','pergola post',x,z,.26,.26,k.pergola.h,0,true,1,'cylinder'));
  for(const t of k.trucks)out.push(P('market',`food truck ${t.id}`,t.x,t.z,7.2,2.5,3.3));
  for(const s of [-1,1])out.push(P('market','arch post',k.arch.x+s*k.arch.span/2,k.arch.z,.5,.5,k.arch.h,0,true,1,'cylinder'));
  for(let i=0;i<8;i++)out.push(P('market','patio table',422+i*7.5,539,1.9,1.7,.78,0,false,2));
  for(let i=0;i<4;i++)out.push(P('market','umbrella table',487+(i%2)*8,536+Math.floor(i/2)*8,1.9,1.7,2.6,.4,false,2));
  for(const x of [460.5,471.5])out.push(P('market','light pole',x,552,.22,.22,6,0,true,2,'cylinder'));

  const s=museum.stone;
  out.push(P('museum','entry stone',s.x,s.z,5.2,1.1,1.55,s.yaw));
  for(const sc of museum.sculptures)out.push(P('museum',`sculpture ${sc.kind}`,sc.x,sc.z,2.4,2.4,1,0,true,2));
  for(const [x,z] of museum.bollards)out.push(P('museum','bollard light',x,z,.24,.24,.95,0,true,2,'cylinder'));

  const c=coler;
  out.push(P('coler','kiosk',c.kiosk.x,c.kiosk.z,3.4,1.6,3.3,c.kiosk.yaw));
  out.push(P('coler','coffee cabin',c.cabin.x,c.cabin.z,7.6,5.6,4.6,c.cabin.yaw));
  out.push(P('coler','start ramp',c.ramp.x,c.ramp.z,1.8,5.6,2.5,c.ramp.yaw,true,2));
  out.push(P('coler','trail blade',c.blade.x,c.blade.z,.7,.25,3.2,c.blade.yaw));
  out.push(P('coler','lot sign',c.lotSign.x,c.lotSign.z,.3,.3,2.5,0,true,1,'cylinder'));
  for(let i=0;i<3;i++)out.push(P('coler','bike rack',-993+i*1.5,1013.5,.12,1,.9,0,false,2));
  // Features in the band beside the loop, 4.6..6.8 m off its centre line (never on it).
  const feat=(i:number,t:number,off:number,label:string,w:number,d:number,h:number,level:1|2|3=2)=>{
    const p=beside(colerLine[i],colerLine[i+1],t,off);
    out.push(P('coler',label,p.x,p.z,w,d,h,p.yaw,h>.3,level));
  };
  feat(0,.24,5.2,'tabletop jump',2.2,3.8,.85);feat(0,.4,5.2,'tabletop jump',2.2,3.8,1.0);
  feat(0,.72,5.7,'berm',1.6,5.5,1.1);feat(0,.56,4.6,'rock garden',2.4,2.4,.35);
  feat(0,.3,-5.0,'skinny',.5,4.6,.6);feat(0,.075,3.3,'trail blade',.7,.25,3.2,1);
  feat(1,.25,-5.2,'skinny',.5,4.6,.55);feat(1,.45,5.4,'rock garden',2.4,2.4,.35,3);feat(1,.6,-5.0,'skinny',.5,4.6,.65);
  for(const [x,z] of [[-1032,1052],[-1024,1047],[-1033,1040]])out.push(P('coler','tent',x,z,2.4,2.6,1.4,.4,false,3));

  for(const [i,t,off,kind,cell] of greenwayItems){
    const g=greenwaySpot(i,t,off);
    if(kind==='mural'){
      // A 9 m painted wall split into short footprints for the keep-out test.
      for(const u of [-3.4,-1.1,1.1,3.4]){
        const p=greenwaySpot(i,t+u/g.len,off);
        out.push(P('greenway','mural wall',p.x,p.z,.35,2.3,3.4,g.yaw));
      }
      continue;
    }
    const dims={blade:[.7,.25,3.2],bench:[1.9,.7,.9],repair:[.6,.6,1.4],mile:[.32,.32,1.4],beacon:[.3,.3,3.3]}[kind];
    out.push(P('greenway',cell??kind,g.x,g.z,dims[0],dims[1],dims[2],g.yaw,true,kind==='bench'||kind==='repair'?2:1,kind==='beacon'||kind==='mile'?'cylinder':'box'));
  }

  const w=walton;
  // The fuel canopy roof stands on four columns; cars pass under it.
  for(const sx of [-1,1])for(const sz of [-1,1])out.push(P('walton','fuel canopy column',w.fuel.x+sx*5.2,w.fuel.z+sz*3.4,.45,.45,w.fuel.h,0,true,1));
  for(const sx of [-1,1])out.push(P('walton','pump island',w.fuel.x+sx*2.6,w.fuel.z,1.2,4.4,1.7));
  out.push(P('walton','fuel kiosk',w.fuel.x+awayFromWalton(w.fuel.x)*11,w.fuel.z+1,6,8,3.6));
  out.push(P('walton','feed store',w.feed.x,w.feed.z,w.feed.w,w.feed.d,w.feed.h));
  out.push(P('walton','tire shop',w.tire.x,w.tire.z,w.tire.w,w.tire.d,w.tire.h));
  out.push(P('walton','self storage',w.storage.x,w.storage.z,w.storage.w,w.storage.d,w.storage.h));
  out.push(P('walton','corral office',-318,224,7,5,3.2));
  out.push(P('walton','chapel',w.chapel.x,w.chapel.z,w.chapel.w,w.chapel.d,w.chapel.h));
  for(const [x,z] of w.poles)out.push(P('walton','pole sign',x,z,.5,.5,9,0,true,1,'cylinder'));
  out.push(P('walton','welcome monument',w.monument.x,w.monument.z,6.4,1.4,2.4,w.monument.yaw));

  for(const g of mainStreet.planters)out.push(P('mainStreet','limestone planter',g.x,g.z,1.3,1.3,.75,0,true,2));
  for(const r of mainStreet.racks)out.push(P('mainStreet','bike rack',r.x,r.z,.9,.12,.9,0,false,2));
  for(const q of mainStreet.plaques)out.push(P('mainStreet','historic plaque',q.x,q.z,.5,.2,1.6,0,false,2));
  for(const b of mainBlades)out.push(P('mainStreet','street blade',b.x,b.z,.12,.12,3.3,0,false,1,'cylinder'));
  return out;
}

/** Lots C marks for D's parked cars. */
export const placeLots=[
  {...momentary.lot,label:'Momentary visitor lot'},
  {...coler.lot,label:'Coler trailhead lot'},
  {...walton.corral,label:'71 Truck Corral'},
] as const;
