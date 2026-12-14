import { BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, Float32BufferAttribute, type Vector3Tuple } from 'three';

export type AirframeLevel = 'near' | 'medium' | 'far' | 'cockpit';

// Original single-engine sport tourer. These are visual skin stations in
// vehicle-local metres, inside the existing wheel-rooted collision envelope.
type Section = readonly [z: number, centerY: number, halfWidth: number, halfHeight: number];
const fuselage: readonly Section[] = [
  [-3.97, 1.02, .055, .059], [-3.75, 1.01, .16, .13], [-2.85, .96, .24, .20],
  [-1.96, .92, .39, .31], [-1.14, .94, .57, .48], [-.34, .92, .66, .54],
  [.70, .94, .69, .57], [1.54, .94, .65, .53], [2.29, .92, .60, .42],
  [2.91, .91, .52, .38], [3.37, .92, .41, .32], [3.60, .93, .27, .23],
];
const shortSection: readonly Section[] = [fuselage[0],fuselage[2],fuselage[4],fuselage[6],fuselage[8],fuselage[10],fuselage[11]];
const windowSection: readonly Section[] = [
  [-.82, 1.35, .455, .13], [-.37, 1.33, .53, .41], [.24, 1.34, .55, .503],
  [.86, 1.35, .52, .463], [1.37, 1.40, .445, .29], [1.59, 1.416, .34, .16],
];
const mediumWindow: readonly Section[] = [windowSection[0],windowSection[2],windowSection[3],windowSection[5]];
const farWindow: readonly Section[] = [windowSection[0],windowSection[2],windowSection[5]];
const spinner: readonly Section[] = [[3.56,.93,.181,.181],[3.74,.93,.115,.115],[3.88,.93,.032,.032]];

const Window=1, Rubber=2, Metal=3, Stripe=4, Linen=5, LeftLight=6, RightLight=7, Console=8;
type Builder = { positions: number[]; finish: number[]; indices: number[]; fixedNormals: {index:number;normal:Vector3Tuple}[] };

const fullTurn=Math.PI*2;
const lerp=(a:number,b:number,t:number)=>a+(b-a)*t;

function point(mesh:Builder,x:number,y:number,z:number,finish:number){
  const index=mesh.finish.length;
  mesh.positions.push(x,y,z);
  mesh.finish.push(finish);
  return index;
}
function quad(mesh:Builder,a:number,b:number,c:number,d:number,reversed=false){
  if(reversed)mesh.indices.push(a,c,b,b,c,d);
  else mesh.indices.push(a,b,c,b,d,c);
}

function tube(mesh:Builder,stations:readonly Section[],steps:number,style:number,yOffset=0){
  const start=mesh.finish.length;
  for(const [z, y, rx, ry] of stations){
    for(let i=0;i<steps;i++){
      const angle=i/steps*fullTurn;
      point(mesh,rx*Math.cos(angle),y+yOffset+ry*Math.sin(angle),z,style);
    }
  }
  for(let j=1;j<stations.length;j++)for(let i=0;i<steps;i++){
    const k=(i+1)%steps, a=start+(j-1)*steps,b=start+j*steps;
    quad(mesh,a+i,a+k,b+i,b+k);
  }
  const head=stations[0], tail=stations[stations.length-1];
  const front=point(mesh,0,head[1]+yOffset,head[0],style);
  const back=point(mesh,0,tail[1]+yOffset,tail[0],style);
  const last=start+(stations.length-1)*steps;
  for(let i=0;i<steps;i++){
    const k=(i+1)%steps;
    mesh.indices.push(front,start+k,start+i,back,last+i,last+k);
  }
}

type FoilStation=readonly [span:number, height:number, front:number, chord:number, halfThickness:number];
const wing:readonly FoilStation[]=[
  [.52,.99,1.14,1.57,.078],[1.45,.992,1.09,1.51,.077],[3.05,.998,.98,1.39,.067],
  [4.75,1.015,.84,1.30,.05],[5.20,1.028,.75,1.19,.037],[5.37,1.04,.62,.94,.021],
];
const rudder:readonly FoilStation[]=[
  [1.09,0,-3.039,.91,.074],[1.48,0,-3.07,.87,.064],[2.04,0,-3.35,.61,.041],
  [2.25,0,-3.51,.45,.026],[2.32,0,-3.58,.35,.018],
];
const stabilizer:readonly FoilStation[]=[
  [.04,1.16,-3.18,.85,.058],[.65,1.16,-3.22,.80,.049],[1.43,1.176,-3.29,.69,.04],
  [1.75,1.191,-3.39,.51,.025],
];

/** Foil profiles roll around the nose and pinch toward the trailing edge. */
function foil(mesh:Builder,stations:readonly FoilStation[],strength:number,side:number,vertical=false){
  const start=mesh.finish.length;
  for(const [span,height,front,chord,half] of stations)for(let i=0;i<strength;i++){
    const angle=i/strength*fullTurn,portion=(1-Math.cos(angle))*.5;
    const loft=half*Math.sin(angle)*lerp(1.15,.44,portion);
    const z=front-portion*chord;
    let tint=Linen;
    if(vertical|| span>4.72) tint=Stripe;
    point(mesh,vertical?loft:span*side,vertical?span:height+loft,z,tint);
  }
  const reversed=!vertical&&side>0;
  for(let j=1;j<stations.length;j++)for(let i=0;i<strength;i++){
    const k=(i+1)%strength,a=start+(j-1)*strength,b=start+j*strength;
    quad(mesh,a+i,a+k,b+i,b+k,reversed);
  }
  const [span,height,front,chord]=stations[stations.length-1], last=start+(stations.length-1)*strength;
  const cap=point(mesh,vertical?0:span*side,vertical?span:height,front-chord*.46,vertical||span>4.72?Stripe:Linen);
  for(let i=0;i<strength;i++){
    const k=(i+1)%strength;
    if(reversed)mesh.indices.push(last+k,last+i,cap);
    else mesh.indices.push(last+i,last+k,cap);
  }
}

function primitive(mesh:Builder,geometry:BufferGeometry,tint:number){
  const position=geometry.getAttribute('position'), normal=geometry.getAttribute('normal'), index=geometry.getIndex();
  const start=mesh.finish.length;
  for(let i=0;i<position.count;i++){
    const id=point(mesh,position.getX(i),position.getY(i),position.getZ(i),tint);
    mesh.fixedNormals.push({index:id,normal:[normal.getX(i),normal.getY(i),normal.getZ(i)]});
  }
  for(let i=0;i<(index?.count??position.count);i++)mesh.indices.push(start+(index?index.getX(i):i));
  geometry.dispose();
}

function cowlingStripe(mesh:Builder,steps:number){
  const start=mesh.finish.length;
  for(const [z, y, rx, ry] of fuselage.slice(2)){
    // Two swept side stripes follow the skin. They never move the collision silhouette.
    for(const sign of [1,-1])for(let angleStep=0;angleStep<steps;angleStep++){
      const a = lerp(-.095,.147,angleStep/(steps-1))+(z<0 ? -.047*z : -.023*z);
      point(mesh,sign*(rx+.0035)*Math.cos(a),y+(ry+.005)*Math.sin(a),z,Stripe);
    }
  }
  const stride=steps*2;
  for(let j=1;j<fuselage.length-2;j++)for(let i=0;i<steps-1;i++){
    const a=start+(j-1)*stride,b=a+stride;
    quad(mesh,a+i,a+i+1,b+i,b+i+1);
    quad(mesh,a+steps+i,a+steps+i+1,b+steps+i,b+steps+i+1,true);
  }
}

function landingGear(mesh:Builder,level:AirframeLevel){
  const radials=level==='near'||level==='cockpit'?12:8;
  for(const side of [-1,1]){
    const x=side*1.16;
    const tire=new CylinderGeometry(.246,.246,.19,radials,1).rotateZ(Math.PI/2).translate(x,.246,.49);
    primitive(mesh,tire,Rubber);
    primitive(mesh,new CircleGeometry(.122,radials).rotateY(side*Math.PI/2).translate(x+side*.097,.246,.49),Metal);
    primitive(mesh,new BoxGeometry(.087,.61,.15).rotateZ(side*-.33).translate(side*1.065,.586,.49),Metal);
  }
  primitive(mesh,new CylinderGeometry(.112,.112,.104,radials-2,1).rotateZ(Math.PI/2).translate(0,.112,-2.79),Rubber);
}

function cabinFrame(mesh:Builder){
  // The same outline reads from outside and from the pilot's point of view.
  for(const side of [-1,1]){
    primitive(mesh,new BoxGeometry(.09,.83,.102).rotateX(-.32).translate(side*.455,1.44,1.175),Console);
    primitive(mesh,new BoxGeometry(.076,.69,.092).rotateZ(side*.21).translate(side*.506,1.327,-.278),Console);
    primitive(mesh,new BoxGeometry(.075,.086,1.96).translate(side*.484,1.261,.43),Linen);
    primitive(mesh,new BoxGeometry(.077,.069,1.36).translate(side*.327,1.769,.335),Linen);
  }
  primitive(mesh,new BoxGeometry(.77,.077,.089).translate(0,1.746,1.02),Console);
}

export function createAircraftGeometry(level:AirframeLevel){
  const far=level==='far', near=level==='near'||level==='cockpit';
  const mesh:Builder={positions:[],finish:[],indices:[],fixedNormals:[]};
  const radial=far?6:near?12:9;
  tube(mesh,near?fuselage:shortSection,radial,Linen);
  if(level!=='cockpit')tube(mesh,far?farWindow:near?windowSection:mediumWindow,radial,Window);
  if(!far)cowlingStripe(mesh,near?3:2);
  for(const side of [-1,1]){
    foil(mesh,far?[wing[0],wing[3],wing[5]]:near?wing:[wing[0],wing[2],wing[3],wing[5]],far?4:near?9:6,side);
    foil(mesh,far?[stabilizer[0],stabilizer[3]]:stabilizer,far?4:6,side);
    if(!far)primitive(mesh,new BoxGeometry(.09,.067,.139).translate(side*5.345,1.045,.487),side<0?LeftLight:RightLight);
  }
  foil(mesh,far?[rudder[0],rudder[2],rudder[4]]:rudder,far?4:near?8:6,1,true);
  tube(mesh,far?[spinner[0],spinner[2]]:spinner,far?4:near?12:8,Metal);
  if(!far)landingGear(mesh,level);
  if(near)cabinFrame(mesh);
  if(level==='cockpit'){
    primitive(mesh,new BoxGeometry(1.02,.205,.15).rotateX(-.18).translate(0,1.31,1.28),Console);
    primitive(mesh,new BoxGeometry(.44,.24,.16).rotateX(-.1).translate(0,1.245,.99),Rubber);
  }
  const geometry=new BufferGeometry();
  geometry.setAttribute('position',new Float32BufferAttribute(mesh.positions,3));
  geometry.setAttribute('surfaceStyle',new Float32BufferAttribute(mesh.finish,1));
  geometry.setIndex(mesh.indices);
  geometry.computeVertexNormals();
  const normal=geometry.getAttribute('normal');
  for(const face of mesh.fixedNormals)normal.setXYZ(face.index,...face.normal);
  geometry.computeBoundingSphere();
  geometry.computeBoundingBox();
  return geometry;
}
