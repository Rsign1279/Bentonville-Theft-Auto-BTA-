import {BufferGeometry,Float32BufferAttribute,Matrix4,Vector3} from 'three';
import type {Quaternion} from 'three';
import type {BodyLod,ManifestVariant} from './assets';

const between=(value:number,center:number,span:number)=>Math.max(0,1-Math.abs(value-center)/span)**2;

/** Sculpt out cloth volume in rest space, keeping the existing UVs, seam normals and skin weights. */
export function tailorStreetBody(body:BodyLod,variant:ManifestVariant,rootRotation:Quaternion):BodyLod {
  if(variant.roles.includes('lead')||variant.roles.includes('police'))return body;
  const source=body.geometry;
  const positions=source.getAttribute('position'),normals=source.getAttribute('normal'),regions=source.getAttribute('_region');
  const packedToRest=new Matrix4().makeRotationFromQuaternion(rootRotation)
    .setPosition(new Vector3().fromArray(variant.joints[0])).multiply(body.inverses[0]);
  const toPacked=packedToRest.clone().invert();
  const metresPerUnit=new Vector3().setFromMatrixScale(packedToRest).y;
  const coordinate=new Vector3(),normal=new Vector3(),grown=new Float32Array(positions.count*3);
  const roomy=/hoodie/.test(variant.id),outer=/coat|jacket/.test(variant.id);
  const skirt=/dress|skirt/.test(variant.id),shorts=/shorts/.test(variant.id);
  for(let vertex=0;vertex<positions.count;vertex++){
    const region=regions.getX(vertex);
    coordinate.fromBufferAttribute(positions,vertex);
    if(region===1||region===2||region===6){
      coordinate.applyMatrix4(packedToRest);
      const {x,y,z}=coordinate;
      const h=y/variant.height;
      const torso=between(h,.684,.205)*between(Math.abs(x),.165,.155);
      const sleeve=between(Math.abs(x),.35,.23)*between(h,.72,.22);
      const ripple=.5+.5*Math.cos(31*y+14*x+13*z);
      const bottom=region===2||skirt&&h<.53;
      let drape=0;
      if(bottom){
        const folds=.5+.5*Math.sin(x*(skirt?77:44)+3*y);
        // Distinguish fabric at the seat, knees and lower hems in silhouette.
        drape=skirt ? .025*between(h,.39,.19)*folds :
          .013*between(h,shorts ? .39 : .316,.17)*ripple+.010*between(h,.15,.10)*folds;
      }else if(region===6||roomy){
        drape=(outer ? .028 : .021)*torso*(.49+.51*ripple)+.011*sleeve*ripple;
      }else{
        drape=.010*torso*ripple;
      }
      coordinate.applyMatrix4(toPacked).addScaledVector(
        normal.fromBufferAttribute(normals,vertex),drape/metresPerUnit);
    }
    coordinate.toArray(grown,vertex*3);
  }
  const geometry=new BufferGeometry().setIndex(source.getIndex());
  for(const [attribute,buffer] of Object.entries(source.attributes))geometry.setAttribute(attribute,buffer);
  geometry.setAttribute('position',new Float32BufferAttribute(grown,3));
  geometry.computeBoundingSphere();
  return {geometry,inverses:body.inverses};
}
