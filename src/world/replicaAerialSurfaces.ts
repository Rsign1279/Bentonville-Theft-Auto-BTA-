import { CanvasTexture, Group, LinearFilter, LinearMipmapLinearFilter, Mesh, Vector3 } from 'three';
import type { MapBounds, MapRoad } from '../ui/replicaMapView';
import type { Navigation, XZ } from './BentonvilleStream';
import { mappedGroundAreas, type GroundAreaKind } from './replicaGroundAreasData';
import { mappedParking } from './replicaMappedParkingData';
import { mappedParkingAisles } from './replicaParkingAislesData';
import { mappedServicePaths } from './replicaDrivewaysData';
import { aerialResidentialParcels } from './replicaResidentialPaving';

type PaintSegment = { ax:number; az:number; bx:number; bz:number; width:number };
const atlasResolution=512;

const sectionWidth={highway:15.5,street:7.2,trail:2.8} as const;

const insideBounds=(ring:readonly XZ[],bounds:MapBounds,pad=0)=>
  !ring.every(([x])=>x<bounds.minX-pad)&&!ring.every(([x])=>x>bounds.maxX+pad)&&
  !ring.every(([,z])=>z<bounds.minZ-pad)&&!ring.every(([,z])=>z>bounds.maxZ+pad);

const materialInk:Record<GroundAreaKind,string>={
  garden:'#00e845',lawn:'#00ff00',soil:'#002060',asphalt:'#ff0800',concrete:'#ffc900',
  court:'#ffdb30',track:'#fba85a',parking:'#ff2400',gravel:'#0000ff',
};
const serviceInk={asphalt:'#ff4818',concrete:'#ffb618',gravel:'#0028e8'} as const;

function ringPath(ring:readonly XZ[]){
  const path=new Path2D();
  path.moveTo(...ring[0]);
  for(let i=1;i<ring.length;i++)path.lineTo(...ring[i]);
  path.closePath();
  return path;
}

export function aerialParkingEnvelopes(lines:ReadonlyArray<readonly XZ[]>){
  const connected: XZ[][]=[];
  const owner=new Map<string,XZ[]>();
  const key=([x,z]:XZ)=>`${x},${z}`;
  for(const line of lines){
    const shared=new Set(line.map(point=>owner.get(key(point))).filter((points):points is XZ[]=>!!points));
    const first=[...shared][0]??[];
    if(!shared.size)connected.push(first);
    for(const group of shared){
      if(group===first)continue;
      for(const point of group)owner.set(key(point),first);
      first.push(...group);
      connected.splice(connected.indexOf(group),1);
    }
    for(const point of line){
      if(owner.get(key(point))!==first)first.push(point);
      owner.set(key(point),first);
    }
  }
  const hulls:XZ[][]=[];
  const cross=(a:XZ,b:XZ,c:XZ)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
  for(const group of connected){
    if(group.length<4)continue;
    const points=group.sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    if(points.at(-1)![0]-points[0][0]>200||Math.max(...points.map(p=>p[1]))-Math.min(...points.map(p=>p[1]))>200)continue;
    const build=(list:readonly XZ[])=>{
      const hull:XZ[]=[];
      for(const point of list){
        while(hull.length>=2&&cross(hull.at(-2)!,hull.at(-1)!,point)<=0)hull.pop();
        hull.push(point);
      }
      return hull.slice(0,-1);
    };
    const hull=[...build(points),...build(points.slice().reverse())];
    const area=Math.abs(hull.reduce((sum,[x,z],i)=>{
      const [nx,nz]=hull[(i+1)%hull.length];
      return sum+x*nz-z*nx;
    },0))*.5;
    if(area>=160&&area<=18000)hulls.push(hull);
  }
  return hulls;
}

function surfaceAt(road:MapRoad,bounds:MapBounds):PaintSegment|undefined {
  const {a,b}=road, width=sectionWidth[road.kind];
  const margin=width*.5+3;
  if(Math.max(a.x,b.x)<bounds.minX-margin||Math.min(a.x,b.x)>bounds.maxX+margin||
      Math.max(a.z,b.z)<bounds.minZ-margin||Math.min(a.z,b.z)>bounds.maxZ+margin)return;
  return {ax:a.x,az:a.z,bx:b.x,bz:b.z,width};
}

/** Makes a local classification mask, with transparent pixels outside known features. */
export function atlasSurfaceMask(bounds:MapBounds,roads:readonly MapRoad[],near=false,data?:Navigation){
  if(typeof document==='undefined')return;
  const segments=roads.map(road=>surfaceAt(road,bounds)).filter((paint):paint is PaintSegment=>!!paint);
  const lots=mappedParking.filter(([, , ring])=>insideBounds(ring,bounds));
  const areas=mappedGroundAreas.filter(([, , ring])=>insideBounds(ring,bounds));
  const aisles=mappedParkingAisles.filter(([,line])=>insideBounds(line,bounds,10));
  const service=mappedServicePaths.filter(([, , width,line])=>insideBounds(line,bounds,width));
  const localRoads=data?.roads.filter(road=>insideBounds([road.a,road.b],bounds,road.width))??[];
  const localWalks=data?.sidewalks.filter(walk=>insideBounds([walk.a,walk.b],bounds,walk.width))??[];
  const parcels=data?.doors?.length?aerialResidentialParcels(data).filter(({boundary})=>insideBounds(boundary,bounds)):[];
  if(!segments.length&&!lots.length&&!aisles.length&&!areas.length&&!localRoads.length&&!localWalks.length&&!service.length&&!parcels.length)return;
  const detailed=near||lots.length+aisles.length>=3;
  const resolution=detailed&&Math.max(bounds.maxX-bounds.minX,bounds.maxZ-bounds.minZ)>300?1024:atlasResolution;
  const scaleX=resolution/(bounds.maxX-bounds.minX),scaleZ=resolution/(bounds.maxZ-bounds.minZ);
  const stallWidth=Math.max(.31,Math.min(1.05,.95/Math.min(scaleX,scaleZ)));
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=resolution;
  const layer=canvas.getContext('2d');
  if(!layer)return;
  layer.setTransform(scaleX,0,0,scaleZ,-bounds.minX*scaleX,-bounds.minZ*scaleZ);
  layer.lineJoin=layer.lineCap='round';
  const stroke=(road:PaintSegment,width:number,color:string)=>{
    layer.strokeStyle=color;
    layer.lineWidth=width;
    layer.beginPath();
    layer.moveTo(road.ax,road.az);
    layer.lineTo(road.bx,road.bz);
    layer.stroke();
  };

  if(typeof Path2D!=='undefined'){
    for(const {boundary,edged,shade} of parcels){
      // Reserve red values below the yard-class boundary for a stable
      // parcel code. The blue channel still carries the yard's edging.
      layer.fillStyle=`rgb(${shade},153,0)`;
      layer.fill(ringPath(boundary));
      if(!edged)continue;
      // Pass 25: the lot edge used to be one unbroken dark outline. Each side now
      // gets its own treatment (soft shade, hedge, open rail or none) so the
      // yards read as lots with varied boundaries instead of drawn rectangles.
      layer.lineCap='butt';
      for(let i=0;i<boundary.length;i++){
        const [ax,az]=boundary[i],[bx,bz]=boundary[(i+1)%boundary.length];
        const length=Math.hypot(bx-ax,bz-az);
        if(length<2)continue;
        const pick=(Math.imul(Math.round(ax*7.3)^Math.round(az*3.1),2654435761)>>>16)%10;
        // [blue ink, width]; blue .28-.75 is a fence, .05-.30 a soft shaded edge.
        const [ink,width]=pick<3?[0,0]:pick<6?[62,4.2]:pick<8?[150,1.15]:[112,.8];
        if(!ink)continue;
        layer.strokeStyle=`rgb(${shade},137,${ink})`;
        layer.lineWidth=width;
        layer.beginPath();
        layer.moveTo(ax,az);
        layer.lineTo(bx,bz);
        layer.stroke();
      }
      layer.lineCap='round';
    }
    for(const [,type,ring] of areas){
      if(type==='parking')continue;
      layer.fillStyle=materialInk[type];
      layer.fill(ringPath(ring));
    }
    // Ground color keeps photographed tree islands inside aisle envelopes.
    for(const ring of aerialParkingEnvelopes(aisles.map(([,line])=>line))){
      layer.fillStyle='#ff9900';
      layer.fill(ringPath(ring));
    }
  }

  const parkingLot=(id:number,ring:readonly XZ[],type:'surface'|'street_side'|'gravel')=>{
    if(typeof Path2D==='undefined')return;
    const path=ringPath(ring);
    if(type==='surface'){
      // A narrow verge follows the verified outline. Roads and walks are
      // drawn later, so this cannot displace the surveyed paved entries.
      layer.strokeStyle='#9b662b';
      layer.lineWidth=2.85;
      layer.stroke(path);
    }
    layer.fillStyle=type==='gravel'?materialInk.gravel:materialInk.parking;
    layer.fill(path);
    if(type==='surface'){
      // Pass 25: a worn concrete curb and gutter band follows the outline so
      // the asphalt meets the turf at a kerb, not along a hard colour edge.
      layer.strokeStyle=materialInk.concrete;
      layer.lineWidth=.62;
      layer.stroke(path);
    }
    if(type!=='surface')return;
    // Striping follows each lot's main orientation and is clipped by the recorded outline.
    let longest=0,heading=0;
    for(let i=0;i<ring.length;i++){
      const [x,z]=ring[i], [nx,nz]=ring[(i+1)%ring.length];
      const length=Math.hypot(nx-x,nz-z);
      if(length<=longest)continue;
      longest=length;
      heading=Math.atan2(nz-z,nx-x);
    }
    const [x,z]=ring[0],c=Math.cos(heading),s=Math.sin(heading);
    const points=ring.map(([px,pz])=>[(px-x)*c+(pz-z)*s,(pz-z)*c-(px-x)*s]);
    const left=Math.min(...points.map(([u])=>u)),right=Math.max(...points.map(([u])=>u));
    const top=Math.min(...points.map(([,v])=>v)),bottom=Math.max(...points.map(([,v])=>v));
    layer.save();
    layer.clip(path);
    layer.translate(x,z);
    layer.rotate(heading);
    const lotDepth=bottom-top,lotWidth=right-left;
    const seed=(Math.imul(id,1607)>>>0)%19;
    if(lotWidth>=14&&lotDepth>=8){
      const aisle=6.3+(seed%4)*.36,stall=4.9+(seed%3)*.11;
      const crossEvery=lotWidth>64?8+(seed%4):0;
      const fieldEnd=right-1.4;
      // Dry worn circulation lanes and pale stall areas read as separate surfaces in flight.
      const circulation='#ff4400',stallBed='#ff2524';
      let row=0;
      for(let v=top+1.6;v+stall<bottom-.7;v+=2*stall+aisle,row++){
        const pair=v+2*stall<bottom-1.0;
        const width=pair?2*stall:stall;
        stroke({ax:left+1.6,az:v+width+aisle*.5,bx:fieldEnd,bz:v+width+aisle*.5,width:aisle},aisle,circulation);
        stroke({ax:left+1.6,az:v+width*.5,bx:fieldEnd,bz:v+width*.5,width},width-.25,stallBed);
        const pitch=2.56+((seed+row)%4)*.12;
        layer.strokeStyle=row%3===seed%3?'#ff24af':'#ff24ea';
        layer.lineWidth=stallWidth*.83;
        layer.beginPath();
        let col=0;
        for(let u=left+1.6;u<fieldEnd;u+=pitch,col++){
          if(crossEvery&&((col+seed*2)%crossEvery===0||(col+seed*2)%crossEvery===1))continue;
          layer.moveTo(u,v+.08);
          layer.lineTo(u,v+stall-.07);
          if(pair){
            layer.moveTo(u,v+stall+.09);
            layer.lineTo(u,v+2*stall-.08);
          }
        }
        if(pair){
          layer.moveTo(left+1.6,v+stall);
          layer.lineTo(fieldEnd,v+stall);
        }
        layer.stroke();
      }
      // One perpendicular distributor links the rows on wide sites. Its paint remains a finish.
      if(crossEvery){
        const walk=left+lotWidth*(.26+seed*.017);
        stroke({ax:walk,az:top+1.6,bx:walk,bz:bottom-1.6,width:6.7},6.7,circulation);
        layer.strokeStyle='#ff24b4';
        layer.lineWidth=stallWidth*.72;
        layer.beginPath();
        for(const z of [top+4,bottom-5])for(let d=-2.45;d<=2.5;d+=.87){
          layer.moveTo(walk+d,z-.82);
          layer.lineTo(walk+d,z+.82);
        }
        layer.stroke();
      }
    }
    layer.restore();
  };
  for(const [id,type,ring] of lots)parkingLot(id,ring,type);
  for(const [id,type,ring] of areas)if(type==='parking')parkingLot(id,ring,'surface');

  for(const [,kind,width,line] of service){
    layer.strokeStyle=serviceInk[kind];
    layer.lineWidth=width;
    layer.beginPath();
    layer.moveTo(...line[0]);
    for(const point of line.slice(1))layer.lineTo(...point);
    layer.stroke();
  }
  for(const {paths,shade} of parcels){
    for(const {start,end,width,driveway} of paths){
      const way={ax:start.x,az:start.z,bx:end.x,bz:end.z,width};
      const brief=(driveway?2.0:.9);
      stroke(way,width+brief,`rgb(${shade},153,0)`);
      stroke(way,width,serviceInk.concrete);
    }
  }
  for(const [,line] of aisles){
    for(let i=1;i<line.length;i++){
      const [ax,az]=line[i-1],[bx,bz]=line[i],length=Math.hypot(bx-ax,bz-az),width=15.4;
      if(length<1)continue;
      stroke({ax,az,bx,bz,width},width+1.65,'#6d7724');
      stroke({ax,az,bx,bz,width},width,'#ff9900');
      stroke({ax,az,bx,bz,width},6.2,'#ff4400');
      const vx=(bx-ax)/length,vz=(bz-az)/length;
      layer.strokeStyle='#ff99ff';
      layer.lineWidth=Math.max(.31,stallWidth*.66);
      layer.beginPath();
      for(let along=1.9;along<length-1.3;along+=2.75){
        const x=ax+vx*along,z=az+vz*along;
        for(const side of [-1,1]){
          layer.moveTo(x-vz*3.82*side,z+vx*3.82*side);
          layer.lineTo(x-vz*6.92*side,z+vx*6.92*side);
        }
      }
      // Draw separate stalls. A connected white perimeter overwhelms the
      // actual marks when foreshortened, especially at the Market.
      layer.stroke();
    }
  }
  // Draw skirts before the shared intersection so crossings never accumulate shoulders.
  for(const road of segments)if(road.width>3)stroke(road,road.width+2.9,'#00ff00');
  for(const road of segments)stroke(road,road.width,road.width<=3?'#0000ff':'#ff0000');
  for(const road of segments){
    if(road.width<10||Math.hypot(road.bx-road.ax,road.bz-road.az)<14)continue;
    layer.setLineDash([6,8]);
    stroke(road,.43,'#ff88a0');
    layer.setLineDash([]);
  }
  for(const road of localRoads){
    if(road.kind!=='residential'||road.width<3||road.width>13.25)continue;
    const [ax,az]=road.a,[bx,bz]=road.b;
    stroke({ax,az,bx,bz,width:road.width},road.width+2.3,'#159930');
  }
  for(const road of localRoads){
    const [ax,az]=road.a,[bx,bz]=road.b;
    stroke({ax,az,bx,bz,width:road.width},road.width+.25,materialInk.asphalt);
  }
  // Add markings at archive lane scale. Decorative road paint stays confined to the middle
  // part of wide surveyed links, leaving the documented crossings and their approaches clear.
  for(const road of localRoads){
    if(road.width<9.4||road.kind==='residential')continue;
    const [x,z]=road.a,[nx,nz]=road.b;
    const length=Math.hypot(nx-x,nz-z);
    if(length<31)continue;
    const dx=(nx-x)/length,dz=(nz-z)/length;
    const ax=x+dx*5,az=z+dz*5,bx=nx-dx*5,bz=nz-dz*5;
    layer.setLineDash([3.6,6.8]);
    stroke({ax,az,bx,bz,width:road.width},.47,'#ff55c6');
    layer.setLineDash([]);
    const shoulder=road.width*.5-.39;
    for(const side of [-1,1]){
      const ox=-dz*side*shoulder,oz=dx*side*shoulder;
      stroke({ax:ax+ox,az:az+oz,bx:bx+ox,bz:bz+oz,width:road.width},.41,'#ff28b2');
    }
  }
  for(const walk of localWalks){
    const [ax,az]=walk.a,[bx,bz]=walk.b;
    stroke({ax,az,bx,bz,width:walk.width},walk.width,walk.kind==='trail'?materialInk.soil:materialInk.concrete);
  }
  const mask=new CanvasTexture(canvas);
  mask.name='Local replica aerial surface classes';
  mask.flipY=false;
  mask.minFilter=LinearMipmapLinearFilter;
  mask.magFilter=LinearFilter;
  mask.anisotropy=4;
  return mask;
}

const contactGroups=new Set(['buildings','skyline','new_shells','infill','landmarks','campus']);

/** Contact halos project from the streamed building silhouettes, including far tiles. */
export function aerialBuildingContact(scene:Group,bounds:MapBounds){
  if(typeof document==='undefined'||typeof Path2D==='undefined')return;
  const meshes:Mesh[]=[];
  scene.traverse(node=>{
    if(node instanceof Mesh&&node.visible&&contactGroups.has(node.userData.group)&&node.geometry?.getAttribute('position'))meshes.push(node);
  });
  if(!meshes.length)return;
  const size=256,canvas=document.createElement('canvas');
  canvas.width=canvas.height=size;
  const layer=canvas.getContext('2d');
  if(!layer)return;
  const scaleX=size/(bounds.maxX-bounds.minX),scaleZ=size/(bounds.maxZ-bounds.minZ);
  const path=new Path2D();
  const a=new Vector3(),b=new Vector3(),c=new Vector3();
  let drawn=0;
  for(const mesh of meshes){
    const vertices=mesh.geometry.getAttribute('position'),indices=mesh.geometry.index;
    mesh.updateWorldMatrix(true,false);
    const count=indices?.count??vertices.count;
    for(let offset=0;offset+2<count&&drawn<18000;offset+=3){
      a.fromBufferAttribute(vertices,indices?.getX(offset)??offset).applyMatrix4(mesh.matrixWorld);
      b.fromBufferAttribute(vertices,indices?.getX(offset+1)??offset+1).applyMatrix4(mesh.matrixWorld);
      c.fromBufferAttribute(vertices,indices?.getX(offset+2)??offset+2).applyMatrix4(mesh.matrixWorld);
      const projected=(b.x-a.x)*(c.z-a.z)-(b.z-a.z)*(c.x-a.x);
      if(Math.abs(projected)<2||
         Math.max(a.x,b.x,c.x)<bounds.minX-8||Math.min(a.x,b.x,c.x)>bounds.maxX+8||
         Math.max(a.z,b.z,c.z)<bounds.minZ-8||Math.min(a.z,b.z,c.z)>bounds.maxZ+8)continue;
      // Consistent winding avoids cancellation where archived roof parts overlap.
      const start=projected>0?b:c,end=projected>0?c:b;
      path.moveTo((a.x-bounds.minX)*scaleX,(a.z-bounds.minZ)*scaleZ);
      path.lineTo((start.x-bounds.minX)*scaleX,(start.z-bounds.minZ)*scaleZ);
      path.lineTo((end.x-bounds.minX)*scaleX,(end.z-bounds.minZ)*scaleZ);
      path.closePath();
      drawn++;
    }
  }
  if(!drawn)return;
  layer.fillStyle='#000';
  layer.shadowColor='rgba(0,0,0,.87)';
  layer.shadowBlur=Math.max(1.4,Math.min(7,10*Math.max(scaleX,scaleZ)));
  layer.fill(path);
  const mask=new CanvasTexture(canvas);
  mask.name='Replica streamed building contact halos';
  mask.flipY=false;
  mask.minFilter=LinearMipmapLinearFilter;
  mask.magFilter=LinearFilter;
  return mask;
}
