// Round three, Package B: every object this package places on the ground,
// for tools/r3-keepout.test.mjs. Keep this module free of three.js imports so the
// test can bundle it; the package's own code builds its placements from it.
//
// Three lamp families, all original designs:
//  - 'cobra': a 9.4 m galvanised pole with a mast arm and a cobra-head luminaire,
//    every 45 m on alternating sides of the three 18 m arterials (Walton Blvd /
//    US-71B, 14th Street, Tiger Boulevard). Warm high-pressure-sodium tint.
//  - 'post': the downtown cast-iron globe post continued along Main Street and
//    Central Avenue beyond the downtown box, on the same 32 m rhythm and kerb offset
//    as city.ts. Warm white.
//  - 'corner': one shorter pole with a small cobra head at each junction of the
//    9 m streets, set back from the kerb corner along one street.
import {buildingNear, edges, nodes, tireRoadDistance, type MapEdge} from '../world/mapData';
import {ground, junctionCornerClearance, kerbClearance, type KeepoutSite, type Rect} from '../world/r3Sites';

export type LampKind='cobra'|'post'|'corner';
export type LampSite=Readonly<{
  kind:LampKind;
  /** Pole foot. */
  x:number;z:number;
  /** Luminaire, over the carriageway for the two mast-arm families. */
  headX:number;headZ:number;headY:number;
  /** Yaw of the arm (three.js Y rotation of local +z), pointing from the pole to the head. */
  yaw:number;
  color:number;
  street:string;
}>;

/** Solid radius of each pole family (metres). */
export const poleRadius:Record<LampKind,number>={cobra:.17,post:.2,corner:.14};
export const lampHeight:Record<LampKind,number>={cobra:9.4,post:5,corner:7.6};
export const lampTint:Record<LampKind,number>={cobra:0xffb867,post:0xffe2b0,corner:0xffd29a};
export const armReach:Record<LampKind,number>={cobra:2.5,post:0,corner:1.9};

const byId=new Map(nodes.map(n=>[n.id,n]));
const inRect=(r:Rect,x:number,z:number)=>x>=r.x0&&x<=r.x1&&z>=r.z0&&z<=r.z1;
const segDistance=(x:number,z:number,ax:number,az:number,bx:number,bz:number)=>{
  const dx=bx-ax,dz=bz-az,t=Math.max(0,Math.min(1,((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz||1)));
  return Math.hypot(x-ax-t*dx,z-az-t*dz);
};
const trails=edges.filter(e=>e.kind==='trail').map(e=>({e,a:byId.get(e.a)!,b:byId.get(e.b)!}));
const trailBand=(x:number,z:number)=>ground.C.trailBands.some(band=>trails.some(({e,a,b})=>
  e.name===band.trail&&segDistance(x,z,a.x,a.z,b.x,b.z)<=band.halfWidth+band.band+.5));
type Strip=Readonly<{axis:'x'|'z';at:number;from:number;to:number;along0:number;along1:number}>;
const inStrip=(s:Strip,x:number,z:number)=>{
  const across=s.axis==='x'?Math.abs(x-s.at):Math.abs(z-s.at),along=s.axis==='x'?z:x;
  return along>=s.along0&&along<=s.along1&&across>=s.from&&across<=s.to;
};

// Junction kerb corners, found the way the keep-out test finds them.
const corners:{x:number;z:number}[]=[];
const junctions:{x:number;z:number;halfX:number;halfZ:number;maxWidth:number;id:string}[]=[];
for(const node of nodes){
  let halfX=0,halfZ=0,maxWidth=0;
  for(const e of edges){
    if(e.kind!=='street'||(e.a!==node.id&&e.b!==node.id))continue;
    const a=byId.get(e.a)!,b=byId.get(e.b)!;
    if(a.x===b.x)halfX=Math.max(halfX,e.width/2);
    else if(a.z===b.z)halfZ=Math.max(halfZ,e.width/2);
    maxWidth=Math.max(maxWidth,e.width);
  }
  if(!halfX||!halfZ)continue;
  junctions.push({x:node.x,z:node.z,halfX,halfZ,maxWidth,id:node.id});
  for(const sx of [-1,1])for(const sz of [-1,1])corners.push({x:node.x+sx*halfX,z:node.z+sz*halfZ});
}
const cornerCells=new Map<string,{x:number;z:number}[]>();
for(const c of corners){
  const key=`${Math.floor(c.x/50)}:${Math.floor(c.z/50)}`;
  const cell=cornerCells.get(key);if(cell)cell.push(c);else cornerCells.set(key,[c]);
}
function cornerDistance(x:number,z:number){
  let best=Infinity;
  for(let i=-1;i<=1;i++)for(let j=-1;j<=1;j++)for(const c of cornerCells.get(`${Math.floor(x/50)+i}:${Math.floor(z/50)+j}`)??[]){
    best=Math.min(best,Math.hypot(c.x-x,c.z-z));
  }
  return best;
}

/** True where this package may stand a pole of the given radius (keep-out rules plus margins). */
export function poleClear(x:number,z:number,radius:number){
  const plane=ground.A.plane;
  if(x<plane.x0+40||x>plane.x1-40||z<plane.z0+40||z>plane.z1-40)return false;
  if(tireRoadDistance(x,z)-radius<kerbClearance+.15)return false;
  if(cornerDistance(x,z)-radius<junctionCornerClearance+.4)return false;
  // I-49 and its ramps cross the arterials on their own structures.
  if(x>-1700&&x<-1380)return false;
  if(Object.values(ground.A.forests).some(r=>inRect(r,x,z)))return false;
  const shared=ground.kerbStrip.some(s=>inStrip(s,x,z));
  if(!shared){
    if(Object.values(ground.C.rects).some(r=>inRect(r,x,z)))return false;
    if(inStrip(ground.C.mainStreetSidewalks,x,z)||inStrip(ground.C.waltonLots,x,z))return false;
    if(ground.D.parkingLanes.some(s=>inStrip(s,x,z)))return false;
  }
  if(trailBand(x,z))return false;
  if(buildingNear(x,z,1.6,1.6))return false;
  return true;
}

function edgeFrame(e:MapEdge){
  const a=byId.get(e.a)!,b=byId.get(e.b)!;
  const dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
  return {a,b,len,ex:dx/len,ez:dz/len};
}

function build():LampSite[]{
  const out:LampSite[]=[];
  const taken=(x:number,z:number,gap:number)=>out.some(l=>Math.abs(l.x-x)<gap&&Math.abs(l.z-z)<gap&&Math.hypot(l.x-x,l.z-z)<gap);
  const push=(kind:LampKind,street:string,x:number,z:number,nx:number,nz:number)=>{
    if(!poleClear(x,z,poleRadius[kind])||taken(x,z,kind==='corner'?14:20))return false;
    // The arm reaches toward the carriageway (against the outward normal nx,nz).
    const reach=armReach[kind],headX=x-nx*reach,headZ=z-nz*reach;
    out.push({kind,x,z,headX,headZ,headY:lampHeight[kind],yaw:Math.atan2(-nx,-nz),color:lampTint[kind],street});
    return true;
  };
  // Arterials: cobra heads every 45 m along the whole street, alternating sides,
  // 1.3 m behind the kerb; the other side where the first is blocked.
  for(const name of ['Walton Blvd / US-71B','14th Street','Tiger Boulevard']){
    const parts=edges.filter(e=>e.name===name&&e.kind==='street').map(edgeFrame);
    const alongX=parts.every(p=>p.a.z===p.b.z);
    const lo=Math.min(...parts.map(p=>alongX?Math.min(p.a.x,p.b.x):Math.min(p.a.z,p.b.z)));
    const hi=Math.max(...parts.map(p=>alongX?Math.max(p.a.x,p.b.x):Math.max(p.a.z,p.b.z)));
    const at=alongX?parts[0].a.z:parts[0].a.x,offset=9+1.3;
    for(let s=Math.ceil(lo/45)*45;s<=hi;s+=45){
      if(!parts.some(p=>alongX?s>=Math.min(p.a.x,p.b.x)&&s<=Math.max(p.a.x,p.b.x):s>=Math.min(p.a.z,p.b.z)&&s<=Math.max(p.a.z,p.b.z)))continue;
      const first=(Math.round(s/45)%2+2)%2?1:-1;
      // Near a junction the slot slides along the street (up to 14 m) before giving up.
      placing:for(const shift of [0,8,-8,14,-14]){
        const at2=s+shift;
        if(!parts.some(p=>alongX?at2>=Math.min(p.a.x,p.b.x)&&at2<=Math.max(p.a.x,p.b.x):at2>=Math.min(p.a.z,p.b.z)&&at2<=Math.max(p.a.z,p.b.z)))continue;
        for(const side of [first,-first]){
          const x=alongX?at2:at+side*offset,z=alongX?at+side*offset:at2;
          if(push('cobra',name,x,z,alongX?0:side,alongX?side:0))break placing;
        }
      }
    }
  }
  // Main Street and Central Avenue beyond the downtown box: the city.ts lamp rhythm.
  for(const name of ['Main Street','Central Avenue']){
    for(const e of edges){
      if(e.name!==name)continue;
      const {a,len,ex,ez}=edgeFrame(e),nx=ez,nz=-ex;
      for(let t=20;t<len-12;t+=32){
        const side=Math.floor(t/32)%2?1:-1,offset=(e.width/2+1.3)*side;
        const x=a.x+ex*t+nx*offset,z=a.z+ez*t+nz*offset;
        if(Math.abs(x)<250&&Math.abs(z)<240)continue;
        push('post',name,x,z,nx*side,nz*side);
      }
    }
  }
  // 9 m junctions: one lamp, set back along one street from a hashed corner.
  for(const j of junctions){
    if(j.maxWidth>9.5)continue;
    if(Math.abs(j.x)<260&&Math.abs(j.z)<250)continue;
    let hash=7;for(const c of j.id)hash=(Math.imul(hash,31)+c.charCodeAt(0))>>>0;
    for(let attempt=0;attempt<8;attempt++){
      const k=(hash+attempt)%4,sx=k&1?1:-1,sz=k&2?1:-1,alongZ=((hash>>>3)+(attempt>>2))%2===0;
      const placed=alongZ?push('corner','junction',j.x+sx*(j.halfX+1.3),j.z+sz*(j.halfZ+7.2),sx,0):
        push('corner','junction',j.x+sx*(j.halfX+7.2),j.z+sz*(j.halfZ+1.3),0,sz);
      if(placed)break;
    }
  }
  return out;
}

export const lamps:readonly LampSite[]=build();

export const sites:readonly KeepoutSite[]=lamps.map(l=>({x:l.x,z:l.z,radius:poleRadius[l.kind],solid:true,label:`${l.kind} lamp, ${l.street}`}));
