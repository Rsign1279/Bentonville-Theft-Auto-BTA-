import {
  Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, type Frustum, type Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, MeshStandardMaterial,
  PlaneGeometry, Quaternion,
  RGBADepthPacking, Sphere, Texture, Vector3, type WebGLProgramParametersWithUniforms,
  BufferGeometry, Float32BufferAttribute,
} from 'three';
import { replicaTreeAtlas, treeRandom, treeSpecies } from './replicaTreeAtlas';

export type NaturalFoliageOptions = { natural: true; software?: boolean; detailed?: boolean; far?: boolean; contactShadows?: boolean };
type Plant = { transform: Matrix4; x: number; y: number; z: number; species: number; seed: number; detail: number };
type Cell = { plants: Plant[]; bounds: Sphere; accepted: boolean };
const siteStep=64, tau=Math.PI*2;
const localPos=new Vector3(), localScale=new Vector3(), worldPos=new Vector3();
const localRotation=new Quaternion(), tileRelative=new Matrix4(), copyMatrix=new Matrix4();
const vertical=new Vector3(0,1,0), normal=new Vector3(), spread=new Vector3();
const tint=new Color();
const atlasColumns=8, atlasRows=4;
const profiles = [
  { branch: 10, bush: .94, tip: .97, floor: .35, size: .56 },
  { branch: 11, bush: .85, tip: 1, floor: .34, size: .52 },
  { branch: 8, bush: .96, tip: .90, floor: .27, size: .57 },
  { branch: 10, bush: .82, tip: 1.04, floor: .17, size: .48 },
  { branch: 9, bush: .76, tip: 1.04, floor: .27, size: .42 },
] as const;

class TreeGeometry {
  readonly positions:number[]=[];
  readonly normals:number[]=[];
  readonly uvs:number[]=[];
  readonly wind:number[]=[];
  readonly indices:number[]=[];

  vertex(x:number,y:number,z:number,nx:number,ny:number,nz:number,u:number,v:number,weight:number){
    this.positions.push(x,y,z);
    this.normals.push(nx,ny,nz);
    this.uvs.push(u,v);
    this.wind.push(weight);
  }

  board(x:number,y:number,z:number,width:number,height:number,heading:number,pitch:number,species:number,weight:number){
    const start=this.positions.length/3;
    const ax=Math.cos(heading),az=Math.sin(heading), sin=Math.sin(pitch), cos=Math.cos(pitch);
    const sideX=-az*sin,sideZ=ax*sin;
    for(const [u,v] of [[-.5,-.5],[.5,-.5],[.5,.5],[-.5,.5]]){
      this.vertex(x+ax*u*width+sideX*v*height,y+cos*v*height,z+az*u*width+sideZ*v*height,
        -az,.65,ax,(species+.065+(.5+u)*.87)/atlasColumns,(.065+(.5+v)*.87)/atlasRows,weight);
    }
    this.indices.push(start,start+1,start+2,start,start+2,start+3);
  }

  branch(from:Vector3,to:Vector3,baseWidth:number,tipWidth:number,sides:number) {
    const length=spread.subVectors(to,from).length();
    if(length<=.001)return;
    const cylinder=new CylinderGeometry(tipWidth,baseWidth,length,sides,1,true);
    localRotation.setFromUnitVectors(vertical,spread.multiplyScalar(1/length));
    localPos.copy(from).lerp(to,.5);
    const start=this.positions.length/3,positions=cylinder.getAttribute('position'),normals=cylinder.getAttribute('normal'),uv=cylinder.getAttribute('uv');
    for(let i=0;i<positions.count;i++){
      worldPos.fromBufferAttribute(positions,i).applyQuaternion(localRotation).add(localPos);
      normal.fromBufferAttribute(normals,i).applyQuaternion(localRotation);
      this.vertex(worldPos.x,worldPos.y,worldPos.z,normal.x,normal.y,normal.z,
        (.065+uv.getX(i)*.87)/atlasColumns,(3.065+uv.getY(i)*.87)/atlasRows,0);
    }
    const index=cylinder.getIndex()!;
    for(let i=0;i<index.count;i++)this.indices.push(start+index.getX(i));
    cylinder.dispose();
  }

  build(){
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('normal',new Float32BufferAttribute(this.normals,3));
    geometry.setAttribute('uv',new Float32BufferAttribute(this.uvs,2));
    geometry.setAttribute('treeFlex',new Float32BufferAttribute(this.wind,1));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

export function woodlandDetailedGeometry(species:number,software:boolean){
  const rng=treeRandom(52539+species*1187), form=profiles[species], geometry=new TreeGeometry(), evergreen=species>=3;
  const branchCount=software?Math.ceil(form.branch*.73):form.branch;
  const root=new Vector3(0,-.02,0), bend=new Vector3(.024,form.floor+.15,-.016);
  const leader=new Vector3(-.041,form.tip*.91,.004);
  geometry.branch(root,bend,species===2?.057:.079,.042,software?5:7);
  geometry.branch(bend,leader,.044,.016,software?4:6);
  for(let i=0;i<branchCount;i++){
    const level=(i+.5)/branchCount, angle=i*2.39996323+rng()*.31;
    const length=form.bush*(evergreen?.91-.68*level:.80-.34*level)*(.80+rng()*.24);
    const x=Math.cos(angle)*length,z=Math.sin(angle)*length;
    const bottom=form.floor+level*(evergreen?.58:.35);
    const socket=new Vector3(bend.x*(1-level),bottom,bend.z*(1-level));
    const elbow=new Vector3(x*.51,bottom+(evergreen?.026:.102),z*.51);
    const tip=new Vector3(x,bottom+(evergreen?.052:.156),z);
    geometry.branch(socket,elbow,.022*(1-level*.55),.012,software?3:4);
    if(!software)geometry.branch(elbow,tip,.012,.004,3);
    const sprays=software?3:5;
    for(let j=0;j<sprays;j++){
      const fraction=.54+rng()*.61;
      const size=form.size*(evergreen?1-level*.60:.88-level*.20)*(.86+rng()*.35);
      const drift=(rng()-.5)*.18;
      geometry.board(x*fraction+Math.cos(angle+Math.PI/2)*drift,
        tip.y+(rng()-.48)*.16,z*fraction+Math.sin(angle+Math.PI/2)*drift,
        size*1.14,size*(evergreen?.28:.48),angle+j*1.87,(rng()-.5)*2.6,species,1);
    }
  }
  for(let i=0;i<(software?5:9);i++){
    const around=i*2.39996323, radius=rng()*(evergreen?.17:.38);
    const y=form.tip-(evergreen?.16:.24)*rng();
    const size=(evergreen?.24:.38)*(.73+rng()*.37);
    geometry.board(Math.cos(around)*radius,y,Math.sin(around)*radius,size,size*(evergreen?.55:.69),around,
      (rng()-.5)*2.65,species,1);
  }
  return geometry.build();
}

function treeCards(planes:number) {
  const geometry=new TreeGeometry();
  for(let i=0;i<planes;i++)geometry.board(0,.5,0,1.78,1.09,tau*i/(2*planes),0,0,1);
  const cards=geometry.build();
  const uvs=cards.getAttribute('uv');
  for(let i=0;i<uvs.count;i++)uvs.setXY(i,uvs.getX(i)*atlasColumns,uvs.getY(i)*atlasRows);
  return cards;
}

function plantShader(time:{value:number},kind:'detail'|'crossed'|'impostor') {
  return (shader:WebGLProgramParametersWithUniforms)=>{
    shader.uniforms.replicaWindTime=time;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float treeFlex;
      uniform float replicaWindTime;
      ${kind==='detail'?'':'attribute float plantSpecies;'}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
      #ifdef USE_INSTANCING
        float treePhase = dot(instanceMatrix[3].xz, vec2(.054, .083));
        float treeWind = sin(replicaWindTime * 1.7 + treePhase) * .035
          + sin(replicaWindTime * 2.9 + treePhase * 1.6) * .012;
        transformed.xz += vec2(1.0,.5) * treeWind * treeFlex * clamp(position.y,0.0,1.0);
      #endif`);
    if(kind!=='detail')shader.vertexShader=shader.vertexShader.replace('#include <uv_vertex>',`#include <uv_vertex>
      #ifdef USE_MAP
      vec3 plantCentre = (modelMatrix * instanceMatrix * vec4(0.0,0.5,0.0,1.0)).xyz;
      vec3 plantSight = normalize(cameraPosition - plantCentre);
      float plantRow = ${kind==='impostor'?'abs(plantSight.y) > 0.72 ? 2.0 : 1.0':'1.0'};
      vMapUv = (vMapUv + vec2(plantSpecies, plantRow)) / vec2(8.0, 4.0);
      #endif`);
    if(kind==='impostor')shader.vertexShader=shader.vertexShader.replace('#include <project_vertex>',`
      vec3 plantCentreWorld = (modelMatrix * instanceMatrix * vec4(0.0,0.5,0.0,1.0)).xyz;
      vec3 plantView = normalize(cameraPosition - plantCentreWorld + vec3(0.0001,0.0,0.0001));
      vec3 plantRight = normalize(cross(vec3(0.0,1.0,0.0),plantView));
      vec3 plantFootWorld = (modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      float high = smoothstep(0.57,0.89,abs(plantView.y));
      vec3 plantUp = normalize(mix(vec3(0.0,1.0,0.0),cross(plantView,plantRight),high));
      vec2 scale = vec2(length(instanceMatrix[0].xyz), mix(length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)*1.55,high));
      vec4 plantWorld = vec4(mix(plantFootWorld,plantCentreWorld,high) + plantRight * transformed.x * scale.x
        + plantUp * (transformed.y - 0.5 * high) * scale.y,1.0);
      vec4 mvPosition = viewMatrix * plantWorld;
      gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>',`#if defined( USE_ENVMAP ) || defined( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
      vec4 worldPosition = plantWorld;
      #endif`);
  };
}

function newPool(scene:Group,geometry:BufferGeometry,atlas:Texture,capacity:number,
  kind:'detail'|'crossed'|'impostor',software:boolean,time:{value:number}) {
  const opts={map:atlas,side:DoubleSide,alphaTest:.40};
  const material=software||kind!=='detail'?new MeshLambertMaterial(opts):new MeshStandardMaterial({...opts,roughness:.93});
  const bind=plantShader(time,kind);
  material.onBeforeCompile=bind;
  material.customProgramCacheKey=()=>`replica-forest-${kind}`;
  const mesh=new InstancedMesh(geometry,material,capacity);
  mesh.name=`Replica trees ${kind}`;
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.count=0;
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.instanceColor=new InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(DynamicDrawUsage);
  mesh.renderOrder=6;
  if(kind!=='detail')geometry.setAttribute('plantSpecies',new InstancedBufferAttribute(new Float32Array(capacity),1).setUsage(DynamicDrawUsage));
  if(!software&&kind==='detail'){
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    const depth=new MeshDepthMaterial({...opts,depthPacking:RGBADepthPacking});
    depth.onBeforeCompile=bind;
    depth.customProgramCacheKey=material.customProgramCacheKey;
    mesh.customDepthMaterial=depth;
    geometry.addEventListener('dispose',()=>depth.dispose());
  }
  scene.add(mesh);
  return mesh;
}

function newContactShadows(scene:Group){
  const material=new MeshBasicMaterial({color:0x131810,opacity:.43,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 stampUV;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\nstampUV = uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 stampUV;')
      .replace('#include <color_fragment>',`#include <color_fragment>
      vec2 shadowUV = stampUV * 2.0 - 1.0;
      float d = dot(shadowUV, shadowUV);
      float fray = sin(shadowUV.x * 19.0 + shadowUV.y * 12.0) * sin(shadowUV.y * 24.0 - shadowUV.x * 14.0);
      diffuseColor.a *= (1.0 - smoothstep(0.035, 0.94, d + fray * .12)) * (.76 + .19 * fray);`);
  };
  material.customProgramCacheKey=()=> 'replica-woodland-contact-shadows';
  const geometry=new PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const batch=new InstancedMesh(geometry,material,24);
  batch.name='Replica woodland contact shadows';
  batch.frustumCulled=false;
  batch.visible=false;
  batch.count=0;
  batch.instanceMatrix.setUsage(DynamicDrawUsage);
  scene.add(batch);
  return batch;
}

const byName=(name:string)=>/maple/i.test(name)?1:/dogwood/i.test(name)?2:/cedar/i.test(name)?3:/pine/i.test(name)?4:0;
function logicalSpecies(name:string,seed:number,far:boolean){
  if(far||!/^forest/i.test(name)){
    const roll=seed%100;
    return roll<10?3:roll<19?4:roll<29?2:roll<56?1:0;
  }
  const measured=byName(name);
  // Vary inferred canopy stands while keeping the surveyed trunk transforms.
  const roll=seed%64;
  return measured!==0?measured:roll<6?3:roll<11?4:0;
}

const windowFar=256, windowNear=48;

export class ReplicaNaturalFoliage {
  private readonly time={value:0};
  private readonly cells: Cell[];
  private readonly near:(InstancedMesh|null)[];
  private readonly middle:InstancedMesh|null;
  private readonly distant:InstancedMesh;
  private readonly undergrowth:InstancedMesh|null;
  private readonly contactShadows:InstancedMesh|null;
  private readonly rank: {plant:Plant; distance:number}[]=[];
  private readonly far:boolean;
  private readonly software:boolean;

  constructor(scene:Group,sources:readonly InstancedMesh[],options:NaturalFoliageOptions) {
    this.far=!!options.far;
    this.software=!!options.software&&!options.detailed;
    const atlas=replicaTreeAtlas();
    const inverse=scene.matrixWorld.clone().invert();
    const buckets=new Map<string,Cell>(), bounding=new Vector3();
    const width=this.far?windowFar:windowNear;
    const counts=new Array<number>(treeSpecies.length).fill(0);
    const originalSources=new Set(sources);
    const originalGeometry=new Set(sources.map(source=>source.geometry));
    const originalMaterials=new Set(sources.flatMap(source=>[source.material].flat()));
    const originalMaps=new Set([...originalMaterials].flatMap(material=>Object.values(material).filter(value=>value instanceof Texture)));
    scene.traverse(node=>{
      if(!(node instanceof Mesh)||originalSources.has(node as InstancedMesh))return;
      originalGeometry.delete(node.geometry);
      for(const material of [node.material].flat()){
        originalMaterials.delete(material);
        for(const value of Object.values(material))if(value instanceof Texture)originalMaps.delete(value);
      }
    });
    let total=0;
    for(const source of sources){
      source.updateWorldMatrix(true,false);
      tileRelative.multiplyMatrices(inverse,source.matrixWorld);
      for(let i=0;i<source.count;i++){
        source.getMatrixAt(i,copyMatrix);
        const transform=new Matrix4().multiplyMatrices(tileRelative,copyMatrix);
        bounding.setFromMatrixPosition(transform).applyMatrix4(scene.matrixWorld);
        const {x,y,z}=bounding, key=`${Math.floor(x/width)}:${Math.floor(z/width)}`;
        const seed=(Math.imul(Math.round(x*5),734593)^Math.imul(Math.round(z*5),58337))>>>0;
        const species=logicalSpecies(source.name,seed,this.far);
        const cell=buckets.get(key)??{plants:[],bounds:new Sphere(),accepted:false};
        cell.plants.push({transform,x,y,z,species,seed,detail:-1});
        buckets.set(key,cell);
        counts[species]++;
        total++;
      }
      source.removeFromParent();
      source.dispose();
    }
    for(const geometry of originalGeometry)geometry.dispose();
    for(const material of originalMaterials)material.dispose();
    for(const map of originalMaps){map.image?.close?.();map.dispose();}
    this.cells=[...buckets.values()];
    for(const cell of this.cells){
      const area=cell.bounds;
      for(const plant of cell.plants)area.center.add(worldPos.set(plant.x,plant.y,plant.z));
      area.center.divideScalar(cell.plants.length);
      for(const plant of cell.plants){
        const distance=area.center.distanceTo(worldPos.set(plant.x,plant.y,plant.z));
        localScale.setFromMatrixScale(plant.transform);
        area.radius=Math.max(area.radius,distance+Math.max(localScale.x,localScale.y,localScale.z)*1.2+2);
      }
    }
    this.near=counts.map((count,species)=>this.far||!count?null:newPool(scene,woodlandDetailedGeometry(species,this.software),
      atlas,Math.min(count,this.software?10:46),'detail',this.software,this.time));
    this.middle=this.far?null:newPool(scene,treeCards(this.software?2:3),atlas,total,'crossed',this.software,this.time);
    this.distant=newPool(scene,treeCards(1),atlas,total,'impostor',this.software,this.time);
    this.undergrowth=this.far||this.software?null:newPool(scene,treeCards(2),atlas,42,'crossed',false,this.time);
    this.contactShadows=options.software&&!this.far&&options.contactShadows?newContactShadows(scene):null;
  }

  update(x:number,y:number,z:number,tier:0|1|2|3,frustum:Frustum|undefined,reach:number,time:number) {
    this.time.value=time;
    const nearRadius=[24,39,54,72][tier], midRadius=[74,108,151,213][tier];
    let changed=false,goNear=0;
    this.rank.length=0;
    for(const cell of this.cells){
      const {center,radius}=cell.bounds;
      const dx=center.x-x,dy=center.y-y,dz=center.z-z;
      const limit=reach+radius+(cell.accepted?15:0);
      const enabled=dx*dx+dy*dy+dz*dz<limit*limit&&(!frustum||frustum.intersectsSphere(cell.bounds));
      changed ||= cell.accepted!==enabled;
      cell.accepted=enabled;
      if(this.far||!enabled)continue;
      if(dx*dx+dy*dy+dz*dz>(radius+nearRadius+10)**2)continue;
      for(const plant of cell.plants){
        const px=plant.x-x,py=plant.y-y,pz=plant.z-z, distance=px*px+py*py+pz*pz;
        if(distance<=(nearRadius+(plant.detail===2?6:0))**2)this.rank.push({plant,distance});
      }
    }
    if(this.far){
      if(changed){
        this.distant.count=0;
        for(const cell of this.cells)if(cell.accepted)for(const plant of cell.plants)this.stamp(this.distant,plant);
        this.upload(this.distant);
      }
      return;
    }
    this.rank.sort((a,b)=>a.distance-b.distance);
    const highest=this.software?[7,10,14,18][tier]:[22,33,43,58][tier];
    const nearSet=new Set(this.rank.slice(0,highest).map(candidate=>candidate.plant));
    for(const cell of this.cells){
      for(const plant of cell.plants){
        const distance=cell.accepted&&!this.far?(plant.x-x)**2+(plant.y-y)**2+(plant.z-z)**2:Infinity;
        const detail=!cell.accepted?-1:this.far?0:nearSet.has(plant)?2:
          distance<(midRadius+(plant.detail===1?11:0))**2?1:0;
        if(detail!==plant.detail){plant.detail=detail;changed=true;}
        if(detail===2)goNear++;
      }
    }
    if(!changed)return;
    const pools=[this.distant,this.middle,...this.near,this.undergrowth];
    for(const pool of pools)if(pool)pool.count=0;
    for(const cell of this.cells){
      if(!cell.accepted)continue;
      for(const plant of cell.plants){
        const batch=plant.detail===2?this.near[plant.species]:plant.detail===1?this.middle:this.distant;
        if(!batch||batch.count>=batch.instanceMatrix.count){
          this.stamp(this.middle??this.distant,plant);
        }else this.stamp(batch,plant);
      }
    }
    if(this.undergrowth&&goNear){
      const budget=tier>=2?42:12;
      for(const {plant} of this.rank){
        if(this.undergrowth.count>=budget)break;
        if(plant.detail!==2||plant.seed%4===0)continue;
        const angle=tau*(plant.seed%29)/29;
        localPos.setFromMatrixPosition(plant.transform);
        localPos.x+=Math.cos(angle)*1.1;
        localPos.z+=Math.sin(angle)*1.1;
        const shrubScale=.62+plant.seed%6*.13;
        copyMatrix.makeScale(shrubScale,.61*shrubScale,shrubScale).setPosition(localPos);
        this.stamp(this.undergrowth,plant,copyMatrix,2);
        if(tier<2||this.undergrowth.count>=budget)continue;
        const grassScale=.25+plant.seed%13*.034;
        localPos.x+=Math.sin(angle)*1.5;
        localPos.z-=Math.cos(angle)*1.5;
        copyMatrix.makeScale(1.9*grassScale,grassScale,1.9*grassScale).setPosition(localPos);
        this.stamp(this.undergrowth,plant,copyMatrix,5);
      }
    }
    if(this.contactShadows){
      const pool=this.contactShadows;
      pool.count=0;
      for(const {plant} of this.rank){
        if(pool.count>=pool.instanceMatrix.count)break;
        localPos.setFromMatrixPosition(plant.transform);
        localScale.setFromMatrixScale(plant.transform);
        const radius=Math.max(.75,Math.min(4.2,Math.sqrt(localScale.x*localScale.z)*.72));
        localPos.y+=.045;
        copyMatrix.makeScale(radius,1,radius*.88).setPosition(localPos);
        pool.setMatrixAt(pool.count++,copyMatrix);
      }
      pool.visible=pool.count>0;
      if(pool.count){
        pool.instanceMatrix.clearUpdateRanges();
        pool.instanceMatrix.addUpdateRange(0,pool.count*16);
        pool.instanceMatrix.needsUpdate=true;
      }
    }
    for(const pool of pools)if(pool)this.upload(pool);
  }

  private upload(pool:InstancedMesh){
    pool.visible=pool.count>0;
    if(!pool.count)return;
    const profile=pool.geometry.getAttribute('plantSpecies') as InstancedBufferAttribute|undefined;
    for(const [attribute,cells] of [[pool.instanceMatrix,16],[pool.instanceColor!,3],[profile,1]] as const){
      if(!attribute)continue;
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,pool.count*cells);
      attribute.needsUpdate=true;
    }
  }

  private stamp(mesh:InstancedMesh,plant:Plant,transform=plant.transform,species=plant.species){
    const index=mesh.count++;
    mesh.setMatrixAt(index,transform);
    tint.setRGB(.81+.31*(plant.seed%997)/997,.86+.21*(plant.seed%761)/761,.74+.34*(plant.seed%479)/479);
    mesh.setColorAt(index,tint);
    const profiles = mesh.geometry.getAttribute('plantSpecies') as InstancedBufferAttribute|undefined;
    profiles?.setX(index,species);
  }
}
