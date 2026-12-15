import {BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Quaternion, Vector3} from 'three';
import type {Door} from './BentonvilleStream';
import type {ReplicaFacadeSource} from './replicaFacadeJoinery';
import {corridorStyle} from './replicaCorridorFacades';
import type {ReplicaShellCharts} from './replicaArchitecturalShells';

/** Bold, low-frequency masonry articulation for the plain surveyed wall quads:
 * parapet coping, a dark plinth, floor-line belt courses between window rows and
 * rhythm piers. Everything is world-placed boxes in one instanced draw per tile,
 * built only for the rich (High/Ultra) facade tier. */
type Finish = ReplicaFacadeSource['finish'];
export type BandPart = {x:number; y:number; z:number; yaw:number; w:number; h:number; d:number; tint:number};
export type BandWall = {parts:BandPart[]; distance:number};

export const bandingFocal=[[570,-950],[1403,-31],[1037,-2140],[-809,-1210]] as const;
export const bandingWallLimit=110;
export const bandingPartLimit=900;

const stone:Record<Finish,readonly [cap:number,belt:number,plinth:number,pier:number]>={
  brick:[0xb09b86,0xa28d79,0x4b4039,0x9d8772], siding:[0xcfc9ba,0xc3bdae,0x6f6a5d,0xc9c3b4],
  metal:[0x7d8c90,0x65777b,0x3c4649,0x70818a], concrete:[0xb7b0a2,0xa9a295,0x5a5852,0xaea79a],
  glass:[0x7d8a8a,0x6d7a7b,0x3d4545,0x76817f], timber:[0xa28f79,0x927f69,0x4a4237,0x978470],
  'survey-glass':[0x7d8a8a,0x6d7a7b,0x3d4545,0x76817f],
};

const hash=(a:number,b:number)=>{const v=Math.sin(a*12.9898+b*78.233)*43758.5453;return v-Math.floor(v);};

/** Pure layout for one wall: n is the number of storeys read from the chart. */
export function bandWallParts(center:Vector3,normal:Vector3,tangent:Vector3,width:number,low:number,top:number,
  finish:Finish,belts:readonly number[],piers:readonly number[],seed:number):BandPart[]{
  const [cap,belt,plinth,pierTint]=stone[finish];
  const yaw=Math.atan2(normal.x,normal.z),height=top-low,parts:BandPart[]=[];
  const put=(along:number,y:number,out:number,w:number,h:number,d:number,tint:number)=>{
    parts.push({x:center.x+tangent.x*along+normal.x*out,y,z:center.z+tangent.z*along+normal.z*out,yaw,w,h,d,tint});
  };
  const shade=.94+.1*hash(seed,1);
  const tone=(c:number)=>new Color(c).multiplyScalar(shade).getHex();
  // Coping: projecting cap, then a recessed frieze for a strong roofline shadow.
  put(0,top-.17,.2,width+.22,.34,.46,tone(cap));
  if(height>5)put(0,top-.55,.08,width,.4,.2,tone(belt));
  put(0,low+.32,.09,width+.1,.64,.2,tone(plinth));
  for(const y of belts)if(y>low+1.8&&y<top-1)put(0,y,.1,width+.04,.28,.24,tone(belt));
  for(const along of piers)put(along,(low+top)*.5+.15,.07,.34,height-.4,.16,tone(pierTint));
  // Corner piers frame the whole wall.
  if(width>14)for(const s of [-1,1])put(s*(width*.5-.2),(low+top)*.5,.1,.3,height,.16,tone(pierTint));
  return parts;
}

export function bandingDistance(x:number,z:number){
  let best=Infinity;
  for(const [fx,fz] of bandingFocal)best=Math.min(best,Math.hypot(x-fx,z-fz));
  return best;
}

export function collectBandWalls(sources:readonly ReplicaFacadeSource[],doors:readonly Door[],covered?:ReplicaShellCharts):BandWall[]{
  const walls:BandWall[]=[],seen=new Set<string>();
  const up=new Vector3(0,1,0);
  const corners=Array.from({length:4},()=>new Vector3());
  const normal=new Vector3(),edge=new Vector3(),diag=new Vector3(),center=new Vector3(),tangent=new Vector3();
  for(const {mesh,finish} of sources){
    const {index}=mesh.geometry,position=mesh.geometry.getAttribute('position'),uv=mesh.geometry.getAttribute('uv');
    if(!index||!position||finish==='survey-glass')continue;
    const replaced=covered?.get(mesh);
    for(let i=0;i+5<index.count;i+=6){
      if(replaced?.has(i))continue;
      const ids=[index.getX(i),index.getX(i+1),index.getX(i+2)];
      const extra=[index.getX(i+3),index.getX(i+4),index.getX(i+5)].filter(id=>!ids.includes(id));
      if(extra.length!==1||new Set(ids).size!==3)continue;
      const all=[...ids,extra[0]];
      all.forEach((id,at)=>corners[at].fromBufferAttribute(position,id).applyMatrix4(mesh.matrixWorld));
      normal.crossVectors(edge.subVectors(corners[1],corners[0]),diag.subVectors(corners[2],corners[0])).normalize();
      if(Math.abs(normal.y)>.08||normal.lengthSq()<.95||Math.abs(normal.dot(edge.subVectors(corners[3],corners[0])))>.045)continue;
      center.set(0,0,0);for(const c of corners)center.add(c);center.multiplyScalar(.25);
      normal.y=0;normal.normalize();
      if(corridorStyle(center,normal,false)||corridorStyle(center,normal,true))continue;
      tangent.crossVectors(up,normal);
      const along=corners.map(c=>c.dot(tangent)),ys=corners.map(c=>c.y);
      const minA=Math.min(...along),maxA=Math.max(...along),width=maxA-minA;
      const sorted=ys.slice().sort((a,b)=>a-b);
      const low=(sorted[0]+sorted[1])*.5,top=(sorted[2]+sorted[3])*.5,height=top-low;
      if(finish==='siding'||width<6||width>60||height<8||height>26||sorted[1]-sorted[0]>.1||sorted[3]-sorted[2]>.12)continue;
      const key=[center.x,center.y,center.z,width].map(v=>Math.round(v*3)).join(':');
      if(seen.has(key))continue;
      seen.add(key);
      const mid=center.dot(tangent);
      // Chart rate: metres per v-unit gives the spandrel line between window rows.
      const belts:number[]=[],piers:number[]=[];
      if(uv&&height>5.2){
        const lowI=ys.indexOf(Math.min(...ys)),highI=ys.indexOf(Math.max(...ys));
        const dv=uv.getY(all[highI])-uv.getY(all[lowI]),dy=ys[highI]-ys[lowI];
        if(Math.abs(dv)>.3&&Math.abs(dy)>2){
          const rate=dy/dv,v0=uv.getY(all[lowI]);
          const n0=Math.ceil(v0+.001);
          for(let n=n0,guard=0;belts.length<5&&guard<40;n++,guard++){
            if(rate<=0)break;
            const y=ys[lowI]+(n-v0)*rate;
            if(y>top-1)break;
            if(y>low+1.8)belts.push(y);
          }
          const minI=along.indexOf(minA),maxI=along.indexOf(maxA);
          const du=uv.getX(all[maxI])-uv.getX(all[minI]);
          if(Math.abs(du)>.5&&width>9){
            const rateU=width/du,u0=uv.getX(all[minI]);
            const first=Math.ceil(Math.min(u0,u0+du)-1e-4);
            for(let n=first,guard=0;n<=Math.max(u0,u0+du)&&piers.length<6&&guard<200;n++,guard++){
              if(n%3!==0)continue;
              const a=(n-u0)*rateU+minA-mid;
              if(Math.abs(a)<width*.5-.6)piers.push(a);
            }
          }
        }
      }
      const seed=Math.round(center.x*7+center.z*13);
      const parts=bandWallParts(center.clone(),normal.clone(),tangent.clone(),width,low,top,finish,belts,piers,seed);
      // Keep the pier from covering an entrance and the plinth from closing a door.
      const clear=parts.filter(part=>part.h<height*.6||!doors.some(({point:[x,y,z],width:w})=>
        Math.hypot(x-part.x,z-part.z)<w*.5+part.w&&y<low+3));
      walls.push({parts:clear,distance:bandingDistance(center.x,center.z)});
    }
  }
  return walls;
}

export function buildReplicaFacadeBanding(scene:Group,sources:readonly ReplicaFacadeSource[],doors:readonly Door[],covered?:ReplicaShellCharts){
  const walls=collectBandWalls(sources,doors,covered).sort((a,b)=>a.distance-b.distance).slice(0,bandingWallLimit);
  const parts:BandPart[]=[];
  for(const wall of walls)for(const part of wall.parts)if(parts.length<bandingPartLimit)parts.push(part);
  if(!parts.length)return;
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({roughness:.82,metalness:.04}),parts.length);
  mesh.name='Facade cornices, belt courses, plinths and piers';
  const inverse=scene.matrixWorld.clone().invert(),m=new Matrix4(),q=new Quaternion(),p=new Vector3(),s=new Vector3(),c=new Color();
  const axis=new Vector3(0,1,0);
  for(const [i,part] of parts.entries()){
    q.setFromAxisAngle(axis,part.yaw);
    mesh.setMatrixAt(i,m.compose(p.set(part.x,part.y,part.z),q,s.set(part.w,part.h,part.d)).premultiply(inverse));
    mesh.setColorAt(i,c.setHex(part.tint));
  }
  mesh.receiveShadow=true;
  mesh.computeBoundingSphere();
  const group=new Group();
  group.name='Replica facade banding';
  group.add(mesh);
  return group;
}

