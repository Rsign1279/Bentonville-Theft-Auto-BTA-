import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {boxFacing,orientBox} from '../core/facingBox';
import {lookControls} from '../core/lookControls';
import {sunState} from '../core/sunState';
import {skyReflective} from '../core/skyEnvironment';
import {pedGarmentGeometry,pedHairGeometry,pedHeadGeometry,pedLimbGeometry,pedShoeGeometry,pedTorsoGeometry} from './pedestrianGeometry';
import {createCompactVehicleShell,createVehicleShell,vehicleShellKinds,type VehicleShellKind} from './vehicleShells';
import {createAircraftGeometry,type AirframeLevel} from './aircraftGeometry';
import {createReserveAircraftGeometry} from './reserveAircraftGeometry';
import type {SkinnedActorsHook,VehicleBodiesHook} from '../core/realismHooks';
type Shape='box'|'cloth'|'shell'|'round'|'wheel'|'roadWheel'|'ring'|'lamp'|'coachwork'|'glass'|'sleeve'|
  'pedHead'|'pedTorso'|'pedHair'|'pedLimb'|'pedShoe';
type ActorDetailFrame = Readonly<{
  eye:T.Vector3;range:number;nearbyActors:number;compact?:boolean;regional?:boolean;ultra?:boolean;night?:number;replicaDetail?:boolean;
}>;
type UpdateSpan={first:number;end:number};
type PartBatch={
  mesh:T.Mesh<T.InstancedBufferGeometry>;
  transforms:T.InstancedInterleavedBuffer;
  colors:T.InstancedBufferAttribute;
  tints:Uint32Array;
  transformChanges:UpdateSpan;
  colorChanges:UpdateSpan;
};
type GarmentBatch=PartBatch&{joints:T.InstancedBufferAttribute;jointChanges:UpdateSpan};
type JointPoint=readonly [x:number,y:number,z:number];

// Actor matrices are affine. Reconstruct the homogeneous row in the existing
// Three.js instancing path instead of streaming four constants per part.
function actorMaterial<M extends T.Material>(material:M){
  material.onBeforeCompile=shader=>{
    shader.vertexShader=`
      attribute vec4 actorTransform0;
      attribute vec4 actorTransform1;
      attribute vec4 actorTransform2;
      attribute vec3 instanceColor;
      mat4 actorMatrix() {
        return mat4(
          vec4(actorTransform0.xyz, 0.0),
          vec4(actorTransform0.w, actorTransform1.xy, 0.0),
          vec4(actorTransform1.zw, actorTransform2.x, 0.0),
          vec4(actorTransform2.yzw, 1.0)
        );
      }
      #define instanceMatrix actorMatrix()
      #define USE_INSTANCING
      #define USE_INSTANCING_COLOR
    `+shader.vertexShader;
    shader.fragmentShader='#ifndef USE_COLOR\n#define USE_COLOR\n#endif\n'+shader.fragmentShader;
  };
  return material;
}
// A sharp clearcoat glint of the sun, so paint and glazing flash instead of
// reflecting a uniformly bright sky. The lobe sits after the material's own
// lighting so it does not double-count the broad sky probe.
export function sunLobe<M extends T.Material>(material:M,intensity:number){
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.uniforms.sunDirection=sunState.direction;
    shader.uniforms.sunColor=sunState.color;
    shader.fragmentShader='uniform vec3 sunDirection, sunColor;\n'+shader.fragmentShader.replace(
      '#include <lights_fragment_end>',`#include <lights_fragment_end>
      {
        vec3 sunView=normalize((viewMatrix*vec4(sunDirection,0.0)).xyz);
        float sunGlint=pow(max(dot(normal,normalize(geometryViewDir+sunView)),0.0),420.0)*smoothstep(-0.02,0.10,sunDirection.y);
        reflectedLight.directSpecular+=sunColor*sunGlint*${intensity.toFixed(1)};
      }`);
  };
  return material;
}
const paint=actorMaterial(new T.MeshLambertMaterial({color:0xffffff}));
const enamel=skyReflective(sunLobe(actorMaterial(new T.MeshPhysicalMaterial({color:0xffffff,roughness:.42,metalness:.1,clearcoat:1,clearcoatRoughness:.05})),9));
enamel.name='Vehicle enamel';
const glow=actorMaterial(new T.MeshBasicMaterial({color:0xffffff}));
const rubberAndAlloy=actorMaterial(new T.MeshLambertMaterial({vertexColors:true}));
const DOWN=new T.Vector3(0,-1,0);
const axes=[0,1,2,4,5,6,8,9,10];
const transformStride=12;
const boxIndexCount=36;
const facingBoxIndexCount=18;
const refinedPedestrianLimit=10;
const streetPedestrianLimit=12;
const streetPedestrianLimbParts=8;
const streetPedestrianRoundParts=11;
export const refinedPedestrianRoundParts=26;
const refinedPedestrianSleeveParts=8;
export const localActorRoundReserve=36;
export const localActorFallbackRoundReserve=16;
const refinedVehicleLimit=3;

// Vehicle paint and glazing read the same PMREM sky probe that lights the
// world, so a highlight moves with the sun instead of a fixed cubemap.
function roadGlass(){
  const material=sunLobe(actorMaterial(new T.MeshPhysicalMaterial({
    color:0xffffff,roughness:.05,metalness:0,clearcoat:1,clearcoatRoughness:.03,emissive:0x25313b,
  })),14);
  material.name='Vehicle glazing';
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    // A dark cabin shows through the neutral coating. Keep the dusk and sky
    // lighting in the reflected brightness without coloring the whole pane.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float paneLight = dot(outgoingLight, vec3(.2126, .7152, .0722));
      outgoingLight = paneLight * mix(vec3(.85, .97, 1.08), vec3(1.0), smoothstep(.16, .70, paneLight));
      #include <opaque_fragment>
    `);
  };
  return skyReflective(material);
}

// The modeled paint, windows and fittings share one surface-indexed shell.
// This keeps one draw per visible model kind and uses a single specular lobe.
function refinedVehicleMaterial(softwareSky=false){
  const material=sunLobe(actorMaterial(new T.MeshPhysicalMaterial({
    color:0xffffff,roughness:.34,metalness:.45,clearcoat:1,clearcoatRoughness:.04,
  })),9);
  material.name='Sculpted vehicle materials';
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.vertexShader=(
      'attribute float surfaceStyle;\nvarying float vehicleSurfaceStyle;\n'+shader.vertexShader
    ).replace('#include <begin_vertex>',
      '#include <begin_vertex>\nvehicleSurfaceStyle = surfaceStyle;');
    if(softwareSky)shader.uniforms.replicaRoadSun=sunState.direction;
    shader.fragmentShader=(`${softwareSky?'uniform vec3 replicaRoadSun;\n':''}varying float vehicleSurfaceStyle;\n`+shader.fragmentShader)
      .replace('#include <color_fragment>',`
        #include <color_fragment>
        float glazing = 1.0 - step(0.5, abs(vehicleSurfaceStyle - 1.0));
        float polymer = 1.0 - step(0.5, abs(vehicleSurfaceStyle - 2.0));
        float alloy = 1.0 - step(0.5, abs(vehicleSurfaceStyle - 3.0));
        float lowerPaint = 1.0 - step(0.5, abs(vehicleSurfaceStyle - 4.0));
        diffuseColor.rgb *= 1.0 - lowerPaint * 0.27;
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.030, 0.047, 0.057), glazing);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.023, 0.028, 0.032), polymer);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.45, 0.47, 0.48), alloy);
      `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor += -0.06 * glazing + 0.40 * polymer + 0.04 * alloy;
      `)
      .replace('#include <metalnessmap_fragment>',`
        #include <metalnessmap_fragment>
        metalnessFactor += -0.28 * glazing - 0.30 * polymer + 0.37 * alloy;
      `)
      .replace('#include <opaque_fragment>',`
        // The glazing reads as a dark interior with a neutral sky reflection.
        float glassLight = dot(outgoingLight, vec3(0.2126, 0.7152, 0.0722));
        vec3 glassTone = glassLight * mix(vec3(0.84, 0.96, 1.10), vec3(1.0), smoothstep(0.16, 0.72, glassLight));
        outgoingLight = mix(outgoingLight, glassTone, glazing);
        ${softwareSky?`
          vec3 carReflect = inverseTransformDirection(reflect(-normalize(vViewPosition), normal), viewMatrix);
          float skyBand = smoothstep(-.12,.50,carReflect.y);
          float spec = pow(max(0.0,dot(replicaRoadSun,carReflect)),62.0);
          float day = smoothstep(-.12,.34,replicaRoadSun.y);
          vec3 reflectedSky = mix(vec3(.08,.10,.12),vec3(.26,.38,.51),skyBand);
          float carFresnel = pow(1.0 - max(0.0, dot(normalize(vViewPosition),normal)),3.0);
          float paint = 1.0 - glazing - polymer - alloy;
          outgoingLight += reflectedSky * day * (glazing*(.29+.31*carFresnel) + paint*(.04+.19*carFresnel));
          outgoingLight += vec3(1.0,.81,.57) * day * spec * (glazing*.49+paint*.33);
        `:''}
        #include <opaque_fragment>
      `);
  };
  material.customProgramCacheKey=()=>`replica-refined-car-${softwareSky}`;
  return skyReflective(material);
}

/** Compact painted shells select finish in one batch without per-panel draw calls. */
function moldedTransportMaterial(software:boolean,airframe:boolean){
  const standard=!software?new T.MeshStandardMaterial({roughness:.35,metalness:.2}):undefined;
  const material=actorMaterial(standard??new T.MeshLambertMaterial());
  material.name=airframe?'Airframe enamel and glazing':'Compact road body';
  const previous=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    previous.call(material,shader,renderer);
    shader.vertexShader=('attribute float surfaceStyle;\nvarying float vTransportSurface;\n'+shader.vertexShader)
      .replace('#include <begin_vertex>','#include <begin_vertex>\nvTransportSurface = surfaceStyle;');
    shader.fragmentShader=('varying float vTransportSurface;\n'+shader.fragmentShader).replace('#include <color_fragment>',`
      #include <color_fragment>
      float glass = 1.0 - step(0.5, abs(vTransportSurface - 1.0));
      float rubber = 1.0 - step(0.5, abs(vTransportSurface - 2.0));
      float trim = 1.0 - step(0.5, abs(vTransportSurface - 3.0));
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.026, 0.045, 0.059), glass);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.034, 0.038, 0.041), rubber);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.4, 0.44, 0.45), trim);
      ${airframe?`
        float ivory = 1.0 - step(0.5, abs(vTransportSurface - 5.0));
        float portLight = 1.0 - step(0.5, abs(vTransportSurface - 6.0));
        float starboardLight = 1.0 - step(0.5, abs(vTransportSurface - 7.0));
        float cockpit = 1.0 - step(0.5, abs(vTransportSurface - 8.0));
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.72, 0.75, 0.71), ivory);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.96, 0.05, 0.028), portLight);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.055, 0.73, 0.26), starboardLight);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.063, 0.073, 0.074), cockpit);
      `:''}
    `);
    if(standard)shader.fragmentShader=shader.fragmentShader
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor += -.19 * glass + .47 * rubber - .08 * trim;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor += .56 * trim - .15 * rubber;');
    if(airframe)shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      outgoingLight += vec3(0.85, 0.024, 0.014) * portLight + vec3(0.037, 0.45, 0.14) * starboardLight;
      #include <opaque_fragment>
    `);
  };
  material.customProgramCacheKey=()=>`molded-transport-${software}-${airframe}`;
  return standard?skyReflective(standard):material;
}

function batch(source:T.BufferGeometry,material:T.Material,capacity:number):PartBatch{
  const geometry=new T.InstancedBufferGeometry();
  geometry.setIndex(source.getIndex());
  for(const [name,attribute] of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
  for(const group of source.groups)geometry.addGroup(group.start,group.count,group.materialIndex);
  geometry.setDrawRange(source.drawRange.start,source.drawRange.count);
  geometry.instanceCount=0;
  source.dispose();
  const transforms=new T.InstancedInterleavedBuffer(new Float32Array(capacity*transformStride),transformStride).setUsage(T.DynamicDrawUsage);
  transforms.onUpload(()=>transforms.clearUpdateRanges());
  for(let column=0;column<3;column++){
    geometry.setAttribute(`actorTransform${column}`,new T.InterleavedBufferAttribute(transforms,4,column*4));
  }
  const colors=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  colors.onUpload(()=>colors.clearUpdateRanges());
  geometry.setAttribute('instanceColor',colors);
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=mesh.visible=false;
  return {mesh,transforms,colors,tints:new Uint32Array(capacity).fill(0xffffffff),
    transformChanges:{first:0,end:0},colorChanges:{first:0,end:0}};
}

function garmentBatch(capacity:number):GarmentBatch{
  const material=actorMaterial(new T.MeshLambertMaterial({vertexColors:true}));
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    shader.vertexShader=('attribute vec3 garmentJoint;\n'+shader.vertexShader)
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        float garmentHeight = position.y + 0.5;
        float hingeSpan = garmentHeight <= garmentJoint.z ? garmentJoint.z : garmentJoint.z - 1.0;
        float hingeT = (garmentHeight - garmentJoint.z) / hingeSpan + 1.0;
        float hingeWeight = hingeT * hingeT * (3.0 - 2.0 * hingeT);
        float hingeSlope = 6.0 * hingeT * (1.0 - hingeT) / hingeSpan;
        objectNormal.y -= hingeSlope * dot(objectNormal.xz, garmentJoint.xy);
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.xz += garmentJoint.xy * hingeWeight;
      `);
  };
  material.customProgramCacheKey=()=> 'replica-pedestrian-garment';
  const result=batch(pedGarmentGeometry(),material,capacity);
  const joints=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  joints.onUpload(()=>joints.clearUpdateRanges());
  result.mesh.geometry.setAttribute('garmentJoint',joints);
  result.mesh.name='Street pedestrian garment';
  return {...result,joints,jointChanges:{first:0,end:0}};
}

function boxBatch(material:T.Material,capacity:number){
  const source=new T.BoxGeometry();
  const indices=Array.from(source.index!.array);
  // BoxGeometry orders the faces +X, -X, +Y, -Y, +Z, -Z.
  source.setIndex([...indices,...indices.slice(0,6),...indices.slice(12,18),...indices.slice(24,30)]);
  source.setDrawRange(0,boxIndexCount);
  return batch(source,material,capacity);
}

function faceBoxTowardsEye(matrix:number[],eye:T.Vector3){
  const x=eye.x-matrix[12],y=eye.y-matrix[13],z=eye.z-matrix[14];
  const facing=boxFacing(matrix,x,y,z);
  if(facing)orientBox(matrix,0,facing);
}

function changed(span:UpdateSpan,index:number){
  if(!span.end)span.first=index;
  span.end=index+1;
}

function flush(attribute:T.InstancedInterleavedBuffer|T.InstancedBufferAttribute,span:UpdateSpan,stride:number){
  if(!span.end)return;
  const start=span.first*stride,stop=span.end*stride,pending=attribute.updateRanges[0];
  // Preserve updates from frames skipped before a GPU upload.
  if(pending){
    const nextStart=Math.min(pending.start,start);
    pending.count=Math.max(pending.start+pending.count,stop)-nextStart;
    pending.start=nextStart;
  }else attribute.addUpdateRange(start,stop-start);
  attribute.needsUpdate=true;
  span.end=0;
}

function carShell(software:boolean){
  const shape=new T.Shape();
  shape.moveTo(-.33,-.445);
  shape.lineTo(.33,-.445);
  shape.lineTo(.445,-.35);
  shape.lineTo(.445,.35);
  shape.lineTo(.33,.445);
  shape.lineTo(-.33,.445);
  shape.lineTo(-.445,.35);
  shape.lineTo(-.445,-.35);
  shape.closePath();
  const depth=software?1:.84;
  const geometry=new T.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:!software,bevelSize:.055,bevelThickness:.08,bevelSegments:1,curveSegments:1});
  if(software)geometry.scale(1/.89,1/.89,1);
  geometry.translate(0,0,-depth/2).rotateX(-Math.PI/2);
  // The car paint is untextured. Share coplanar shell vertices across triangles
  // without changing hard normals, silhouette or triangle order.
  geometry.deleteAttribute('uv');
  const indexed=mergeVertices(geometry,1e-8);
  geometry.dispose();
  return indexed;
}

function roadWheel(radial:number){
  const parts:T.BufferGeometry[]=[];
  const paintPart=(geometry:T.BufferGeometry,tint:number)=>{
    const color=new T.Color(tint);
    const colors=new Float32Array(geometry.getAttribute('position').count*3);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(geometry);
  };
  const tire=0x202527,rimRadius=.675,hubRadius=.558;
  // The sidewalls and hub share boundaries. The buried caps of the old
  // stacked cylinders would never contribute to the road wheel silhouette.
  paintPart(new T.CylinderGeometry(1,1,1,radial,1,true).rotateZ(Math.PI/2),tire);
  paintPart(new T.CircleGeometry(1,radial).rotateY(-Math.PI/2).translate(-.5,0,0),tire);
  const sidewall=new T.RingGeometry(rimRadius,1,radial).rotateZ(Math.PI).rotateY(Math.PI/2);
  const sidewallPositions=sidewall.getAttribute('position');
  for(let i=0;i<sidewallPositions.count;i++)sidewallPositions.setX(i,i<=radial?.60:.5);
  sidewall.computeVertexNormals();
  paintPart(sidewall,tire);
  paintPart(new T.RingGeometry(hubRadius,rimRadius,radial).rotateZ(Math.PI).rotateY(Math.PI/2).translate(.60,0,0),0xb9c0bf);
  paintPart(new T.CircleGeometry(hubRadius,radial).rotateZ(Math.PI).rotateY(Math.PI/2).translate(.60,0,0),0x30373a);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  return geometry;
}

export class Models {
  private readonly batches:Record<Shape,PartBatch>;
  private readonly standardBatches:PartBatch[];
  private drawBatches:PartBatch[];
  private regionalBatches?:PartBatch[];
  private regionalEnabled=false;
  private refinedEnabled=false;
  private readonly refinedBatches:PartBatch[]=[];
  private readonly refinedVehicleBatches=new Map<VehicleShellKind,PartBatch>();
  private refinedVehicleMaterial?:T.MeshStandardMaterial;
  private readonly transportBatches:PartBatch[]=[];
  private readonly airframes=new Map<AirframeLevel,PartBatch>();
  private readonly compactRoadBodies=new Map<VehicleShellKind,PartBatch>();
  private airframeMaterial?:T.Material;
  private reserveAirframes?:PartBatch;
  private compactRoadMaterial?:T.Material;
  private boxEye?:T.Vector3;
  private actorDetail?:ActorDetailFrame;
  private detailedNeighbors=0;
  private refinedPedestrians=0;
  private streetPedestrians=0;
  private refinedVehicles=0;
  private refinedDriver=false;
  private local=new T.Object3D();private root=new T.Object3D();private mx=new T.Matrix4();private color=new T.Color();
  private direction=new T.Vector3();
  private garment?:GarmentBatch;
  private garmentBend=new T.Vector3();
  private inverseBend=new T.Quaternion();
  private coachMaterial?:T.MeshPhysicalMaterial;
  private glassMaterial?:T.MeshStandardMaterial;
  /** Skinned characters, attached by the game only while the realism budget allows them. */
  skinned?:SkinnedActorsHook;
  /** Glb vehicle bodies, attached by the game only while the realism budget allows them. */
  vehicleBodies?:VehicleBodiesHook;
  constructor(private readonly scene:T.Scene,private readonly software=false,private readonly replica=false){
    const wheelSides=software?7:12;
    const wheel=new T.CylinderGeometry(1,1,1,wheelSides);wheel.rotateZ(Math.PI/2);
    const boxes=boxBatch(paint,3200);
    const bodies=batch(carShell(software),software?paint:enamel,600);
    this.batches={
      box:boxes,
      cloth:batch(software?new T.BoxGeometry():new RoundedBoxGeometry(1,1,1,1,.19),paint,48),
      // All 24 town vehicles plus the exhibition slot and driver cockpit.
      shell:bodies,
      round:batch(new T.SphereGeometry(1,software?6:8,software?4:6),paint,500),
      wheel:batch(wheel,paint,400),
      roadWheel:batch(roadWheel(wheelSides),rubberAndAlloy,128),
      // Two rim and two tire instances per bike, including up to 31 remote bikes.
      ring:batch(new T.TorusGeometry(1,.13,software?3:5,software?10:20),paint,160),
      lamp:boxBatch(glow,600),
      coachwork:bodies,
      glass:boxes,
      sleeve:boxes,
      pedTorso:boxes,
      pedHead:boxes,
      pedHair:boxes,
      pedLimb:boxes,
      pedShoe:boxes,
    };
    this.standardBatches=this.drawBatches=[...new Set(Object.values(this.batches))];
    for(const {mesh} of this.drawBatches)scene.add(mesh);
  }
  private prepareRegionalBatches(){
    this.coachMaterial=skyReflective(sunLobe(actorMaterial(new T.MeshPhysicalMaterial({
      color:0xffffff,roughness:.34,metalness:.45,clearcoat:1,clearcoatRoughness:.04,
    })),9));
    this.coachMaterial.name='Vehicle paint';
    this.glassMaterial=roadGlass();
    this.batches.coachwork=batch(carShell(false),this.coachMaterial,240);
    this.batches.glass=boxBatch(this.glassMaterial,92);
    this.batches.sleeve=batch(new T.CylinderGeometry(.53,.38,1,6),paint,128);
    return [this.batches.coachwork,this.batches.glass,this.batches.sleeve];
  }
  private setActorQuality(regional:boolean,refined:boolean){
    if(regional===this.regionalEnabled&&refined===this.refinedEnabled)return;
    if(regional!==this.regionalEnabled){
      const extras=regional?(this.regionalBatches??=this.prepareRegionalBatches()):this.regionalBatches??[];
      for(const {mesh} of extras)if(regional)this.scene.add(mesh);else this.scene.remove(mesh);
      this.regionalEnabled=regional;
    }
    if(refined!==this.refinedEnabled){
      if(refined&&!this.refinedBatches.length){
        const count=refinedPedestrianLimit+1+(this.replica?streetPedestrianLimit:0);
        const cloth=this.replica?actorMaterial(new T.MeshLambertMaterial({vertexColors:true})):paint;
        this.batches.pedTorso=batch(pedTorsoGeometry(this.replica),cloth,count);
        this.batches.pedHead=batch(pedHeadGeometry(this.replica),paint,count);
        this.refinedBatches.push(this.batches.pedTorso,this.batches.pedHead);
        if(this.replica){
          this.batches.pedHair=batch(pedHairGeometry(),cloth,count);
          this.batches.pedLimb=batch(pedLimbGeometry(),cloth,streetPedestrianLimit*streetPedestrianLimbParts);
          this.batches.pedShoe=batch(pedShoeGeometry(),cloth,count*2);
          this.garment=garmentBatch(refinedPedestrianLimit*4);
          this.refinedBatches.push(this.garment);
          const shapes=['pedHair','pedLimb','pedShoe'] as const;
          for(const shape of shapes){
            const part=this.batches[shape];
            part.mesh.name=`Street pedestrian ${shape.slice(3).toLowerCase()}`;
            this.refinedBatches.push(part);
          }
        }
      }
      for(const {mesh} of this.refinedBatches)if(refined)this.scene.add(mesh);else this.scene.remove(mesh);
      this.refinedEnabled=refined;
    }
    this.drawBatches=regional?this.standardBatches.concat(this.regionalBatches!):this.standardBatches;
    if(refined)this.drawBatches=this.drawBatches.concat(this.refinedBatches);
    if(this.transportBatches.length)this.drawBatches=this.drawBatches.concat(this.transportBatches);
  }
  /** An eye can be supplied when this frame has no secondary actor view. */
  begin(boxEye?:T.Vector3,actorDetail?:ActorDetailFrame){
    this.boxEye=boxEye;
    const detailedSoftware=this.replica&&this.software&&actorDetail?.replicaDetail===true;
    this.actorDetail=detailedSoftware?{...actorDetail,compact:false,range:Math.max(20,actorDetail.range),
      nearbyActors:Math.max(5,actorDetail.nearbyActors)}:actorDetail;
    const regional=detailedSoftware||(!this.software&&actorDetail?.regional===true&&!actorDetail.compact);
    this.setActorQuality(regional,regional&&(this.replicaActorDetail||actorDetail?.ultra===true));
    this.detailedNeighbors=0;
    if(this.refinedEnabled){
      this.refinedPedestrians=this.refinedVehicles=0;
      this.streetPedestrians=0;
      this.refinedDriver=false;
    }
    enamel.envMapIntensity=1.0*lookControls.reflections.value;
    for(const {mesh} of this.drawBatches)mesh.geometry.instanceCount=0;
    const start=boxEye?boxIndexCount:0,count=boxEye?facingBoxIndexCount:boxIndexCount;
    this.batches.box.mesh.geometry.setDrawRange(start,count);
    this.batches.lamp.mesh.geometry.setDrawRange(start,count);
    if(this.regionalEnabled&&this.coachMaterial&&this.glassMaterial){
      this.batches.glass.mesh.geometry.setDrawRange(start,count);
      const night=actorDetail?.night??0,probe=lookControls.reflections.value*(1-.55*night);
      this.coachMaterial.envMapIntensity=1.05*probe;
      this.glassMaterial.envMapIntensity=1.6*probe;
      this.glassMaterial.emissiveIntensity=.32-.21*night;
      if(this.refinedVehicleMaterial)this.refinedVehicleMaterial.envMapIntensity=1.05*probe;
    }
  }
  get regionalActors(){return this.regionalEnabled;}
  get refinedActors(){return this.refinedEnabled;}
  get replicaActorDetail(){return this.replica&&this.actorDetail?.replicaDetail===true;}
  get streetPedestrianGeometry(){return this.refinedEnabled&&this.replicaActorDetail;}
  get roadNight(){return this.regionalEnabled?this.actorDetail?.night??0:undefined;}
  hasActorDetail(x:number,y:number,z:number,range:number){
    if(!this.regionalEnabled||!this.actorDetail)return false;
    const {eye}=this.actorDetail,dx=x-eye.x,dy=y-eye.y,dz=z-eye.z;
    return dx*dx+dy*dy+dz*dz<=range*range;
  }
  claimPedestrianDetail(x:number,y:number,z:number){
    if(!this.refinedEnabled||this.refinedPedestrians>=refinedPedestrianLimit||!this.hasActorDetail(x,y,z,44)||
      this.remaining('sleeve')<refinedPedestrianSleeveParts||this.remaining('round')<refinedPedestrianRoundParts+localActorRoundReserve)
      return false;
    this.refinedPedestrians++;
    return true;
  }
  claimStreetPedestrian(x:number,y:number,z:number){
    if(!this.streetPedestrianGeometry||this.streetPedestrians>=streetPedestrianLimit||!this.hasActorDetail(x,y,z,74)||
      this.remaining('round')<streetPedestrianRoundParts+localActorRoundReserve)return false;
    this.streetPedestrians++;
    return true;
  }
  refinedVehicle(kind:VehicleShellKind,paint:number,occupied:boolean,x:number,y:number,z:number){
    if(!this.refinedEnabled||(occupied?this.refinedDriver:this.refinedVehicles>=refinedVehicleLimit)||
      !this.hasActorDetail(x,y,z,occupied?48:28))return false;
    let shell=this.refinedVehicleBatches.get(kind);
    if(!shell){
      const material=this.refinedVehicleMaterial??=refinedVehicleMaterial(this.software);
      material.envMapIntensity=1.05*lookControls.reflections.value*(1-.55*(this.actorDetail?.night??0));
      shell=batch(createVehicleShell(kind),material,refinedVehicleLimit+1);
      shell.mesh.name=`Sculpted ${kind}`;
      this.refinedVehicleBatches.set(kind,shell);
      this.refinedBatches.push(shell);
      this.drawBatches.push(shell);
      this.scene.add(shell.mesh);
    }
    if(occupied)this.refinedDriver=true;
    else this.refinedVehicles++;
    this.mx.copy(this.root.matrix);
    this.writePart(shell,paint);
    return true;
  }
  private transportBatch(geometry:T.BufferGeometry,material:T.Material,capacity:number,name:string){
    const modeled=batch(geometry,material,capacity);
    modeled.mesh.name=name;
    this.transportBatches.push(modeled);
    this.drawBatches=[...this.drawBatches,modeled];
    this.scene.add(modeled.mesh);
    return modeled;
  }
  airframe(tint:number,simplified:boolean,cockpit:boolean){
    const {x,y,z}=this.root.position,eye=this.actorDetail?.eye;
    const distance=eye?Math.hypot(eye.x-x,eye.y-y,eye.z-z):0;
    const level:AirframeLevel=cockpit?'cockpit':distance>96?'far':this.software||simplified||distance>35?'medium':'near';
    let modeled=this.airframes.get(level);
    if(!modeled){
      const material=this.airframeMaterial??=moldedTransportMaterial(this.software,true);
      modeled=this.transportBatch(createAircraftGeometry(level),material,32,`Airframe ${level}`);
      this.airframes.set(level,modeled);
    }
    if(modeled.mesh.geometry.instanceCount>=modeled.transforms.count)return;
    this.mx.copy(this.root.matrix);
    this.writePart(modeled,tint);
    return level;
  }
  reserveAirframe(tint:number,scale:number){
    const modeled=this.reserveAirframes??=this.transportBatch(createReserveAircraftGeometry(),
      actorMaterial(this.software?new T.MeshLambertMaterial({vertexColors:true}):
        new T.MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.12})),8,'Reserve twin-engine airframe');
    if(modeled.mesh.geometry.instanceCount>=modeled.transforms.count)return false;
    this.mx.copy(this.root.matrix).scale(this.direction.setScalar(scale));
    this.writePart(modeled,tint);
    return true;
  }
  private prepareCompactRoadBody(kind:VehicleShellKind){
    let modeled=this.compactRoadBodies.get(kind);
    if(!modeled){
      const material=this.compactRoadMaterial??=moldedTransportMaterial(this.software,false);
      modeled=this.transportBatch(createCompactVehicleShell(kind),material,48,`Street body ${kind}`);
      this.compactRoadBodies.set(kind,modeled);
    }
    return modeled;
  }
  async prewarmReplicaLowShaders(renderer:T.WebGLRenderer,camera:T.Camera,trainingProps?:T.Group){
    for(const kind of vehicleShellKinds)this.prepareCompactRoadBody(kind);
    // All compact bodies share the same material and attribute layout. Finish
    // Three's existing link diagnostics and uniform reflection before play.
    const context=renderer.getContext();
    if(context.isContextLost())return;
    const previous=new Set(renderer.info.programs??[]);
    renderer.compile(this.prepareCompactRoadBody('Courier').mesh,camera,this.scene);
    if(trainingProps)renderer.compile(trainingProps,camera,this.scene);
    const programs=(renderer.info.programs??[]).filter(program=>!previous.has(program));
    const parallel=context.getExtension('KHR_parallel_shader_compile');
    if(parallel){
      const deadline=performance.now()+1500;
      while(!context.isContextLost()&&!programs.every(program=>context.getProgramParameter(program.program,parallel.COMPLETION_STATUS_KHR))){
        if(performance.now()>=deadline)return;
        await new Promise<void>(resolve=>setTimeout(resolve,16));
      }
    }
    // SwiftShader does not offer parallel completion. Run its usual
    // first-use queries during startup instead of stalling in a drive frame.
    if(!context.isContextLost())for(const program of programs)program.getUniforms();
  }
  compactRoadBody(kind:VehicleShellKind,tint:number,occupied:boolean){
    if(!this.replica)return false;
    const eye=this.actorDetail?.eye;
    if(eye&&!occupied&&eye.distanceToSquared(this.root.position)>(this.software?34**2:73**2))return false;
    const modeled=this.prepareCompactRoadBody(kind);
    if(modeled.mesh.geometry.instanceCount>=modeled.transforms.count)return false;
    this.mx.copy(this.root.matrix);
    this.writePart(modeled,tint);
    return true;
  }
  get transportNight(){return this.actorDetail?.night??0;}
  claimFaceDetail(x:number,y:number,z:number,local=false){
    const detail=this.actorDetail;
    if(!detail||(!local&&this.detailedNeighbors>=detail.nearbyActors))return false;
    const dx=x-detail.eye.x,dy=y-detail.eye.y,dz=z-detail.eye.z;
    if(dx*dx+dy*dy+dz*dz>detail.range*detail.range)return false;
    // Preserve the regular head/body parts and leave room for the local actor drawn last.
    if(this.remaining('box')<(local?32:66)||this.remaining('round')<(local?localActorRoundReserve:50))return false;
    if(!local)this.detailedNeighbors++;
    return true;
  }
  get compactFaceDetail(){return this.actorDetail?.compact===true;}
  remaining(shape:Shape){
    const batch=this.batches[shape];
    return Math.max(0,batch.transforms.count-batch.mesh.geometry.instanceCount);
  }
  at(x:number,y:number,z:number,yaw:number,lean=0,pitch=0,scaleY=1,scaleXZ=1){
    this.root.position.set(x,y,z);
    this.root.rotation.set(pitch,yaw,lean,'YXZ');
    this.root.scale.set(scaleXZ,scaleY,scaleXZ);
    this.root.updateMatrix();
  }
  part(type:Shape,x:number,y:number,z:number,w:number,h:number,d:number,tint:number,rx=0,ry=0,rz=0){
    this.local.position.set(x,y,z);this.local.scale.set(w,h,d);this.local.rotation.set(rx,ry,rz,'YXZ');
    this.place(type,tint);
  }
  segment(type:Shape,x:number,y:number,z:number,endX:number,endY:number,endZ:number,width:number,depth:number,tint:number){
    const direction=this.direction.set(endX-x,endY-y,endZ-z);
    const length=direction.length();
    if(length===0)return;
    this.local.position.set((x+endX)/2,(y+endY)/2,(z+endZ)/2);
    this.local.scale.set(width,length+.018,depth);
    this.local.quaternion.setFromUnitVectors(DOWN,direction.multiplyScalar(1/length));
    this.place(type,tint);
  }
  /** Anchor a single garment at the animated joint and both ends. */
  jointedGarment(start:JointPoint,joint:JointPoint,end:JointPoint,width:number,depth:number,tint:number){
    const batch=this.garment;
    if(!this.streetPedestrianGeometry||!batch||batch.mesh.geometry.instanceCount>=batch.transforms.count)return false;
    const [x,y,z]=start,[jointX,jointY,jointZ]=joint,[endX,endY,endZ]=end;
    const direction=this.direction.set(endX-x,endY-y,endZ-z);
    const length=direction.length();
    if(length<.04)return false;
    const midpoint=this.local.position.set((x+endX)*.5,(y+endY)*.5,(z+endZ)*.5);
    this.local.scale.set(width,length,depth);
    this.local.quaternion.setFromUnitVectors(DOWN,direction.multiplyScalar(1/length));
    const bend=this.garmentBend.set(jointX-midpoint.x,jointY-midpoint.y,jointZ-midpoint.z)
      .applyQuaternion(this.inverseBend.copy(this.local.quaternion).invert());
    const jx=Math.fround(bend.x/width),jy=Math.fround(bend.z/depth);
    const position=Math.fround(Math.max(.12,Math.min(.88,bend.y/length+.5)));
    const index=batch.mesh.geometry.instanceCount,{joints}=batch;
    if(joints.getX(index)!==jx||joints.getY(index)!==jy||joints.getZ(index)!==position){
      joints.setXYZ(index,jx,jy,position);
      changed(batch.jointChanges,index);
    }
    this.local.updateMatrix();
    this.mx.multiplyMatrices(this.root.matrix,this.local.matrix);
    this.writePart(batch,tint);
    return true;
  }
  private place(type:Shape,tint:number) {
    this.local.updateMatrix();
    this.mx.multiplyMatrices(this.root.matrix,this.local.matrix);
    if(this.boxEye&&(type==='box'||type==='lamp'||type==='glass'))faceBoxTowardsEye(this.mx.elements,this.boxEye);
    this.writePart(this.batches[type],tint,type);
  }
  private writePart(b:PartBatch,tint:number,name=b.mesh.name) {
    const i=b.mesh.geometry.instanceCount++;
    if(i>=b.transforms.count)throw new Error('Entity batch capacity exceeded: '+name);
    const elements=this.mx.elements,data=b.transforms.array,offset=i*transformStride;
    const x=Math.fround(elements[12]),y=Math.fround(elements[13]),z=Math.fround(elements[14]);
    let differs=data[offset+9]!==x||data[offset+10]!==y||data[offset+11]!==z;
    for(let a=0;a<axes.length&&!differs;a++)differs=data[offset+a]!==Math.fround(elements[axes[a]]);
    if(differs){
      for(let a=0;a<axes.length;a++)data[offset+a]=elements[axes[a]];
      data[offset+9]=x;data[offset+10]=y;data[offset+11]=z;
      changed(b.transformChanges,i);
    }
    if(b.tints[i]===tint)return;
    b.tints[i]=tint;
    this.color.setHex(tint);
    b.colors.setXYZ(i,this.color.r,this.color.g,this.color.b);
    changed(b.colorChanges,i);
  }
  /**
   * Hides every actor batch for an off-screen pass such as a reflection probe
   * face, then restores the visibility finish() chose. Call after finish().
   */
  setActorsVisible(visible:boolean){
    for(const {mesh} of this.drawBatches)mesh.visible=visible&&mesh.geometry.instanceCount>0;
  }
  finish(){
    for(const {mesh,transforms,colors,transformChanges,colorChanges} of this.drawBatches){
      mesh.visible=mesh.geometry.instanceCount>0;
      if(!mesh.visible)continue;
      flush(transforms,transformChanges,transformStride);
      flush(colors,colorChanges,3);
    }
    if(this.garment?.mesh.visible&&this.refinedEnabled)flush(this.garment.joints,this.garment.jointChanges,3);
  }
}
