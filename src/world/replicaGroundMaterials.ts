import {
  Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, DataTexture, Group, InstancedMesh,
  LinearFilter, LinearMipmapLinearFilter, Mesh, MeshStandardMaterial,
  RepeatWrapping, RGBAFormat, SRGBColorSpace, Texture, Vector3, Vector4, type Material,
} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {surfaceMaps} from '../core/remasterRendering';
import {foliageTiles,photographicTile} from './foliageTiles';
import {aerialBuildingContact,atlasSurfaceMask} from './replicaAerialSurfaces';
import {ReplicaOrthoDetail} from './replicaOrthoDetail';
import {bakeReplicaTrafficFinish,replicaTrafficWear} from './replicaPavementFinish';
import type {MapBounds,MapRoad} from '../ui/replicaMapView';
import type {Navigation} from './BentonvilleStream';

export type ReplicaGroundKind = 'asphalt' | 'concrete' | 'curb' | 'grass' | 'dirt' | 'gravel' | 'terrain' | 'paint';
type DetailKind = Exclude<ReplicaGroundKind,'curb'|'terrain'>;
type GroundMesh = Mesh<BufferGeometry,MeshStandardMaterial>;

const roadNames:Readonly<Record<string, ReplicaGroundKind>> = {
  'Street pavement':'asphalt',
  'Bicycle path':'asphalt',
  'Walk and sidewalk':'concrete',
  'Sidewalk curb face':'curb',
  'Pavement edge':'gravel',
  'Natural trail':'dirt',
  'Clarendon access paving':'asphalt',
  'Clarendon driveway apron':'concrete',
  'Clarendon pavement foundation':'gravel',
  'Clarendon raised walk edge':'curb',
  'Clarendon sidewalk':'concrete',
  'bhs · Concrete':'concrete',
  'Parking surface':'asphalt',
  'Plaza concrete':'concrete',
  'Curb edge':'curb',
  'Grass bed':'grass',
  'Island soil':'dirt',
  'bcc · BCC lawn':'grass',
  'bcc · BCC pine mulch':'dirt',
  'bcc · BCC plaza stone':'concrete',
  'bcc · BCC painted curb':'curb',
  'bhs · Lawn':'grass',
  'bhs · Pavement':'asphalt',
  'bhs · Parking paint':'paint',
  'bhs · Accessibility':'paint',
  'bhs · Fire lane':'paint',
  'crystal · Ballast':'gravel',
  'crystal · Planted embankment':'grass',
  'west · paving':'concrete',
  'west · tar':'asphalt',
  'west · turf':'grass',
  'west · stripe':'paint',
  'west · yellow':'paint',
};
const surfaceGroups = new Set(['paving','landings','clarendon_roads','bcc_site','campus']);
const paintGroups = new Set(['markings','corridors','bcc_site']);
const baseRoughness:Readonly<Record<ReplicaGroundKind,number>> = {
  asphalt:.89,concrete:.84,curb:.86,grass:.94,dirt:.91,gravel:.94,terrain:.93,paint:.78,
};
const textureMetres:Readonly<Record<ReplicaGroundKind,number>> = {
  asphalt:3.35,concrete:1.45,curb:.82,grass:1.82,dirt:2.74,gravel:1.38,terrain:2.15,paint:1.38,
};

/** Classify exported material slots without treating a similarly named roof or a car as pavement. */
export function replicaGroundKind(group:string,name:string):ReplicaGroundKind|undefined {
  if(group==='terrain'||group==='west_ground')return 'terrain';
  if(paintGroups.has(group)&&name.startsWith('Crossing • '))return name==='Crossing • pavers'?'concrete':'paint';
  if(surfaceGroups.has(group)&&Object.hasOwn(roadNames,name))return roadNames[name];
}

function hash(x:number,z:number){
  let bits=Math.imul(x,0x45d9f3b)^Math.imul(z,0x119de1f3);
  bits=Math.imul(bits^(bits>>>16),0x45d9f3b);
  return ((bits^(bits>>>16))>>>0)/4294967295;
}
const blend = (a:number,b:number,t:number)=>a+(b-a)*t;
const smooth = (x:number)=>x*x*(3-2*x);
const wrap = (x:number,period:number)=>((x%period)+period)%period;
const clamp01 = (value:number)=>Math.min(1,Math.max(0,value));

function periodicNoise(x:number,z:number,period:number,seed:number){
  const ix=Math.floor(x),iz=Math.floor(z);
  const u=smooth(x-ix),v=smooth(z-iz);
  const xa=wrap(ix,period)+seed,xb=wrap(ix+1,period)+seed,za=wrap(iz,period),zb=wrap(iz+1,period);
  return blend(blend(hash(xa,za),hash(xb,za),u),blend(hash(xa,zb),hash(xb,zb),u),v);
}

function stoneCells(x:number,z:number,period:number){
  const ix=Math.floor(x),iz=Math.floor(z);
  let first=Infinity,second=Infinity;
  for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
    const a=ix+dx,b=iz+dz,seedX=wrap(a,period),seedZ=wrap(b,period);
    const offsetX=a+.15+.7*hash(seedX+232,seedZ),offsetZ=b+.15+.7*hash(seedX+687,seedZ);
    const distance=(x-offsetX)**2+(z-offsetZ)**2;
    if(distance<first){second=first;first=distance;}
    else if(distance<second)second=distance;
  }
  return Math.sqrt(second)-Math.sqrt(first);
}

function grassBlades(size:number){
  const blades=new Float32Array(size*size);
  const count=Math.floor(size*size/18);
  for(let i=0;i<count;i++){
    const x=hash(i,567)*size,z=hash(i,418)*size;
    const length=2+hash(i,443)*size*.044;
    const curl=(hash(i,182)-.5)*.92;
    const angle=hash(i,672)*Math.PI*2;
    const dx=Math.cos(angle),dz=Math.sin(angle);
    const value=.29+.66*hash(i,327);
    for(let step=0;step<length;step+=.55){
      const t=step/length;
      const curve=step*t*curl;
      const px=Math.floor(x+dx*step-dz*curve),pz=Math.floor(z+dz*step+dx*curve);
      const index=wrap(pz,size)*size+wrap(px,size);
      const blade=value*(.54+.46*Math.sin(t*Math.PI*.9));
      blades[index]=Math.max(blades[index],blade);
    }
  }
  return blades;
}

function grassClumps(size:number){
  const blades=new Float32Array(size*size);
  const count=Math.floor(size*size/142);
  for(let i=0;i<count;i++){
    const x=hash(i,701)*size,z=hash(i,534)*size;
    const wind=hash(i,773)*Math.PI*2;
    for(let j=0;j<8;j++){
      const seed=i*8+j;
      const angle=wind+(hash(seed,312)-.5)*3.8;
      const length=(.012+.039*hash(seed,774))*size;
      const stemX=x+(hash(seed,214)-.5)*4,stemZ=z+(hash(seed,607)-.5)*4;
      const curl=(hash(seed,272)-.5)*.82;
      const vx=Math.cos(angle),vz=Math.sin(angle);
      const tone=.36+.58*hash(seed,713);
      for(let step=0;step<length;step+=.57){
        const t=step/length,curve=step*t*curl;
        const px=stemX+vx*step-vz*curve,pz=stemZ+vz*step+vx*curve;
        const ax=Math.floor(px),az=Math.floor(pz),fx=px-ax,fz=pz-az;
        const tip=tone*(.43+.57*t);
        for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
          const coverage=(dx?fx:1-fx)*(dy?fz:1-fz);
          const index=wrap(az+dy,size)*size+wrap(ax+dx,size);
          blades[index]=Math.max(blades[index],tip*Math.sqrt(coverage));
        }
      }
    }
  }
  return blades;
}

/** Original periodic albedo, tangent slopes, and cavity occlusion in one small texture. */
export function makeReplicaGroundDetail(kind:DetailKind,size=128){
  const height=new Float32Array(size*size);
  const tone=new Float32Array(height.length);
  const cavity=new Float32Array(height.length);
  const blades=kind==='grass'?(size>128?grassClumps(size):grassBlades(size)):undefined;
  const sample=(x:number,z:number,frequency:number,seed:number)=>periodicNoise(x*frequency/size,z*frequency/size,frequency,seed);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const i=z*size+x;
    const fine=sample(x,z,Math.max(2,Math.floor(size*.43)),173);
    const medium=sample(x,z,Math.max(2,Math.floor(size*.17)),927);
    const broad=sample(x,z,5,163);
    let h=0,t=0,c=0;
    if(kind==='asphalt'){
      const warpX=sample(x,z,11,527)-.5,warpZ=sample(x,z,12,987)-.5;
      const crackEdge=stoneCells(x*5/size+warpX*.52,z*5/size+warpZ*.52,5);
      const crack=1-smooth(clamp01(crackEdge*27));
      // The larger high-quality map is only aggregate. Tar repairs are
      // placed in world coordinates so a crack does not repeat every metre.
      const seam=size>128?0:crack*smooth(clamp01((broad-.31)*4));
      const aggregate=smooth(clamp01((fine-.24)*2.08));
      h=.38*aggregate+.18*medium-.24*seam;
      t=.22+.49*aggregate+.20*medium+.15*broad-.41*seam;
      c=.24*(1-aggregate)+.29*seam;
    }else if(kind==='concrete'){
      const pits=Math.pow(1-fine,3),stain=sample(x,z,3,488)*broad;
      h=.26*fine+.12*medium-.15*pits;
      t=.46+.21*fine+.18*medium+.19*broad-.38*stain-.2*pits;
      c=.22*pits+.13*stain;
    }else if(kind==='paint'){
      const wear=sample(x,z,13,971);
      const chips=sample(x,z,24,741)*sample(x,z,9,428);
      h=.18*fine;
      t=.45*fine+.55*wear-.35*chips;
      c=.24*(1-fine);
    }else if(kind==='grass'){
      const blade=blades![i],tuft=.43*sample(x,z,43,524)+.57*sample(x+1.4,z,37,399);
      const active=size>128?Math.min(1,blade*1.68):blade;
      h=.42*active+.24*tuft+.20*medium;
      t=.20+.44*active+.23*tuft+.31*broad;
      c=.29*(1-active)+.19*(1-tuft);
    }else if(kind==='dirt'){
      const bed=sample(x,z,9,707), grit=sample(x,z,39,775);
      h=.31*fine+.22*medium+.18*grit;
      t=.19+.29*fine+.18*medium+.34*bed;
      c=.28*(1-fine)+.17*(1-bed);
    }else{
      const stones=24;
      const cut=smooth(clamp01(stoneCells(x*stones/size,z*stones/size,stones)*6.5));
      h=.69*cut+.19*fine;
      t=.15+.49*cut+.26*fine+.15*broad;
      c=.37*(1-cut);
    }
    height[i]=h;
    tone[i]=clamp01(t);
    cavity[i]=clamp01(1-c);
  }
  const data=new Uint8Array(height.length*4);
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const i=z*size+x;
    const dx=height[z*size+(x+1)%size]-height[z*size+(x+size-1)%size];
    const dz=height[((z+1)%size)*size+x]-height[((z+size-1)%size)*size+x];
    data[4*i]=Math.round(tone[i]*255);
    data[4*i+1]=Math.round(clamp01(.5+dx*.58)*255);
    data[4*i+2]=Math.round(clamp01(.5+dz*.58)*255);
    data[4*i+3]=Math.round(cavity[i]*255);
  }
  const texture=new DataTexture(data,size,size,RGBAFormat);
  texture.name=`Replica original packed ground · ${kind}`;
  texture.wrapS=texture.wrapT=RepeatWrapping;
  texture.minFilter=LinearMipmapLinearFilter;
  texture.magFilter=LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return texture;
}

type Uniform = {value:number};
type GroundPhoto = {albedo:Texture;detail?:Texture};
type GroundProfile = {software:boolean;detail:Texture;photo?:GroundPhoto};
type TrafficSurface = {data:Navigation;materials:MeshStandardMaterial[];finish?:ReturnType<typeof bakeReplicaTrafficFinish>};

const landCoverFunctions = `
float coverHash(vec2 p) {
  vec3 q=fract(vec3(p.xyx)*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}
float coverNoise(vec2 p) {
  vec2 cell=floor(p), t=fract(p);
  t=t*t*(3.0-2.0*t);
  return mix(mix(coverHash(cell),coverHash(cell+vec2(1.0,0.0)),t.x),
    mix(coverHash(cell+vec2(0.0,1.0)),coverHash(cell+vec2(1.0,1.0)),t.x),t.y);
}`;

// Retain the shape and tonal contrast of the archived orthophoto at flight
// height. The color classes supply a material finish over the recorded image.
const terrainGrade = (hasPhoto:boolean) => `
    vec3 archiveColor = diffuseColor.rgb;
    float coverLift = smoothstep(16.0,57.0,cameraPosition.y-terrainWorldHeight);
    vec3 classColor = archiveColor;
    vec3 softArchive = archiveColor;
    ${hasPhoto?`#ifdef USE_MAP
      if(coverLift>.025) {
        classColor=mix(classColor,texture2D(map,vMapUv,-1.1).rgb,coverLift*.91);
        softArchive=texture2D(map,vMapUv,1.84).rgb;
      }
    #endif`:''}
    vec3 terrainLuma = vec3(.2126,.7152,.0722);
    float orthoLight = dot(archiveColor,terrainLuma);
    float classLight = dot(classColor,terrainLuma);
    float softLight = dot(softArchive,terrainLuma);
    float photoDetail = clamp(classLight-softLight,-.12,.14);
    float yellow = (classColor.g-classColor.b)/max(.13,classLight);
    float redBias = (classColor.r-classColor.g)/max(.13,classLight);
    float region = coverNoise(replicaGroundPoint*.035);
    float patchiness = coverNoise(replicaGroundPoint*.21);
    float pixelMetres = max(fwidth(replicaGroundPoint.x),fwidth(replicaGroundPoint.y));
    float resolutionFade = 1.0-smoothstep(.44,1.92,pixelMetres);
    float grit = mix(.5,coverNoise(replicaGroundPoint*1.67),resolutionFade);
    float sourceGrass = smoothstep(.08,.31,yellow+(patchiness-.5)*.045) * (1.0-smoothstep(.072,.265,redBias));
    float grassSignal = yellow - max(0.0,redBias)*.81;
    float classEdge = clamp(fwidth(grassSignal)*.61,.014,.058);
    float definiteGrass = smoothstep(.145-classEdge,.145+classEdge,grassSignal);
    // Cool, dense shade with a weak green and yellow signal is common below
    // the tree canopy. Keeping some green there avoids sudden asphalt islands.
    float leafShade = (1.0-smoothstep(.10,.23,classLight)) *
      smoothstep(.012,.079,yellow) * (1.0-smoothstep(.039,.121,abs(redBias)));
    float slope = fwidth(terrainWorldHeight) / max(.025,pixelMetres);
    float hillside = smoothstep(.19,.49,slope) * (1.0-smoothstep(.115,.30,softLight));
    // The ravines contain deep shade in the survey imagery. Color that
    // shadow as understory and exposed loam rather than urban pavement.
    float understory = hillside * (1.0-smoothstep(.04,.16,max(0.0,redBias))) * coverLift;
    float liveGrass = mix(sourceGrass,max(definiteGrass,leafShade*.69),coverLift*.71);
    liveGrass = max(liveGrass,understory*.68);
    float sourceSoil = smoothstep(.04,.265,redBias)*smoothstep(.10,.48,yellow);
    float definiteSoil = smoothstep(.075,.192,redBias)*smoothstep(.122,.25,yellow);
    float soil = mix(sourceSoil,definiteSoil,coverLift*.86);
    float surfaceLight = smoothstep(.129,.47,orthoLight);
    vec3 asphalt = mix(vec3(.061,.064,.062),vec3(.121,.126,.123),.34*region+.66*surfaceLight);
    vec3 concrete = mix(vec3(.155,.151,.144),vec3(.250,.241,.223),.23*region+.77*surfaceLight);
    vec3 gravel = mix(vec3(.139,.121,.089),vec3(.226,.199,.151),.59*surfaceLight+.41*patchiness);
    vec3 turf = mix(vec3(.039,.073,.027),vec3(.151,.215,.064),clamp(.52*region+.32*surfaceLight+.16*patchiness,0.0,1.0));
    // Neutral dark pixels are a paving candidate, but the photo does not dictate the lighting.
    float pavedSignal = smoothstep(.202,.287,classLight);
    asphalt=mix(asphalt,mix(vec3(.047,.047,.045),vec3(.098,.094,.086),patchiness*.42+region*.58),coverLift);
    concrete=mix(concrete,mix(vec3(.129,.134,.119),vec3(.204,.189,.152),region*.77+patchiness*.23),coverLift);
    gravel=mix(gravel,mix(vec3(.128,.089,.058),vec3(.186,.141,.095),patchiness),coverLift);
    turf=mix(turf,mix(vec3(.082,.150,.036),vec3(.170,.236,.058),region*.45+surfaceLight*.35+patchiness*.20),coverLift);
    turf=mix(turf,mix(vec3(.039,.066,.024),vec3(.094,.099,.031),patchiness),understory*.68);
    // Pass 36: darker canopy ground-shadow pools under groves seat trees on the terrain.
    turf*=1.0-leafShade*coverLift*.20*(1.0-understory);
    // Pass 35: multi-scale turf variation: broad lush/sun-bleached fields, dry olive patches and a faint cool-shaded hollow tone.
    {
      float broad = coverNoise(replicaGroundPoint*.0105+11.0);
      float dryNoise = smoothstep(.66,.82,coverNoise(replicaGroundPoint*.031+5.0)*.7+coverNoise(replicaGroundPoint*.13+2.0)*.3);
      turf *= mix(vec3(.88,.91,.86),vec3(1.05,1.03,.97),broad);
      turf = mix(turf, vec3(.176,.160,.066)*(.8+.4*patchiness), dryNoise*.26*(1.0-understory));
      // Pass 43: lush-green vs dry-straw mottling at two extra scales, plus cooler shaded pools under cover.
      float lush = coverNoise(replicaGroundPoint*.057+17.0);
      float straw = smoothstep(.56,.80,coverNoise(replicaGroundPoint*.019+29.0)*.6+coverNoise(replicaGroundPoint*.34+8.0)*.4);
      turf *= mix(vec3(.93,.96,.90),vec3(1.06,1.05,.96),lush);
      turf = mix(turf, turf*vec3(1.16,1.07,.78)+vec3(.012,.010,.001), straw*.30*(1.0-understory));
      turf *= mix(vec3(1.0),vec3(.90,.96,1.02),leafShade*coverLift*(1.0-understory));
    }
    vec3 mineral = mix(asphalt,concrete,mix(smoothstep(.14,.53,orthoLight),pavedSignal,coverLift*.86));
    diffuseColor.rgb = mix(mix(mineral,gravel,soil),turf,liveGrass);
    // Bright neutral survey features still read as hardscape. Keep grass
    // and loam through shadowed, unlabeled ground instead of switching
    // between bright turf and black pavement below the photographed canopy.
    float broadGreen = (softArchive.g-softArchive.b)/max(.108,softLight);
    float groundCover = smoothstep(.063,.28,broadGreen);
    float openPaving = smoothstep(.135,.305,softLight) * (1.0-smoothstep(.045,.19,broadGreen));
    vec3 mixedYard = mix(gravel*vec3(.69,.89,.75),turf,.51+groundCover*.44);
    mixedYard *= .88+.17*patchiness;
    vec3 unchartedGround=mix(mixedYard,mix(mineral,gravel,.30),openPaving*.84);
    diffuseColor.rgb=mix(diffuseColor.rgb,unchartedGround,coverLift*.86);
    // Transfer edges as neutral contrast, keeping the material palette and
    // current lighting separate from the original photograph's color cast.
    ${hasPhoto?`float fineSurvey = clamp(photoDetail / max(.112,softLight),-.47,.49);
    float broadSurvey = clamp((softLight-.20)*1.52,-.23,.25);
    float surveyContrast = mix(.43,.82,1.0-smoothstep(.62,3.4,pixelMetres));
    diffuseColor.rgb *= 1.0 + coverLift * (fineSurvey*surveyContrast*(.74+.26*openPaving)*(1.0-understory*.22) + broadSurvey*.19);`:''}
    float grainView = 1.0-smoothstep(1.7,5.4,pixelMetres);
    float cutShape = coverNoise(mat2(.83,-.56,.56,.83)*replicaGroundPoint*.43);
    float looseSoil = mix(.71,1.31,smoothstep(.24,.78,cutShape));
    float cutGrass = mix(.935,1.075,smoothstep(.22,.77,cutShape*.76+patchiness*.24));
    float finish = mix(mix(.91+.19*cutShape,looseSoil,soil),cutGrass,liveGrass);
    float fleck = coverNoise(replicaGroundPoint * .83);
    diffuseColor.rgb *= (.96+.08*patchiness) * (.89+.22*grit) *
      mix(1.0,finish*(.94+.12*fleck),coverLift*grainView);
    if (coverLift > .04) {
      // Use the photographed material and management differences as the
      // boundary. Scale the finish on top of them, so a neighborhood lawn,
      // sunny unmanaged verge and pale service court do not share a wash.
      float protectedWater = smoothstep(.027,.096,archiveColor.b-archiveColor.r) * (1.-smoothstep(.16,.34,orthoLight));
      // Pass 28: photographed vehicles and painted stalls are bright, small peaks over their surroundings.
      // Keep them out of the lawn and gravel finish so parking lots keep their parked cars.
      float photoSpot = smoothstep(.034,.098,photoDetail);
      float gradeAmount = coverLift * (1.-protectedWater) * (1.-photoSpot);
      float openGrass = smoothstep(.46,.92,liveGrass) * (1.-max(understory,leafShade*.83));
      float clippedLawn = openGrass * (1.-smoothstep(.094,.27,slope)) * smoothstep(.13,.28,softLight);
      float sunBaked = smoothstep(.065,.167,redBias + broadGreen*.13 + .083*patchiness);
      float denseGrass = smoothstep(.21,.40,broadGreen) * (1.-sunBaked);
      vec3 tallGrass = turf * mix(vec3(1.04,1.0,.84),vec3(1.22,1.07,.83),sunBaked);
      vec3 shortGrass = turf * mix(vec3(.96,1.02,.94),vec3(.86,.99,.81),denseGrass);
      float fineCover = 1.-smoothstep(.54,2.54,pixelMetres);
      float strip = dot(replicaGroundPoint,vec2(.245,.970))/5.4 + .14*cutShape;
      float swath = (.5+.5*cos(strip*6.28318))-.5;
      float clumps = coverNoise(replicaGroundPoint*vec2(.36,.82)+9.3);
      tallGrass *= .89+.21*clumps+.07*patchiness;
      shortGrass *= 1.0+fineCover*(.10*swath*clippedLawn*(1.-smoothstep(.17,.44,pixelMetres/5.4))+.10*(clumps-.5));
      vec3 openLand = mix(tallGrass,shortGrass,.35+.54*clippedLawn);
      openLand *= 1.0+clamp(photoDetail/max(.103,softLight),-.30,.33)*.59;
      diffuseColor.rgb = mix(diffuseColor.rgb,openLand,gradeAmount*openGrass*.59);
      float yardSoil = soil*(1.-liveGrass)*smoothstep(.12,.29,orthoLight);
      float compacted = smoothstep(.22,.36,softLight)*(1.-smoothstep(.045,.174,broadGreen));
      vec3 mineralFinish = mix(gravel*vec3(1.06,.99,.88),concrete*vec3(1.06,1.03,.98),compacted);
      mineralFinish *= .52+clumps*.30+grit*.14+clamp(photoDetail/max(.110,softLight),-.26,.27)*.44;
      diffuseColor.rgb = mix(diffuseColor.rgb,mineralFinish,gradeAmount*max(yardSoil,openPaving*compacted*.77)*.56);
    }
`;

const terrainGradeLow = `
    float liveGrass = smoothstep(.025,.14,diffuseColor.g-diffuseColor.b);
    diffuseColor.rgb *= mix(vec3(.79),vec3(.55,.71,.46),liveGrass);
`;

type AerialMaterial = MeshStandardMaterial & { replicaSurfaceMask?:CanvasTexture; replicaContactMask?:CanvasTexture };
type AerialPaint = { value: CanvasTexture|null };
type AerialSurface = { bounds: MapBounds; material:AerialMaterial; mask:AerialPaint; ready:Uniform;
  contact:AerialPaint; contactReady:Uniform; near:boolean; built:boolean; contactBuilt:boolean };

function terrainSurface(node:GroundMesh,material:MeshStandardMaterial,near:boolean):AerialSurface|undefined{
  const area=new Box3().setFromObject(node);
  if(area.isEmpty()||area.max.x<=area.min.x||area.max.z<=area.min.z)return;
  return {bounds:{minX:area.min.x,minZ:area.min.z,maxX:area.max.x,maxZ:area.max.z},material,
    mask:{value:null},ready:{value:0},contact:{value:null},contactReady:{value:0},near,built:false,contactBuilt:false};
}

const surfaceUniforms=`
  uniform sampler2D replicaSurfaceMask;
  uniform vec4 replicaSurfaceShape;
  uniform float replicaSurfaceReady;
  uniform sampler2D replicaContactMask;
  uniform float replicaContactReady;`;

function surfaceColor(near:boolean){return `
  vec4 surfaces=vec4(0.0);
  vec2 surfaceUV=(replicaGroundPoint-replicaSurfaceShape.xy)*replicaSurfaceShape.zw;
  if(replicaSurfaceReady>.5) surfaces=texture2D(replicaSurfaceMask,surfaceUV);
  float waterInk=smoothstep(.032,.10,archiveColor.b-archiveColor.r)*(1.0-smoothstep(.19,.36,orthoLight));
  vec3 roadside=mix(gravel,turf,.54+.24*patchiness);
  float planted=step(.69,surfaces.g)*step(surfaces.r,.15);
  float yard=step(surfaces.r,.21)*smoothstep(.43,.52,surfaces.g)*(1.0-step(.67,surfaces.g));
  float yardFence=yard*smoothstep(.28,.75,surfaces.b);
  float serviceHard=step(.63,surfaces.r)*step(.053,surfaces.b)*(1.0-step(.132,surfaces.b));
  float serviceGravel=step(surfaces.r,.14)*step(.06,surfaces.g)*(1.0-step(.23,surfaces.g))*step(.67,surfaces.b);
  float mappedSoil=(1.0-step(.30,surfaces.g))*step(.21,surfaces.b)*step(surfaces.b,.64)*step(surfaces.r,.15);
  float parkBed=planted*step(.22,surfaces.b);
  vec3 garden=mix(turf,gravel,parkBed*(1.0-liveGrass)*.66);
  float mow=sin(dot(replicaGroundPoint,vec2(.89,.30))+.29*cutShape);
  garden*=.90+.11*patchiness+mow*.045*step(surfaces.b,.10)*coverLift*grainView;
  garden=mix(garden,garden*mix(.84,1.16,cutShape),coverLift*grainView*.45);
  garden+=photoDetail*coverLift*.29;
  vec3 paved=mix(asphalt,vec3(.078,.076,.071),.38+.18*surfaces.g);
  float hardscape=step(.64,surfaces.g);
  paved=mix(paved,mix(concrete,vec3(.23,.216,.188),.26),hardscape);
  paved=mix(paved,vec3(.18,.105,.075),hardscape*step(.30,surfaces.b));
  // Parking carries more recorded striping and asphalt wear than the road
  // overlay. Keep the road at its mapped width and leave its lane ink intact.
  float lot = smoothstep(.095,.16,surfaces.g)*(1.0-hardscape)*surfaces.r;
  vec3 agedAsphalt=mix(vec3(.061,.065,.065),vec3(.113,.109,.098),smoothstep(.14,.77,cutShape*.53+region*.47));
  paved=mix(paved,agedAsphalt,lot*coverLift*.79);
  paved*=1.0+lot*coverLift*grainView*(.29*cutShape+.11*grit-.20);
  paved+=photoDetail*coverLift*(.05+.28*lot);
  // Flight-height lot character: each repaved rectangle gets its own value
  // (fresh black, tan-grey, patched), with worn tyre lanes down the aisles.
  // World-space cells at irregular size keep the result free of visible tiling.
  vec2 lotPoint=mat2(.866,-.5,.5,.866)*replicaGroundPoint;
  float lotCell=coverNoise(floor(lotPoint/vec2(27.0,19.0))*.73+11.0);
  float lotBlock=coverNoise(floor(lotPoint/vec2(61.0,53.0))*.57+3.0);
  vec3 freshLot=vec3(.052,.054,.055);
  vec3 oldLot=vec3(.150,.138,.117);
  vec3 lotColor=mix(mix(freshLot,oldLot,smoothstep(.30,.72,lotBlock)),oldLot*1.12,step(.78,lotCell)*.65);
  lotColor*=mix(.86,1.16,coverNoise(lotPoint*.17));
  float lotLook=lot*coverLift*(1.0-hardscape);
  paved=mix(paved,lotColor,lotLook*.62);
  float aisleLane=smoothstep(.20,.235,surfaces.g)*(1.0-smoothstep(.31,.345,surfaces.g))*surfaces.r;
  float wearBands=smoothstep(.35,.8,coverNoise(vec2(lotPoint.x*.8,lotPoint.y*.07)));
  // Dark aggregate and faint old paint are strongest at pavement edges and
  // in stall lanes. Projected pixel size controls their fade at distance.
  float stallEdge=smoothstep(.065,.16,surfaces.b)*(1.0-smoothstep(.23,.52,surfaces.b));
  float aggregate=mix(.5,grit,1.0-smoothstep(.45,1.6,pixelMetres));
  paved*=1.0+lotLook*(aggregate-.5)*.17-aisleLane*coverLift*(.34+.2*wearBands)-lotLook*stallEdge*.11;
  if (coverLift > .04 && surfaces.a > .08) {
    // Tonal breaks at patch and expansion-joint scale give the documented
    // lots and plazas their own surface. Thin features fade by projected size.
    vec2 pavingPoint = mat2(.905,-.425,.425,.905)*replicaGroundPoint;
    vec2 field = pavingPoint / vec2(7.8,12.4);
    vec2 parcelEdge = min(fract(field),1.-fract(field));
    float resurfaced = smoothstep(.68,.86,coverNoise(floor(field)*.67)) *
      smoothstep(.04,.16,min(parcelEdge.x,parcelEdge.y));
    vec2 slab = pavingPoint / vec2(3.4,4.1);
    vec2 joints = abs(fract(slab)-.5);
    float jointsAtHeight = 1.-smoothstep(.025,.035+clamp(pixelMetres*.11,0.,.11),min(joints.x,joints.y));
    float resolved = 1.-smoothstep(.41,2.75,pixelMetres);
    paved *= 1. - lot*coverLift*(resurfaced*.24+resolved*.10*grit) -
      hardscape*coverLift*resolved*jointsAtHeight*.14;
    garden *= 1. + mow*.044*coverLift*(1.-smoothstep(1.0,3.6,pixelMetres));
  }
  vec3 mineralEdge=mix(roadside,gravel,smoothstep(.58,.84,surfaces.b));
  mineralEdge=mix(mineralEdge,gravel*.87,mappedSoil);
  vec3 mapped=mix(mix(mineralEdge,garden,planted),paved,surfaces.r);
  float turfFine=mix(.5,coverNoise(replicaGroundPoint*.53+3.7),1.0-smoothstep(.9,3.2,pixelMetres));
  vec3 managedGrass=turf*(.97+.04*region+.035*patchiness+.035*turfFine+mow*.05*grainView);
  managedGrass*=vec3(.98,1.04,.93);
  float wornYard=smoothstep(.70,.80,coverNoise(replicaGroundPoint*.085+7.0))*coverLift;
  managedGrass=mix(managedGrass,mix(vec3(.205,.158,.098),vec3(.150,.118,.074),patchiness),wornYard*.30);
  // Decode the parcel code in the mask. Tint and mowing runs follow the
  // connected house frontage instead of an unrelated world-space grid.
  {
    float parcelKey=clamp(surfaces.r*255.,0.,47.);
    float lawnKey=mod(parcelKey,24.)/23.;
    vec2 mowDir=mix(vec2(.16,.987),vec2(.98,-.18),step(23.5,parcelKey));
    float field=dot(replicaGroundPoint,mowDir)/(3.7+1.5*lawnKey)+.38*lawnKey;
    float bands=abs(fract(field)-.5)*2.0;
    float bandVisible=1.0-smoothstep(.20,.44,fwidth(field));
    managedGrass*=1.0+(smoothstep(.28,.73,bands)-.5)*.21*bandVisible*coverLift;
    managedGrass*=mix(vec3(.86,.94,.79),vec3(1.09,1.06,.97),lawnKey);
  }
  float shadeBand=smoothstep(.05,.30,surfaces.b)*yard;
  managedGrass*=1.0+coverLift*(.03*smoothstep(.55,.9,patchiness)-.10*shadeBand);
  managedGrass=mix(managedGrass,vec3(.085,.068,.040),yardFence*.88);
  mapped=mix(mapped,managedGrass,yard);
  vec3 accessPaving=mix(paved,max(concrete,vec3(.285,.262,.222)),step(.61,surfaces.g));
  mapped=mix(mapped,accessPaving,serviceHard);
  mapped=mix(mapped,gravel*.93,serviceGravel);
  float stripe=smoothstep(.12,.56,surfaces.b)*surfaces.r*(1.0-hardscape*.92)*(1.0-yard);
  float aislePaint=smoothstep(.38,.55,surfaces.g)*(1.0-hardscape);
  vec3 linePigment=mix(vec3(.63,.59,.49),vec3(.79,.75,.65),coverLift);
  linePigment=mix(linePigment,vec3(.48,.46,.40),aislePaint*coverLift*.68);
  mapped=mix(mapped,linePigment,stripe*mix(1.,.77,aislePaint*coverLift));
  // Parking shoulders and loop interiors are illustrative. The photographed
  // vegetation inside them still has priority over inferred pavement.
  float inferred=surfaces.r*smoothstep(.42,.59,surfaces.g)*(1.0-step(.635,surfaces.g));
  float lawnLimit=1.0-smoothstep(.16,.69,liveGrass)*inferred*.91;
  float aerialInk=max(yard,max(serviceHard,serviceGravel));
  float mapStrength=surfaces.a*lawnLimit*(1.0-waterInk)*mix(1.0,coverLift,aerialInk);
  diffuseColor.rgb=mix(diffuseColor.rgb,mapped,mapStrength*(.94+.095*grit));
  if(replicaContactReady>.5){
    float contact=texture2D(replicaContactMask,surfaceUV).a;
    diffuseColor.rgb*=1.0-contact*coverLift*(1.0-waterInk)*${near?'.52':'.62'};
  }`;
}

function installSurfaceUniforms(shader:Parameters<MeshStandardMaterial['onBeforeCompile']>[0], surface:AerialSurface){
  const b=surface.bounds;
  shader.uniforms.replicaSurfaceShape={value:new Vector4(b.minX,b.minZ,1/(b.maxX-b.minX),1/(b.maxZ-b.minZ))};
  shader.uniforms.replicaSurfaceMask=surface.mask;
  shader.uniforms.replicaSurfaceReady=surface.ready;
  shader.uniforms.replicaContactMask=surface.contact;
  shader.uniforms.replicaContactReady=surface.contactReady;
}

function patchFarGround(material:MeshStandardMaterial,software:()=>boolean,surface:AerialSurface){
  const compile=material.onBeforeCompile;
  material.customProgramCacheKey=()=>software()?'replica-ground-v4:aerial-grade:lite':'replica-ground-v19:aerial-grade:full';
  material.onBeforeCompile=function(shader,renderer){
    compile.call(this,shader,renderer);
    if(software()){
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`#include <map_fragment>\n${terrainGradeLow}`);
      return;
    }
    installSurfaceUniforms(shader,surface);
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec3 vReplicaAerialSurface;')
      .replace('#include <project_vertex>','#include <project_vertex>\nvReplicaAerialSurface=(modelMatrix*vec4(transformed,1.0)).xyz;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        ${surfaceUniforms}
        varying vec3 vReplicaAerialSurface;
        ${landCoverFunctions}`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 replicaGroundPoint=vReplicaAerialSurface.xz;
        float terrainWorldHeight=vReplicaAerialSurface.y;
        ${terrainGrade(true)}
        ${surfaceColor(false)}`);
  };
}

const streetWear = `
  if (replicaGroundDepth < 93.0 && replicaGroundTier >= 1.0) {
    vec2 roadPoint = mat2(.91,.42,-.42,.91)*replicaGroundPoint;
    vec2 roadCell = floor(roadPoint/vec2(16.2,22.7));
    vec2 jitter = vec2(coverHash(roadCell),coverHash(roadCell+vec2(13.2,6.5)));
    vec2 cellPos = (fract(roadPoint/vec2(16.2,22.7))-.23-jitter*.54)*vec2(16.2,22.7);
    // Cover locations use their own grid so resurfacing does not move the
    // older utility covers. All distances here are in metres.
    vec2 utilityCell = floor(replicaGroundPoint / 14.72);
    vec2 utilityOffset = fract(utilityCell*.613+utilityCell.yx*.387+vec2(.17,.49));
    vec2 utilityPos = (fract(replicaGroundPoint/14.72)-.22-utilityOffset*.56)*14.72;
    float lidDist = length(utilityPos);
    float ironAA = clamp(fwidth(lidDist)*.68,.005,.055);
    float grate = 1.0-smoothstep(.31-ironAA,.31+ironAA,lidDist);
    float lid = 1.0-smoothstep(.266-ironAA,.266+ironAA,lidDist);
    float ribDetail = 1.0-smoothstep(.012,.044,ironAA);
    float ribs = .70+.30*abs(sin(utilityPos.x*59.0)*sin(utilityPos.y*65.0));
    float decalDistance = 1.0 - smoothstep(39.0,88.0,replicaGroundDepth);
    diffuseColor.rgb *= 1.0-grate*mix(.64,.44+.16*ribs*ribDetail,lid)*decalDistance;
    float ironRim = max(0.0,smoothstep(.291-ironAA,.291+ironAA,lidDist)-smoothstep(.304-ironAA,.304+ironAA,lidDist));
    diffuseColor.rgb += vec3(.009,.008,.006) * ironRim * decalDistance;

    vec2 patchLocal = mat2(.96,.28,-.28,.96) * (cellPos + vec2(2.7,1.7));
    vec2 box = abs(patchLocal) - vec2(.66 + 1.59*jitter.x,.31 + .85*jitter.y);
    float patchDistance = max(box.x,box.y) + .09*(coverNoise(roadPoint*1.48)-.5);
    float repair = 1.0 - smoothstep(-.075,-.012,patchDistance);
    float seal = patchLocal.x-.41*sin(patchLocal.y*1.44)-.25*sin(patchLocal.y*3.47);
    float sealFade = 1.0-smoothstep(1.4,4.5,abs(patchLocal.y));
    float sealAntialias = min(.075,fwidth(seal)*.62);
    float narrowSeal = (1.0-smoothstep(.019,.037+sealAntialias,abs(seal)))*sealFade;
    float tarLine = max(narrowSeal*.83,smoothstep(-.056,-.015,patchDistance) - smoothstep(.025,.061,patchDistance));
    float hasPatch = smoothstep(.24,.53,jitter.x);
    diffuseColor.rgb *= 1.0 + hasPatch*mix(-.32,.18,jitter.y) * repair * decalDistance;
    diffuseColor.rgb *= 1.0 - hasPatch*.38 * tarLine * decalDistance;
    // Pass 43: multi-scale world-space aggregate grain, weathered patchiness and faint dual wheel-track banding.
    float asphaltGrain = coverNoise(replicaGroundPoint*2.7+3.1)*.5+coverNoise(replicaGroundPoint*.46+9.0)*.5;
    float weathered = coverNoise(replicaGroundPoint*.071+21.0);
    float tracks = pow(abs(sin(dot(roadPoint,vec2(.0,1.0))*1.74)),6.0)*smoothstep(.38,.7,weathered);
    float grainFade = 1.0-smoothstep(30.0,93.0,replicaGroundDepth);
    diffuseColor.rgb *= 1.0 + grainFade*((asphaltGrain-.5)*.17 + (weathered-.5)*.15 - tracks*.05);
    float stain = 1.0 - smoothstep(.24,1.08,length((cellPos + vec2(-1.03,2.2))*vec2(.67,1.45)));
    diffuseColor.rgb *= 1.0 - stain * (.25 + .15 * replicaColor) * decalDistance;
  }`;

function flightPavement(kind:'asphalt'|'concrete'){
  return `{
    float flight = smoothstep(17.0,55.0,cameraPosition.y-vReplicaGroundWorld.y);
    if(flight>.015) {
      vec2 point = mat2(.962,.272,-.272,.962)*replicaGroundPoint;
      vec2 block = floor(point / vec2(8.5,10.6));
      vec2 local = fract(point / vec2(8.5,10.6));
      float seed = fract(dot(block,vec2(.291,.637))+dot(fract(block*.143),vec2(.733,.322)));
      float metrePixel = max(fwidth(point.x),fwidth(point.y));
      float resolved = 1.0-smoothstep(1.1,3.6,metrePixel);
      ${kind==='asphalt'?`
        vec2 patchSize = vec2(.27+.18*seed,.19+.26*fract(seed*3.73));
        vec2 patchUV = abs(local - vec2(.34+.26*seed,.57-.19*seed)) - patchSize;
        float repave = 1.0-smoothstep(-.078,.012,max(patchUV.x,patchUV.y));
        float laneTint = sin(dot(point,vec2(.093,.17))) * .037;
        float finish = laneTint + repave * step(.55,seed) * (fract(seed*13.3)-.52) * .27;
      `:`
        vec2 slabs = fract(point / vec2(3.8,4.6) + vec2(fract(block.y*.63) * .37,0.));
        vec2 edge = min(slabs,1.-slabs);
        float joint = 1.0-smoothstep(.026,.057+metrePixel*.038,min(edge.x,edge.y));
        float finish = (seed-.5) * .09 - joint * .15;
      `}
      diffuseColor.rgb *= 1.0 + flight * resolved * finish;
      ${kind==='asphalt'?`
      float aerialWeather = coverNoise(replicaGroundPoint*.043+4.0)*.6+coverNoise(replicaGroundPoint*.19+12.0)*.4;
      diffuseColor.rgb *= mix(vec3(1.0),vec3(.93,.94,.96)+aerialWeather*vec3(.15,.14,.11),flight*.62);`:''}
      ${kind==='asphalt'?`
      // Crack sealant and oil drips: thin dark seams plus glossy-dark stains, resolved only at close flight range.
      vec2 crackCell = point / vec2(11.0,13.0);
      vec2 crackId = floor(crackCell);
      float crackKey = fract(sin(dot(crackId,vec2(12.9898,78.233)))*43758.5453);
      vec2 crackLocal = fract(crackCell)-.5;
      float crackAngle = crackKey*3.14159;
      vec2 crackDir = vec2(cos(crackAngle),sin(crackAngle));
      float along = dot(crackLocal*vec2(11.0,13.0),crackDir);
      float across = dot(crackLocal*vec2(11.0,13.0),vec2(-crackDir.y,crackDir.x)) + sin(along*.9+crackKey*20.0)*.35;
      float crack = (1.0-smoothstep(.07,.15+metrePixel*.3,abs(across))) * (1.0-smoothstep(2.0,4.6,abs(along))) * step(.58,crackKey);
      float drip = 1.0-smoothstep(.15,.6,length((crackLocal-vec2(.12,-.18))*vec2(11.0,13.0)*vec2(1.0,1.7)));
      float seamLook = 1.0-smoothstep(.9,2.8,metrePixel);
      diffuseColor.rgb *= 1.0 - flight*seamLook*(crack*.30+drip*step(.76,crackKey)*.22);`:''}
    }
  }`;
}

function patchGroundMaterial(material:MeshStandardMaterial,kind:ReplicaGroundKind,profile:()=>GroundProfile,tier:Uniform,wet:Uniform,
  keepBaseMap:boolean,surface?:AerialSurface,trafficSurface?:TrafficSurface,commercialSlabs=false){
  const paving=kind==='asphalt'||kind==='concrete'||kind==='curb';
  const mean=baseRoughness[kind].toFixed(2);
  material.roughness=baseRoughness[kind];
  material.metalness=0;
  material.roughnessMap=null;
  material.metalnessMap=null;
  material.customProgramCacheKey=()=>{
    const {software,photo}=profile();
    const version=kind==='terrain'&&!software?8:4;
    const rich=!software&&kind!=='terrain'&&kind!=='paint'?kind==='asphalt'?':aggregate16':kind==='concrete'?':concrete17':':material12':'';
    const traffic=!software&&trafficSurface?.finish?':traffic':'';
    return `replica-ground-v${version}:${kind}:${software?'lite':'pbr'}:${keepBaseMap?'baked':'projected'}:surface-detail:${photo?.detail?'pbr-photo':photo?'photo':'procedural'}:${!software&&surface?'mask':'plain'}${rich}${traffic}`;
  };
  material.onBeforeCompile=shader=>{
    const {software,detail,photo}=profile();
    const footprint=software?undefined:surface;
    const traffic=software?undefined:trafficSurface?.finish;
    if(footprint)installSurfaceUniforms(shader,footprint);
    if(traffic){
      shader.uniforms.replicaTrafficFinish={value:traffic.texture};
      shader.uniforms.replicaTrafficProjection={value:traffic.projection};
    }
    shader.uniforms.replicaGroundTexture={value:detail};
    shader.uniforms.replicaGroundTier=tier;
    shader.uniforms.replicaGroundWet=wet;
    if(!software&&kind==='concrete')shader.uniforms.replicaCommercialSlabs={value:commercialSlabs};
    if(photo) shader.uniforms.replicaGroundAlbedo={value:photo.albedo};
    if(photo?.detail) shader.uniforms.replicaGroundPhotoPBR={value:photo.detail};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\n varying vec3 vReplicaGroundWorld;')
      .replace('#include <project_vertex>','#include <project_vertex>\n vReplicaGroundWorld = (modelMatrix * vec4(transformed,1.0)).xyz;');
    const joints=kind==='concrete'?(software?`
      vec2 panels = replicaGroundPoint / vec2(1.30,1.05);
      vec2 grout = abs(fract(panels) - .5);
      vec2 blade = min(fwidth(panels),vec2(.014));
      float joint = min(smoothstep(.009,.016+blade.x,grout.x),smoothstep(.009,.016+blade.y,grout.y));
      float panelWear = fract(dot(floor(panels+.5),vec2(.719,.316)));
      diffuseColor.rgb *= mix(1.0,mix(.60,mix(.955,1.035,panelWear),joint),replicaMicro);`:`
      // Saw cuts need to stay resolved even on an oblique camera. Integrate
      // their coverage over a pixel in metres instead of stretching the cut.
      vec2 slabSize=vec2(1.88,1.47);
      vec2 panel=replicaGroundPoint/slabSize+vec2(.48,.51);
      if(replicaCommercialSlabs){
        // Offset the pours from one course to the next. Use world-space
        // dimensions so joints continue across adjacent surveyed meshes.
        float course=replicaGroundPoint.y/1.89+.36;
        float pour=coverHash(vec2(floor(course),23.7));
        slabSize=vec2(2.38+.74*pour,1.89);
        panel=vec2(replicaGroundPoint.x/slabSize.x+pour*.72,course);
      }
      vec2 jointDist=(fract(panel+.5)-.5)*slabSize;
      vec2 pixel=min(fwidth(replicaGroundPoint),vec2(.28))*.5+vec2(.002);
      vec2 cut=clamp((min(jointDist+pixel,vec2(.027))-max(jointDist-pixel,vec2(-.027)))/(2.*pixel),0.,1.);
      float rawJoint=max(cut.x,cut.y);
      float streetView=1.-smoothstep(10.,26.,cameraPosition.y-vReplicaGroundWorld.y);
      float joint=rawJoint*(1.-smoothstep(.048,.18,max(pixel.x,pixel.y)));
      vec2 inset=abs(jointDist);
      float shoulder=1.-smoothstep(.022,.060,min(inset.x,inset.y));
      float sealer=coverNoise(replicaGroundPoint*.83);
      float cure=coverNoise(replicaGroundPoint*.31);
      float panelTone=coverHash(floor(panel+(replicaCommercialSlabs?0.:.5)));
      float stain=coverNoise(mat2(.77,.64,-.64,.77)*replicaGroundPoint*vec2(.79,1.69));
      vec3 slabTint;
      if(replicaCommercialSlabs){
        // Read the existing relief texture as fine aggregate on the cut
        // panels. Bindings and sampling stay the same for every slab style.
        float sweep=coverNoise(replicaGroundPoint*vec2(6.1,19.7));
        float closeGrade=1.-smoothstep(.028,.094,max(pixel.x,pixel.y));
        float aggregate=(replicaColor-.5)*.19+(sweep-.5)*.20;
        slabTint=mix(vec3(.86,.89,.92),vec3(1.14,1.11,1.07),cure*.58+panelTone*.42);
        slabTint *= 1.-joint*mix(.33,.51,panelTone)-.061*shoulder*sealer-.15*smoothstep(.55,.88,stain)
          +aggregate*closeGrade;
      }else{
        slabTint=mix(vec3(.81,.84,.865),vec3(1.19,1.145,1.065),cure*.36+panelTone*.64);
        slabTint *= 1.-.62*joint-.11*shoulder*sealer-.16*smoothstep(.65,.94,stain);
      }
      if(replicaCommercialSlabs){
        diffuseColor.rgb *= mix(vec3(1.),slabTint,replicaMicro*streetView);
      }else{
        // Pass 31: ordinary sidewalks and plazas keep Main's panel treatment (crisper coursing at street level).
        vec2 mPanels = replicaGroundPoint / vec2(1.91,1.54);
        vec2 mGrout = abs(fract(mPanels) - .5);
        vec2 mProjected = min(fwidth(mPanels),vec2(.09));
        float mJoint = min(smoothstep(.016,.026+mProjected.x,mGrout.x),smoothstep(.016,.026+mProjected.y,mGrout.y));
        float mShoulder = min(smoothstep(.022,.04+mProjected.x,mGrout.x),smoothstep(.022,.04+mProjected.y,mGrout.y));
        vec2 mPanelId=floor(mPanels+.5);
        float mPanelWear=fract(dot(mPanelId,vec2(.719,.316))+dot(fract(mPanelId*.157),vec2(.67,.51)));
        float mPull=1.0-smoothstep(.2,.42,max(mProjected.x,mProjected.y));
        vec3 mSlabVariation=mix(vec3(.80,.79,.77),vec3(1.12,1.07,.99),mPanelWear);
        float mSeamScuff=mix(.36,1.0,max(.16*replicaColor,mJoint))+.16*(mJoint-mShoulder);
        diffuseColor.rgb *= mix(vec3(1.0),mSlabVariation*mSeamScuff,replicaMicro*mPull);
      }`):'';
    const turfBlades=!software&&(kind==='terrain'||kind==='grass')? `
      if (replicaGroundTier >= 2.0 && replicaGroundDepth < 28.0) {
        float bladeWeight = ${kind==='terrain'?'liveGrass':'1.0'};
        if (bladeWeight > .07) {
          vec2 closeUV = mat2(.96,-.28,.28,.96) * replicaLocal * .74 + vec2(.18,.37);
          vec4 closeBlade = texture2D(replicaGroundTexture,closeUV);
          float stripe = mix(replicaDetail.r, closeBlade.r, .49);
          float warmTip = smoothstep(.43,.73,stripe);
          float bladeWell = 1.0 - smoothstep(.27,.51,stripe + (closeBlade.g-.5)*.15);
          vec3 canopyTint = vec3(1.0) - bladeWell * vec3(.38,.29,.18) + warmTip * vec3(.41,.25,.12);
          diffuseColor.rgb *= mix(vec3(1.0),canopyTint,bladeWeight * (1.0-smoothstep(13.0,33.0,replicaGroundDepth)));
        }
      }` : '';
    const neutralConcrete = software?
      'diffuseColor.rgb *= vec3(.74,.71,.65);' : `
      float slabLight = dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      diffuseColor.rgb = mix(vec3(.148,.139,.123),vec3(.294,.282,.257),smoothstep(.09,.63,slabLight));`;
    const tone = {
      asphalt:software?'mix(vec3(.45,.47,.51),vec3(1.36,1.30,1.24),replicaColor)':
        'mix(vec3(.76,.77,.78),vec3(1.20,1.17,1.13),replicaColor)',
      concrete:software?'mix(vec3(.64,.60,.52),vec3(1.21,1.16,1.09),replicaColor)':
        'vec3(mix(.89,1.10,replicaColor))',
      curb:'vec3(mix(.64,1.20,replicaColor))',
      grass:'mix(vec3(.31,.48,.19),vec3(1.23,1.38,.91),replicaColor)',
      dirt:'mix(vec3(.44,.36,.31),vec3(1.31,1.19,1.06),replicaColor)',
      gravel:'mix(vec3(.40,.39,.37),vec3(1.40,1.37,1.30),replicaColor)',
      terrain:'mix(vec3(.72),mix(vec3(1.16),vec3(1.30,1.41,1.22),liveGrass),replicaColor)',
      paint:'vec3(.53 + .61 * smoothstep(.21,.66,replicaColor))',
    }[kind];
    const baseTone = {
      asphalt:software?'diffuseColor.rgb *= vec3(.70,.77,.81);':`
      float roadLight=dot(diffuseColor.rgb,vec3(.2126,.7152,.0722));
      diffuseColor.rgb=mix(vec3(.053,.056,.058),vec3(.118,.112,.098),smoothstep(.025,.34,roadLight));`,
      concrete:neutralConcrete,
      curb:'diffuseColor.rgb *= vec3(.82,.77,.69);',
      terrain:software?terrainGradeLow:'float terrainWorldHeight=vReplicaGroundWorld.y;'+terrainGrade(keepBaseMap)+(footprint?surfaceColor(true):''),
      grass:'diffuseColor.rgb *= vec3(.70,.81,.48);',
      dirt:'diffuseColor.rgb *= vec3(.88,.79,.69);',
      gravel:'diffuseColor.rgb *= vec3(.78,.73,.68);',
      paint:'',
    }[kind];
    const macroScale=kind==='terrain'?'.091':'.064';
    const macroTint=kind==='terrain'? `
        float parcelTones = mix(.955,1.045,replicaMottle);
        diffuseColor.rgb *= mix(mix(.97,1.04,replicaMottle),parcelTones,liveGrass);` : `
        diffuseColor.rgb *= mix(.79,1.17,replicaMottle);`;
    // Street aggregate is a small relief on broad repaving and lane wear. Keep
    // the credited scan close to its physical scale, especially at lens height.
    const photoScale=kind==='asphalt'?'.76':kind==='concrete'||kind==='curb'?'.32':'.52';
    const photoTone=kind==='asphalt'?'.70':kind==='terrain'?'.64 * liveGrass':kind==='grass'?'.93':kind==='concrete'||kind==='curb'?'.58':'.93';
    const pavementGrain=!software&&(kind==='asphalt'||kind==='concrete');
    const detailMetres=kind==='asphalt'&&!software?2.36:textureMetres[kind];
    // Include the newline with the feature so compact programs keep their
    // original source and can reuse the browser's cached shader translation.
    const commercialUniform=!software&&kind==='concrete'?'\n        uniform bool replicaCommercialSlabs;':'';
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform sampler2D replicaGroundTexture;
        ${photo?'uniform sampler2D replicaGroundAlbedo;':''}
        ${photo?.detail?'uniform sampler2D replicaGroundPhotoPBR;':''}
        ${traffic?'uniform sampler2D replicaTrafficFinish; uniform vec4 replicaTrafficProjection;':''}
        uniform float replicaGroundTier;
        uniform float replicaGroundWet;${commercialUniform}
        varying vec3 vReplicaGroundWorld;
        ${footprint?surfaceUniforms:''}
        ${!software&&(kind==='terrain'||pavementGrain)?landCoverFunctions:''}`)
      .replace('#include <map_fragment>',`
        ${keepBaseMap?'#include <map_fragment>':''}
        vec2 replicaGroundPoint = vReplicaGroundWorld.xz;
        float replicaGroundDepth = vViewPosition.z;
        float replicaMicro = 1.0 - smoothstep(${software?'18.0,61.0':'42.0,138.0'}, replicaGroundDepth);
        vec2 replicaLocal = mat2(.96,.28,-.28,.96) * (replicaGroundPoint${kind==='curb'?'+ vec2(.18,.64)*vReplicaGroundWorld.y':''});
        vec4 replicaDetail = vec4(.5,.5,.5,1.0);
        if (replicaMicro > 0.0) replicaDetail = texture2D(replicaGroundTexture, replicaLocal * ${(1/detailMetres).toFixed(6)});
        float replicaColor = replicaDetail.r;
        ${baseTone}
        diffuseColor.rgb *= mix(vec3(1.0),${tone},replicaMicro);
        ${photo?`
          ${photo.detail?'vec4 replicaPhotoPBR = vec4(.5,.5,.89,1.0);':''}
          if (replicaGroundTier >= 2.0 && replicaMicro > .001) {
            vec2 replicaPhotoUV = replicaLocal * ${photoScale};
            vec3 groundAlbedo = texture2D(replicaGroundAlbedo,replicaPhotoUV).rgb;
            vec3 materialGrain=clamp(groundAlbedo * ${kind==='terrain'||kind==='grass'?'vec3(1.40,1.42,1.84)':'1.14'},.40,1.33);
            diffuseColor.rgb *= mix(vec3(1.0),materialGrain,replicaMicro * ${photoTone});
            ${photo.detail?'replicaPhotoPBR = texture2D(replicaGroundPhotoPBR,replicaPhotoUV);':''}
          }`:''}
        ${!software&&kind!=='paint'?`if (replicaGroundTier >= 1.0) {
          float replicaMottle = texture2D(replicaGroundTexture, replicaGroundPoint * ${macroScale}).r;
          ${macroTint}
        }`:''}
        ${paving?'diffuseColor.rgb *= mix(1.0,.67,replicaGroundWet);':''}
        ${traffic?replicaTrafficWear:''}${joints}${turfBlades}${kind==='asphalt'&&!software?streetWear:''}
        ${!software&&(kind==='asphalt'||kind==='concrete')?flightPavement(kind):''}`)
      .replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
        roughnessFactor = clamp(${mean} + (replicaColor-.5)*.25*replicaMicro${photo?.detail?' + (replicaPhotoPBR.b-.89)*replicaMicro*.56':''}${paving?' - .51*replicaGroundWet':''},.22,1.0);`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        ${software?'':`if (replicaMicro > .001 && replicaGroundTier >= 1.0) {
          vec2 grit = (replicaDetail.gb-.5) * (${kind==='asphalt'?'.54 + .12 * replicaGroundTier':'1.03 + .23 * replicaGroundTier'});
          ${photo?.detail?`grit += (replicaPhotoPBR.rg-.5)*${kind==='asphalt'?'.54':kind==='concrete'||kind==='curb'?'.34':'.94'};`:''}
          grit = mat2(.96,-.28,.28,.96) * grit * replicaMicro;
          vec3 grainNormal = mat3(viewMatrix) * vec3(-grit.x,0.0,-grit.y);
          normal = normalize(normal + grainNormal - dot(grainNormal,normal) * normal);
        }`}`)
      .replace('#include <aomap_fragment>',`#include <aomap_fragment>
        reflectedLight.indirectDiffuse *= mix(1.0,replicaDetail.a,replicaMicro*.85);
        ${photo?.detail?'reflectedLight.indirectDiffuse *= mix(1.0,replicaPhotoPBR.a,replicaMicro*.72);':''}`);
  };
}

function detailKind(kind:ReplicaGroundKind):DetailKind {
  if(kind==='terrain')return 'grass';
  if(kind==='curb')return 'concrete';
  return kind;
}

function eligible(mesh:Mesh):mesh is GroundMesh{
  const m=mesh.material;
  return m instanceof MeshStandardMaterial && !(mesh instanceof InstancedMesh) &&
    !m.transparent && m.alphaTest===0 && !m.wireframe && m.depthWrite && !m.polygonOffset;
}

function batchable(mesh:GroundMesh,kind:ReplicaGroundKind){
  return kind!=='terrain' && kind!=='paint' &&
    !['markings','streetscape','parked','bcc_site'].includes(mesh.userData.group) &&
    mesh.children.length===0 && !mesh.geometry.groups.length && !mesh.geometry.morphAttributes.position?.length &&
    !!mesh.geometry.getAttribute('normal') && mesh.matrixWorld.determinant()>0;
}

function varyingColor(position:Vector3){
  const x=position.x/25,z=position.z/25,a=Math.floor(x),b=Math.floor(z);
  const u=smooth(x-a),v=smooth(z-b);
  return .82+.29*blend(blend(hash(a,b),hash(a+1,b),u),blend(hash(a,b+1),hash(a+1,b+1),u),v);
}

function packedGround(mesh:GroundMesh){
  const source=mesh.geometry;
  const geometry=new BufferGeometry();
  const p=source.getAttribute('position');
  const n=source.getAttribute('normal');
  const old=mesh.material.vertexColors?source.getAttribute('color'):undefined;
  const positions=new Float32Array(p.count*3),normals=new Float32Array(p.count*3),colors=new Float32Array(p.count*3);
  const normal=new Vector3(),world=new Vector3(),tint=new Color();
  for(let i=0;i<p.count;i++){
    const index=3*i;
    world.fromBufferAttribute(p,i);
    world.toArray(positions,index);
    world.applyMatrix4(mesh.matrixWorld);
    normal.fromBufferAttribute(n,i).toArray(normals,index);
    tint.copy(mesh.material.color);
    if(old){tint.r*=old.getX(i);tint.g*=old.getY(i);tint.b*=old.getZ(i);}
    tint.multiplyScalar(varyingColor(world)).toArray(colors,index);
  }
  geometry.setAttribute('position',new BufferAttribute(positions,3));
  geometry.setAttribute('normal',new BufferAttribute(normals,3));
  geometry.setAttribute('color',new BufferAttribute(colors,3));
  const indices=source.index?Uint32Array.from(source.index.array):Uint32Array.from({length:p.count},(_,i)=>i);
  geometry.setIndex(new BufferAttribute(indices,1));
  return geometry.applyMatrix4(mesh.matrixWorld);
}

function releaseReplaced(scene:Group,oldGeometries:Set<BufferGeometry>,oldMaterials:Set<Material>){
  const retainedTextures=new Set<Texture>();
  scene.traverse(node=>{
    if(!(node instanceof Mesh))return;
    oldGeometries.delete(node.geometry);
    for(const material of [node.material].flat()){
      oldMaterials.delete(material);
      for(const value of Object.values(material))if(value instanceof Texture)retainedTextures.add(value);
    }
  });
  const staleTextures=new Set<Texture>();
  for(const material of oldMaterials){
    for(const value of Object.values(material))if(value instanceof Texture&&!retainedTextures.has(value))staleTextures.add(value);
    material.dispose();
  }
  const retainedSources=new Set([...retainedTextures].map(texture=>texture.source));
  const closedSources=new Set<unknown>();
  for(const texture of staleTextures){
    if(!retainedSources.has(texture.source)&&!closedSources.has(texture.source)){
      texture.image?.close?.();
      closedSources.add(texture.source);
    }
    texture.dispose();
  }
  for(const geometry of oldGeometries)geometry.dispose();
}

/** The asset archive remains untouched. Nearby compatible pavement can merge without losing original widths, curbs, or paint. */
export class ReplicaGroundMaterials {
  private readonly textures=[new Map<DetailKind,Texture>(),new Map<DetailKind,Texture>()] as const;
  private readonly profiles=[new Map<ReplicaGroundKind,GroundProfile>(),new Map<ReplicaGroundKind,GroundProfile>()] as const;
  private readonly prepared=new WeakMap<Group,Set<MeshStandardMaterial>>();
  private readonly aerial=new WeakMap<Group,AerialSurface[]>();
  private readonly navigation=new WeakMap<Group,Navigation>();
  private readonly trafficSurfaces=new WeakMap<Group,TrafficSurface>();
  private readonly orthoDetail=new ReplicaOrthoDetail();
  private readonly tier:Uniform={value:0};
  private readonly wet:Uniform={value:0};
  private turfPhoto?:CanvasTexture;
  private overviewLoader?:()=>Promise<MapRoad[]>;
  private overview?:Promise<MapRoad[]>;
  private roads?:readonly MapRoad[];
  private closed=false;

  constructor(private software=false){}

  get pendingOrthoDetail(){return this.orthoDetail.pending;}
  get attachedOrthoDetail(){return this.orthoDetail.attached;}

  setOverview(load:()=>Promise<MapRoad[]>,scenes:Iterable<Group>,detailManifest?:URL){
    this.overviewLoader=load;
    if(detailManifest)this.orthoDetail.configure(detailManifest);
    for(const scene of scenes)this.applySurfaceMask(scene);
  }

  private applySurfaceMask(scene:Group){
    const surfaces=this.aerial.get(scene),load=this.overviewLoader;
    if(this.software||this.closed||!surfaces?.length)return;
    const navigation=this.navigation.get(scene);
    for(const surface of surfaces){
      if(surface.contactBuilt)continue;
      surface.contactBuilt=true;
      const contact=aerialBuildingContact(scene,surface.bounds);
      if(contact){
        surface.material.replicaContactMask=surface.contact.value=contact;
        surface.contactReady.value=1;
      }
    }
    const apply=(roads:readonly MapRoad[],near:boolean)=>{
      for(const surface of surfaces){
        if(surface.near!==near||surface.built)continue;
        surface.built=true;
        const mask=atlasSurfaceMask(surface.bounds,roads,near,navigation);
        if(!mask)continue;
        surface.material.replicaSurfaceMask=surface.mask.value=mask;
        surface.ready.value=1;
      }
    };
    apply([],true);
    if(!load||!surfaces.some(surface=>!surface.near&&!surface.built))return;
    if(this.roads){apply(this.roads,false);return;}
    this.overview??=load().catch(()=>[]);
    void this.overview.then(roads=>{
      if(this.closed)return;
      this.roads=roads;
      if(!this.software&&scene.parent)apply(roads,false);
    });
  }

  private profile(kind:ReplicaGroundKind):GroundProfile {
    const level=this.software?0:1,profiles=this.profiles[level];
    const cached=profiles.get(kind);
    if(cached)return cached;

    const type=detailKind(kind),textures=this.textures[level];
    let detail=textures.get(type);
    if(!detail){
      detail=makeReplicaGroundDetail(type,this.software?128:256);
      detail.anisotropy=this.software?1:4;
      textures.set(type,detail);
    }
    const profile={software:this.software,detail,photo:this.photo(kind)};
    profiles.set(kind,profile);
    return profile;
  }

  private photo(kind:ReplicaGroundKind):GroundPhoto|undefined {
    if(this.software||typeof document==='undefined'||typeof Image==='undefined')return;
    if(kind==='asphalt'||kind==='concrete'||kind==='curb'){
      // Shared CC0 texture sets and loaders are also used by the legacy map.
      return surfaceMaps(kind==='asphalt'?'asphalt':'concrete',{resolution:512});
    }
    if(kind!=='grass'&&kind!=='terrain')return;
    if(!this.turfPhoto){
      const tile=document.createElement('canvas');
      tile.width=tile.height=2;
      const context=tile.getContext('2d');
      if(!context)return;
      context.fillStyle='#efefef';
      context.fillRect(0,0,2,2);
      this.turfPhoto=new CanvasTexture(tile);
      this.turfPhoto.wrapS=this.turfPhoto.wrapT=RepeatWrapping;
      this.turfPhoto.colorSpace=SRGBColorSpace;
      photographicTile(foliageTiles.lawn,this.turfPhoto);
    }
    return {albedo:this.turfPhoto};
  }

  private buildTrafficFinish(surface:TrafficSurface|undefined){
    if(this.software||!surface?.materials.length||surface.finish)return;
    surface.finish=bakeReplicaTrafficFinish(surface.data.roads);
    if(!surface.finish)return;
    for(const material of surface.materials){
      // The streamer disposes material texture handles with their owning tile.
      (material as MeshStandardMaterial & {replicaTrafficTexture?:DataTexture}).replicaTrafficTexture=surface.finish.texture;
    }
  }

  prepare(scene:Group,lod:'near'|'far',data?:Navigation,tileId?:string){
    const materials=new Set<MeshStandardMaterial>();
    const surfaces:AerialSurface[]=[];
    this.prepared.set(scene,materials);
    this.aerial.set(scene,surfaces);
    if(data)this.navigation.set(scene,data);
    if(lod==='far'){
      scene.traverse(node=>{
        if(!(node instanceof Mesh)||!eligible(node)||replicaGroundKind(node.userData.group??'',node.material.name)!=='terrain'||!node.material.map||materials.has(node.material))return;
        materials.add(node.material);
        const surface=terrainSurface(node,node.material,false);
        if(!surface)return;
        surfaces.push(surface);
        patchFarGround(node.material,()=>this.software,surface);
        if(tileId)this.orthoDetail.attach(tileId,node.material);
      });
      this.applySurfaceMask(scene);
      return;
    }
    const traffic:TrafficSurface|undefined=data?.roads.length?{data,materials:[]}:undefined;
    if(traffic)this.trafficSurfaces.set(scene,traffic);
    const oldGeometries=new Set<BufferGeometry>(),oldMaterials=new Set<Material>();
    const groups=new Map<string,{kind:ReplicaGroundKind;meshes:GroundMesh[]}>();
    const individual:{mesh:GroundMesh;kind:ReplicaGroundKind}[]=[];
    const commercialSlabs=tileId==='0_-1'||tileId==='1_0';
    const center=new Vector3();
    scene.updateMatrixWorld(true);
    scene.traverse(node=>{
      if(!(node instanceof Mesh)||!eligible(node))return;
      const kind=replicaGroundKind(node.userData.group??'',node.material.name);
      if(!kind)return;
      if(!batchable(node,kind)){individual.push({mesh:node,kind});return;}
      node.geometry.computeBoundingSphere();
      center.copy(node.geometry.boundingSphere!.center).applyMatrix4(node.matrixWorld);
      const m=node.material;
      const key=[kind,Math.floor(center.x/384),Math.floor(center.z/384),node.layers.mask,node.renderOrder,node.castShadow,
        node.receiveShadow,m.side,m.shadowSide,m.depthFunc,m.fog,m.toneMapped,m.dithering,m.blending].join('|');
      const group=groups.get(key)??{kind,meshes:[]};
      group.meshes.push(node);
      groups.set(key,group);
    });

    for(const {kind,meshes} of groups.values()){
      if(meshes.length<2){individual.push({mesh:meshes[0],kind});continue;}
      const parts=meshes.map(packedGround);
      const geometry=mergeGeometries(parts);
      for(const part of parts)part.dispose();
      if(!geometry){for(const mesh of meshes)individual.push({mesh,kind});continue;}
      const example=meshes[0],m=example.material;
      const material=new MeshStandardMaterial({
        vertexColors:true,side:m.side,shadowSide:m.shadowSide,depthFunc:m.depthFunc,
        fog:m.fog,toneMapped:m.toneMapped,dithering:m.dithering,blending:m.blending,
      });
      // Independent map handles keep the scenery batcher from replacing these projected materials.
      material.map=this.profile(kind).detail.clone();
      if(kind==='asphalt')traffic?.materials.push(material);
      patchGroundMaterial(material,kind,()=>this.profile(kind),this.tier,this.wet,false,undefined,
        kind==='asphalt'?traffic:undefined,commercialSlabs);
      materials.add(material);
      material.name=`Replica ${kind}`;
      const batch=new Mesh(geometry,material);
      batch.name=`Replica ground · ${kind}`;
      batch.userData.group='paving';
      batch.layers.mask=example.layers.mask;
      batch.renderOrder=example.renderOrder;
      batch.castShadow=example.castShadow;
      batch.receiveShadow=example.receiveShadow||!this.software;
      scene.add(batch);
      for(const mesh of meshes){
        oldGeometries.add(mesh.geometry);
        oldMaterials.add(mesh.material);
        mesh.removeFromParent();
      }
    }
    for(const {mesh,kind} of individual){
      const source=mesh.material;
      const m=source.clone();
      const keepBase=kind==='terrain'||kind==='paint';
      if(!keepBase||!m.map)m.map=this.profile(kind).detail.clone();
      if(!keepBase){m.roughnessMap=null;m.metalnessMap=null;m.normalMap=null;m.aoMap=null;}
      const surface=kind==='terrain'&&source.map?terrainSurface(mesh,m,true):undefined;
      if(surface)surfaces.push(surface);
      if(kind==='asphalt')traffic?.materials.push(m);
      patchGroundMaterial(m,kind,()=>this.profile(kind),this.tier,this.wet,keepBase&&!!source.map,surface,
        kind==='asphalt'?traffic:undefined,commercialSlabs);
      materials.add(m);
      mesh.material=m;
      mesh.receiveShadow ||= !this.software && kind!=='paint';
      oldMaterials.add(source);
    }
    this.buildTrafficFinish(traffic);
    releaseReplaced(scene,oldGeometries,oldMaterials);
    this.applySurfaceMask(scene);
  }

  /** Changes only program selection. The tile owns the same buffers and map handles. */
  setSoftwareProfile(software:boolean,scenes:Iterable<Group>){
    if(this.software===software)return;
    this.software=software;
    this.orthoDetail.use(!software&&this.tier.value>=2);
    for(const scene of scenes){
      const materials=this.prepared.get(scene);
      if(!materials)continue;
      this.buildTrafficFinish(this.trafficSurfaces.get(scene));
      for(const material of materials)material.needsUpdate=true;
      this.applySurfaceMask(scene);
    }
  }

  update(tier:0|1|2|3,wet:number){
    this.tier.value=tier;
    this.orthoDetail.use(!this.software&&tier>=2);
    this.wet.value=clamp01(wet);
  }

  dispose(){
    this.closed=true;
    this.orthoDetail.dispose();
    for(const bank of this.textures){
      for(const texture of bank.values())texture.dispose();
      bank.clear();
    }
    for(const bank of this.profiles)bank.clear();
    this.turfPhoto?.dispose();
    this.turfPhoto=undefined;
  }
}
