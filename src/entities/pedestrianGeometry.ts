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

/** Tapered cloth and skin segments with a full middle and rounded cuffs. */
export function pedLimbGeometry(){
  return silhouette([
    [-.50,.26,.26,0],[-.39,.36,.36,.008],[-.03,.416,.443,.006],
    [.27,.476,.475,-.016],[.45,.453,.455,-.005],[.50,.33,.36,0],
  ],8);
}

/** A continuous sewn garment, from the cuff through the joint to the shoulder or hip. */
export function pedGarmentGeometry(){
  return silhouette([
    [-.50,.325,.329,.004],[-.466,.343,.353,.007],[-.28,.403,.429,-.019],
    [-.093,.370,.408,.011],[-.028,.386,.425,.021],[.043,.373,.407,.013],
    [.163,.437,.461,.009],[.351,.495,.477,-.018],[.451,.478,.458,-.015],[.50,.404,.400,-.009],
  ],10);
}

/** The upper wraps a wider toe box, narrow heel, and a flat sole. */
export function pedShoeGeometry(){
  return silhouette([
    [-.50,.315,.42,.015],[-.33,.47,.48,.008],[-.09,.488,.467,-.013],
    [.13,.441,.421,-.057],[.35,.352,.316,-.115],[.50,.302,.215,-.196],
  ],10);
}

/** Hair above the forehead, over the ears and down the rear of the skull. */
export function pedHairGeometry(){
  const geometry=silhouette([
    [-.47,.465,.462,-.015],[-.20,.510,.512,-.022],[.06,.513,.524,-.027],
    [.28,.473,.492,-.041],[.45,.343,.365,-.058],[.52,.074,.096,-.072],
  ],16);
  const positions=geometry.getAttribute('position');
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const front=Math.max(0,Math.min(1,(z+.10)/.47));
    // The silhouette narrows up to an irregular hairline, leaving eyes, ears and cheek uncovered.
    const hem=-.36+.62*front+.053*Math.sin(x*14+1.2)+.025*Math.sin(x*32);
    const crown=(y+.47)/.99;
    const brim=Math.max(0,1-crown*2);
    positions.setXYZ(i,x*(1+.05*brim*front),hem+(.52-hem)*crown,z);
  }
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}
