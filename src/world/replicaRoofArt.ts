import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Door } from './BentonvilleStream';
import { planReplicaRoofStructures, type RoofBox } from './replicaRoofStructures';

type Face = { corners: readonly [number, number, number]; area: number; slope: number };
type Edge = { a:number; b:number; inside:number; length:number; count:number };
export type ReplicaRoof = { center:Vector3; area:number; slope:number; seed:number; angle:number; faces:Face[];
  edges:Edge[]; points:Vector3[]; width:number; depth:number; span:number; finish:RoofFinish; preserve:boolean; market:boolean;
  group:string };
type Roof = ReplicaRoof;
type RoofFinish = 1|2|3|4|5;
type RoofHint = 'shingles'|'gravel'|'copper'|'reflective'|'market';

export const roofProfileAttribute = 'replicaRoofProfile';
export const roofFinishAttribute = 'replicaRoofFinish';
const roofBoundsAttribute = 'replicaRoofBounds';
const pieces = new WeakMap<Mesh, Roof[]>();
const frac = (x:number) => x-Math.floor(x);
const hash = (x:number,z:number) => frac(Math.sin(x*12.9898+z*78.233)*43758.5453);

/** The surveyed 8th Street workshop has a low hip roof behind the flat garage. */
export function marketWorkshopRoof({center,area,group}:Pick<ReplicaRoof,'center'|'area'|'group'>){
  return group==='new_shells'&&center.x>1395.5&&center.x<1397.0&&center.z>58.1&&center.z<60.2&&
    area>452&&area<457;
}

/** Roof faces weld across duplicate UV vertices without changing the loaded mesh or its indices. */
function roofFinish(area:number,slope:number,seed:number,hint?:RoofHint):RoofFinish{
  if(hint==='reflective'||hint==='market')return 3;
  if(hint==='gravel')return 4;
  if(hint==='copper')return 5;
  if(hint==='shingles')return 1;
  const pick=frac(seed*17.29);
  if(slope<.94)return pick<.80?1:5;
  if(area<115)return pick<.60?1:pick<.85?5:2;
  return pick<.30?2:pick<.65?3:pick<.90?4:5;
}

export function describeReplicaRoofs(mesh:Mesh, retain=true,hint?:RoofHint,facadeGrid=false):Roof[]{
  const known=pieces.get(mesh);
  if(known)return known;
  const {geometry}=mesh, position=geometry.getAttribute('position'), index=geometry.index;
  if(!position)return [];
  const points:Vector3[]=[], pointIds=new Int32Array(position.count), pointMap=new Map<string,number>();
  const working=new Vector3(), edgeAB=new Vector3(), edgeAC=new Vector3(), normal=new Vector3();
  for(let i=0;i<position.count;i++){
    working.fromBufferAttribute(position,i).applyMatrix4(mesh.matrixWorld);
    const key=`${Math.round(working.x*100)}:${Math.round(working.y*100)}:${Math.round(working.z*100)}`;
    let id=pointMap.get(key);
    if(id===undefined){id=points.length;points.push(working.clone());pointMap.set(key,id);}
    pointIds[i]=id;
  }

  const roots=Int32Array.from({length:points.length},(_,i)=>i);
  const root=(id:number)=>{
    while(roots[id]!==id){roots[id]=roots[roots[id]];id=roots[id];}
    return id;
  };
  const faces:Face[]=[];
  for(let i=0;i<(index?.count??position.count)-2;i+=3){
    const a=pointIds[index?.getX(i)??i],b=pointIds[index?.getX(i+1)??i+1],c=pointIds[index?.getX(i+2)??i+2];
    edgeAB.subVectors(points[b],points[a]);
    edgeAC.subVectors(points[c],points[a]);
    normal.crossVectors(edgeAB,edgeAC);
    const magnitude=normal.length(),area=Math.abs(normal.y)*.5;
    if(area<.025||area<magnitude*.22)continue;
    roots[root(b)]=root(a);
    roots[root(c)]=root(a);
    faces.push({corners:normal.y>0?[a,b,c]:[a,c,b],area,slope:Math.abs(normal.y)/magnitude});
  }
  const islands=new Map<number,Face[]>();
  for(const face of faces){
    const key=root(face.corners[0]);
    const island=islands.get(key)??[];
    island.push(face);
    islands.set(key,island);
  }

  const profiles=new Float32Array(position.count*4), finishes=new Float32Array(position.count*4);
  const bounds=new Float32Array(position.count*4), roofs:Roof[]=[];
  const profilesByPoint=new Map<number,readonly [number,number,number,number]>();
  const finishesByPoint=new Map<number,readonly [number,number,number,number]>();
  const boundsByPoint=new Map<number,readonly [number,number,number,number]>();
  for(const island of islands.values()){
    const center=new Vector3(), edgeUses=new Map<string,Edge>();
    let area=0,slope=0;
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity,minZ=Infinity,maxZ=-Infinity;
    for(const {corners:[a,b,c],area:weight,slope:incline} of island){
      area+=weight;
      slope+=incline*weight;
      for(const id of [a,b,c]){
        const point=points[id];
        center.addScaledVector(point,weight/3);
        minX=Math.min(minX,point.x);maxX=Math.max(maxX,point.x);
        minY=Math.min(minY,point.y);maxY=Math.max(maxY,point.y);
        minZ=Math.min(minZ,point.z);maxZ=Math.max(maxZ,point.z);
      }
      for(const [start,end,inside] of [[a,b,c],[b,c,a],[c,a,b]]){
        const key=start<end?`${start}:${end}`:`${end}:${start}`;
        const existing=edgeUses.get(key);
        if(existing)existing.count++;
        else edgeUses.set(key,{a:start,b:end,inside,count:1,length:points[start].distanceTo(points[end])});
      }
    }
    if(area<2)continue;
    center.divideScalar(area);
    slope/=area;
    const edges=[...edgeUses.values()].filter(edge=>edge.count===1).sort((a,b)=>b.length-a.length);
    if(!edges.length)continue;
    const {a,b}=edges[0];
    const angle=Math.atan2(points[b].z-points[a].z,points[b].x-points[a].x);
    const seed=.01+.98*hash(Math.round(center.x*2),Math.round(center.z*2));
    const isLarge=area>150&&slope>.955;
    const group: string=mesh.userData.group??'';
    const workshop=marketWorkshopRoof({center,area,group});
    const finish=workshop?5:roofFinish(area,slope,seed,hint);
    const market=hint==='market';
    const preserve=hint==='reflective'||market;
    const values=[seed,angle,isLarge?1:0,slope] as const;
    const design=[center.x,center.z,finish,workshop?3:market?2:preserve?1:0] as const;
    const cos=Math.cos(angle),sin=Math.sin(angle);
    let left=Infinity,right=-Infinity,front=Infinity,back=-Infinity;
    for(const {a,b} of edges)for(const id of [a,b]){
      const x=points[id].x-center.x,z=points[id].z-center.z;
      const u=x*cos+z*sin,v=z*cos-x*sin;
      left=Math.min(left,u);right=Math.max(right,u);front=Math.min(front,v);back=Math.max(back,v);
    }
    // A simple perimeter is only painted for mostly rectangular roofs.
    // Irregular roofs keep the surveyed edge zone and fitted equipment.
    const outline=area>(right-left)*(back-front)*.79&&slope>.955&&finish!==1&&(!preserve||market)
      ? [left,front,right,back] as const : undefined;
    for(const face of island)for(const id of face.corners){
      profilesByPoint.set(id,values);
      finishesByPoint.set(id,design);
      if(outline)boundsByPoint.set(id,outline);
    }
    roofs.push({center,area,slope,seed,angle,faces:island,edges,points,width:maxX-minX,depth:maxZ-minZ,
      span:maxY-minY,finish,preserve,market,group});
  }
  const columnKey=(point:Vector3)=>Math.round(point.x*100)+':'+Math.round(point.z*100);
  const roofColumns=new Map<string,number>();
  if(facadeGrid)for(const id of profilesByPoint.keys()){
    const key=columnKey(points[id]),previous=roofColumns.get(key);
    if(previous===undefined||points[previous].y<points[id].y)roofColumns.set(key,id);
  }
  for(let i=0;i<pointIds.length;i++){
    const original=pointIds[i];
    const source=facadeGrid&&!profilesByPoint.has(original)?roofColumns.get(columnKey(points[original]))??original:original;
    const values=profilesByPoint.get(source);
    if(values)profiles.set(values,i*4);
    const design=finishesByPoint.get(source);
    if(design)finishes.set(design,i*4);
    const outline=boundsByPoint.get(original);
    if(outline)bounds.set(outline,i*4);
  }
  geometry.setAttribute(roofProfileAttribute,new Float32BufferAttribute(profiles,4));
  geometry.setAttribute(roofFinishAttribute,new Float32BufferAttribute(finishes,4));
  geometry.setAttribute(roofBoundsAttribute,new Float32BufferAttribute(bounds,4));
  if(retain)pieces.set(mesh,roofs);
  return roofs;
}

/** World-scale panels and shingle courses blend to a consistent roof tint as they shrink. */
export function finishRoofProgram(shader:WebGLProgramParametersWithUniforms,far:boolean){
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
    attribute vec4 replicaRoofProfile;
    attribute vec4 replicaRoofFinish;
    attribute vec4 replicaRoofBounds;
    varying vec4 vReplicaRoofProfile;
    varying vec4 vReplicaRoofFinish;
    varying vec4 vReplicaRoofBounds;
    varying vec3 vReplicaMassingPosition;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    vReplicaRoofProfile = replicaRoofProfile;
    vReplicaRoofFinish = replicaRoofFinish;
    vReplicaRoofBounds = replicaRoofBounds;
    vReplicaMassingPosition = (modelMatrix*vec4(position,1.0)).xyz;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec4 vReplicaRoofProfile;
    varying vec4 vReplicaRoofFinish;
    varying vec4 vReplicaRoofBounds;
    varying vec3 vReplicaMassingPosition;
    float replicaRoofSeam(float coord, float width, float footprint) {
      float pixel = max(footprint, .006);
      return (1.0-smoothstep(width,width+pixel,abs(fract(coord)-.5))) * (1.0-smoothstep(.12,.45,pixel));
    }
    float replicaRoofHash(vec2 point) {
      vec3 p = fract(vec3(point.x,point.y,point.x)*.1031);
      p += dot(p,p.yzx+33.33);
      return fract((p.x+p.y)*p.z);
    }
    float replicaRoofMottle(vec2 point) {
      vec2 cell = floor(point), t = fract(point);
      t = t*t*(3.0-2.0*t);
      return mix(mix(replicaRoofHash(cell),replicaRoofHash(cell+vec2(1.0,0.0)),t.x),
        mix(replicaRoofHash(cell+vec2(0.0,1.0)),replicaRoofHash(cell+1.0),t.x),t.y);
    }`).replace('#include <color_fragment>',`#include <color_fragment>
    vec3 roofFace = cross(dFdx(vReplicaMassingPosition),dFdy(vReplicaMassingPosition));
    float upward = abs(roofFace.y)*inversesqrt(max(dot(roofFace,roofFace),1e-8));
    float roofMask = smoothstep(.38,.61,upward)*step(.001,vReplicaRoofProfile.x);
    float roofSeed = vReplicaRoofProfile.x;
    float roofAngle = vReplicaRoofProfile.y;
    vec2 roofAxis = vec2(cos(roofAngle),sin(roofAngle));
    vec2 roofPoint = vReplicaMassingPosition.xz-vReplicaRoofFinish.xy;
    vec2 roofMeters = vec2(dot(roofPoint,roofAxis),dot(roofPoint,vec2(-roofAxis.y,roofAxis.x)));
    vec2 roofPixel = fwidth(roofMeters);
    float roofFamily = vReplicaRoofFinish.z;
    float colorAge = fract(roofSeed*7.17);
    float roofRoughness = .89;
    // Per-roof hue family so neighbouring commercial roofs separate at flight height:
    // warm tan/rust, cool blue-grey, olive-green or neutral.
    float hueKey = fract(roofSeed*13.71+colorAge*3.3);
    vec3 roofTint = hueKey < .26 ? vec3(1.30,1.02,.80) : hueKey < .50 ? vec3(.93,1.01,1.08) :
      hueKey < .70 ? vec3(.93,1.12,.88) : vec3(1.0);
    float roofBay = replicaRoofMottle(vReplicaMassingPosition.xz*.045+roofSeed*7.3);
    if (roofMask > .001) {
      vec3 roofColor;
      float roofWear = replicaRoofMottle(roofMeters*.32+roofSeed*39.0)-.5;
      float roofMark = replicaRoofMottle(roofMeters*.091+roofSeed*113.0)-.5;
      float grainWidth = max(roofPixel.x,roofPixel.y);
      float roofGrain = (replicaRoofHash(floor(roofMeters*18.0))-.5)*(1.0-smoothstep(.018,.095,grainWidth));
      if (roofFamily < 1.5) {
        vec3 charcoal = vec3(.045,.056,.062);
        vec3 cedar = vec3(.189,.093,.050);
        vec3 slate = vec3(.071,.096,.109);
        roofColor = colorAge < .60 ? mix(charcoal,cedar,colorAge/.60) : mix(cedar,slate,(colorAge-.60)/.40);
        float lay = roofMeters.y*4.8;
        float lap = replicaRoofSeam(lay,.052,roofPixel.y*4.8);
        float tab = replicaRoofSeam(roofMeters.x*2.68+floor(lay)*.5,.032,roofPixel.x*2.68);
        float granules = replicaRoofHash(floor(vec2(roofMeters.x*2.68 + floor(lay)*.5,lay)));
        granules = mix(granules,.5,smoothstep(.06,.48,max(roofPixel.y*4.8,roofPixel.x*2.68)));
        roofColor *= 1.0-lap*.25-tab*.11+(granules-.5)*.19+roofWear*.12+roofGrain*.13;
      } else if (roofFamily < 2.5) {
        roofColor = mix(vec3(.038,.042,.041),vec3(.121,.109,.092),colorAge);
        float lap = replicaRoofSeam(roofMeters.y*.89,.069,roofPixel.y*.89);
        float resurfaced = smoothstep(.26,.50,replicaRoofMottle(roofMeters*.15+17.4));
        float lapEnd = replicaRoofSeam(roofMeters.x*.29+.5*mod(floor(roofMeters.y*.89),2.0),.061,roofPixel.x*.29);
        roofColor *= (1.0-lap*.32-lapEnd*.17+resurfaced*.15+roofWear*.13+roofMark*.21+roofGrain*.09)*mix(vec3(1.0),roofTint*1.35,.85);
      } else if (roofFamily < 3.5) {
        vec3 older = mix(vec3(.286,.302,.298),vec3(.627,.614,.540),colorAge);
        roofColor = mix(older,vec3(.63,.617,.568),min(vReplicaRoofFinish.w,1.0)*.64);
        float weld = replicaRoofSeam(roofMeters.y*.39,.015,roofPixel.y*.39);
        float weldShoulder = replicaRoofSeam(roofMeters.y*.39+.034,.037,roofPixel.y*.39);
        float service = smoothstep(.27,.45,replicaRoofMottle(roofMeters*.253+29.3));
        float run = replicaRoofMottle(vec2(roofMeters.x*2.2,roofMeters.y*.18)+roofSeed*33.1);
        roofColor *= (1.0-weld*.20+weldShoulder*.06-service*.15+roofWear*.11+roofMark*.16-(run-.5)*.09+roofGrain*.07)*mix(vec3(1.0),roofTint,.55+.35*roofBay);
        roofRoughness = .79+roofWear*.12;
        if (vReplicaRoofFinish.w > 1.5) {
          float steelCourse = roofMeters.y * .62;
          float standingSeam = replicaRoofSeam(steelCourse,.082,roofPixel.y*.62);
          float raisedLip = replicaRoofSeam(steelCourse+.09,.030,roofPixel.y*.62);
          float runout = replicaRoofMottle(vec2(roofMeters.x*.049,roofMeters.y*.58)+17.43)-.5;
          vec3 coatedSteel = mix(vec3(.48,.528,.533),vec3(.68,.677,.623),
            smoothstep(.18,.84,replicaRoofMottle(vec2(roofMeters.x*.082,roofMeters.y*.046)+63.0)));
          // The roof's long coated-metal runs retain their character at
          // flyover scale, where the individual standing seams fade away.
          vec2 steelBay=vec2(roofMeters.x*.091+mod(floor(roofMeters.y*.118),2.)*.5,roofMeters.y*.118);
          float bayJoint=replicaRoofSeam(steelBay.x,.017,roofPixel.x*.091);
          float bayVariation=replicaRoofHash(floor(steelBay)+roofSeed*29.0)-.5;
          float bayDetail=1.-smoothstep(.16,.46,max(roofPixel.x*.091,roofPixel.y*.118));
          coatedSteel *= 1.0-standingSeam*.42+raisedLip*.16+runout*.23
            +bayVariation*.25*bayDetail-bayJoint*.19;
          roofColor = mix(roofColor,coatedSteel,.95);
          roofRoughness = .64+roofWear*.14;
        }
      } else if (roofFamily < 4.5) {
        roofColor = mix(vec3(.162,.142,.119),vec3(.355,.319,.242),colorAge);
        float drainage = replicaRoofMottle(roofMeters*.41+31.7)-.5;
        roofColor *= (1.0+roofWear*.17+roofMark*.19+drainage*.15+roofGrain*.40)*mix(vec3(1.0),roofTint*vec3(1.1,.95,.85),.75);
        roofRoughness = .96;
      } else {
        vec3 muted = mix(vec3(.064,.115,.116),vec3(.219,.127,.101),colorAge);
        roofColor = mix(muted,vec3(.291,.322,.338),smoothstep(.61,.95,colorAge));
        bool foldedWorkshop = vReplicaRoofFinish.w > 2.5;
        if (foldedWorkshop) roofColor = mix(vec3(.205,.118,.088),vec3(.262,.155,.113),roofBay); // Pass 34: warm matte brown like Main, not teal
        float panel = foldedWorkshop ? roofMeters.x*.91 : roofMeters.y*1.48;
        float panelFootprint = foldedWorkshop ? roofPixel.x*.91 : roofPixel.y*1.48;
        float rib = replicaRoofSeam(panel,foldedWorkshop?.071:.025,panelFootprint);
        float bevel = replicaRoofSeam(panel+.082,.018,panelFootprint);
        float drip = replicaRoofSeam(roofMeters.x*.26,.021,roofPixel.x*.26);
        float oilCan = (replicaRoofHash(vec2(floor(panel),0.0))-.5)*(1.0-smoothstep(.11,.45,roofPixel.y*1.48));
        roofColor *= (1.0-rib*.31+bevel*.31-drip*.11+roofWear*.10+roofMark*.12+oilCan*.15)*mix(vec3(1.0),roofTint,.35);
        roofRoughness = foldedWorkshop ? .90 : .49+colorAge*.19;
      }
      if (vReplicaRoofBounds.z > vReplicaRoofBounds.x) {
        vec2 edge = min(roofMeters-vReplicaRoofBounds.xy,vReplicaRoofBounds.zw-roofMeters);
        float margin = min(edge.x,edge.y);
        float feather = max(.035,min(.50,grainWidth));
        float flashing = 1.0-smoothstep(.16,.30+feather,margin);
        float apron = smoothstep(.20,.33+feather,margin)*(1.0-smoothstep(.62,.85+feather,margin));
        roofColor = mix(roofColor,roofColor*.60+vec3(.120,.124,.116),flashing*.90);
        roofColor *= 1.0-apron*.38;
      }
      // Long drainage runs and resurfaced bays remain visible at flight height.
      if (roofFamily > 1.5 && vReplicaRoofProfile.w > .968 && vReplicaRoofFinish.w < .5) {
        vec2 repairCourse = roofMeters/vec2(6.4+colorAge*4.1,4.2+roofSeed*1.9);
        repairCourse.x += mod(floor(repairCourse.y),2.0)*.5;
        vec2 repairCell = floor(repairCourse);
        vec2 repaired = abs(fract(repairCourse)-.5);
        float seam = max(repaired.x,repaired.y);
        float repair = (1.0-smoothstep(.46,.51,seam)) * step(.69,replicaRoofHash(repairCell+roofSeed*59.0));
        float courses = replicaRoofSeam(repairCourse.y,.031,roofPixel.y/(4.2+roofSeed*1.9));
        vec3 topCoat = mix(roofColor*.70,roofColor*1.20+vec3(.010,.009,.006),step(.48,colorAge));
        roofColor = mix(roofColor,topCoat,repair*.78) * (1.0-courses*.14);
      }
      // Rooftop plant on rectangular flat roofs: skylight banks, solar rows, ponding stains.
      // Bounded to the surveyed interior; thin features fade to their mean tone by pixel size.
      if (roofFamily > 1.5 && roofFamily < 4.5 && vReplicaRoofProfile.w > .955 && vReplicaRoofBounds.z > vReplicaRoofBounds.x) {
        vec2 plantEdge = min(roofMeters-vReplicaRoofBounds.xy,vReplicaRoofBounds.zw-roofMeters);
        float plantInner = smoothstep(1.6,2.6,min(plantEdge.x,plantEdge.y));
        float plantPixel = max(roofPixel.x,roofPixel.y);
        float plantRes = 1.0-smoothstep(.55,1.9,plantPixel);
        vec2 plantCell = roofMeters/vec2(23.0,17.0)+roofSeed*5.0;
        vec2 plantId = floor(plantCell), plantLocal = fract(plantCell);
        float plantKind = replicaRoofHash(plantId+roofSeed*71.0);
        // Solar rows: 70% of the cell, tilted-array bands with a lit and a shaded lip.
        vec2 solarBox = abs(plantLocal-.5)-vec2(.33,.27);
        float solarIn = 1.0-smoothstep(-.02,.01,max(solarBox.x,solarBox.y));
        float solarOn = step(.86,plantKind)*solarIn;
        float row = abs(fract(roofMeters.y*.47+plantId.x*.3)-.5);
        float solarRow = smoothstep(.07,.14,row)*(1.0-smoothstep(.42,.5,row));
        float solarCell = abs(fract(roofMeters.x*.62)-.5);
        vec3 solarFace = mix(vec3(.030,.043,.074),vec3(.062,.088,.135),smoothstep(.1,.5,row));
        solarFace *= 1.0-smoothstep(.47,.5,solarCell)*.35*plantRes;
        solarFace = mix(solarFace,vec3(.036,.052,.085)*1.4,1.0-plantRes);
        roofColor = mix(roofColor,solarFace,solarOn*plantInner*(.55+.4*solarRow+.05));
        // Skylight bank: a few pale glazed lids with dark frames.
        vec2 skyCell = roofMeters/vec2(9.5,7.0)+roofSeed*13.0;
        vec2 skyLocal = fract(skyCell);
        float skyKind = replicaRoofHash(floor(skyCell)+roofSeed*43.0+7.0);
        vec2 skyBox = abs(skyLocal-.5)-vec2(.17,.13);
        float skyIn = 1.0-smoothstep(-.015,.01,max(skyBox.x,skyBox.y));
        float skyFrame = skyIn*smoothstep(-.06,-.02,max(skyBox.x,skyBox.y));
        vec3 skyGlass = mix(vec3(.17,.22,.25),vec3(.36,.44,.48),replicaRoofHash(floor(skyCell)+3.1));
        float skyOn = step(.88,skyKind)*(1.0-solarOn)*plantInner;
        roofColor = mix(roofColor,mix(skyGlass,vec3(.06,.065,.065),skyFrame),skyOn*skyIn*mix(.55,.9,plantRes));
        // Ponding and gutter-run stains darken low bays and streak toward the edges.
        float pond = smoothstep(.62,.78,replicaRoofMottle(roofMeters*.075+roofSeed*91.0));
        float streak = smoothstep(.66,.84,replicaRoofMottle(vec2(roofMeters.x*.9,roofMeters.y*.05)+roofSeed*17.0));
        roofColor *= 1.0-pond*.20*(1.0-solarOn)-streak*.11*(1.0-solarOn);
      }
      diffuseColor.rgb = mix(diffuseColor.rgb,roofColor,roofMask*${far?'1.0':'.93'});
    }
    ${far?`if (upward < .25 && vReplicaRoofProfile.x > .001) {
      vec3 wallDirection = normalize(roofFace);
      vec2 localWall = vReplicaMassingPosition.xz - vReplicaRoofFinish.xy;
      float frontage = abs(wallDirection.x)>abs(wallDirection.z)?localWall.y:localWall.x;
      float blockStyle = vReplicaRoofProfile.x;
      float skin=fract(blockStyle*23.72);
      float ribbons=step(.70,skin);
      float brick=1.0-step(.35,skin);
      float clerestory=step(.35,skin)*(1.0-step(.51,skin));
      float pitch=mix(2.74 + .86*blockStyle,4.12 + blockStyle*.53,clerestory);
      vec2 facadeAxis = vec2(frontage / pitch,vReplicaMassingPosition.y / (3.12 + .48*blockStyle));
      vec2 facadeFootprint = fwidth(facadeAxis);
      vec2 localBay = fract(facadeAxis);
      vec2 bay = abs(localBay-vec2(.5,mix(.48,.61,clerestory)));
      vec2 extent=vec2(mix(mix(.24,.17,brick),.393,ribbons),mix(mix(.251,.175,clerestory),.28,ribbons));
      vec2 window = 1.0-smoothstep(extent-.037,extent+.017+facadeFootprint*.39,bay);
      float pane = window.x * window.y * (1.0-smoothstep(.16,.57,max(facadeFootprint.x,facadeFootprint.y)));
      float tint = replicaRoofHash(floor(facadeAxis)+vec2(blockStyle*89.0,0.0));
      float head = replicaRoofSeam(facadeAxis.y+.29,.040,facadeFootprint.y);
      float engagedPier=replicaRoofSeam(facadeAxis.x/3.0+.5,.022,facadeFootprint.x/3.0);
      float ribbonBand=replicaRoofSeam(facadeAxis.y-.38,.082,facadeFootprint.y);
      vec3 view=normalize(cameraPosition-vReplicaMassingPosition);
      vec3 mirror=reflect(-view,wallDirection);
      float air=smoothstep(-.54,.44,mirror.y);
      vec3 shadedGlass=mix(vec3(.058,.073,.068),vec3(.201,.281,.320),air);
      shadedGlass*=.86+.26*tint;
      vec3 warmBrick = mix(vec3(.209,.121,.082),vec3(.365,.218,.140),blockStyle);
      vec3 cladding = mix(vec3(.279,.258,.222),vec3(.366,.381,.362),skin);
      vec3 walls = mix(cladding,warmBrick,brick*.94);
      float siding = replicaRoofSeam(facadeAxis.y*4.6,.024,facadeFootprint.y*4.6)*clerestory;
      diffuseColor.rgb = mix(diffuseColor.rgb,walls,(.54+brick*.21))*(.94+.12*tint-.12*siding);
      float mullion=replicaRoofSeam(facadeAxis.x,.022,facadeFootprint.x);
      shadedGlass=mix(shadedGlass,vec3(.083,.090,.089),mullion*.54);
      float facadeStrength = 1.0-smoothstep(.20,.64,view.y);
      diffuseColor.rgb = mix(diffuseColor.rgb,shadedGlass,pane*(.66+.26*facadeStrength));
      diffuseColor.rgb = mix(diffuseColor.rgb,diffuseColor.rgb*.61+vec3(.108,.100,.088),engagedPier*.66);
      diffuseColor.rgb *= 1.0-head*(.13+.15*brick)-ribbonBand*ribbons*.15;
    }`:''}`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor,roofRoughness,roofMask);`)
    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
    metalnessFactor = mix(metalnessFactor,step(4.5,roofFamily)*.24,roofMask);`);
}

type Box = RoofBox;
const boxBudget=352;
const structureBudget=360;
const compactStructureBudget=110;
const boxFaces=[
  [0,1,2,3,.68],[4,7,6,5,1],[0,4,5,1,.83],[1,5,6,2,.73],[2,6,7,3,.87],[3,7,4,0,.78],
] as const;

function appendBox(box:Box,vertices:number[],indices:number[],colors:number[],color:Color){
  const {width,height,depth,angle,x,y,z}=box;
  const s=Math.sin(angle),c=Math.cos(angle);
  const coords=[[-1,-1,-1],[1,-1,-1],[1,-1,1],[-1,-1,1],[-1,1,-1],[1,1,-1],[1,1,1],[-1,1,1]];
  for(const [a,b,d,e,tone] of boxFaces){
    const start=vertices.length/3;
    color.setHex(box.color).multiplyScalar(tone);
    for(const corner of [a,b,d,e]){
      const [u,v,w]=coords[corner],dx=u*width/2,dz=w*depth/2;
      vertices.push(x+dx*c-dz*s,y+v*height/2+u*(box.rise??0)/2,z+dx*s+dz*c);
      colors.push(color.r,color.g,color.b);
    }
    indices.push(start,start+1,start+2,start,start+2,start+3);
  }
}

const equipmentGeometry=new WeakMap<Group,Mesh|null>();

function addMarketWorkshopFlashing(boxes:Box[],roof:Roof){
  // Trace the original drip edge so the cap follows the survey's two long hips.
  for(const {a,b,length} of roof.edges){
    const p=roof.points[a],q=roof.points[b];
    if(length<.6||Math.max(p.y,q.y)>46.56)continue;
    boxes.push({x:(p.x+q.x)*.5,y:(p.y+q.y)*.5+.025,z:(p.z+q.z)*.5,
      width:Math.hypot(q.x-p.x,q.z-p.z)+.02,height:.105,depth:.274,angle:Math.atan2(q.z-p.z,q.x-p.x),
      rise:q.y-p.y,color:0xb4b5a6});
  }
  const crown=[...new Set(roof.faces.flatMap(face=>face.corners))]
    .map(index=>roof.points[index]).filter(point=>point.y>47.10).sort((a,b)=>a.z-b.z);
  if(crown.length<2)return;
  const a=crown[0],b=crown[crown.length-1],angle=Math.atan2(b.z-a.z,b.x-a.x);
  const x=(a.x+b.x)*.5,y=(a.y+b.y)*.5,z=(a.z+b.z)*.5,width=Math.hypot(a.x-b.x,a.z-b.z);
  boxes.push({x,y:y+.033,z,width,height:.088,depth:.246,angle,color:0x49686c},
    {x,y:y+.080,z,width:width-.12,height:.052,depth:.091,angle,color:0x8c7b6c});
}

function addMarketGarageServiceWalk(boxes:Box[]){
  // The flat survey at 47.688 m leaves the south-east service walk clear of
  // the baked roof lights. Datum and edges also match the unbaked archive.
  const y=47.6875,x=1418.28,z=33.76,angle=.036;
  boxes.push({x,y:y+.031,z,width:6.7,height:.062,depth:3.28,angle,color:0x555f59},
    {x,y:y+.067,z:z+1.09,width:6.40,height:.035,depth:.75,angle,color:0xa19f8d},
    {x,y:y+.273,z,width:2.90,height:.43,depth:1.54,angle,color:0x969b91},
    {x,y:y+.498,z,width:3.04,height:.073,depth:1.64,angle,color:0xb0b8aa});
  for(const offset of [-.84,.84]){
    boxes.push({x:x+offset,y:y+.54,z,width:1.03,height:.039,depth:.88,angle,color:0x4c5c5d});
    for(const front of [-.27,0,.27])boxes.push({x:x+offset,y:y+.565,z:z+front,
      width:.89,height:.018,depth:.043,angle,color:0x9ea49c});
  }
}

/** Roof edges and equipment share one render mesh per detailed tile. They are decorative. */
export function showRoofEquipment(scene:Group, enabled:boolean, roofs:readonly Roof[]=[],doors:readonly Door[]=[]){
  const existing=equipmentGeometry.get(scene);
  if(existing!==undefined){if(existing)existing.visible=enabled;return;}
  if(!enabled)return;
  const boxes:Box[]=[];
  for(const roof of roofs)if(marketWorkshopRoof(roof))addMarketWorkshopFlashing(boxes,roof);
  if(doors.some(({key})=>key==='w912506767'))addMarketGarageServiceWalk(boxes);
  const structures:Box[]=[];
  const detailedRoofs=new Set<Roof>();
  const occupiedBlocks=new Map<string,number>();
  const buildingPriority=(roof:Roof)=>{
    const {x,z}=roof.center;
    const downtown=Math.max(0,1-Math.hypot(x-563,z+933)/260);
    const market=Math.max(0,1-Math.hypot(x-1395,z+125)/280);
    return Math.log2(roof.area)+Math.max(downtown,market)*5+roof.seed*.6;
  };
  const nearHome=(roof:Roof)=>doors.some(door=>door.kind==='home'&&
    Math.abs(door.point[0]-roof.center.x)<roof.width*.66+3&&
    Math.abs(door.point[2]-roof.center.z)<roof.depth*.66+3);
  const structured=roofs.filter(roof=>roof.market||!roof.preserve&&roof.area>=130&&
    (roof.group==='buildings'||roof.group==='infill')&&!nearHome(roof));
  structured.sort((a,b)=>Number(b.market)-Number(a.market)||buildingPriority(b)-buildingPriority(a));
  for(const roof of structured){
    if(structures.length>=structureBudget-12)break;
    const {x,z}=roof.center,key=Math.floor(x/72)+':'+Math.floor(z/72);
    const occupied=occupiedBlocks.get(key)??0;
    if(occupied>=3)continue;
    const fitting=planReplicaRoofStructures(roof);
    if(fitting.length&&structures.length+fitting.length<=structureBudget){
      structures.push(...fitting);
      detailedRoofs.add(roof);
      occupiedBlocks.set(key,occupied+1);
    }
  }
  const compact:Box[]=[];
  const compactBlocks=new Set<string>();
  const smaller=roofs.filter(roof=>!detailedRoofs.has(roof)&&!roof.preserve&&roof.area>=105&&
    (roof.group==='buildings'||roof.group==='infill')&&!nearHome(roof));
  smaller.sort((a,b)=>buildingPriority(b)-buildingPriority(a));
  for(const roof of smaller){
    if(compact.length>=compactStructureBudget-3)break;
    const {x,z}=roof.center,key=Math.floor(x/60)+':'+Math.floor(z/60);
    if(compactBlocks.has(key))continue;
    const fitting=planReplicaRoofStructures(roof,true);
    if(fitting.length){
      compact.push(...fitting);
      compactBlocks.add(key);
    }
  }
  // The market's scan has a few large level facets among many narrow ones.
  // An inscribed circle on a single facet keeps each whole service unit above
  // solid roof, away from the adjacent skylights and survey seams.
  let marketUnits=0;
  for(const roof of roofs.filter(roof=>roof.market)){
    for(const face of roof.faces){
      if(face.slope<.996||marketUnits>=4)continue;
      const [a,b,c]=face.corners.map(index=>roof.points[index]);
      const bc=b.distanceTo(c),ca=c.distanceTo(a),ab=a.distanceTo(b),perimeter=bc+ca+ab;
      const radius=2*face.area/perimeter;
      if(radius<1.25)continue;
      const center=a.clone().multiplyScalar(bc).addScaledVector(b,ca).addScaledVector(c,ab).divideScalar(perimeter);
      const {angle}=roof;
      for(const along of radius>4?[-2.65,0,2.65]:[0]){
        const x=center.x+Math.cos(angle)*along,z=center.z+Math.sin(angle)*along,y=center.y;
        const width=radius>4?2.30:1.49,depth=radius>4?1.82:1.24;
        boxes.push({x,y:y+.10,z,width:width+.20,height:.20,depth:depth+.22,angle,color:0x505b59},
          {x,y:y+.51,z,width,height:.76,depth,angle,color:0x8b9591},
          {x,y:y+.93,z,width:width+.07,height:.12,depth:depth+.07,angle,color:0xb4bbb2});
        for(const offset of [-.23,.23]){
          boxes.push({x:x+Math.cos(angle)*width*offset,z:z+Math.sin(angle)*width*offset,
            y:y+1.009,width:width*.31,height:.051,depth:depth*.59,angle,color:0x39484c});
        }
        if(++marketUnits>=4)break;
      }
    }
  }
  const eligible=roofs.filter(roof=>!roof.market&&roof.area>125&&roof.slope>.952&&roof.span<Math.min(2.65,1.12+Math.sqrt(roof.area)*.036)&&roof.edges.length<=80&&!nearHome(roof));
  eligible.sort((a,b)=>Math.min(b.area,2800)+b.seed*390-Math.min(a.area,2800)-a.seed*390);
  const rooftopsPerBlock=new Map<string,number>();
  for(const roof of eligible){
    if(boxes.length>=boxBudget-12)break;
    const block=`${Math.floor(roof.center.x/96)}:${Math.floor(roof.center.z/96)}`;
    const prior=rooftopsPerBlock.get(block)??0;
    if(prior>=4)continue;
    rooftopsPerBlock.set(block,prior+1);
    const {edges,points,seed,faces}=roof;
    const identity=frac(seed*17.51);
    const coping=roof.preserve?0x8f8d7b:identity<.26?0x987364:identity<.58?0x575b5b:identity<.78?0xa2977f:0x64797d;
    const metalCap=roof.preserve?0xc6c4b3:identity<.26?0xb8a188:identity<.58?0x848f91:identity<.78?0xb8ad94:0x9cadad;
    const height=roof.preserve?.30+.59*seed:identity<.26?.85+.15*seed:identity<.58?.40+.39*seed:.58+.31*seed;
    // Use the triangle's interior side so the cap follows the footprint without protruding.
    for(const {a,b,inside,length} of edges){
      if(length<.95||boxes.length+2>=boxBudget)continue;
      const p=points[a],q=points[b],r=points[inside];
      const dx=q.x-p.x,dz=q.z-p.z;
      const width=Math.hypot(dx,dz),rise=q.y-p.y;
      if(width<.95||Math.abs(rise)/width>.18)continue;
      const inverse=1/width;
      const side=Math.sign(dx*(r.z-p.z)-dz*(r.x-p.x));
      const x=(p.x+q.x)*.5-dz*inverse*side*.17,z=(p.z+q.z)*.5+dx*inverse*side*.17;
      const angle=Math.atan2(dz,dx),y=(p.y+q.y)*.5;
      const masonry=identity<.26&&!roof.preserve;
      boxes.push({x,y:y+height*.46,z,width:width+.04,height:height*.94,depth:masonry?.35:.26,angle,color:coping,rise},
        {x,y:y+height,z,width:width+.10,height:masonry?.18:.10,depth:masonry?.48:.36,angle,color:metalCap,rise});
      if(masonry&&width>6&&boxes.length<boxBudget-3){
        boxes.push({x,y:y+height*.63,z,width:width+.065,height:.112,depth:.40,angle,color:metalCap,rise});
      }
    }
    let installed=0;
    for(const face of [...faces].sort((a,b)=>b.area-a.area)){
      const units=roof.area>940 ? 3:roof.area>450 ? 2:1;
      if(face.area<10||boxes.length+12>=boxBudget||installed>=units)break;
      const [a,b,c]=face.corners.map(index=>points[index]);
      const perimeter=a.distanceTo(b)+b.distanceTo(c)+c.distanceTo(a);
      const radius=2*face.area/perimeter;
      if(radius<1.45||face.slope<.986)continue;
      // The triangle incenter puts all four corners and their support on the roof.
      const position=a.clone().multiplyScalar(b.distanceTo(c)).addScaledVector(b,a.distanceTo(c))
        .addScaledVector(c,a.distanceTo(b)).divideScalar(perimeter);
      const x=position.x,z=position.z,y=position.y,angle=roof.angle;
      const at=(along:number,across:number)=>({
        x:x+Math.cos(angle)*along-Math.sin(angle)*across,
        z:z+Math.sin(angle)*along+Math.cos(angle)*across,
      });
      const width=Math.min(3.45,radius*1.2),depth=Math.min(1.95,radius*.92);
      boxes.push({x,y:y+.031,z,width:width+.24,height:.062,depth:depth+.24,angle,color:0x383e3c});
      const style=frac(seed*9.11+installed*.37);
      if(style>.82){
        // A dark shaft through an insulated curb, with separate glazing and mullions.
        boxes.push({x,y:y+.19,z,width,height:.27,depth,angle,color:0xb5afa1},
          {x,y:y+.36,z,width:width*.93,height:.10,depth:depth*.89,angle,color:0x35525d});
        for(const offset of [-.31,0,.31])boxes.push({...at(width*offset,0),y:y+.42,
          width:.077,height:.06,depth:depth*.91,angle,color:0xbbb9b0});
      }else if(style<.24){
        for(const offset of [-.24,.24]){
          boxes.push({...at(width*offset,0),y:y+.28,width:width*.38,height:.44,depth:depth*.63,angle,color:0x828a87},
            {...at(width*offset,0),y:y+.52,width:width*.43,height:.064,depth:depth*.71,angle,color:0xa9ad9f});
          for(const slat of [-.21,0,.21])boxes.push({...at(width*offset,depth*slat),y:y+.56,
            width:width*.32,height:.024,depth:.043,angle,color:0x454e4e});
        }
      }else if(style<.51&&!roof.preserve){
        // Low solar racks have actual support feet, sloped glazing, frame and
        // visible bands between panels. The incenter keeps the rack on the pad.
        for(const offset of [-.33,.33]){
          const barHeight=offset<0?.18:.36;
          boxes.push({...at(width*offset,0),y:y+barHeight*.5+.05,
            width:.10,height:barHeight,depth:depth*.83,angle,color:0x879695});
        }
        const tilt=.27;
        boxes.push({x,y:y+.355,z,width,height:.069,depth,angle,color:0x9ea8a2,rise:tilt},
          {x,y:y+.399,z,width:width-.12,height:.016,depth:depth-.11,angle,color:0x23404e,rise:tilt});
        for(const stripe of [-.31,0,.31]){
          boxes.push({...at(0,depth*stripe),y:y+.410,
            width:width*.92,height:.013,depth:.024,angle,color:0x758d90,rise:tilt*.92});
        }
        for(const seam of [-.25,.25]){
          boxes.push({...at(width*seam,0),y:y+.411+tilt*seam,
            width:.023,height:.015,depth:depth*.93,angle,color:0x638490});
        }
      }else{
        boxes.push({x,y:y+.435,z,width,height:.65,depth,angle,color:style<.5?0x888e8b:0x98998f},
          {x,y:y+.80,z,width:width+.08,height:.10,depth:depth+.04,angle,color:0xb3b9b3});
        for(const offset of [-.245,.245]){
          boxes.push({...at(width*offset,0),y:y+.859,width:width*.33,height:.045,depth:depth*.59,angle,color:0x3b4548});
          for(const slat of [-.18,.18])boxes.push({...at(width*offset,depth*slat),y:y+.885,
            width:width*.29,height:.022,depth:.045,angle,color:0x878d89});
        }
        boxes.push({...at(0,depth*.47),y:y+.205,width:width*.51,height:.29,depth:depth*.26,angle,color:0x6d7471});
      }
      installed++;
    }
    if(boxes.length>=boxBudget-6)break;
  }
  boxes.push(...structures,...compact);
  if(!boxes.length){equipmentGeometry.set(scene,null);return;}
  const vertices:number[]=[], indices:number[]=[], colors:number[]=[], color=new Color();
  for(const box of boxes)appendBox(box,vertices,indices,colors,color);
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setIndex(indices);
  geometry.applyMatrix4(scene.matrixWorld.clone().invert());
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const mesh=new Mesh(geometry,new MeshStandardMaterial({roughness:.84,vertexColors:true}));
  mesh.name='Replica roof parapets and mechanical equipment';
  mesh.castShadow=mesh.receiveShadow=true;
  scene.add(mesh);
  equipmentGeometry.set(scene,mesh);
}
