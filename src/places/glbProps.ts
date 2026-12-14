// Round seven, package D: Medium+ street props from public/props/props.glb.
// The pack was authored offline in Sculta (tools/props/*.sc, build tool only;
// see tools/props/build.mjs) and holds one primitive per prop LOD with
// COLOR_0 (rgb linear base colour, a = bucket code). This file loads it once,
// lazily (places is itself a lazy Medium+ chunk, so Low never fetches it), and
// appends a prop's triangles into a Kit's existing buckets, so a place still
// costs the same draws. Until the pack arrives, or if it fails, props.ts keeps
// drawing the old box props. Collision solids stay as layout.ts defines them.
//
// LOD: every appended prop carries both LODs back to back in its bucket's
// vertex stream. attachPropLods() turns each affected bucket mesh into an
// indexed mesh whose index buffer always holds the place's own geometry and,
// per prop, either its LOD0 or LOD1 range (LOD1 beyond 40 m, with a 4 m
// hysteresis band). The index is rewritten only when a prop crosses over.
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {Bucket,Frame,Kit} from './kit';

export const propNames=['bench','bikerack','bin','bollard','boulder_a','boulder_b','hydrant','lightpole','mailbox','picnic','planter','shelter','signboard','signpost'] as const;
export type PropName=typeof propNames[number];

/** LOD1 beyond this horizontal distance (m) from the camera; LOD0 again inside lodRange - lodBand. */
export const lodRange=40,lodBand=4;

type PropBucket='matte'|'sheen'|'lit';
/** Expanded triangles of one bucket: 9 position, 9 normal, 9 colour floats per triangle. */
type Tris={p:Float32Array;n:Float32Array;c:Float32Array};
type PropLod={parts:Partial<Record<PropBucket,Tris>>;triangles:number;min:T.Vector3;max:T.Vector3};
export type PropPack={readonly props:ReadonlyMap<PropName,readonly [PropLod,PropLod]>;readonly bytes:number};

export type PropStatus='boxes'|'loading'|'glb'|'failed';
let pack:PropPack|undefined,pending:Promise<PropPack|undefined>|undefined,status:PropStatus='boxes';

/** The loaded pack, or undefined (box props) while it loads or after a failure. */
export function propPack(){return pack}
export function propStatus(){return status}

const bucketOf=(code:number):PropBucket=>code>.83?'matte':code>.33?'sheen':'lit';

/**
 * Splits one mesh into expanded per-bucket triangle lists in model space.
 * Quantized meshes (normalized int attributes) carry a node transform: it is
 * applied here on the dequantized values (writing back into the int
 * attributes would clamp them).
 */
function splitLod(geometry:T.BufferGeometry,matrix:T.Matrix4):PropLod{
  const pos=geometry.getAttribute('position'),nrm=geometry.getAttribute('normal'),col=geometry.getAttribute('color');
  if(!pos||!nrm||!col||col.itemSize!==4)throw new Error('prop mesh needs position, normal and a 4-component COLOR_0');
  const index=geometry.getIndex(),count=index?index.count:pos.count;
  const lists:Record<PropBucket,number[][]>={matte:[[],[],[]],sheen:[[],[],[]],lit:[[],[],[]]};
  const normalMatrix=new T.Matrix3().getNormalMatrix(matrix),v3=new T.Vector3();
  const min=new T.Vector3(Infinity,Infinity,Infinity),max=new T.Vector3(-Infinity,-Infinity,-Infinity);
  for(let t=0;t<count;t+=3){
    const v=[0,1,2].map(k=>index?index.getX(t+k):t+k);
    const out=lists[bucketOf(col.getW(v[0]))];
    for(const i of v){
      v3.fromBufferAttribute(pos,i).applyMatrix4(matrix);
      out[0].push(v3.x,v3.y,v3.z);min.min(v3);max.max(v3);
      v3.fromBufferAttribute(nrm,i).applyMatrix3(normalMatrix).normalize();
      out[1].push(v3.x,v3.y,v3.z);
      out[2].push(col.getX(i),col.getY(i),col.getZ(i));
    }
  }
  const parts:Partial<Record<PropBucket,Tris>>={};
  for(const b of ['matte','sheen','lit'] as PropBucket[]){
    const [p,n,c]=lists[b];
    if(p.length)parts[b]={p:new Float32Array(p),n:new Float32Array(n),c:new Float32Array(c)};
  }
  return {parts,triangles:count/3,min,max};
}

/** Parses the pack (exported for tests; the game calls loadPropPack). */
export async function parsePropPack(buffer:ArrayBuffer):Promise<PropPack>{
  const loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
  const gltf=await new Promise<{scene:T.Object3D}>((resolve,reject)=>loader.parse(buffer,'',resolve as (g:unknown)=>void,reject));
  gltf.scene.updateMatrixWorld(true);
  const found=new Map<string,T.Mesh>();
  gltf.scene.traverse(o=>{if((o as T.Mesh).isMesh)found.set(o.name,o as T.Mesh)});
  const props=new Map<PropName,readonly [PropLod,PropLod]>();
  for(const name of propNames){
    const lods=[0,1].map(level=>{
      const mesh=found.get(`${name}_lod${level}`);
      if(!mesh)throw new Error(`props.glb lacks ${name}_lod${level}`);
      return splitLod(mesh.geometry,mesh.matrixWorld);
    }) as unknown as [PropLod,PropLod];
    props.set(name,lods);
  }
  gltf.scene.traverse(o=>{const m=o as T.Mesh;if(m.isMesh){m.geometry.dispose();for(const x of [m.material].flat())x.dispose()}});
  return {props,bytes:buffer.byteLength};
}

/** Fetches and parses the pack once; resolves undefined on failure (box props stay). */
export function loadPropPack(baseUrl:string):Promise<PropPack|undefined>{
  if(pending)return pending;
  status='loading';
  pending=(async()=>{
    try{
      const response=await fetch(`${baseUrl}props/props.glb`);
      if(!response.ok)throw new Error(`props.glb ${response.status}`);
      pack=await parsePropPack(await response.arrayBuffer());
      status='glb';
      return pack;
    }catch(error){
      status='failed';
      console.warn('places: prop pack unavailable, keeping box props',error);
      return undefined;
    }
  })();
  return pending;
}

/** Test hook: set or clear the pack directly. */
export function setPropPack(next:PropPack|undefined){pack=next;status=next?'glb':'boxes';pending=next?Promise.resolve(next):undefined}

type Range={x:number;z:number;s0:number;n0:number;s1:number;n1:number};
const ranges=new WeakMap<Kit,Map<Bucket,Range[]>>();

export type PlaceOptions={
  /** Uniform scale (boulders). */
  scale?:number;
  /** Lifts every vertex above `above` (m, model space) by `by` (light pole height). */
  stretch?:{above:number;by:number};
  /** Multiplies the prop's colours by this sRGB hex (boulders are authored white). */
  tint?:number;
  /** Night colour of the lit (glow) parts, sRGB hex. */
  night?:number;
};

const tmpColor=new T.Color();
const linear=(hex:number):[number,number,number]=>{tmpColor.setHex(hex,T.SRGBColorSpace);return [tmpColor.r,tmpColor.g,tmpColor.b]};

/**
 * Appends prop `name` (both LODs) into kit `k` at frame f. Returns false when
 * the pack is not loaded, so the caller draws its box version instead.
 */
export function placeProp(k:Kit,name:PropName,f:Frame,opt:PlaceOptions={}):boolean{
  const lods=pack?.props.get(name);
  if(!lods)return false;
  const s=Math.sin(f.yaw),c=Math.cos(f.yaw),scale=opt.scale??1;
  const tint=opt.tint===undefined?undefined:linear(opt.tint);
  const night=linear(opt.night??0xffe2b0);
  let byBucket=ranges.get(k);
  if(!byBucket){byBucket=new Map();ranges.set(k,byBucket)}
  for(const bucket of ['matte','sheen','lit'] as PropBucket[]){
    if(!lods[0].parts[bucket]&&!lods[1].parts[bucket])continue;
    const stream=k.streams[bucket];
    const range:Range={x:f.x,z:f.z,s0:stream.count,n0:0,s1:0,n1:0};
    for(const [level,lod] of lods.entries()){
      const tris=lod.parts[bucket];
      if(level===1)range.s1=stream.count;
      if(!tris)continue;
      const vertices=tris.p.length/3;
      for(let i=0;i<vertices;i++){
        const o=i*3;
        let x=tris.p[o]*scale,y=tris.p[o+1]*scale;
        const z=tris.p[o+2]*scale;
        if(opt.stretch&&y>opt.stretch.above)y+=opt.stretch.by;
        stream.p.push(f.x+x*c+z*s,f.y+y,f.z-x*s+z*c);
        x=tris.n[o];
        const nz=tris.n[o+2];
        stream.n.push(x*c+nz*s,tris.n[o+1],-x*s+nz*c);
        if(tint)stream.c.push(tris.c[o]*tint[0],tris.c[o+1]*tint[1],tris.c[o+2]*tint[2]);
        else stream.c.push(tris.c[o],tris.c[o+1],tris.c[o+2]);
        stream.uv.push(0,0);
        if(bucket==='lit')stream.extra.push(night[0],night[1],night[2]);
        else stream.extra.push(0,0,0);
      }
      if(level===0)range.n0=stream.count-range.s0;else range.n1=stream.count-range.s1;
    }
    let list=byBucket.get(bucket);
    if(!list){list=[];byBucket.set(bucket,list)}
    list.push(range);
  }
  return true;
}

/** Live LOD state of one place's GLB props. */
export type PropLods={
  readonly props:number;
  /** Re-selects LODs for a camera at x,z; returns true if an index buffer changed. */
  update(x:number,z:number):boolean;
  /** Props currently drawn at LOD0. */
  near():number;
  swaps():number;
};

/**
 * Makes the bucket meshes of a kit that received GLB props indexed, with a
 * per-prop LOD choice in the index. Returns undefined when the kit has none.
 * `meshes` is kitMeshes(kit, ...) (names end in /<bucket>).
 */
export function attachPropLods(kit:Kit,meshes:readonly T.Mesh[]):PropLods|undefined{
  const byBucket=ranges.get(kit);
  if(!byBucket?.size)return undefined;
  type Slot={mesh:T.Mesh;index:T.BufferAttribute;fixed:number;list:Range[]};
  const slots:Slot[]=[];
  for(const mesh of meshes){
    const bucket=mesh.name.slice(mesh.name.lastIndexOf('/')+1) as Bucket;
    const list=byBucket.get(bucket);
    if(!list?.length)continue;
    const vertices=mesh.geometry.getAttribute('position').count;
    // Fixed part: every vertex outside the props' LOD ranges (ranges are in append order).
    const fixed:number[]=[];
    let at=0;
    for(const r of list){for(let v=at;v<r.s0;v++)fixed.push(v);at=r.s1+r.n1}
    for(let v=at;v<vertices;v++)fixed.push(v);
    const size=fixed.length+list.reduce((n,r)=>n+Math.max(r.n0,r.n1),0);
    const array=vertices>65535?new Uint32Array(size):new Uint16Array(size);
    array.set(fixed);
    const index=new T.BufferAttribute(array,1);
    index.setUsage(T.DynamicDrawUsage);
    mesh.geometry.setIndex(index);
    slots.push({mesh,index,fixed:fixed.length,list});
  }
  const all=slots.flatMap(s=>s.list);
  // One near flag per prop anchor; a prop spread over buckets shares its anchor.
  const byKey=new Map<string,{x:number;z:number;near:boolean}>();
  const anchorOf=new Map(all.map(r=>{
    const key=`${r.x},${r.z}`;
    let a=byKey.get(key);
    if(!a){a={x:r.x,z:r.z,near:false};byKey.set(key,a)}
    return [r,a] as const;
  }));
  const anchors=[...byKey.values()];
  let swaps=0,lastX=NaN,lastZ=NaN;
  const write=(slot:Slot)=>{
    const a=slot.index.array as Uint16Array|Uint32Array;
    let w=slot.fixed;
    for(const r of slot.list){
      const [start,n]=anchorOf.get(r)!.near?[r.s0,r.n0]:[r.s1,r.n1];
      for(let v=0;v<n;v++)a[w++]=start+v;
    }
    slot.mesh.geometry.setDrawRange(0,w);
    slot.index.clearUpdateRanges();
    slot.index.addUpdateRange(slot.fixed,w-slot.fixed);
    slot.index.needsUpdate=true;
  };
  for(const slot of slots){write(slot);slot.index.clearUpdateRanges()}
  return {
    props:anchors.length,
    update(x,z){
      if(Math.abs(x-lastX)<.5&&Math.abs(z-lastZ)<.5)return false;
      lastX=x;lastZ=z;
      let changed=false;
      for(const a of anchors){
        const d=Math.hypot(a.x-x,a.z-z);
        const near=a.near?d<lodRange:d<lodRange-lodBand;
        if(near!==a.near){a.near=near;changed=true;swaps++}
      }
      if(changed)for(const slot of slots)write(slot);
      return changed;
    },
    near:()=>anchors.reduce((n,a)=>n+(a.near?1:0),0),
    swaps:()=>swaps,
  };
}
