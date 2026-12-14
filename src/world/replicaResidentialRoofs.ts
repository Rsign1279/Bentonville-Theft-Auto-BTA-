import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Door } from './BentonvilleStream';
import { ResidentialFronts, homeStyles, type HomeEdge } from './replicaResidentialFronts';

export type ReplicaRoofCollision = { points: Float32Array; faces: Uint32Array };

type Point = { x:number; z:number };
type RoofFace = [number,number,number];
type Edge = [number,number];
type Footprint = { vertices:Vector3[]; faces:RoofFace[]; edges:Edge[]; x0:number; x1:number; z0:number; z1:number; base:number };
type RoofSource = Mesh;
type PointAlong = Point & { across:number };

const maxRoofs=144;
const maxDetailedRoofs=176;
const earthRoofs = [0x454a4d,0x756155,0x585652,0x697479,0x4f5252,0x6d6154,0x6f7375];
const gableColors = [0xb9b4a8,0xd2c5a4,0x9eabac,0xc6cbbf,0x9b8273,0x8a9299,0xb49b78];
const clamp=(x:number,min:number,max:number)=>Math.max(min,Math.min(max,x));

function unionFind(count:number) {
  const parents=Int32Array.from({length:count},(_,i)=>i);
  const root=(i:number)=>{
    while(parents[i]!==i){parents[i]=parents[parents[i]];i=parents[i];}
    return i;
  };
  return {root,merge:(a:number,b:number)=>{parents[root(b)]=root(a);}};
}

function signedArea(a:Point,b:Point,c:Point) {
  return (b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
}

function readFootprints(sources:readonly RoofSource[]) {
  const sites:Footprint[]=[];
  for(const source of sources) {
    const positions=source.geometry.getAttribute('position');
    const index=source.geometry.index;
    if(!positions||!index)continue;
    const {root,merge}=unionFind(positions.count);
    const point=new Vector3();
    const vertices:Vector3[]=[];
    const unique=new Int32Array(positions.count).fill(-1);
    const coincident=new Map<string,number>();
    const vertex=(raw:number)=>{
      if(unique[raw]>=0)return unique[raw];
      point.fromBufferAttribute(positions,raw).applyMatrix4(source.matrixWorld);
      const key=`${Math.round(point.x*500)}:${Math.round(point.y*500)}:${Math.round(point.z*500)}`;
      let id=coincident.get(key);
      if(id===undefined){id=vertices.length;vertices.push(point.clone());coincident.set(key,id);}
      return unique[raw]=id;
    };
    const faces:RoofFace[]=[];
    for(let i=0;i<index.count;i+=3){
      const a=vertex(index.getX(i)),b=vertex(index.getX(i+1)),c=vertex(index.getX(i+2));
      const area=signedArea(vertices[a],vertices[b],vertices[c]);
      if(Math.abs(area)<.00005)continue;
      // Orient roof polygons to face upward, keeping consistent exterior edges.
      faces.push(area<0?[a,b,c]:[a,c,b]);
      merge(a,b);merge(a,c);
    }
    const parts=new Map<number,RoofFace[]>();
    for(const face of faces) {
      const key=root(face[0]);
      const part=parts.get(key);
      if(part)part.push(face);
      else parts.set(key,[face]);
    }
    for(const part of parts.values()){
      if(part.length>64)continue;
      let x0=Infinity,x1=-Infinity,z0=Infinity,z1=-Infinity,y0=Infinity,y1=-Infinity,area=0;
      const edgeUses=new Map<string,Edge|null>();
      for(const [a,b,c] of part){
        area+=Math.abs(signedArea(vertices[a],vertices[b],vertices[c]))*.5;
        for(const id of [a,b,c]){
          const {x,y,z}=vertices[id];
          x0=Math.min(x0,x);x1=Math.max(x1,x);z0=Math.min(z0,z);z1=Math.max(z1,z);y0=Math.min(y0,y);y1=Math.max(y1,y);
        }
        for(const [a1,b1] of [[a,b],[b,c],[c,a]]){
          const key=a1<b1?`${a1}:${b1}`:`${b1}:${a1}`;
          edgeUses.set(key,edgeUses.has(key)?null:[a1,b1]);
        }
      }
      if(area<36||area>320||x1-x0<4.4||z1-z0<4.4||x1-x0>28||z1-z0>28||y1-y0>.62)continue;
      const edges=[...edgeUses.values()].filter(edge=>edge!==null);
      if(edges.length<4||edges.length>28)continue;
      sites.push({vertices,faces:part,edges,x0,x1,z0,z1,base:y1});
    }
  }
  return sites;
}

function contains(site:Footprint,p:Point){
  return p.x>=site.x0&&p.x<=site.x1&&p.z>=site.z0&&p.z<=site.z1&&site.faces.some(([a,b,c])=>{
    const va=site.vertices[a],vb=site.vertices[b],vc=site.vertices[c];
    return signedArea(va,vb,p)<.01&&signedArea(vb,vc,p)<.01&&signedArea(vc,va,p)<.01;
  });
}

function attachHomes(sites:Footprint[],doors:readonly Door[]){
  const roots=new Map<string,Footprint[]>();
  const cell=32;
  for(const site of sites){
    for(let x=Math.floor(site.x0/cell);x<=Math.floor(site.x1/cell);x++){
      for(let z=Math.floor(site.z0/cell);z<=Math.floor(site.z1/cell);z++){
        const key=`${x}:${z}`,local=roots.get(key);
        if(local)local.push(site);
        else roots.set(key,[site]);
      }
    }
  }
  const occupied=new Set<Footprint>();
  const knownHomes:{site:Footprint;door:Door}[]=[];
  for(const door of doors){
    if(door.kind!=='home'||door.name)continue;
    const p={x:door.point[0]-door.normal[0]*.65,z:door.point[2]-door.normal[1]*.65};
    const local=roots.get(`${Math.floor(p.x/cell)}:${Math.floor(p.z/cell)}`);
    const site=local?.find(site=>!occupied.has(site)&&site.base-door.point[1]>2.15&&site.base-door.point[1]<7.2&&contains(site,p));
    if(!site)continue;
    knownHomes.push({site,door});
    occupied.add(site);
  }
  return knownHomes;
}

class RoofGeometry {
  positions:number[]=[];
  faces:number[]=[];
  colors:number[]=[];
  uv:number[]=[];
  constructor(readonly color=new Color()){}
  private append(points:readonly Vector3[],coord:(p:Vector3)=>readonly [number,number]){
    const start=this.positions.length/3;
    for(const p of points) {
      this.positions.push(p.x,p.y,p.z);
      this.uv.push(...coord(p));
      this.colors.push(this.color.r,this.color.g,this.color.b);
    }
    for(let i=2;i<points.length;i++)this.faces.push(start,start+i-1,start+i);
  }
  roofPolygon(points:readonly Vector3[],along:Point){
    const rising=1.11;
    this.append(points,p=>[(p.x*along.x+p.z*along.z)/3.3,(p.z*along.x-p.x*along.z)*rising/2.45]);
  }
  portal(points:readonly Vector3[],tangent:Point){
    this.append(points,p=>[(p.x*tangent.x+p.z*tangent.z)*.84,p.y*.64]);
  }
  fascia(points:readonly Vector3[],along:Point){
    // Fascias use a solid gutter/soffit portion of the same texture repeat.
    this.append(points,p=>[(p.x*along.x+p.z*along.z)/2.2,.04+(p.y%2)*.04]);
  }
}

function addRoof(builder:RoofGeometry,site:Footprint,door:Door){
  let longest=0,along:Point={x:1,z:0};
  const seed=(Math.imul(41,door.id)+31)>>>0;
  for(const [a,b] of site.edges){
    const dx=site.vertices[b].x-site.vertices[a].x,dz=site.vertices[b].z-site.vertices[a].z;
    const length=Math.hypot(dx,dz);
    if(length>longest){longest=length;along={x:dx/length,z:dz/length};}
  }
  if(longest<2)return;
  const axis=(p:Point)=>p.z*along.x-p.x*along.z;
  let min=Infinity,max=-Infinity;
  for(const [a,b] of site.edges)for(const id of [a,b]){
    const value=axis(site.vertices[id]);
    min=Math.min(min,value);max=Math.max(max,value);
  }
  const width=max-min;
  if(width<4.4||width>19)return;
  const peak=(min+max)*.5+(seed%3-1)*width*.045;
  const pitch=[.30,.35,.43,.48][seed%4];
  const elevation=site.base+.039;
  const fall=(p:Point)=>elevation+clamp(width/2-Math.abs(axis(p)-peak),0,width/2)*pitch;
  const build=(p:Point)=>new Vector3(p.x,fall(p),p.z);
  const sample=(id:number):PointAlong=>{
    const {x,z}=site.vertices[id];
    return {x,z,across:axis({x,z})-peak};
  };
  const intersect=(a:PointAlong,b:PointAlong):PointAlong=>{
    const t=a.across/(a.across-b.across);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,across:0};
  };

  builder.color.set(earthRoofs[seed%earthRoofs.length]);
  for(const face of site.faces){
    const triangle=face.map(sample);
    for(const sign of [-1,1]) {
      const polygon:PointAlong[]=[];
      for(let i=0;i<3;i++){
        const a=triangle[i],b=triangle[(i+1)%3];
        if(a.across*sign>=0)polygon.push(a);
        if(a.across*b.across<0)polygon.push(intersect(a,b));
      }
      if(polygon.length>=3&&Math.abs(signedArea(polygon[0],polygon[1],polygon[2]))>1e-5)
        builder.roofPolygon(polygon.map(build),along);
    }
  }
  builder.color.set(gableColors[seed%gableColors.length]);
  const gable=(a:Point,b:Point)=>{
    const topA=build(a),topB=build(b),baseA=new Vector3(a.x,elevation-.10,a.z),baseB=new Vector3(b.x,elevation-.10,b.z);
    builder.fascia([topA,baseA,baseB,topB],along);
  };
  for(const [a,b] of site.edges){
    const first=sample(a),second=sample(b);
    if(first.across*second.across<0) {
      const ridge=intersect(first,second);
      gable(first,ridge);gable(ridge,second);
    }else gable(first,second);
  }
}

function rectangularRoof(builder:RoofGeometry,site:Footprint,door:Door,sites:readonly Footprint[]){
  if(site.faces.length!==2||site.edges.length!==4)return false;
  let long=site.edges[0];
  for(const edge of site.edges){
    if(site.vertices[edge[0]].distanceToSquared(site.vertices[edge[1]])>
       site.vertices[long[0]].distanceToSquared(site.vertices[long[1]]))long=edge;
  }
  const first=site.vertices[long[0]],last=site.vertices[long[1]];
  const length=Math.hypot(last.x-first.x,last.z-first.z);
  const along={x:(last.x-first.x)/length,z:(last.z-first.z)/length};
  const across={x:-along.z,z:along.x};
  const footprint=site.edges.map(([id])=>{
    const point=site.vertices[id];
    return {u:(point.x-first.x)*along.x+(point.z-first.z)*along.z,
      v:(point.x-first.x)*across.x+(point.z-first.z)*across.z};
  });
  const u0=Math.min(...footprint.map(point=>point.u)),u1=Math.max(...footprint.map(point=>point.u));
  const v0=Math.min(...footprint.map(point=>point.v)),v1=Math.max(...footprint.map(point=>point.v));
  const span=v1-v0;
  const area=site.faces.reduce((sum,[a,b,c])=>sum+Math.abs(signedArea(site.vertices[a],site.vertices[b],site.vertices[c]))*.5,0);
  if(span<4.35||span>17||area<.93*(u1-u0)*span||
    footprint.some(({u,v})=>Math.min(u-u0,u1-u)>.66||Math.min(v-v0,v1-v)>.66))return false;
  const room=sites.every(other=>other===site||Math.abs(other.base-site.base)>3||
    other.x1<site.x0-.7||other.x0>site.x1+.7||other.z1<site.z0-.7||other.z0>site.z1+.7);
  const style=homeStyles[door.id%homeStyles.length];
  const overhang=room?style.eave:.02;
  const low=site.base+.02;
  const high=low+Math.min(3.7,span*style.pitch*.5);
  const mid=(v0+v1)*.5;
  const hip=Math.min((u1-u0)*.39,span*style.hip);
  const at=(u:number,y:number,v:number)=>new Vector3(first.x+u*along.x+v*across.x,y,first.z+u*along.z+v*across.z);
  const a=at(u0-overhang,low,v0-overhang),b=at(u0-overhang,low,v1+overhang);
  const c=at(u1+overhang,low,v1+overhang),d=at(u1+overhang,low,v0-overhang);
  const ridgeA=at(u0+hip-(hip?0:overhang),high,mid),ridgeB=at(u1-hip+(hip?0:overhang),high,mid);
  const gambrel=style.cladding==='banded'&&span>=5.4;
  const breakLeft=v0+span*.21,breakRight=v1-span*.21;
  const breakY=low+(high-low)*.62;
  const breakA=at(u0-overhang,breakY,breakLeft),breakB=at(u0-overhang,breakY,breakRight);
  const breakC=at(u1+overhang,breakY,breakRight),breakD=at(u1+overhang,breakY,breakLeft);
  builder.color.set(style.roof);
  builder.roofPolygon(gambrel?[a,breakA,breakD,d]:[a,ridgeA,ridgeB,d],along);
  if(gambrel){
    builder.color.multiplyScalar(1.12);
    builder.roofPolygon([breakA,ridgeA,ridgeB,breakD],along);
  }
  builder.color.set(style.roof).multiplyScalar(.86);
  builder.roofPolygon(gambrel?[b,c,breakC,breakB]:[b,c,ridgeB,ridgeA],along);
  if(gambrel){
    builder.color.multiplyScalar(1.12);
    builder.roofPolygon([breakB,breakC,ridgeB,ridgeA],along);
  }
  if(hip){
    builder.color.set(style.roof).multiplyScalar(.94);
    builder.roofPolygon([a,b,ridgeA],along);
    builder.color.multiplyScalar(.92);
    builder.roofPolygon([d,ridgeB,c],along);
  }else{
    // The gable ends sit on the wall line, behind the rake trim.
    const p=at(u0,low,v0),q=at(u0,low,v1),r=at(u1,low,v0),s=at(u1,low,v1);
    builder.color.set(style.wall);
    builder.fascia(gambrel?[p,q,at(u0,breakY,breakRight),at(u0,high-.035,mid),at(u0,breakY,breakLeft)]:
      [p,q,at(u0,high-.035,mid)],along);
    builder.fascia(gambrel?[r,at(u1,breakY,breakLeft),at(u1,high-.035,mid),at(u1,breakY,breakRight),s]:
      [r,at(u1,high-.035,mid),s],along);
  }
  const strip=(from:Vector3,to:Vector3)=>{
    const below=(p:Vector3)=>p.clone().add(new Vector3(0,-.15,0));
    builder.color.set(style.trim).multiplyScalar(.84);
    builder.fascia([from,to,below(to),below(from)],along);
  };
  strip(a,d);strip(c,b);
  if(gambrel){
    strip(b,breakB);strip(breakB,ridgeA);strip(ridgeA,breakA);strip(breakA,a);
    strip(d,breakD);strip(breakD,ridgeB);strip(ridgeB,breakC);strip(breakC,c);
  }else if(hip){strip(b,a);strip(d,c);}
  else{strip(b,ridgeA);strip(ridgeA,a);strip(d,ridgeB);strip(ridgeB,c);}
  if(overhang>.05){
    builder.color.set(style.trim).multiplyScalar(.64);
    builder.fascia([a,d,at(u1,low-.11,v0),at(u0,low-.11,v0)],along);
    builder.fascia([c,b,at(u0,low-.11,v1),at(u1,low-.11,v1)],along);
  }
  return true;
}

function exteriorEdges(site:Footprint):HomeEdge[]{
  return site.edges.map(([a,b])=>({a:site.vertices[a],b:site.vertices[b]}));
}

function addPorchCover(builder:RoofGeometry,site:Footprint,door:Door,sites:readonly Footprint[]){
  const [x,y,z]=door.point;
  const [nx,nz]=door.normal;
  const tangent={x:-nz,z:nx};
  const style=homeStyles[door.id%homeStyles.length];
  if(site.base-y<2.84||style.hip>0&&door.id%3===0)return;
  const half=Math.max(1.18,door.width*.65);
  const width=half+.13;
  const outward=.85;
  const at=(t:number,v:number,d:number)=>new Vector3(x+t*tangent.x+d*nx,y+v,z+t*tangent.z+d*nz);
  const attaches=(side:number)=>contains(site,at(side,0,-.28))&&!contains(site,at(side,0,.14));
  if(!attaches(-width)||!attaches(width))return;
  const pads=[at(-width,0,outward),at(width,0,outward),at(0,0,outward)];
  if(sites.some(other=>other!==site&&Math.abs(other.base-site.base)<4&&pads.some(p=>contains(other,p))))return;
  const upperLeft=at(-width,2.69,-.06),upperRight=at(width,2.69,-.06);
  const lowerLeft=at(-width,2.44,outward),lowerRight=at(width,2.44,outward);
  builder.color.set(style.roof);
  if(style.cover==='gable'){
    const frontRidge=at(0,Math.min(2.88,site.base-y-.07),outward);
    const rearRidge=at(0,Math.min(3.06,site.base-y-.03),-.06);
    builder.roofPolygon([at(-width,2.51,-.06),rearRidge,frontRidge,lowerLeft],tangent);
    builder.color.multiplyScalar(.85);
    builder.roofPolygon([rearRidge,at(width,2.51,-.06),lowerRight,frontRidge],tangent);
    builder.color.set(style.trim).multiplyScalar(.91);
    builder.fascia([lowerLeft,frontRidge,lowerRight],tangent);
  }else if(style.cover==='hip'){
    const backLeft=at(-width+.34,2.69,-.06),backRight=at(width-.34,2.69,-.06);
    builder.roofPolygon([backLeft,backRight,lowerRight,lowerLeft],tangent);
    builder.color.multiplyScalar(.84);
    builder.roofPolygon([upperLeft.clone().setY(y+2.50),backLeft,lowerLeft],tangent);
    builder.roofPolygon([backRight,upperRight.clone().setY(y+2.50),lowerRight],tangent);
  }else builder.roofPolygon([upperLeft,upperRight,lowerRight,lowerLeft],tangent);
  builder.color.set(style.trim);
  builder.fascia([lowerLeft,lowerRight,at(width,2.30,outward),at(-width,2.30,outward)],tangent);
  builder.color.multiplyScalar(.78);
  const rearSoffit=style.cover==='shed'?2.57:2.39;
  builder.fascia([at(-width,rearSoffit,-.06),at(-width,2.30,outward),at(width,2.30,outward),at(width,rearSoffit,-.06)],tangent);
  const corners=(center:number,elevation:number,halfWidth:number)=>[
    at(center-halfWidth,elevation,.715-halfWidth),at(center+halfWidth,elevation,.715-halfWidth),
    at(center+halfWidth,elevation,.715+halfWidth),at(center-halfWidth,elevation,.715+halfWidth)];
  const support=(center:number,bottom:number,top:number,foot:number,head:number)=>{
    const a=corners(center,bottom,foot),b=corners(center,top,head);
    for(let i=0;i<4;i++){
      const next=(i+1)%4;
      builder.fascia([a[i],a[next],b[next],b[i]],tangent);
    }
  };
  for(const side of [-1,1]){
    const center=side*half;
    if(style.cover==='gable'){
      builder.color.set(0x847769);
      support(center,.012,.49,.124,.124);
      builder.color.set(style.trim);
      support(center,.49,2.43,.091,.056);
    }else{
      builder.color.set(style.trim);
      support(center,.012,2.43,.052,.052);
    }
  }
}

function addEntryTrim(builder:RoofGeometry,site:Footprint,door:Door){
  const [x,y,z]=door.point;
  const [nx,nz]=door.normal;
  const tangent={x:-nz,z:nx};
  // Keep every decorative pane tight to the source facade. The tracked
  // portal and its walkable approach remain the only actual passage.
  const pane=(left:number,right:number,bottom:number,top:number,offset:number,color:number)=>{
    builder.color.set(color);
    builder.portal([[left,bottom],[left,top],[right,top],[right,bottom]].map(([u,v])=>
      new Vector3(x+tangent.x*u+nx*offset,y+v,z+tangent.z*u+nz*offset)),tangent);
  };
  const half=clamp(door.width*.5,.46,.76);
  const palette=[0x6c3331,0x304d42,0x304255,0x43423c,0x694a35,0x77715f];
  const wood=palette[door.id%palette.length];
  const trim=[0xd9d0b9,0xd1d5cc,0x9c8e78,0x968f80][door.id%4];
  pane(-half-.085,half+.085,.017,2.21,.028,trim);
  pane(-half+.02,half-.02,.037,2.12,.033,wood);
  if(door.id%4!==1){
    pane(-half*.67,half*.67,1.31,1.93,.040,0x314751);
    pane(-.019,.019,1.31,1.93,.043,trim);
  }
  pane(half-.19,half-.115,.99,1.055,.049,0xa49067);
  pane(-half-.10,half+.10,2.21,2.3,.043,trim);
  if(site.base-y>2.75&&door.id%3!==0){
    const fascia = door.id%4===2?0x526266:0x544c3f;
    const hoodWidth=half+.24;
    const frontAt=(u:number,v:number,d:number)=>new Vector3(x+tangent.x*u+nx*d,y+v,z+tangent.z*u+nz*d);
    builder.color.set(fascia);
    builder.portal([frontAt(-hoodWidth,2.38,.025),frontAt(-hoodWidth,2.32,.28),
      frontAt(hoodWidth,2.32,.28),frontAt(hoodWidth,2.38,.025)],tangent);
    pane(-hoodWidth,hoodWidth,2.29,2.32,.28,fascia);
  }

  const sign=door.id%2?1:-1;
  const center=sign*(half+2.25);
  const a=center-1.23,b=center+1.23;
  const testPoint=(u:number)=>({x:x+tangent.x*u-nx*.13,z:z+tangent.z*u-nz*.13});
  if(door.id%4!==0||!contains(site,testPoint(a))||!contains(site,testPoint(b)))return;
  // Give wide houses a recessed-looking sectional garage front only where
  // both jambs can be mapped back onto the same exterior wall.
  const border=(u:number)=>({x:x+tangent.x*u+nx*.14,z:z+tangent.z*u+nz*.14});
  if(contains(site,border(a))||contains(site,border(b)))return;
  pane(a-.04,b+.04,.038,2.19,.030,trim);
  pane(a,b,.048,2.12,.035,0x646660);
  const finish=[0xa9a094,0xd7d1be,0x8a8e87][door.id%3];
  for(let i=0;i<4;i++){
    const bottom=.064+i*.508;
    pane(a+.068,b-.068,bottom,bottom+.491,.043,finish);
  }
  if(door.id%3===0)for(let i=1;i<4;i++){
    const u=a+(b-a)*i/4;
    pane(u-.14,u+.14,1.68,1.90,.049,0x40575e);
  }
}

/** Fit roof caps to surveyed residential shells with mapped entrances. Rich
 * eaves and porch parts share the tile collision mesh with their roof. */
export function residentialRoofs(scene:Group,source:readonly RoofSource[],doors:readonly Door[],material:MeshStandardMaterial,detailed=false):ReplicaRoofCollision|undefined{
  if(!source.length||!doors.some(door=>door.kind==='home'))return;
  const footprints=readFootprints(source);
  const sites=attachHomes(footprints,doors);
  const roofs=new RoofGeometry();
  const fronts=detailed?new ResidentialFronts():undefined;
  const available=sites.slice(0,detailed?maxDetailedRoofs:maxRoofs);
  const rebuilt:{site:Footprint;door:Door}[]=[];
  for(const {site,door} of available){
    const before=roofs.faces.length;
    if(!detailed||!rectangularRoof(roofs,site,door,footprints))addRoof(roofs,site,door);
    if(fronts&&roofs.faces.length>before){
      if(fronts.home(exteriorEdges(site),site.base,door))addPorchCover(roofs,site,door,footprints);
      else rebuilt.push({site,door});
    }
  }
  if(!roofs.faces.length)return;
  const points=new Float32Array(roofs.positions);
  const faces=new Uint32Array(roofs.faces);
  if(detailed){
    for(const {site,door} of rebuilt)addEntryTrim(roofs,site,door);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(roofs.positions,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(roofs.uv,2));
  geometry.setAttribute('color',new Float32BufferAttribute(roofs.colors,3));
  // Collision remains in world coordinates. Render positions go into tile space.
  geometry.setIndex(roofs.faces);
  geometry.computeVertexNormals();
  geometry.applyMatrix4(scene.matrixWorld.clone().invert());
  geometry.computeBoundingSphere();
  const batch=new Mesh(geometry,material);
  batch.name='Residential roof pitches and gables';
  batch.userData.group='buildings';
  batch.castShadow=batch.receiveShadow=true;
  scene.add(batch);
  fronts?.mount(scene);
  return {points,faces};
}
