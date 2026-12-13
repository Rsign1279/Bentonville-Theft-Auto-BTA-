import * as T from 'three'
import {surfaceMaterial,streetMarkingMaterial,setLighting,setRoadLamps,type RoadLamp} from '../core/remasterRendering'
import {realismBudget,type RealismTier} from '../core/graphics'
import {waterDetailBus} from './waterSurfaces'
import type {RoadDecals} from './roadDecals'
import {lookControls} from '../core/lookControls'
import {sunState} from '../core/sunState'
import {skyReflective} from '../core/skyEnvironment'
import type {SurfaceKind} from '../core/remasterRendering'
import {boxFacing,facingBoxGeometry,orientBox} from '../core/facingBox'
import {blockFacadeMaterial,refinedFacadeMaterial} from './blockFacades'
import {lightSoftwareWorldVertices} from './lowWorldLighting'
import type {VisitStaticShadowPool} from '../core/staticShadowBatches'
import type {SolidWorld} from './solidWorld'
import {registerRoadLight} from './roadLights'
import {foliageTiles,photographicTile} from './foliageTiles'
import {breakaway,type BreakawayKind,type BreakawayView} from './breakaway'

/** Lamps added after start-up (round-three street lights) that also cast wet-road streaks. */
const lateStreakLamps=new Set<readonly RoadLamp[]>()
let lateStreakVersion=0
/** Adds lamp heads to the wet-road streak list; returns a function that takes them out again. */
export function addStreakLamps(list:readonly {x:number;z:number;height:number;color:number}[]){
  const lamps:readonly RoadLamp[]=list.map(l=>({x:l.x,z:l.z,height:l.height,color:new T.Color(l.color)}))
  lateStreakLamps.add(lamps);lateStreakVersion++
  return ()=>{if(lateStreakLamps.delete(lamps))lateStreakVersion++}
}
const signalCells={greenNS:0,redNS:1,greenEW:2,redEW:3} as const
type Signal=keyof typeof signalCells
type BatchSurface='paint'|'brick'|'stone'|'paving'|'road'|'concrete'|'plaster'|'metal'|'marking'|'turf'|'water'|'glass'|'window'|'churchWindow'|'lamp'|'letter'|'sash'|'sashLit'|'facade'|'envelope'|'signal'
type Surface=Exclude<BatchSurface,'signal'>|Signal
const PHYSICAL_SURFACES:Partial<Record<BatchSurface,SurfaceKind>>={
  road:'asphalt',brick:'brick',stone:'stone',paving:'paving',concrete:'concrete',plaster:'plaster',metal:'metal',marking:'marking',
}
type Shape='box'|'post'|'taper'|'crown'|'stone'|'ball'|'cone'|'circle'|'face'|'gothic'|'roof'|'houseGable'|'tile'|'bulb'|'hill'

/** Glazing catches the sun as a sharp clearcoat glint after its sky reflection. */
function sunGlass<M extends T.Material>(material: M) {
  material.onBeforeCompile = shader => {
    shader.uniforms.sunDirection = sunState.direction
    shader.uniforms.sunColor = sunState.color
    shader.fragmentShader = 'uniform vec3 sunDirection, sunColor;\n' + shader.fragmentShader.replace(
      '#include <lights_fragment_end>', `#include <lights_fragment_end>
      {
        vec3 sunView = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
        float sunGlint = pow(max(dot(normal, normalize(geometryViewDir + sunView)), 0.0), 420.0) * smoothstep(-0.02, 0.10, sunDirection.y);
        reflectedLight.directSpecular += sunColor * sunGlint * 14.0;
      }`)
  }
  material.customProgramCacheKey = () => 'city-glass-sun-glint'
  return material
}
type Bucket={shape:Shape;surface:BatchSurface;pool?:T.InstancedMesh;items:Item[];next:Item[];cap:number;boxFaces?:{view:T.Vector3;ortho:boolean};faces?:Int8Array}
type ModelVariant=number|{x:number;z:number;distanceSq:number;refined:boolean}
type Item={b:Bucket;m:Float32Array;c:T.Color;cell:number;radius:number;variant?:ModelVariant;base?:Float32Array}
type Tier='items'|'detail'|'mid'|'proxy'
type Chunk={x:number;z:number;items:Item[];detail:Item[];mid:Item[];proxy:Item[];bounds:T.Box3}
/** Packed copy of a chunk list for Fabric.stream: position, facing axis, radius, flags and bucket per item. */
type StreamPack={n:number;pos:Float32Array;radius:Float64Array;flags:Uint8Array;owner:Uint16Array
  /** Model variants, 3 per item: a tree tag, or a refined swap's x, z and distanceSq (empty when the list has none). */
  variant:Float64Array
  /** Per bucket present in the list: its index, a box holding all its items there, and whether any can move. */
  spanOwner:Uint16Array;span:Float64Array;spanLive:Uint8Array}
/** Fabric chunks by cell (stream): layers base and premium; cell (i,j) at (i-i0)*h+j-j0. */
type ChunkGrid={i0:number;i1:number;j0:number;j1:number;h:number;sizes:number[];layers:[(Chunk|undefined)[],(Chunk|undefined)[]];refined:Uint8Array}
const PACK_FACADE=1,PACK_TILE=2,PACK_FLAT=4,PACK_VARIANT=8,PACK_LIVE=16,PACK_TREE=32,PACK_REFINED=64
const STONE=0xa79b88, IRON=0x344340
const dummy=new T.Object3D(),up=new T.Vector3(0,1,0),v=new T.Vector3()
const breakPose=new T.Matrix4(),breakStep=new T.Matrix4(),breakAxis=new T.Vector3(),breakMatrix=new T.Matrix4()
const palette=new Map<number,T.Color>()
const presetByTier=['low','medium','high','ultra'] as const
/** Road decal range for a realism tier, read from the shared world budget. */
function decalRange(tier:RealismTier){return realismBudget(presetByTier[tier],false,false).world.roadDecalRange}
const emptyVariants=new Float64Array(0)
/**
 * Frustum.intersectsBox with the same arithmetic (-1 when it would return false), and
 * 1 when the box is also inside every plane by more than a centimetre (else 0).
 */
function classifyBox(planes:readonly T.Plane[],box:T.Box3){
  const lo=box.min,hi=box.max
  let whole=1
  for(let k=0;k<6;k++){
    const p=planes[k],n=p.normal
    if(n.x*(n.x>0?hi.x:lo.x)+n.y*(n.y>0?hi.y:lo.y)+n.z*(n.z>0?hi.z:lo.z)+p.constant<0)return -1
    if(whole&&n.x*(n.x>0?lo.x:hi.x)+n.y*(n.y>0?lo.y:hi.y)+n.z*(n.z>0?lo.z:hi.z)+p.constant<=.01)whole=0
  }
  return whole
}
/** Box3.distanceToPoint with the same arithmetic, without the scratch vector. */
function boxDistance(box:T.Box3,x:number,y:number,z:number){
  const lo=box.min,hi=box.max
  const dx=Math.max(lo.x,Math.min(hi.x,x))-x,dy=Math.max(lo.y,Math.min(hi.y,y))-y,dz=Math.max(lo.z,Math.min(hi.z,z))-z
  return Math.sqrt(dx*dx+dy*dy+dz*dz)
}
function col(value:number){let c=palette.get(value);if(!c){c=new T.Color(value);palette.set(value,c)}return c}
function pitchedRoof(){
  const vertices=[-.5,-.5,-.5,.5,-.5,-.5,0,.5,-.5,-.5,-.5,.5,.5,-.5,.5,0,.5,.5]
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
  g.setIndex([0,2,1,3,4,5,0,3,5,0,5,2,2,5,4,2,4,1,0,1,4,0,4,3])
  const result=g.toNonIndexed();g.dispose();result.computeVertexNormals();return result
}
function texturedRoof(){
  const positions:number[]=[],uvs:number[]=[]
  const nearLeft=[-.5,-.5,.5],nearRight=[.5,-.5,.5],farLeft=[-.5,-.5,-.5],farRight=[.5,-.5,-.5]
  const nearRidge=[0,.5,.5],farRidge=[0,.5,-.5]
  const triangle=(a:number[],b:number[],c:number[],u:number[],v:number[],w:number[])=>{
    positions.push(...a,...b,...c)
    uvs.push(...u,...v,...w)
  }
  const quad=(a:number[],b:number[],c:number[],d:number[])=>{
    triangle(a,b,c,[0,0],[1,0],[1,1])
    triangle(a,c,d,[0,0],[1,1],[0,1])
  }
  quad(farLeft,nearLeft,nearRidge,farRidge)
  quad(nearRight,farRight,farRidge,nearRidge)
  triangle(nearLeft,nearRight,nearRidge,[0,0],[1,0],[.5,1])
  triangle(farRight,farLeft,farRidge,[0,0],[1,0],[.5,1])
  quad(nearLeft,farLeft,farRight,nearRight)
  const result=new T.BufferGeometry()
  result.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  result.setAttribute('uv',new T.Float32BufferAttribute(uvs,2))
  result.computeVertexNormals()
  return result
}
function turfMaterial(){
  const canvas=document.createElement('canvas');canvas.width=canvas.height=128
  const g=canvas.getContext('2d')!
  let seed=5616
  const random=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  g.fillStyle='#ece9e0';g.fillRect(0,0,128,128)
  for(let i=0;i<3200;i++){
    g.fillStyle=random()>.5?'rgba(36,44,23,.12)':'rgba(255,247,220,.39)'
    const x=random()*128,y=random()*128,w=1+random()*3
    g.fillRect(x,y,w,1)
    if(x+w>128)g.fillRect(x-128,y,w,1)
  }
  const map=new T.CanvasTexture(canvas)
  map.wrapS=map.wrapT=T.RepeatWrapping;map.colorSpace=T.SRGBColorSpace
  // The CC0 lawn photograph replaces the painted grain once it decodes.
  photographicTile(foliageTiles.lawn,map)
  const m=new T.MeshLambertMaterial({map})
  m.onBeforeCompile=s=>{s.vertexShader=s.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
    vMapUv = (instanceMatrix * vec4(position,1.)).xz / 2.7;`)
    // Match the terrain: the lawn photo at half its speckle contrast.
    s.fragmentShader=s.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>
    diffuseColor.rgb = mix(vec3(.67, .67, .50) * diffuse, diffuseColor.rgb, .5);`)}
  return m
}
function pointedArch(){
  const shape=new T.Shape()
  shape.moveTo(-.5,-.5);shape.lineTo(.5,-.5);shape.lineTo(.5,.04)
  shape.quadraticCurveTo(.48,.28,0,.5)
  shape.quadraticCurveTo(-.48,.28,-.5,.04)
  shape.closePath()
  const geometry=new T.ShapeGeometry(shape,12),uv=geometry.attributes.uv
  for(let i=0;i<uv.count;i++)uv.setXY(i,uv.getX(i)+.5,uv.getY(i)+.5)
  return geometry
}
function churchGlass(){
  const canvas=document.createElement('canvas');canvas.width=128;canvas.height=256
  const g=canvas.getContext('2d')!
  const colors=['#8f713d','#8f5243','#bda16a','#6a7d7b','#5f8587','#d5bd83']
  g.fillStyle='#424950';g.fillRect(0,0,128,256)
  for(let y=-1;y<7;y++)for(let x=-1;x<4;x++){
    const cx=x*33+(y%2)*17,cy=y*43
    g.beginPath();g.moveTo(cx,cy-31);g.lineTo(cx+16,cy-7)
    g.lineTo(cx,cy+31);g.lineTo(cx-16,cy-7);g.closePath()
    g.fillStyle=colors[((x+2)*13+(y+2)*17)%colors.length];g.fill()
    g.strokeStyle='#313c41';g.lineWidth=2.7;g.stroke()
  }
  g.fillStyle='#333a3c';g.fillRect(62,0,4,256);g.fillRect(0,140,128,4)
  const map=new T.CanvasTexture(canvas);map.colorSpace=T.SRGBColorSpace
  return new T.MeshLambertMaterial({map,emissive:0xffd6a0,emissiveMap:map,emissiveIntensity:.1})
}
class Letterpress {
  canvas=document.createElement('canvas')
  g:CanvasRenderingContext2D
  map:T.CanvasTexture
  cells=new Map<string,number>()
  columns=4;rows=32
  constructor(){
    this.canvas.width=2048;this.canvas.height=2048;this.g=this.canvas.getContext('2d')!
    this.map=new T.CanvasTexture(this.canvas);this.map.colorSpace=T.SRGBColorSpace;this.map.anisotropy=4
  }
  add(text:string,bg:string,fg:string,serif:boolean){
    const key=[text,bg,fg,serif].join('|'),known=this.cells.get(key);if(known!==undefined)return known
    const n=this.cells.size
    if(n>=128)return 0
    this.cells.set(key,n);const x=n%4*512,y=Math.floor(n/4)*64,g=this.g
    g.fillStyle=bg;g.fillRect(x,y,512,64);g.strokeStyle=fg;g.globalAlpha=.68;g.lineWidth=1.3;g.strokeRect(x+5,y+5,502,54);g.globalAlpha=1
    const spaces=text.length<19?' ':''
    const label=text.split('').join(spaces)
    g.font=`${serif?'bold 43px Georgia':'bold 40px Arial'}`;g.textAlign='center';g.textBaseline='middle'
    const fit=Math.min(1,470/g.measureText(label).width)
    g.save();g.translate(x+256,y+34);g.scale(fit,1);g.fillStyle=fg;g.fillText(label,0,0);g.restore()
    this.map.needsUpdate=true;return n
  }
  window(lit:boolean,store:boolean){
    const key=`sash-${lit}-${store}`,known=this.cells.get(key);if(known!==undefined)return known
    const n=this.cells.size;this.cells.set(key,n);const x=n%4*512,y=Math.floor(n/4)*64,g=this.g
    g.save();g.translate(x,y);g.fillStyle=store?'#415856':'#b39b7e';g.fillRect(0,0,512,64)
    const gradient=g.createLinearGradient(0,0,48,63)
    gradient.addColorStop(0,lit?'#d6bb8d':'#95aeab');gradient.addColorStop(.54,lit?'#a89372':'#6b8483');gradient.addColorStop(.56,lit?'#c4a283':'#5e7776');gradient.addColorStop(1,lit?'#d3b08b':'#496665')
    g.fillStyle=gradient;g.fillRect(16,3,480,57)
    g.fillStyle=lit?'#c8b495':'#a5b9ae';g.globalAlpha=.39
    g.beginPath();g.moveTo(21,4);g.lineTo(180,4);g.lineTo(90,55);g.lineTo(21,55);g.fill()
    g.fillRect(20,6,470,2);g.globalAlpha=1
    g.fillStyle=store?'#738178':'#d1c5ac';g.fillRect(245,3,17,57);g.fillRect(16,26,480,2)
    if(store){g.fillStyle='#4c5f56';g.fillRect(20,50,472,8);g.fillStyle='#b69e77';g.fillRect(331,41,40,10);g.fillStyle='#92a09b';g.fillRect(395,44,35,7)}
    g.fillStyle=store?'#485949':'#e0d2b7';g.fillRect(0,0,512,2);g.fillRect(0,60,512,4)
    g.restore();this.map.needsUpdate=true;return n
  }
}
export class Fabric implements BreakawayView {
  chunks=new Map<string,Chunk>()
  private readonly premiumChunks=new Map<string,Chunk>()
  private readonly refinedChunks=new Map<string,Chunk>()
  buckets=new Map<string,Bucket>()
  geo:Record<Shape,T.BufferGeometry>
  mat:Record<BatchSurface,T.Material>
  press=new Letterpress()
  private cx=Infinity;private cz=Infinity;private lastReach=-1
  private frustum=new T.Frustum()
  private vp=new T.Matrix4()
  private dir=new T.Vector3()
  private prevDir=new T.Vector3()
  private lastProjection=0
  private active:Item[][]=[]
  /** Per entry of active: its chunk box lies wholly inside the view (stream). */
  private readonly activeInside:boolean[]=[]
  /** The base and premium chunk maps as one dense cell grid (stream), rebuilt when a map has grown. */
  private grid?:ChunkGrid
  /** Per chunk list, the values stream reads for each item, packed side by side (see streamPack). */
  private readonly packs=new WeakMap<Item[],StreamPack>()
  private readonly packOwners:Bucket[]=[]
  private readonly packOwnerIndex=new Map<Bucket,number>()
  /**
   * Per pack owner, boxes around everything the last reselect could have put in its pool
   * (min xyz, max xyz; spanBox from spanStart[u] to spanStart[u+1]) and whether it holds a
   * break-away piece (which moves without a reselect). Renders from other cameras than
   * the streaming one skip pools whose boxes are all outside their view (passCull).
   */
  private spanStart=new Int32Array(0)
  private spanFill=new Int32Array(0)
  private spanBox=new Float64Array(0)
  private ownerOpen=new Uint8Array(0)
  private spansStale=false
  /** streamPack scratch: per pack owner, its span slot in the list being packed (-1 when none). */
  private spanSlot=new Int32Array(0)
  private streamCamera?:T.Camera
  private passCullInstalled=false
  private readonly passHidden:T.InstancedMesh[]=[]
  private readonly passFrustum=new T.Frustum()
  private readonly passMatrix=new T.Matrix4()
  private readonly wetRoad?: T.MeshPhongMaterial
  private readonly flatRoad: T.MeshBasicMaterial
  private readonly flatPaving: T.MeshBasicMaterial
  private readonly simpleSurfaces: Record<'brick'|'stone'|'paving',T.Material>
  private readonly pbrMaterials=new Map<SurfaceKind,T.MeshStandardMaterial>()
  private envelopeMaterial?:T.MeshLambertMaterial
  private envelopeNight=0
  private readonly facingBoxes?: T.BoxGeometry
  private readonly facingBuckets=new Set<Bucket>()
  private masonryShadows=false
  private readonly signalColors=[0x76e6ad,0x412d29,0x1c3933,0xff7764].map(color=>new T.Color(color))
  private nsGreen=true
  private shadowsOn=false
  /** Break-away piece being drawn (-1: none) and the instances of each piece. */
  private breakGroup=-1
  private readonly breakItems=new Map<number,Item[]>()
  private physicalSurfaces=false
  private cosmetic=false
  private premiumDetail=false
  private modelVariant?:ModelVariant
  private refinedTrees?:ReadonlySet<number>
  private refinedBuildings=false
  private isWet=false
  /**
   * Round-three road detail: 0 Low (shipped look), 1 Medium, 2 High, 3 Ultra.
   * game.ts hands the realism tier to the water views (attachRealism), and the
   * water bus carries it here; the software renderer always stays at 0.
   */
  private roadTier:RealismTier=0
  private streetRoad?:T.MeshBasicMaterial
  private streetMarking?:T.MeshLambertMaterial
  private readonly roadLamps:(RoadLamp&{key:string})[]=[]
  private lampVersion=0
  private readonly roadLampKeys=new Set<string>()
  private readonly lampView=new T.Vector3(Infinity,0,0)
  private readonly lampDir=new T.Vector3()
  private readonly lampPick:RoadLamp[]=[]
  private lampStrength=-1
  private decals?:RoadDecals
  private decalsLoading=false
  private roadCamera?:T.Camera
  tier:Tier='items'
  detail=false
  get hardwareDetail(){return !this.software}
  constructor(public scene:T.Scene,private readonly software=false,
    readonly solids?:SolidWorld,private readonly coveredSolid?:(x:number,z:number)=>boolean){
    const texture=software?{resolution:128,anisotropy:1}:undefined
    this.flatRoad=surfaceMaterial('asphalt','flat',texture) as T.MeshBasicMaterial
    this.flatPaving=surfaceMaterial('paving','flat',texture) as T.MeshBasicMaterial
    if(!software)this.wetRoad=surfaceMaterial('asphalt','wet') as T.MeshPhongMaterial
    this.simpleSurfaces={brick:surfaceMaterial('brick','lite',texture),stone:surfaceMaterial('stone','lite',texture),paving:surfaceMaterial('paving','lite',texture)}
    const radial=software?5:7
    const roof=pitchedRoof()
    this.geo={box:new T.BoxGeometry(1,1,1),post:new T.CylinderGeometry(.5,.5,1,radial),taper:new T.CylinderGeometry(.34,.5,1,radial),crown:new T.IcosahedronGeometry(.58,0),stone:new T.DodecahedronGeometry(.59,0),ball:new T.IcosahedronGeometry(.5,software?0:1),bulb:new T.OctahedronGeometry(.54),cone:new T.ConeGeometry(.5,1,software?5:8),circle:new T.CylinderGeometry(.5,.5,1,software?24:56),face:new T.PlaneGeometry(1,1),gothic:pointedArch(),roof,houseGable:software?roof:texturedRoof(),tile:new T.PlaneGeometry(1,1).rotateX(-Math.PI/2),hill:new T.SphereGeometry(.5,software?9:14,software?3:5,0,Math.PI*2,0,Math.PI/2)}
    const glow=()=>new T.MeshLambertMaterial({emissive:0xffffff,emissiveIntensity:0})
    const signal=new T.MeshBasicMaterial()
    signal.onBeforeCompile=s=>{
      s.uniforms.signalColors={value:this.signalColors}
      s.vertexShader='attribute float plaqueCell;\nuniform vec3 signalColors[4];\n'+s.vertexShader.replace('#include <color_vertex>',`#include <color_vertex>
        vColor.xyz *= signalColors[int(plaqueCell + 0.5)];`)
    }
    const letter=new T.MeshBasicMaterial({map:this.press.map})
    const sash=new T.MeshLambertMaterial({map:this.press.map}),sashLit=new T.MeshLambertMaterial({map:this.press.map,emissive:0xffffff,emissiveIntensity:0})
    for(const m of [letter,sash,sashLit])m.onBeforeCompile=s=>{
      s.vertexShader='attribute float plaqueCell;\n'+s.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      vMapUv = vec2((mod(plaqueCell,4.) + .003 + .994*uv.x)/4., (31.-floor(plaqueCell/4.)+.015+.97*uv.y)/32.);`)
      if(m===sashLit)s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;')
    }
    const paint=new T.MeshLambertMaterial()
    this.mat={paint,brick:software?this.simpleSurfaces.brick:surfaceMaterial('brick'),stone:software?this.simpleSurfaces.stone:surfaceMaterial('stone'),road:software?this.flatRoad:surfaceMaterial('asphalt'),paving:software?this.simpleSurfaces.paving:surfaceMaterial('paving'),concrete:this.simpleSurfaces.paving,plaster:paint,metal:paint,marking:paint,turf:software?new T.MeshLambertMaterial():turfMaterial(),water:new T.MeshPhongMaterial({color:0xffffff,specular:0x829b9b,shininess:40}),glass:software?new T.MeshPhongMaterial({shininess:24,specular:0x9cb8b6}):skyReflective(sunGlass(new T.MeshPhysicalMaterial({roughness:.07,metalness:.08,clearcoat:1,clearcoatRoughness:.04,envMapIntensity:1.3}))),window:glow(),churchWindow:churchGlass(),lamp:glow(),letter,sash,sashLit,facade:blockFacadeMaterial(software),envelope:paint,signal}
    for(const k of ['window','lamp'] as const)this.mat[k].onBeforeCompile=s=>{s.fragmentShader=s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\n totalEmissiveRadiance *= diffuseColor.rgb;')}
    if(software)for(const k of ['paint','brick','stone','paving','window','lamp','facade','sash','sashLit'] as const){
      lightSoftwareWorldVertices(this.mat[k] as T.MeshLambertMaterial)
    }
    if(solids)breakaway.attachView(this)
    if(software)this.facingBoxes=facingBoxGeometry()
    else{
      waterDetailBus.listen(level=>this.setRoadTier(level))
      this.setRoadTier(waterDetailBus.level)
    }
  }
  /** Medium and up: the street road material, wear decals and wet lamp streaks. */
  setRoadTier(tier:RealismTier){
    const next=(this.software?0:tier) as RealismTier
    if(next===this.roadTier)return
    this.roadTier=next
    if(next>0){this.streetRoad??=surfaceMaterial('asphalt','street') as T.MeshBasicMaterial;this.streetMarking??=streetMarkingMaterial()}
    if(next>0&&!this.decals&&!this.decalsLoading){
      this.decalsLoading=true
      import('./roadDecals').then(m=>{this.decals=new m.RoadDecals(this.scene)},error=>console.warn('Road decals unavailable',error))
        .finally(()=>{this.decalsLoading=false})
    }
    if(next===0){this.decals?.update(this.roadCamera??new T.Camera(),0,false);setRoadLamps([],0);this.lampStrength=-1}
    this.lastReach=-1
    this.refreshSurfaces()
  }
  get roadDetail(){return {tier:this.roadTier,lamps:this.roadLamps.length,decals:this.decals?.stats??null,loading:this.decalsLoading}}
  private addRoadLamp(x:number,z:number,height:number,color:number){
    const key=`${Math.round(x*2)}:${Math.round(z*2)}`
    if(this.roadLampKeys.has(key))return
    this.roadLampKeys.add(key)
    this.roadLamps.push({x,z,height,color:new T.Color(color),key})
  }
  /** The nearest lit bulbs ahead of the camera, nearest first, for the wet streaks. */
  private updateRoadLamps(night:number,wet:number){
    const strength=this.roadTier>0&&wet>.14&&night>.12?Math.min(1,(night-.12)/.5):0
    const camera=this.roadCamera
    if(!strength||!camera){if(this.lampStrength!==0){setRoadLamps([],0);this.lampStrength=0}return}
    camera.getWorldDirection(v)
    const p=camera.position
    if(this.lampStrength===strength&&this.lampVersion===lateStreakVersion&&this.lampView.distanceToSquared(p)<.36&&this.lampDir.dot(v)>.995)return
    this.lampView.copy(p);this.lampDir.copy(v);this.lampStrength=strength;this.lampVersion=lateStreakVersion
    const pick=this.lampPick,reach=80*80,scored:[number,RoadLamp][]=[]
    for(const lamp of lateStreakLamps.size?[...this.roadLamps,...[...lateStreakLamps].flat()]:this.roadLamps){
      const dx=lamp.x-p.x,dz=lamp.z-p.z,distance=dx*dx+dz*dz
      if(distance>reach)continue
      // Behind the camera a lamp's streak still reaches forward when it is near.
      const ahead=(dx*v.x+dz*v.z)/Math.sqrt(distance+1e-6)
      if(ahead<-.2&&distance>36)continue
      scored.push([distance*(ahead<.3?2.5:1),lamp])
    }
    scored.sort((a,b)=>a[0]-b[0])
    pick.length=0
    for(let i=0;i<Math.min(8,scored.length);i++)pick.push(scored[i][1])
    setRoadLamps(pick,strength)
  }
  shape(shape:Shape,x:number,y:number,z:number,w:number,h:number,d:number,color:number,surface:Surface='paint',yaw=0,roll=0,pitch=0,cell=-1){
    if(shape==='ball'&&Math.max(w,h,d)<.6)shape='bulb'
    if(shape==='box'&&y<1&&h<.20&&w>h&&d>h&&!pitch&&!roll){shape='tile';y+=h/2}
    dummy.position.set(x,y,z);dummy.scale.set(w,h,d);dummy.rotation.set(pitch,yaw,roll,'YXZ');dummy.updateMatrix()
    this.record(shape,x,z,color,surface,cell)
  }
  private record(shape:Shape,x:number,z:number,color:number,surface:Surface,cell:number){
    const alternate=typeof this.modelVariant==='object'&&this.modelVariant.refined
    if(!this.cosmetic&&!this.premiumDetail&&!alternate)this.recordSolid(shape,x,z,surface)
    if(!this.software&&surface==='lamp'&&dummy.position.y>=2.8&&dummy.position.y<8&&this.solids){
      registerRoadLight(this.scene,x,z,dummy.position.y,color,dummy.rotation.y)
    }
    if(!this.software&&surface==='lamp'&&dummy.position.y>=2.8&&dummy.position.y<=14&&this.solids&&Math.max(dummy.scale.x,dummy.scale.z)>=.3){
      this.addRoadLamp(x,z,dummy.position.y,color)
    }
    if(this.software){
      if(surface==='glass'||surface==='turf'||surface==='concrete'||surface==='plaster'||surface==='metal'||surface==='marking')surface='paint'
      if(shape==='ball'||shape==='stone')shape='crown'
    }
    let batchSurface:BatchSurface
    if(surface==='greenNS'||surface==='redNS'||surface==='greenEW'||surface==='redEW'){
      batchSurface='signal'
      cell=signalCells[surface]
    }else batchSurface=surface
    const key=shape+'/'+batchSurface
    let b=this.buckets.get(key)
    if(!b){b={shape,surface:batchSurface,items:[],next:[],cap:0};this.buckets.set(key,b)}
    const ix=Math.floor(x/32),iz=Math.floor(z/32),id=`${ix}:${iz}`
    const chunks=alternate?this.refinedChunks:this.premiumDetail?this.premiumChunks:this.chunks
    let c=chunks.get(id);if(!c){c={x:ix,z:iz,items:[],detail:[],mid:[],proxy:[],bounds:new T.Box3()};chunks.set(id,c)}
    const m=dummy.matrix.elements
    const rx=(Math.abs(m[0])+Math.abs(m[4])+Math.abs(m[8]))*.6+5,ry=(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]))*.6+3,rz=(Math.abs(m[2])+Math.abs(m[6])+Math.abs(m[10]))*.6+5
    c.bounds.expandByPoint(v.set(x-rx,m[13]-ry,z-rz));c.bounds.expandByPoint(v.set(x+rx,m[13]+ry,z+rz))
    const item:Item={b,m:new Float32Array(m),c:col(color),cell,radius:Math.hypot(rx-5,ry-3,rz-5)}
    if(this.modelVariant!==undefined)item.variant=this.modelVariant
    if(this.breakGroup>=0){
      item.base=item.m.slice()
      const group=this.breakItems.get(this.breakGroup)
      if(group)group.push(item);else this.breakItems.set(this.breakGroup,[item])
    }
    c[this.detail?'detail':this.tier].push(item)
  }
  private recordSolid(shape:Shape,x:number,z:number,surface:Surface){
    const solids=this.solids
    if(!solids||this.tier==='proxy'||surface==='lamp'||surface==='water')return
    const matrix=dummy.matrix,{x:w,y:h,z:d}=dummy.scale
    if(shape==='hill'||(shape==='stone'&&Math.min(w,d)>12)){
      const geometry=this.geo[shape==='stone'&&this.software?'crown':shape]
      solids.terrainGeometry(geometry,matrix)
      return
    }
    if(shape==='roof'){
      solids.terrainGeometry(this.geo.roof,matrix,false)
      return
    }
    if(shape!=='box'&&shape!=='post'&&shape!=='taper'&&shape!=='stone'&&shape!=='circle')return
    if(this.coveredSolid?.(x,z))return
    const m=matrix.elements
    const halfY=(Math.abs(m[1])+Math.abs(m[5])+Math.abs(m[9]))/2,top=m[13]+halfY
    if(top<.16||m[13]-halfY>11||w*h*d<.016||Math.min(w,h,d)<.039)return
    if(this.breakGroup>=0)breakaway.part(this.breakGroup,m[12],m[13],m[14])
    if(shape==='taper'){
      solids.cylinder(matrix)
    }else if(shape==='post'){
      solids.cylinder(matrix)
    }else if(shape==='stone'){
      if(Math.max(w,d)>=.55)solids.terrainGeometry(this.geo[this.software?'crown':'stone'],matrix,false)
    }else if(shape==='circle'){
      solids.terrainGeometry(this.geo.circle,matrix,false)
    }else{
      const lowDeck=top<1.4&&w>1.05&&d>1.05&&h<w*.3&&h<d*.3
      solids.box(matrix,lowDeck)
    }
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,color:number,surface:Surface='paint',yaw=0){this.shape('box',x,y,z,w,h,d,color,surface,yaw)}
  post(x:number,y:number,z:number,w:number,h:number,color:number,surface:Surface='paint'){this.shape('post',x,y,z,w,h,w,color,surface)}
  bar(ax:number,ay:number,az:number,bx:number,by:number,bz:number,w:number,color:number,surface:Surface='paint',shape:'box'|'post'='post',depth=w){
    v.set(bx-ax,by-ay,bz-az);const len=v.length();if(!len)return
    dummy.position.set((ax+bx)/2,(ay+by)/2,(az+bz)/2);dummy.scale.set(w,len,depth);dummy.quaternion.setFromUnitVectors(up,v.multiplyScalar(1/len));dummy.updateMatrix()
    this.record(w<.22?'box':shape,dummy.position.x,dummy.position.z,color,surface,-1)
  }
  plaque(x:number,y:number,z:number,w:number,h:number,yaw:number,text:string,bg='#263e39',fg='#f7dfa6',serif=true){
    const cell=this.press.add(text,bg,fg,serif);this.shape('face',x,y,z,w,h,1,0xffffff,'letter',yaw,0,0,cell)
  }
  sash(x:number,y:number,z:number,w:number,h:number,yaw:number,lit:boolean,store=false){
    this.shape('face',x,y,z,w,h,1,0xffffff,lit?'sashLit':'sash',yaw,0,0,this.press.window(lit,store))
  }
  facade(x:number,y:number,z:number,w:number,h:number,yaw:number,cell:number,tint:number,pitch=0){
    this.shape('face',x,y,z,w,h,1,tint,'facade',yaw,0,pitch,cell)
  }
  refinedFacade(x:number,y:number,z:number,w:number,h:number,yaw:number,cell:number,tint:number,pitch=0){
    this.shape('face',x,y,z,w,h,1,tint,'envelope',yaw,0,pitch,cell)
  }
  refinedRoof(x:number,y:number,z:number,w:number,h:number,d:number,yaw:number,cell:number,tint:number){
    this.shape('houseGable',x,y,z,w,h,d,tint,'envelope',yaw,0,0,cell)
  }
  /**
   * Draws one piece of street furniture that a hard hit knocks flat (breakaway.ts).
   * Its instances and colliders are remembered; a piece that does not qualify is drawn as usual.
   */
  breakable(kind:BreakawayKind,x:number,z:number,y:number,radius:number,height:number,draw:()=>void){
    const previous=this.breakGroup
    this.breakGroup=breakaway.begin(kind,x,z,y,radius,height)
    try{draw()}finally{breakaway.end();this.breakGroup=previous}
  }
  /** Lays a break-away piece over about its base (or stands it back up) and uploads only its instances. */
  poseBreakable(id:number,pose:Parameters<BreakawayView['poseBreakable']>[1]){
    const items=this.breakItems.get(id)
    if(!items)return
    if(pose){
      const {x,y,z,dirX,dirZ,angle,slide,lift,spin}=pose
      breakAxis.set(dirZ,0,-dirX).normalize()
      breakPose.makeTranslation(x+dirX*slide,y+lift,z+dirZ*slide)
        .multiply(breakStep.makeRotationY(spin)).multiply(breakStep.makeRotationAxis(breakAxis,angle))
        .multiply(breakStep.makeTranslation(-x,-y,-z))
    }
    for(const item of items){
      if(pose)item.m.set(breakMatrix.fromArray(item.base!).premultiply(breakPose).elements)
      else item.m.set(item.base!)
      const b=item.b,pool=b.pool,index=pool?b.items.indexOf(item):-1
      if(!pool||index<0||index>=pool.count)continue
      ;(pool.instanceMatrix.array as Float32Array).set(item.m,index*16)
      pool.instanceMatrix.addUpdateRange(index*16,16)
      pool.instanceMatrix.needsUpdate=true
      if(b.faces){b.faces[index]=-1;b.boxFaces!.view.x=NaN}
    }
  }
  /** Cosmetics apart from the shared, collision-bearing structure. */
  withPremiumDetail(draw:()=>void){
    if(this.software)return
    const previous=this.premiumDetail,tier=this.tier
    this.premiumDetail=true
    try{draw()}finally{this.premiumDetail=previous;this.tier=tier}
  }
  /** Trim that hangs on a finished wall: drawn and lit, never a collision body. */
  withCosmetic(draw:()=>void){
    if(this.software)return
    const previous=this.cosmetic
    this.cosmetic=true
    try{draw()}finally{this.cosmetic=previous}
  }
  withTreeModel(tag:number,draw:()=>void){
    const previous=this.modelVariant
    this.modelVariant=tag
    try{draw()}finally{this.modelVariant=previous}
  }
  setRefinedTrees(tags:ReadonlySet<number>|undefined){
    if(this.refinedTrees===tags)return
    this.refinedTrees=tags
    this.lastReach=-1
  }
  setRefinedBuildings(enabled:boolean){
    enabled=enabled&&!this.software
    if(this.refinedBuildings===enabled)return
    this.refinedBuildings=enabled
    this.lastReach=-1
  }
  /** A nearby alternate uses the same footprint and keeps the original collision bodies. */
  withRefinement(x:number,z:number,distance:number,fallback:()=>void,refined:()=>void){
    if(this.software){fallback();return}
    const previous=this.modelVariant,tier=this.tier,distanceSq=distance*distance
    try{
      this.modelVariant={x,z,distanceSq,refined:false}
      fallback()
      this.tier=tier
      this.modelVariant={x,z,distanceSq,refined:true}
      refined()
    }finally{this.modelVariant=previous;this.tier=tier}
  }
  gothic(x:number,y:number,z:number,w:number,h:number,yaw:number,color:number,surface:'stone'|'churchWindow'){
    this.shape('gothic',x,y,z,w,h,1,color,surface,yaw)
  }
  private chunkGrid(){
    const maps=[this.chunks,this.premiumChunks,this.refinedChunks],known=this.grid
    if(known&&maps.every((map,k)=>map.size===known.sizes[k]))return known
    let i0=Infinity,i1=-Infinity,j0=Infinity,j1=-Infinity
    for(const map of maps)for(const c of map.values()){i0=Math.min(i0,c.x);i1=Math.max(i1,c.x);j0=Math.min(j0,c.z);j1=Math.max(j1,c.z)}
    if(i0>i1)i0=i1=j0=j1=0
    const h=j1-j0+1,size=(i1-i0+1)*h
    // Refined shells stay in their map (looked up near the camera only, where the grid
    // marks one); they still widen the grid.
    const layers=maps.slice(0,2).map(map=>{
      const cells:(Chunk|undefined)[]=new Array(size).fill(undefined)
      for(const c of map.values())cells[(c.x-i0)*h+c.z-j0]=c
      return cells
    }) as ChunkGrid['layers']
    const refined=new Uint8Array(size)
    for(const c of this.refinedChunks.values())refined[(c.x-i0)*h+c.z-j0]=1
    return this.grid={i0,i1,j0,j1,h,sizes:maps.map(map=>map.size),layers,refined}
  }
  /**
   * The per-item values stream tests, copied out of the items into typed arrays so a
   * reselect walks contiguous memory: matrix entries are float32 already, so the copies
   * are exact. Rebuilt when the list has grown (lists only grow, while the city builds).
   * About 35 bytes per item, made lazily for the lists a reselect visits.
   */
  private streamPack(list:Item[]){
    const known=this.packs.get(list)
    if(known&&known.n===list.length)return known
    const n=list.length,pos=new Float32Array(n*6),radius=new Float64Array(n),flags=new Uint8Array(n),owner=new Uint16Array(n)
    let variant=emptyVariants
    for(let k=0;k<n;k++){
      const i=list[k],m=i.m,b=i.b,o=k*6
      let index=this.packOwnerIndex.get(b)
      if(index===undefined){index=this.packOwners.length;this.packOwners.push(b);this.packOwnerIndex.set(b,index)}
      owner[k]=index
      radius[k]=i.radius
      const facade=b.shape==='face'&&(b.surface==='facade'||b.surface==='envelope'),tile=b.shape==='tile'
      pos[o]=m[12];pos[o+1]=m[13];pos[o+2]=m[14]
      if(facade){pos[o+3]=m[8];pos[o+4]=m[9];pos[o+5]=m[10]}else{pos[o+3]=m[4];pos[o+4]=m[6]}
      flags[k]=(facade?PACK_FACADE:0)|(tile?PACK_TILE:0)|(tile&&Math.abs(m[5])<.001?PACK_FLAT:0)|
        (i.variant!==undefined?PACK_VARIANT:0)|(i.base?PACK_LIVE:0)
      const v=i.variant
      if(v!==undefined){
        // Variant tags and swap spots never change once drawn, so they pack like positions.
        if(!variant.length)variant=new Float64Array(n*3)
        if(typeof v==='number'){variant[k*3]=v;flags[k]|=PACK_TREE}
        else{variant[k*3]=v.x;variant[k*3+1]=v.z;variant[k*3+2]=v.distanceSq;if(v.refined)flags[k]|=PACK_REFINED}
      }
    }
    // Bucket boxes for passCull: each item's centre and radius bound its shape (every
    // Fabric shape lies within +-.6 of its axes, and radius is built from that).
    if(this.spanSlot.length<this.packOwners.length)this.spanSlot=new Int32Array(this.packOwners.length*2).fill(-1)
    const slot=this.spanSlot,spans:number[]=[],box:number[]=[],live:number[]=[]
    for(let k=0;k<n;k++){
      const o=k*6,r=radius[k],u=owner[k]
      let at=slot[u]
      if(at<0){at=slot[u]=spans.length;spans.push(u);live.push(0);box.push(Infinity,Infinity,Infinity,-Infinity,-Infinity,-Infinity)}
      if(flags[k]&PACK_LIVE)live[at]=1
      const b=at*6,px=pos[o],py=pos[o+1],pz=pos[o+2]
      if(px-r<box[b])box[b]=px-r;if(py-r<box[b+1])box[b+1]=py-r;if(pz-r<box[b+2])box[b+2]=pz-r
      if(px+r>box[b+3])box[b+3]=px+r;if(py+r>box[b+4])box[b+4]=py+r;if(pz+r>box[b+5])box[b+5]=pz+r
    }
    for(const u of spans)slot[u]=-1
    const pack={n,pos,radius,flags,owner,variant,spanOwner:new Uint16Array(spans),span:new Float64Array(box),spanLive:new Uint8Array(live)}
    this.packs.set(list,pack)
    return pack
  }
  /**
   * After a reselect: per pool, the boxes (one per selected chunk list holding its
   * bucket) that together hold everything the reselect could have put in it, grouped by
   * pack owner, and whether it holds a break-away piece (which moves without a reselect).
   */
  private boundOwners(selected:readonly Item[][]){
    const n=this.packOwners.length
    if(this.spanStart.length<n+1){this.spanStart=new Int32Array(n*2+2);this.ownerOpen=new Uint8Array(n*2+1)}
    const start=this.spanStart,open=this.ownerOpen
    start.fill(0);open.fill(0)
    let total=0
    for(const list of selected){
      const pack=this.packs.get(list)!,spans=pack.spanOwner,live=pack.spanLive
      for(let t=0;t<spans.length;t++){start[spans[t]+1]++;if(live[t])open[spans[t]]=1}
      total+=spans.length
    }
    for(let u=0;u<n;u++)start[u+1]+=start[u]
    for(let u=n+1;u<start.length;u++)start[u]=start[n]
    if(this.spanBox.length<total*6)this.spanBox=new Float64Array(total*12)
    const box=this.spanBox,fill=this.spanFill.length<n?(this.spanFill=new Int32Array(n*2)):this.spanFill
    for(let u=0;u<n;u++)fill[u]=start[u]
    for(const list of selected){
      const pack=this.packs.get(list)!,spans=pack.spanOwner,span=pack.span
      for(let t=0;t<spans.length;t++){
        const at=fill[spans[t]]++*6,from=t*6
        for(let e=0;e<6;e++)box[at+e]=span[from+e]
      }
    }
  }
  /**
   * Draw-call saving for renders from other cameras than the streaming one (on High and
   * Ultra, the local reflection probe's cube faces): a pool none of whose instances can
   * be in that camera's view is hidden for that render only. Its box holds every
   * instance, so the image is the same; the main camera keeps the previous behaviour.
   * Skipped when the render would also redraw shadow maps, which use other frusta.
   */
  private installPassCull(){
    this.passCullInstalled=true
    const scene=this.scene,fabric=this
    if(!(scene as {isScene?:boolean}).isScene)return
    const before=scene.onBeforeRender,after=scene.onAfterRender
    scene.onBeforeRender=function(this:T.Scene,...args:Parameters<T.Scene['onBeforeRender']>){
      fabric.passRestore()
      fabric.passCull(args[0],args[2])
      before.apply(this,args)
    }
    scene.onAfterRender=function(this:T.Scene,...args:Parameters<T.Scene['onAfterRender']>){
      after.apply(this,args)
      fabric.passRestore()
    }
  }
  private passCull(renderer:T.WebGLRenderer,camera:T.Camera){
    if(!this.streamCamera||camera===this.streamCamera||!(camera as {isCamera?:boolean}).isCamera)return
    const shadows=renderer.shadowMap
    if(shadows.enabled&&(shadows.autoUpdate||shadows.needsUpdate))return
    this.passMatrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
    this.passFrustum.setFromProjectionMatrix(this.passMatrix,T.WebGLCoordinateSystem,(camera as {reversedDepth?:boolean}).reversedDepth)
    if(this.spansStale){this.spansStale=false;this.boundOwners(this.active)}
    const planes=this.passFrustum.planes,owners=this.packOwners,start=this.spanStart,open=this.ownerOpen,box=this.spanBox
    for(let u=0;u<owners.length&&u+1<start.length;u++){
      const pool=owners[u].pool
      if(!pool?.visible||open[u]||start[u]===start[u+1])continue
      // Frustum.intersectsBox on each of the pool's boxes until one is in view.
      let seen=false
      for(let e=start[u];e<start[u+1]&&!seen;e++){
        const b=e*6
        seen=true
        for(let q=0;q<6;q++){
          const {normal:nv,constant}=planes[q]
          if(nv.x*(nv.x>0?box[b+3]:box[b])+nv.y*(nv.y>0?box[b+4]:box[b+1])+nv.z*(nv.z>0?box[b+5]:box[b+2])+constant<0){seen=false;break}
        }
      }
      if(seen)continue
      pool.visible=false
      this.passHidden.push(pool)
    }
  }
  private passRestore(){
    const hidden=this.passHidden
    for(let k=0;k<hidden.length;k++)hidden[k].visible=true
    hidden.length=0
  }
  stream(x:number,z:number,reach:number,camera?:T.Camera){
    if(this.breakItems.size)breakaway.frame(x,z,camera,performance.now()/1000)
    this.streamCamera=camera
    if(!this.passCullInstalled)this.installPassCull()
    if(camera){
      this.roadCamera=camera
      if(this.decals)this.decals.update(camera,this.roadTier>0?decalRange(this.roadTier):0,reach>1)
    }
    const r=Math.min(1500,reach),projection=camera?camera.projectionMatrix.elements[0]:0
    if(camera)camera.getWorldDirection(this.dir)
    const sameProjection=Math.abs(projection-this.lastProjection)<=Math.abs(projection)*.009
    if(Math.abs(x-this.cx)<4&&Math.abs(z-this.cz)<4&&r===this.lastReach&&(!camera||this.prevDir.dot(this.dir)>.99925)&&sameProjection){
      this.faceBoxes(camera)
      return
    }
    this.cx=x;this.cz=z;this.lastReach=r;this.lastProjection=projection
    if(camera){
      this.prevDir.copy(this.dir);this.vp.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse)
      this.frustum.setFromProjectionMatrix(this.vp)
      for(let i=0;i<4;i++)this.frustum.planes[i].constant+=3.5
    }
    // Selection (round seven): the same instances in the same order as before, cheaper.
    // Chunks come from a dense cell grid instead of string keys, each chunk box is
    // classified against the frustum once, items are read from packed typed arrays, and
    // items of a box that lies wholly inside skip the six plane tests (an item's centre
    // is inside its chunk's box by 3 m or more, so those tests could not reject it;
    // break-away items can move out of their box, so they read their live matrix and
    // always test).
    // tools/stream-equivalence.test.mjs checks the lists against the previous code.
    const selected=this.active,inside=this.activeInside;selected.length=0;inside.length=0
    const compact=!this.shadowsOn&&r<=180
    const radius=r+36,detailRadius=Math.min(r+24,this.software?54:compact?76:102),midRadius=Math.min(r+24,this.software?114:compact?154:210)
    const grid=this.chunkGrid(),gh=grid.h
    const base=grid.layers[0],premiumCells=this.physicalSurfaces?grid.layers[1]:undefined,refined=this.refinedBuildings?this.refinedChunks:undefined
    const planes=this.frustum.planes
    // Cells outside the grid hold no chunk in any map, so the scan is clamped to it.
    const iFrom=Math.max(grid.i0,Math.floor((x-radius-96)/32)),iTo=Math.min(grid.i1,Math.floor((x+radius+96)/32))
    const jFrom=Math.max(grid.j0,Math.floor((z-radius-96)/32)),jTo=Math.min(grid.j1,Math.floor((z+radius+96)/32))
    if(r>3)for(let i=iFrom;i<=iTo;i++)for(let j=jFrom;j<=jTo;j++){
      const id=(i-grid.i0)*gh+j-grid.j0
      const c=base[id],premium=premiumCells?.[id],shell=refined&&grid.refined[id]
      if(!c&&!premium&&!shell)continue
      const dx=i*32+16-x,dz=j*32+16-z,dist=dx*dx+dz*dz
      // Refined shells are looked up in their map (as before), only near the camera at Ultra.
      const alternate=shell&&dist<midRadius*midRadius?this.refinedChunks.get(`${i}:${j}`):undefined
      if(!c&&!premium&&!alternate)continue
      if(c&&(dist<=radius*radius||boxDistance(c.bounds,x,5,z)<=r)){
        const seen=camera?classifyBox(planes,c.bounds):1
        if(seen>=0){
          const whole=seen>0
          selected.push(c.items);inside.push(whole)
          if(dist<detailRadius*detailRadius)selected.push(c.detail);else selected.push(c.proxy)
          inside.push(whole)
          if(dist<midRadius*midRadius){selected.push(c.mid);inside.push(whole)}
        }
      }
      if(premium&&dist<midRadius*midRadius){
        const seen=camera?classifyBox(planes,premium.bounds):1
        if(seen>=0){
          selected.push(premium.mid);inside.push(seen>0)
          if(dist<detailRadius*detailRadius){selected.push(premium.detail);inside.push(seen>0)}
        }
      }
      if(alternate){
        const seen=camera?classifyBox(planes,alternate.bounds):1
        if(seen>=0){
          selected.push(alternate.items,alternate.mid);inside.push(seen>0,seen>0)
          if(dist<(detailRadius+18)**2){selected.push(alternate.detail);inside.push(seen>0)}
        }
      }
    }
    for(const b of this.buckets.values())b.next.length=0
    const refinedTrees=this.refinedTrees,variants=!!(refinedTrees||refined)
    const detailMode=this.software?2:compact?1:0,softwareTiles=this.software
    const p0=planes[0],p1=planes[1],p2=planes[2],p3=planes[3],p4=planes[4],p5=planes[5]
    const n0=p0.normal,n1=p1.normal,n2=p2.normal,n3=p3.normal,n4=p4.normal,n5=p5.normal
    const ex=camera?camera.position.x:0,ey=camera?camera.position.y:0,ez=camera?camera.position.z:0
    const owners=this.packOwners
    for(let s=0;s<selected.length;s++){
      const arr=selected[s],skipPlanes=inside[s],pack=this.streamPack(arr)
      const pos=pack.pos,radii=pack.radius,flags=pack.flags,owner=pack.owner,tags=pack.variant
      for(let k=0;k<arr.length;k++){
        const flag=flags[k]
        if(flag&PACK_VARIANT&&variants){
          const v=k*3
          if(flag&PACK_TREE){
            if(refinedTrees?.has(tags[v]))continue
          }else{
            const showRefined=!!refined&&(tags[v]-x)**2+(tags[v+1]-z)**2<tags[v+2]
            if(!!(flag&PACK_REFINED)!==showRefined)continue
          }
        }
        let px:number,py:number,pz:number,fa:number,fb:number,fc:number,flat:boolean
        if(flag&PACK_LIVE){
          // A break-away piece moves: read its live matrix.
          const m=arr[k].m
          px=m[12];py=m[13];pz=m[14]
          flat=!!(flag&PACK_TILE)&&Math.abs(m[5])<.001
          if(flag&PACK_FACADE){fa=m[8];fb=m[9];fc=m[10]}else{fa=m[4];fb=m[6];fc=0}
        }else{
          const o=k*6
          px=pos[o];py=pos[o+1];pz=pos[o+2];fa=pos[o+3];fb=pos[o+4];fc=pos[o+5]
          flat=!!(flag&PACK_FLAT)
        }
        const dist=Math.abs(px-x)+Math.abs(pz-z)
        // Keep near field detail crisp and discard decorations smaller than a
        // few pixels earlier at the lower render budget.
        const detailThreshold=detailMode===2?.0034+Math.min(.0042,Math.max(0,(dist-24)*.000075)):detailMode===1?.0034+Math.min(.0016,Math.max(0,(dist-36)*.00004)):.0034
        const itemRadius=radii[k]
        if(itemRadius<dist*detailThreshold)continue
        if(camera){
          if(flag&PACK_FACADE){
            const facing=(ex-px)*fa+(ey-py)*fb+(ez-pz)*fc
            if(facing < -7)continue
          }
          if(softwareTiles&&flat){
            const facing=(ex-px)*fa+(ez-pz)*fb
            if(facing < -.15)continue
          }
          if(!skipPlanes||flag&PACK_LIVE){
            // Plane.distanceToPoint, term for term, so the results are bit-identical.
            const radius=-(itemRadius+dist*.036)
            if(n0.x*px+n0.y*py+n0.z*pz+p0.constant<radius||n1.x*px+n1.y*py+n1.z*pz+p1.constant<radius||
              n2.x*px+n2.y*py+n2.z*pz+p2.constant<radius||n3.x*px+n3.y*py+n3.z*pz+p3.constant<radius||
              n4.x*px+n4.y*py+n4.z*pz+p4.constant<radius||n5.x*px+n5.y*py+n5.z*pz+p5.constant<radius)continue
          }
        }
        owners[owner[k]].next.push(arr[k])
      }
    }
    // passCull's boxes are gathered on the first other-camera render after this reselect.
    this.spansStale=true
    for(const b of this.buckets.values()){
      const items=b.next,previous=b.items,count=items.length,previousCount=previous.length
      // A moving view selects new instances independently in each batch.
      // Leave the remaining buffers resident without repacking or uploading.
      let first=0,last=count,refilled=false
      while(first<Math.min(count,previousCount)&&items[first]===previous[first])first++
      if(first===count&&count===previousCount)continue
      if(count===previousCount)while(last>first&&items[last-1]===previous[last-1])last--
      b.next=previous
      b.items=items
      if(count>b.cap){
        const cells=b.shape==='face'||b.surface==='signal'||b.surface==='envelope'
        if(b.pool){this.scene.remove(b.pool);b.pool.dispose();if(cells)b.pool.geometry.dispose()}
        b.cap=Math.max(24,2**Math.ceil(Math.log2(count*1.08)))
        // These software materials are untextured paint or project textures by
        // world position and face normal, so exchanging box axes preserves UVs.
        const facing=b.shape==='box'&&(b.surface==='paint'||b.surface==='brick'||b.surface==='stone'||b.surface==='paving')?this.facingBoxes:undefined
        const halfBox=facing&&(b.surface==='paint'||camera&&!this.masonryShadows)?facing:undefined
        const g=cells?this.geo[b.shape].clone():halfBox??this.geo[b.shape]
        if(cells)g.setAttribute('plaqueCell',new T.InstancedBufferAttribute(new Float32Array(b.cap),1).setUsage(T.DynamicDrawUsage))
        b.pool=new T.InstancedMesh(g,this.material(b),b.cap)
        if(facing){
          b.faces=new Int8Array(b.cap).fill(-1)
          b.boxFaces??={view:new T.Vector3(NaN,0,0),ortho:false}
          this.facingBuckets.add(b)
        }
        b.pool.name=`City / ${b.shape} ${b.surface}`
        b.pool.instanceMatrix.setUsage(T.DynamicDrawUsage)
        b.pool.instanceColor=new T.InstancedBufferAttribute(new Float32Array(b.cap*3),3).setUsage(T.DynamicDrawUsage)
        b.pool.castShadow=['paint','brick','glass','plaster','envelope'].includes(b.surface)&&!['circle','face'].includes(b.shape)
        b.pool.receiveShadow=!['letter','lamp','window'].includes(b.surface)
        b.pool.frustumCulled=false;this.scene.add(b.pool)
        first=0;refilled=true
      }
      const pool=b.pool!
      pool.count=count;pool.visible=count>0
      if(first===last)continue
      const matrices=pool.instanceMatrix.array as Float32Array
      const cells=pool.geometry.attributes.plaqueCell as T.InstancedBufferAttribute|undefined
      if(b.faces)b.boxFaces!.view.x=NaN // Uploads can introduce new box planes even with a fixed camera.
      // An index still holding the same item already holds its matrix (break-away poses are
      // written in place), colour, plaque cell and facing state, so only changed slots are
      // rewritten; the upload range is unchanged.
      const keep=refilled?0:Math.min(last,previousCount)
      for(let idx=first;idx<last;idx++){
        const item=items[idx]
        if(idx<keep&&item===previous[idx])continue
        if(b.faces)b.faces[idx]=-1
        matrices.set(item.m,idx*16)
        pool.setColorAt(idx,item.c)
        cells?.setX(idx,item.cell)
      }
      const upload=(attribute:T.BufferAttribute)=>{
        attribute.addUpdateRange(first*attribute.itemSize,(last-first)*attribute.itemSize)
        attribute.needsUpdate=true
      }
      upload(pool.instanceMatrix)
      upload(pool.instanceColor!)
      if(cells)upload(cells)
    }
    this.faceBoxes(camera)
  }
  private faceBoxes(camera?:T.Camera){
    if(!this.facingBoxes)return
    const ortho=camera instanceof T.OrthographicCamera
    const view=ortho?this.dir:camera?.position
    for(const {surface,pool,faces,boxFaces,items} of this.facingBuckets){
      if(!pool?.visible||!faces||!boxFaces)continue
      const paint=surface==='paint'
      if(paint&&!view)continue
      // Optional software shadows must see the complete masonry casters.
      const useHalf=paint||!!view&&!this.masonryShadows
      const geometry=useHalf?this.facingBoxes:this.geo.box
      if(pool.geometry!==geometry){
        pool.geometry=geometry
        boxFaces.view.x=NaN
      }else if(!useHalf||view&&ortho===boxFaces.ortho&&boxFaces.view.equals(view))continue
      const matrices=pool.instanceMatrix.array as Float32Array
      let first=Infinity,last=-1
      for(let i=0;i<pool.count;i++){
        const m=items[i].m
        const facing=useHalf&&view?(ortho?boxFacing(m,-view.x,-view.y,-view.z):boxFacing(m,view.x-m[12],view.y-m[13],view.z-m[14])):-1
        if(faces[i]===facing)continue
        faces[i]=facing
        const offset=i*16
        matrices.set(m,offset)
        if(facing>0)orientBox(matrices,offset,facing)
        first=Math.min(first,i);last=i
      }
      if(useHalf&&view){
        boxFaces.view.copy(view)
        boxFaces.ortho=ortho
      }
      if(last<0)continue
      pool.instanceMatrix.addUpdateRange(first*16,(last-first+1)*16)
      pool.instanceMatrix.needsUpdate=true
    }
  }
  forShadowPool(visit:VisitStaticShadowPool){
    for(const {pool,items} of this.buckets.values())if(pool?.visible&&pool.castShadow)visit(pool,items)
  }
  private material(b:Bucket){
    if(b.surface==='envelope'){
      this.envelopeMaterial??=refinedFacadeMaterial()
      this.envelopeMaterial.emissiveIntensity=this.envelopeNight
      return this.envelopeMaterial
    }
    const kind=PHYSICAL_SURFACES[b.surface]
    if(this.physicalSurfaces&&kind){
      let material=this.pbrMaterials.get(kind)
      if(!material){
        material=surfaceMaterial(kind,'pbr',{resolution:kind==='asphalt'?512:256})
        this.pbrMaterials.set(kind,material)
      }
      return material
    }
    if(b.surface==='road')return this.shadowsOn?(this.isWet&&this.wetRoad?this.wetRoad:this.mat.road):this.roadTier>0&&this.streetRoad?this.streetRoad:this.flatRoad
    if(!this.shadowsOn){
      if(b.surface==='marking'&&this.roadTier>0&&this.streetMarking)return this.streetMarking
      if(b.surface==='paving'&&b.shape==='tile')return this.flatPaving
      if(b.surface==='brick'||b.surface==='stone'||b.surface==='paving')return this.simpleSurfaces[b.surface]
    }
    return this.mat[b.surface]
  }
  private refreshSurfaces(){
    for(const b of this.buckets.values())if(PHYSICAL_SURFACES[b.surface]&&b.pool)b.pool.material=this.material(b)
  }
  setSurfaceQuality(enabled:boolean){
    const physical=enabled&&!this.software
    if(physical===this.physicalSurfaces)return
    this.physicalSurfaces=physical
    this.lastReach=-1
    this.refreshSurfaces()
  }
  shadows(enabled:boolean){this.shadowsOn=enabled&&!this.software;this.masonryShadows=enabled;this.lastReach=-1;this.refreshSurfaces()}
  updateLight(night:number,wet:number,time:number,groundLight?:T.Color){
    setLighting(wet,groundLight);
    this.updateRoadLamps(night,wet)
    this.envelopeNight=.68*night
    if(this.envelopeMaterial)this.envelopeMaterial.emissiveIntensity=this.envelopeNight
    ;(this.mat.window as T.MeshLambertMaterial).emissiveIntensity=1.15*night
    ;(this.mat.facade as T.MeshLambertMaterial).emissiveIntensity=.63*night
    if(this.mat.glass instanceof T.MeshPhysicalMaterial)this.mat.glass.envMapIntensity=1.6*lookControls.reflections.value
    ;(this.mat.sashLit as T.MeshLambertMaterial).emissiveIntensity=.92*night
    ;(this.mat.churchWindow as T.MeshLambertMaterial).emissiveIntensity=.08+1.21*night
    ;(this.mat.lamp as T.MeshLambertMaterial).emissiveIntensity=2.2*night+.10
    const showWet=wet>.14
    if(showWet!==this.isWet){this.isWet=showWet;this.refreshSurfaces()}
    this.wetRoad?.color.setRGB(1-.36*wet,1-.32*wet,1-.26*wet)
    if(groundLight){(this.flatRoad as T.MeshBasicMaterial).color.copy(groundLight);(this.flatPaving as T.MeshBasicMaterial).color.copy(groundLight);this.streetRoad?.color.copy(groundLight)}
    const ns=Math.floor(time/8)%2===0
    if(ns!==this.nsGreen){
      this.nsGreen=ns
      this.signalColors[0].setHex(ns?0x76e6ad:0x1c3933)
      this.signalColors[1].setHex(ns?0x412d29:0xff7764)
      this.signalColors[2].setHex(ns?0x1c3933:0x76e6ad)
      this.signalColors[3].setHex(ns?0xff7764:0x412d29)
    }
  }
}
export function roofBox(f: Fabric, x: number, y: number, z: number, w: number, h: number, d: number,
  color: number, material: 'paint' | 'stone' = 'paint', yaw = 0) {
  f.box(x, y, z, w, h, d, color, material, yaw)
  // Tall campus roofs need fitted solids above Fabric's automatic detailing cutoff.
  if (y - h / 2 > 11) f.solids?.boxAt?.(x, y, z, w, h, d, yaw)
}

export function tree(f:Fabric,x:number,z:number,h:number,r:number,c:number,seed:number,y=0,crown=true){
  const trunk=0x725540
  f.tier=y>0?'items':'mid'
  if(y>0)f.box(x,y+h*.22,z,h*.08,h*.66,h*.08,trunk)
  else f.shape('taper',x,y+h*.26,z,h*.054,h*.52,h*.057,trunk)
  const conifer=seed>.87
  f.tier='items'
  if(!crown)return
  if(conifer){f.shape('cone',x,y+h*.58,z,r*1.65,h*.91,r*1.65,c);f.tier='mid';f.shape('cone',x,y+h*.78,z,r*1.05,h*.49,r*1.05,c);f.tier='items';return}
  f.shape('crown',x,y+h*.68,z,r*1.72,h*.64,r*1.73,c,'paint',seed*6,seed*.22)
  f.tier='detail'
  const leaf=col(c).clone().multiplyScalar(1.12),shade=leaf.getHex()
  f.shape('crown',x+r*.4,y+h*.70,z-r*.15,r*1.15,h*.47,r*1.3,shade,'paint',seed*3,-.22)
  if(seed<.54)f.shape('crown',x-r*.31,y+h*.81,z+r*.12,r*1.23,h*.42,r*1.2,c,'paint',seed,seed*.37)
  f.tier='items'
}
export function bench(f:Fabric,x:number,z:number,yaw:number){
  const at=(i:number,j:number)=>[x+i*Math.cos(yaw)+j*Math.sin(yaw),z-i*Math.sin(yaw)+j*Math.cos(yaw)]
  for(const j of [-.21,0,.21]){
    const [a,b]=at(0,j);f.box(a,.55,b,2.2,.095,.16,0xb88c60,'paint',yaw)
  }
  for(const h of [.83,1.06]){const [a,b]=at(0,-.32);f.box(a,h,b,2.2,.16,.09,0xab7c53,'paint',yaw)}
  for(const i of [-.78,.78]){const [a,b]=at(i,-.13);f.box(a,.33,b,.14,.65,.60,IRON,'paint',yaw)}
}
export function lamp(f:Fabric,x:number,z:number,h=5.3){
  f.post(x,.21,z,.65,.38,IRON);f.shape('taper',x,.78,z,.42,1.05,.42,IRON)
  f.post(x,h*.51,z,.145,h-.7,IRON);f.post(x,h-.12,z,.49,.12,IRON)
  f.shape('stone',x,h+.17,z,.57,.66,.57,0xffe7ae,'lamp')
  f.shape('cone',x,h+.60,z,.70,.26,.70,IRON);f.post(x,h+.81,z,.07,.27,IRON)
}
export function flowerbed(f:Fabric,x:number,z:number,w:number,d:number){
  f.box(x,.19,z,w,.32,d,STONE);f.box(x,.37,z,w-.24,.09,d-.24,0x5b5745)
  for(let i=0;i<Math.max(4,Math.floor(w*1.25));i++){
    const a=x+((i*.618)%1-.5)*(w-.6),b=z+((i*.391)%1-.5)*(d-.48)
    f.shape('crown',a,.49,b,.62,.43,.66,0x657c52)
    f.shape('crown',a+.06,.68,b,.32,.25,.35,[0xe4c368,0xe2a066,0xc87466][i%3])
  }
}
