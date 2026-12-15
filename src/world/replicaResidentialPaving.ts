import { BufferGeometry, Color, DataTexture, Float32BufferAttribute, Group, LinearFilter,
  LinearMipmapLinearFilter, Mesh, MeshStandardMaterial, RepeatWrapping, RGBAFormat, SRGBColorSpace } from 'three';
import type { Door, Navigation, Resident, Road, Sidewalk } from './BentonvilleStream';
import { residentialGarage } from './replicaResidentialFronts';

type Point={x:number;z:number};
type Path={start:Point; end:Point; width:number; color:number; driveway?:boolean};
type GroundAt=(x:number,z:number,ceiling?:number)=>number|undefined;
type Clearance=(x:number,y:number,z:number)=>boolean;
type IsWet=(x:number,z:number)=>boolean;
type DoorPath={door:Door;paths:Path[];roads:readonly Road[]};

const viewRange=105;
const maxPaths=26;
const sampleCap=22;
const bucketWidth=32;
const roadKinds=new Set(['residential','living_street','unclassified','service','tertiary']);
const pavingColors=[0xc5baa8,0xadaba2,0xc6c2b2,0xb8b1a4,0xb9b7ad];
const areaKey=(x:number,z:number)=>`${Math.floor(x/bucketWidth)}:${Math.floor(z/bucketWidth)}`;

function atlas(){
  const size=128,pixels=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    let seed=(Math.imul(x+137,7314299)^Math.imul(y+89,446617))>>>0;
    seed=Math.imul(seed^(seed>>>16),92837111)>>>0;
    const grit=(seed%29)-14;
    const stain=8*Math.sin(.15*x+.057*y)*Math.sin(.12*y)+5*Math.cos(x*.051-y*.116);
    const joint=Math.min(y,size-y);
    const edge=Math.min(x,size-x);
    const jointShade=joint<2?61:joint===2?25:joint===3?-7:0;
    const edgeShade=edge<3?24:edge===3?10:0;
    const value=Math.max(80, Math.min(244,210+grit+stain-jointShade-edgeShade));
    const i=(y*size+x)*4;
    pixels[i]=value;pixels[i+1]=.974*value;pixels[i+2]=.92*value;pixels[i+3]=255;
  }
  const texture=new DataTexture(pixels,size,size,RGBAFormat);
  texture.colorSpace=SRGBColorSpace;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.magFilter=LinearFilter;
  texture.wrapT=RepeatWrapping;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

function indexRoads(roads:readonly Road[]){
  const grid=new Map<string,Road[]>();
  for(const road of roads){
    if(road.width<=0)continue;
    for(let x=Math.floor((Math.min(road.a[0],road.b[0])-30)/bucketWidth);x<=Math.floor((Math.max(road.a[0],road.b[0])+30)/bucketWidth);x++){
      for(let z=Math.floor((Math.min(road.a[1],road.b[1])-30)/bucketWidth);z<=Math.floor((Math.max(road.a[1],road.b[1])+30)/bucketWidth);z++){
        const key=`${x}:${z}`,local=grid.get(key);
        if(local)local.push(road);
        else grid.set(key,[road]);
      }
    }
  }
  return grid;
}

function roadPosition(road:Road,x:number,z:number){
  const [ax,az]=road.a,[bx,bz]=road.b,dx=bx-ax,dz=bz-az;
  const length=Math.hypot(dx,dz);
  if(length<.86)return null;
  const along=((x-ax)*dx+(z-az)*dz)/length;
  const t=Math.max(0,Math.min(length,along))/length;
  return {x:ax+dx*t,z:az+dz*t,along,length};
}

function clearMouth(point:Point,nav:Navigation,crossing:readonly Sidewalk[]){
  const {x,z}=point;
  return !nav.controls.some(control=>Math.hypot(control.at[0]-x,control.at[1]-z)<6.5)&&
    !crossing.some(segment=>Math.hypot((segment.a[0]+segment.b[0])*.5-x,(segment.a[1]+segment.b[1])*.5-z)<6.5);
}

function pathsForDoor(door:Door,roads:Road[],nav:Navigation,crossing:readonly Sidewalk[]):Path[]{
  const [x,,z]=door.point,[nx,nz]=door.normal;
  let found:{end:Point;road:Road;distance:number;alignment:number}|undefined,best=Infinity;
  for(const road of roads){
    if(!roadKinds.has(road.kind)||road.width<2.75||road.width>13.25)continue;
    const center=roadPosition(road,x,z);
    if(!center)continue;
    const rx=center.x-x,rz=center.z-z;
    const distance=Math.hypot(rx,rz);
    if(distance<road.width/2+3.3||distance>29||nx*rx+nz*rz<distance*.62)continue;
    const offset=road.width/2+.63;
    const end={x:center.x-rx/distance*offset,z:center.z-rz/distance*offset};
    if(!clearMouth(end,nav,crossing))continue;
    const alignment=(nx*rx+nz*rz)/distance;
    const score=distance+4*(1-alignment);
    if(score<best){best=score;found={end,road,distance,alignment};}
  }
  if(!found)return [];
  const seed=Math.imul(29,door.id+23)>>>0;
  const color=pavingColors[seed%pavingColors.length];
  const base:Path={start:{x:x+nx*.78,z:z+nz*.78},end:found.end,width:1.26,color};
  const garage=residentialGarage(door);
  if(found.alignment<.84||(!garage&&seed%5>1&&!(seed%5===2&&found.distance<=16.5)))return [base];
  // Project the wider approach back onto its road after offsetting into the yard.
  const shift=seed%2?1.55:-1.55;
  const start=garage?{x:garage.x+garage.nx*1.25,z:garage.z+garage.nz*1.25}:
    {x:x+nx*1.43-nz*shift,z:z+nz*1.43+nx*shift};
  const center=roadPosition(found.road,start.x,start.z);
  if(!center||center.along<2.6||center.along>center.length-2.6)return [base];
  const outward=Math.hypot(start.x-center.x,start.z-center.z);
  const curb=(found.road.width/2+.14)/outward;
  const end={x:center.x+(start.x-center.x)*curb,z:center.z+(start.z-center.z)*curb};
  if(!clearMouth(end,nav,crossing))return [base];
  const driveway:Path={start,end,width:2.63,color,driveway:true};
  return [driveway,base];
}

function indexPaths(nav:Navigation){
  const roads=indexRoads(nav.roads);
  const crossings=nav.sidewalks.filter(segment=>segment.kind==='crossing');
  const homes:DoorPath[]=[];
  for(const door of nav.doors){
    if(door.kind!=='home'||door.name)continue;
    const local=roads.get(areaKey(door.point[0],door.point[2]));
    if(!local)continue;
    const paths=pathsForDoor(door,local,nav,crossings);
    if(paths.length)homes.push({door,paths,roads:local});
  }
  return homes;
}

const pathPlans=new WeakMap<Navigation,DoorPath[]>();
function residentialPaths(nav:Navigation){
  let plans=pathPlans.get(nav);
  if(!plans){
    plans=indexPaths(nav);
    pathPlans.set(nav,plans);
  }
  return plans;
}

/** A map-scale version of the checked residential paving, with illustrative lot edges. */
export function aerialResidentialParcels(nav:Navigation){
  const homes=residentialPaths(nav);
  const neighbors=new Map<string,Door[]>();
  for(const {door} of homes){
    const key=areaKey(door.point[0],door.point[2]);
    const bucket=neighbors.get(key);
    if(bucket)bucket.push(door);
    else neighbors.set(key,[door]);
  }
  return homes.map(({door,paths,roads})=>{
    const [x,,z]=door.point,[nx,nz]=door.normal;
    const seed=Math.imul(door.id+117,0x6944513b)>>>0;
    let left=5.8+(seed%9)*.23,right=5.8+((seed>>>7)%8)*.24;
    let back=13.5+((seed>>>18)%8)*.76;
    // Leave the footway open. Adjacent homes on the same frontage share
    // room side to side instead of painting through each other's yards.
    const end=paths.at(-1)!.end;
    const front=Math.min(10,Math.max(2.7,(end.x-x)*nx+(end.z-z)*nz-2.2));
    for(let bx=Math.floor((x-26)/bucketWidth);bx<=Math.floor((x+26)/bucketWidth);bx++){
      for(let bz=Math.floor((z-26)/bucketWidth);bz<=Math.floor((z+26)/bucketWidth);bz++){
        for(const other of neighbors.get(`${bx}:${bz}`)??[]){
          if(other===door)continue;
          const dx=other.point[0]-x,dz=other.point[2]-z;
          const side=dx*nz-dz*nx,depth=dx*nx+dz*nz;
          const facing=nx*other.normal[0]+nz*other.normal[1];
          if(facing>.72&&Math.abs(depth)<5&&Math.abs(side)>3.6){
            if(side<0)left=Math.min(left,Math.abs(side)*.5-.32);
            else right=Math.min(right,side*.5-.32);
          }
          if(facing<-.72&&Math.abs(side)<7&&depth< -10)back=Math.min(back,-depth*.5+2.7);
        }
      }
    }
    const offset=(side:number,depth:number):[number,number]=>[x+nz*side+nx*depth,z-nx*side+nz*depth];
    const boundary=[offset(-left,front),offset(-left,-back),offset(right,-back),offset(right,front)].map(corner=>{
      // Set a corner inside the recorded road edge if a side street bends
      // around it. The road and sidewalk paint still has the final pass.
      for(const road of roads){
        const position=roadPosition(road,...corner);
        if(!position||position.along<0||position.along>position.length)continue;
        const edge=road.width*.5+1.3,dx=corner[0]-position.x,dz=corner[1]-position.z;
        if(dx*dx+dz*dz>=edge*edge)continue;
        const yardX=x-position.x,yardZ=z-position.z;
        const scale=edge/Math.max(edge,Math.hypot(yardX,yardZ));
        corner=[position.x+yardX*scale,position.z+yardZ*scale];
      }
      return corner;
    });
    const shade=(seed>>>24)%24+(Math.abs(nx)>Math.abs(nz)?24:0);
    return {paths,boundary,edged:(seed>>>22)%3!==0,shade};
  });
}

/** Projects light residential hardscape onto collision-checked terrain. */
export class ReplicaResidentialPaving {
  readonly root=new Group();
  private readonly material=new MeshStandardMaterial({map:atlas(),roughness:.97,vertexColors:true,
    polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
  private readonly mesh=new Mesh(new BufferGeometry(),this.material);
  private lastKey='';
  private lastVersion=-1;

  constructor(private readonly groundAt:GroundAt,private readonly clearance?:Clearance,private readonly isWet?:IsWet){
    this.root.name='Replica residential driveways and paths';
    this.root.add(this.mesh);
    this.mesh.visible=false;
    this.mesh.receiveShadow=true;
  }

  update(x:number,z:number,tiles:ReadonlyMap<string,Resident>,tileVersion:number,enabled:boolean){
    this.root.visible=enabled;
    if(!enabled)return;
    const key=`${Math.floor(x/12)}:${Math.floor(z/12)}`;
    if(key===this.lastKey&&tileVersion===this.lastVersion)return;
    this.lastKey=key;
    this.lastVersion=tileVersion;
    const candidates:{candidate:DoorPath;distance:number}[]=[];
    const seen=new Set<number>();
    for(const {data} of tiles.values()){
      if(!data)continue;
      const plans=residentialPaths(data);
      for(const candidate of plans){
        const [a,,b]=candidate.door.point;
        const distance=(x-a)**2+(z-b)**2;
        if(distance<viewRange**2&&!seen.has(candidate.door.id)){
          candidates.push({candidate,distance});
          seen.add(candidate.door.id);
        }
      }
    }
    candidates.sort((a,b)=>a.distance-b.distance||a.candidate.door.id-b.candidate.door.id);
    const points:number[]=[],indices:number[]=[],uvs:number[]=[],colors:number[]=[];
    let accepted=0;
    for(const {candidate} of candidates.slice(0,maxPaths*4)){
      if(accepted>=maxPaths)break;
      for(const path of candidate.paths) {
        const sample=this.sample(path,candidate.door.point[1],candidate.roads);
        if(!sample)continue;
        const offset=points.length/3;
        const tint=new Color(path.color);
        for(let i=0;i<sample.length;i++){
          const [x1,y1,z1,u,v]=sample[i];
          const atMouth=i+3>=sample.length;
          const lift=path.driveway?(atMouth?.018:u===.5?.053:.026):.038;
          points.push(x1,y1+lift,z1);
          uvs.push(u,v);
          const scuff=path.driveway?(u===.5?.98:.88):(u===.5?.95:1);
          colors.push(tint.r*scuff,tint.g*scuff,tint.b*scuff);
          if(i%3===0&&i+3<sample.length)for(let strip=0;strip<2;strip++){
            const a=offset+i+strip;
            indices.push(a,a+3,a+1,a+3,a+4,a+1);
          }
        }
        accepted++;
        break;
      }
    }
    this.mesh.geometry.dispose();
    this.mesh.geometry=new BufferGeometry();
    this.mesh.visible=points.length>0;
    if(!this.mesh.visible)return;
    this.mesh.geometry.setAttribute('position',new Float32BufferAttribute(points,3));
    this.mesh.geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
    this.mesh.geometry.setAttribute('uv',new Float32BufferAttribute(uvs,2));
    this.mesh.geometry.setIndex(indices);
    this.mesh.geometry.computeVertexNormals();
    this.mesh.geometry.computeBoundingSphere();
  }

  private sample(path:Path,referenceY:number,roads:readonly Road[]):[number,number,number,number,number][]|null{
    const dx=path.end.x-path.start.x,dz=path.end.z-path.start.z,length=Math.hypot(dx,dz);
    if(length<2.6)return null;
    const nx=dz/length,nz=-dx/length;
    const stations=Math.min(sampleCap,Math.ceil(length/1.35));
    const points:[number,number,number,number,number][]=[];
    for(let i=0;i<=stations;i++){
      const f=i/stations,x=path.start.x+f*dx,z=path.start.z+f*dz;
      const flare=path.driveway?Math.max(0,1-(1-f)*length/2.35)**2*.8:0;
      let existingCenter:number|undefined;
      for(const [j,u] of [0,.5,1].entries()){
        const a=x+(u-.5)*(path.width+flare)*nx,b=z+(u-.5)*(path.width+flare)*nz;
        if(roads.some(road=>{
          const center=roadPosition(road,a,b);
          return !!center&&Math.hypot(a-center.x,b-center.z)<road.width*.5+.045;
        }))return null;
        const y=this.groundAt(a,b,referenceY+3.1);
        if(y===undefined||Math.abs(referenceY-y)>2.9||this.isWet?.(a,b))return null;
        if(i>0&&Math.abs(y-points[(i-1)*3+j][1])>.53)return null;
        if(existingCenter!==undefined&&Math.abs(y-existingCenter)>.56)return null;
        if(this.clearance&&!this.clearance(a,y,b))return null;
        existingCenter=y;
        points.push([a,y,b,u,(f*length+.25)/1.8]);
      }
    }
    return points;
  }

  dispose(){
    this.mesh.geometry.dispose();
    this.material.map?.dispose();
    this.material.dispose();
    this.root.removeFromParent();
  }
}
