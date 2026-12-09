import {BufferGeometry,Float32BufferAttribute} from 'three';

type Profile = readonly [height:number,halfWidth:number,halfDepth:number,centerZ:number];

function silhouette(rings:readonly Profile[], sides:number, face=false){
  const vertices:number[]=[],indices:number[]=[];
  for(const [y,halfWidth,halfDepth,centerZ] of rings){
    for(let side=0;side<sides;side++){
      const angle=side*2*Math.PI/sides,across=Math.sin(angle),forward=Math.cos(angle);
      const nose=face ? Math.max(0,1-Math.abs(y+.075)/.165)*Math.max(0,forward)**26*.101 : 0;
      vertices.push(halfWidth*across,y,centerZ+halfDepth*forward+nose);
    }
  }
  for(let ring=0;ring<rings.length-1;ring++){
    for(let side=0;side<sides;side++){
      const next=(side+1)%sides,lower=ring*sides,upper=lower+sides;
      indices.push(lower+side,lower+next,upper+side, lower+next,upper+next,upper+side);
    }
  }
  const first=rings[0],last=rings[rings.length-1],ceiling=vertices.length/3;
  vertices.push(0,last[0],last[3],0,first[0],first[3]);
  for(let side=0;side<sides;side++){
    const next=(side+1)%sides,top=ceiling-sides;
    indices.push(ceiling,top+side,top+next, ceiling+1,next,side);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(vertices,3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** A gathered hem, tapered waist, chest, shoulder and rounded neckline. */
export function pedTorsoGeometry(){
  return silhouette([
    [-.50,.422,.413,-.015],[-.43,.466,.458,-.004],[-.20,.432,.441,-.018],
    [.06,.454,.478,-.004],[.29,.50,.482,.003],[.38,.483,.452,-.013],
    [.46,.402,.381,-.017],[.50,.232,.272,.009],
  ],16);
}

/** A single smooth jaw, cheek, brow and crown with a modeled nasal ridge. */
export function pedHeadGeometry(){
  return silhouette([
    [-.50,.190,.176,.188],[-.43,.331,.272,.128],[-.30,.426,.343,.060],
    [-.18,.472,.419,.010],[-.075,.490,.453,-.010],[.05,.493,.466,-.019],
    [.19,.50,.487,-.013],[.32,.443,.438,-.029],[.43,.318,.310,-.034],
    [.50,.061,.059,-.058],
  ],20,true);
}
