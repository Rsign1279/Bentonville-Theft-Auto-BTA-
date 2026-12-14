import {
  BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshStandardMaterial, Vector3,
  type WebGLProgramParametersWithUniforms,
} from 'three';
import type { Door } from './BentonvilleStream';

type Face = { corners: readonly [number, number, number]; area: number; slope: number };
type Edge = { a:number; b:number; inside:number; length:number; count:number };
type Roof = { center:Vector3; area:number; slope:number; seed:number; angle:number; faces:Face[];
  edges:Edge[]; points:Vector3[]; width:number; depth:number; span:number };

export const roofProfileAttribute = 'replicaRoofProfile';
const pieces = new WeakMap<Mesh, Roof[]>();
const frac = (x:number) => x-Math.floor(x);
const hash = (x:number,z:number) => frac(Math.sin(x*12.9898+z*78.233)*43758.5453);

/** Roof faces weld across duplicate UV vertices without changing the loaded mesh or its indices. */
export function describeReplicaRoofs(mesh:Mesh, retain=true):Roof[]{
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

  const profiles=new Float32Array(position.count*4), roofs:Roof[]=[];
  const profilesByPoint=new Map<number,readonly [number,number,number,number]>();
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
    const values=[seed,angle,isLarge?1:0,slope] as const;
    for(const face of island)for(const id of face.corners)profilesByPoint.set(id,values);
    roofs.push({center,area,slope,seed,angle,faces:island,edges,points,width:maxX-minX,depth:maxZ-minZ,span:maxY-minY});
  }
  for(let i=0;i<pointIds.length;i++){
    const values=profilesByPoint.get(pointIds[i]);
    if(values)profiles.set(values,i*4);
  }
  geometry.setAttribute(roofProfileAttribute,new Float32BufferAttribute(profiles,4));
  if(retain)pieces.set(mesh,roofs);
  return roofs;
}

/** World-scale panels and shingle courses blend to a consistent roof tint as they shrink. */
export function finishRoofProgram(shader:WebGLProgramParametersWithUniforms,far:boolean){
  shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
    attribute vec4 replicaRoofProfile;
    varying vec4 vReplicaRoofProfile;
    varying vec3 vReplicaMassingPosition;`)
    .replace('#include <begin_vertex>',`#include <begin_vertex>
    vReplicaRoofProfile = replicaRoofProfile;
    vReplicaMassingPosition = (modelMatrix*vec4(position,1.0)).xyz;`);
  shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
    varying vec4 vReplicaRoofProfile;
    varying vec3 vReplicaMassingPosition;
    float replicaRoofSeam(float coord, float width) {
      float pixel = max(fwidth(coord), .006);
      return (1.0-smoothstep(width,width+pixel,abs(fract(coord)-.5))) * (1.0-smoothstep(.12,.45,pixel));
    }`).replace('#include <color_fragment>',`#include <color_fragment>
    vec3 roofFace = cross(dFdx(vReplicaMassingPosition),dFdy(vReplicaMassingPosition));
    float upward = abs(roofFace.y)*inversesqrt(max(dot(roofFace,roofFace),1e-8));
    float roofMask = smoothstep(.38,.61,upward)*step(.001,vReplicaRoofProfile.x);
    float roofSeed = vReplicaRoofProfile.x;
    float roofAngle = vReplicaRoofProfile.y;
    vec2 roofAxis = vec2(cos(roofAngle),sin(roofAngle));
    vec2 roofPoint = vReplicaMassingPosition.xz;
    vec2 roofMeters = vec2(dot(roofPoint,roofAxis),dot(roofPoint,vec2(-roofAxis.y,roofAxis.x)));
    float membrane = step(.66,vReplicaRoofProfile.z);
    float family = fract(roofSeed*13.17);
    float colorAge = fract(roofSeed*7.17);
    vec3 shingleColor = mix(vec3(.084,.102,.113),vec3(.229,.154,.104),smoothstep(.3,.78,roofSeed));
    shingleColor = mix(shingleColor,vec3(.183,.194,.201),step(.85,family)*.75);
    vec3 membraneColor = mix(vec3(.090,.109,.112),vec3(.54,.526,.481),smoothstep(.12,.88,roofSeed));
    membraneColor = mix(membraneColor,vec3(.252,.301,.305),step(.76,family)*.73);
    float seamCoord = roofMeters.y*mix(3.65,.48,membrane);
    float seamPixel = max(fwidth(seamCoord), .006);
    float course = replicaRoofSeam(seamCoord,.043);
    float joint = replicaRoofSeam(roofMeters.x*2.0 + floor(seamCoord)*.5,.022);
    float rib = replicaRoofSeam(roofMeters.x*1.65,.025);
    float fine = .58*sin(roofMeters.x*4.7+roofMeters.y*1.3)*sin(roofMeters.y*4.9-roofMeters.x*.46);
    fine *= 1.0-smoothstep(.09,.46,seamPixel);
    float roofRunoff = sin(roofMeters.x*.43 + colorAge*7.0) * cos(roofMeters.y*.29) * .043;
    float pattern = mix(course*.17+joint*.07,course*.13+rib*.20*step(.74,family),membrane);
    vec3 roofColor = mix(shingleColor,membraneColor,membrane)*(1.0-pattern+roofRunoff+fine*.053);
    diffuseColor.rgb = mix(diffuseColor.rgb,roofColor,roofMask*${far?'1.0':'.93'});`);
}

type Box = { x:number; y:number; z:number; width:number; height:number; depth:number; angle:number; color:number };
const boxBudget=280;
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
      vertices.push(x+dx*c-dz*s,y+v*height/2,z+dx*s+dz*c);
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
  const eligible=roofs.filter(roof=>roof.area>190&&roof.slope>.99&&roof.span<.8&&roof.edges.length<=55&&
    !doors.some(door=>door.kind==='home'&&Math.abs(door.point[0]-roof.center.x)<roof.width*.66+3&&
      Math.abs(door.point[2]-roof.center.z)<roof.depth*.66+3));
  eligible.sort((a,b)=>Math.min(b.area,2800)+b.seed*390-Math.min(a.area,2800)-a.seed*390);
  for(const roof of eligible.slice(0,24)){
    const {edges,points,seed,faces}=roof;
    const coping=seed<.3?0x444c4e:seed<.6?0x83857b:0xb8b8ac;
    const height=.28+.55*seed;
    // Use the triangle's interior side so the cap follows the footprint without protruding.
    for(const {a,b,inside,length} of edges){
      if(length<.95||boxes.length+2>=boxBudget)continue;
      const p=points[a],q=points[b],r=points[inside];
      const dx=q.x-p.x,dz=q.z-p.z;
      const inverse=1/Math.hypot(dx,dz);
      const side=Math.sign(dx*(r.z-p.z)-dz*(r.x-p.x));
      const x=(p.x+q.x)*.5-dz*inverse*side*.17,z=(p.z+q.z)*.5+dx*inverse*side*.17;
      const angle=Math.atan2(dz,dx),y=(p.y+q.y)*.5;
      boxes.push({x,y:y+height*.49,z,width:length+.10,height,depth:.30,angle,color:coping},
        {x,y:y+height,z,width:length+.20,height:.11,depth:.41,angle,color:seed<.4?0x747871:0xc0c0b4});
    }
    let installed=0;
    for(const face of [...faces].sort((a,b)=>b.area-a.area)){
      if(face.area<10||boxes.length+6>=boxBudget||installed>=(roof.area>650?3:1))break;
      const [a,b,c]=face.corners.map(index=>points[index]);
      const perimeter=a.distanceTo(b)+b.distanceTo(c)+c.distanceTo(a);
      const radius=2*face.area/perimeter;
      if(radius<1.6)continue;
      // The triangle incenter puts all four corners and their support on the roof.
      const position=a.clone().multiplyScalar(b.distanceTo(c)).addScaledVector(b,a.distanceTo(c))
        .addScaledVector(c,a.distanceTo(b)).divideScalar(perimeter);
      const x=position.x,z=position.z,y=position.y,angle=roof.angle;
      const width=Math.min(2.95,radius*1.15),depth=Math.min(1.7,radius*.85);
      boxes.push({x,y:y+.035,z,width:width+.22,height:.07,depth:depth+.30,angle,color:0x303735},
        {x,y:y+.43,z,width,height:.67,depth,angle,color:0x969d97},
        {x,y:y+.80,z,width:width+.08,height:.10,depth:depth+.04,angle,color:0xb3b9b3});
      for(const offset of [-.23,.23]){
        boxes.push({x:x+Math.cos(angle)*offset*width,y:y+.869,z:z+Math.sin(angle)*offset*width,
          width:width*.28,height:.05,depth:depth*.57,angle,color:0x3b4548});
      }
      const utility=seed<.46?0x535a57:0xb6b1a7;
      boxes.push({x:x+Math.cos(angle+Math.PI/2)*depth*.64,y:y+.23,z:z+Math.sin(angle+Math.PI/2)*depth*.64,
        width:width*.56,height:.31,depth:depth*.31,angle,color:utility});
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
