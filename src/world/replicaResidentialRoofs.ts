import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Door } from './BentonvilleStream';

export type ReplicaRoofCollision = { points: Float32Array; faces: Uint32Array };

type Point = { x:number; z:number };
type RoofFace = [number,number,number];
type Edge = [number,number];
type Footprint = { vertices:Vector3[]; faces:RoofFace[]; edges:Edge[]; x0:number; x1:number; z0:number; z1:number; base:number };
type RoofSource = Mesh;
type PointAlong = Point & { across:number };

const maxRoofs=144;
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

/** The closed roof overlays stay within the surveyed building perimeter. Only
 * plain residential shells with a matching mapped entrance receive a cap. */
export function residentialRoofs(scene:Group,source:readonly RoofSource[],doors:readonly Door[],material:MeshStandardMaterial,detailed=false):ReplicaRoofCollision|undefined{
  if(!source.length||!doors.some(door=>door.kind==='home'))return;
  const sites=attachHomes(readFootprints(source),doors);
  const roofs=new RoofGeometry();
  const available=sites.slice(0,maxRoofs);
  const rebuilt:{site:Footprint;door:Door}[]=[];
  for(const {site,door} of available){
    const before=roofs.faces.length;
    addRoof(roofs,site,door);
    if(roofs.faces.length>before)rebuilt.push({site,door});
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
  return {points,faces};
}
