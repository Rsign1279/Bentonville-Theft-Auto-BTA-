import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, ShapeUtils, Vector2,
} from 'three';
import type { Manifest, Resident, Road, XZ } from './BentonvilleStream';
import { mappedParking } from './replicaMappedParkingData';

type Point = XZ;
type Vertex = [x: number, y: number, z: number];
type GroundAt = (x: number, z: number) => number | undefined;
type ClearAt = (x: number, y: number, z: number) => boolean;
type WetAt = (x: number, z: number) => boolean;
type Lot = {
  id: number; kind: typeof mappedParking[number][1]; ring: Point[];
  minX: number; maxX: number; minZ: number; maxZ: number;
};

const viewRange = 620;
const lotBudget = 12;
const pavingBudget = 2600;
const stripeBudget = 210;
const lotProbeBudget = 1500;
const roadInset = .55;
const sampleEdge = 7;
const asphalt = new Color(0x515251);
const gravel = new Color(0x93836e);
const paint = new Color(0xd1c9b4);
const half = (a: Point, b: Point): Point => [(a[0]+b[0])*.5, (a[1]+b[1])*.5];
const span = (a: Point, b: Point) => Math.hypot(a[0]-b[0], a[1]-b[1]);
const lots: Lot[] = mappedParking.map(([id, kind, ring]) => ({
  id, kind, ring, minX:Math.min(...ring.map(point=>point[0])), maxX:Math.max(...ring.map(point=>point[0])),
  minZ:Math.min(...ring.map(point=>point[1])), maxZ:Math.max(...ring.map(point=>point[1])),
}));

function localRoads(lot: Lot, roads: readonly Road[]) {
  return roads.filter(road => {
    const [ax,az]=road.a, [bx,bz]=road.b;
    const padding=road.width*.5+roadInset;
    return Math.max(ax,bx)+padding>lot.minX&&Math.min(ax,bx)-padding<lot.maxX&&
      Math.max(az,bz)+padding>lot.minZ&&Math.min(az,bz)-padding<lot.maxZ;
  });
}

function nearRoad(x:number,z:number, roads: readonly Road[]) {
  return roads.some(({a:[ax,az],b:[bx,bz],width}) => {
    const dx=bx-ax,dz=bz-az,length=dx*dx+dz*dz;
    const t=length>0?Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/length)):0;
    return (x-ax-t*dx)**2+(z-az-t*dz)**2 < (width*.5+roadInset)**2;
  });
}

function triangleCutsRoad(a:Point,b:Point,c:Point,roads:readonly Road[]) {
  // Catch a short centerline bisecting the triangle even if all six edge samples miss it.
  return roads.some(({a:r0,b:r1}) => {
    const cross=(p:Point,q:Point,r:Point)=>(q[0]-p[0])*(r[1]-p[1])-(q[1]-p[1])*(r[0]-p[0]);
    const inside=(r:Point)=>{
      const ab=cross(a,b,r),bc=cross(b,c,r),ca=cross(c,a,r);
      return (ab>0&&bc>0&&ca>0)||(ab<0&&bc<0&&ca<0);
    };
    if(inside(r0)||inside(r1))return true;
    return ([[a,b],[b,c],[c,a]] as const).some(([p,q])=>
      cross(p,q,r0)*cross(p,q,r1)<0&&cross(r0,r1,p)*cross(r0,r1,q)<0);
  });
}

function insideRing([x,z]:Point, ring: readonly Point[]) {
  let inside=false;
  for(let i=0,j=ring.length-1;i<ring.length;j=i++){
    const [ax,az]=ring[i],[bx,bz]=ring[j];
    if((az>z)!==(bz>z)&&x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
  }
  return inside;
}

function lotStrokes(lot: Lot): [Point, Point, Point, Point][] {
  if (lot.kind!=='surface') return [];
  const {ring}=lot;
  let longEdge=0, origin=ring[0], axis:Point=[1,0];
  for(let i=0;i<ring.length;i++){
    const a=ring[i],b=ring[(i+1)%ring.length], length=span(a,b);
    if(length>longEdge){longEdge=length;origin=a;axis=[(b[0]-a[0])/length,(b[1]-a[1])/length];}
  }
  const [dx,dz]=axis;
  const depth=ring.map(([x,z])=>-(x-origin[0])*dz+(z-origin[1])*dx);
  const along=ring.map(([x,z])=>(x-origin[0])*dx+(z-origin[1])*dz);
  const minDepth=Math.min(...depth), maxDepth=Math.max(...depth);
  const minAlong=Math.min(...along), maxAlong=Math.max(...along);
  if(maxDepth-minDepth<10)return [];
  const at=(u:number,v:number):Point=>[origin[0]+u*dx-v*dz,origin[1]+u*dz+v*dx];
  const stripes: [Point,Point,Point,Point][]=[];
  for(let v=minDepth+2;v+4.6<maxDepth-1;v+=14){
    for(let u=minAlong+2;u<maxAlong-2;u+=2.72){
      if(stripes.length>=stripeBudget)return stripes;
      const corners:[Point,Point,Point,Point]=[at(u,v),at(u+.14,v),at(u+.14,v+4.6),at(u,v+4.6)];
      if(corners.every(point=>insideRing(point,ring))&&insideRing(half(corners[0],corners[2]),ring)){
        stripes.push(corners);
      }
    }
  }
  return stripes;
}

export class ReplicaMappedParking {
  readonly root = new Group();
  private readonly material = new MeshStandardMaterial({
    vertexColors:true, roughness:.98, polygonOffset:true, polygonOffsetFactor:-3,polygonOffsetUnits:-3,
  });
  private readonly mesh = new Mesh(new BufferGeometry(), this.material);
  private lastKey = '';
  private lastCandidates = '';

  constructor(private readonly groundAt:GroundAt,private readonly clearAt:ClearAt,private readonly isWet:WetAt,
    private readonly grid?:Pick<Manifest,'origin'|'size'>) {
    this.root.name='OSM surface parking and procedural stall markings';
    this.mesh.visible=false;
    this.mesh.receiveShadow=true;
    this.root.add(this.mesh);
  }

  private resident(lot:Lot, tiles:ReadonlyMap<string,Resident>) {
    if(!this.grid)return true;
    const {origin:[x,z],size}=this.grid;
    for(let i=Math.floor((lot.minX-x)/size);i<=Math.floor((lot.maxX-x)/size);i++){
      for(let j=Math.floor((lot.minZ-z)/size);j<=Math.floor((lot.maxZ-z)/size);j++){
        if(tiles.get(`${i}_${j}`)?.lod==='near')return true;
      }
    }
    return false;
  }

  update(x:number,z:number,tiles:ReadonlyMap<string,Resident>,tileVersion:number,enabled:boolean) {
    this.root.visible=enabled;
    if(!enabled)return;
    const key=`${Math.floor(x/48)}:${Math.floor(z/48)}:${tileVersion}`;
    if(key===this.lastKey)return;
    this.lastKey=key;
    const candidates=lots.map(lot=>({
      lot, distance:Math.hypot(Math.max(0,lot.minX-x,x-lot.maxX),Math.max(0,lot.minZ-z,z-lot.maxZ)),
    })).filter(candidate=>candidate.distance<=viewRange&&this.resident(candidate.lot,tiles))
      .sort((a,b)=>a.distance-b.distance||a.lot.id-b.lot.id).slice(0,lotBudget);
    const stamp=`${tileVersion}:${candidates.map(({lot})=>lot.id).join(',')}`;
    if(stamp===this.lastCandidates)return;
    this.lastCandidates=stamp;
    const roads=new Map<number,Road>();
    for(const tile of tiles.values()){
      if(tile.lod==='near'&&tile.data)for(const road of tile.data.roads)roads.set(road.id,road);
    }
    const near=[...roads.values()];
    const positions:number[]=[],colors:number[]=[];
    let pavingCount=0,stripeCount=0;
    for(const {lot} of candidates){
      if(pavingCount>=pavingBudget)break;
      const prior=pavingCount;
      const surrounding=localRoads(lot,near);
      const tint=lot.kind==='gravel'?gravel:asphalt;
      const cache=new Map<string,Vertex|undefined>();
      let probes=0;
      const sample=([px,pz]:Point) => {
        const sampleKey=`${px.toFixed(3)}:${pz.toFixed(3)}`;
        if(cache.has(sampleKey))return cache.get(sampleKey);
        const y=nearRoad(px,pz,surrounding)||this.isWet(px,pz)?undefined:this.groundAt(px,pz);
        const value:Vertex|undefined=y!==undefined&&this.clearAt(px,y,pz)?[px,y,pz]:undefined;
        cache.set(sampleKey,value);
        return value;
      };
      const append=(a:Vertex,b:Vertex,c:Vertex,color:Color,lift:number) => {
        const upward=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
        if(Math.abs(upward)<1e-5)return false;
        for(const [px,y,pz] of upward>0?[a,b,c]:[a,c,b]){
          const shade=color===paint?1:.96+.10*Math.sin(px*.057)*Math.cos(pz*.041);
          positions.push(px,y+lift,pz);
          colors.push(color.r*shade,color.g*shade,color.b*shade);
        }
        return true;
      };
      const fit=(a:Point,b:Point,c:Point, midpoints: Point[], color:Color,lift:number) => {
        const va=sample(a),vb=sample(b),vc=sample(c);
        if(!va||!vb||!vc||triangleCutsRoad(a,b,c,surrounding))return false;
        for(const [i,mid] of midpoints.entries()){
          const vm=sample(mid),ends=[[va,vb],[vb,vc],[vc,va]][i];
          if(!vm||Math.abs(vm[1]-(ends[0][1]+ends[1][1])*.5)>.29)return false;
        }
        if(Math.max(va[1],vb[1],vc[1])-Math.min(va[1],vb[1],vc[1])>1.25)return false;
        return append(va,vb,vc,color,lift);
      };
      const subdivide=(a:Point,b:Point,c:Point)=>{
        if(pavingCount>=pavingBudget||probes>=lotProbeBudget)return;
        const ab=span(a,b),bc=span(b,c),ca=span(c,a);
        const longest=Math.max(ab,bc,ca);
        if(longest>sampleEdge){
          if(ab===longest){const m=half(a,b);subdivide(a,m,c);subdivide(m,b,c);}
          else if(bc===longest){const m=half(b,c);subdivide(a,b,m);subdivide(a,m,c);}
          else {const m=half(c,a);subdivide(a,b,m);subdivide(m,b,c);}
          return;
        }
        probes++;
        if(fit(a,b,c,[half(a,b),half(b,c),half(c,a)],tint,.045))pavingCount++;
      };
      const ring=lot.ring;
      for(const [a,b,c] of ShapeUtils.triangulateShape(ring.map(([px,pz])=>new Vector2(px,pz)),[])){
        subdivide(ring[a],ring[b],ring[c]);
      }
      if(pavingCount===prior)continue;
      for(const [a,b,c,d] of lotStrokes(lot)){
        if(stripeCount>=stripeBudget)break;
        if(fit(a,b,c,[half(a,b),half(b,c),half(c,a)],paint,.064))stripeCount++;
        if(fit(a,c,d,[half(a,c),half(c,d),half(d,a)],paint,.064))stripeCount++;
      }
    }
    this.mesh.geometry.dispose();
    const geometry = new BufferGeometry();
    this.mesh.geometry=geometry;
    this.mesh.visible=positions.length>0;
    if(!this.mesh.visible)return;
    geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
    geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
  }

  dispose(){
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.root.removeFromParent();
  }
}
