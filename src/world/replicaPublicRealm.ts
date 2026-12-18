import {
  BufferGeometry, Color, Float32BufferAttribute, Mesh, MeshStandardMaterial,
} from 'three';
import type {Navigation, XZ} from './BentonvilleStream';
import type {ParkedAppearance} from './replicaParkedArtwork';
import {marketVehicleLength, marketVehicleWidth} from './replicaMarketParking';
import {residentialGarage} from './replicaResidentialFronts';

type Point = {x: number; z: number};
type Span = {a: XZ; b: XZ};
type SurfacePoint = Point & {y: number; across: number; along: number};
type SurfaceColor = {base: Color; type: number};
type Ground = (x: number, z: number) => number;
type Clear = (x: number, z: number) => boolean;
type Realm = keyof typeof replicaPublicRealms;

function project(x: number, z: number, {a,b}: Span) {
  const dx=b[0]-a[0], dz=b[1]-a[1];
  const amount=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz||1)));
  return {amount, distance: Math.hypot(x-a[0]-amount*dx,z-a[1]-amount*dz)};
}

export const replicaPublicRealms = {
  market: {tile:'1_0',x:1385,z:-13,range:180},
  marketOpposite: {tile:'1_0',x:1437,z:10,range:195},
  neighborhood: {tile:'-1_-1',x:-805,z:-1216,range:132},
  neighborhoodNorth: {tile:'-1_-1',x:-808,z:-1311,range:185},
  downtownEast: {tile:'0_-1',x:599,z:-985,range:155},
} as const;

const marketPaths = new Set([11156,11157,11158,11159]);
const neighborhoodRoads = new Set([5823,5824]);
const marketOppositeRoads = new Set([11871,11872,11781,11782]);
const neighborhoodNorthRoads = new Set([7445,5837,5840]);
const downtownPaths = new Set([12354,12355,12391,12392,12431,12436,12458]);
const concrete = {base:new Color(0xb5afa0),type:0};
const plaza = {base:new Color(0xa7957e),type:1};
const marketBrick = {base:new Color(0xa58269),type:1};
const curb = {base:new Color(0xbbb5a8),type:2};
const asphalt = {base:new Color(0x545856),type:3};
const paint = {base:new Color(0xd6cbb2),type:4};
const cars = [0x555f68,0xb8ada1,0x436b61,0x8d817a,0x8a5342,0xc5c7c6] as const;
const bayHalfLength=2.87;
const bayWalkShoulder=.38;
const bayWalkTaper=5.6;
const bayWalkOffset=2.37;

/**
 * Ground-conforming, original pavement on the existing street alignments.
 * Blocks, the curb face and marked bays share one mesh and material.
 */
export function replicaPublicRealm(nav: Navigation, realm: Realm, focus: Point, ground: Ground, clear: Clear) {
  const site=replicaPublicRealms[realm];
  if(nav.id!==site.tile)return;
  const positions:number[]=[],colors:number[]=[],uv:number[]=[],styles:number[]=[],index:number[]=[];
  const parking:ParkedAppearance[]=[];
  const nearby=(span:Span)=>project(site.x,site.z,span).distance<118;
  const roads=nav.roads.filter(nearby);
  const walks=nav.sidewalks.filter(nearby);
  const crossings=walks.filter(path=>path.kind==='crossing');
  const doors=nav.doors.filter(({point})=>Math.hypot(point[0]-site.x,point[2]-site.z)<120);
  const controls=nav.controls.filter(({at})=>Math.hypot(at[0]-site.x,at[1]-site.z)<120);
  const offRoad=({x,z}:Point,gap=.09)=>roads.every(road=>project(x,z,road).distance>road.width*.5+gap);
  const offCrossing=({x,z}:Point)=>crossings.every(path=>project(x,z,path).distance>path.width*.5+1.0);

  function quad(corners:readonly SurfacePoint[], style:SurfaceColor, flip=false) {
    const start=positions.length/3;
    const tint=style.type===4?1 : .965+.043*Math.sin(corners[0].along*1.33+corners[0].across*.71);
    for(const p of corners){
      positions.push(p.x,p.y,p.z);
      colors.push(style.base.r*tint,style.base.g*tint,style.base.b*tint);
      uv.push(p.along,p.across);
      styles.push(style.type);
    }
    if(flip)index.push(start,start+2,start+1,start,start+3,start+2);
    else index.push(start,start+1,start+2,start,start+2,start+3);
  }

  function local({a,b}:Span) {
    const length=Math.hypot(b[0]-a[0],b[1]-a[1]);
    const tx=(b[0]-a[0])/length,tz=(b[1]-a[1])/length;
    const flat=(along:number,across:number):Point=>({x:a[0]+tx*along-tz*across,z:a[1]+tz*along+tx*across});
    const at=(along:number,across:number,rise:number):SurfacePoint=>{
      const p=flat(along,across);
      return {...p,along,across,y:ground(p.x,p.z)+rise};
    };
    return {length,flat,at,tx,tz};
  }

  function useGround(points:readonly SurfacePoint[], check:Point, tolerance:number) {
    return points.every(p=>Number.isFinite(p.y)&&offRoad(p)&&offCrossing(p))&&
      Math.max(...points.map(p=>p.y))-Math.min(...points.map(p=>p.y))<tolerance&&clear(check.x,check.z);
  }

  function sidewalk(span:Span,from:number,to:number,inner:number,outer:number,style:SurfaceColor,
    driveways:readonly number[] = [], pullouts:readonly number[] = []) {
    const {at,flat}=local(span);
    const high=(along:number)=>driveways.some(u=>Math.abs(u-along)<1.85)?.032:.087;
    const flip=outer>inner;
    const shift=(along:number)=>{
      // Keep the full slab width behind the stalls and ease back into the
      // curb line. Blending the tapers keeps adjacent bays from forming a cusp.
      let remaining=1;
      for(const center of pullouts){
        const distance=Math.abs(center-along)-bayHalfLength-bayWalkShoulder;
        const t=Math.max(0,Math.min(1,distance/bayWalkTaper));
        remaining*=t*t*(3-2*t);
      }
      return Math.sign(inner)*bayWalkOffset*(1-remaining);
    };
    for(let start=from;start<to-.04;start+=1.32){
      const end=Math.min(start+1.32,to);
      const fromOffset=shift(start),toOffset=shift(end);
      const insideA=inner+fromOffset,insideB=inner+toOffset;
      const points=[at(start,insideA,high(start)),at(end,insideB,high(end)),
        at(end,outer+toOffset,high(end)),at(start,outer+fromOffset,high(start))];
      if(!useGround(points,flat((start+end)*.5,(inner+outer+fromOffset+toOffset)*.5),.42))continue;
      quad(points,style,flip);
      if(style.type===1)continue;
      // Short vertical returns read as curb stones even against a similarly colored roadway.
      const foot0=at(start,insideA,.008),foot1=at(end,insideB,.008);
      quad([foot0,foot1,points[1],points[0]],curb,flip);
    }
  }

  function bay(span:Span,along:number,across:number,id:number) {
    const {at,flat,tx,tz}=local(span), p=flat(along,across);
    const close=doors.some(({point})=>Math.hypot(point[0]-p.x,point[2]-p.z)<5) ||
      controls.some(({at})=>Math.hypot(at[0]-p.x,at[1]-p.z)<8) ||
      parking.some(car=>Math.hypot(car.x-p.x,car.z-p.z)<marketVehicleLength+1);
    if(close)return false;
    const a=along-bayHalfLength,b=along+bayHalfLength,c=across-1.23,d=across+1.23;
    const valid=({x,z}:Point)=>offRoad({x,z},.43)&&offCrossing({x,z})&&
      walks.every(path=>project(x,z,path).distance>path.width*.5+.46)&&clear(x,z);
    if(![p,flat(a,c),flat(a,d),flat(b,c),flat(b,d),flat(along,c),flat(along,d)].every(valid))return false;
    const points=[at(a,c,.033),at(b,c,.033),at(b,d,.033),at(a,d,.033)];
    if(!useGround(points,p,.45))return false;
    quad(points,asphalt,true);
    const paintStrip=(left:number,right:number,near:number,far:number)=>
      quad([at(left,near,.048),at(right,near,.048),at(right,far,.048),at(left,far,.048)],paint,true);
    paintStrip(a,a+.095,c+.27,d-.27);
    paintStrip(b-.095,b,c+.27,d-.27);
    const astride=across>0?c+.08:d-.18;
    paintStrip(a,b,astride,astride+.10);
    if(Math.hypot(p.x-focus.x,p.z-focus.z)>6.8){
      const colorId=realm==='market'?id^(id>>>3):id;
      parking.push({...p,id,y:ground(p.x,p.z)+.033,yaw:Math.atan2(tx,tz),color:cars[colorId%cars.length]});
    }
    return true;
  }

  if(realm==='market'){
    for(const path of walks){
      if(!marketPaths.has(path.id))continue;
      const {length,at,flat}=local(path);
      // Span the existing walk in one top surface. Its middle height keeps the
      // added width and the two shoulders level with the surveyed sidewalk.
      for(let start=.45;start<length-.54;start+=1.35){
        const end=Math.min(start+1.35,length-.45);
        const left=at(start,0,.067).y,right=at(end,0,.067).y;
        const points=[at(start,-1.29,.054),at(end,-1.29,.054),at(end,1.29,.054),at(start,1.29,.054)];
        points[0].y=points[3].y=Math.max(left,points[0].y,points[3].y);
        points[1].y=points[2].y=Math.max(right,points[1].y,points[2].y);
        if(!useGround(points,flat((start+end)*.5,0),.43))continue;
        quad(points,concrete,true);
        const nearLeft=at(start,-1.29,.015),farLeft=at(end,-1.29,.015);
        const nearRight=at(start,1.29,.015),farRight=at(end,1.29,.015);
        if(points[0].y-nearLeft.y<.24&&points[1].y-farLeft.y<.24)
          quad([nearLeft,farLeft,points[1],points[0]],curb,true);
        if(points[3].y-nearRight.y<.24&&points[2].y-farRight.y<.24)
          quad([nearRight,farRight,points[2],points[3]],curb);
      }
      if(path.id===11157){
        // Widen the pedestrian area into the verge around the park's seating.
        sidewalk(path,length-18.4,length-3.5,1.25,4.9,plaza);
      }else if(path.id===11158){
        // A small seating court meets the existing cross-path near the planter.
        sidewalk(path,.62,10.2,1.25,8.15,plaza);
      }
    }
    for(const road of roads){
      if(road.id!==11871&&road.id!==11872)continue;
      const length=local(road).length;
      for(let at=5;at<length-2.9;at+=6.4)bay(road,at,road.width*.5+1.78,21800+road.id+Math.round(at));
    }
  }else if(realm==='neighborhood'||realm==='neighborhoodNorth'){
    for(const road of roads){
      const original=realm==='neighborhood';
      if(!(original?neighborhoodRoads:neighborhoodNorthRoads).has(road.id))continue;
      const {length,flat}=local(road);
      const near=original?Math.max(2,project(-805,-1175,road).amount*length):8.6;
      const far=original?Math.min(length-2,project(-805,-1275,road).amount*length):Math.min(length-7,96);
      if(far<=near)continue;
      for(const sign of [-1,1]){
        const driveways:number[]=[];
        for(const door of doors){
          const {point}=door, entry=project(point[0],point[2],road), along=entry.amount*length;
          const edge=flat(along,sign);
          const center=flat(along,0);
          if(entry.distance>=27||
            (point[0]-center.x)*(edge.x-center.x)+(point[2]-center.z)*(edge.z-center.z)<=0)continue;
          driveways.push(along);
          const garage=residentialGarage(door);
          if(garage){
            const approach=project(garage.x+garage.nx*1.25,garage.z+garage.nz*1.25,road);
            driveways.push(approach.amount*length);
          }
        }
        const verge=road.width*.5+.36;
        const pullouts:number[]=[];
        const breaks=[near,...driveways.filter(u=>u>near&&u<far).sort((a,b)=>a-b),far];
        for(let i=1;i<breaks.length&&pullouts.length<2;i++){
          if(breaks[i]-breaks[i-1]<11.8)continue;
          const at=(breaks[i]+breaks[i-1])*.5;
          if(driveways.some(u=>Math.abs(u-at)<4.6))continue;
          // Local bays sit beyond the road edge and leave the original lanes free.
          const kind=original?37600:59000;
          if(bay(road,at,sign*(verge+1.38),kind+road.id*2+Math.round(at)*2+(sign===1?1:0)))pullouts.push(at);
        }
        sidewalk(road,near,far,sign*verge,sign*(verge+1.16),concrete,driveways,pullouts);
      }
    }
  }else if(realm==='marketOpposite'){
    for(const road of roads){
      if(!marketOppositeRoads.has(road.id))continue;
      const {length,flat}=local(road), edge=road.width*.5;
      for(let at=5.7;at<length-3.4;at+=8){
        const center=flat(at,edge+1.82);
        if(parking.length<8&&controls.every(({at})=>Math.hypot(at[0]-center.x,at[1]-center.z)>11))
          bay(road,at,edge+1.82,80000+road.id+Math.round(at));
      }
      sidewalk(road,2.4,length-1.65,edge+3.17,edge+5.05,concrete);
      if(road.id===11871||road.id===11872){
        // A brick apron joins the existing public walk to the surveyed
        // shop frontage. The curb, parking strip and crossing stay separate.
        sidewalk(road,3.4,length-2.1,edge+5.05,edge+8.31,marketBrick);
      }
    }
  }else{
    for(const path of walks){
      if(!downtownPaths.has(path.id))continue;
      const {length}=local(path);
      // Work with the existing garden and downtown sidewalk centers.
      sidewalk(path,1.4,length-1.3,-.84,.86,plaza);
    }
  }
  if(!index.length)return;
  const geometry=new BufferGeometry();
  geometry.setIndex(index);
  geometry.setAttribute('position',new Float32BufferAttribute(positions,3));
  geometry.setAttribute('color',new Float32BufferAttribute(colors,3));
  geometry.setAttribute('uv',new Float32BufferAttribute(uv,2));
  geometry.setAttribute('groundStyle',new Float32BufferAttribute(styles,1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return {geometry,parking};
}

export function replicaPublicRealmMesh(geometry:BufferGeometry) {
  const material=new MeshStandardMaterial({vertexColors:true,roughness:.87,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
  material.customProgramCacheKey=()=> 'replica-jointed-public-walk-beveled-sandstone-p41';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',`#include <common>
      attribute float groundStyle;
      varying vec2 vPublicWalk;
      varying vec2 vPublicWorld;
      varying float vGroundStyle;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vPublicWalk=uv;
        vPublicWorld=position.xz;
        vGroundStyle=groundStyle;`);
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>',`#include <common>
      varying vec2 vPublicWalk;
      varying vec2 vPublicWorld;
      varying float vGroundStyle;
      float publicGrain(vec2 point) {
        vec2 cell=floor(point);
        vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
        p+=dot(p,p.yzx+33.33);
        return fract((p.x+p.y)*p.z);
      }
      float stoneGrain(vec2 p) {
        vec2 cell=floor(p), blend=fract(p);
        blend=blend*blend*(3.-2.*blend);
        return mix(mix(publicGrain(cell),publicGrain(cell+vec2(1.,0.)),blend.x),
          mix(publicGrain(cell+vec2(0.,1.)),publicGrain(cell+1.),blend.x),blend.y);
      }`)
      .replace('#include <color_fragment>',`#include <color_fragment>
        float detail = 1.0-smoothstep(.025,.14,max(length(dFdx(vPublicWorld)),length(dFdy(vPublicWorld))));
        float grit = publicGrain(vPublicWorld*67.)*.62+publicGrain(vPublicWorld*23.)*.38-.5;
        float wear = stoneGrain(vPublicWorld*.19)-.5;
        float stoneRelief=0.;
        float walkCourse=vPublicWalk.x/1.32;
        float walkEdge=abs(fract(walkCourse-.5)-.5);
        float width=clamp(fwidth(walkCourse)*.72,.010,.13);
        float walkJoint=(1.0-smoothstep(.009,.018+width,walkEdge))*(1.0-smoothstep(.08,.14,width));
        if (vGroundStyle>.5&&vGroundStyle<1.5) {
          // Break up the long mortar runs with staggered stone and offcuts.
          vec2 courseSize=vec2(.72,.42);
          float row=floor(vPublicWalk.y/courseSize.y);
          float bond=publicGrain(vec2(row,55.));
          courseSize.x*=mix(.80,1.19,bond);
          vec2 stoneCourse=vPublicWalk/courseSize;
          stoneCourse.x+=mod(row,2.0)*.5+(bond-.5)*.38;
          vec2 stoneLocal=fract(stoneCourse);
          vec2 edgeDistance=min(stoneLocal,1.-stoneLocal)*courseSize;
          float stone=publicGrain(floor(stoneCourse)+vec2(6.1,3.2));
          float offcut=abs(stoneLocal.x-(.36+.23*bond))*courseSize.x;
          float uprightCut=min(edgeDistance.x,mix(1.,offcut,step(.80,stone)));
          float faceEdge=min(uprightCut,edgeDistance.y);
          // Resolve each cut with the footprint across it. Using the wider
          // axis for both cuts blurs the joint that runs down the walk.
          vec2 footprint=fwidth(vPublicWalk);
          float seamAA=clamp(mix(footprint.x,footprint.y,step(edgeDistance.y,uprightCut))*.68,.003,.082);
          float eighthPlaza=step(1200.,vPublicWorld.x)*step(-200.,vPublicWorld.y);
          float edgeChip=stoneGrain(vPublicWorld*18.+vec2(4.3,6.1));
          float mortar=.010+.0035*eighthPlaza+.006*smoothstep(.54,.94,edgeChip);
          float paverFace=smoothstep(max(0.,mortar-seamAA),mortar+seamAA,faceEdge);
          float bevel=smoothstep(mortar,mortar+.028,faceEdge);
          float stable=1.0-smoothstep(.060,.28,max(footprint.x,footprint.y));
          float grain=stoneGrain(vPublicWorld*vec2(27.,34.));
          float patina=stoneGrain(vPublicWorld*vec2(.71,1.04)+vec2(stone*3.1,2.7));
          float strata=stoneGrain(mat2(.97,.24,-.24,.97)*vPublicWorld*vec2(7.5,20.));
          float aggregate=.61*grain+.39*strata;
          float fleck=smoothstep(.65,.91,aggregate);
          vec3 tone=mix(vec3(.81,.85,.88),vec3(1.19,1.12,1.04),.65*stone+.35*patina);
          tone=mix(tone,tone*vec3(1.04,1.01,.95),eighthPlaza);
          vec3 face=tone*(.93+.14*wear+.14*patina+(.40*(aggregate-.5)+.12*fleck)*detail);
          vec3 jointTone=mix(vec3(.61,.62,.61),vec3(.79,.75,.69),edgeChip);
          jointTone=mix(jointTone,mix(vec3(.42,.41,.39),vec3(.60,.56,.50),edgeChip),eighthPlaza);
          diffuseColor.rgb*=mix(vec3(.96+.095*wear),mix(jointTone,face,paverFace),stable);
          stoneRelief=(.0043*bevel+.0024*aggregate*paverFace)*detail*(1.+.35*eighthPlaza);
        }else if(vGroundStyle<2.5){
          float panel=publicGrain(vec2(floor(walkCourse),floor(vPublicWalk.y/1.15)));
          float finish=stoneGrain(vPublicWorld*vec2(25.,51.));
          float runoff=stoneGrain(vPublicWorld*vec2(1.42,.51)+vec2(2.5,4.3));
          float aged=.94+.09*panel+.12*wear-.10*smoothstep(.61,.91,runoff);
          diffuseColor.rgb *= aged-.30*walkJoint+.24*(finish-.5)*detail;
          stoneRelief=(.0019*finish-.0023*walkJoint)*detail;
        }else if(vGroundStyle<3.5)diffuseColor.rgb *= .97+.20*grit*detail+.14*wear;`)
      .replace('#include <normal_fragment_maps>',`#include <normal_fragment_maps>
        vec3 alongX=dFdx(-vViewPosition),alongY=dFdy(-vViewPosition);
        vec3 crossY=cross(alongY,normal),crossX=cross(normal,alongX);
        float area=dot(alongX,crossY);
        vec2 slope=vec2(dFdx(stoneRelief),dFdy(stoneRelief));
        if(abs(area)>.000001&&detail>.005) {
          vec3 gradient=sign(area)*(slope.x*crossY+slope.y*crossX);
          normal=normalize(abs(area)*normal-gradient);
        }`);
  };
  const mesh=new Mesh(geometry,material);
  mesh.name='Ground-conforming public walks, curbs and street bays';
  mesh.receiveShadow=true;
  return mesh;
}

export const replicaPublicVehicleFootprint = {x:marketVehicleWidth,y:1.42,z:marketVehicleLength};
