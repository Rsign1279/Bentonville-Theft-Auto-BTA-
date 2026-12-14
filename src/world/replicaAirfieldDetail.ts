import {
  BoxGeometry, Color, Euler, Group, InstancedMesh, Matrix4, MeshStandardMaterial, Vector3,
} from 'three';
import type { SolidWorld } from './solidWorld';
import { reserveStands } from './replicaAirfieldParked';

type Part = {
  x: number; y: number; z: number;
  width: number; height: number; length: number;
  color: number; yaw?: number;
  slope?: number;
};
type AirsideBay = { x: number; z: number; width: number; depth: number; height: number; color: number };

// Coordinates are relative to the middle of the fictional airfield. The
// service buildings sit beyond the aircraft stands and clear of the runway.
export const airsideBuildings: readonly AirsideBay[] = [
  { x:91, z:88, width:67, depth:24, height:7.1, color:0xc8beb0 },
  { x:154, z:68, width:31, depth:25, height:8.3, color:0x9aaca9 },
  { x:194, z:72, width:28, depth:24, height:7.3, color:0xaab5b3 },
  { x:165, z:-83, width:32, depth:22, height:5.5, color:0xb6aca0 },
];

function apronWeathering(material:MeshStandardMaterial){
  material.customProgramCacheKey=()=> 'replica-airfield-service-pavement-v2';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nvarying vec2 vXnaPavement;')
      .replace('#include <project_vertex>',`#include <project_vertex>
        vXnaPavement=(modelMatrix*instanceMatrix*vec4(transformed,1.0)).xz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        varying vec2 vXnaPavement;
        float xnaGrain(vec2 p){
          vec3 q=fract(p.xyx*vec3(.1031,.1137,.0973));
          q+=dot(q,q.yzx+33.33);
          return fract((q.x+q.y)*q.z);
        }`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        vec2 p=vXnaPavement;
        float pixel=max(fwidth(p.x),fwidth(p.y));
        float aggregate=mix(.5,xnaGrain(floor(p*6.0)),1.0-smoothstep(.09,.44,pixel));
        vec2 cell=floor(p/vec2(6.8,9.6));
        vec2 center=vec2(xnaGrain(cell),xnaGrain(cell.yx+31.0))*.42+.29;
        vec2 stain=(fract(p/vec2(6.8,9.6))-center)*vec2(1.8,3.1);
        float oil=(1.0-smoothstep(.13,.51,length(stain)))*smoothstep(.36,.94,xnaGrain(cell+13.0));
        float old=.5+.27*cos(p.x*.119+p.y*.057)+.18*cos(p.x*.081-p.y*.094);
        diffuseColor.rgb*= (.80+.22*old+.17*aggregate)*(1.0-oil*.33);`);
  };
}

export function buildReplicaAirfieldDetail(solids: SolidWorld, x: number, level: number, z: number) {
  const group = new Group();
  group.name = 'XNA arcade terminal and service aprons';
  const structure: Part[] = [], metal: Part[] = [], windows: Part[] = [], surface: Part[] = [], paint: Part[] = [];
  const trim = 0xb5b4a7, charcoal = 0x424b4b, silver = 0x798b8a;
  const place = (parts: Part[], x: number, y: number, z: number,
    width: number, height: number, length: number, color: number, yaw = 0, slope = 0) =>
    parts.push({x,y,z,width,height,length,color,yaw,slope});
  const rotation=new Euler(0,0,0,'YXZ'), matrix=new Matrix4(), dimensions=new Vector3();
  const makeTransform=(part:Part) => matrix.makeRotationFromEuler(rotation.set(part.slope??0,part.yaw??0,0))
    .scale(dimensions.set(part.width,part.height,part.length)).setPosition(x+part.x,level+part.y,z+part.z);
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

  for (const [i, bay] of airsideBuildings.entries()) {
    const {x: bx,z: bz,width,depth,height,color} = bay;
    const roof = height + .32;
    solids.boxAt(x + bx, level + roof * .5, z + bz, width, roof, depth);
    place(structure,bx,height*.5,bz,width,height,depth,color);
    place(metal,bx,height+.12,bz,width+.40,.24,depth+.40,0x566164);
    for (const sign of [-1,1]) {
      place(metal,bx,height+.36,bz+sign*(depth*.5-.08),width+.48,.30,.24,0xaab3ad);
    }
    for (let panel = 0; panel < 3; panel++) {
      const offset = (panel-1) * width * .24;
      place(metal,bx+offset,roof+.28,bz+1.6,width*.14,.46,3.6,0x9c9d8c);
      place(metal,bx+offset,roof+.54,bz+1.6,width*.14,.07,3.7,0xaaa99e);
      for (let vent = -1; vent <= 1; vent++)
        place(metal,bx+offset+vent*.64,roof+.59,bz+1.5,.28,.04,2.8,0x52615b);
    }

    const front = bz-depth*.5-.035;
    const rear = bz+depth*.5+.045;
    const bayCount = i === 0 ? 10 : 4;
    for (let n = 0; n < bayCount; n++) {
      const border = width*.12;
      const span = (width-border*2)/bayCount;
      const px = bx+border + (n+.5)*span - width*.5;
      const windowWidth = i === 0 ? span*.91 : span*.79;
      const glazingY = i === 0 ? 3.08 : 4.72;
      place(metal,px,glazingY,front,windowWidth+.17,i===0?3.85:1.53,.11,0x76807a);
      place(windows,px,glazingY,front-.065,windowWidth,i===0?3.61:1.31,.085,
        n%3===0?0x557b81:0x41636a);
      if(i===0)place(metal,px,3.06,front-.12,windowWidth,.095,.085,0x9ba198);
    }

    if(i===0) {
      const canopy = front-2.7;
      solids.boxAt(x+bx,level+4.63,z+canopy,48,.34,5.1);
      place(metal,bx,4.63,canopy,48,.34,5.1,0x667d77);
      for(let column=-3;column<=3;column++){
        const px=column*7.2+bx;
        solids.boxAt(x+px,level+2.29,z+canopy-2.08,.35,4.58,.35);
        place(structure,px,2.29,canopy-2.08,.35,4.58,.35,0xc2bda8);
      }
      // The landside terminal is glazed to the parking apron, with a raised
      // clerestory and a long layered canopy visible from the southwest.
      solid(structure,bx-5,height+.86,bz-1,width*.54,1.36,depth*.44,0x919b94);
      solid(metal,bx-5,height+1.64,bz-1,width*.57,.22,depth*.50,0xa5a8a0);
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
    } else {
      place(metal,bx,2.02,front-.10,width*.64,3.85,.12,0x7c8b89);
      for(let slat=1;slat<=7;slat++)
        place(metal,bx,.47+slat*.46,front-.17,width*.64,.045,.035,0xaeb5ad);
      // Deep ribbed roof skins and a recessed hangar door with a visible head beam.
      const ridgeHeight=i===2?1.24:1.58;
      for(const sign of [-1,1]){
        const angle=sign*Math.atan(ridgeHeight/(depth*.5));
        const span=Math.hypot(depth*.5+.34,ridgeHeight);
        const pz=bz+sign*(depth*.25+.03),py=roof+ridgeHeight*.5;
        solid(metal,bx,py,pz,width+.55,.25,span,i===1?0x687a7e:0xa0a6a3,0,angle);
        for(let rib=0;rib<9;rib++)
          place(metal,bx-width*.46+rib*width*.115,py+.14,pz,.076,.06,span-.16,0xc1c4b9,0,angle);
      }
      place(metal,bx,roof+ridgeHeight+.13,bz,width+.47,.13,.26,charcoal);
      place(structure,bx,3.31,rear,width*.81,5.91,.20,charcoal);
      place(metal,bx,3.41,rear+.12,width*.75,5.64,.14,i===1?0x7d9498:0x929789);
      for(let n=0;n<7;n++){
        const px=bx+width*.76*(n-3)/7;
        place(metal,px,3.41,rear+.217,.095,5.56,.07,0x596668);
        place(windows,px,5.18,rear+.22,width*.091,.65,.06,0x4c747d);
      }
      for(let n=0;n<8;n++)
        place(metal,bx,.99+n*.676,rear+.23,width*.75,.05,.056,0xaeb6ad);
      place(structure,bx,6.37,rear+.23,width*.83,.47,.42,trim);
    }
  }

  // Pavement extensions, access and parking markings overlay the existing
  // solid ground patch. The aircraft still use their original taxi apron.
  place(surface,99,.025,62,120,.035,26,0x656964);
  place(surface,161,.025,35,65,.035,39,0x555b59);
  place(surface,136,.025,104,107,.035,17,0x535a56);
  place(surface,203,.025,29,10,.035,109,0x656966);
  for(const row of [-1,1]) {
    for(let stall=0;stall<19;stall++) {
      const px=90+stall*5.1;
      place(paint,px,.06,104+row*6.1,.105,.012,4.4,0xd7d0b5);
    }
  }
  for(const end of [-1,1]){
    for(let band=-3;band<=3;band++)
      place(paint,end*185,.06,-39+band*3.25,8.2,.012,.67,0xdfdac6);
    place(surface,end*168,.037,-39,35,.014,25,0x333735);
    for(let trace=-2;trace<=2;trace++)
      place(surface,end*141,.048,-39+trace*1.46,50+trace*4,.011,.42,0x343935);
  }
  for(let n=0;n<21;n++){
    const px=200-n*8.3;
    place(paint,px,.066,11+Math.sin(n*.20)*4.9,5,.012,.145,0xc6a55d,Math.cos(n*.20)*.13);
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
  for(const {x:px,z:pz,scale,yaw} of reserveStands){
    const wing=4.95*scale;
    solids.boxAt(x+px,level+.94*scale,z+pz,1.1*scale,1.21*scale,8.3*scale,yaw);
    solids.boxAt(x+px,level+.79*scale,z+pz,wing*2,.31*scale,1.8*scale,yaw);
    run(paint,px,pz+15,px,pz+6,.16,.064,0xd7b55d);
    for(const side of [-1,1])
      run(paint,px+side*8.2,pz-7.1,px+side*8.2,pz+6.6,.095,.065,0xb7b6a1);
  }
  // A short general-aviation hangar row and concrete forecourt sit opposite
  // the commercial terminal, beyond the runway's north clearance.
  place(surface,159,.024,-78,110,.029,30,0x626966);
  for(const [px,pz,width,depth,wall,roof] of [
    [116,-102,31,22,0xb4b3a5,0x859496],
    [202,-98,36,29,0xc3c4b9,0x81918e],
  ]){
    solid(structure,px,3.64,pz,width,7.28,depth,wall);
    const roofSlope=Math.atan(1.65/(depth*.5)),span=Math.hypot(depth*.5,1.65);
    for(const side of [-1,1]){
      solid(metal,px,8.10,pz+side*depth*.25,width+.85,.20,span+.32,roof,0,side*roofSlope);
      place(metal,px,7.3,pz+side*(depth*.5+.12),width+.42,.17,.21,trim);
    }
    const doorZ=pz+depth*.5+.04;
    place(metal,px,3.60,doorZ,width*.73,5.51,.24,charcoal);
    place(metal,px,3.61,doorZ+.14,width*.68,5.27,.075,0x84999a);
    for(let slat=1;slat<6;slat++)
      place(metal,px,1.0+slat*.85,doorZ+.19,width*.68,.071,.065,0xafbbb5);
    for(const side of [-1,1]){
      place(windows,px+side*width*.215,6.32,doorZ,width*.17,.51,.08,0x5f8589);
      place(metal,px+side*width*.37,.49,doorZ+1.1,.21,.94,.21,0xbc9b50);
    }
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
  const serviceFleet:readonly (readonly [number,number,number,number,number])[]=[
    [43,68,.4,0xe2d8b0,0], [29,68,-.18,0xcc9b43,1], [48,56,1.62,0xe0dfd1,0],
    [73,111,Math.PI/2,0x637980,0], [86,110,Math.PI/2,0xa5564d,0], [107,110,Math.PI/2,0xb6b6a8,0],
    [126,110,Math.PI/2,0x6d8587,0], [145,110,Math.PI/2,0xc4c3ba,0], [170,93,1.56,0xd9a750,1],
    [128,-75,Math.PI*.5,0xe4d7a9,0], [186,-75,Math.PI,0xd9b35c,1],
  ];
  for(const [px,pz,yaw,body,equipment] of serviceFleet){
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

  const geometry = new BoxGeometry();
  const color = new Color();
  const batch = (label: string, parts: readonly Part[], roughness: number, metalness: number, depth = 0) => {
    if (!parts.length) return;
    // Bias the coplanar markings by fixed depth units. A slope-based bias
    // pulls pavement in front of aircraft at steep flyover angles.
    const material = new MeshStandardMaterial({roughness,metalness,polygonOffset:depth!==0,
      polygonOffsetUnits:depth});
    if(parts===surface) apronWeathering(material);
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
