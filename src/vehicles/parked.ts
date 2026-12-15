import {BufferGeometry,Float32BufferAttribute,Matrix4} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {Style,type KindGeometry} from './assets';

// Preserve the authored part boundaries when reducing a moving vehicle to
// one static batch per body kind. A separate transparent pass is unnecessary
// at curb distance, so the authored cabin glazing uses opaque tinted glass.
const parkedStyle:Partial<Record<number,number>>={
  [Style.paint2]:12,[Style.trim]:8,[Style.glossBlack]:8,[Style.chrome]:3,[Style.glass]:1,
  [Style.headlamp]:5,[Style.lampHousing]:3,[Style.lens]:5,[Style.taillamp]:6,[Style.indicator]:7,
  [Style.reverse]:5,[Style.rubber]:2,[Style.interior]:8,[Style.underbody]:9,
  [Style.grille]:4,[Style.plate]:10,[Style.rim]:3,[Style.disc]:13,[Style.caliper]:8,
  [Style.gap]:9,[Style.mirror]:11,[Style.tailLens]:6,[Style.interiorLight]:8,
};

function convert(source:BufferGeometry){
  const style=source.getAttribute('carStyle');
  const tags=new Float32Array(style.count),finish=new Float32Array(style.count*2);
  for(let i=0;i<style.count;i++){
    tags[i]=parkedStyle[Math.round(style.getX(i)*255)]??0;
    finish[i*2]=style.getZ(i);
    finish[i*2+1]=1;
  }
  const geometry=new BufferGeometry();
  geometry.setIndex(source.getIndex()!.clone());
  for(const key of ['position','normal'])geometry.setAttribute(key,source.getAttribute(key).clone());
  geometry.setAttribute('surfaceStyle',new Float32BufferAttribute(tags,1));
  geometry.setAttribute('surfaceFinish',new Float32BufferAttribute(finish,2));
  return geometry;
}

/** Build a refittable, shared stationary mesh from the existing CC0 vehicle models. */
export function parkedModelGeometry(vehicle:KindGeometry,wheel:BufferGeometry,lod:0|1=1){
  // The authored close glazing is a separate mesh. Preserve its curved
  // panes in the opaque curbside batch without adding a transparency pass.
  const parts=lod===0?[convert(vehicle.lod0.body),convert(vehicle.lod0.glass)]:[convert(vehicle.lod1.body)];
  const wheelModel=convert(wheel);
  const transform=new Matrix4();
  for(const placement of vehicle.manifest.wheels){
    const [x,y,z]=placement.position;
    transform.makeRotationY(placement.flipped?Math.PI:0).setPosition(x,y,z);
    parts.push(wheelModel.clone().applyMatrix4(transform));
  }
  wheelModel.dispose();
  const merged=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  // Settle the authored tyre tread onto the existing surveyed curb pose.
  merged.computeBoundingBox();
  merged.translate(0,-merged.boundingBox!.min.y,0);
  merged.computeBoundingSphere();
  merged.name=`Parked ${vehicle.kind} authored LOD${lod} body and wheels`;
  return merged;
}
