import {BufferGeometry, Float32BufferAttribute} from 'three';

export const bodyStyles = {
  Courier: {width: 1.98, length: 4.35, roof: 1.54, belt: .97, front: .48, rear: -.85, screen: 1.01, deck: -1.57},
  Wagon: {width: 2.04, length: 4.55, roof: 1.68, belt: 1.02, front: .52, rear: -1.63, screen: 1.04, deck: -2.03},
  Pickup: {width: 2.04, length: 4.55, roof: 1.68, belt: 1.02, front: .52, rear: -.50, screen: 1.04, deck: -.73},
  Sprint: {width: 1.97, length: 4.25, roof: 1.39, belt: .90, front: .45, rear: -.75, screen: 1.01, deck: -1.53},
  GT: {width: 2.02, length: 4.40, roof: 1.37, belt: .89, front: .20, rear: -.91, screen: .88, deck: -1.65},
  Patrol: {width: 2.02, length: 4.42, roof: 1.56, belt: .98, front: .48, rear: -.94, screen: 1.00, deck: -1.58},
  Bus: {width: 2.70, length: 8.44, roof: 2.82, belt: 1.82, front: 3.34, rear: -3.92, screen: 4.07, deck: -4.07},
} as const;

export const vehicleShellKinds = ['Courier', 'Wagon', 'Sprint', 'GT', 'Patrol'] as const;
export type VehicleShellKind = typeof vehicleShellKinds[number] | 'Pickup';

type Point = readonly [x:number, y:number, z:number];
type Surface = (u:number, v:number) => Point;
const lerp = (a:number,b:number,t:number) => a + (b-a)*t;
const clampUnit = (t:number) => Math.max(0, Math.min(1,t));
const smooth = (t:number) => {const u=clampUnit(t); return u*u*(3-2*u);};
const hood = {
  Courier:{nose:.123, tail:.062, flare:.018, camber:.084, roofWidth:.79, rearShoulder:.86},
  Wagon:{nose:.103, tail:.025, flare:.008, camber:.059, roofWidth:.81, rearShoulder:.91},
  Pickup:{nose:.103, tail:.025, flare:.008, camber:.059, roofWidth:.81, rearShoulder:.91},
  Sprint:{nose:.130, tail:.055, flare:.005, camber:.117, roofWidth:.79, rearShoulder:.90},
  GT:{nose:.148, tail:.067, flare:.015, camber:.130, roofWidth:.77, rearShoulder:.93},
  Patrol:{nose:.124, tail:.060, flare:.010, camber:.077, roofWidth:.80, rearShoulder:.88},
} as const;

class ShellMesh {
  private readonly positions:number[] = [];
  private readonly faces:number[] = [];
  private readonly styles:number[] = [];
  private readonly panelNormals=new Map<number,Point>();
  vertex([x,y,z]:Point, style:number, normal?:Point) {
    const index=this.styles.length;
    this.positions.push(x,y,z);
    this.styles.push(style);
    if(normal)this.panelNormals.set(index,normal);
    return index;
  }
  face(a:number,b:number,c:number) {this.faces.push(a,b,c);}
  strip(surface:Surface, columns:number, rows:number, style:number, reverse=false, normal?:Surface) {
    const origin=this.styles.length;
    const stride=columns+1;
    for(let row=0;row<=rows;row++) for(let column=0;column<=columns;column++) {
      const u=column/columns,v=row/rows;
      this.vertex(surface(u,v),style,normal?.(u,v));
    }
    for(let v=0;v<rows;v++) for(let u=0;u<columns;u++) {
      const a=origin+v*stride+u,b=a+stride,c=a+1,d=b+1;
      if(reverse){this.face(a,c,b);this.face(c,d,b);}
      else{this.face(a,b,c);this.face(c,b,d);}
    }
  }
  finish() {
    const geometry=new BufferGeometry();
    geometry.setAttribute('position',new Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('surfaceStyle',new Float32BufferAttribute(this.styles,1));
    geometry.setIndex(this.faces);
    geometry.computeVertexNormals();
    const normal=geometry.getAttribute('normal');
    for(const [index,point] of this.panelNormals)normal.setXYZ(index,...point);
    geometry.computeBoundingSphere();
    return geometry;
  }
}

// Keep the contour indexed along the entire length. The curved upper shoulder rolls into the rocker,
// while the flare and lower cutouts follow the wheel centers used by the driving model.
const bodyContour = [
  [0,1], [.51,.991], [.78,.955], [.929,.837], [.985,.667], [1,.433], [.978,.218], [.920,.062], [.75,0],
  [0,0], [-.75,0], [-.920,.062], [-.978,.218], [-1,.433], [-.985,.667], [-.929,.837], [-.78,.955], [-.51,.991],
] as const;
const curbContour = new Set([0,2,3,4,6,7,9,11,12,14,15,16]);

/**
 * High/Ultra section: a Catmull-Rom midpoint is inserted along each rounded shoulder/tumblehome
 * segment (bottom flats are left alone), so the roll-over from roof to rocker reads as a curve.
 */
export const smoothBodyContour:readonly (readonly [number,number])[]=(()=>{
  const n=bodyContour.length,out:[number,number][]=[];
  const at=(i:number)=>bodyContour[(i+n)%n];
  for(let i=0;i<n;i++){
    const p1=at(i),p2=at(i+1);
    out.push([p1[0],p1[1]]);
    const round=(i>=1&&i<=6)||(i>=11&&i<=16);
    if(!round)continue;
    const p0=at(i-1),p3=at(i+2);
    const mid=(k:0|1)=>(-p0[k]+9*p1[k]+9*p2[k]-p3[k])/16;
    out.push([Math.max(-1,Math.min(1,mid(0))),Math.max(0,Math.min(1,mid(1)))]);
  }
  return out;
})();

function body(mesh:ShellMesh, kind:VehicleShellKind, compact=false, curb=false, smoothed=false) {
  const {belt, width,length,screen,deck}=bodyStyles[kind];
  const {nose,tail,flare,rearShoulder}=hood[kind];
  const end=length/2, axle=length*.306;
  const stations=[-end,-end+.11,-end+.22,deck,-.75,0,.73,screen,end-.22,end-.11,end];
  for(const center of [-axle,axle]) for(const u of smoothed?[-1,-.62,0,.62,1]:compact?[-1,0,1]:[-1,-.84,-.53,0,.53,.84,1]) stations.push(center+.411*u);
  stations.sort((a,b)=>a-b);
  if(smoothed){
    // Break up the long flat spans (hood, cabin, deck) with midpoints so the profile bends smoothly.
    for(let i=stations.length-2;i>=0;i--){
      if(stations[i+1]-stations[i]>.62)stations.splice(i+1,0,(stations[i]+stations[i+1])/2);
    }
  }
  const profileContour=smoothed?smoothBodyContour:curb?bodyContour.filter((_,index)=>curbContour.has(index)):
    compact?bodyContour.filter((_,index)=>index%2===0):bodyContour;
  const section=profileContour.length;
  for(const z of stations) {
    const nearWheel=Math.abs(Math.abs(z)-axle);
    const arch=Math.sqrt(Math.max(0,.411**2-nearWheel**2));
    const wheelFlare=flare*Math.exp(-7.6*nearWheel**2);
    const frontBlend=smooth((z-screen)/(end-screen));
    const backBlend=smooth((deck-z)/(deck+end));
    const rearTaper=1-(1-rearShoulder)*backBlend;
    const halfWidth=width*.5*(rearTaper-.112*frontBlend)+wheelFlare;
    const top=belt+.023-(nose*frontBlend+tail*backBlend);
    const lower=.315+.101*(backBlend+frontBlend);
    for(const [x,profile] of profileContour) {
      const atWheel=smooth((Math.abs(x)-.71)/.275);
      const lip=arch*atWheel;
      const lift=Math.max(0,.37+lip-lower)*smooth(lip/.12);
      const longitudinalSweep=(z>0 ? -.158*frontBlend : .105*backBlend)*x*x;
      mesh.vertex([x*halfWidth,lerp(lower+lift,top,profile),z+longitudinalSweep],0);
    }
  }
  for(let i=0;i<stations.length-1;i++) for(let j=0;j<section;j++) {
    const a=i*section+j,c=i*section+(j+1)%section;
    mesh.face(a,a+section,c);
    mesh.face(c,a+section,c+section);
  }
  // Paint wraps onto the end panels so the bumper and lamps sit in front of a solid silhouette.
  const backCenter=mesh.vertex([0,belt-.28,-end+.012],0);
  const frontCenter=mesh.vertex([0,belt-.28,end-.015],0);
  const last=(stations.length-1)*section;
  for(let j=0;j<section;j++) {
    mesh.face(backCenter,j,(j+1)%section);
    mesh.face(frontCenter,last+(j+1)%section,last+j);
  }
}

/** Lay a sealed window into a panel with a thin contrasting gasket and rounded corners. */
function insetWindow(mesh:ShellMesh, surface:Surface, columns:number, rows:number, reverse:boolean, sideWindow=false) {
  const bottom=sideWindow?.13:.087, top=sideWindow?.87:.916;
  const left=sideWindow?.079:.116, right=sideWindow?.938:.884;
  const round=(v:number)=>.038*(1-Math.sin(v*Math.PI));
  type UV=readonly [number,number];
  type WindowBand=(u:number,v:number)=>UV;
  const full:WindowBand=(u,v)=>[u,v];
  const frame:WindowBand=(u,v)=>[lerp(left+round(v),right-round(v),u),lerp(bottom,top,v)];
  const glass:WindowBand=(u,v)=>frame(.024+.952*u,.038+.924*v);
  const border:UV[]=[];
  for(let i=0;i<columns;i++)border.push([i/columns,0]);
  for(let i=0;i<rows;i++)border.push([1,i/rows]);
  for(let i=0;i<columns;i++)border.push([1-i/columns,1]);
  for(let i=0;i<rows;i++)border.push([0,1-i/rows]);
  const sign=reverse?-1:1;
  const normal:Surface=(u,v)=>{
    const [ax,ay,az]=surface(u-.0005,v),[bx,by,bz]=surface(u+.0005,v);
    const [cx,cy,cz]=surface(u,v-.0005),[dx,dy,dz]=surface(u,v+.0005);
    const ux=bx-ax,uy=by-ay,uz=bz-az,vx=dx-cx,vy=dy-cy,vz=dz-cz;
    const x=vy*uz-vz*uy,y=vz*ux-vx*uz,z=vx*uy-vy*ux;
    const unit=sign/Math.hypot(x,y,z);
    return [x*unit,y*unit,z*unit];
  };
  // All three bands use the same boundary samples. The seams split only the
  // material category, with normals taken from the continuous bowed panel.
  for(const [outer,inner,style] of [[full,frame,0],[frame,glass,2]] as const){
    const rims=border.map(([x,y])=>{
      const out=outer(x,y),inside=inner(x,y);
      return [mesh.vertex(surface(...out),style,normal(...out)),mesh.vertex(surface(...inside),style,normal(...inside))];
    });
    for(let i=0;i<rims.length;i++){
      const [a,b]=rims[i],[c,d]=rims[(i+1)%rims.length];
      if(reverse){mesh.face(a,c,b);mesh.face(c,d,b);}
      else{mesh.face(a,b,c);mesh.face(c,b,d);}
    }
  }
  mesh.strip((u,v)=>surface(...glass(u,v)),columns,rows,1,reverse,(u,v)=>normal(...glass(u,v)));
}

function cabin(mesh: ShellMesh, kind:VehicleShellKind, compact=false, curb=false, shortCab=false) {
  const {width,roof,belt,front,screen}=bodyStyles[kind];
  const rear=shortCab?-.50:bodyStyles[kind].rear;
  const deck=shortCab?-.73:bodyStyles[kind].deck;
  const {camber,roofWidth}=hood[kind];
  const half=width*.5;
  const rearDoor=kind==='Wagon'?.536:.45;
  const roofPoint:Surface=(u,v)=>{
    const n=2*u-1, cross=n*n;
    const crown=1-cross;
    const crest=.993+(.054+(kind==='Wagon'?.0:.022))*Math.sin(v*Math.PI);
    return [n*half*roofWidth*crest,roof+camber*(crown-.49)-.043*(2*v-1)**2,
      lerp(rear,front,v)+(1-2*v)*cross*.081];
  };
  // The roof's length samples match both side window rims at the pillars.
  mesh.strip((u,v)=>roofPoint(u,v<=.5?rearDoor*2*v:lerp(rearDoor,1,2*v-1)),curb?4:compact?3:6,compact?4:8,0);
  for(const rearEnd of [true,false]) {
    const end=rearEnd?0:1, z=rearEnd?deck:screen;
    const windshield:Surface=(u,v)=>{
      const [x,y,upperZ]=roofPoint(u,end);
      const n=2*u-1, bow=1-n*n;
      const lowerX=n*half*(rearEnd?.906:.896);
      const lowerY=belt-.036+.032*bow;
      const lowerZ=z+(rearEnd?1:-1)*.064*n*n;
      const bulge=Math.sin(v*Math.PI)*bow;
      return [lerp(lowerX,x,v),lerp(lowerY,y,v)+.029*bulge,lerp(lowerZ,upperZ,v)+(rearEnd?-1:1)*.066*bulge];
    };
    insetWindow(mesh,windshield,curb?4:compact?3:6,compact?2:4,!rearEnd);
  }
  for (const side of [-1,1]) {
    const sideGlass:Surface=(u,v)=>{
      const [x,y,z]=roofPoint(side===1?1:0,u);
      const crown=Math.sin(u*Math.PI);
      const lowerX=side*half*lerp(.906,.896,u);
      const lowerZ=lerp(deck+.064,screen-.064,u);
      return [lerp(lowerX,x,v)+side*.026*Math.sin(v*Math.PI)*crown,
        lerp(belt-.036,y,v),lerp(lowerZ,z,v)];
    };
    for(const [from,to] of [[0,rearDoor],[rearDoor,1]]) {
      insetWindow(mesh,(u,v)=>sideGlass(lerp(from,to,u),v),compact?2:4,compact?2:3,side===-1,true);
    }
  }
}

/** A single bounded trim-and-body batch per model; all coordinates are in vehicle-local metres. */
export function createVehicleShell(kind:VehicleShellKind) {
  if(kind==='Pickup')return createSmoothPickupShell();
  const mesh=new ShellMesh();
  body(mesh,kind);
  cabin(mesh,kind);
  return mesh.finish();
}

// Reuse the original proportions at the software distances, with fewer side
// sections and recessed glazing panels. Lamps and moving wheels remain separate.
export function createCompactVehicleShell(kind:VehicleShellKind) {
  if(kind==='Pickup')return createCompactPickupShell(false);
  const mesh=new ShellMesh();
  body(mesh,kind,true);
  cabin(mesh,kind,true);
  return mesh.finish();
}

/** Smooth the close curb silhouette while keeping the lightweight wheel-arch stations. */
export function createCurbVehicleShell(kind:VehicleShellKind) {
  const mesh=new ShellMesh();
  body(mesh,kind,true,true);
  cabin(mesh,kind,true,true);
  return mesh.finish();
}

/** High/Ultra parked-car hull: the curb station set with a smoothed cross-section. */
export function createSmoothVehicleShell(kind:VehicleShellKind) {
  const mesh=new ShellMesh();
  body(mesh,kind,true,false,true);
  cabin(mesh,kind,false,false);
  return mesh.finish();
}

/** Smoothed utility-truck hull with the short cab. */
export function createSmoothPickupShell() {
  const mesh=new ShellMesh();
  body(mesh,'Wagon',true,false,true);
  cabin(mesh,'Wagon',false,false,true);
  return mesh.finish();
}

/** An open utility bed retains its short cab when the full parked model is out of range. */
export function createCompactPickupShell(curb:boolean) {
  const mesh=new ShellMesh();
  body(mesh,'Wagon',true,curb);
  cabin(mesh,'Wagon',true,curb,true);
  return mesh.finish();
}

export function vehicleFasciaDepth(kind:VehicleShellKind, x:number, front:boolean) {
  const {width,length}=bodyStyles[kind];
  const lateral=x/(width*.5*(front?.888:hood[kind].rearShoulder));
  const inset=(front?.158:.105)*lateral*lateral;
  return (length/2-inset)*(front?1:-1);
}
