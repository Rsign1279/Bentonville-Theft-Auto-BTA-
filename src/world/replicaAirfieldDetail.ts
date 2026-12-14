import {
  BoxGeometry, Color, Group, InstancedMesh, Matrix4, MeshStandardMaterial,
} from 'three';
import type { SolidWorld } from './solidWorld';

type Part = {
  x: number; y: number; z: number;
  width: number; height: number; length: number;
  color: number; yaw?: number;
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

export function buildReplicaAirfieldDetail(solids: SolidWorld, x: number, level: number, z: number) {
  const group = new Group();
  group.name = 'XNA arcade terminal and service aprons';
  const structure: Part[] = [], metal: Part[] = [], windows: Part[] = [], surface: Part[] = [], paint: Part[] = [];
  const place = (parts: Part[], x: number, y: number, z: number,
    width: number, height: number, length: number, color: number, yaw = 0) =>
    parts.push({x,y,z,width,height,length,color,yaw});

  for (const [i, bay] of airsideBuildings.entries()) {
    const {x: bx,z: bz,width,depth,height,color} = bay;
    const roof = height + .32;
    solids.boxAt(x + bx, level + roof * .5, z + bz, width, roof, depth);
    place(structure,bx,height*.5,bz,width,height,depth,color);
    place(metal,bx,height+.12,bz,width+.40,.24,depth+.40,0x424f50);
    for (const sign of [-1,1]) {
      place(metal,bx,height+.36,bz+sign*(depth*.5-.08),width+.48,.30,.24,0xaab3ad);
    }
    for (let panel = 0; panel < 3; panel++) {
      const offset = (panel-1) * width * .24;
      place(metal,bx+offset,roof+.28,bz+1.6,width*.14,.46,3.6,0x9c9d8c);
      place(metal,bx+offset,roof+.54,bz+1.6,width*.14,.07,3.7,0xaaa99e);
      for (let vent = -2; vent <= 2; vent++)
        place(metal,bx+offset+vent*.42,roof+.59,bz+1.5,.26,.04,2.8,0x52615b);
    }

    const front = bz-depth*.5-.035;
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
    } else {
      place(metal,bx,2.02,front-.10,width*.64,3.85,.12,0x7c8b89);
      for(let slat=1;slat<=7;slat++)
        place(metal,bx,.47+slat*.46,front-.17,width*.64,.045,.035,0xaeb5ad);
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

  const geometry = new BoxGeometry();
  const matrix = new Matrix4(), color = new Color();
  const batch = (label: string, parts: readonly Part[], roughness: number, metalness: number, depth = 0) => {
    if (!parts.length) return;
    const material = new MeshStandardMaterial({roughness,metalness,polygonOffset:depth!==0,
      polygonOffsetFactor:depth,polygonOffsetUnits:depth});
    const mesh = new InstancedMesh(geometry,material,parts.length);
    mesh.name = label;
    parts.forEach((part,i)=>{
      matrix.makeRotationY(part.yaw??0);
      matrix.elements[0]*=part.width;
      matrix.elements[2]*=part.width;
      matrix.elements[5]=part.height;
      matrix.elements[8]*=part.length;
      matrix.elements[10]*=part.length;
      matrix.setPosition(x+part.x,level+part.y,z+part.z);
      mesh.setMatrixAt(i,matrix);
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
