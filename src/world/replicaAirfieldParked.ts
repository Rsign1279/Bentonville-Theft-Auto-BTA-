import {
  BoxGeometry, BufferGeometry, Color, CylinderGeometry, Float32BufferAttribute,
  InstancedMesh, Matrix4, MeshStandardMaterial, SphereGeometry, Vector3,
} from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The reserve stands sit east of the operational taxi route. The three
// playable aircraft keep their original stands elsewhere on the apron.
export const reserveStands = [
  {x:107,z:28,yaw:2.97,scale:1.29},
  {x:130,z:26,yaw:3.28,scale:1.12},
  {x:155,z:27,yaw:3.06,scale:1.44},
] as const;

/** Cross section with taper, dihedral and a thinner trailing edge. */
function flightfoil(side:number, span:number, root:number, tip:number, sweep:number){
  const x=span*side,y=.67,z=.23;
  const result=new BufferGeometry();
  result.setAttribute('position',new Float32BufferAttribute([
    0,y-.06,z-root*.58, 0,y,z+root*.42, x,y+.10,z-sweep-tip*.56, x,y+.20,z-sweep+tip*.44,
    0,y+.09,z-root*.58, 0,y+.17,z+root*.42, x,y+.17,z-sweep-tip*.56, x,y+.26,z-sweep+tip*.44,
  ],3));
  const triangles=[0,1,2,1,3,2,4,6,5,5,6,7,0,4,1,4,5,1,
    2,3,6,3,7,6,0,2,4,2,6,4,1,5,3,3,5,7];
  if(side>0){
    for(let i=0;i<triangles.length;i+=3)[triangles[i+1],triangles[i+2]]=[triangles[i+2],triangles[i+1]];
  }
  result.setIndex(triangles);
  result.computeVertexNormals();
  return result;
}

/** Original twin-engine apron scenery, drawn as one tinted instanced batch. */
export function buildReplicaAirfieldParked(x:number,y:number,z:number){
  const parts:BufferGeometry[]=[],color=new Color();
  const add=(piece:BufferGeometry,tint:number,sx:number,sy:number,sz:number,px:number,py:number,pz:number)=>{
    piece.scale(sx,sy,sz).translate(px,py,pz);
    color.setHex(tint);
    const data=new Float32Array(piece.getAttribute('position').count*3);
    for(let i=0;i<data.length;i+=3)color.toArray(data,i);
    piece.setAttribute('color',new Float32BufferAttribute(data,3));
    // The airframe shares only the attributes needed by the opaque material.
    piece.deleteAttribute('uv');
    parts.push(piece);
  };
  const pod=()=>new SphereGeometry(1,12,7);
  add(pod(),0xe5e8dc,.54,.60,4.35,0,.92,.18);
  add(pod(),0x415c6e,.42,.26,1.13,0,1.38,2.54);
  add(pod(),0xb9cad0,.54,.075,3.16,0,.92,.06);
  for(const side of [-1,1]){
    add(flightfoil(side,5.2,1.82,1.10,1.09),0xe3e6dc,1,1,1,0,0,0);
    add(flightfoil(side,1.68,.99,.62,.38),0xc1c9c4,1,1,1,0,.42,-3.10);
    add(pod(),0xdad9ce,.36,.35,1.05,side*2.46,.82,.22);
    add(pod(),0x394244,.28,.275,.09,side*2.46,.82,1.23);
    add(new BoxGeometry(),0x424747,.044,.68,.040,side*2.46,.83,1.33);
    add(new BoxGeometry(),side===-1?0xb34339:0x529d69,.14,.085,.18,side*5.1,.88,-.88);
    add(new BoxGeometry(),0x626b6a,.095,.36,.085,side*.86,.35,-.28);
    add(new CylinderGeometry(.17,.17,.105,10).rotateZ(Math.PI*.5),0x293131,1,1,1,side*.87,.19,-.28);
    for(let index=0;index<4;index++)
      add(new BoxGeometry(),0x456273,.037,.19,.27,side*.485,1.08,1.25-index*.59);
  }
  const fin=flightfoil(1,1.42,1.36,.64,.76).rotateZ(Math.PI*.5);
  add(fin,0x668292,1,1,1,.68,1.12,-3.05);
  add(new BoxGeometry(),0x667273,.075,.49,.075,0,.40,2.60);
  add(new CylinderGeometry(.13,.13,.08,10).rotateZ(Math.PI*.5),0x273135,1,1,1,0,.15,2.60);
  const airframe=mergeGeometries(parts);
  for(const piece of parts)piece.dispose();
  const surface=new MeshStandardMaterial({vertexColors:true,roughness:.43,metalness:.12});
  const planes=new InstancedMesh(airframe,surface,reserveStands.length),matrix=new Matrix4();
  const scale=new Vector3();
  planes.name='Original parked reserve aircraft';
  planes.castShadow=true;
  planes.receiveShadow=true;
  for(const [index,stand] of reserveStands.entries()){
    matrix.makeRotationY(stand.yaw).scale(scale.setScalar(stand.scale)).setPosition(x+stand.x,y+.02,z+stand.z);
    planes.setMatrixAt(index,matrix);
    planes.setColorAt(index,color.setHex([0xfffafa,0xcde0e5,0xe5e1cb][index]));
  }
  return planes;
}
