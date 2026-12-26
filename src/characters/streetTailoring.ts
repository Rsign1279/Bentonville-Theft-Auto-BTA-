import {BufferGeometry,Float32BufferAttribute,Matrix4,Vector3} from 'three';
import type {Quaternion} from 'three';
import type {BodyLod,ManifestVariant} from './assets';

const between=(value:number,center:number,span:number)=>Math.max(0,1-Math.abs(value-center)/span)**2;

/** Cut numbers shared by the rest-space sculpt and material. Zero keeps the original finish. */
export const streetCut=(id:string)=>/hoodie/.test(id)?2:/coat|jacket|_old/.test(id)?3:/dress/.test(id)?4:1;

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
  const cut=streetCut(variant.id),outer=/coat|jacket/.test(variant.id);
  const skirt=/dress|skirt/.test(variant.id),shorts=/shorts/.test(variant.id);
  for(let vertex=0;vertex<positions.count;vertex++){
    const region=regions.getX(vertex);
    coordinate.fromBufferAttribute(positions,vertex);
    if(region===1||region===2||region===6){
      coordinate.applyMatrix4(packedToRest);
      const {x,y,z}=coordinate;
      const h=y/variant.height;
      const side=Math.abs(x);
      const torso=between(h,.684,.205)*between(side,.165,.155);
      const shoulder=between(h,.785,.076)*between(side,.185,.12);
      const sleeve=between(side,.35,.21)*between(h,.72,.18);
      const ripple=.5+.5*Math.cos(31*y+14*x+13*z);
      const bottom=region===2||skirt&&h<.53;
      let drape=0;
      if(bottom){
        const folds=.5+.5*Math.sin(skirt?9*Math.atan2(z-.023,x)+3*y:44*x+3*y);
        // Pleats widen toward their hem. Trousers have structured fabric at the knee and a cuff break.
        drape=skirt ? .037*between(h,.373,.18)*folds :
          .016*between(h,shorts ? .39 : .324,.17)*ripple+.012*between(h,.141,.075)*folds;
      }else if(region===6||cut===2){
        const hem=between(h,outer ? .60 : .555,.07)*between(side,.12,.20);
        const front=Math.max(0,Math.min(1,(z-.045)/.10));
        const welt=between(h,.637,.063)*between(side,.085,.093)*front;
        const placket=between(side,.028,.043)*between(h,.693,.135)*front;
        const cuff=between(side,.561,.105)*between(h,.717,.10);
        drape=(outer ? .030 : .026)*torso*(.49+.51*ripple)+.016*sleeve*ripple
          +.018*shoulder+.021*hem+.021*welt+.015*placket+.013*cuff;
      }else{
        drape=.010*torso*ripple+.008*shoulder;
      }
      coordinate.applyMatrix4(toPacked).addScaledVector(
        normal.fromBufferAttribute(normals,vertex),Math.min(.036,drape)/metresPerUnit);
    }
    coordinate.toArray(grown,vertex*3);
  }
  const geometry=new BufferGeometry().setIndex(source.getIndex());
  for(const [attribute,buffer] of Object.entries(source.attributes))geometry.setAttribute(attribute,buffer);
  geometry.setAttribute('position',new Float32BufferAttribute(grown,3));
  geometry.computeBoundingSphere();
  return {geometry,inverses:body.inverses};
}
