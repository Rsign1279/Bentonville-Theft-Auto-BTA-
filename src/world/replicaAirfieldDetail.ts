import {
  BoxGeometry, Color, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector2, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SolidWorld } from './solidWorld';
import { xnaReserveStands } from '../entities/aircraftIdentity';
import type {ParkedAppearance} from './replicaParkedArtwork';

type Part = {
  x: number; y: number; z: number;
  width: number; height: number; length: number;
  color: number; yaw?: number;
  slope?: number;
  shear?: number;
};
type AirsideBay = { x: number; z: number; width: number; depth: number; height: number; color: number };
// Start/end offsets are fractions of building depth. Heights are fractions of rise.
type RoofSection = readonly [start: number, startRise: number, end: number, endRise: number];
type HangarStyle = {
  roof: readonly [number,number]; ridge: number; accent: number; door: number; doors: 1 | 2;
  rise: number; sections: readonly RoofSection[]; skylightSection: number; skylights: readonly number[];
  sideWindows: readonly (readonly [offset: number, span: number])[];
};

// Coordinates are relative to the middle of the fictional airfield. The
// service buildings sit beyond the aircraft stands and clear of the runway.
export const airsideBuildings: readonly AirsideBay[] = [
  { x:91, z:88, width:67, depth:24, height:7.1, color:0xc8beb0 },
  { x:154, z:68, width:31, depth:25, height:8.3, color:0x9aaca9 },
  { x:194, z:72, width:28, depth:24, height:7.3, color:0xaab5b3 },
  { x:165, z:-83, width:32, depth:22, height:5.5, color:0xb6aca0 },
];

const hangarStyles: readonly HangarStyle[] = [
  // Main maintenance hangar with a raised daylight monitor, then a twin shed.
  {roof:[0x6f8386,0xa6b1af],ridge:0xa7b7b5,accent:0x36565b,door:0x677c7f,doors:1,rise:3.7,
    sections:[[-.5,0,-.14,.40],[-.14,1,.14,1],[.14,.40,.5,0]],skylightSection:1,skylights:[-.25,.21],
    sideWindows:[[-.29,.125],[-.15,.125],[-.01,.125],[.13,.125],[.27,.125]]},
  {roof:[0x9d8c78,0xbaa994],ridge:0xd5c6b0,accent:0x7e5841,door:0x7c7569,doors:2,rise:3.1,
    sections:[[-.5,.14,0,1],[0,.14,.5,1]],skylightSection:1,skylights:[.16],
    sideWindows:[[-.26,.13],[-.11,.13],[.12,.13],[.27,.13]]},
  {roof:[0x8a9080,0x696f60],ridge:0xbcbaa1,accent:0x77483c,door:0x7e8171,doors:1,rise:2.4,
    sections:[[-.5,0,-.13,1],[-.13,1,.5,0]],skylightSection:1,skylights:[-.24,.24],
    sideWindows:[[-.21,.11],[.02,.11],[.25,.11]]},
  // The north apron retains a compact barrel-roof hangar and a larger gable.
  {roof:[0x729197,0x7d9a9f],ridge:0xa7bdb9,accent:0x4c6a6c,door:0x6f8888,doors:1,rise:3.7,
    sections:[[-.5,0,-.37,.52],[-.37,.52,-.20,.86],[-.20,.86,0,1],
      [0,1,.20,.86],[.20,.86,.37,.52],[.37,.52,.5,0]],skylightSection:3,skylights:[-.29,0,.29],
    sideWindows:[[-.23,.22],[.19,.24]]},
  {roof:[0xaaa798,0x7f8580],ridge:0xc3bdac,accent:0x485c5a,door:0x6a7779,doors:2,rise:4.2,
    sections:[[-.5,0,.07,1],[.07,1,.50,0]],skylightSection:0,skylights:[-.26,.21],
    sideWindows:[[-.29,.17],[-.09,.17],[.17,.20]]},
];

const serviceFleet:readonly (readonly [number,number,number,number,number])[]=[
  [43,68,.4,0xe2d8b0,0], [29,68,-.18,0xcc9b43,1], [48,56,1.62,0xe0dfd1,0],
  [73,111,Math.PI/2,0x637980,0], [86,110,Math.PI/2,0xa5564d,0], [107,110,Math.PI/2,0xb6b6a8,0],
  [126,110,Math.PI/2,0x6d8587,0], [145,110,Math.PI/2,0xc4c3ba,0], [170,93,1.56,0xd9a750,1],
  [128,-75,Math.PI*.5,0xe4d7a9,0], [186,-75,Math.PI,0xd9b35c,1],
];

export function xnaServiceVehicles(x:number,y:number,z:number):ParkedAppearance[]{
  return serviceFleet.flatMap(([dx,dz,yaw,color,equipment],index)=>equipment?[]:[
    {id:190_000+index,x:x+dx,y,z:z+dz,yaw,color,model:'Pickup'},
  ]);
}

function apronWeathering(material:MeshStandardMaterial,x:number,z:number){
  material.customProgramCacheKey=()=> 'replica-airfield-service-pavement-v5';
  material.onBeforeCompile=shader=>{
    shader.uniforms.xnaApronOrigin={value:new Vector2(x,z)};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nuniform vec2 xnaApronOrigin;\nvarying vec2 vXnaPavement;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vXnaPavement=(modelMatrix*instanceMatrix*vec4(transformed,1.0)).xz-xnaApronOrigin;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec2 vXnaPavement;
        float xnaGrain(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.1137,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }
        float xnaPavementBox(vec2 p,vec2 center,vec2 halfSize,vec2 pixel){
          vec2 relative=p-center;
          vec2 size=max(vec2(0.0), min(halfSize,relative+pixel)-max(-halfSize,relative-pixel));
          return (size.x*size.y)/(4.0*pixel.x*pixel.y);
        }`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 p=vXnaPavement;
        vec2 footprint=max(vec2(.015),fwidth(p)*.5);
        float pixel=2.0*max(footprint.x,footprint.y);
        float aggregate=mix(.5,xnaGrain(floor(p*5.6)),1.0-smoothstep(.09,.52,pixel));
        vec2 joints=(p+vec2(1.4,3.1))/vec2(6.2,7.5);
        vec2 cell=floor(joints),local=fract(joints);
        float replacement=xnaGrain(cell+13.7);
        vec2 edges=min(local,1.0-local)*vec2(6.2,7.5);
        vec2 seam=max(vec2(0.0),min(vec2(.09),edges+footprint)-max(vec2(-.09),edges-footprint))/(2.0*footprint);
        float grout=max(seam.x,seam.y);
        float northCourt=xnaPavementBox(p,vec2(158.0,-81.4),vec2(52.8,9.6),footprint);
        float southCourt=xnaPavementBox(p,vec2(121.4,62.1),vec2(82.8,10.7),footprint);
        float loadingPad=xnaPavementBox(p,vec2(179.5,37.9),vec2(15.5,10.1),footprint);
        float hardstand=max(max(northCourt,southCourt),loadingPad);
        float drivePatch=xnaPavementBox(p,vec2(149.0,112.0),vec2(39.0,2.2),footprint);
        float patched=step(.85,replacement);
        float trackWest=1.0-smoothstep(.39,1.4,abs(abs(p.x-116.5)-1.6));
        float trackEast=1.0-smoothstep(.37,1.5,abs(abs(p.x-201.0)-1.9));
        float trackNorth=max(trackWest,trackEast)*northCourt;
        float trackSouth=(1.0-smoothstep(.47,1.3,abs(abs(p.y-61.3)-2.2)))*southCourt;
        float abrasion=max(trackNorth,trackSouth)*(.38+.62*xnaGrain(floor(p*vec2(.12,.25))));
        vec2 drip=(local-vec2(.2+.60*replacement,.36))*vec2(1.8,3.1);
        float oil=(1.-smoothstep(.11,.40,length(drip)))*smoothstep(.72,.94,replacement);
        float old=.47+.24*cos(p.x*.119+p.y*.057)+.18*cos(p.x*.081-p.y*.094);
        vec3 asphalt=diffuseColor.rgb*(.90+.18*old+.21*aggregate)*(1.0-oil*.22);
        asphalt=mix(asphalt,asphalt*vec3(.70,.76,.80),drivePatch*.71);
        vec3 slab=mix(vec3(.234,.235,.215),vec3(.319,.307,.269),northCourt);
        slab*= (.93+.105*replacement+.11*old+.06*aggregate)*(1.0-grout*.42);
        slab*=mix(vec3(1.0),vec3(.88,.92,.96),patched*.63);
        diffuseColor.rgb=mix(asphalt,slab*(1.0-abrasion*.21-oil*.23),hardstand);
        vec2 drainDistance=abs(vec2(p.x-159.0,p.y+73.2));
        float grate=(1.0-smoothstep(.055,.055+footprint.y,drainDistance.y)) *
          (1.0-smoothstep(51.0,52.0,drainDistance.x));
        diffuseColor.rgb*=1.0-grate*.29*northCourt;
        // Painted bays, holds and loading hatches share the pavement draw.
        // Derivative-sized edges preserve the lines at flight height.
        float parkingLine=abs(fract((p.x-129.0)/3.0+.5)-.5)*3.0;
        float parking=(1.0-smoothstep(.055,.055+pixel*.60,parkingLine)) *
          step(128.8,p.x)*step(p.x,174.2)*step(114.7,p.y)*step(p.y,118.1);
        float holdLine=abs(abs(p.y+16.0-(p.x+139.0)/11.0)-.37);
        float hold=(1.0-smoothstep(.09,.09+pixel*.61,holdLine))*step(-139.0,p.x)*step(p.x,-128.0);
        float hatch=(p.y-40.0-.625*(p.x-171.0))/2.35;
        float loading=(1.0-smoothstep(.033,.033+pixel*.26,abs(fract(hatch+.5)-.5))) *
          step(171.0,p.x)*step(p.x,179.0)*step(0.0,hatch)*step(hatch,5.1);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.58,.51),parking*.82);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.67,.52,.28),max(hold,loading)*.86);`);
  };
}

function roofSeams(material:MeshStandardMaterial,x:number,level:number,z:number){
  material.customProgramCacheKey=()=> 'replica-airfield-standing-seam-roof-v3';
  material.onBeforeCompile=shader=>{
    shader.uniforms.airfieldMetalOrigin={value:new Vector3(x,level,z)};
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nuniform vec3 airfieldMetalOrigin;\nvarying vec3 vAirfieldMetal;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vAirfieldMetal=(modelMatrix*instanceMatrix*vec4(transformed,1.0)).xyz-airfieldMetalOrigin;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying vec3 vAirfieldMetal;')
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec3 p=vAirfieldMetal;
        if(p.y>7.7 && abs(p.x-91.0)<25.2 && abs(p.z-86.45)<9.3){
          float rib=abs(fract((p.x-91.0)/2.9+.5)-.5)*2.9;
          float pixel=max(.015,fwidth(p.x));
          float seam=(1.0-smoothstep(.042,.14+pixel,rib))*min(1.,.14/pixel);
          float panel=fract(floor((p.x-91.0)/2.9+.5)*.618+7.71);
          float runoff=sin(p.z*.56)*.047+cos(p.z*.18)*.037;
          diffuseColor.rgb*=.94+.11*panel+runoff-seam*.31;
        } else if((p.y>8.45 && abs(p.x-154.0)<16.3 && abs(p.z-68.0)<13.1) ||
          (p.y>7.45 && abs(p.x-194.0)<14.8 && abs(p.z-72.0)<12.6) ||
          (p.y>5.65 && abs(p.x-165.0)<16.8 && abs(p.z+83.0)<11.6) ||
          (p.y>7.32 && ((abs(p.x-116.0)<16.3 && abs(p.z+102.0)<11.6) ||
                        (abs(p.x-202.0)<18.8 && abs(p.z+98.0)<15.1)))) {
          float profile=step(175.0,p.x);
          float spacing=mix(2.8,3.55,profile);
          float cell=(p.x+.8)/spacing;
          float panelTone=fract(floor(cell)*.618+3.3);
          float rib=min(fract(cell),1.0-fract(cell))*spacing;
          float pixel=max(.025,fwidth(p.x));
          float seam=(1.0-smoothstep(.065,.21+pixel*.65,rib))*min(1.0,.30/pixel);
          float runoff=sin(p.z*.68+p.x*.075)*.017+cos(p.z*.32)*.028;
          diffuseColor.rgb*=.88+.19*panelTone-.25*seam+runoff;
        }`);
  };
}

export function buildReplicaAirfieldDetail(solids: SolidWorld, x: number, level: number, z: number,promotedRoadFleet=false) {
  const group = new Group();
  group.name = 'XNA arcade terminal and service aprons';
  const structure: Part[] = [], metal: Part[] = [], windows: Part[] = [], surface: Part[] = [], paint: Part[] = [];
  const roofClosures: Part[] = [];
  const geometry = new BoxGeometry();
  const trim = 0xb5b4a7, charcoal = 0x424b4b, silver = 0x798b8a;
  const place = (parts: Part[], x: number, y: number, z: number,
    width: number, height: number, length: number, color: number, yaw = 0, slope = 0) =>
    parts.push({x,y,z,width,height,length,color,yaw,slope});
  const rotation=new Euler(0,0,0,'YXZ'), matrix=new Matrix4(), dimensions=new Vector3();
  const makeTransform=(part:Part, world=true) => {
    const px=part.x+(world?x:0), py=part.y+(world?level:0), pz=part.z+(world?z:0);
    // A sheared cladding panel follows the slope without a stepped gable or an extra draw.
    if(part.shear!==undefined) return matrix.set(
      part.width,0,0,px, 0,part.height,part.shear,py, 0,0,part.length,pz, 0,0,0,1);
    return matrix.makeRotationFromEuler(rotation.set(part.slope??0,part.yaw??0,0))
      .scale(dimensions.set(part.width,part.height,part.length)).setPosition(px,py,pz);
  };
  const solid = (parts:Part[], px:number, py:number, pz:number, w:number, h:number, d:number, color:number, yaw=0, slope=0) => {
    place(parts,px,py,pz,w,h,d,color,yaw,slope);
    solids.box(makeTransform(parts.at(-1)!));
  };

  // Segment length drives both armature and paint, so turning aprons read as
  // connected paved routes from the ground and from the fixed flyover.
  const run=(parts:Part[], ax:number,az:number,bx:number,bz:number, width:number, y:number, color:number, height=.014) => {
    const dx=bx-ax,dz=bz-az;
    place(parts,(ax+bx)/2,y,(az+bz)/2,width,height,Math.hypot(dx,dz)+.06,color,Math.atan2(dx,dz));
  };

  const hangarShell=(bay:AirsideBay,style:HangarStyle)=>{
    const {x:bx,z:bz,width,depth,height,color}=bay;
    const face=bz+depth*.5, back=bz-depth*.5;
    const reveal=.58, doorZ=face-reveal+.085;
    const portalWidth=width*(style.doors===1?.78:.82);
    const wingWidth=(width-portalWidth)*.5;
    const doorHeight=height*.74, headerHeight=height-doorHeight;
    const mullion=style.doors===2?.76:0;
    const bayWidth=(portalWidth-mullion)/style.doors;
    // Keep the original collision envelope. The facade itself is built in
    // three planes, with closed doors behind their masonry-and-steel reveals.
    place(structure,bx,height*.5,bz-reveal*.5,width,height,depth-reveal,color);
    place(structure,bx,doorHeight+headerHeight*.5,face-reveal*.5,portalWidth,headerHeight,reveal,color);
    for(const side of [-1,1]){
      const jamb=bx+side*portalWidth*.5;
      place(structure,jamb+side*wingWidth*.5,height*.5,face-reveal*.5,wingWidth,height,reveal,color);
      place(metal,jamb+side*.13,doorHeight*.5,face-.07,.29,doorHeight,.40,style.accent);
    }
    if(mullion)place(structure,bx,doorHeight*.5,face-reveal*.5,mullion,doorHeight,reveal,style.accent);
    place(metal,bx,doorHeight+.16,face+.014,portalWidth+.38,.31,.37,style.accent);
    place(metal,bx,.073,face-.22,portalWidth,.146,.46,silver);
    for(let n=0;n<style.doors;n++){
      const doorX=bx+(n-(style.doors-1)*.5)*(bayWidth+mullion);
      place(metal,doorX,doorHeight*.5,doorZ,bayWidth-.20,doorHeight-.19,.17,style.door);
      for(const y of [.34,.63]){
        place(metal,doorX,doorHeight*y,doorZ+.096,bayWidth-.24,.078,.065,style.accent);
      }
      const leaves=style.doors===2?3:5, leafWidth=bayWidth/leaves;
      for(let leaf=0;leaf<leaves;leaf++){
        const px=doorX+(leaf-(leaves-1)*.5)*leafWidth;
        place(windows,px,doorHeight*.83,doorZ+.128,leafWidth*.75,.48,.064,0x4e6870);
        if(leaf>0)place(metal,px-leafWidth*.5,doorHeight*.5,doorZ+.13,.13,doorHeight-.23,.080,charcoal);
      }
    }
    // The west ends read in the flyover. Give each hangar its own sash rhythm
    // and a continuous painted steel spandrel below the glazing.
    for(const side of [-1,1]){
      const px=bx+side*(width*.5+.022);
      const sill=height*.63, sashHeight=Math.min(1.44,height*.19);
      const [first,firstSpan]=style.sideWindows[0], [last,lastSpan]=style.sideWindows.at(-1)!;
      const start=first-firstSpan*.5, end=last+lastSpan*.5;
      place(metal,px,sill+sashHeight*.43,bz+(start+end)*depth*.5,.105,sashHeight+.17,
        (end-start)*depth+.27,style.accent);
      for(const [index,[offset,span]] of style.sideWindows.entries()){
        place(windows,px+side*.068,sill+sashHeight*.53,bz+offset*depth,.063,sashHeight-.21,span*depth,
          index%2===0?0x4f747c:0x618186);
      }
      place(metal,px,height*.49,back+.43,.19,height*.95,.21,style.accent);
    }
    place(metal,bx-width*.29,1.12,back-.056,1.16,2.24,.16,style.door);
  };

  const hangarRoof=(bay:AirsideBay,style:HangarStyle,eave:number)=>{
    const {x:bx,z:bz,width,depth,height,color}=bay;
    const thickness=.28, panelWidth=width+1.28;
    for(const [index,[start,startRise,end,endRise]] of style.sections.entries()){
      const a=eave+startRise*style.rise, b=eave+endRise*style.rise;
      const length=(end-start)*depth, fall=b-a;
      const angle=-Math.atan2(fall,length), span=Math.hypot(length,fall);
      const roofY=(a+b)*.5, pz=bz+(start+end)*depth*.5;
      solid(metal,bx,roofY,pz,panelWidth,thickness,span+.055,style.roof[index%2],0,angle);
      for(const side of [-1,1]){
        const wallHeight=Math.max(a,b)-height+.17;
        const closure={x:bx+side*(width*.5-.13),y:roofY-.055-wallHeight*.5,z:pz,
          width:.26,height:wallHeight,length,color,shear:fall};
        structure.push(closure);
        roofClosures.push(closure);
      }
      if(index===style.skylightSection){
        for(const offset of style.skylights){
          const px=bx+offset*width, glazingWidth=style.doors===2?2.45:1.94;
          place(metal,px,roofY+.20,pz,glazingWidth+.32,.19,span*.73,style.ridge,0,angle);
          place(windows,px,roofY+.322,pz,glazingWidth,.09,span*.67,0x537580,0,angle);
        }
      }
      const previous=style.sections[index-1];
      if(!previous)continue;
      const wallRise=Math.abs(startRise-previous[3])*style.rise;
      if(wallRise===0)continue;
      const stepZ=bz+start*depth;
      const midY=a+(previous[3]-startRise)*style.rise*.5;
      solid(structure,bx,midY,stepZ,width,wallRise,.24,style.accent);
      const front=previous[3]>startRise?1:-1;
      for(const side of [-1,1]){
        place(windows,bx+side*width*.23,midY,stepZ+front*.144,width*.43,wallRise*.69,.07,
          side===-1?0x71939a:0x5f7f87);
      }
    }
    for(const [side,eaveRise] of [[-1,style.sections[0][1]],[1,style.sections.at(-1)![3]]]){
      const edgeHeight=eave+eaveRise*style.rise, face=bz+side*depth*.5;
      const fill=edgeHeight-height;
      if(fill>.32)solid(structure,bx,height+fill*.5,face-side*.10,width,fill,.20,color);
      place(metal,bx,edgeHeight-.135,face+side*.081,panelWidth,.34,.27,style.accent);
    }
  };

  for (const [i, bay] of airsideBuildings.entries()) {
    const {x: bx,z: bz,width,depth,height,color} = bay;
    const roof = height + .32;
    solids.boxAt(x + bx, level + roof * .5, z + bz, width, roof, depth);
    if(i>0){
      const style=hangarStyles[i-1];
      hangarShell(bay,style);
      hangarRoof(bay,style,height+.15);
      continue;
    }
    place(structure,bx,height*.5,bz,width,height,depth,color);
    place(metal,bx,height+.12,bz,width+.40,.24,depth+.40,0x566164);
    for (const sign of [-1,1]) {
      place(metal,bx,height+.36,bz+sign*(depth*.5-.08),width+.48,.30,.24,0xaab3ad);
    }
    for (const offset of [-28,28]) {
      place(metal,bx+offset,roof+.28,bz+1.6,4.3,.46,3.6,0x9c9d8c);
      place(metal,bx+offset,roof+.54,bz+1.6,4.3,.07,3.7,0xaaa99e);
      for (let vent = -1; vent <= 1; vent++)
        place(metal,bx+offset+vent*.64,roof+.59,bz+1.5,.28,.04,2.8,0x52615b);
    }

    const front = bz-depth*.5-.035;
    const rear = bz+depth*.5+.045;
    const bayCount = 10;
    for (let n = 0; n < bayCount; n++) {
      const border = width*.12;
      const span = (width-border*2)/bayCount;
      const px = bx+border + (n+.5)*span - width*.5;
      const windowWidth = span*.91, glazingY = 3.08;
      place(metal,px,glazingY,front,windowWidth+.17,3.85,.11,0x76807a);
      place(windows,px,glazingY,front-.065,windowWidth,3.61,.085,
        n%3===0?0x557b81:0x41636a);
      place(metal,px,3.06,front-.12,windowWidth,.095,.085,0x9ba198);
    }

    {
      const canopy = front-2.7;
      solids.boxAt(x+bx,level+4.63,z+canopy,48,.34,5.1);
      place(metal,bx,4.63,canopy,48,.34,5.1,0x667d77);
      for(let column=-3;column<=3;column++){
        const px=column*7.2+bx;
        solids.boxAt(x+px,level+2.29,z+canopy-2.08,.35,4.58,.35);
        place(structure,px,2.29,canopy-2.08,.35,4.58,.35,0xc2bda8);
      }
      // The terminal hall rises from behind the low eaves. Folded standing-seam
      // roof panels and a north clerestory break the skyline of the service wing.
      const pavilionWidth=49,roofSpan=18.4,roofZ=bz-1.55;
      const rail=(offset:number)=>height+.80+2.66*(1-(offset/(roofSpan*.5))**2);
      solid(structure,bx, height+.78,roofZ,pavilionWidth,1.36,roofSpan-.33,0x9da8a1);
      for(const side of [-1,1]) {
        const edge=roofZ+side*(roofSpan*.5-.16);
        for(let bay=0;bay<11;bay++){
          const px=bx-pavilionWidth*.5+(bay+.5)*pavilionWidth/11;
          place(windows,px,height+.82,edge,pavilionWidth/11-.15,.83,.095,0x557780);
          place(metal,px-pavilionWidth/22,height+.90,edge+side*.07,.115,1.11,.16,0xc4c8ba);
        }
      }
      for(let panel=0;panel<10;panel++){
        const a=(panel/10-.5)*roofSpan,b=((panel+1)/10-.5)*roofSpan;
        const ay=rail(a),by=rail(b),py=(ay+by)*.5,pz=roofZ+(a+b)*.5;
        const slope=-Math.atan2(by-ay,b-a), span=Math.hypot(by-ay,b-a)+.045;
        solid(metal,bx,py,pz,pavilionWidth+.95,.23,span,panel%3===0?0x819093:0x708084,0,slope);
        if(panel===4||panel===5){
          for(const dx of [-16.7,-8.3,0,8.3,16.7]){
            place(metal,bx+dx,py+.222,pz,6.82,.18,span*.75,0xa4adac,0,slope);
            place(windows,bx+dx,py+.33,pz,6.55,.083,span*.63,0x5d7888,0,slope);
          }
        }
      }
      for(const side of [-1,1]){
        place(metal,bx+side*pavilionWidth*.51,height+.50,roofZ+roofSpan*.5-.46,.31,1.68,.36,0x9ea8a0);
      }
      for(let n=0;n<=13;n++){
        const px=bx-29+n*4.45;
        if(n<13){
          place(windows,px+2.22,3.46,rear,4.29,4.37,.13,n%4===1?0x678a8d:0x44666d);
          place(windows,px+2.22,5.89,rear-.018,4.29,.44,.12,n%3===0?0x98b8b1:0x6c9393);
        }
        place(metal,px,3.71,rear+.19,.16,5.21,.39,trim);
      }
      for (const py of [1.22,2.82,5.63,6.14]) place(metal,bx,py,rear+.17,59,.16,.40,0x9ca7a1);
      for(let n=0;n<6;n++){
        const pz=bz-9.7+n*3.83,wx=bx-width*.5-.081;
        place(windows,wx,3.72,pz,.14,4.45,3.66,n%2===0?0x557980:0x688a8a);
        place(metal,wx-.15,3.70,pz+1.85,.34,4.83,.16,trim);
      }
      solid(metal,bx,4.92,rear+3.42,58,.46,6.95,0x889797);
      place(metal,bx,4.69,rear+6.80,58,.37,.27,charcoal);
      for(let n=0;n<8;n++){
        const px=bx-26+n*7.41;
        solid(structure,px,2.30,rear+6.36,.39,4.60,.44,0xb1b0a0);
        place(metal,px,4.53,rear+3.55,.28,.13,6.75,charcoal);
        place(windows,px+3.57,4.65,rear+3.39,2.59,.06,.24,0xd9d6ab);
      }
      for(let n=0;n<7;n++){
        const px=bx-19+n*4.65;
        place(windows,px,height+.91,bz+4.35,4.42,.69,.11,0x6f969c);
        place(metal,px-2.27,height+.91,bz+4.43,.21,.72,.13,silver);
      }
    }
  }

  // Pavement extensions, access and parking markings overlay the existing
  // solid ground patch. The aircraft still use their original taxi apron.
  place(surface,99,.025,62,120,.035,26,0x656964);
  place(surface,161,.025,35,65,.035,39,0x555b59);
  place(surface,136,.025,104,107,.035,17,0x535a56);
  place(surface,203,.025,29,10,.035,109,0x656966);
  // Darker shoulders and pale aggregate distinguish the terminal loop and
  // its short service court from the working apron. These are surface finish
  // only so every parking claim retains the original world-space contact.
  place(surface,128,.045,113.3,131,.016,2.65,0x86877b);
  place(surface,153,.050,116.4,52,.016,3.8,0x646964);
  for(const row of [-1,1]) {
    for(let stall=0;stall<19;stall++) {
      const px=90+stall*5.1;
      place(paint,px,.06,104+row*6.1,.105,.012,4.4,0xd7d0b5);
    }
  }
  for(const end of [-1,1]){
    place(surface,end*168,.037,-39,35,.014,25,0x333735);
    for(let trace=-2;trace<=2;trace++)
      place(surface,end*141,.048,-39+trace*1.46,50+trace*4,.011,.42,0x343935);
  }
  for(const lamp of [77,125,181]){
    solids.boxAt(x+lamp,level+3.9,z+110,.27,7.8,.27);
    place(metal,lamp,3.9,110,.27,7.8,.27,0x647373);
    place(metal,lamp,7.82,109.65,1.35,.23,.55,0x80918c);
  }

  // Connect the runway and the apron with a visibly separate taxilane and
  // looped landside road. Paint and tire marks sit just above the pavement.
  const taxi:readonly (readonly [number,number])[]=[[-132,-24],[-132,-3],[-129,7],[-120,15],[-105,23],[-88,27],[-58,28],[-29,32],[6,37],[32,43],[65,43],[88,43]];
  const publicDrive:readonly (readonly [number,number])[]=[[229,-22],[215,-15],[207,-4],[206,21],[210,62],[209,86],[198,105],[175,113],[145,113],[104,113],[67,112],[53,106],[34,103]];
  const pave=(points:typeof taxi,width:number,y:number,ink:number,stripe:number)=>{
    for(let i=1;i<points.length;i++){
      const [ax,az]=points[i-1],[bx,bz]=points[i];
      run(surface,ax,az,bx,bz,width,y,ink,.020);
      place(surface,ax,y-.001,az,width*.80,.020,width*.80,ink);
      run(paint,ax,az,bx,bz,.16,y+.028,stripe);
    }
  };
  pave(taxi,13,.035,0x555b58,0xd3ab41);
  pave(publicDrive,8,.037,0x494f51,0xdad3a9);
  place(surface,131,.027,30,91,.028,25,0x767b75);
  for(const {x:px,z:pz} of xnaReserveStands){
    run(paint,px,pz+15,px,pz+6,.16,.064,0xd7b55d);
    for(const side of [-1,1])
      run(paint,px+side*8.2,pz-7.1,px+side*8.2,pz+6.6,.095,.065,0xb7b6a1);
  }
  // A short general-aviation hangar row and concrete forecourt sit opposite
  // the commercial terminal, beyond the runway's north clearance.
  place(surface,159,.024,-78,110,.029,30,0x626966);
  const northHangars:AirsideBay[]=[
    {x:116,z:-102,width:31,depth:22,height:7.28,color:0xb3b3a7},
    {x:202,z:-98,width:36,depth:29,height:7.28,color:0xc4c3b5},
  ];
  for(const [index,bay] of northHangars.entries()){
    const {x:px,z:pz,width,depth,height}=bay;
    const style=hangarStyles[3+index];
    solids.boxAt(x+px,level+height*.5,z+pz,width,height,depth);
    hangarShell(bay,style);
    hangarRoof(bay,style,height);
  }
  for(const [gateX,gateZ] of [[97,-73],[136,-73],[174,-69],[218,-68]]){
    const length=gateX===218?9:12;
    place(metal,gateX,1.02,gateZ,.14,2.05,.14,0x687673);
    place(metal,gateX+length,1.02,gateZ,.14,2.05,.14,0x687673);
    run(metal,gateX,gateZ,gateX+length,gateZ,.051,1.95,0x73817c,.051);
  }
  for(const dz of [7,16]){
    run(surface,75,100+dz,171,100+dz,1.2,.053,0xa6a598);
    for(let n=0;n<8;n++)place(paint,65+n*.72,.078,100+dz,.31,.017,3.4,0xeae3cb);
  }
  for(const [i,[px,pz]] of taxi.entries()){
    if(i===0||i===taxi.length-1)continue;
    const next=taxi[i+1],dx=next[0]-px,dz=next[1]-pz,distance=Math.hypot(dx,dz);
    for(const side of [-1,1]){
      const vx=px+side*6.19*dz/distance,vz=pz-side*6.19*dx/distance;
      place(metal,vx,.14,vz,.12,.26,.12,0x465160);
      place(windows,vx,.29,vz,.23,.085,.23,0x517fc2);
    }
  }
  // The east–west strip's 09/27 numbers share the existing paint batch.
  const digitBars:Record<number,readonly number[]>={0:[0,1,2,3,4,5],2:[0,1,6,4,3],7:[0,1,2],9:[0,1,2,3,5,6]};
  const digitSegments=[[0,-1.65,1.80,.23],[.92,-.84,.23,1.48],[.92,.84,.23,1.48],
    [0,1.65,1.80,.23],[-.92,.84,.23,1.48],[-.92,-.84,.23,1.48],[0,0,1.80,.23]];
  for(const direction of [-1,1]){
    const yaw=direction===1?Math.PI*.5:-Math.PI*.5;
    for(const [i,digit] of (direction===1?[2,7]:[0,9]).entries())for(const segment of digitBars[digit]){
      const [u,v,w,d]=digitSegments[segment];
      place(paint,direction*154+Math.sin(yaw)*v*1.8,.075,-39-Math.sin(yaw)*(u+(i-.5)*2.65)*1.8,w*1.8,.018,d*1.8,0xeae6d9,yaw);
    }
  }
  // Light service vehicles and ground support equipment are parked well
  // behind the marked operational area. Their bodies block players and cars.
  for(const [px,pz,yaw,body,equipment] of serviceFleet){
    if(promotedRoadFleet&&!equipment)continue;
    const size=equipment?3.05:4.75,w=equipment?1.55:1.92;
    const local=(parts:Part[], lx:number, y:number,lz:number,width:number,height:number,depth:number,color:number)=>{
      place(parts,px+lx*Math.cos(yaw)+lz*Math.sin(yaw),y,pz-lx*Math.sin(yaw)+lz*Math.cos(yaw),width,height,depth,color,yaw);
    };
    solids.boxAt(x+px,level+.73,z+pz,w,1.42,size,yaw);
    local(structure,0,.72,0,w,.68,size,body);
    local(metal,0,.48,0,w+.026,.18,size+.13,charcoal);
    local(windows,0,1.24,.26,w*.87,.68,equipment?.99:1.88,0x36535a);
    local(structure,0,1.61,.25,w*.85,.18,equipment?1.02:1.86,body);
    local(metal,0,1.14,-size*.26,w*.9,.14,size*.27,0x949488);
    for(const side of [-1,1]){
      for(const end of [-1,1])local(metal,side*w*.47,.35,end*size*.31,.23,.53,.56,0x262b29);
      local(windows,side*w*.34,.76,size*.505,.26,.17,.06,0xe8e3b9);
      local(windows,side*w*.34,.76,-size*.505,.26,.15,.06,0xb65144);
    }
  }
  // Short security fence runs skip the apron and the aircraft movement path.
  for(const [ax,az,bx,bz] of [[75,-72,131,-72],[183,-68,226,-68],[225,73,225,115],[55,118,166,118]]){
    const dx=bx-ax,dz=bz-az,length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz),posts=Math.ceil(length/3.35);
    solids.boxAt(x+(ax+bx)*.5,level+1.13,z+(az+bz)*.5,.105,2.26,length,yaw);
    for(let n=0;n<=posts;n++)place(metal,ax+dx*n/posts,1.16,az+dz*n/posts,.077,2.32,.077,0x656f6e);
    for(const py of [.31,1.20,2.21])run(metal,ax,az,bx,bz,.055,py,0x75817d,.058);
  }

  // Close the gable ends in aircraft collision with one static Rapier mesh.
  const closurePieces=roofClosures.map(part=>geometry.clone().applyMatrix4(makeTransform(part,false)));
  const closureGeometry=mergeGeometries(closurePieces);
  if(closureGeometry){
    solids.terrainGeometry(closureGeometry,matrix.makeTranslation(x,level,z),false);
    closureGeometry.dispose();
  }
  for(const piece of closurePieces)piece.dispose();

  const color = new Color();
  const batch = (label: string, parts: readonly Part[], roughness: number, metalness: number, depth = 0) => {
    if (!parts.length) return;
    // Bias the coplanar markings by fixed depth units. A slope-based bias
    // pulls pavement in front of aircraft at steep flyover angles.
    const material = new MeshStandardMaterial({roughness,metalness,polygonOffset:depth!==0,
      polygonOffsetUnits:depth});
    if(parts===surface) apronWeathering(material,x,z);
    if(parts===metal) roofSeams(material,x,level,z);
    const mesh = new InstancedMesh(geometry,material,parts.length);
    mesh.name = label;
    parts.forEach((part,i)=>{
      mesh.setMatrixAt(i,makeTransform(part));
      mesh.setColorAt(i,color.setHex(part.color));
    });
    mesh.castShadow = parts === structure || parts === metal;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  batch('Airfield cladding',structure,.87,.03);
  batch('Airfield metal and roof equipment',metal,.52,.24);
  batch('Airfield tinted glazing',windows,.28,.30);
  batch('Airfield asphalt and tire wear',surface,.94,.0,-6);
  batch('Airfield threshold markings',paint,.83,.0,-12);
  return group;
}
