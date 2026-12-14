import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Door } from './BentonvilleStream';

type Face = { corners: readonly [number, number, number]; area: number; slope: number };
type Edge = { a:number; b:number; inside:number; length:number; count:number };
type Roof = { center:Vector3; area:number; slope:number; seed:number; angle:number; faces:Face[];
  edges:Edge[]; points:Vector3[]; width:number; depth:number; span:number; finish:RoofFinish };
type RoofFinish = 1|2|3|4|5;
type RoofHint = 'shingles'|'gravel'|'copper'|'reflective';

export const roofProfileAttribute = 'replicaRoofProfile';
export const roofFinishAttribute = 'replicaRoofFinish';
const pieces = new WeakMap<Mesh, Roof[]>();
const frac = (x:number) => x-Math.floor(x);
const hash = (x:number,z:number) => frac(Math.sin(x*12.9898+z*78.233)*43758.5453);

/** Roof faces weld across duplicate UV vertices without changing the loaded mesh or its indices. */
function roofFinish(area:number,slope:number,seed:number,hint?:RoofHint):RoofFinish{
  if(hint==='reflective')return 3;
  if(hint==='gravel')return 4;
  if(hint==='copper')return 5;
  if(hint==='shingles')return 1;
  const pick=frac(seed*17.29);
  if(slope<.94)return pick<.80?1:5;
  if(area<115)return pick<.60?1:pick<.85?5:2;
  return pick<.30?2:pick<.65?3:pick<.90?4:5;
}

export function describeReplicaRoofs(mesh:Mesh, retain=true,hint?:RoofHint):Roof[]{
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

  const profiles=new Float32Array(position.count*4), finishes=new Float32Array(position.count*4), roofs:Roof[]=[];
  const profilesByPoint=new Map<number,readonly [number,number,number,number]>();
  const finishesByPoint=new Map<number,readonly [number,number,number,number]>();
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
    const finish=roofFinish(area,slope,seed,hint);
    const values=[seed,angle,isLarge?1:0,slope] as const;
    const design=[center.x,center.z,finish,hint==='reflective'?1:0] as const;
    for(const face of island)for(const id of face.corners){
      profilesByPoint.set(id,values);
      finishesByPoint.set(id,design);
    }
    roofs.push({center,area,slope,seed,angle,faces:island,edges,points,width:maxX-minX,depth:maxZ-minZ,span:maxY-minY,finish});
  }
  for(let i=0;i<pointIds.length;i++){
    const values=profilesByPoint.get(pointIds[i]);
    if(values)profiles.set(values,i*4);
    const design=finishesByPoint.get(pointIds[i]);
    if(design)finishes.set(design,i*4);
  }
  geometry.setAttribute(roofProfileAttribute,new Float32BufferAttribute(profiles,4));
  geometry.setAttribute(roofFinishAttribute,new Float32BufferAttribute(finishes,4));
  if(retain)pieces.set(mesh,roofs);
  return roofs;
}

/** World-scale panels and shingle courses blend to a consistent roof tint as they shrink. */
export function finishRoofProgram(shader:WebGLProgramParametersWithUniforms,far:boolean){
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
    attribute vec4 replicaRoofProfile;
    attribute vec4 replicaRoofFinish;
    varying vec4 vReplicaRoofProfile;
    varying vec4 vReplicaRoofFinish;
    varying vec3 vReplicaMassingPosition;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    vReplicaRoofProfile = replicaRoofProfile;
    vReplicaRoofFinish = replicaRoofFinish;
    vReplicaMassingPosition = (modelMatrix*vec4(position,1.0)).xyz;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec4 vReplicaRoofProfile;
    varying vec4 vReplicaRoofFinish;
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
        float lap = replicaRoofSeam(roofMeters.y*.89,.038,roofPixel.y*.89);
        float resurfaced = smoothstep(.26,.50,replicaRoofMottle(roofMeters*.15+17.4));
        roofColor *= 1.0-lap*.24+resurfaced*.13+roofWear*.16+roofMark*.23+roofGrain*.09;
      } else if (roofFamily < 3.5) {
        vec3 older = mix(vec3(.286,.302,.298),vec3(.627,.614,.540),colorAge);
        roofColor = mix(older,vec3(.63,.617,.568),vReplicaRoofFinish.w*.64);
        float weld = replicaRoofSeam(roofMeters.y*.39,.015,roofPixel.y*.39);
        float service = smoothstep(.27,.45,replicaRoofMottle(roofMeters*.253+29.3));
        float run = replicaRoofMottle(vec2(roofMeters.x*2.2,roofMeters.y*.18)+roofSeed*33.1);
        roofColor *= 1.0-weld*.18-service*.12+roofWear*.11+roofMark*.16-(run-.5)*.09+roofGrain*.07;
        roofRoughness = .79+roofWear*.12;
      } else if (roofFamily < 4.5) {
        roofColor = mix(vec3(.162,.142,.119),vec3(.355,.319,.242),colorAge);
        float drainage = replicaRoofMottle(roofMeters*.41+31.7)-.5;
        roofColor *= 1.0+roofWear*.17+roofMark*.19+drainage*.15+roofGrain*.40;
        roofRoughness = .96;
      } else {
        vec3 muted = mix(vec3(.064,.115,.116),vec3(.219,.127,.101),colorAge);
        roofColor = mix(muted,vec3(.291,.322,.338),smoothstep(.61,.95,colorAge));
        float panel = roofMeters.y*1.48;
        float rib = replicaRoofSeam(panel,.025,roofPixel.y*1.48);
        float bevel = replicaRoofSeam(panel+.082,.018,roofPixel.y*1.48);
        float drip = replicaRoofSeam(roofMeters.x*.26,.021,roofPixel.x*.26);
        float oilCan = (replicaRoofHash(vec2(floor(panel),0.0))-.5)*(1.0-smoothstep(.11,.45,roofPixel.y*1.48));
        roofColor *= 1.0-rib*.31+bevel*.31-drip*.11+roofWear*.10+roofMark*.12+oilCan*.15;
        roofRoughness = .49+colorAge*.19;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb,roofColor,roofMask*${far?'1.0':'.93'});
    }`).replace('#include <roughnessmap_fragment>',`#include <roughnessmap_fragment>
    roughnessFactor = mix(roughnessFactor,roofRoughness,roofMask);`)
    .replace('#include <metalnessmap_fragment>',`#include <metalnessmap_fragment>
    metalnessFactor = mix(metalnessFactor,step(4.5,roofFamily)*.24,roofMask);`);
}

type Box = { x:number; y:number; z:number; width:number; height:number; depth:number; angle:number; color:number; rise?:number };
const boxBudget=352;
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

/** Roof edges and equipment share one render mesh per detailed tile. They are decorative. */
export function showRoofEquipment(scene:Group, enabled:boolean, roofs:readonly Roof[]=[],doors:readonly Door[]=[]){
  const existing=equipmentGeometry.get(scene);
  if(existing!==undefined){if(existing)existing.visible=enabled;return;}
  if(!enabled)return;
  const boxes:Box[]=[];
  const eligible=roofs.filter(roof=>roof.area>135&&roof.slope>.966&&roof.span<Math.min(2.1,.8+Math.sqrt(roof.area)*.027)&&roof.edges.length<=80&&
    !doors.some(door=>door.kind==='home'&&Math.abs(door.point[0]-roof.center.x)<roof.width*.66+3&&
      Math.abs(door.point[2]-roof.center.z)<roof.depth*.66+3));
  eligible.sort((a,b)=>Math.min(b.area,2800)+b.seed*390-Math.min(a.area,2800)-a.seed*390);
  const rooftopsPerBlock=new Map<string,number>();
  for(const roof of eligible){
    if(boxes.length>=boxBudget-12)break;
    const block=`${Math.floor(roof.center.x/96)}:${Math.floor(roof.center.z/96)}`;
    const prior=rooftopsPerBlock.get(block)??0;
    if(prior>=4)continue;
    rooftopsPerBlock.set(block,prior+1);
    const {edges,points,seed,faces}=roof;
    const coping=roof.finish===3?0x8f8d7b:roof.finish===4?0x706964:0x444c4e;
    const height=.24+.51*seed;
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
      boxes.push({x,y:y+height*.49,z,width:width+.10,height,depth:.30,angle,color:coping,rise},
        {x,y:y+height,z,width:width+.20,height:.11,depth:.41,angle,color:roof.finish===3?0xb8b6a5:0x747871,rise});
    }
    let installed=0;
    for(const face of [...faces].sort((a,b)=>b.area-a.area)){
      if(face.area<10||boxes.length+12>=boxBudget||installed>=(roof.area>450?2:1))break;
      const [a,b,c]=face.corners.map(index=>points[index]);
      const perimeter=a.distanceTo(b)+b.distanceTo(c)+c.distanceTo(a);
      const radius=2*face.area/perimeter;
      if(radius<1.45||face.slope<.996)continue;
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
