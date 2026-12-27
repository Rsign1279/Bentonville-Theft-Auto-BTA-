import {detailFunctions} from './surfaceDetail';
import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, Euler, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshStandardMaterial, Quaternion, RepeatWrapping,
  RGBAFormat, SRGBColorSpace, Texture, UnsignedByteType, Vector3,
} from 'three';
import { finishReplicaCrystalCopper, prepareReplicaCopperWeathering } from './replicaCrystalCopper';
import type { Door } from './BentonvilleStream';
import { residentialRoofs, type ReplicaRoofCollision } from './replicaResidentialRoofs';
import { setResidentialDetail } from './replicaResidentialFronts';
import { describeReplicaRoofs, finishRoofProgram, marketWorkshopRoof, showRoofEquipment } from './replicaRoofArt';
import { showReplicaFacadeJoinery, type ReplicaFacadeSource } from './replicaFacadeJoinery';
import { replicaGlassReflection } from './replicaGlazing';
export type { ReplicaRoofCollision } from './replicaResidentialRoofs';

type SurveyFinish = 'survey-brick'|'survey-glass';
type Finish = 'siding'|'brick'|'metal'|'concrete'|'glass'|'timber'|'membrane'|'shingles'|'gravel'|'copper'|'limestone'|SurveyFinish;
type Aperture = readonly [number,number,number,number,number];
type Sheet = { color:DataTexture; normal?:DataTexture; finish?:DataTexture };
const wallApertures = {
  siding:[.27,.25,.73,.72,2], brick:[.27,.25,.73,.72,3], timber:[.27,.25,.73,.72,2],
  metal:[.12,.25,.88,.72,4], concrete:[.13,.25,.87,.72,3], glass:[.04,.08,.96,.88,3],
} as const satisfies Partial<Record<Finish,Aperture>>;
const detailBudget=32;
const walls = new Set(['buildings','infill','landmarks','clarendon','west','bcc_shell']);
const roofNodes = new Set(['buildings','infill','landmarks','new_shells','clarendon','west','bcc_shell']);
const sheets = new Map<string, Sheet>();
const windowLight={value:0};
const f=(x:number)=>x-Math.floor(x);
const clamp=(x:number)=>Math.max(0,Math.min(1,x));
const noise=(x:number,y:number)=>f(Math.sin(x*23.427+y*71.872)*41471.435);
const distanceToEdge=(x:number)=>Math.min(f(x),1-f(x));

export function setReplicaFacadeNight(night:number){windowLight.value=clamp(night);}

function classify(group:string,material:MeshStandardMaterial,rich:boolean):Finish|undefined{
  const name=material.name.toLowerCase();
  if(material.vertexColors&&!material.map){
    if(group==='new_shells'&&name==='running bond brick')return 'survey-brick';
    if(group==='frontages'&&name==='window glass')return 'survey-glass';
  }
  if(roofNodes.has(group)){
    if(group==='buildings'&&name.startsWith('ortho '))return 'membrane';
    // The West survey uses the same image for its separate roof and ground primitives.
    if(rich&&group==='west'&&name.startsWith('west campus · usda naip'))return 'membrane';
    if(/^(?:roof seam sheet|roof_white|roof_grey|roof membrane|survey roof)/.test(name))return 'membrane';
    if(/^(?:roof_dark|roof_peel|roof shingles)/.test(name))return 'shingles';
    if(name==='roof_gravel')return 'gravel';
    if(name==='roof_copper'||name==='roof_silver')return 'copper';
  }
  if(!walls.has(group)||(!material.map&&name!=='infill walls'))return;
  // Leave registered illustrations and facade geometry as authored. Repeating
  // wall sheets have repeating UVs and a repeat sampler, both absent from the illustrated fronts.
  if(name==='walmart_museum'||name==='courthouse'||material.map?.wrapS!==RepeatWrapping)return;
  const palette=material.color;
  if(palette.r<.24&&palette.b>palette.r*1.06)return 'glass';
  if(palette.b>palette.r*1.12)return 'metal';
  if(palette.r>palette.g*1.34&&palette.r>palette.b*1.6)return 'brick';
  if(palette.r>.62)return 'siding';
  if(palette.r>palette.g*1.24)return 'timber';
  return 'concrete';
}

function roofFinishHint(group:string,kind:Finish,mesh:Mesh){
  if(kind==='shingles'||kind==='gravel'||kind==='copper')return kind;
  if(group==='landmarks'&&kind==='membrane'){
    if(mesh.name.replace(/[^a-z0-9]/gi,'').toLowerCase().startsWith('8thstreetmarket'))return 'market';
    return 'reflective';
  }
}

function atlasSample(kind:Finish,u:number,v:number){
  const grit=noise(Math.floor(u*256),Math.floor(v*256))-.5;
  const mottled=Math.sin(u*18.8496)*Math.cos(v*25.1327)*.06+Math.sin((u+v)*43.9823)*.03;
  let tone=.84+mottled+grit*.09, rough=.81, height=.58, ao=1;
  let tint:readonly [number,number,number]=[1,.98,.95];
  if(kind==='brick'||kind==='shingles'){
    const courses=kind==='brick'?33:13;
    const row=Math.floor(v*courses), along=u*18+row%2*.5;
    const edge=Math.min(distanceToEdge(along),distanceToEdge(v*courses));
    const joint=clamp((.075-edge)*28);
    const fired=noise(Math.floor(along)%18,row);
    tone=(.69+.24*fired+mottled+grit*.13)*(1-.12*joint)+joint*.14;
    rough=.78+.16*joint;
    height=.35+.29*(1-joint)+grit*.028;
    ao=1-.16*joint;
    tint=kind==='brick'?[1,.96,.89]:[.94,.96,1];
  }else if(kind==='siding'||kind==='metal'||kind==='timber'){
    const cut=kind==='siding'?f(v*19):f(u*(kind==='metal'?15:19));
    const lip=clamp(cut*8);
    tone=.65+.29*lip+mottled+grit*.06;
    rough=kind==='metal'?.47:.68;
    height=.3+.32*lip;
    ao=.79+.21*lip;
  }else if(kind==='membrane'||kind==='concrete'||kind==='copper'){
    const seam=kind==='concrete'?Math.min(distanceToEdge(u*2),distanceToEdge(v*3)):
      distanceToEdge(u*(kind==='copper'?5:3));
    const inset=clamp((.021-seam)*45);
    tone-=inset*.24;
    height+=inset*(kind==='copper'?.24:-.12);
    rough=kind==='copper'?.48:.89;
    tint=kind==='copper'?[.88,1,.97]:[1,.99,.96];
  }else if(kind==='limestone'){
    const course=distanceToEdge(v*5);
    const breakJoint=distanceToEdge(u*2+Math.floor(v*5)%2*.33);
    const joint=clamp((.018-Math.min(course,breakJoint))*58);
    const stone=noise(Math.floor(u*2+Math.floor(v*5)%2*.33),Math.floor(v*5));
    tone=.87+mottled+grit*.075+(stone-.5)*.09-joint*.25;
    height=.52+grit*.035-joint*.16;
    rough=.88+joint*.08;
    ao=1-joint*.19;
    tint=[1,.983,.941];
  }else if(kind==='gravel'){
    height+=grit*.23;
    tone+=grit*.24;
    rough=.93;
  }

  let rgb=tint.map(c=>tone*c);
  let pane=0;
  const window=(wallApertures as Partial<Record<Finish,Aperture>>)[kind];
  if(window){
    const [left,top,right,bottom,mullions]=window;
    const edge=Math.min(u-left,right-u,v-top,bottom-v);
    if(edge>-.032){
      const bevel=clamp((-edge+.003)*48);
      const sill=v>bottom&&v<bottom+.024;
      rgb=[(.73+mottled)*(1-.24*bevel),(.71+mottled)*(1-.24*bevel),(.67+mottled)*(1-.24*bevel)];
      height=sill?.85:.79;
      rough=.61;
      ao=.92;
    }
    if(edge>0){
      const across=(u-left)/(right-left);
      const down=(v-top)/(bottom-top);
      const bar=Math.min(distanceToEdge(across*mullions),Math.abs(down-.38)*1.9);
      if(bar>.024&&edge>.007){
        const reflection=clamp(1-v)*.18+.05*Math.sin(u*19+v*5)+grit*.018;
        const curtains=.022*Math.cos(u*97)+.012*Math.cos(v*204);
        const shade=.51+.49*clamp(edge*37);
        rgb=[(.16+reflection+curtains)*shade,(.219+reflection+curtains)*shade,(.25+reflection*1.14+curtains)*shade];
        ao=.66+shade*.23;
        height=.26;
        rough=.24+curtains;
        pane=clamp(edge*100);
      }else{
        rgb=[.37,.41,.43];
        height=.74;
        rough=.43;
        ao=.9;
      }
    }
  }
  return {rgb,rough,height,ao,pane};
}

function sheetTexture(bytes:Uint8Array,size:number,srgb=false){
  const tex=new DataTexture(bytes,size,size,RGBAFormat,UnsignedByteType);
  if(srgb)tex.colorSpace=SRGBColorSpace;
  tex.wrapS=tex.wrapT=RepeatWrapping;
  tex.generateMipmaps=true;
  tex.magFilter=LinearFilter;
  tex.minFilter=LinearMipmapLinearFilter;
  tex.needsUpdate=true;
  return tex;
}

function sheetsFor(kind:Finish,software:boolean){
  const key=kind+(software?'-low':'-detail');
  const prior=sheets.get(key);
  if(prior)return prior;
  const size=software?128:256,count=size*size;
  const base=new Uint8Array(count*4);
  const heights=software?undefined:new Float32Array(count);
  const packed=software?undefined:new Uint8Array(count*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const index=x+y*size, p=index*4;
    const {rgb,rough,height,ao,pane}=atlasSample(kind,(x+.5)/size,(y+.5)/size);
    for(let c=0;c<3;c++)base[p+c]=Math.round(clamp(rgb[c])*255);
    base[p+3]=255;
    if(heights&&packed){
      heights[index]=height;
      packed[p]=Math.round(clamp(ao)*255);
      packed[p+1]=Math.round(clamp(rough)*255);
      packed[p+2]=kind==='copper'||kind==='metal'?148:0;
      packed[p+3]=Math.round(pane*255);
    }
  }
  const sheet:Sheet={color:sheetTexture(base,size,true)};
  if(heights&&packed){
    const normal=new Uint8Array(count*4);
    for(let y=0;y<size;y++)for(let x=0;x<size;x++){
      const dx=heights[(x+1)%size+y*size]-heights[(x+size-1)%size+y*size];
      const dy=heights[x+(y+1)%size*size]-heights[x+(y+size-1)%size*size];
      const len=Math.hypot(dx,dy,.37), p=(x+y*size)*4;
      normal[p]=Math.round((.5-.5*dx/len)*255);
      normal[p+1]=Math.round((.5-.5*dy/len)*255);
      normal[p+2]=Math.round((.5+.185/len)*255);
      normal[p+3]=255;
    }
    sheet.normal=sheetTexture(normal,size);
    sheet.finish=sheetTexture(packed,size);
  }
  sheets.set(key,sheet);
  return sheet;
}

/** Clone a texture handle per streamed model. Three retains its shared pixel source
 * until the last handle is evicted, so the ordinary tile cleanup stays valid. */
function tileSheet(kind:Finish,software:boolean):Sheet{
  const {color,normal,finish}=sheetsFor(kind,software);
  return {color:color.clone(),normal:normal?.clone(),finish:finish?.clone()};
}

function withRoomDepth(material:MeshStandardMaterial, finish:DataTexture){
  material.customProgramCacheKey=()=> 'replica-window-depth-v1';
  material.onBeforeCompile=shader=>{
    shader.uniforms.replicaAperture={value:finish};
    shader.uniforms.replicaWindowNight=windowLight;
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      uniform sampler2D replicaAperture;
      uniform float replicaWindowNight;
      float replicaPane = 0.0;
      float replicaRoom = 0.0;`)
      .replace('#include <map_fragment>',`
      vec2 replicaUV = vMapUv;
      replicaPane = texture2D(replicaAperture, replicaUV).a;
      vec3 sx = dFdx(-vViewPosition), sy = dFdy(-vViewPosition);
      vec2 tx = dFdx(replicaUV), ty = dFdy(replicaUV);
      if (replicaPane > .15) {
        float jacobian = tx.x * ty.y - tx.y * ty.x;
        vec3 N = normalize(cross(sx, sy));
        float face = max(.35, abs(dot(normalize(vViewPosition),N)));
        vec3 T = normalize((sx * ty.y - sy * tx.y) * sign(jacobian) + vec3(.00001));
        vec3 B = normalize((sy * tx.x - sx * ty.x) * sign(jacobian) + vec3(.00001));
        vec2 shift = vec2(dot(normalize(vViewPosition),T),dot(normalize(vViewPosition),B));
        vec2 deepUV = replicaUV + clamp(shift * .052 / face,vec2(-.085),vec2(.085));
        vec2 room = fract(deepUV);
        float interior = .65 + .28 * smoothstep(.17,.31,room.y);
        float shade = .75 + .25 * smoothstep(.08,.13,fract(room.x * 7.0));
        replicaRoom = interior * shade;
        replicaUV = mix(replicaUV,deepUV,replicaPane * texture2D(replicaAperture,deepUV).a * .58);
      }
      vec4 sampledDiffuseColor = texture2D(map,replicaUV);
      sampledDiffuseColor.rgb *= mix(1.0,.7 + replicaRoom * .45,replicaPane);
      diffuseColor *= sampledDiffuseColor;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lightSwitch = step(.68,fract(sin(dot(floor(vMapUv),vec2(23.23,29.7))) * 7438.324));
        totalEmissiveRadiance += vec3(1.0,.54,.19) * replicaPane * replicaRoom * lightSwitch * replicaWindowNight * .75;`);
  };
}

/** Shade the survey's already-modeled masonry and window inserts in place. Their
 * original vertex colors, openings, and glass extents remain the base layer. */
function finishSurveyedExterior(material:MeshStandardMaterial,kind:SurveyFinish){
  material.customProgramCacheKey=()=>`replica-${kind}-${kind==='survey-glass'?'p15':'p4'}`;
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\n varying vec3 vReplicaSurveyWorld;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vReplicaSurveyWorld = (modelMatrix * vec4(position,1.0)).xyz;`);
    shader.uniforms.replicaSurveyNight=windowLight;
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 vReplicaSurveyWorld;
        uniform float replicaSurveyNight;
        ${kind==='survey-glass'?replicaGlassReflection:''}`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 surveyFace = cross(dFdx(vReplicaSurveyWorld),dFdy(vReplicaSurveyWorld));
        float surveySide = abs(surveyFace.x)>abs(surveyFace.z) ? vReplicaSurveyWorld.z : vReplicaSurveyWorld.x;
        ${kind==='survey-brick'?`
          vec2 surveyMasonry = vec2(surveySide/.226, vReplicaSurveyWorld.y/.076);
          vec2 surveyFootprint = fwidth(surveyMasonry);
          vec2 surveyCourse = surveyMasonry + vec2(mod(floor(surveyMasonry.y),2.0)*.5,0.0);
          vec2 surveyEdge = .5-abs(fract(surveyCourse)-.5);
          vec2 surveyJoint = 1.0-smoothstep(vec2(.018,.041),vec2(.028,.060)+surveyFootprint,surveyEdge);
          float surveyDetail = 1.0-smoothstep(.20,.80,max(surveyFootprint.x,surveyFootprint.y));
          vec2 surveyUnit = floor(surveyCourse);
          float surveyKiln = fract(sin(dot(surveyUnit,vec2(22.15,41.73)))*24634.634);
          float surveyAge = sin(surveySide*.53+vReplicaSurveyWorld.y*.26)*.05;
          vec3 surveyBrick = diffuseColor.rgb*vec3(.64,.73,.77)*(.94+surveyAge+(surveyKiln-.5)*.16*surveyDetail);
          diffuseColor.rgb = mix(surveyBrick,vec3(.232,.194,.158),max(surveyJoint.x,surveyJoint.y)*surveyDetail*.83);`
        :`
          vec3 surveyEyeFace = normalize(cross(dFdx(vViewPosition),dFdy(vViewPosition)));
          float surveyReflection = pow(1.0-clamp(abs(dot(surveyEyeFace,normalize(vViewPosition))),0.0,1.0),2.5);
          vec3 surveyWorldView=normalize(cameraPosition-vReplicaSurveyWorld);
          vec3 surveyNormal=normalize(surveyFace);
          vec3 surveyRay=reflect(-surveyWorldView,surveyNormal);
          vec3 surveyMirror=replicaReflection(surveyRay,vReplicaSurveyWorld,replicaSurveyNight);
          float surveySky=clamp(.41-.49*normalize(vViewPosition).y+.13*sin(surveySide*.61+vReplicaSurveyWorld.y*.27),0.0,1.0);
          vec3 surveyTint=mix(vec3(.033,.052,.061),vec3(.107,.170,.202),surveySky);
          // Keep the original tinted glass under the directional reflection.
          float surveyDay=1.0-replicaSurveyNight*.80;
          vec3 surveyGlazing=mix(diffuseColor.rgb,surveyTint,.28+.44*surveyReflection)*surveyDay;
          diffuseColor.rgb=mix(surveyGlazing,surveyMirror*vec3(.54,.66,.76),.10+.28*surveyReflection);`}`);
    if(kind!=='survey-brick')return;
    // Fired faces vary from brick to brick; recessed mortar is fully matte.
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>\n${detailFunctions}`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        float surveyMortar = max(surveyJoint.x,surveyJoint.y)*surveyDetail;
        roughnessFactor = mix(roughnessFactor, mix(.68+.26*surveyKiln, .97, surveyMortar), surveyDetail);
        normal = detailBump(normal, -vViewPosition, -.006*surveyMortar);`);
  };
}

/** Share the column's highest chart ordinate across that wall. This leaves
 * partial storeys and the space immediately below a roof edge free of glazing. */
function attachEaveChart(mesh:Mesh) {
  const {geometry}=mesh;
  if(geometry.hasAttribute('replicaEaveUv'))return;
  const position=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  const columns=new Map<string,{low:number; high:number; topV:number}>();
  const key=(i:number)=>`${Math.round(position.getX(i)*100)}:${Math.round(position.getZ(i)*100)}`;
  // The GLB groups corners from several buildings in one primitive. Use the
  // indexed walls only, leaving unused corner values outside the chart.
  const chart=new Float32Array(position.count).fill(-30);
  const index=geometry.index;
  const indices=index?new Set(index.array):new Set(Array.from({length:position.count},(_,i)=>i));
  for(const i of indices){
    const k=key(i),y=position.getY(i),column=columns.get(k);
    if(!column){columns.set(k,{low:y,high:y,topV:uv.getY(i)});continue;}
    column.low=Math.min(column.low,y);
    if(y>column.high){column.high=y;column.topV=uv.getY(i);}
  }
  for(const i of indices){
    const column=columns.get(key(i));
    if(column&&column.high-column.low>1.5)chart[i]=column.topV;
  }
  geometry.setAttribute('replicaEaveUv',new BufferAttribute(chart,1));
}

const commercialDoorKinds=new Set(['cafe','market','shop','work','workshop','fitness','generic']);
const commercialFronts=new WeakMap<Mesh,BuildingDetail[]>();

/** Match commercial door anchors to the plain surveyed wall, keeping the entry itself open. */
function attachCommercialFronts(mesh:Mesh,doors:readonly Door[]){
  const known=commercialFronts.get(mesh);
  if(known)return known;
  const {geometry}=mesh,position=geometry.getAttribute('position'),index=geometry.index;
  const profile=new Float32Array(position.count),details:BuildingDetail[]=[];
  const cellSize=20,cells=new Map<string,Door[]>();
  if(['buildings','infill'].includes(mesh.userData.group))for(const door of doors){
    if(!commercialDoorKinds.has(door.kind))continue;
    const key=`${Math.floor(door.point[0]/cellSize)}:${Math.floor(door.point[2]/cellSize)}`;
    const cell=cells.get(key)??[];
    cell.push(door);
    cells.set(key,cell);
  }
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),normal=new Vector3(),ab=new Vector3(),ac=new Vector3();
  const done=new Set<number>();
  if(cells.size)for(let i=0;i<(index?.count??position.count)-2;i+=3){
    const ia=index?.getX(i)??i,ib=index?.getX(i+1)??i+1,ic=index?.getX(i+2)??i+2;
    a.fromBufferAttribute(position,ia).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(position,ib).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(position,ic).applyMatrix4(mesh.matrixWorld);
    const lower=Math.min(a.y,b.y,c.y),upper=Math.max(a.y,b.y,c.y),height=upper-lower;
    if(height<2.8||height>12)continue;
    const width=Math.max(a.distanceTo(b),a.distanceTo(c),b.distanceTo(c));
    if(width<6||width>100)continue;
    normal.crossVectors(ab.subVectors(b,a),ac.subVectors(c,a)).normalize();
    if(Math.abs(normal.y)>.12)continue;
    const minX=Math.floor((Math.min(a.x,b.x,c.x)-2)/cellSize),maxX=Math.floor((Math.max(a.x,b.x,c.x)+2)/cellSize);
    const minZ=Math.floor((Math.min(a.z,b.z,c.z)-2)/cellSize),maxZ=Math.floor((Math.max(a.z,b.z,c.z)+2)/cellSize);
    const ax=-normal.z,az=normal.x, origin=a.x*ax+a.z*az;
    const from=Math.min(origin,b.x*ax+b.z*az,c.x*ax+c.z*az),to=Math.max(origin,b.x*ax+b.z*az,c.x*ax+c.z*az);
    for(let x=minX;x<=maxX;x++)for(let z=minZ;z<=maxZ;z++)for(const door of cells.get(`${x}:${z}`)??[]){
      const [px,py,pz]=door.point,[nx,nz]=door.normal;
      const facing=nx*normal.x+nz*normal.z;
      const across=px*ax+pz*az;
      const separation=(px-a.x)*normal.x+(py-a.y)*normal.y+(pz-a.z)*normal.z;
      if(Math.abs(facing)<.92||Math.abs(separation)>.95||Math.abs(py-lower)>1.25||across<from+.06||across>to-.06)continue;
      const seed=noise(door.id*.71,door.id+27),style=['work','workshop'].includes(door.kind)?.86:door.kind==='generic'?.24+.5*seed:.53+.28*seed;
      profile[ia]=profile[ib]=profile[ic]=style;
      if(done.has(door.id)||details.length>=48)continue;
      const offset=Math.max(door.width*.5+.29,.95);
      if(across-offset-.21<from||across+offset+.21>to)continue;
      const doorX=px-separation*normal.x,doorZ=pz-separation*normal.z;
      const top=py+Math.min(2.85,upper-py-.28),tall=top-py-.3;
      if(tall<1.9)continue;
      const yaw=Math.atan2(-az,ax);
      const tint=style>.78?0x475458:style>.52?0x917663:0xc5b29b;
      const rank=.55+seed*.45;
      const point=(along:number,y:number)=>new Vector3(doorX+ax*along+nx*.078,y,doorZ+az*along+nz*.078);
      for(const side of [-1,1])details.push({position:point(side*offset,py+.23+tall/2),
        scale:new Vector3(.19,tall,.17),yaw,tilt:0,color:tint,rank,kind:'trim'});
      details.push({position:point(0,top),scale:new Vector3(offset*2+.22,.18,.20),yaw,tilt:0,
        color:tint,rank,kind:'trim'});
      done.add(door.id);
    }
  }
  geometry.setAttribute('replicaCommercial',new BufferAttribute(profile,1));
  commercialFronts.set(mesh,details);
  return details;
}

function finishExterior(material:MeshStandardMaterial,kind:Finish,wall:boolean,diverseRoof:boolean){
  const prior=material.onBeforeCompile;
  material.customProgramCacheKey=()=> `replica-exterior-p5-${kind}-${material.normalMap?'normal':'flat'}${diverseRoof?'-roof-forms':''}`;
  material.onBeforeCompile=(shader,renderer)=>{
    prior(shader,renderer);
    shader.uniforms.replicaBuildingNight=windowLight;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        varying vec3 vReplicaBuilding;
        ${wall?'attribute float replicaEaveUv; attribute float replicaCommercial; varying float vReplicaEaveUv; varying float vReplicaCommercial;':''}`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vReplicaBuilding=(modelMatrix*vec4(position,1.0)).xyz;
        ${wall?'vReplicaEaveUv=replicaEaveUv; vReplicaCommercial=replicaCommercial;':''}`);
    const variety=diverseRoof?'':`float marks = sin(vReplicaBuilding.x * .24 + vReplicaBuilding.z * .09)
        * cos(vReplicaBuilding.z * .27 - vReplicaBuilding.x * .11 + vReplicaBuilding.y * .32);
      float runoff = sin(vReplicaBuilding.x * 3.1 + vReplicaBuilding.z * 2.8);
      diffuseColor.rgb *= (.84 + marks * .10 + runoff * .035);`;
    const wallFinish=wall?`
      vec2 facade = fract(vMapUv);
      float panel = fract(sin(dot(floor(vMapUv),vec2(36.29,71.73))) * 26519.23);
      float edgeFoot = max(0.0, 1.0 - abs(facade.y - .92) * 12.0);
      diffuseColor.rgb *= 1.0 - edgeFoot * .22;
      // Pass 33 (softened Pass 34 so the seam is not dark/muddy): ground-contact occlusion where the ground-floor wall meets the sidewalk.
      float groundFloor = step(0.0,vMapUv.y)*step(vMapUv.y,.999);
      diffuseColor.rgb *= 1.0 - groundFloor * (1.0 - smoothstep(.0,.10,facade.y)) * .10;
      float frameH = ${kind==='siding'?'.73':'.78'};
      float frameW = ${kind==='siding'?'.251':'.346'};
      float inside = min(frameW - abs(facade.x - .5), min(facade.y - .22, frameH - facade.y));
      float commercial = step(.15,vReplicaCommercial) * step(0.0,vMapUv.y)*step(vMapUv.y,.999);
      float steel = smoothstep(.65,.84,vReplicaCommercial);
      float bayWidth = mix(.392,.457,steel);
      float tallInside = min(bayWidth-abs(facade.x-.5),min(facade.y-.10,.882-facade.y));
      vec3 facingColor = mix(vec3(.26,.161,.118),vec3(.127,.166,.173),steel);
      facingColor *= .76 + diffuseColor.rgb*.65;
      float lintel = 1.0-smoothstep(.013,.040,abs(facade.y-.916));
      diffuseColor.rgb = mix(diffuseColor.rgb,facingColor+vec3(.058,.053,.047)*lintel,commercial*.88);
      ${kind==='brick'?`
        float groundBand = step(0.0,vMapUv.y)*step(vMapUv.y,.99);
        float showcase = min(.381 - abs(facade.x - .5),min(facade.y-.17,.83-facade.y));
        inside=mix(inside,max(inside,showcase),groundBand*step(.20,panel));`:''}
      inside=mix(inside,tallInside,commercial);
      float fullBay = step(vReplicaEaveUv + .019, floor(vMapUv.y) + .223);
      if (fullBay < .5 && inside > -.045) {
        vec3 strip = texture2D(map, vec2(.020,facade.y)).rgb;
        vec3 tileInk = texture2D(map, vMapUv).rgb;
        diffuseColor.rgb *= min(vec3(3.7), strip / max(vec3(.055),tileInk));
      }
      float panes = step(.015,inside)*fullBay;
      float reveal = smoothstep(.0,.041,inside);
      float steep = normalize(vViewPosition).y;
      float softCloud = .045 * sin(facade.x * 7.0 - facade.y * 4.0 + steep * 4.8);
      vec3 wallNormal=normalize(cross(dFdx(vReplicaBuilding),dFdy(vReplicaBuilding)));
      vec3 viewRay=normalize(cameraPosition-vReplicaBuilding);
      vec3 reflection=reflect(-viewRay,wallNormal);
      float fresnel=.28+.62*pow(1.0-abs(dot(viewRay,wallNormal)),2.0);
      float skyLine=smoothstep(-.18,.52,reflection.y);
      vec3 glazing=mix(vec3(.056,.053,.044),vec3(.174,.248,.296),skyLine);
      glazing=(glazing+softCloud*.42)*(.57+fresnel*.48)*(1.0-replicaBuildingNight*.75);
      glazing += commercial*vec3(.025,.043,.049)*pow(max(0.0,facade.y),1.7);
      float mullion = max(1.0-smoothstep(.010,.019,abs(facade.x-.5)),
        (1.0-smoothstep(.009,.016,abs(facade.y-.48))) * .76);
      vec3 casing = mix(vec3(.22,.215,.199),vec3(.42,.39,.33),panel);
      vec3 roomColour = mix(glazing*mix(.44,1.0,reveal),casing,mullion);
      diffuseColor.rgb = mix(diffuseColor.rgb,roomColour,panes*.93);
      // From above, broad civic and commercial façades read by whole bays.
      // Break up those long runs with spandrels and a stable structural rhythm.
      float aerialFacing=smoothstep(.21,.54,viewRay.y);
      vec2 claddingFootprint=fwidth(vMapUv);
      float wallPlane=floor(dot(vReplicaBuilding,wallNormal)*.71+.27);
      float wallStyle=fract(sin(wallPlane*29.163)*3917.44);
      float baySpacing=wallStyle<.36?3.0:wallStyle<.72?4.0:5.0;
      float stripCoord=(vMapUv.x+floor(wallStyle*8.0))/baySpacing;
      float supportPier=1.0-smoothstep(.034,.067+claddingFootprint.x*.23,abs(fract(stripCoord+.5)-.5));
      float spandrel=1.0-smoothstep(.045,.097+claddingFootprint.y*.22,abs(facade.y-.925));
      float sidingRun=mod(floor(stripCoord),2.0);
      vec3 claddingTint=mix(vec3(.32,.27,.215),vec3(.25,.299,.318),wallStyle);
      float wallPart=(1.0-panes)*aerialFacing;
      diffuseColor.rgb=mix(diffuseColor.rgb,
        diffuseColor.rgb*(.87+.14*sidingRun)+claddingTint*.25,wallPart*supportPier*.72);
      diffuseColor.rgb *= 1.0-spandrel*wallPart*(.13+.27*wallStyle);
      diffuseColor.rgb=mix(diffuseColor.rgb,
        mix(diffuseColor.rgb,vec3(.126,.188,.225),.54),panes*aerialFacing*.36);
      float crease = max(0.0,1.0-abs(inside-.008)*98.0)*.16;
      diffuseColor.rgb *= 1.0-crease;
      // Calm tonal variety: each ~5 m bay of wall and each ~0.4 m course drifts a few percent in
      // value and warmth, so long brick runs stop reading as one flat colour at street distance.
      float panelRun=abs(wallNormal.x)>abs(wallNormal.z)?vReplicaBuilding.z:vReplicaBuilding.x;
      vec2 panelCell=floor(vec2(panelRun/5.3,vReplicaBuilding.y/3.6));
      float panelHash=fract(sin(dot(panelCell,vec2(12.9898,78.233)))*43758.5453);
      float courseHash=fract(sin(dot(floor(vec2(panelRun/9.0,vReplicaBuilding.y/.36)),vec2(39.346,11.135)))*24634.63);
      float panelDrift=(panelHash-.5)*.13+(courseHash-.5)*.045;
      vec3 panelWarm=vec3(1.0+panelDrift*.55,1.0+panelDrift*.30,1.0-panelDrift*.25);
      diffuseColor.rgb*=mix(vec3(1.0),panelWarm*(1.0+panelDrift*.5),1.0-panes);
      ${kind==='brick'?`
        vec2 masonryTangent=abs(wallNormal.y)<.98?normalize(vec2(wallNormal.z,-wallNormal.x)):vec2(1.0,0.0);
        float brickRun=dot(vReplicaBuilding.xz,masonryTangent);
        vec2 brickCoord=vec2(brickRun/.233,vReplicaBuilding.y/.075);
        vec2 brickPixel=fwidth(brickCoord);
        brickCoord.x+=mod(floor(brickCoord.y),2.0)*.5;
        vec2 brickEdge=.5-abs(fract(brickCoord)-.5);
        vec2 grout=1.0-smoothstep(vec2(.015,.046),vec2(.03,.074)+brickPixel,brickEdge);
        float courseDetail=1.0-smoothstep(.24,.92,max(brickPixel.x,brickPixel.y));
        float mortar=max(grout.x,grout.y)*courseDetail;
        float kiln=fract(sin(dot(floor(brickCoord),vec2(64.49,38.87)))*18753.779);
        float wallOnly=(1.0-panes)*(1.0-smoothstep(-.045,.004,inside));
        // Brick edges read at eye height. Broader runoff below the sill
        // remains visible after the individual mortar lines have filtered out.
        float brickFace=fract(brickCoord.y);
        float lip=smoothstep(.045,.105,brickFace)*(1.0-smoothstep(.105,.22,brickFace));
        float brickReliefShadow=smoothstep(.72,.91,brickFace)*(1.0-smoothstep(.92,.974,brickFace));
        float runoffFoot=1.0-smoothstep(.04,.42,claddingFootprint.x);
        float sillRunoff=(1.0-smoothstep(.14,.32,abs(facade.x-.50)))
          *smoothstep(.03,.17,facade.y)*(1.0-smoothstep(.175,.25,facade.y))*runoffFoot;
        diffuseColor.rgb*=1.0+wallOnly*(courseDetail*(.15*lip-.17*brickReliefShadow+(kiln-.5)*.16)-sillRunoff*(.07+.09*panel));
        vec3 mortarTint=mix(diffuseColor.rgb*.84,vec3(.256,.218,.176),.44);
        diffuseColor.rgb=mix(diffuseColor.rgb,mortarTint,mortar*.77*wallOnly);`:''}
      `:'';
    // Running this after map processing preserves the packed roughness and parallax hooks.
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
        varying vec3 vReplicaBuilding;
        uniform float replicaBuildingNight;
        ${wall?'varying float vReplicaEaveUv; varying float vReplicaCommercial;':''}`)
      .replace('replicaPane = texture2D(replicaAperture, replicaUV).a;',`
        replicaPane = texture2D(replicaAperture,replicaUV).a *
          step(vReplicaEaveUv + .019, floor(replicaUV.y) + .223);`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        ${variety}
        ${wallFinish}`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        ${wall?'roughnessFactor = mix(roughnessFactor, .23, panes*(1.0-mullion));':''}`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        ${wall?`totalEmissiveRadiance += panes*(1.0-mullion)*reveal *
          step(.67,panel)*replicaBuildingNight*vec3(.43,.245,.10);`:''}`);
    if(diverseRoof)finishRoofProgram(shader,false);
  };
}

type FarRoof = {mesh:Mesh; compact?:MeshStandardMaterial; detailed:MeshStandardMaterial};
const farRoofsByTile=new WeakMap<Group,{roofs:FarRoof[]; dormant?:Mesh<BufferGeometry,MeshStandardMaterial[]>}>();

function improveFarBuildings(scene:Group,initial:boolean){
  const roofs:FarRoof[]=[];
  scene.traverse(node=>{
    if(!(node instanceof Mesh)||!(node.material instanceof MeshStandardMaterial)||
      node.userData.group!=='skyline'||!node.geometry.hasAttribute('color'))return;
    describeReplicaRoofs(node,false,undefined,true);
    const compact=initial?undefined:node.material;
    const detailed=initial?node.material:node.material.clone();
    detailed.customProgramCacheKey=()=> 'replica-far-massing-p3-roof-forms';
    detailed.onBeforeCompile=shader=>finishRoofProgram(shader,true);
    node.material=detailed;
    roofs.push({mesh:node,compact,detailed});
  });
  if(roofs.length)farRoofsByTile.set(scene,{roofs});
}

export function setReplicaFarBuildingDetail(scene:Group,enabled:boolean){
  if(enabled&&!farRoofsByTile.has(scene))improveFarBuildings(scene,false);
  const profiles=farRoofsByTile.get(scene);
  if(!profiles)return;
  const inactive:MeshStandardMaterial[]=[];
  for(const roof of profiles.roofs){
    roof.mesh.material=enabled?roof.detailed:(roof.compact??=roof.detailed.clone());
    const other=enabled?roof.compact:roof.detailed;
    if(other)inactive.push(other);
  }
  if(profiles.dormant)profiles.dormant.material=inactive;
  else if(inactive.length){
    // Keep the alternate handles available to ordinary stream eviction.
    const dormant=new Mesh(new BufferGeometry(),inactive);
    dormant.name='Resident replica skyline materials';
    dormant.visible=false;
    profiles.dormant=dormant;
    scene.add(dormant);
  }
}

function replaceFinishCoordinates(mesh:Mesh,kind:Finish){
  const old=mesh.geometry,pos=old.getAttribute('position'),normal=old.getAttribute('normal');
  const uv=new Float32Array(pos.count*2), period=kind==='shingles'?3.6:kind==='copper'?5:7;
  for(let i=0;i<pos.count;i++){
    const x=pos.getX(i), z=pos.getZ(i);
    if(kind==='limestone'&&Math.abs(normal?.getY(i)??0)<.7){
      uv[i*2]=(x*.62+z*.78)/4;
      uv[i*2+1]=-pos.getY(i)/2.25;
    }else{
      uv[i*2]=(x*.934-z*.357)/period;
      uv[i*2+1]=(z*.934+x*.357)/period;
    }
  }
  const geometry=new BufferGeometry();
  for(const [name,attribute] of Object.entries(old.attributes))geometry.setAttribute(name,attribute);
  geometry.setIndex(old.index);
  geometry.setAttribute('uv',new BufferAttribute(uv,2));
  geometry.boundingBox=old.boundingBox?.clone()??null;
  geometry.boundingSphere=old.boundingSphere?.clone()??null;
  if(!geometry.getAttribute('normal'))geometry.computeVertexNormals();
  mesh.geometry=geometry;
  return old;
}

type BuildingDetail = {
  position:Vector3;
  scale:Vector3;
  yaw:number;
  tilt:number;
  color:number;
  rank:number;
  kind:'window'|'roof'|'awning'|'trim';
};

function keepDetail(details:BuildingDetail[],detail:BuildingDetail){
  let seen=0,worst=-1;
  for(let i=0;i<details.length;i++){
    const prior=details[i];
    if(prior.kind!==detail.kind)continue;
    if(prior.position.distanceToSquared(detail.position)<.38)return;
    seen++;
    if(worst<0||prior.rank<details[worst].rank)worst=i;
  }
  if(seen<(detail.kind==='awning'?12:detail.kind==='trim'?30:detailBudget/2))details.push(detail);
  else if(worst>=0&&detail.rank>details[worst].rank)details[worst]=detail;
}

function collectWindowSills(mesh:Mesh,finish:Finish,details:BuildingDetail[]){
  const aperture=(wallApertures as Partial<Record<Finish,Aperture>>)[finish];
  if(!aperture)return;
  const {geometry}=mesh;
  const pos=geometry.getAttribute('position'),uv=geometry.getAttribute('uv');
  const index=geometry.index;
  const count=index?.count??pos.count;
  const a=new Vector3(), edge1=new Vector3(), edge2=new Vector3(), normal=new Vector3(), tangent=new Vector3();
  for(let i=0;i<count;i+=3){
    const ia=index?.getX(i)??i,ib=index?.getX(i+1)??i+1,ic=index?.getX(i+2)??i+2;
    const u0=uv.getX(ia),v0=uv.getY(ia),u1=uv.getX(ib),v1=uv.getY(ib),u2=uv.getX(ic),v2=uv.getY(ic);
    const minU=Math.min(u0,u1,u2),maxU=Math.max(u0,u1,u2);
    const minV=Math.min(v0,v1,v2),maxV=Math.max(v0,v1,v2);
    if(maxU-minU<aperture[2]-aperture[0]||maxV-minV<.55||maxU-minU>14||maxV-minV>12)continue;
    const du1=u1-u0,du2=u2-u0,dv1=v1-v0,dv2=v2-v0;
    const determinant=du1*dv2-du2*dv1;
    if(Math.abs(determinant)<.01)continue;
    a.fromBufferAttribute(pos,ia).applyMatrix4(mesh.matrixWorld);
    edge1.fromBufferAttribute(pos,ib).applyMatrix4(mesh.matrixWorld).sub(a);
    edge2.fromBufferAttribute(pos,ic).applyMatrix4(mesh.matrixWorld).sub(a);
    normal.crossVectors(edge1,edge2).normalize();
    if(Math.abs(normal.y)>.16)continue;
    tangent.copy(edge1).multiplyScalar(dv2).addScaledVector(edge2,-dv1).divideScalar(determinant);
    const width=tangent.length()*(aperture[2]-aperture[0]+.04);
    if(width<.65||width>4)continue;
    const uCenter=(aperture[0]+aperture[2])/2;
    const yaw=Math.atan2(-tangent.z,tangent.x);
    for(let v=Math.floor(minV);v<=Math.floor(maxV);v++)for(let u=Math.floor(minU);u<=Math.floor(maxU);u++){
      if(u+aperture[0]-.012<minU||u+aperture[2]+.012>maxU)continue;
      const du=u+uCenter-u0,dv=v+aperture[3]+.013-v0;
      const wb=(du*dv2-du2*dv)/determinant,wc=(du1*dv-du*dv1)/determinant;
      if(wb<0||wc<0||wb+wc>1)continue;
      const position=a.clone().addScaledVector(edge1,wb).addScaledVector(edge2,wc).addScaledVector(normal,.045);
      const rank=noise(Math.floor(position.x*3),Math.floor(position.z*3)+Math.floor(position.y*3));
      if(rank>.69){
        const pale=finish==='siding'||finish==='concrete';
        keepDetail(details,{position:position.clone(),scale:new Vector3(width+.11,.065,.19),yaw,tilt:0,
          color:pale?0xcdc7b6:0x9b8c7c,rank,kind:'window'});
      }
      if(finish==='brick'&&v===0&&rank>.6){
        const canopy=position.clone().addScaledVector(normal,.23);
        canopy.y+=1.48;
        keepDetail(details,{position:canopy,scale:new Vector3(width+.52,.085,.63),yaw,tilt:.10,
          color:rank>.8?0x345451:rank>.71?0x806343:0x393d47,rank,kind:'awning'});
      }
    }
  }
}

function collectRooftopDetails(mesh:Mesh,details:BuildingDetail[]){
  const {geometry}=mesh,index=geometry.index,pos=geometry.getAttribute('position');
  const a=new Vector3(),b=new Vector3(),c=new Vector3(),ab=new Vector3(),ac=new Vector3(),n=new Vector3();
  for(let i=0;i<(index?.count??pos.count);i+=3){
    a.fromBufferAttribute(pos,index?.getX(i)??i).applyMatrix4(mesh.matrixWorld);
    b.fromBufferAttribute(pos,index?.getX(i+1)??i+1).applyMatrix4(mesh.matrixWorld);
    c.fromBufferAttribute(pos,index?.getX(i+2)??i+2).applyMatrix4(mesh.matrixWorld);
    ab.subVectors(b,a);ac.subVectors(c,a);
    n.crossVectors(ab,ac);
    const area=n.length();
    if(area<36||n.y/area<.97)continue;
    const inradius=area/(ab.length()+ac.length()+b.distanceTo(c));
    if(inradius<1.65)continue;
    const position=a.clone().add(b).add(c).multiplyScalar(1/3);
    const rank=noise(Math.floor(position.x*.39),Math.floor(position.z*.39));
    if(rank<.88)continue;
    const solar=rank<.925;
    const yaw=Math.atan2(-ab.z,ab.x);
    position.y+=solar?.23:.29;
    keepDetail(details,{position,scale:new Vector3(solar?1.8:1.3,solar?.1:.58,solar?1.14:.85),
      yaw,tilt:solar?.21:0,color:solar?0x2d4958:0x999d92,rank,kind:'roof'});
  }
}

const softwareRoofDetails=new WeakMap<Group,InstancedMesh|null>();

function addBuildingDetails(scene:Group,details:BuildingDetail[]){
  if(!details.length)return null;
  const mesh=new InstancedMesh(new BoxGeometry(),new MeshStandardMaterial({roughness:.68,metalness:.12}),details.length);
  const scale=new Matrix4(),quat=new Quaternion(),rotation=new Euler(),color=new Color();
  const inverse=new Matrix4().copy(scene.matrixWorld).invert();
  for(const [i,detail] of details.entries()){
    quat.setFromEuler(rotation.set(detail.tilt,detail.yaw,0,'YXZ'));
    mesh.setMatrixAt(i,scale.compose(detail.position,quat,detail.scale).premultiply(inverse));
    mesh.setColorAt(i,color.set(detail.color));
  }
  mesh.receiveShadow=true;
  mesh.name='Replica sills, storefront awnings and rooftop equipment';
  mesh.castShadow=true;
  mesh.computeBoundingSphere();
  scene.add(mesh);
  return mesh;
}

/** Enable the optional software Ultra rooftop draw on previously resident tiles. */
export function showReplicaRoofDetail(scene:Group,enabled:boolean){
  const current=softwareRoofDetails.get(scene);
  if(current!==undefined){
    if(current)current.visible=enabled;
    showRoofEquipment(scene,enabled);
    return;
  }
  if(!enabled)return;
  const details:BuildingDetail[]=[];
  const roofPieces:ReturnType<typeof describeReplicaRoofs>=[];
  const doors=exteriorByScene.get(scene)?.doors;
  const workCourt=doors?.some(door=>door.key==='w912506766');
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(!(node instanceof Mesh)||!(node.material instanceof MeshStandardMaterial))return;
    const group=node.userData.group as unknown;
    if(typeof group!=='string')return;
    const kind=classify(group,node.material,true);
    if(kind==='membrane'){
      if(group!=='landmarks')collectRooftopDetails(node,details);
      roofPieces.push(...describeReplicaRoofs(node,true,roofFinishHint(group,kind,node)));
    }
    else if(workCourt&&group==='new_shells'&&kind==='shingles'){
      roofPieces.push(...describeReplicaRoofs(node,true,kind).filter(marketWorkshopRoof));
    }
    else if(group!=='landmarks'&&kind&&node.geometry.getAttribute('uv')&&Object.hasOwn(wallApertures,kind)){
      collectWindowSills(node,kind,details);
      for(const trim of attachCommercialFronts(node,doors??[]))keepDetail(details,trim);
    }
  });
  softwareRoofDetails.set(scene,addBuildingDetails(scene,details));
  showRoofEquipment(scene,true,roofPieces,doors);
}

const remodeledMesh=new WeakSet<Mesh>();
type ExteriorVariant = {
  kind:Finish;
  wall:boolean;
  diverseRoof?:boolean;
  members:Mesh[];
  compact?:MeshStandardMaterial;
  detailed?:MeshStandardMaterial;
};
type TileExteriors = {
  detailed:boolean;
  sheets:Map<string,Sheet>;
  variants:Map<MeshStandardMaterial,ExteriorVariant>;
  doors:readonly Door[];
  inventory?:Mesh<BufferGeometry,MeshStandardMaterial[]>;
};
const exteriorByScene=new WeakMap<Group,TileExteriors>();

function updateFacadeJoinery(scene:Group,enabled:boolean,exteriors:TileExteriors){
  const sources:ReplicaFacadeSource[]=[];
  if(enabled)for(const {kind,members} of exteriors.variants.values()){
    if(kind==='survey-brick'||kind==='membrane'||kind==='shingles'||kind==='gravel'||kind==='copper'||kind==='limestone')continue;
    for(const mesh of members){
      if(mesh.userData.group!=='landmarks')sources.push({mesh,finish:kind});
    }
  }
  showReplicaFacadeJoinery(scene,enabled,sources,exteriors.doors,windowLight);
}

function applyExteriorProfile(material:MeshStandardMaterial,kind:Finish,wall:boolean,rich:boolean,exteriors:TileExteriors,diverseRoof=false){
  if(kind==='survey-brick'||kind==='survey-glass'){
    if(rich)finishSurveyedExterior(material,kind);
    return material;
  }
  const key=`${kind}:${rich}`;
  const sheet=exteriors.sheets.get(key)??tileSheet(kind,!rich);
  exteriors.sheets.set(key,sheet);
  material.map=sheet.color;
  material.aoMap=sheet.finish??null;
  material.roughnessMap=sheet.finish??null;
  material.metalnessMap=sheet.finish??null;
  material.normalMap=sheet.normal??null;
  material.normalScale.setScalar(rich && diverseRoof ? 0 : rich && wall ? .83 : .58);
  material.roughness=rich?1:.9;
  material.metalness=rich?1:0;
  if(wall&&sheet.finish){
    withRoomDepth(material,sheet.finish);
    material.userData.replicaWindow=true;
  }else{
    delete material.userData.replicaWindow;
  }
  if(rich)finishExterior(material,kind,wall,diverseRoof);
  return material;
}

/** Swap only material handles on resident exterior meshes. The inactive
 * handles stay in the tile's disposal traversal without adding a render pass. */
export function setReplicaBuildingDetail(scene:Group,enabled:boolean){
  setResidentialDetail(scene,enabled);
  const exteriors=exteriorByScene.get(scene);
  if(!exteriors||exteriors.detailed===enabled)return;
  exteriors.detailed=enabled;
  const profile=enabled?'detailed':'compact',other=enabled?'compact':'detailed';
  const inactive:MeshStandardMaterial[]=[];
  for(const [source,variant] of exteriors.variants){
    const material=variant[profile]??=applyExteriorProfile(source.clone(),variant.kind,variant.wall,enabled,exteriors,variant.diverseRoof);
    for(const mesh of variant.members){
      if(variant.wall&&enabled){
        attachEaveChart(mesh);
        attachCommercialFronts(mesh,exteriors.doors);
      }
      if(variant.diverseRoof&&enabled)describeReplicaRoofs(mesh,true,roofFinishHint(mesh.userData.group,variant.kind,mesh));
      mesh.material=material;
    }
    const dormant=variant[other];
    if(dormant)inactive.push(dormant);
  }
  updateFacadeJoinery(scene,enabled,exteriors);
  if(exteriors.inventory)exteriors.inventory.material=inactive;
  else if(inactive.length){
    const inventory=new Mesh(new BufferGeometry(),inactive);
    inventory.name='Resident replica exterior materials';
    inventory.visible=false;
    scene.add(inventory);
    exteriors.inventory=inventory;
  }
}

/** Refinish surveyed shells and add collidable pitch above verified flat residential roofs. */
export function enhanceReplicaBuildings(scene:Group,lod:'near'|'far',software:boolean,detailedSoftware=false,
  doors:readonly Door[]=[],roofSurvey?:readonly Mesh[]):ReplicaRoofCollision|undefined{
  const rich=!software||detailedSoftware;
  if(lod==='far'){
    if(rich)improveFarBuildings(scene,true);
    return;
  }
  const roofSources:Mesh[]=[];
  const surveyedRoofs=roofSurvey?.filter(mesh=>{
    if(!(mesh.material instanceof MeshStandardMaterial))return false;
    const kind=classify(mesh.userData.group,mesh.material,rich);
    return kind&&kind!=='survey-brick'&&kind!=='survey-glass'&&!Object.hasOwn(wallApertures,kind);
  });
  const materials=new Map<MeshStandardMaterial,Map<string,MeshStandardMaterial>>();
  const exteriors:TileExteriors={detailed:rich,sheets:new Map(),variants:new Map(),doors};
  exteriorByScene.set(scene,exteriors);
  const releasedGeometry=new Set<BufferGeometry>();
  const releasedTextures=new Set<Texture>();
  const details:BuildingDetail[]=[];
  const roofPieces:ReturnType<typeof describeReplicaRoofs>=[];
  scene.updateMatrixWorld(true);
  scene.traverse(node=>{
    if(!(node instanceof Mesh)||!(node.material instanceof MeshStandardMaterial)||remodeledMesh.has(node))return;
    const group=node.userData.group as unknown;
    if(typeof group!=='string')return;
    const source=node.material;
    const kind=classify(group,source,rich);
    if(!kind)return;
    const wall=Object.hasOwn(wallApertures,kind);
    const roof=!wall&&kind!=='survey-brick'&&kind!=='survey-glass';
    const diverseRoof=roof&&(group!=='landmarks'||kind!=='copper');
    if(wall&&!node.geometry.getAttribute('uv'))return;
    if(wall&&rich){
      attachEaveChart(node);
      for(const trim of attachCommercialFronts(node,doors))keepDetail(details,trim);
    }

    const variant=materials.get(source)??new Map<string,MeshStandardMaterial>();
    const variantKey=`${kind}:${diverseRoof}`;
    let material=variant.get(variantKey);
    if(!material){
      material=source.clone();
      if(roof&&source.color.r>.9&&source.color.g>.9&&source.color.b>.9&&!source.vertexColors){
        material.color.set(kind==='shingles'?0x67717a:0xb6b4a9);
      }
      applyExteriorProfile(material,kind,wall,rich,exteriors,diverseRoof);
      exteriors.variants.set(material,{kind,wall,diverseRoof,members:[],[rich?'detailed':'compact']:material});
      variant.set(variantKey,material);
      materials.set(source,variant);
      for(const value of Object.values(source))if(value instanceof Texture)releasedTextures.add(value);
    }

    node.material=material;
    exteriors.variants.get(material)?.members.push(node);
    if(roof)releasedGeometry.add(replaceFinishCoordinates(node,kind));
    if(diverseRoof&&rich){
      const pieces=describeReplicaRoofs(node,true,roofFinishHint(group,kind,node));
      if(kind==='membrane')roofPieces.push(...pieces);
      else if(group==='new_shells'&&kind==='shingles')roofPieces.push(...pieces.filter(marketWorkshopRoof));
    }
    if(roof&&(group==='buildings'||group==='infill'))roofSources.push(node);
    if(group!=='landmarks'){
      if(wall&&rich)collectWindowSills(node,kind,details);
      if(roof&&kind==='membrane'&&rich)collectRooftopDetails(node,details);
    }
    remodeledMesh.add(node);
  });
  if(materials.size){
    scene.traverse(node=>{
      if(!(node instanceof Mesh))return;
      releasedGeometry.delete(node.geometry);
      for(const material of [node.material].flat()){
        if(material instanceof MeshStandardMaterial)materials.delete(material);
        for(const value of Object.values(material))if(value instanceof Texture)releasedTextures.delete(value);
      }
    });
    for(const geometry of releasedGeometry)geometry.dispose();
    for(const source of materials.keys())source.dispose();
    // Source image bitmaps can be shared by untouched terrain materials.
    for(const texture of releasedTextures)texture.dispose();
  }
  const batch=addBuildingDetails(scene,details);
  if(rich)updateFacadeJoinery(scene,true,exteriors);
  if(rich)showRoofEquipment(scene,true,roofPieces,doors);
  if(software&&detailedSoftware&&!softwareRoofDetails.has(scene))softwareRoofDetails.set(scene,batch);
  const residentialSources=surveyedRoofs??roofSources;
  if(!residentialSources.length||!doors.some(door=>door.kind==='home'))return;
  const roofMaterial=applyExteriorProfile(new MeshStandardMaterial({vertexColors:true}),'shingles',false,rich,exteriors);
  const result=residentialRoofs(scene,residentialSources,doors,roofMaterial,rich);
  if(!result)roofMaterial.dispose();
  else{
    const mesh=scene.children.find(child=>child instanceof Mesh&&child.material===roofMaterial);
    if(mesh instanceof Mesh)exteriors.variants.set(roofMaterial,{kind:'shingles',wall:false,members:[mesh],[rich?'detailed':'compact']:roofMaterial});
  }
  return result;
}

const crystalFinish = new Map<string,{finish:Finish;tint:number}>([
  ['crystal · gallery concrete',{finish:'limestone',tint:0xc6c5bb}],
  ['crystal · ozark limestone',{finish:'limestone',tint:0xdfd5bd}],
  ['crystal · weathered copper',{finish:'copper',tint:0x655b59}],
  ['crystal · copper standing seam',{finish:'copper',tint:0x917067}],
]);

function finishCrystalGlazing(material:MeshStandardMaterial){
  material.customProgramCacheKey=()=> 'replica-crystal-glazing';
  // Keep the gallery's material and glass-normal shader independent of opaque packing.
  material.polygonOffset=true;
  material.polygonOffsetFactor=-.5;
  material.polygonOffsetUnits=-.5;
  material.roughness=.29;
  material.onBeforeCompile=shader=>{
    shader.uniforms.replicaGalleryNight=windowLight;
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\n varying vec3 replicaGalleryWorld;')
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        replicaGalleryWorld=(modelMatrix*vec4(position,1.0)).xyz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec3 replicaGalleryWorld;
        uniform float replicaGalleryNight;`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        vec3 paneNormal=normalize(cross(dFdx(replicaGalleryWorld),dFdy(replicaGalleryWorld)));
        vec3 paneEye=normalize(cameraPosition-replicaGalleryWorld);
        vec3 canopyReflection=reflect(-paneEye,paneNormal);
        float reflectivity=.25+.55*pow(1.0-abs(dot(paneEye,paneNormal)),2.3);
        float glassSky=smoothstep(-.04,.46,canopyReflection.y);
        float treeline=smoothstep(-.10,.09,canopyReflection.y
          + sin(canopyReflection.x*15.6+canopyReflection.z*8.1)*.054)*(1.0-smoothstep(.01,.34,canopyReflection.y));
        vec3 exterior=mix(vec3(.091,.115,.084),vec3(.204,.305,.394),glassSky);
        exterior=mix(exterior,vec3(.058,.076,.050),treeline*.58);
        float heightMask=smoothstep(.18,.9,fract(replicaGalleryWorld.y/4.0));
        float galleryDepth=.68+.30*heightMask;
        diffuseColor.rgb=mix(diffuseColor.rgb*galleryDepth,exterior*(1.0-replicaGalleryNight*.72),reflectivity);`);
  };
}

/** Apply surveyed material cues before the generic opaque batch. The museum's
 * distinct roofs, stone volumes, glazing, metal supports and ribs stay modeled. */
export function enhanceReplicaCrystalCampus(scene:Group,lod:'near'|'far',software:boolean,detailedSoftware=false){
  if(lod!=='near')return;
  const copperDetail=prepareReplicaCopperWeathering(scene,!software||detailedSoftware);
  if(software&&!detailedSoftware)return;
  const finishes=new Map<Finish,Sheet>();
  const oldGeometries=new Set<BufferGeometry>();
  const materials=new Map<MeshStandardMaterial,MeshStandardMaterial>();
  scene.traverse(node=>{
    if(!(node instanceof Mesh)||!(node.material instanceof MeshStandardMaterial)||node.userData.group!=='campus')return;
    const source=node.material;
    const name=source.name.toLowerCase();
    const glass=name.startsWith('crystal · gallery glass');
    const style=crystalFinish.get(name);
    if(source.userData.refinishedCrystal)return;
    if(glass){
      finishCrystalGlazing(source);
      source.userData.refinishedCrystal=true;
      return;
    }
    if(!style)return;
    let material=materials.get(source);
    if(!material){
      material=source.clone();
      const sheet=finishes.get(style.finish)??tileSheet(style.finish,false);
      finishes.set(style.finish,sheet);
      material.map=sheet.color;
      material.normalMap=sheet.normal??null;
      material.normalScale.set(.41,.41);
      material.aoMap=sheet.finish??null;
      material.roughnessMap=sheet.finish??null;
      material.color.set(style.tint);
      material.roughness=1;
      material.metalness=style.finish==='copper'?.36:0;
      if(style.finish==='copper'&&copperDetail)finishReplicaCrystalCopper(material,copperDetail);
      material.userData.refinishedCrystal=true;
      materials.set(source,material);
    }
    node.material=material;
    oldGeometries.add(replaceFinishCoordinates(node,style.finish));
  });
  if(!materials.size)return;
  scene.traverse(node=>{
    if(!(node instanceof Mesh))return;
    oldGeometries.delete(node.geometry);
    for(const material of [node.material].flat())if(material instanceof MeshStandardMaterial)materials.delete(material);
  });
  for(const geometry of oldGeometries)geometry.dispose();
  for(const material of materials.keys())material.dispose();
}
