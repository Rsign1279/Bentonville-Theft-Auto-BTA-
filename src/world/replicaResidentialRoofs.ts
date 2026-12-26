import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3 } from 'three';
import type { Door } from './BentonvilleStream';
import { ResidentialFronts, homeStyle, residentialGarage, type HomeEdge } from './replicaResidentialFronts';

export type ReplicaRoofCollision = { points: Float32Array; faces: Uint32Array };

type Point = { x:number; z:number };
type RoofFace = [number,number,number];
type Edge = [number,number];
type Footprint = { vertices:Vector3[]; faces:RoofFace[]; edges:Edge[]; x0:number; x1:number; z0:number; z1:number; base:number };
type RoofSource = Mesh;
type PointAlong = Point & { across:number };

const maxRoofs=144;
const maxDetailedRoofs=176;
const earthRoofs = [0x454a4d,0x8a6a58,0x6e6a64,0x6f8088,0x5b6a5a,0x9a7d62,0x7f8588,0x4d2f2a,0x37424b];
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

  course(low:readonly Vector3[],high:readonly Vector3[],along:Point,cover=false){
    for(let i=0;i<low.length;i++){
      const next=(i+1)%low.length;
      this.fascia([low[i],low[next],high[next],high[i]],along);
    }
    if(cover)this.fascia(high,along);
  }

  mesh(scene:Group,material:MeshStandardMaterial,name:string){
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uv,2));
    geometry.setAttribute('color',new Float32BufferAttribute(this.colors,3));
    geometry.setIndex(this.faces);
    geometry.computeVertexNormals();
    geometry.applyMatrix4(scene.matrixWorld.clone().invert());
    geometry.computeBoundingSphere();
    const mesh=new Mesh(geometry,material);
    mesh.name=name;
    mesh.userData.group='buildings';
    mesh.castShadow=mesh.receiveShadow=true;
    return mesh;
  }
}

function addRoof(builder:RoofGeometry,site:Footprint,door:Door,detailed:boolean){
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
  const style=detailed?homeStyle(door):undefined;
  const design=style?.roofForm;
  const peak=(min+max)*.5+(design==='saltbox'?.17:(seed%3-1)*.045)*width;
  const pitch=[.30,.35,.43,.48][seed%4];
  const elevation=site.base+.039;
  const fall=(p:Point)=>{
    const at=axis(p);
    if(!style||!design)return elevation+clamp(width/2-Math.abs(at-peak),0,width/2)*pitch;
    const rise=at<peak?(at-min)/(peak-min):(max-at)/(max-peak);
    return elevation+Math.min(3.7,width*.5*style.pitch)*clamp(rise,0,1);
  };
  const build=(p:Point)=>new Vector3(p.x,fall(p),p.z);
  const sample=(id:number):PointAlong=>{
    const {x,z}=site.vertices[id];
    return {x,z,across:axis({x,z})-peak};
  };
  const intersect=(a:PointAlong,b:PointAlong):PointAlong=>{
    const t=a.across/(a.across-b.across);
    return {x:a.x+(b.x-a.x)*t,z:a.z+(b.z-a.z)*t,across:0};
  };

  builder.color.set(design&&style?style.roof:earthRoofs[seed%earthRoofs.length]);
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
  builder.color.set(design&&style?style.wall:gableColors[seed%gableColors.length]);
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

function rectangularRoof(builder:RoofGeometry,trim:RoofGeometry,site:Footprint,door:Door,sites:readonly Footprint[]){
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
  const style=homeStyle(door);
  const roofProfile=style.roofProfile??style;
  const overhang=room?roofProfile.eave:.02;
  const low=site.base+.02;
  const high=low+Math.min(3.7,span*roofProfile.pitch*.5);
  const mid=(v0+v1)*.5+(style.roofForm==='saltbox'?span*.17:0);
  const hipRatio=style.roofForm?style.roofForm==='hip'?(style.roofProfile?.hip??.34):0:roofProfile.hip;
  const hip=Math.min((u1-u0)*.39,span*hipRatio);
  const at=(u:number,y:number,v:number)=>new Vector3(first.x+u*along.x+v*across.x,y,first.z+u*along.z+v*across.z);
  const a=at(u0-overhang,low,v0-overhang),b=at(u0-overhang,low,v1+overhang);
  const c=at(u1+overhang,low,v1+overhang),d=at(u1+overhang,low,v0-overhang);
  const ridgeA=at(u0+hip-(hip?0:overhang),high,mid),ridgeB=at(u1-hip+(hip?0:overhang),high,mid);
  const gambrel=(style.roofForm==='gambrel'||(!style.roofForm&&style.cladding==='banded'))&&span>=5.4;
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
  builder.color.set(style.roof).multiplyScalar(.74);
  builder.roofPolygon(gambrel?[b,c,breakC,breakB]:[b,c,ridgeB,ridgeA],along);
  if(gambrel){
    builder.color.multiplyScalar(1.12);
    builder.roofPolygon([breakB,breakC,ridgeB,ridgeA],along);
  }
  if(hip){
    builder.color.set(style.roof).multiplyScalar(.88);
    builder.roofPolygon([a,b,ridgeA],along);
    builder.color.multiplyScalar(.84);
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
  // Ridge cap: a pale line along the crest reads as a real ridge from the air.
  if(!gambrel&&u1-u0-2*hip>3.2){
    builder.color.set(style.roof).multiplyScalar(1.38);
    const rise=new Vector3(0,.07,0);
    const r0=ridgeA.clone().add(rise),r1=ridgeB.clone().add(rise);
    const k=at(0,0,.17).sub(at(0,0,0));
    builder.roofPolygon([r0.clone().sub(k),r0.clone().add(k),r1.clone().add(k),r1.clone().sub(k)],along);
  }
  // Gabled dormer on the long front slope of larger plain-roofed homes.
  if(!gambrel&&span>=7&&u1-u0-2*hip>6.4&&(door.id%3===0)){
    const slope=(high-low)/(v1+overhang-mid);
    const yAt=(v:number)=>low+slope*(v1+overhang-v);
    const uc=(u0+u1)*.5+((door.id%2)?-1:1)*(u1-u0)*.14,hw=.78;
    const vf=v1-span*.08,top=yAt(vf)+.98,ridgeY=top+.5;
    const vCheek=v1+overhang-(top-low)/slope,vRidge=v1+overhang-(ridgeY-low)/slope;
    if(ridgeY<high-.25){
    builder.color.set(style.trim);
    builder.fascia([at(uc-hw,yAt(vf),vf),at(uc+hw,yAt(vf),vf),at(uc+hw,top,vf),at(uc-hw,top,vf)],along);
    builder.color.set(style.wall);
    builder.fascia([at(uc-hw,top,vf),at(uc+hw,top,vf),at(uc,ridgeY,vf)],along);
    builder.color.set(style.wall).multiplyScalar(.82);
    builder.fascia([at(uc-hw,yAt(vf),vf),at(uc-hw,top,vf),at(uc-hw,top,vCheek)],along);
    builder.fascia([at(uc+hw,top,vCheek),at(uc+hw,top,vf),at(uc+hw,yAt(vf),vf)],along);
    builder.color.set(style.roof).multiplyScalar(.92);
    const e=.16;
    builder.roofPolygon([at(uc-hw-e,top-.05,vf+e),at(uc,ridgeY+.05,vf+e),at(uc,ridgeY+.05,vRidge),at(uc-hw-e,top-.05,vCheek)],along);
    builder.color.multiplyScalar(.78);
    builder.roofPolygon([at(uc,ridgeY+.05,vf+e),at(uc+hw+e,top-.05,vf+e),at(uc+hw+e,top-.05,vCheek),at(uc,ridgeY+.05,vRidge)],along);
    builder.color.set(0x2b3a44);
    builder.portal([at(uc-.4,yAt(vf)+.24,vf+.02),at(uc-.4,top-.2,vf+.02),at(uc+.4,top-.2,vf+.02),at(uc+.4,yAt(vf)+.24,vf+.02)],along);
    }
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
    // The half-round gutter silhouette has a dark trough and a narrower
    // rolled lip. It follows the actual eaves on both sides of the house.
    function gutter(from:Vector3,to:Vector3,out:Point){
      const edge=(point:Vector3,distance:number,drop:number)=>point.clone().add(new Vector3(out.x*distance,-drop,out.z*distance));
      trim.color.set(style.trim).multiplyScalar(.61);
      trim.fascia([edge(from,.005,.044),edge(to,.005,.044),edge(to,.065,.123),edge(from,.065,.123)],along);
      trim.color.set(style.trim).multiplyScalar(.91);
      trim.fascia([edge(from,.065,.123),edge(to,.065,.123),edge(to,.105,.058),edge(from,.105,.058)],along);
      trim.color.set(style.trim);
      trim.fascia([edge(from,.105,.058),edge(to,.105,.058),edge(to,.086,.036),edge(from,.086,.036)],along);
      const corner=from.clone().lerp(to,.048).add(new Vector3(out.x*.045,0,out.z*.045));
      const wallHeight=low-door.point[1];
      if(wallHeight<2.65)return;
      const wallLine=corner.clone().add(new Vector3(-out.x*(overhang-.038),0,-out.z*(overhang-.038)));
      const arrow=(position:Vector3,y:number)=>{
        const u=(position.x-first.x)*along.x+(position.z-first.z)*along.z;
        const v=(position.x-first.x)*across.x+(position.z-first.z)*across.z;
        return [at(u-.031,y,v-.031),at(u-.031,y,v+.031),at(u+.031,y,v+.031),at(u+.031,y,v-.031)];
      };
      trim.color.set(style.trim).multiplyScalar(.77);
      trim.course(arrow(wallLine,low-.56),arrow(corner,low-.12),along);
      trim.course(arrow(wallLine,door.point[1]+.27),arrow(wallLine,low-.56),along);
    }
    gutter(a,d,{x:-across.x,z:-across.z});
    gutter(c,b,across);
  }
  if(style.cladding==='masonry'||door.id%4===0){
    const centerU=u0+(u1-u0)*.70,centerV=mid+span*.11;
    const halfLength=.34,halfWidth=.29;
    const stack=(y:number,u:number,v:number)=>[
      at(centerU-u,y,centerV-v),at(centerU-u,y,centerV+v),
      at(centerU+u,y,centerV+v),at(centerU+u,y,centerV-v)];
    const base=high-(high-low)*.37;
    const top=high+.58+(door.id%3)*.22;
    trim.color.set(style.cladding==='masonry'?0x855347:0x766d62);
    trim.course(stack(base,halfLength,halfWidth),stack(top,halfLength,halfWidth),along);
    trim.color.set(0xa8a091);
    trim.course(stack(top,halfLength+.07,halfWidth+.07),stack(top+.085,halfLength+.07,halfWidth+.07),along,true);
    trim.color.set(0x413936);
    trim.course(stack(top+.081,.174,.153),stack(top+.225,.165,.146),along,true);
  }
  return true;
}

function exteriorEdges(site:Footprint):HomeEdge[]{
  return site.edges.map(([a,b])=>({a:site.vertices[a],b:site.vertices[b]}));
}

function addPorchCover(builder:RoofGeometry,trim:RoofGeometry,site:Footprint,door:Door,sites:readonly Footprint[]){
  const [x,y,z]=door.point;
  const [nx,nz]=door.normal;
  const tangent={x:-nz,z:nx};
  const style=homeStyle(door);
  if(site.base-y<2.84||style.hip>0&&door.id%3===0)return;
  const half=Math.max(style.porchSpan??1.17,door.width*.71);
  const outward=style.cover==='shed'?1.03:1.58;
  const at=(t:number,v:number,d:number)=>new Vector3(x+t*tangent.x+d*nx,y+v,z+t*tangent.z+d*nz);
  const attaches=(side:number)=>contains(site,at(side,0,-.28))&&!contains(site,at(side,0,.14));
  // A wider fitted porch falls back to the original size on a short pier.
  const supportHalf=attaches(-half-.20)&&attaches(half+.20)?half:Math.max(1.17,door.width*.71);
  const width=supportHalf+.20;
  if(!attaches(-width)||!attaches(width))return;
  const pads=[at(-width,0,outward+.48),at(width,0,outward+.48),at(0,0,outward+.48)];
  if(sites.some(other=>other!==site&&Math.abs(other.base-site.base)<4&&pads.some(p=>contains(other,p))))return;
  const upperLeft=at(-width,2.69,-.06),upperRight=at(width,2.69,-.06);
  const lowerLeft=at(-width,2.44,outward),lowerRight=at(width,2.44,outward);
  const gable=style.cover==='gable'||(style.cladding==='masonry'&&door.id%3===2);
  builder.color.set(style.roof);
  if(gable){
    const frontPeak=Math.min(3.46,site.base-y+.04);
    const rearPeak=Math.min(3.64,site.base-y+.03);
    const frontRidge=at(0,frontPeak,outward);
    const rearRidge=at(0,rearPeak,-.07);
    builder.roofPolygon([at(-width,2.51,-.06),rearRidge,frontRidge,lowerLeft],tangent);
    builder.color.multiplyScalar(.85);
    builder.roofPolygon([rearRidge,at(width,2.51,-.06),lowerRight,frontRidge],tangent);
    builder.color.set(style.cottage?0x9d784f:style.wall).multiplyScalar(style.cottage?1.06:1.37);
    builder.portal([at(-width,2.43,outward-.035),at(0,frontPeak,outward-.035),at(width,2.43,outward-.035)],tangent);
    if(style.cottage){
      const cedar=[0xa18466,0x967452,0xa88d71,0x907053,0xb29370];
      for(let i=0;i<19;i++){
        const left=-width+(i+.10)*width*2/19,right=-width+(i+.94)*width*2/19;
        const top=(side:number)=>frontPeak-(frontPeak-2.44)*Math.abs(side)/width-.044;
        trim.color.set(cedar[(i*3)%cedar.length]);
        trim.portal([at(left,2.49,outward-.02),at(left,Math.max(2.49,top(left)),outward-.02),
          at(right,Math.max(2.49,top(right)),outward-.02),at(right,2.49,outward-.02)],tangent);
      }
    }
    trim.color.set(style.trim);
    const rake=(one:number,two:number,topOne:number,topTwo:number)=>{
      trim.fascia([at(one,topOne,outward+.025),at(two,topTwo,outward+.025),
        at(two,topTwo-.105,outward+.025),at(one,topOne-.105,outward+.025)],tangent);
    };
    rake(-width,0,2.46,frontPeak);rake(0,width,frontPeak,2.46);
    if(frontPeak>2.90){
      trim.color.set(0x585b55);
      trim.portal([at(-.165,2.54,outward-.002),at(-.165,2.73,outward-.002),
        at(.165,2.73,outward-.002),at(.165,2.54,outward-.002)],tangent);
      trim.color.set(style.trim);
      for(const slit of [2.573,2.62,2.667]){
        trim.portal([at(-.138,slit,outward+.003),at(-.138,slit+.013,outward+.003),
          at(.138,slit+.013,outward+.003),at(.138,slit,outward+.003)],tangent);
      }
    }
  }else if(style.cover==='hip'){
    const backLeft=at(-width+.34,2.69,-.06),backRight=at(width-.34,2.69,-.06);
    builder.roofPolygon([backLeft,backRight,lowerRight,lowerLeft],tangent);
    builder.color.multiplyScalar(.84);
    builder.roofPolygon([upperLeft.clone().setY(y+2.50),backLeft,lowerLeft],tangent);
    builder.roofPolygon([backRight,upperRight.clone().setY(y+2.50),lowerRight],tangent);
  }else builder.roofPolygon([upperLeft,upperRight,lowerRight,lowerLeft],tangent);
  builder.color.set(style.trim);
  builder.fascia([lowerLeft,lowerRight,at(width,2.30,outward),at(-width,2.30,outward)],tangent);
  if(style.cottage){
    trim.color.set(0xb39773);
    trim.portal([at(-width,2.348,outward+.034),at(-width,2.38,outward+.034),
      at(width,2.38,outward+.034),at(width,2.348,outward+.034)],tangent);
  }
  builder.color.multiplyScalar(.78);
  const rearSoffit=style.cover==='shed'?2.57:2.39;
  builder.fascia([at(-width,rearSoffit,-.06),at(-width,2.30,outward),at(width,2.30,outward),at(width,rearSoffit,-.06)],tangent);
  const inset=outward-.17;
  const corners=(center:number,elevation:number,halfWidth:number)=>[
    at(center-halfWidth,elevation,inset-halfWidth),at(center+halfWidth,elevation,inset-halfWidth),
    at(center+halfWidth,elevation,inset+halfWidth),at(center-halfWidth,elevation,inset+halfWidth)];
  const support=(mesh:RoofGeometry,center:number,bottom:number,top:number,foot:number,head:number)=>
    mesh.course(corners(center,bottom,foot),corners(center,top,head),tangent);
  for(const side of [-1,1]){
    const center=side*supportHalf;
    if(gable){
      builder.color.set(style.cladding==='masonry'?0x886c5d:0x82786c);
      support(builder,center,.02,.69,.160,.160);
      trim.color.set(0xb2a698);
      support(trim,center,.63,.73,.181,.179);
      builder.color.set(style.trim);
      support(builder,center,.66,2.43,.098,.067);
      trim.color.set(style.trim).multiplyScalar(.79);
      support(trim,center,2.20,2.37,.075,.086);
      if(style.cottage){
        for(const [i,height] of [.19,.33,.47,.61].entries()){
          trim.color.set([0x695343,0x856c55,0x614d3b,0x836d57][i]);
          support(trim,center,height-.026,height+.019,.167,.166);
        }
        trim.color.set(0xdfc7a7);
        support(trim,center,.73,.82,.117,.111);
      }
    }else{
      builder.color.set(style.trim);
      support(builder,center,.02,2.43,.075,.065);
    }
  }
  const threshold=(left:number,right:number,back:number,front:number,rise:number)=>{
    const outline=(elevation:number)=>[at(left,elevation,back),at(right,elevation,back),
      at(right,elevation,front),at(left,elevation,front)];
    trim.color.copy(builder.color);
    trim.course(outline(-.13),outline(rise),tangent);
    builder.fascia(outline(rise),tangent);
  };
  builder.color.set(0x9d8c77);
  threshold(-width-.045,width+.045,-.03,outward+.12,.088);
  builder.color.set(0xac9c86);
  threshold(-width+.23,width-.23,outward+.105,outward+.40,.042);
  if(style.cottage){
    // Riven slate landing inside the existing collision-supported threshold.
    const tones=[0x695e54,0xa18e7b,0x948477,0x7a7368,0x8d7a65];
    for(let row=0;row<4;row++)for(let col=0;col<5;col++){
      const pitch=(width-.13)*2/5;
      const left=-width+.14+col*pitch,back=.26+row*.31;
      trim.color.set(tones[(row*3+col*7)%tones.length]);
      trim.fascia([at(left,.092,back),at(left+pitch-.025,.092,back),
        at(left+pitch-.025,.092,back+.285),at(left,.092,back+.285)],tangent);
    }
  }
  const garage=residentialGarage(door);
  if(garage){
    const u=(garage.x-x)*tangent.x+(garage.z-z)*tangent.z;
    if(Math.abs(u)>width+1.01){
      builder.color.set(0x9e9686);
      threshold(u-1.35,u+1.35,.031,1.25,.024);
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
  const trim=new RoofGeometry();
  const fronts=detailed?new ResidentialFronts():undefined;
  const available=sites.slice(0,detailed?maxDetailedRoofs:maxRoofs);
  const rebuilt:{site:Footprint;door:Door}[]=[];
  for(const {site,door} of available){
    const before=roofs.faces.length;
    if(!detailed||!rectangularRoof(roofs,trim,site,door,footprints))addRoof(roofs,site,door,detailed);
    if(fronts&&roofs.faces.length>before){
      if(fronts.home(exteriorEdges(site),site.base,door))addPorchCover(roofs,trim,site,door,footprints);
      else rebuilt.push({site,door});
    }
  }
  if(!roofs.faces.length)return;
  const points=new Float32Array(roofs.positions);
  const faces=new Uint32Array(roofs.faces);
  if(detailed){
    for(const {site,door} of rebuilt)addEntryTrim(roofs,site,door);
  }
  // Collision remains in world coordinates. Render positions go into tile space.
  scene.add(roofs.mesh(scene,material,'Residential roof pitches and gables'));
  const details=fronts?.mount(scene);
  if(details&&trim.faces.length)details.add(trim.mesh(scene,material,'Residential gutter and chimney finishes'));
  return {points,faces};
}
