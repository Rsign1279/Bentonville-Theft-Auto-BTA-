import {selectAerialTiles,type AerialView} from './replicaAerial';
/** Self-contained Three.js + Rapier adapter. The host owns both worlds and the fixed tick. */
import * as THREE from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import RAPIER from '@dimforge/rapier3d-compat';
import {buildReplicaWaterBed} from './replicaWaterBed';
import type {ParkedActor,ParkedSlice} from './replicaParked';
import {ReplicaParkedArtwork} from './replicaParkedArtwork';
import {bakedTownLayers, bakedTownPath, mountBakedArchitecture, mountBakedParcels,
  readBakedTownIndex, withBakedArtworkDeadline, type BakedTownIndex, type BakedTownLayer} from './replicaBakedTown';

export type XZ = [x:number, z:number];
export type XYZ = [x:number, y:number, z:number];
type Segment = {id:number; way:number; a:XZ; b:XZ; width:number};
export type Road = Segment & {name:string; kind:string; oneWay:boolean; limit:number};
export type Sidewalk = Segment & {kind:string};
export type Lane = {id:number; road:number; reverse:boolean; index:number; a:XZ; b:XZ; next:number[]};
export type Control = {id:number; at:XZ; kind:'signal'|'stop'; mast:boolean; direction:XZ};
export type Door = {
  id:number; key:string; name?:string; kind:string; point:XYZ; normal:XZ; width:number; trigger:number; entry:XYZ;
  rooms:[template:string,x:number,y:number,z:number,yaw:number][];
};
export type Water = {id:number; kind:'pool'|'lake'|'seasonal'|'creek'; top:[XYZ,XYZ,XYZ]; depth:number; interior?:number};
export type Spawn = {id:string; kind:'walk'|'drive'; at:XZ; y:number; yaw:number; segment:number};
export interface Navigation {
  id:string; roads:Road[]; lanes:Lane[]; sidewalks:Sidewalk[]; controls:Control[]; doors:Door[]; water:Water[];
}
// Expand each cell by the standard interaction radius at build time. A prompt
// then needs one lookup, with the original door order preserved on ties.
const doorReach=4,doorCell=(value:number)=>Math.floor(value/16);
const doorKey=(x:number,z:number)=>x*65536+z;
const doorIndexes=new WeakMap<Door[],Map<number,Door[]>>();
function localDoors(doors:Door[],x:number,z:number,reach:number){
  if(reach>doorReach||doors.length<24)return doors;
  let cells=doorIndexes.get(doors);
  if(!cells){
    cells=new Map();
    for(const door of doors){
      const [a,,b]=door.point;
      // Avoid a non-advancing cell loop for malformed archive coordinates.
      if(!Number.isSafeInteger(doorCell(a))||!Number.isSafeInteger(doorCell(b)))return doors;
      for(let i=doorCell(a-doorReach);i<=doorCell(a+doorReach);i++){
        for(let j=doorCell(b-doorReach);j<=doorCell(b+doorReach);j++){
          const key=doorKey(i,j),bucket=cells.get(key);
          if(bucket)bucket.push(door);else cells.set(key,[door]);
        }
      }
    }
    doorIndexes.set(doors,cells);
  }
  return cells.get(doorKey(doorCell(x),doorCell(z)))??emptyDoors;
}
const emptyDoors:Door[]=[];
const waterCellSize=24;
const groundCacheSize=4096;
const roadProbeCell=8;
const bakedIndexDeadline=5000;
const bakedTileDeadline=10000;
type WaterCells=Map<number,Map<number,Water[]>>;
type RoadProbeGrid={x:number;z:number;width:number;height:number;occupied:Uint8Array};

function indexRoadProbes(points:Float32Array,faces:Uint32Array):RoadProbeGrid|undefined{
  let minX=Infinity,minZ=Infinity,maxX=-Infinity,maxZ=-Infinity;
  for(let i=0;i<points.length;i+=3){
    minX=Math.min(minX,points[i]);maxX=Math.max(maxX,points[i]);
    minZ=Math.min(minZ,points[i+2]);maxZ=Math.max(maxZ,points[i+2]);
  }
  // Pad triangle bounds before quantizing. This includes both sides of a
  // cell boundary and the rounded native ray origin at tile edges.
  const pad=.025;
  const x=Math.floor((minX-pad)/roadProbeCell),z=Math.floor((minZ-pad)/roadProbeCell);
  const width=Math.floor((maxX+pad)/roadProbeCell)-x+1;
  const height=Math.floor((maxZ+pad)/roadProbeCell)-z+1;
  if(width<1||height<1||width*height>131072)return;
  const occupied=new Uint8Array(width*height);
  for(let i=0;i<faces.length;i+=3){
    const a=faces[i]*3,b=faces[i+1]*3,c=faces[i+2]*3;
    const x0=Math.floor((Math.min(points[a],points[b],points[c])-pad)/roadProbeCell)-x;
    const x1=Math.floor((Math.max(points[a],points[b],points[c])+pad)/roadProbeCell)-x;
    const z0=Math.floor((Math.min(points[a+2],points[b+2],points[c+2])-pad)/roadProbeCell)-z;
    const z1=Math.floor((Math.max(points[a+2],points[b+2],points[c+2])+pad)/roadProbeCell)-z;
    for(let row=z0;row<=z1;row++)occupied.fill(1,row*width+x0,row*width+x1+1);
  }
  return {x,z,width,height,occupied};
}
function indexWater(waters:readonly Water[]):WaterCells{
  const cells:WaterCells=new Map();
  for(const water of waters){
    const [a,b,c]=water.top;
    const x0=Math.floor((Math.min(a[0],b[0],c[0])-.002)/waterCellSize);
    const x1=Math.floor((Math.max(a[0],b[0],c[0])+.002)/waterCellSize);
    const z0=Math.floor((Math.min(a[2],b[2],c[2])-.002)/waterCellSize);
    const z1=Math.floor((Math.max(a[2],b[2],c[2])+.002)/waterCellSize);
    for(let x=x0;x<=x1;x++){
      let row=cells.get(x);
      if(!row){row=new Map();cells.set(x,row);}
      for(let z=z0;z<=z1;z++){
        let bucket=row.get(z);
        if(!bucket){bucket=[];row.set(z,bucket);}
        bucket.push(water);
      }
    }
  }
  return cells;
}

export interface Tile {
  id:string; i:number; j:number; bounds:[...XYZ,...XYZ];
  near:string; far:string; collision:string; data:string;
  bytes:Record<"near"|"far"|"collision"|"data",number>;
  sha256:Record<"near"|"far"|"collision"|"data",string>;
  ranges:Record<string,[start:number,count:number]>;
}
export interface Manifest {
  schema:'bentonville-stream/1'; id:string; size:number; origin:XZ; tiles:Tile[]; spawns:Spawn[];
  landmarks:{id:number;name:string;point:XYZ}[]; rooms:number;
  counts:Record<Exclude<keyof Navigation,'id'>,number>;
}
export type ReplicaRoofCollision = {points:Float32Array;faces:Uint32Array};

export interface Options {
  root:THREE.Object3D;
  world:RAPIER.World;
  near?:number;
  far?:number;
  margin?:number;
  concurrency?:number;
  fetch?:typeof fetch;
  bakedArtwork?:boolean;
  /** Called after fixed colliders are added or removed. */
  onCollidersChanged?:()=>void;
  prepareModel?:(scene:THREE.Group,lod:Resident['lod'],data?:Navigation,tileId?:string,
    roofSurvey?:readonly THREE.Mesh[])=>ReplicaRoofCollision|void;
}
export type Resident = {
  lod:'near'|'far'; scene:THREE.Group; data?:Navigation; colliders:Map<string,RAPIER.Collider>; bed?:THREE.Group;
  sourceSurfaceNodes?:[THREE.Object3D,boolean][];
  bakedStyle?:boolean;
  bakedLayers?:readonly BakedTownLayer[];
};
type ParkedTile = {
  points:Float32Array;
  faces:Uint32Array;
  nodes:Map<number,THREE.Mesh>;
  original:Map<number,Uint16Array|Uint32Array>;
  instances:Map<number,Map<number,THREE.Matrix4>>;
  checked:WeakSet<ParkedSlice>;
  artwork?:ReplicaParkedArtwork;
};

function parkedGeometry<T extends Uint16Array|Uint32Array>(faces:T,removed:ReadonlySet<number>){
  const filtered=faces.slice();
  let count=0;
  for(let i=0;i<faces.length;i+=3){
    if(removed.has(i/3))continue;
    filtered[count++]=faces[i];filtered[count++]=faces[i+1];filtered[count++]=faces[i+2];
  }
  return filtered.subarray(0,count) as T;
}

function freeModel(root:THREE.Object3D, retained?:THREE.Object3D){
  root.removeFromParent();
  const textures=new Set<THREE.Texture>(), materials=new Set<THREE.Material>();
  const geometries=new Set<THREE.BufferGeometry>();
  root.traverse(node=>{
    if(node instanceof THREE.InstancedMesh)node.dispose();
    if(!(node instanceof THREE.Mesh))return;
    geometries.add(node.geometry);
    for(const mat of [node.material].flat())materials.add(mat);
  });
  for(const mat of materials)for(const value of Object.values(mat))if(value instanceof THREE.Texture)textures.add(value);
  const sharedImages=new Set<unknown>();
  retained?.traverse(node=>{
    if(!(node instanceof THREE.Mesh))return;
    geometries.delete(node.geometry);
    for(const material of [node.material].flat()){
      materials.delete(material);
      for(const value of Object.values(material))if(value instanceof THREE.Texture){
        textures.delete(value);
        sharedImages.add(value.image);
      }
    }
  });
  for(const material of materials)material.dispose();
  for(const tex of textures){
    if(!sharedImages.has(tex.image))tex.image?.close?.();
    tex.dispose();
  }
  for(const geo of geometries)geo.dispose();
}

/** Ranges are in triangles. Compact each range to avoid copying all vertices per collider. */
export function decodeCollision(buf:ArrayBuffer,ranges:Tile['ranges']){
  if(buf.byteLength<8)throw Error('Missing collision header');
  const header=new DataView(buf);
  const nv=header.getUint32(0,true), nf=header.getUint32(4,true);
  if(!nv || !nf || 8+12*(nv+nf)!==buf.byteLength)throw Error('Invalid collision length');
  const xyz=new Float32Array(buf,8,nv*3), indices=new Uint32Array(buf,8+12*nv,nf*3);
  if(!xyz.every(Number.isFinite))throw Error('Non-finite collision vertex');
  const used=new Uint32Array(nv);
  const result=new Map<string,{points:Float32Array; faces:Uint32Array}>();
  let cursor=0;
  for(const [key,[start,count]] of Object.entries(ranges).sort((a,b)=>a[1][0]-b[1][0])){
    if(!Number.isInteger(count) || start!==cursor || count<1 || start+count>nf)throw Error('Invalid range '+key);
    used.fill(0);
    const faces=indices.slice(3*start,3*(start+count));
    let n=0;
    for(let i=0;i<faces.length;i++){
      const v=faces[i];
      if(v>=nv)throw Error('Invalid collision index');
      if(!used[v])used[v]=++n;
      faces[i]=used[v]-1;
    }
    const points=new Float32Array(n*3);
    for(let v=0;v<nv;v++)if(used[v]){
      const offset=(used[v]-1)*3;
      for(let j=0;j<3;j++)points[offset+j]=xyz[3*v+j];
    }
    result.set(key,{points,faces});
    cursor+=count;
  }
  if(cursor!==nf)throw Error('Incomplete collision ranges');
  return result;
}

/** Test a horizontal location against a prism, then compare Y to [bed, surface]. */
export function sampleWater(w:Water,x:number,z:number){
  const [a,b,c]=w.top, dx=x-a[0], dz=z-a[2];
  const bx=b[0]-a[0],bz=b[2]-a[2],cx=c[0]-a[0],cz=c[2]-a[2];
  const det=bz*cx-bx*cz;
  if(!det)return;
  const u=(dz*cx-dx*cz)/det,v=(dx*bz-dz*bx)/det;
  if(u < -1e-9 || v < -1e-9 || u+v > 1+1e-9)return;
  const surface=a[1]+u*(b[1]-a[1])+v*(c[1]-a[1]);
  return {volume:w,surface,bed:surface-w.depth};
}

type Work = {
  id:string; lod:Resident['lod']; baked:boolean; controller:AbortController;
  run:()=>Promise<void>; promise:Promise<void>; done:()=>void;
};

export class BentonvilleStream {
  private readonly live=new Map<string,Resident>();
  readonly tiles:ReadonlyMap<string,Resident>=this.live;
  get streaming(){return this.pending.size;}
  get retryDue(){
    const now=performance.now();
    for(const {at} of this.retries.values())if(at<=now)return true;
    return false;
  }
  tileVersion=0;
  private readonly surfaces=new Map<number,'terrain'|'roads'>();
  private readonly groundRay=new RAPIER.Ray({x:0,y:0,z:0},{x:0,y:-1,z:0});
  private groundOwnerVersion=-1;
  private groundOwner?:{terrain:RAPIER.Collider;roads?:RAPIER.Collider;roadGrid?:RoadProbeGrid};
  private readonly roadMeshes=new WeakMap<RAPIER.Collider,{points:Float32Array;faces:Uint32Array}>();
  private readonly roadGrids=new WeakMap<RAPIER.Collider,RoadProbeGrid|undefined>();
  private readonly groundCacheKeys=new Float64Array(groundCacheSize*3);
  private readonly groundCacheHeight=new Float64Array(groundCacheSize);
  private readonly groundCacheVersion=new Uint32Array(groundCacheSize);
  private readonly waterCells=new WeakMap<Navigation,WaterCells>();
  private showWaterBeds=false;
  private readonly parkedTiles=new WeakMap<Resident,ParkedTile>();
  private readonly absentCars=new Map<number,readonly ParkedSlice[]>();
  private readonly parkedArtworkIndex=new Map<string,ParkedActor[]>();
  private parkedArtworkEnabled=false;
  readonly supportsGround=(c:RAPIER.Collider)=>this.surfaces.has(c.handle);
  /** The survey terrain carries water surface films. Roads and bridge meshes remain solid while swimming. */
  readonly supportsTerrain=(c:RAPIER.Collider)=>this.surfaces.get(c.handle)==='terrain';
  private readonly pending=new Map<string,Work>();
  private readonly retries=new Map<string,{count:number;at:number}>();
  private readonly queue:Work[]=[];
  private revision=0;
  private running=0;
  private closed=false;
  private readonly gltf=new GLTFLoader();
  private bakedGltf?:Promise<GLTFLoader>;
  private bakedArtwork:boolean;
  private bakedPlan?:Promise<ReadonlyMap<BakedTownLayer,BakedTownIndex>>;
  private refreshArtwork=false;
  get artworkRefresh(){return this.refreshArtwork;}
  private readonly near:number;
  private readonly far:number;
  private readonly margin:number;
  private readonly concurrency:number;

  static async open(url:string|URL,options:Options){
    const base=new URL(url,globalThis.location?.href);
    const response=await (options.fetch??fetch)(base);
    if(!response.ok)throw Error('Cannot read manifest: '+response.status);
    const manifest:Manifest=await response.json();
    if(manifest.schema!=='bentonville-stream/1' || !manifest.tiles?.length ||
       new Set(manifest.tiles.map(t=>t.id)).size!==manifest.tiles.length)throw Error('Invalid replica manifest');
    return new BentonvilleStream(manifest,base,options);
  }

  readonly manifest:Manifest;
  private readonly base:URL;
  private readonly options:Options;

  private constructor(manifest:Manifest,base:URL,options:Options){
    this.manifest=manifest;
    this.base=base;
    this.options=options;
    this.bakedArtwork=!!options.bakedArtwork;
    this.near=options.near??220;
    this.far=options.far??720;
    this.margin=options.margin??45;
    this.concurrency=options.concurrency??2;
    if(!Number.isFinite(this.near+this.far+this.margin) || this.near<0 || this.far<this.near ||
       this.margin<0 || !Number.isInteger(this.concurrency) || this.concurrency<1)throw Error('Invalid streaming options');
  }

  private async request(path:string,hash:string,signal?:AbortSignal,length?:number){
    const response=await (this.options.fetch??fetch)(new URL(path,this.base),{signal});
    if(!response.ok)throw Error(path+' returned '+response.status);
    const bytes=await response.arrayBuffer();
    if(length!==undefined && bytes.byteLength!==length)throw Error('Wrong length for '+path);
    if(globalThis.crypto?.subtle){
      const actual=new Uint8Array(await crypto.subtle.digest('SHA-256',bytes));
      if(Array.from(actual,b=>b.toString(16).padStart(2,'0')).join('')!==hash)
        throw Error('Checksum mismatch for '+path);
    }
    return bytes;
  }

  setBakedArtwork(enabled:boolean){
    if(enabled===this.bakedArtwork)return;
    this.bakedArtwork=enabled;
    this.refreshArtwork=true;
  }

  private loadBakedPlan(){
    return this.bakedPlan??=(async ()=>{
      const layouts=new Map<BakedTownLayer,BakedTownIndex>();
      // The replacements refer to numeric glTF nodes in this exact archived world.
      if(this.manifest.id!=='bta6-1c53c2cf925054341eb0')return layouts;
      const tileIds=new Set(this.manifest.tiles.map(tile=>tile.id));
      await Promise.all(bakedTownLayers.map(async layer=>{
        try{
          const index=await withBakedArtworkDeadline(bakedIndexDeadline,async signal=>{
            const response=await (this.options.fetch??fetch)(new URL(`${layer}/index.json`,this.base),{cache:'no-cache',signal});
            if(response.status===404)return;
            if(!response.ok)throw Error(`Index returned ${response.status}`);
            return readBakedTownIndex(await response.json(),tileIds);
          });
          if(index)layouts.set(layer,index);
        }catch(error){console.warn(`Using archive visuals for ${layer}.`,error);}
      }));
      return layouts;
    })();
  }

  private async readBakedArtwork(tile:Tile,lod:Resident['lod'],signal:AbortSignal){
    if(signal.aborted)return [];
    let plan:ReadonlyMap<BakedTownLayer,BakedTownIndex>;
    try{
      // Neighbouring tiles share this bounded index read. Cancelling one
      // tile releases its own waiter while other tiles can use the result.
      const shared=this.loadBakedPlan();
      plan=await withBakedArtworkDeadline(bakedIndexDeadline,()=>shared,signal);
    }catch(error){
      if(!signal.aborted)console.warn(`Using archive visuals for ${tile.id}.`,error);
      return [];
    }
    return Promise.all(bakedTownLayers.map(async layer=>{
      const file=plan.get(layer)?.get(tile.id)?.[lod];
      if(!file||signal.aborted)return;
      const path=`${bakedTownPath(layer,tile.id,lod)}?v=${file.sha256.slice(0,16)}`;
      try{
        const bytes=await withBakedArtworkDeadline(bakedTileDeadline,
          artworkSignal=>this.request(path,file.sha256,artworkSignal,file.bytes),signal);
        return {layer,bytes};
      }
      catch(error){if(!signal.aborted)console.warn(`Using archive visuals for ${tile.id} ${layer}.`,error);}
    }));
  }

  private bakedLoader(){
    return this.bakedGltf??=import('three/addons/libs/meshopt_decoder.module.js').then(({MeshoptDecoder})=>
      new GLTFLoader().setMeshoptDecoder(MeshoptDecoder));
  }

  /** Available separately so route planning does not require loading GLBs. */
  async readData(t:Tile,signal?:AbortSignal):Promise<Navigation>{
    const bytes=await this.request(t.data,t.sha256.data,signal,t.bytes.data);
    const data:Navigation=JSON.parse(new TextDecoder().decode(bytes));
    if(data.id!==t.id)throw Error('Wrong navigation tile '+t.id);
    return data;
  }

  private release(tile:Resident){
    this.parkedTiles.get(tile)?.artwork?.dispose();
    for(const c of tile.colliders.values()){
      this.surfaces.delete(c.handle);
      this.options.world.removeCollider(c,false);
    }
    freeModel(tile.scene);
  }

  /** The fleet registers source artwork only after validating the package identity. */
  registerParkedArtwork(actors:readonly ParkedActor[]){
    if(this.closed)return;
    this.parkedArtworkIndex.clear();
    for(const actor of actors){
      // Artwork is owned by one resident tile. The ordinary stock path can
      // still lease multi-tile parked actors if a future release has them.
      if(actor.slices.length!==1)continue;
      const {tile}=actor.slices[0],bucket=this.parkedArtworkIndex.get(tile)??[];
      bucket.push(actor);
      this.parkedArtworkIndex.set(tile,bucket);
    }
    for(const [id,resident] of this.live){
      const state=this.parkedTiles.get(resident);
      if(!state||!this.parkedArtworkEnabled&&!state.artwork)continue;
      state.artwork?.dispose();
      state.artwork=undefined;
      this.refreshParkedArtwork(id,resident,state);
    }
  }

  setParkedArtworkEnabled(enabled:boolean){
    if(this.closed||enabled===this.parkedArtworkEnabled)return;
    this.parkedArtworkEnabled=enabled;
    for(const [id,resident] of this.live){
      const state=this.parkedTiles.get(resident);
      if(state)this.refreshParkedArtwork(id,resident,state);
    }
  }

  updateParkedArtworkView(x:number,y:number,z:number,frustum?:THREE.Frustum){
    if(!this.parkedArtworkEnabled)return;
    for(const tile of this.live.values())this.parkedTiles.get(tile)?.artwork?.view(x,y,z,frustum);
  }

  private removedParkedSlices(id:string,state:ParkedTile){
    return [...this.absentCars.values()].flatMap(slices=>slices.filter(slice=>slice.tile===id&&this.canHideParked(state,slice)));
  }

  private refreshParkedArtwork(id:string,tile:Resident,state:ParkedTile){
    if(this.parkedArtworkEnabled&&!state.artwork){
      const actors=this.parkedArtworkIndex.get(id)?.filter(actor=>this.canHideParked(state,actor.slices[0]));
      if(actors?.length){
        const surfaces=[tile.colliders.get('terrain'),tile.colliders.get('roads')];
        state.artwork=new ReplicaParkedArtwork(actors,(x,z,ceiling)=>{
          const ray=new RAPIER.Ray({x,y:ceiling,z},{x:0,y:-1,z:0});
          let distance=Infinity;
          for(const surface of surfaces){
            const hit=surface?.castRay(ray,.64,false)??-1;
            if(hit>=0)distance=Math.min(distance,hit);
          }
          return Number.isFinite(distance)?ceiling-distance:undefined;
        });
        tile.scene.add(state.artwork.root);
      }
    }
    const hidden=this.removedParkedSlices(id,state);
    if(state.artwork){
      state.artwork.update(this.absentCars,this.parkedArtworkEnabled);
      if(this.parkedArtworkEnabled)for(const actor of state.artwork.actors)hidden.push(actor.slices[0]);
    }
    this.applyParkedMeshCuts(state,hidden);
  }

  /** Only source nodes and collider triangles proven identical by the package tool may be suppressed. */
  parkedReady(slices:readonly ParkedSlice[]){
    return slices.length>0&&slices.every(part=>{
      const tile=this.live.get(part.tile);
      return !!tile&&this.canHideParked(this.parkedTiles.get(tile),part);
    });
  }

  private canHideParked(state:ParkedTile|undefined,slice:ParkedSlice){
    if(!state)return false;
    if(state.checked.has(slice))return true;
    if(slice.faces.some(i=>!Number.isInteger(i)||i<0||i>=state.faces.length/3))return false;
    for(const [node,faces] of Object.entries(slice.meshes)){
      const index=state.nodes.get(Number(node))?.geometry.index;
      if(!index||faces.some(i=>!Number.isInteger(i)||i<0||i>=index.count/3))return false;
    }
    const valid=slice.instances.every(([node,i])=>{
      const instance=state.nodes.get(node);
      return instance instanceof THREE.InstancedMesh&&Number.isInteger(i)&&i>=0&&i<instance.count;
    });
    if(valid)state.checked.add(slice);
    return valid;
  }

  setParkedActorSuppressed(id:number,slices:readonly ParkedSlice[],suppressed:boolean,requireReady=true){
    if(suppressed){
      if((requireReady&&!this.parkedReady(slices))||this.absentCars.has(id))return false;
      this.absentCars.set(id,slices);
    }else if(!this.absentCars.delete(id))return false;
    let changed=false;
    for(const {tile} of slices){
      const resident=this.live.get(tile);
      if(resident)changed=this.refreshParked(tile,resident)||changed;
    }
    if(changed)this.options.onCollidersChanged?.();
    return true;
  }

  private refreshParked(id:string,tile:Resident){
    const state=this.parkedTiles.get(tile);
    if(!state)return false;
    this.refreshParkedArtwork(id,tile,state);
    const colliderFaces=new Set(this.removedParkedSlices(id,state).flatMap(slice=>slice.faces));
    const old=tile.colliders.get('fixtures');
    const faces=colliderFaces.size?parkedGeometry(state.faces,colliderFaces):state.faces;
    if(faces.length){
      const flags=RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES|RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES;
      tile.colliders.set('fixtures',this.options.world.createCollider(RAPIER.ColliderDesc.trimesh(state.points,faces,flags).setFriction(.32)));
    }else tile.colliders.delete('fixtures');
    if(old)this.options.world.removeCollider(old,false);
    return true;
  }

  private applyParkedMeshCuts(state:ParkedTile,hidden:readonly ParkedSlice[]){
    const meshFaces=new Map<number,Set<number>>(),instanceIds=new Map<number,Set<number>>();
    for(const slice of hidden){
      for(const [key,faces] of Object.entries(slice.meshes)){
        const node=Number(key),removed=meshFaces.get(node)??new Set<number>();
        faces.forEach(face=>removed.add(face));meshFaces.set(node,removed);
      }
      for(const [node,i] of slice.instances){
        const instances=instanceIds.get(node)??new Set<number>();
        instances.add(i);instanceIds.set(node,instances);
      }
    }
    for(const [node,mesh] of state.nodes){
      if(mesh instanceof THREE.InstancedMesh){
        const hide=instanceIds.get(node);
        const original=state.instances.get(node)??new Map<number,THREE.Matrix4>();
        hide?.forEach(i=>{
          if(original.has(i))return;
          const matrix=new THREE.Matrix4();mesh.getMatrixAt(i,matrix);original.set(i,matrix);
        });
        for(const [i,matrix] of original){
          mesh.setMatrixAt(i,hide?.has(i)?new THREE.Matrix4().makeScale(0,0,0).copyPosition(matrix):matrix);
        }
        if(original.size){state.instances.set(node,original);mesh.instanceMatrix.needsUpdate=true;}
        continue;
      }
      const index=mesh.geometry.index;
      const remove=meshFaces.get(node);
      if(!index||(!state.original.has(node)&&!remove))continue;
      const array=index.array;
      if(!(array instanceof Uint16Array||array instanceof Uint32Array))continue;
      const original=state.original.get(node)??array.slice();
      state.original.set(node,original);
      const kept=remove?parkedGeometry(original,remove):original;
      array.set(kept);index.needsUpdate=true;
      mesh.geometry.setDrawRange(0,kept.length);
    }
  }

  private async load(t:Tile,lod:Resident['lod'],bakedStyle:boolean,signal:AbortSignal){
    const [bytes,data,collision,artwork]=await Promise.all([
      this.request(t[lod],t.sha256[lod],signal,t.bytes[lod]),
      lod==='near'?this.readData(t,signal):undefined,
      lod==='near'?this.request(t.collision,t.sha256.collision,signal,t.bytes.collision):undefined,
      bakedStyle?this.readBakedArtwork(t,lod,signal):undefined,
    ]);
    if(signal.aborted||bakedStyle!==this.bakedArtwork)return;
    const meshes=collision?decodeCollision(collision,t.ranges):undefined;
    const {scene,parser,animations}=await this.gltf.parseAsync(bytes,'');
    if(signal.aborted||bakedStyle!==this.bakedArtwork){ freeModel(scene); return; }
    const current:Resident={lod,scene,data,colliders:new Map(),bakedStyle};
    let retired:THREE.Group|undefined;
    let roofSurvey:readonly THREE.Mesh[]|undefined;
    let retained:Resident|undefined;
    try{
      const bakedLayers:BakedTownLayer[]=[];
      for(const file of artwork??[]){
        if(!file)continue;
        let model:THREE.Group|undefined;
        try{
          const loader=await this.bakedLoader();
          ({scene:model}=await loader.parseAsync(file.bytes,''));
          if(signal.aborted){freeModel(model);break;}
          if(file.layer==='architecture'){
            const replacement=mountBakedArchitecture(scene,model,node=>parser.associations.get(node)?.nodes);
            roofSurvey=replacement.roofSurvey;
            retired=new THREE.Group();
            retired.add(...replacement.retired);
          }else mountBakedParcels(scene,model);
          bakedLayers.push(file.layer);
        }catch(error){
          if(model)freeModel(model,scene);
          if(!signal.aborted)console.warn(`Using archive visuals for ${t.id} ${file.layer}.`,error);
        }
      }
      if(signal.aborted||bakedStyle!==this.bakedArtwork){if(retired)freeModel(retired,scene);freeModel(scene);return;}
      if(bakedLayers.length)current.bakedLayers=bakedLayers;
      const fixtures=meshes?.get('fixtures');
      if(fixtures){
        const nodes=new Map<number,THREE.Mesh>();
        scene.traverse(object=>{
          if(!(object instanceof THREE.Mesh)||!['streetscape','markings','parked'].includes(object.userData.group))return;
          const id=parser.associations.get(object)?.nodes;
          if(id!==undefined)nodes.set(id,object);
        });
        if(nodes.size)this.parkedTiles.set(current,{...fixtures,nodes,original:new Map(),instances:new Map(),checked:new WeakSet()});
      }
      const roof=this.options.prepareModel?.(scene,lod,data,t.id,roofSurvey);
      if(data){
        const bed=buildReplicaWaterBed(data.water,this.manifest.origin,this.manifest.size);
        if(bed){scene.add(bed);current.bed=bed;}
      }
      current.sourceSurfaceNodes=[];
      scene.traverse(node=>{
        if(/^(?:Terrain(?:[ _]|$)|water[ _]\d+(?:[ _]|$)|Surface[ _]ripples(?:[ _]|$))/i.test(node.name))
          current.sourceSurfaceNodes!.push([node,node.visible]);
      });
      this.showBed(current,this.showWaterBeds);
      const live=this.live.get(t.id);
      // Graphics presets change the visual variant. Keep the published floor,
      // roof and fixture handles, including any leased parking slices.
      if(live?.lod===lod){
        retained=live;
        current.colliders=live.colliders;
      }else{
        for(const [kind,{points,faces}] of meshes??[]){
          const desc=RAPIER.ColliderDesc.trimesh(points,faces,
            RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES | RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES);
          const ground=kind==='terrain'||kind==='roads';
          desc.setFriction(ground ? .9 : .32);
          const c=this.options.world.createCollider(desc);
          if(ground)this.surfaces.set(c.handle,kind);
          if(kind==='roads')this.roadMeshes.set(c,{points,faces});
          current.colliders.set(kind,c);
        }
        if(lod==='near'&&roof&&roof.faces.length){
          const flags=RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES|RAPIER.TriMeshFlags.DELETE_DEGENERATE_TRIANGLES;
          current.colliders.set('roof-detail',this.options.world.createCollider(
            RAPIER.ColliderDesc.trimesh(roof.points,roof.faces,flags).setFriction(.75)));
        }
      }
      const suppressFixture=[...this.absentCars.values()].some(slices=>slices.some(slice=>slice.tile===t.id));
      if(suppressFixture&&!retained)this.refreshParked(t.id,current);
      else if(suppressFixture||this.parkedArtworkEnabled){
        const parked=this.parkedTiles.get(current);
        if(parked)this.refreshParkedArtwork(t.id,current,parked);
      }
      // Archive meshes have fixed tile-local transforms. Parked takeovers and
      // vegetation LODs edit instance buffers or swap meshes; generated actors
      // keep their own transforms. Parent/world matrix updates still apply.
      if(!animations.length)scene.traverse(node=>{
        if(!(node instanceof THREE.Mesh)||node instanceof THREE.SkinnedMesh||!parser.associations.has(node))return;
        node.updateMatrix();
        node.matrixAutoUpdate=false;
      });
      this.options.root.add(scene);
    }catch(err){
      if(retired)freeModel(retired,scene);
      if(retained)current.colliders=new Map();
      this.release(current);
      throw err;
    }
    if(retired)freeModel(retired,scene);
    const old=this.live.get(t.id);
    if(retained)retained.colliders=new Map();
    this.live.set(t.id,current);
    this.tileVersion++;
    if(old)this.release(old);
    if(!retained&&(current.colliders.size||old?.colliders.size))this.options.onCollidersChanged?.();
  }

  private pump(){
    while(this.running<this.concurrency && this.queue.length){
      const work=this.queue.shift()!;
      if(work.controller.signal.aborted){ work.done(); continue; }
      this.running++;
      work.run().finally(()=>{this.running--;this.pump();});
    }
  }

  private schedule(t:Tile,lod:Resident['lod'],baked:boolean){
    const controller=new AbortController();
    let done!:()=>void,fail!:(reason:unknown)=>void;
    const promise=new Promise<void>((resolve,reject)=>{ done=resolve; fail=reject; });
    const work:Work={id:t.id,lod,baked,controller,promise,done,run:async()=>{
      try{
        await this.load(t,lod,baked,controller.signal);
        if(!controller.signal.aborted)this.retries.delete(t.id);
        done();
      }
      catch(err){
        if(controller.signal.aborted)done();
        else{
          const count=(this.retries.get(t.id)?.count??0)+1;
          this.retries.set(t.id,{count,at:performance.now()+Math.min(12000,700*2**Math.min(5,count-1))});
          controller.abort(); fail(err);
        }
      }finally{
        if(this.pending.get(t.id)===work)this.pending.delete(t.id);
      }
    }};
    this.pending.set(t.id,work);
    this.queue.push(work);
    return work;
  }

  /** Latest focus wins. A superseded update resolves false. Retain old LOD through a failed swap. */
  async update(x:number,z:number,requiredTile?:string,aerial?:AerialView){
    if(this.closed || !Number.isFinite(x+z))throw Error('Invalid stream update');
    const revision=++this.revision;
    const baked=this.bakedArtwork;
    this.refreshArtwork=false;
    const wants=new Map<string,Resident['lod']>();
    const distances=this.manifest.tiles.map(t=>{
      const b=t.bounds;
      const d=Math.hypot(Math.max(0,b[0]-x,x-b[3]),Math.max(0,b[2]-z,z-b[5]));
      const old=this.live.get(t.id);
      if(t.id===requiredTile||d<=this.near+(old?.lod==='near'?this.margin:0))wants.set(t.id,'near');
      else if(d<=this.far+(old?this.margin:0))wants.set(t.id,'far');
      return {t,d};
    });
    if(aerial){
      const horizon=selectAerialTiles(distances.filter(({t})=>!wants.has(t.id)).map(({t,d})=>({tile:t,distance:d})),x,z,aerial);
      for(const id of horizon)wants.set(id,'far');
    }
    const ordered=distances.filter(({t})=>wants.has(t.id)).sort((a,b)=>
      Number(wants.get(a.t.id)==='far')-Number(wants.get(b.t.id)==='far')||a.d-b.d);
    const priority=new Map(ordered.map(({t},index)=>[t.id,index]));
    for(const [id,work] of this.pending)if(wants.get(id)!==work.lod||work.baked!==baked){
      this.pending.delete(id);
      work.controller.abort();
    }
    for(const id of this.retries.keys())if(!wants.has(id))this.retries.delete(id);
    let evictedColliders=false;
    for(const [id,tile] of this.live)if(!wants.has(id)){
      this.live.delete(id);
      this.tileVersion++;
      this.release(tile);
      if(tile.colliders.size)evictedColliders=true;
    }
    if(evictedColliders)this.options.onCollidersChanged?.();
    const jobs:Work[]=[];
    const now=performance.now();
    for(const {t} of ordered){
      const lod=wants.get(t.id)!;
      const tile=this.live.get(t.id);
      if((tile?.lod!==lod||!!tile.bakedStyle!==baked)&&(this.retries.get(t.id)?.at??0)<=now)
        jobs.push(this.pending.get(t.id)??this.schedule(t,lod,baked));
    }
    this.queue.sort((a,b)=>(priority.get(a.id)??Number.MAX_SAFE_INTEGER)-(priority.get(b.id)??Number.MAX_SAFE_INTEGER));
    this.pump();
    const required=requiredTile===undefined?jobs:jobs.filter(w=>w.id===requiredTile);
    if(requiredTile!==undefined){
      // Let a walking start activate when its own near tile is verified. The
      // same bounded worker queue finishes neighbors in the background.
      for(const work of jobs)if(work.id!==requiredTile)void work.promise.catch(()=>{});
    }
    await Promise.all(required.map(w=>w.promise));
    return !this.closed && revision===this.revision && required.every(w=>!w.controller.signal.aborted) &&
      (!requiredTile||this.live.get(requiredTile)?.lod==='near');
  }

  /** Use after the host has refreshed its Rapier query world with world.step(). */
  groundAt(x:number,z:number,ceiling=200){
    if(this.closed || !Number.isFinite(x+z+ceiling))return;
    // The same stationary points are queried by car proxies, contact patches
    // and interaction poses. The hash picks a slot; matches require exact
    // coordinates and ceiling. The streamed ground is static within a version.
    const hash=Math.imul(x*128,0x9e3779b1)^Math.imul(z*128,0x85ebca6b)^Math.imul(ceiling*128,0xc2b2ae35);
    const slot=(hash^(hash>>>16))&(groundCacheSize-1);
    const key=slot*3, version=this.tileVersion+1;
    if(this.groundCacheVersion[slot]===version&&this.groundCacheKeys[key]===x&&
      this.groundCacheKeys[key+1]===z&&this.groundCacheKeys[key+2]===ceiling){
      const height=this.groundCacheHeight[slot];
      return Number.isNaN(height)?undefined:height;
    }
    const height=this.castGround(x,z,ceiling);
    this.groundCacheVersion[slot]=version;
    this.groundCacheKeys[key]=x;
    this.groundCacheKeys[key+1]=z;
    this.groundCacheKeys[key+2]=ceiling;
    this.groundCacheHeight[slot]=height??NaN;
    return height;
  }

  private findGroundOwner(){
    if(this.surfaces.size===0||this.surfaces.size>2)return;
    for(const tile of this.live.values()){
      const terrain=tile.colliders.get('terrain'),roads=tile.colliders.get('roads');
      if(!terrain||this.surfaces.size!==(roads?2:1))continue;
      if(roads&&!this.roadGrids.has(roads)){
        const mesh=this.roadMeshes.get(roads);
        this.roadGrids.set(roads,mesh&&indexRoadProbes(mesh.points,mesh.faces));
        this.roadMeshes.delete(roads);
      }
      return {terrain,roads,roadGrid:roads&&this.roadGrids.get(roads)};
    }
  }

  private castGround(x:number,z:number,ceiling:number){
    const ray=this.groundRay;
    ray.origin.x=x;ray.origin.y=ceiling;ray.origin.z=z;
    if(this.groundOwnerVersion!==this.tileVersion){
      this.groundOwnerVersion=this.tileVersion;
      this.groundOwner=this.findGroundOwner();
    }
    const owner=this.groundOwner;
    // Far models never own colliders. With only one enabled terrain and
    // road pair, native collider rays find the same nearest ground hit.
    if(owner?.terrain.isEnabled()&&(!owner.roads||owner.roads.isEnabled())){
      const ground=owner.terrain.castRay(ray,500,false);
      const grid=owner.roadGrid;
      if(grid){
        const col=Math.floor(x/roadProbeCell)-grid.x,row=Math.floor(z/roadProbeCell)-grid.z;
        if(col<0||col>=grid.width||row<0||row>=grid.height||!grid.occupied[row*grid.width+col]){
          return ground<0?undefined:ceiling-ground;
        }
      }
      const road=owner.roads?.castRay(ray,ground<0?500:ground,false)??-1;
      const hit=road<0?ground:road;
      return hit<0?undefined:ceiling-hit;
    }
    const hit=this.options.world.castRay(ray,500,false,undefined,undefined,undefined,undefined,this.supportsGround);
    return hit ? ceiling-hit.timeOfImpact : undefined;
  }

  /** Exterior interaction. Coordinates are the character's feet in world metres. */
  nearbyDoor([x,y,z]:XYZ,reach=3.5){
    if(!Number.isFinite(x+y+z+reach)||reach<=0)return;
    let best:Door|undefined;
    for(const tile of this.live.values())if(tile.data)for(const door of localDoors(tile.data.doors,x,z,reach)){
      const [a,h,b]=door.point,[nx,nz]=door.normal;
      if(Math.abs(y-h)>1.2 || (x-a)*nx+(z-b)*nz<0)continue;
      const distance=Math.hypot(x-a,z-b);
      if(distance<reach){best=door;reach=distance;}
    }
    return best;
  }

  /** Optional walking trigger. Host still owns interaction, interior physics and exit. */
  crossedDoor([x,y,z]:XYZ,[tx,ty,tz]:XYZ){
    if(!Number.isFinite(x+y+z+tx+ty+tz))return;
    let best:Door|undefined,first=Infinity;
    for(const tile of this.live.values())if(tile.data)for(const door of tile.data.doors){
      const [a,h,b]=door.point,[nx,nz]=door.normal;
      const approach=(x-tx)*nx+(z-tz)*nz;
      if(approach<=1e-8)continue;
      const t=((x-a)*nx+(z-b)*nz-door.trigger)/approach;
      if(t<0 || t>1 || t>=first || Math.abs(y+(ty-y)*t-h)>1.2)continue;
      const offset=(x-a+t*(tx-x))*nz-(z-b+t*(tz-z))*nx;
      if(Math.abs(offset)>Math.max(.14,door.width*.5-.095))continue;
      best=door;first=t;
    }
    return best;
  }

  setWaterBedsVisible(visible:boolean){
    if(visible===this.showWaterBeds)return;
    this.showWaterBeds=visible;
    for(const tile of this.live.values())this.showBed(tile,visible);
  }

  private showBed(tile:Resident,submerged:boolean){
    if(tile.bed)tile.bed.visible=submerged;
    for(const [node,visible] of tile.sourceSurfaceNodes??[])node.visible=visible&&!submerged;
  }

  waterAt(x:number,z:number,interior?:number){
    if(!Number.isFinite(x+z))return;
    const column=Math.floor(x/waterCellSize),row=Math.floor(z/waterCellSize);
    for(const tile of this.live.values()){
      const data=tile.data;
      if(!data)continue;
      let index=this.waterCells.get(data);
      if(!index){index=indexWater(data.water);this.waterCells.set(data,index);}
      const bucket=index.get(column)?.get(row);
      if(!bucket)continue;
      for(const water of bucket){
        if(water.interior!==interior)continue;
        const hit=sampleWater(water,x,z);
        if(hit)return hit;
      }
    }
  }

  dispose(){
    this.closed=true;
    this.groundOwner=undefined;
    for(const w of this.pending.values()){w.controller.abort();w.done();}
    this.pending.clear();
    this.queue.length=0;
    let releasedColliders=false;
    for(const tile of this.live.values()){
      if(tile.colliders.size)releasedColliders=true;
      this.release(tile);
    }
    this.live.clear();
    if(releasedColliders)this.options.onCollidersChanged?.();
  }
}
