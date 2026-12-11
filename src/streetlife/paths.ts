// Trail paths for riders and joggers (no three.js; tools/streetlife.test.mjs bundles it).
// Each path is a polyline with arc length, sampled at s metres; riders keep to
// the right of the centre line, so two directions pass each other.
import {edges,greenwayDetour,greenwayPoints,nodes,trailCenterline,type Point} from '../world/mapData';

export type PathName='greenway'|'coler'|'square';
export type TrailPath=Readonly<{
  name:PathName;
  points:readonly Point[];
  /** Arc length at each point. */
  at:readonly number[];
  length:number;
  loop:boolean;
  /** Half width of the surface (riders stay inside it). */
  halfWidth:number;
  /** Stretches [s0, s1] where the path crosses a street carriageway. */
  crossings:readonly Readonly<{s0:number;s1:number;x:number;z:number}>[];
}>;

const byId=new Map(nodes.map(n=>[n.id,n]));
const streetSegments=edges.filter(e=>e.kind!=='trail').map(e=>({a:byId.get(e.a)!,b:byId.get(e.b)!,r:e.width/2}));

/** Signed distance from x,z to the nearest street or highway carriageway edge (negative on it). */
export function streetDistance(x:number,z:number){
  let v=Infinity;
  for(const {a,b,r} of streetSegments){
    if(Math.min(a.x,b.x)-r-40>x||Math.max(a.x,b.x)+r+40<x||Math.min(a.z,b.z)-r-40>z||Math.max(a.z,b.z)+r+40<z)continue;
    const dx=b.x-a.x,dz=b.z-a.z,t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/(dx*dx+dz*dz||1)));
    v=Math.min(v,Math.hypot(x-a.x-t*dx,z-a.z-t*dz)-r);
  }
  return v;
}

function makePath(name:PathName,points:readonly Point[],loop:boolean,halfWidth:number):TrailPath{
  const pts=loop&&(points[0].x!==points.at(-1)!.x||points[0].z!==points.at(-1)!.z)?[...points,points[0]]:[...points];
  const at=[0];
  for(let i=1;i<pts.length;i++)at.push(at[i-1]+Math.hypot(pts[i].x-pts[i-1].x,pts[i].z-pts[i-1].z));
  const length=at.at(-1)!;
  const crossings:{s0:number;s1:number;x:number;z:number}[]=[];
  let open=-1;
  const step=1;
  const probe={x:0,z:0,dx:0,dz:0};
  for(let s=0;s<=length;s+=step){
    sampleRaw(pts,at,s,probe);
    const on=streetDistance(probe.x,probe.z)<1.5;
    if(on&&open<0)open=s;
    if(!on&&open>=0){
      sampleRaw(pts,at,(open+s)/2,probe);
      crossings.push({s0:open,s1:s,x:probe.x,z:probe.z});open=-1;
    }
  }
  return {name,points:pts,at,length,loop,halfWidth,crossings};
}

type Sample={x:number;z:number;dx:number;dz:number};
function sampleRaw(points:readonly Point[],at:readonly number[],s:number,out:Sample){
  let lo=0,hi=at.length-1;
  while(hi-lo>1){const mid=(lo+hi)>>1;if(at[mid]<=s)lo=mid;else hi=mid}
  const a=points[lo],b=points[hi];
  const span=at[hi]-at[lo]||1,t=Math.max(0,Math.min(1,(s-at[lo])/span));
  const dx=(b.x-a.x)/span,dz=(b.z-a.z)/span;
  out.x=a.x+(b.x-a.x)*t;out.z=a.z+(b.z-a.z)*t;
  const l=Math.hypot(dx,dz)||1;out.dx=dx/l;out.dz=dz/l;
  return out;
}

/**
 * The point s metres along a path, wrapped on a loop and clamped on an open path,
 * with the travel direction (dir +1 along, -1 against) and a lateral offset to
 * the traveller's right. The heading is smoothed over +-3 m so corners turn.
 */
export function samplePath(path:TrailPath,s:number,dir:1|-1,lateral:number,out:Sample){
  const L=path.length;
  const wrap=(v:number)=>path.loop?((v%L)+L)%L:Math.max(0,Math.min(L,v));
  sampleRaw(path.points,path.at,wrap(s),out);
  const x=out.x,z=out.z;
  const a=sampleRaw(path.points,path.at,wrap(s-3),{x:0,z:0,dx:0,dz:0});
  const b=sampleRaw(path.points,path.at,wrap(s+3),{x:0,z:0,dx:0,dz:0});
  let dx=b.x-a.x,dz=b.z-a.z;
  const l=Math.hypot(dx,dz);
  if(l>1e-3){dx/=l;dz/=l}else{dx=out.dx;dz=out.dz}
  dx*=dir;dz*=dir;
  // Right of travel (x east, z south; facing +z the right hand is -x).
  out.x=x-dz*lateral;out.z=z+dx*lateral;
  out.dx=dx;out.dz=dz;
  return out;
}

const greenwayLine=(()=>{
  // The Greenway as the game draws it, with the detour past the Square.
  const out:Point[]=[];
  for(let i=1;i<greenwayPoints.length;i++){
    const a=greenwayPoints[i-1],b=greenwayPoints[i];
    const edge=edges.find(e=>e.a===`${a.x}:${a.z}`&&e.b===`${b.x}:${b.z}`);
    const line=edge?trailCenterline(edge):null;
    const seg=line??[a,b];
    for(const p of out.length?seg.slice(1):seg)out.push(p);
  }
  void greenwayDetour;
  return out;
})();

const colerLoop:Point[]=(()=>{
  const coler=edges.filter(e=>e.name==='Coler MTB Trail').map(e=>byId.get(e.a)!);
  // Drop the access spur from the trailhead: the loop starts and ends at (-963, 965).
  const start=coler.findIndex(p=>p.x===-963&&p.z===965);
  return coler.slice(start).map(p=>({x:p.x,z:p.z}));
})();

/** A jogging loop on the brick walks round the courthouse Square, inside the plaza edge. */
const squareLoop:Point[]=[{x:-25,z:-25},{x:25.5,z:-25},{x:25.5,z:25},{x:-25,z:25}];

export const paths:Readonly<Record<PathName,TrailPath>>={
  greenway:makePath('greenway',greenwayLine,false,2),
  coler:makePath('coler',colerLoop,true,1.7),
  square:makePath('square',squareLoop,true,1.4),
};

/** The arc length of the point on a path nearest x,z, and its distance. */
export function nearestOnPath(path:TrailPath,x:number,z:number){
  let best=Infinity,bestS=0;
  const p=path.points;
  for(let i=1;i<p.length;i++){
    const a=p[i-1],b=p[i],dx=b.x-a.x,dz=b.z-a.z,len2=dx*dx+dz*dz||1;
    const t=Math.max(0,Math.min(1,((x-a.x)*dx+(z-a.z)*dz)/len2));
    const d=Math.hypot(x-a.x-t*dx,z-a.z-t*dz);
    if(d<best){best=d;bestS=path.at[i-1]+t*(path.at[i]-path.at[i-1])}
  }
  return {s:bestS,distance:best};
}
