import {BufferGeometry,Float32BufferAttribute} from 'three';

type Profile = readonly [height:number,halfWidth:number,halfDepth:number,centerZ:number];

function silhouette(rings:readonly Profile[],sides:number,face:false|'simple'|'sculpted'=false){
  const vertices:number[]=[],indices:number[]=[];
  for(const [y,halfWidth,halfDepth,centerZ] of rings){
    for(let side=0;side<sides;side++){
      const angle=side*2*Math.PI/sides,across=Math.sin(angle),forward=Math.cos(angle);
      const front=Math.max(0,forward);
      let features=face ? Math.max(0,1-Math.abs(y+.075)/.165)*front**26*.101 : 0;
      if(face==='sculpted'){
        const temple=Math.abs(across);
        const brow=Math.max(0,1-Math.abs(y-.17)/.084)*front**3;
        const socket=Math.max(0,1-Math.abs(y-.059)/.086)*Math.max(0,1-Math.abs(temple-.42)/.35)*front;
        const cheek=Math.max(0,1-Math.abs(y+.107)/.153)*Math.max(0,1-Math.abs(temple-.65)/.46)*front;
        const muzzle=Math.max(0,1-Math.abs(y+.27)/.12)*front**7;
        features+=.023*brow-.026*socket+.040*cheek+.023*muzzle;
      }
      vertices.push(halfWidth*across,y,centerZ+halfDepth*forward+features);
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

/** Make small silhouette and albedo features part of the mesh so instancing still costs one draw. */
function finish(geometry:BufferGeometry,surface:(x:number,y:number,z:number)=>readonly [number,number,number,number]){
  const positions=geometry.getAttribute('position'),colors:number[]=[];
  for(let i=0;i<positions.count;i++){
    const [x,y,z,tone]=surface(positions.getX(i),positions.getY(i),positions.getZ(i));
    positions.setXYZ(i,x,y,z);
    colors.push(tone,tone,tone);
  }
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

/** A gathered hem, tapered waist, chest, shoulder and rounded neckline. */
export function pedTorsoGeometry(street=false){
  const geometry=silhouette([
    [-.50,.422,.413,-.015],[-.43,.466,.458,-.004],[-.20,.432,.441,-.018],
    [.06,.454,.478,-.004],[.29,.50,.482,.003],[.38,.483,.452,-.013],
    [.46,.402,.381,-.017],[.50,.232,.272,.009],
  ],16);
  if(!street)return geometry;
  return finish(geometry,(x,y,z)=>{
    const front=Math.max(0,z)*2;
    const back=Math.max(0,-z)*2;
    const drape=Math.sin(22*y-8*x)*Math.sin(6*x+.8);
    const low=Math.max(0,.30-y);
    const hem=y<-.43?.72:1;
    const side=1-.10*Math.abs(x)**2;
    // Wrinkles taper into the shoulders and add volume across the chest instead of a flat disc.
    return [x*(1+.034*low*drape),y+.013*front*low*drape,z+.024*low*drape*(front+back),
      hem*side*(.94+.10*front+.072*low*drape)];
  });
}

/** A single smooth jaw, cheek, brow and crown with a modeled nasal ridge. */
export function pedHeadGeometry(street=false){
  if(street)return silhouette([
    [-.50,.164,.163,.182],[-.43,.293,.255,.136],[-.33,.367,.330,.081],
    [-.225,.435,.386,.039],[-.107,.491,.438,.007],[-.045,.501,.458,-.012],
    [.059,.482,.467,-.019],[.17,.492,.479,-.015],[.22,.483,.468,-.018],
    [.33,.421,.438,-.032],[.43,.302,.297,-.037],[.50,.061,.059,-.058],
  ],24,'sculpted');
  return silhouette([
    [-.50,.190,.176,.188],[-.43,.331,.272,.128],[-.30,.426,.343,.060],
    [-.18,.472,.419,.010],[-.075,.490,.453,-.010],[.05,.493,.466,-.019],
    [.19,.50,.487,-.013],[.32,.443,.438,-.029],[.43,.318,.310,-.034],
    [.50,.061,.059,-.058],
  ],20,'simple');
}

/** Tapered cloth and skin segments with a full middle and rounded cuffs. */
export function pedLimbGeometry(){
  return finish(silhouette([
    [-.50,.26,.26,0],[-.39,.36,.36,.008],[-.03,.416,.443,.006],
    [.27,.476,.475,-.016],[.45,.453,.455,-.005],[.50,.33,.36,0],
  ],8),(x,y,z)=>{
    const gathered=Math.sin(y*21+x*9)*.02;
    return [x*(1+gathered),y,z*(1-gathered),(y<-.38?.80:1)*(.96+.16*z+.05*Math.sin(y*20+x*8))];
  });
}

/** A continuous sewn garment, from the cuff through the joint to the shoulder or hip. */
export function pedGarmentGeometry(){
  return finish(silhouette([
    [-.50,.325,.329,.004],[-.466,.343,.353,.007],[-.28,.403,.429,-.019],
    [-.093,.370,.408,.011],[-.028,.386,.425,.021],[.043,.373,.407,.013],
    [.163,.437,.461,.009],[.351,.495,.477,-.018],[.451,.478,.458,-.015],[.50,.404,.400,-.009],
  ],10),(x,y,z)=>{
    const front=Math.max(0,z)*2;
    const pleat=Math.sin(y*48+x*11)*front;
    const knee=Math.max(0,1-Math.abs(y+.04)*3);
    const cuff=y<-.45?.75:1;
    return [x,y+.010*pleat*knee,z+.022*knee*pleat,cuff*(.94+.12*knee*front+.06*pleat)];
  });
}

/** The upper wraps a wider toe box, narrow heel, and a flat sole. */
export function pedShoeGeometry(){
  return finish(silhouette([
    [-.50,.420,.465,.009],[-.42,.492,.496,.003],[-.29,.500,.499,0],
    [-.15,.490,.483,-.014],[.05,.458,.443,-.060],[.24,.380,.343,-.121],
    [.40,.324,.264,-.174],[.50,.292,.218,-.196],
  ],12),(x,y,z)=>{
    const toe=Math.max(0,z)*2,heel=Math.max(0,-z)*2;
    const ankle=1-Math.max(0,y)*.12;
    const tone=y<-.45?.63:y<-.26?1.40:.89+.30*toe;
    return [x*(1+.08*toe-.13*heel)*ankle,y+(y<-.18?.028*toe**6:0),z,tone];
  });
}

/** Hair above the forehead, over the ears and down the rear of the skull. */
export function pedHairGeometry(){
  const geometry=silhouette([
    [-.47,.465,.462,-.015],[-.20,.510,.512,-.022],[.06,.513,.524,-.027],
    [.28,.473,.492,-.041],[.45,.343,.365,-.058],[.52,.074,.096,-.072],
  ],16);
  return finish(geometry,(x,y,z)=>{
    const front=Math.max(0,Math.min(1,(z+.10)/.47));
    // The silhouette narrows up to an irregular hairline, leaving eyes, ears and cheek uncovered.
    const hem=-.36+.62*front+.053*Math.sin(x*14+1.2)+.025*Math.sin(x*32);
    const crown=(y+.47)/.99;
    const brim=Math.max(0,1-crown*2);
    const strand=Math.sin((x+.52)*35+z*13+crown*4.4);
    return [x*(1+.05*brim*front)+strand*.011,hem+(.52-hem)*crown+strand*.016,z,
      .75+.29*crown+.089*strand];
  });
}
