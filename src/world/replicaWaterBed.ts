import {BufferGeometry,Color,Float32BufferAttribute,Mesh,MeshStandardMaterial} from 'three';
import type { Water } from './BentonvilleStream';

const darkGravel=new Color(0x4e6152);
const lightSand=new Color(0x8d886b);

/** The archive records the survey surface and water depth separately. Use both
 * for the underwater view while keeping the shore's original exterior mesh. */
export function buildReplicaWaterBed(waters: readonly Water[]) {
  const positions: number[] = [], colors: number[] = [];
  const color=new Color();
  for(const volume of waters){
    if(volume.interior!==undefined||volume.depth<.28)continue;
    const [a,b,c]=volume.top;
    const cross=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
    if(Math.abs(cross)<1e-8)continue;
    for(const [x,y,z] of cross>0?[a,b,c]:[a,c,b]){
      positions.push(x,y-volume.depth,z);
      const shade=.5+.19*Math.sin(x*.093+z*.064)+.16*Math.cos(z*.227-x*.132);
      color.copy(darkGravel).lerp(lightSand,shade);
      colors.push(color.r,color.g,color.b);
    }
  }
  if(!positions.length)return;
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  const bed=new Mesh(geometry,new MeshStandardMaterial({vertexColors:true,roughness:.93}));
  bed.name='Replica underwater bed';
  bed.visible=false;
  return bed;
}
