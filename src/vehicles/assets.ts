// Loads public/vehicles (manifest + one glb per kind + wheel.glb) and turns
// the quantized meshes into plain float geometry with the node transforms
// baked in, ready for instancing. Nothing here touches the scene.
import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/addons/libs/meshopt_decoder.module.js';

export const bodyKinds=['Courier','Wagon','Sprint','GT','Patrol'] as const;
export type BodyKind=typeof bodyKinds[number];
export const isBodyKind=(kind:string):kind is BodyKind=>(bodyKinds as readonly string[]).includes(kind);
/** Visual bodies that ride on a gameplay kind's chassis (round three): the Pickup on the Wagon. */
export const extraBodies={Pickup:'Wagon'} as const satisfies Record<string,BodyKind>;
export type ExtraBody=keyof typeof extraBodies;
export type ModelKind=BodyKind|ExtraBody;
export const modelKinds:readonly ModelKind[]=[...bodyKinds,...Object.keys(extraBodies) as ExtraBody[]];
/** The gameplay kind whose chassis (belt, wheel centres) a model uses. */
export const chassisOf=(kind:ModelKind):BodyKind=>kind in extraBodies?extraBodies[kind as ExtraBody]:kind as BodyKind;

export type ManifestWheel=Readonly<{name:string;position:readonly [number,number,number];flipped:boolean;steers:boolean}>;
export type ManifestKind=Readonly<{
  file:string;bytes:number;
  bounds:Readonly<{min:readonly number[];max:readonly number[]}>;
  wheels:readonly ManifestWheel[];
  door:Readonly<{side:number;hinge:readonly [number,number,number];maxAngle:number;frontZ:number;rearZ:number}>;
}>;
export type VehicleManifest=Readonly<{
  version:number;
  wheel:Readonly<{file:string;bytes:number;radius:number}>;
  kinds:Readonly<Record<BodyKind,ManifestKind>&Partial<Record<ExtraBody,ManifestKind>>>;
}>;

/** Style ids from the manifest (COLOR_0.r × 255). */
export const Style={
  paint:0,paint2:1,trim:2,glossBlack:3,chrome:4,glass:5,headlamp:6,lampHousing:7,lens:8,taillamp:9,
  indicator:10,reverse:11,rubber:12,interior:13,underbody:14,grille:15,plate:16,rim:17,disc:18,caliper:19,
  beaconRed:20,beaconBlue:21,gap:22,mirror:23,beaconBase:24,tailLens:25,interiorLight:26,pad:27,
} as const;

/** One kind's geometry. LOD1 glass is merged into the LOD1 body (drawn opaque). */
export type KindGeometry={
  kind:ModelKind;
  lod0:{body:T.BufferGeometry;glass:T.BufferGeometry};
  lod1:{body:T.BufferGeometry};
  /** Paint half-width at the decal line and the paint roof top, for primitive decals on the glb body. */
  decal:{halfWidth:number;roof:number};
  /** Driver door after mirrorDriverSide: hinge on +x, positive door angles swing out toward +x. */
  door:{hingeX:number;hingeZ:number;sign:number};
  manifest:ManifestKind;
};
/** Wheel and caliper merged per level; the caliper keeps style 19 and does not spin. */
export type WheelGeometry={lod0:T.BufferGeometry;lod1:T.BufferGeometry};

/**
 * Copies one mesh into float attributes in the parent's space. The per-vertex
 * surface data moves from `color` to `carStyle` so three never treats it as a
 * vertex colour.
 */
export function bakeMesh(mesh:T.Mesh):T.BufferGeometry{
  mesh.updateWorldMatrix(true,false);
  const source=mesh.geometry as T.BufferGeometry;
  const out=new T.BufferGeometry();
  const position=source.getAttribute('position'),normal=source.getAttribute('normal'),color=source.getAttribute('color');
  if(!position||!normal||!color)throw new Error(`vehicle mesh ${mesh.name} lacks position, normal or COLOR_0`);
  const n=position.count;
  const p=new Float32Array(n*3),q=new Float32Array(n*3),c=new Float32Array(n*4);
  for(let i=0;i<n;i++){
    p[i*3]=position.getX(i);p[i*3+1]=position.getY(i);p[i*3+2]=position.getZ(i);
    q[i*3]=normal.getX(i);q[i*3+1]=normal.getY(i);q[i*3+2]=normal.getZ(i);
    c[i*4]=color.getX(i);c[i*4+1]=color.getY(i);c[i*4+2]=color.getZ(i);c[i*4+3]=color.itemSize>3?color.getW(i):1;
  }
  out.setAttribute('position',new T.BufferAttribute(p,3));
  out.setAttribute('normal',new T.BufferAttribute(q,3));
  out.setAttribute('carStyle',new T.BufferAttribute(c,4));
  const index=source.getIndex();
  if(index)out.setIndex(new T.BufferAttribute(n>65535?Uint32Array.from(index.array):Uint16Array.from(index.array),1));
  out.applyMatrix4(mesh.matrixWorld);
  out.computeBoundingSphere();
  return out;
}

/** Concatenates baked geometries (same attribute layout). */
export function mergeBaked(parts:T.BufferGeometry[]):T.BufferGeometry{
  let vertices=0,indices=0;
  for(const g of parts){vertices+=g.getAttribute('position').count;indices+=g.getIndex()!.count}
  const out=new T.BufferGeometry();
  for(const [name,size] of [['position',3],['normal',3],['carStyle',4]] as const){
    const data=new Float32Array(vertices*size);let offset=0;
    for(const g of parts){const a=g.getAttribute(name).array as Float32Array;data.set(a,offset);offset+=a.length}
    out.setAttribute(name,new T.BufferAttribute(data,size));
  }
  const index=vertices>65535?new Uint32Array(indices):new Uint16Array(indices);
  let base=0,at=0;
  for(const g of parts){
    const src=g.getIndex()!.array;
    for(let i=0;i<src.length;i++)index[at++]=src[i]+base;
    base+=g.getAttribute('position').count;
  }
  out.setIndex(new T.BufferAttribute(index,1));
  out.computeBoundingSphere();
  return out;
}

/**
 * The shipped glass panes are wound and lit facing into the cabin. Turns every
 * style-5 triangle whose face points toward the cabin axis back outward
 * (winding and normals) so an opaque, back-face-culled LOD1 still shows its
 * windows and the env reflection sits on the outer surface. Returns the count.
 */
export function faceGlassOutward(geometry:T.BufferGeometry){
  const p=geometry.getAttribute('position').array as Float32Array;
  const q=geometry.getAttribute('normal').array as Float32Array;
  const s=geometry.getAttribute('carStyle').array as Float32Array;
  const index=geometry.getIndex()!.array;
  const flipped=new Uint8Array(p.length/3);
  let count=0;
  for(let t=0;t<index.length;t+=3){
    const a=index[t],b=index[t+1],c=index[t+2];
    if(Math.round(s[a*4]*255)!==Style.glass)continue;
    const ux=p[b*3]-p[a*3],uy=p[b*3+1]-p[a*3+1],uz=p[b*3+2]-p[a*3+2];
    const vx=p[c*3]-p[a*3],vy=p[c*3+1]-p[a*3+1],vz=p[c*3+2]-p[a*3+2];
    const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;
    const cx=(p[a*3]+p[b*3]+p[c*3])/3,cy=(p[a*3+1]+p[b*3+1]+p[c*3+1])/3,cz=(p[a*3+2]+p[b*3+2]+p[c*3+2])/3;
    if(fx*cx+fy*(cy-.9)+fz*(cz-Math.max(-1,Math.min(1,cz)))>=0)continue;
    index[t+1]=c;index[t+2]=b;
    flipped[a]=flipped[b]=flipped[c]=1;count++;
  }
  for(let i=0;i<flipped.length;i++)if(flipped[i]){q[i*3]=-q[i*3];q[i*3+1]=-q[i*3+1];q[i*3+2]=-q[i*3+2]}
  return count;
}

/**
 * The models hinge the driver door on -x (right), but the game seats the
 * driver on +x (cockpit eye x=+.46, exit to +x first), and so does the
 * modelled steering wheel. Mirrors the car in x so the opening door is on the
 * driver's side, then puts the parts without a mirror twin in the cabin (the
 * steering wheel and column) back on +x. Returns the count of kept vertices.
 */
export function mirrorDriverSide(geometry:T.BufferGeometry){
  const p=geometry.getAttribute('position').array as Float32Array;
  const q=geometry.getAttribute('normal').array as Float32Array;
  const s=geometry.getAttribute('carStyle').array as Float32Array;
  const index=geometry.getIndex()!.array;
  const n=p.length/3;
  // Connected parts: shared triangles or coincident (split) vertices.
  const parent=new Int32Array(n);
  for(let i=0;i<n;i++)parent[i]=i;
  const root=(i:number)=>{while(parent[i]!==i){parent[i]=parent[parent[i]];i=parent[i]}return i};
  const join=(a:number,b:number)=>{a=root(a);b=root(b);if(a!==b)parent[a]=b};
  for(let t=0;t<index.length;t+=3){join(index[t],index[t+1]);join(index[t],index[t+2])}
  const key=(x:number,i:number)=>`${Math.round(x*2000)},${Math.round(p[i*3+1]*2000)},${Math.round(p[i*3+2]*2000)}`;
  const at=new Map<string,number>();
  for(let i=0;i<n;i++){const k=key(p[i*3],i);const j=at.get(k);if(j===undefined)at.set(k,i);else join(i,j)}
  // A cabin part (interior styles, not on the door) with no mirror twin stays put.
  const parts=new Map<number,{cabin:boolean;count:number;twins:number}>();
  for(let i=0;i<n;i++){
    const r=root(i),style=Math.round(s[i*4]*255);
    let part=parts.get(r);
    if(!part)parts.set(r,part={cabin:true,count:0,twins:0});
    part.cabin&&=(style===Style.interior||style===Style.interiorLight)&&s[i*4+1]<=.5;
    part.count++;
    if(at.has(key(-p[i*3],i)))part.twins++;
  }
  const keep=new Uint8Array(n);
  let kept=0;
  for(let i=0;i<n;i++){
    const part=parts.get(root(i))!;
    if(part.cabin&&part.twins<part.count*.5){keep[i]=1;kept++;continue}
    p[i*3]=-p[i*3];q[i*3]=-q[i*3];
  }
  // Mirroring turns the winding; triangles never straddle a kept part.
  for(let t=0;t<index.length;t+=3){
    if(keep[index[t]])continue;
    const b=index[t+1];index[t+1]=index[t+2];index[t+2]=b;
  }
  geometry.computeBoundingSphere();
  return kept;
}

/** Styles modelled as thin overlays on the paint (shut lines, lamps, grille, trim, plate, mirror glass). */
const overlayStyles=new Set<number>([Style.trim,Style.headlamp,Style.lampHousing,Style.taillamp,Style.indicator,Style.reverse,
  Style.grille,Style.plate,Style.gap,Style.mirror]);
const lampStyles=new Set<number>([Style.headlamp,Style.lampHousing,Style.taillamp,Style.indicator,Style.reverse]);
/**
 * Many overlays lie within 3 mm of the paint under them (shut lines all do),
 * which z-fights to speckles once the car is a few metres away, and LOD1's
 * decimated paint swallows parts of the lamps (up to 7 mm under it, more on
 * curves) and grilles (up to 19 mm). Lifts them along their normals:
 * `metres`, lamps `lamp`, grilles `grille`. Returns the count of moved vertices.
 */
export function liftOverlays(geometry:T.BufferGeometry,metres:number,lamp=metres,grille=metres){
  const p=geometry.getAttribute('position').array as Float32Array;
  const q=geometry.getAttribute('normal').array as Float32Array;
  const s=geometry.getAttribute('carStyle').array as Float32Array;
  let moved=0;
  for(let i=0;i<p.length/3;i++){
    const style=Math.round(s[i*4]*255);
    if(!overlayStyles.has(style))continue;
    const lift=style===Style.grille?grille:lampStyles.has(style)?lamp:metres;
    p[i*3]+=q[i*3]*lift;p[i*3+1]+=q[i*3+1]*lift;p[i*3+2]+=q[i*3+2]*lift;
    moved++;
  }
  return moved;
}

/** Paint half-width at the decal line (belt-.15 m) mid-car and the paint roof top. */
export function decalSurface(body:T.BufferGeometry,belt:number){
  const p=body.getAttribute('position'),s=body.getAttribute('carStyle');
  let halfWidth=0,roof=0;
  for(let i=0;i<p.count;i++){
    const style=Math.round(s.getX(i)*255);
    if(style!==Style.paint&&style!==Style.paint2)continue;
    const x=Math.abs(p.getX(i)),y=p.getY(i),z=p.getZ(i);
    if(Math.abs(z)<.45&&Math.abs(y-(belt-.15))<.12)halfWidth=Math.max(halfWidth,x);
    if(Math.abs(z+.2)<.6&&x<.3)roof=Math.max(roof,y);
  }
  return {halfWidth,roof};
}

type Parsed={scene:T.Object3D};
function parse(loader:GLTFLoader,buffer:ArrayBuffer):Promise<Parsed>{
  return new Promise((resolve,reject)=>loader.parse(buffer,'',resolve as (g:unknown)=>void,reject));
}
function meshes(root:T.Object3D){
  const found=new Map<string,T.Mesh>();
  root.updateMatrixWorld(true);
  root.traverse(o=>{if((o as T.Mesh).isMesh)found.set(o.name,o as T.Mesh)});
  return found;
}
function need(found:Map<string,T.Mesh>,name:string){
  const mesh=found.get(name);
  if(!mesh)throw new Error(`vehicle glb lacks node ${name}`);
  return mesh;
}
function disposeParsed(root:T.Object3D){
  root.traverse(o=>{
    const mesh=o as T.Mesh;
    if(!mesh.isMesh)return;
    mesh.geometry.dispose();
    for(const m of Array.isArray(mesh.material)?mesh.material:[mesh.material])m.dispose();
  });
}

export async function parseKind(buffer:ArrayBuffer,kind:ModelKind,manifest:ManifestKind,belt:number):Promise<KindGeometry>{
  const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf=await parse(loader,buffer);
  const found=meshes(gltf.scene);
  const body0=bakeMesh(need(found,'body_lod0')),glass0=bakeMesh(need(found,'glass_lod0'));
  const body1=bakeMesh(need(found,'body_lod1')),glass1=bakeMesh(need(found,'glass_lod1'));
  for(const geometry of [body0,glass0,body1,glass1])mirrorDriverSide(geometry);
  faceGlassOutward(glass0);faceGlassOutward(glass1);
  liftOverlays(body0,.002);liftOverlays(body1,.006,.013,.026);
  const lod1=mergeBaked([body1,glass1]);
  body1.dispose();glass1.dispose();
  disposeParsed(gltf.scene);
  const door={hingeX:-manifest.door.hinge[0],hingeZ:manifest.door.hinge[2],sign:-1};
  return {kind,lod0:{body:body0,glass:glass0},lod1:{body:lod1},decal:decalSurface(body0,belt),door,manifest};
}

export async function parseWheel(buffer:ArrayBuffer):Promise<WheelGeometry>{
  const loader=new GLTFLoader();loader.setMeshoptDecoder(MeshoptDecoder);
  const gltf=await parse(loader,buffer);
  const found=meshes(gltf.scene);
  const level=(lod:number)=>{
    const wheel=bakeMesh(need(found,`wheel_lod${lod}`)),caliper=bakeMesh(need(found,`caliper_lod${lod}`));
    const merged=mergeBaked([wheel,caliper]);
    wheel.dispose();caliper.dispose();
    return merged;
  };
  const out={lod0:level(0),lod1:level(1)};
  disposeParsed(gltf.scene);
  return out;
}
