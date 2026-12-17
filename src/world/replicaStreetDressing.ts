import {
  BufferGeometry, CatmullRomCurve3, DataTexture, DynamicDrawUsage, Group, InstancedMesh, LinearFilter,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry, Quaternion, Sphere, TubeGeometry,
  Vector3, type Scene,
} from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import type {RemasterVehiclePhysics} from '../entities/remasterVehiclePhysics'
import type {BentonvilleStream, Navigation, Road, Sidewalk, Tile, XZ} from './BentonvilleStream'
import {replicaDressingSizes, replicaFurnitureGeometry, type DressingKind} from './replicaStreetFurnitureArt'
import {replicaMappedFurniture} from './replicaMappedProps'
import {replicaApronGeometry,replicaStreetAprons} from './replicaStreetAprons'
import {marketVehicleLength,marketVehicleWidth,replicaMarketParking,
  replicaMarketFrontage,replicaMarketFrontageMesh} from './replicaMarketParking'
import {ReplicaParkedArtwork,type ParkedAppearance} from './replicaParkedArtwork'
import type {ParkedGround} from './replicaParked'
import {replicaPublicRealm,replicaPublicRealmMesh,replicaPublicRealms,replicaPublicVehicleFootprint} from './replicaPublicRealm'
import {lotCarFootprint,nearbyParkingPlans,placeLotVehicles,pocketParkingMarkings} from './replicaLotParking'
import {replicaNightLighting} from './replicaLighting'

type Point = {x:number; z:number}
type ViewPoint = Point & {y?:number}
type Path = Pick<Sidewalk,'a'|'b'|'id'|'width'>
type Quality = 0 | 1 | 2 | 3
export type ReplicaDressingSite = Point & {
  key:string; kind:DressingKind; yaw:number; side:number; corridor:string; tier:1|2|3;
  accent?:boolean; featured?:boolean; extended?:boolean;
}
type Placement = {site:ReplicaDressingSite; y:number; collider?:ReturnType<RemasterVehiclePhysics['addStreetFixture']>}
type PlaceCheck = (x:number,z:number)=>boolean
type Realm = keyof typeof replicaPublicRealms
type ParkingColliders = Map<number, ReturnType<RemasterVehiclePhysics['addStreetFixture']>>;
type PublicBlock = {
  nav: Navigation; mesh?: ReturnType<typeof replicaPublicRealmMesh>;
  parking?: ReplicaParkedArtwork<ParkedAppearance>;
  colliders: ParkingColliders;
}
const layoutsPerTier=[0,14,57,116] as const
const radiusPerTier=[0,60,127,182] as const
const extendedPerTier=[0,0,18,36] as const
const extendedReach=220
const poolSize=layoutsPerTier[3]+extendedPerTier[3]
const eastEighthRoads=new Set([11871,11872,11781,11782])
const northNeighborhoodRoads=new Set([7445,5837,5840])
const downtownVergePaths=new Set([12354,12355,12391,12392,12431,12436,12458])
const squareGardenPaths=new Set([12335,12337,12354,12355,12383])
const primaryKinds = ['lamp','planter','bin','hydrant','bench','sign','bicycle','planter'] as const
const residentialKinds = ['mailbox','fence','hydrant','pole','planter','mailbox','pole'] as const
// Extra mid-distance fill on local streets: High and Ultra only (tier 2).
const fillKinds = ['hedge','pole','bin','shrub','hedge','mailbox','shrub','utilityBox','pole','streetTree'] as const
// Keep the existing Northwest J pole runs aligned with their wire spans.
const northwestJFillKinds = ['hedge','pole','bin','shrub','hedge','mailbox','shrub','pole'] as const
const denseKinds = ['lamp','streetTree','bench','bin','planter','lamp','streetTree','utilityBox','planter'] as const
const pathKinds = ['lamp','planter','bench','planter','bin'] as const
const spacing = 11
const minSeparationSquared = 4.15 ** 2
const roadsExcluded = new Set(['motorway','motorway_link','trunk','trunk_link','proposed','construction','service','track'])
const pathsIncluded = new Set(['sidewalk','walk','residential'])
const downtown = new Set(['North Main Street','South Main Street','East Central Avenue','West Central Avenue'])
const siteFurnishings=new Set<DressingKind>(['cafeSet','marketStall','cycleShelter','patioPlanter','yardScreen','wayfinding','trailStation','bannerLamp'])
// Offsets measured from the surveyed walk centres. The footprint gets checked against the
// actual tile's lanes and paths before any of these small gathering places can be installed.
const publicGatherings:Readonly<Record<string,readonly (readonly [number,number,number,DressingKind])[]>>={
  '0_-1':[[12257,.31,2.15,'cafeSet'],[12257,.49,2.18,'patioPlanter'],[12261,.41,3.15,'cycleShelter'],
    [12350,.20,3.25,'cafeSet'],[12354,.28,2.5,'patioPlanter'],[12383,.56,3.3,'cycleShelter'],
    [12354,.19,-3.2,'cafeSet'],[12340,.79,3.35,'cafeSet'],[4829,.38,2.19,'patioPlanter'],
    [12257,.30,2.20,'bannerLamp'],[4829,.47,2.04,'wayfinding'],[4829,.18,2.11,'bannerLamp'],
    [12383,.69,2.70,'trailStation'],[12261,.56,-1.72,'wayfinding'],[12355,.46,2.10,'bannerLamp']],
  '1_0':[[11158,.035,-3.20,'cafeSet'],[11157,.92,-4.85,'patioPlanter'],[11157,.72,-6.28,'marketStall'],
    [11157,.51,-5.26,'marketStall'],[11157,.31,-4.74,'cafeSet'],[11156,.28,-4.96,'cycleShelter'],
    [11555,.69,3.84,'cycleShelter'],[11554,.56,3.48,'patioPlanter'],
    [11157,.88,-2.56,'wayfinding'],[11157,.62,-2.07,'bannerLamp'],[11157,.19,-2.52,'trailStation'],
    [11158,.18,-3.36,'bannerLamp'],[11158,.43,-3.78,'trailStation'],
    [11156,.56,-2.07,'bannerLamp'],[11555,.30,3.12,'wayfinding'],
    [11153,.42,3.29,'trailStation'],[11151,.46,3.11,'bannerLamp'],
    // The Market cross path separates the cycle rack from through walking.
    [11159,.58,2.70,'bikeStand']],
  '0_-2':[[15484,.65,2.85,'patioPlanter'],[15479,.76,-3.18,'patioPlanter'],
    [15479,.32,-2.1,'wayfinding'],[15484,.42,2.23,'wayfinding'],[15475,.55,-2.64,'trailStation']],
}
const pointKey = (x:number,z:number)=>`${x}:${z}`
const squareDistance = (a:Point,b:Point)=>(a.x-b.x)**2+(a.z-b.z)**2
const marketPlazaRack=(site:ReplicaDressingSite)=>site.kind==='bikeStand'&&site.key.startsWith('p11159/')
function overlapsDressing(a:ReplicaDressingSite,b:ReplicaDressingSite){
  // The rack and a bench fit side by side here with 0.45 m between their
  // conservative footprint circles. Their exported sidewalk is checked separately.
  const paired=a.kind==='bench'&&marketPlazaRack(b)||b.kind==='bench'&&marketPlazaRack(a)
  return squareDistance(a,b)<(paired?2.55**2:minSeparationSquared)
}

function hash(value:number){
  let v=Math.imul(value^value>>>16,0x45d9f3b)
  v=Math.imul(v^v>>>16,0x45d9f3b)
  return (v^v>>>16)>>>0
}

function closest(path:Path,p:Point){
  const [x,z]=path.a, dx=path.b[0]-x, dz=path.b[1]-z
  const t=Math.max(0,Math.min(1,((p.x-x)*dx+(p.z-z)*dz)/(dx*dx+dz*dz||1)))
  return {x:x+t*dx,z:z+t*dz,t}
}

export function replicaStreetDressingSites(nav:Navigation, origin:XZ, tile:Pick<Tile,'i'|'j'>, size:number){
  const roads = new Map<string, Road[]>(), paths = new Map<string, Sidewalk[]>(), exclusions = new Map<string, (Point & {r:number})[]>()
  const block=42
  function addArea<T>(grid:Map<string,T[]>,minX:number,minZ:number,maxX:number,maxZ:number,value:T){
    for(let x=Math.floor(minX/block);x<=Math.floor(maxX/block);x++)for(let z=Math.floor(minZ/block);z<=Math.floor(maxZ/block);z++){
      const key=pointKey(x,z), group=grid.get(key)
      if(group)group.push(value)
      else grid.set(key,[value])
    }
  }
  function addPath<T extends Path>(grid:Map<string,T[]>,path:T,r:number){
    addArea(grid,Math.min(path.a[0],path.b[0])-r,Math.min(path.a[1],path.b[1])-r,
      Math.max(path.a[0],path.b[0])+r,Math.max(path.a[1],path.b[1])+r,path)
  }
  function nearby<T>(grid:Map<string,T[]>,p:Point):readonly T[]{
    return grid.get(pointKey(Math.floor(p.x/block),Math.floor(p.z/block)))??[]
  }
  function avoid(x:number,z:number,r:number){addArea(exclusions,x-r,z-r,x+r,z+r,{x,z,r})}
  for(const road of nav.roads)addPath(roads,road,39)
  for(const path of nav.sidewalks)addPath(paths,path,path.kind==='crossing'?8:14)
  for(const node of nav.controls)avoid(node.at[0],node.at[1],7.8)
  for(const {point,width} of nav.doors)avoid(point[0],point[2],Math.max(4.1,width+2.6))
  for(const point of replicaMappedFurniture)avoid(point.x,point.z,4)
  const output:ReplicaDressingSite[]=[]
  const visited=new Set<string>()
  const minX=origin[0]+tile.i*size, minZ=origin[1]+tile.j*size

  function place(path:Path,isRoad:boolean,index:number,p:Point,nx:number,nz:number,kind:DressingKind,side:number,corridor:string,
    accent=false,featured=false,extended=false,dense=false){
    const [width,depth]=replicaDressingSizes[kind], margin=Math.max(depth*.56,width*.24)+.32
    if(p.x<minX||p.z<minZ||p.x>=minX+size||p.z>=minZ+size)return false
    const yaw=Math.atan2(nx,nz)
    // Check the center and both ends so a bench or fence cannot intrude into a crossing.
    const design=siteFurnishings.has(kind), clearance=design?.22:margin
    for(const t of width>1 ? [0,-.48,.48] : [0])for(const v of design ? [-.5,0,.5] : [0]){
      const q={x:p.x+nz*width*t+nx*depth*v,z:p.z-nx*width*t+nz*depth*v}
      if(design&&(q.x<minX||q.z<minZ||q.x>=minX+size||q.z>=minZ+size))return false
      if(nearby(exclusions,q).some(area=>squareDistance(q,area)<(area.r+clearance)**2))return false
      if(nearby(roads,q).some(road=>squareDistance(q,closest(road,q))<(road.width*.5+clearance)**2))return false
      if(nearby(paths,q).some(link=>squareDistance(q,closest(link,q))<
        (link.kind==='crossing'?4.1+clearance:link.width*.5+clearance+.38)**2))return false
    }
    const key=`${isRoad?'r':'p'}${path.id}/${index}`
    if(visited.has(key))return false
    visited.add(key)
    const tier=dense?3:kind==='fence'||kind==='bicycle'||accent||extended?2:1
    output.push({...p,key,kind,yaw,side,corridor,tier,accent,featured,...extended&&{extended}})
    return true
  }

  function nearbyStreet(center:Point){
    let street:Road|undefined,streetDistance=25**2
    for(const road of nearby(roads,center)){
      if(roadsExcluded.has(road.kind))continue
      const distance=squareDistance(center,closest(road,center))
      if(distance<streetDistance){streetDistance=distance;street=road}
    }
    return street
  }

  for(const path of nav.sidewalks){
    if(!pathsIncluded.has(path.kind))continue
    const dx=path.b[0]-path.a[0],dz=path.b[1]-path.a[1],length=Math.hypot(dx,dz)
    if(length<7.5)continue
    const count=Math.min(9,Math.max(1,Math.round(length/18)))
    const a=dz/length,b=-dx/length
    const gatherings=publicGatherings[nav.id]
    for(const [i,[id,t,offset,kind]] of (gatherings??[]).entries()){
      if(id!==path.id)continue
      const center={x:path.a[0]+dx*t,z:path.a[1]+dz*t},side=Math.sign(offset),street=nearbyStreet(center)
      for(const step of [0,.7,1.3]){
        const end=offset+side*step
        if(place(path,false,930+i,{x:center.x+a*end,z:center.z+b*end},-a*side,-b*side,kind,side,street?.name??'',true,true,true))break
      }
    }
    // Give suitable commercial frontages a little occupation past the hand-dressed blocks.
    if(path.kind==='sidewalk'&&length>24&&hash(path.id+371)%5===0){
      const t=.32+(hash(path.id)%5)*.085,center={x:path.a[0]+dx*t,z:path.a[1]+dz*t}
      const street=nearbyStreet(center),nearest=street&&closest(street,center)
      if(street&&nearest&&nav.doors.some(door=>door.kind==='shop'&&Math.hypot(center.x-door.point[0],center.z-door.point[2])<22)){
        const side=(center.x-nearest.x)*a+(center.z-nearest.z)*b<0?-1:1
        const choice=hash(path.id+102)%6;
        const kind=choice===0?'cafeSet':choice===1?'wayfinding':choice===2?'trailStation':'patioPlanter'
        for(const step of [2.28,3.01]){
          const offset=path.width*.5+step
          if(place(path,false,918,{x:center.x+a*side*offset,z:center.z+b*side*offset},-a*side,-b*side,
            kind,side,street.name,true,false,true))break
        }
      }
    }
    if(nav.id==='0_-1'&&squareGardenPaths.has(path.id)){
      // Short links and split path segments around the Square gardens often
      // fall below the generic dressing length. Plant the open side of those
      // pedestrian links without putting planters in the path.
      const center={x:path.a[0]+dx*.53,z:path.a[1]+dz*.53}
      const street=nearbyStreet(center)
      const nearest=street?closest(street,center):null
      const side=nearest&&(center.x-nearest.x)*a+(center.z-nearest.z)*b<0?-1:1
      for(const edge of [side,-side]){
        for(const gap of path.id===12337?[2.65,6.4,5.75]:[6.4,5.75,2.65]){
          if(place(path,false,695,{x:center.x+a*edge*gap,z:center.z+b*edge*gap},
            a*edge,b*edge,'yardBed',edge,street?.name??'',true,true,true))break
        }
        if(visited.has(`p${path.id}/695`))break
      }
    }
    for(let i=0;i<count;i++){
      const t=(i+.43+(hash(path.id+i)%11)*.013)/count
      const center={x:path.a[0]+dx*t,z:path.a[1]+dz*t}
      const street=nearbyStreet(center)
      const mix=street?primaryKinds:pathKinds
      const kind=mix[(hash(path.id+i*103+21)+i)%mix.length]
      const nearest=street?closest(street,center):null
      const defaultSide=(hash(path.id+i)%2?1:-1)
      const outer=nearest?((center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1):defaultSide
      const offset=path.width*.5+(kind==='planter'||kind==='bicycle'?1.32:1.0)
      // An open strip next to a sidewalk is checked on both sides before abandoning it.
      for(const [side,extra] of [[outer,0],[-outer,0],[outer,.63],[-outer,.63]]){
        if(place(path,false,i,{x:center.x+a*side*(offset+extra),z:center.z+b*side*(offset+extra)},
          a*side,b*side,kind,side,street?.name??''))break
      }
    }
    // Ultra-only mid-distance fill: extra lamps, planters, benches and bins between the
    // primary stations so far blocks keep a street rhythm instead of bare walks.
    if(length>=20)for(let i=0;i<Math.min(9,Math.floor(length/14));i++){
      const t=(i+.9+(hash(path.id*5+i)%7)*.02)/Math.min(9,Math.floor(length/14)+.4)
      if(t>=1)continue
      const center={x:path.a[0]+dx*t,z:path.a[1]+dz*t}
      const street=nearbyStreet(center)
      if(!street)continue
      const kind=denseKinds[(hash(path.id+i*37)+i)%denseKinds.length]
      const a=dz/length,b=-dx/length,nearest=closest(street,center)
      const outer=(center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1
      const offset=path.width*.5+(kind==='lamp'||kind==='bin'?1.05:1.5)
      for(const side of [outer,-outer]){
        if(place(path,false,800+i,{x:center.x+a*side*offset,z:center.z+b*side*offset},a*side,b*side,
          kind,side,street.name,true,false,false,true))break
      }
    }
    if(path.kind!=='sidewalk'||length<13)continue
    const countAccent=Math.min(12,Math.ceil(length/7.6));
    if(nav.id==='0_-1'&&downtownVergePaths.has(path.id)){
      const appointments=['lamp','stonePlanter','bikeStand','lamp','flowerpot','bench'] as const;
      for(let i=0,along=5.2;along<length-3.4;i++,along+=7.25){
        const t=along/length, center={x:path.a[0]+t*dx,z:path.a[1]+t*dz};
        const near=nearbyStreet(center);
        const street=near?closest(near,center):null;
        const side=street&&(center.x-street.x)*a+(center.z-street.z)*b<0?-1:1;
        const kind=appointments[(i+path.id)%appointments.length];
        const offset=path.width*.5+(kind==='lamp'?1.48:1.86);
        for(const edge of [side,-side]){
          if(place(path,false,730+i,{x:center.x+a*edge*offset,z:center.z+b*edge*offset},
            -a*edge,-b*edge,kind,edge,near?.name??'',true,false,true))break;
        }
      }
    }
    if(nav.id==='0_-1'&&path.id===12257){
      // Two narrow curb appointments fit the mapped apron beside the storefront walk.
      for(const [i,t,kind] of [[0,.305,'flowerpot'],[1,.64,'bollard']] as const){
        const center={x:path.a[0]+t*dx,z:path.a[1]+t*dz};
        const street=nearbyStreet(center);
        if(!street)continue;
        const nearest=closest(street,center);
        const side=(nearest.x-center.x)*a+(nearest.z-center.z)*b>=0?1:-1;
        const setback=path.width*.5+1.53;
        place(path,false,300+i,{x:center.x+a*side*setback,z:center.z+b*side*setback},
          -a*side,-b*side,kind,side,street.name,true);
      }
    }
    if(nav.id==='1_0'&&path.id===11158){
      // This mapped sidewalk has a deep lawn before the next crossing.
      // Keep the low planting beyond its normal street-furniture shoulder.
      const center={x:path.a[0]+.058*dx,z:path.a[1]+.058*dz};
      const street=nearbyStreet(center);
      if(street?.name==='Southeast 8th Street'){
        const nearest=closest(street,center);
        const side=(center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1;
        place(path,false,302,{x:center.x+a*side*7.59,z:center.z+b*side*7.59},
          a*side,b*side,'shrub',side,street.name,true);
      }
    }
    if(nav.id==='1_0'&&path.id===11157){
      // Furniture for the Market's pedestrian approach, on the lawn side of the walk.
      for(const [i,t,setback,kind] of [[0,.90,3.1,'lamp'],[1,.72,5.1,'trailboard'],[2,.60,5.25,'verge'],
        [3,.46,3.45,'bench'],[4,.35,6.9,'shrub'],[5,.13,3.2,'lamp']] as const){
        const center={x:path.a[0]+t*dx,z:path.a[1]+t*dz};
        const street=nearbyStreet(center);
        if(street?.name!=='Southeast 8th Street')continue;
        const nearest=closest(street,center);
        const side=(center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1;
        place(path,false,400+i,{x:center.x+a*side*setback,z:center.z+b*side*setback},
          -a*side,-b*side,kind,side,street.name,true);
      }
    }
    if(nav.id==='1_0'&&(path.id===11157||path.id===11158)){
      // Seating and planting run in short groups on the Market green's lawn side.
      const features=path.id===11158?
        [[.069,2.98,'stonePlanter'],[.077,7.42,'bench'],[.197,5.05,'hedge']] as const:
        [[.93,4.60,'bikeStand'],[.80,2.80,'sign'],[.72,5.65,'lamp'],[.56,3.80,'stonePlanter'],[.26,4.25,'hedge']] as const;
      for(const [i,[t,setback,kind]] of features.entries()){
        const center={x:path.a[0]+t*dx,z:path.a[1]+t*dz};
        const street=nearbyStreet(center);
        if(street?.name!=='Southeast 8th Street')continue;
        const nearest=closest(street,center);
        const side=(center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1;
        const turn=path.id===11158&&kind==='bench';
        place(path,false,510+i,{x:center.x+a*side*setback,z:center.z+b*side*setback},
          turn ? .64 : -a*side,turn ? -.77 : -b*side,kind,side,street.name,true,true);
      }
    }
    for(let i=0;i<countAccent;i++){
      const u=(i+.62)/countAccent;
      const center={x:path.a[0]+u*dx,z:path.a[1]+u*dz};
      const street=nearbyStreet(center);
      if(!street)continue;
      const eighth=street.name==='Southeast 8th Street';
      const square=downtown.has(street.name)&&center.x>=540&&center.x<=614&&center.z>=-989&&center.z<=-892;
      if(!eighth&&!square)continue;
      const nearest=closest(street,center);
      const outer=(center.x-nearest.x)*a+(center.z-nearest.z)*b>=0?1:-1;
      const kinds=eighth?(['verge','verge','bench','verge','lamp','verge','bin'] as const):
        (['flowerpot','bollard','lamp','bicycle','flowerpot'] as const);
      const kind=eighth&&path.id===11158&&i===0?'marketbed':kinds[i%kinds.length];
      const planting=kind==='verge'||kind==='marketbed';
      const offset=path.width*.5+(planting?2.75+(i%2)*.67:eighth?1.15:1.12);
      const sides=eighth?[outer]:[outer,-outer];
      for(const side of sides){
        for(const gap of [0,.55]){
          if(place(path,false,120+i,{x:center.x+a*side*(offset+gap),z:center.z+b*side*(offset+gap)},
            a*side,b*side,kind,side,street.name,true))break;
        }
        if(visited.has(`p${path.id}/${120+i}`))break;
      }
      if(eighth&&i%3===1){
        const setback=path.width*.5+4.25;
        place(path,false,250+i,{x:center.x+a*outer*setback,z:center.z+b*outer*setback},
          a*outer,b*outer,'shrub',outer,street.name,true);
      }
      if(square&&i%3===2){
        const setback=path.width*.5+1.58;
        place(path,false,250+i,{x:center.x+a*outer*setback,z:center.z+b*outer*setback},
          a*outer,b*outer,'bench',outer,street.name,true);
      }
    }
  }

  for(const road of nav.roads){
    const dx=road.b[0]-road.a[0],dz=road.b[1]-road.a[1],length=Math.hypot(dx,dz)
    if(length<16)continue
    const count=Math.min(14,Math.max(1,Math.round(length/16)))
    const a=dz/length,b=-dx/length
    if(nav.id==='1_0'&&eastEighthRoads.has(road.id)){
      const south=b<0?-1:1;
      const planting=['lamp','stonePlanter','hedge','lamp','bikeStand','shrub'] as const;
      for(let i=0,along=5.7;along<length-4;i++,along+=7.35){
        const t=along/length;
        const kind=planting[(i+road.id)%planting.length];
        const offset=road.width*.5+(kind==='lamp'?5.7:6.6);
        const p={x:road.a[0]+dx*t+a*south*offset,z:road.a[1]+dz*t+b*south*offset};
        place(road,true,720+i,p,-a*south,-b*south,kind,south,road.name,true,true,true);
      }
    }
    if(nav.id==='-1_-1'&&northNeighborhoodRoads.has(road.id)){
      const planting=['hedge','mailbox','lamp','verge','fence','mailbox'] as const;
      for(let i=0,along=11;along<Math.min(length-8,116);i++,along+=9.6){
        const side=i%2===0?1:-1;
        const t=along/length,kind=planting[(i+road.id)%planting.length];
        const offset=road.width*.5+(kind==='hedge'||kind==='fence'?4.3:2.8);
        place(road,true,720+i,{x:road.a[0]+dx*t+a*side*offset,z:road.a[1]+dz*t+b*side*offset},
          -a*side,-b*side,kind,side,road.name,true,false,true);
      }
    }
    if(road.kind!=='residential'&&road.kind!=='living_street'&&road.kind!=='unclassified')continue
    if(nav.id==='-1_-1'&&road.id===5823){
      // Place between the mapped entrances, behind the curbs and their pullouts.
      const details=[[-1186,1,'mailbox'],[-1192,1,'hedge'],[-1201,-1,'bench'],[-1212,1,'hedge'],
        [-1220,-1,'mailbox'],[-1238,1,'sign'],[-1236,-1,'hedge']] as const;
      for(const [i,[z,side,kind]] of details.entries()){
        const t=(z-road.a[1])/dz, x=road.a[0]+t*dx;
        const setback=road.width*.5+4.6;
        place(road,true,610+i,{x:x+a*side*setback,z:z+b*side*setback},-a*side,-b*side,
          kind,side,road.name,true,true);
      }
      const foreground=[[-1193,-1,'yardScreen'],[-1207,1,'patioPlanter'],[-1230,-1,'yardScreen']] as const;
      for(const [i,[z,side,kind]] of foreground.entries()){
        const t=(z-road.a[1])/dz,x=road.a[0]+t*dx;
        for(const gap of [5.5,6.8,7.75]){
          const setback=road.width*.5+gap;
          if(place(road,true,647+i,{x:x+a*side*setback,z:z+b*side*setback},-a*side,-b*side,
            kind,side,road.name,true,true,true))break;
        }
      }
      // The open lawn beyond the blue mailbox is deep enough for a low planted
      // island. Keep it out of the porch approach and the nearby pullout.
      const t=(-1190-road.a[1])/dz;
      const x=road.a[0]+t*dx;
      for(const setback of [12.3,11.7,12.9]){
        if(place(road,true,704,{x:x+a*setback,z:road.a[1]+t*dz+b*setback},a,b,'marketbed',1,road.name,true,true))break;
      }
    }
    if(nav.id==='-1_-1'&&(road.id===5823||road.id===5824)){
      // On the residential verge in front of the next group of houses.
      // Stagger opposite beds so driveway gaps and road sight lines remain open.
      const beds=road.id===5823 ? [[-1218,1,6.9],[-1226,-1,4.6],[-1230,1,5.9],[-1242,-1,4.6]] :
        [[-1251,1,6.1],[-1262,-1,4.6],[-1271,1,4.6],[-1274,-1,4.6]];
      for(const [i,[z,side,setback]] of beds.entries()){
        const t=(z-road.a[1])/dz
        if(t<=0||t>=1)continue
        const x=road.a[0]+t*dx
        for(const extra of [setback,setback+.75]){
          const offset=road.width*.5+extra
          if(place(road,true,685+i,{x:x+a*side*offset,z:z+b*side*offset},a*side,b*side,
            'yardBed',side,road.name,true,true,true))break
        }
      }
    }
    // Front-yard screens sit between approaches on real residential road segments.
    if(road.kind==='residential'&&length>29){
      for(let i=0,along=10.4+(hash(road.id)%11);along<length-9.2&&i<5;i++,along+=15){
        const t=along/length,side=(i+road.id)%2===0?1:-1
        const center={x:road.a[0]+dx*t,z:road.a[1]+dz*t}
        if(!nearby(exclusions,center).length)continue
        for(const gap of [5.7,6.85,8.2]){
          const offset=road.width*.5+gap
          if(place(road,true,839+i,{x:center.x+a*side*offset,z:center.z+b*side*offset},-a*side,-b*side,
            i%3===1?'patioPlanter':'yardScreen',side,road.name,true,false,true))break
        }
      }
    }
    for(let i=0;i<count;i++){
      const t=(i+.5)/count
      const center={x:road.a[0]+dx*t,z:road.a[1]+dz*t}
      const side=i%2===0?1:-1
      const kind=residentialKinds[(i+hash(road.id))%residentialKinds.length]
      const offset=road.width*.5+(kind==='mailbox'||kind==='hydrant'?1.44:2.62)
      for(const edge of [side,-side]){
        if(place(road,true,i,{x:center.x+a*edge*offset,z:center.z+b*edge*offset},a*edge,b*edge,kind,edge,road.name))break
      }
      // Set occasional small hedges behind the road shoulder on other local streets as well.
      if(i%3===1&&nav.id!=='-1_-1'){
        const setback=road.width*.5+4.22;
        place(road,true,90+i,{x:center.x+a*side*setback,z:center.z+b*side*setback},a*side,b*side,
          'hedge',side,road.name,true);
      }
    }
    // Denser second pass: street-edge utility poles at a steady rhythm plus bins, hedges and
    // shrub beds on alternating sides so far blocks stop reading as bare nature strips.
    const fill=Math.min(20,Math.max(2,Math.round(length/11)))
    const pattern=nav.id==='-1_-1'&&road.id===5823?northwestJFillKinds:fillKinds
    for(let i=0;i<fill;i++){
      const t=(i+.5+((hash(road.id+i*7)%9)-4)*.03)/fill
      const center={x:road.a[0]+dx*t,z:road.a[1]+dz*t}
      const side=(i+hash(road.id))%2===0?1:-1
      const kind=pattern[(i+hash(road.id+3))%pattern.length]
      const tall=kind==='hedge'||kind==='shrub'||kind==='streetTree'
      const offset=road.width*.5+(kind==='pole'?2.9:kind==='bin'?1.5:tall?4.6:2.7)
      for(const edge of [side,-side]){
        if(place(road,true,300+i,{x:center.x+a*edge*offset,z:center.z+b*edge*offset},a*edge,b*edge,kind,edge,road.name,true))break
      }
    }
  }
  return output
}

const up=new Vector3(0,1,0)
const streetIdentity=new Quaternion()

function contactStamp(){
  const size=32, mask=new Uint8Array(size*size*4)
  for(let i=0;i<mask.length;i+=4){
    const u=(i/4%size+.5)/size*2-1, v=(Math.floor(i/4/size)+.5)/size*2-1
    const fade=Math.max(0,1-u*u-v*v)
    mask[i]=mask[i+1]=mask[i+2]=255
    mask[i+3]=Math.round(255*fade**2.1)
  }
  const map=new DataTexture(mask,size,size)
  map.minFilter=map.magFilter=LinearFilter
  map.needsUpdate=true
  const geometry=new PlaneGeometry(1,1).rotateX(-Math.PI/2)
  const material=new MeshBasicMaterial({color:0x342d26,map,transparent:true,depthWrite:false,opacity:.18,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1})
  const batch=new InstancedMesh(geometry,material,poolSize)
  batch.name='Streetscape soft contacts'
  batch.instanceMatrix.setUsage(DynamicDrawUsage)
  batch.count=0
  return batch
}

function streetLampMaterial(){
  const material=new MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.75,metalness:.09})
  material.customProgramCacheKey=()=> 'replica-street-lamp-lens-v1'
  material.onBeforeCompile=shader=>{
    shader.uniforms.streetLampDusk=replicaNightLighting
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>',`#include <common>
        attribute float fixtureLens;
        varying float vFixtureLens;`)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        vFixtureLens = fixtureLens;`)
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        uniform float streetLampDusk;
        varying float vFixtureLens;`)
      .replace('#include <emissivemap_fragment>',`#include <emissivemap_fragment>
        totalEmissiveRadiance += vFixtureLens * streetLampDusk * vec3(1.65,1.06,.52);`)
  }
  return material
}

/** The existing street network owns interaction. These streamed fixtures never create save IDs. */
export class ReplicaStreetDressing {
  private readonly root=new Group()
  private readonly source=new WeakMap<Navigation,readonly ReplicaDressingSite[]>()
  private readonly pools=new Map<DressingKind,InstancedMesh>()
  private readonly material=new MeshStandardMaterial({color:0xffffff,vertexColors:true,roughness:.75,metalness:.09})
  private lampMaterial:MeshStandardMaterial|undefined
  private readonly wireMaterial=new MeshStandardMaterial({color:0x4c4c47,roughness:.88,metalness:.05})
  private wires:Mesh|undefined
  private contacts: ReturnType<typeof contactStamp> | undefined
  private aprons: ReturnType<typeof replicaStreetAprons> | undefined
  private apronNav: Navigation | undefined
  private parking:ReplicaParkedArtwork<ParkedAppearance>|undefined
  private frontage:ReturnType<typeof replicaMarketFrontageMesh>|undefined
  private parkingNav:Navigation|undefined
  private readonly parkingColliders:ParkingColliders=new Map()
  private parkedRemoved:ReadonlySet<number>=new Set()
  private publicBlocks=new Map<Realm,PublicBlock>()
  private lotBlocks=new Map<number,PublicBlock>()
  private placed=new Map<string,Placement>()
  private physics:RemasterVehiclePhysics|null=null
  private refreshKey=''
  private priorQuality:Quality=0
  private readonly tileById:ReadonlyMap<string,Tile>
  private lastBlocked:readonly Point[]|undefined

  constructor(private readonly scene:Scene,private readonly stream:BentonvilleStream,
    private readonly groundAt:(x:number,z:number)=>number,private readonly canPlace:PlaceCheck){
    this.tileById=new Map(stream.manifest.tiles.map(tile=>[tile.id,tile]))
    this.root.name='Original replica streetscape dressing'
    this.root.matrixAutoUpdate=false
  }

  get count(){return this.placed.size}

  private *parkingArtwork(){
    if(this.parking)yield this.parking;
    for(const {parking} of this.publicBlocks.values())if(parking)yield parking;
    for(const {parking} of this.lotBlocks.values())if(parking)yield parking;
  }

  nearbyParked(x:number,y:ParkedGround,z:number,rangeSquared:number){
    let selected:ParkedAppearance|undefined;
    for(const {actors} of this.parkingArtwork())for(const actor of actors){
      const squared=(actor.x-x)**2+(actor.z-z)**2;
      if(squared>=rangeSquared||this.parkedRemoved.has(actor.id)||Math.abs(actor.y-(typeof y==='number'?y:y()))>1.55)continue;
      selected=actor;
      rangeSquared=squared;
    }
    return selected;
  }

  findParked(id:number){
    if(this.parkedRemoved.has(id))return;
    for(const {actors} of this.parkingArtwork()){
      const actor=actors.find(actor=>actor.id===id);
      if(actor)return actor;
    }
  }

  setParkedRemoved(ids:ReadonlySet<number>){
    this.parkedRemoved=ids;
    let changed=this.syncParking(this.parking,this.parkingColliders,
      {x:marketVehicleWidth,y:1.42,z:marketVehicleLength});
    for(const {parking,colliders} of this.publicBlocks.values()){
      changed=this.syncParking(parking,colliders,replicaPublicVehicleFootprint)||changed;
    }
    for(const {parking,colliders} of this.lotBlocks.values()){
      changed=this.syncParking(parking,colliders,lotCarFootprint)||changed;
    }
    if(changed)this.physics?.refreshStreetFixtures();
  }

  attachCollisions(physics:RemasterVehiclePhysics){
    this.physics=physics
    for(const placement of this.placed.values())this.install(placement)
    this.installParking()
    for(const block of this.publicBlocks.values())this.installPublicParking(block)
    for(const block of this.lotBlocks.values())this.installPublicParking(block,lotCarFootprint)
  }

  update(focus:Point, quality:Quality, blocked:readonly Point[], camera:ViewPoint=focus){
    if(!quality){
      if(this.placed.size||this.apronNav||this.parkingNav||this.publicBlocks.size||this.lotBlocks.size)this.clear()
      return
    }
    const marketVisible=quality>=2&&Math.hypot(camera.x-1418,camera.z+78)<235;
    const visibleBlocks=(Object.keys(replicaPublicRealms) as Realm[]).filter(key=>{
      const {x,z,range}=replicaPublicRealms[key];
      return quality>=2&&Math.hypot(camera.x-x,camera.z-z)<range;
    });
    const refreshKey=`${this.stream.tileVersion}/${Math.floor(focus.x/spacing)}/${Math.floor(focus.z/spacing)}/${quality}/${marketVisible}/${visibleBlocks}`
    if(refreshKey===this.refreshKey&&blocked===this.lastBlocked){
      this.viewParking(camera);
      return;
    }
    this.refreshKey=refreshKey
    this.lastBlocked=blocked
    this.refreshAprons(quality>=2&&Math.hypot(focus.x-558,focus.z+948)<155)
    this.refreshParking(marketVisible,focus)
    this.refreshPublicBlocks(visibleBlocks,focus)
    if(quality>=2||this.lotBlocks.size)this.refreshMappedLots(camera,focus,quality>=2)
    const radius=radiusPerTier[quality]
    const candidates: {site:ReplicaDressingSite;distance:number}[]=[]
    for(const tile of this.stream.tiles.values()){
      const nav=tile.data
      if(!nav)continue
      const meta=this.tileById.get(nav.id), {origin,size}=this.stream.manifest
      if(!meta)continue
      let sites=this.source.get(nav)
      if(!sites){sites=replicaStreetDressingSites(nav,origin,meta,size);this.source.set(nav,sites)}
      for(const site of sites){
        const distance=squareDistance(focus,site)
        const reach=(site.extended?extendedReach:radius)+(this.placed.has(site.key)?8:0)
        if(site.tier>quality||distance>reach**2||blocked.some(prop=>squareDistance(site,prop)<3.3**2))continue
        candidates.push({site,distance})
      }
    }
    const venueFirst=(candidate:typeof candidates[number])=>
      siteFurnishings.has(candidate.site.kind)&&candidate.site.featured?0:1
    const weight=(candidate:typeof candidates[number])=>
      candidate.distance*(candidate.site.featured ? .24 : candidate.site.accent ? .69 : 1)
    candidates.sort((a,b)=>venueFirst(a)-venueFirst(b)||Number(!!a.site.extended)-Number(!!b.site.extended)||
      weight(a)-weight(b)||a.site.key.localeCompare(b.site.key))
    const next=new Map<string,Placement>()
    const chosen:ReplicaDressingSite[]=[]
    let extended=0
    for(const {site,distance} of candidates){
      if(site.extended?extended>=extendedPerTier[quality]:chosen.length>=layoutsPerTier[quality])continue
      if(chosen.some(other=>overlapsDressing(site,other)))continue
      let existing=this.placed.get(site.key)
      if(!existing){
        // Do not spawn a solid prop on the actor after a graphics or tile change.
        if(distance<3.9**2||!this.clearFootprint(site))continue
        const y=this.groundAt(site.x,site.z)
        if(!Number.isFinite(y))continue
        existing={site,y}
      }
      next.set(site.key,existing)
      chosen.push(site)
      if(site.extended)extended++
    }
    let changed=this.placed.size!==next.size
    for(const [key,placement] of this.placed)if(!next.has(key)){
      changed=true
      if(placement.collider)this.physics?.removeStreetFixture(placement.collider)
    }
    for(const [key,placement] of next)if(!this.placed.has(key)){
      changed=true
      this.install(placement)
    }
    this.placed=next
    // A graphics change also refreshes the optional high wire geometry even if no site moved.
    if(changed||quality!==this.priorQuality)this.draw(quality)
    const visible=this.placed.size||this.aprons||this.parking||this.frontage||this.publicBlocks.size||this.lotBlocks.size;
    if(visible&&!this.root.parent)this.scene.add(this.root)
    else if(!visible)this.root.removeFromParent()
    this.priorQuality=quality
    if(changed)this.physics?.refreshStreetFixtures()
    this.viewParking(camera);
  }

  private clearFootprint(site:ReplicaDressingSite){
    if(!this.canPlace(site.x,site.z))return false
    for(const {parking} of this.publicBlocks.values()){
      if(parking?.actors.some(actor=>squareDistance(site,actor)<3.1**2))return false;
    }
    for(const {parking} of this.lotBlocks.values()){
      if(parking?.actors.some(actor=>squareDistance(site,actor)<3.1**2))return false;
    }
    const [width,depth]=replicaDressingSizes[site.kind]
    if(width<1.1)return true
    const dx=Math.cos(site.yaw)*width*.46,dz=-Math.sin(site.yaw)*width*.46
    const a={x:site.x+dx,z:site.z+dz},b={x:site.x-dx,z:site.z-dz}
    if(siteFurnishings.has(site.kind)||site.kind==='verge'||site.kind==='shrub'||site.kind==='marketbed'||site.kind==='hedge'||
      site.kind==='stonePlanter'||site.kind==='yardBed'||marketPlazaRack(site)){
      const bx=Math.sin(site.yaw)*depth*.44,bz=Math.cos(site.yaw)*depth*.44;
      const y=this.groundAt(site.x,site.z);
      return [a,b].every(p=>[-1,1].every(s=>{
        const x=p.x+s*bx,z=p.z+s*bz;
        return this.canPlace(x,z)&&Math.abs(this.groundAt(x,z)-y)<(siteFurnishings.has(site.kind)?.20:site.featured?.19:.08);
      }));
    }
    return this.canPlace(a.x,a.z)&&this.canPlace(b.x,b.z)&&
      Math.abs(this.groundAt(a.x,a.z)-this.groundAt(b.x,b.z))<.26
  }

  private install(placement:Placement){
    if(!this.physics||placement.collider)return
    const {site,y}=placement
    if(site.kind==='verge'||site.kind==='shrub'||site.kind==='marketbed'||site.kind==='yardBed')return
    const [width,depth,height]=replicaDressingSizes[site.kind]
    const round=site.kind==='lamp'||site.kind==='bannerLamp'||site.kind==='hydrant'||site.kind==='bin'||site.kind==='pole'||site.kind==='flowerpot'||site.kind==='bollard'
    const rotation=round?streetIdentity:new Quaternion().setFromAxisAngle(up,site.yaw)
    // Open canopy overhangs are above the walking volume. The counters, table and bicycles remain solid.
    const openCanopy=site.kind==='cafeSet'||site.kind==='marketStall'||site.kind==='cycleShelter'
    const solidHeight=openCanopy?(site.kind==='cycleShelter'?1.1:.94):height
    const solidDepth=openCanopy?(site.kind==='marketStall'?1.45:1.26):depth
    // Banner cloth is above pedestrian height, but the column occupies the same space as a standard lamp.
    const solidWidth=site.kind==='bannerLamp'?.32:width
    placement.collider=this.physics.addStreetFixture({x:solidWidth,y:solidHeight,z:solidDepth},
      {x:site.x,y:y+solidHeight*.5,z:site.z},rotation,round)
  }

  private draw(quality:Quality){
    for(const pool of this.pools.values())pool.count=0
    const position=new Vector3(),rotation=new Quaternion(),scale=new Vector3(1,1,1),matrix=new Matrix4()
    for(const {site,y} of this.placed.values()){
      let pool=this.pools.get(site.kind)
      if(!pool){
        const lamp=site.kind==='lamp'||site.kind==='bannerLamp'
        const material=lamp?(this.lampMaterial??=streetLampMaterial()):this.material
        pool=new InstancedMesh(replicaFurnitureGeometry(site.kind),material,poolSize)
        pool.name=`Replica streetscape ${site.kind}`
        pool.count=0
        pool.instanceMatrix.setUsage(DynamicDrawUsage)
        pool.castShadow=pool.receiveShadow=true
        this.root.add(pool)
        this.pools.set(site.kind,pool)
      }
      position.set(site.x,y,site.z)
      rotation.setFromAxisAngle(up,site.yaw)
      pool.setMatrixAt(pool.count++,matrix.compose(position,rotation,scale))
    }
    for(const pool of this.pools.values()){
      pool.visible=pool.count>0
      if(!pool.count)continue
      pool.instanceMatrix.needsUpdate=true
      pool.boundingSphere??=new Sphere()
      pool.computeBoundingSphere()
    }
    this.contactShadows(quality)
    this.removeWires()
    if(quality>=3)this.addWires()
  }

  private refreshAprons(visible:boolean){
    const nav=visible?this.stream.tiles.get('0_-1')?.data:undefined;
    if(nav===this.apronNav)return;
    this.apronNav=nav;
    this.aprons?.removeFromParent();
    this.aprons?.geometry.dispose();
    this.aprons?.material.dispose();
    this.aprons=undefined;
    if(!nav)return;
    const geometry=replicaApronGeometry(nav,this.groundAt,this.canPlace);
    if(!geometry)return;
    this.aprons=replicaStreetAprons(geometry);
    this.root.add(this.aprons);
  }

  get sidewalkAprons(){return this.aprons}

  private refreshParking(visible:boolean,focus:Point){
    const nav=visible?this.stream.tiles.get('1_0')?.data:undefined;
    if(nav!==this.parkingNav){
      this.parkingNav=nav;
      this.clearParking();
      if(nav){
        const actors=replicaMarketParking(nav,focus,this.groundAt,this.canPlace);
        const frontage=replicaMarketFrontage(nav,focus,this.groundAt,this.canPlace);
        if(frontage){
          this.frontage=replicaMarketFrontageMesh(frontage.geometry);
          this.root.add(this.frontage);
          actors.push(...frontage.cars);
        }
        if(actors.length){
          this.parking=new ReplicaParkedArtwork(actors,this.groundAt);
          this.parking.root.name='8th Street Market stationary vehicles';
          this.root.add(this.parking.root);
          this.installParking();
        }
      }
    }
  }

  private installParking(){
    if(this.syncParking(this.parking,this.parkingColliders,{x:marketVehicleWidth,y:1.42,z:marketVehicleLength})){
      this.physics?.refreshStreetFixtures();
    }
  }

  private viewParking(camera:ViewPoint){
    if(this.parking)this.parking.view(camera.x,camera.y??this.parking.actors[0].y+1.7,camera.z);
    for(const {parking} of this.publicBlocks.values()){
      if(parking)parking.view(camera.x,camera.y??parking.actors[0].y+1.7,camera.z);
    }
    for(const {parking} of this.lotBlocks.values()){
      if(parking)parking.view(camera.x,camera.y??parking.actors[0].y+1.7,camera.z);
    }
  }

  private refreshMappedLots(camera:ViewPoint,focus:Point,visible:boolean){
    // Only layer additional occupancy on currently loaded collision tiles. Keeping a finished
    // nearby lot until it leaves the window makes the same stalls live across camera cuts.
    const plans=visible?nearbyParkingPlans(camera,320).slice(0,7):[];
    const kept=new Set(plans.map(plan=>plan.key));
    for(const [key,block] of this.lotBlocks){
      if(kept.has(key)&&this.stream.tiles.get(block.nav.id)?.data===block.nav)continue;
      this.removePublicBlock(block);
      this.lotBlocks.delete(key);
    }
    const {origin,size}=this.stream.manifest;
    const keyAt=(x:number,z:number)=>`${Math.floor((x-origin[0])/size)}_${Math.floor((z-origin[1])/size)}`;
    const occupied:Point[]=[...this.parking?.actors??[]];
    for(const {parking} of this.publicBlocks.values())if(parking)occupied.push(...parking.actors);
    for(const block of this.lotBlocks.values())if(block.parking)occupied.push(...block.parking.actors);
    const occupiedLots=[...this.lotBlocks.values()].filter(block=>block.parking).length;
    let loaded=occupiedLots;
    for(const plan of plans){
      if(loaded>=4||this.lotBlocks.has(plan.key))continue;
      const point=plan.slots[0];
      const key=keyAt(point.x,point.z),tile=this.stream.tiles.get(key),nav=tile?.data;
      if(!nav||tile.lod!=='near'||!tile.colliders?.size)continue;
      const block:PublicBlock={nav,colliders:new Map()};
      const actors=placeLotVehicles(plan,focus,nav,occupied,this.groundAt,
        (x,z)=>keyAt(x,z)===key&&this.canPlace(x,z));
      this.lotBlocks.set(plan.key,block);
      if(!actors.length)continue;
      occupied.push(...actors);
      loaded++;
      const markings=pocketParkingMarkings(actors,this.groundAt);
      if(markings){
        block.mesh=replicaMarketFrontageMesh(markings);
        block.mesh.name='Surveyed parking stall tips';
        this.root.add(block.mesh);
      }
      block.parking=new ReplicaParkedArtwork(actors,this.groundAt);
      block.parking.root.name='Surveyed lot occupancy';
      this.root.add(block.parking.root);
      this.installPublicParking(block,lotCarFootprint);
    }
  }

  private refreshPublicBlocks(visible:readonly Realm[],focus:Point){
    for(const [realm,block] of this.publicBlocks){
      if(!visible.includes(realm)||this.stream.tiles.get(block.nav.id)?.data!==block.nav){
        this.removePublicBlock(block);
        this.publicBlocks.delete(realm);
      }
    }
    for(const realm of visible){
      if(this.publicBlocks.has(realm))continue;
      const nav=this.stream.tiles.get(replicaPublicRealms[realm].tile)?.data;
      if(!nav)continue;
      const block:PublicBlock={nav,colliders:new Map()};
      this.publicBlocks.set(realm,block);
      const layout=replicaPublicRealm(nav,realm,focus,this.groundAt,this.canPlace);
      if(!layout)continue;
      block.mesh=replicaPublicRealmMesh(layout.geometry);
      this.root.add(block.mesh);
      const occupied=layout.parking.filter(car=>this.parking?.actors.every(other=>squareDistance(car,other)>4.8**2)??true);
      if(!occupied.length)continue;
      block.parking=new ReplicaParkedArtwork(occupied,this.groundAt);
      block.parking.root.name='Street bay stationary vehicles';
      this.root.add(block.parking.root);
      this.installPublicParking(block);
    }
  }

  private installPublicParking(block:PublicBlock,footprint=replicaPublicVehicleFootprint){
    if(this.syncParking(block.parking,block.colliders,footprint))this.physics?.refreshStreetFixtures();
  }

  private syncParking(parking:ReplicaParkedArtwork<ParkedAppearance>|undefined,colliders:ParkingColliders,
    footprint:{x:number;y:number;z:number}){
    if(!parking)return false;
    parking.update(this.parkedRemoved,true);
    if(!this.physics)return false;
    let changed=false;
    for(const {id,x,y,z,yaw} of parking.actors){
      const fixed=colliders.get(id);
      if(this.parkedRemoved.has(id)){
        if(!fixed)continue;
        this.physics.removeStreetFixture(fixed);
        colliders.delete(id);
      }else{
        if(fixed)continue;
        colliders.set(id,this.physics.addStreetFixture(footprint,{x,y:y+footprint.y*.5,z},
          new Quaternion().setFromAxisAngle(up,yaw)));
      }
      changed=true;
    }
    return changed;
  }

  private removePublicBlock(block:PublicBlock){
    block.parking?.dispose();
    block.mesh?.removeFromParent();
    block.mesh?.geometry.dispose();
    block.mesh?.material.dispose();
    if(block.colliders.size){
      for(const collider of block.colliders.values())this.physics?.removeStreetFixture(collider);
      this.physics?.refreshStreetFixtures();
    }
  }

  private clearParking(){
    this.parking?.dispose();
    this.parking=undefined;
    this.frontage?.removeFromParent();
    this.frontage?.geometry.dispose();
    this.frontage?.material.dispose();
    this.frontage=undefined;
    if(!this.parkingColliders.size)return;
    for(const collider of this.parkingColliders.values())this.physics?.removeStreetFixture(collider);
    this.parkingColliders.clear();
    this.physics?.refreshStreetFixtures();
  }

  private contactShadows(quality:Quality){
    if(quality<2){
      if(this.contacts)this.contacts.visible=false
      return
    }
    if(!this.contacts){
      this.contacts=contactStamp()
      this.root.add(this.contacts)
    }
    const mesh=this.contacts
    mesh.count=0
    mesh.visible=this.placed.size>0
    mesh.material.opacity=quality===3?.14:.20
    const matrix=new Matrix4(),orientation=new Quaternion(),size=new Vector3(),center=new Vector3()
    for(const {site,y} of this.placed.values()){
      const [width,depth]=replicaDressingSizes[site.kind]
      orientation.setFromAxisAngle(up,site.yaw)
      size.set(width*1.7+.24,1,depth*1.85+.22)
      center.set(site.x,y+.025,site.z)
      mesh.setMatrixAt(mesh.count++,matrix.compose(center,orientation,size))
    }
    if(mesh.count){
      mesh.instanceMatrix.needsUpdate=true
      mesh.computeBoundingSphere()
    }
  }

  private addWires(){
    const lanes=new Map<string,Placement[]>()
    for(const p of this.placed.values()){
      if(p.site.kind!=='pole'||!p.site.corridor)continue
      const key=p.site.corridor+':'+p.site.side
      const lane=lanes.get(key)
      if(lane)lane.push(p)
      else lanes.set(key,[p])
    }
    const segments:BufferGeometry[]=[]
    for(const lane of lanes.values()){
      lane.sort((a,b)=>a.site.x+a.site.z*.67-b.site.x-b.site.z*.67)
      for(let i=1;i<lane.length;i++){
        const a=lane[i-1],b=lane[i],d=Math.sqrt(squareDistance(a.site,b.site))
        if(d<10||d>45||Math.abs(a.y-b.y)>4||Math.cos(a.site.yaw-b.site.yaw)<.92)continue
        for(const sign of [-1,1]){
          const end=(p:Placement)=>new Vector3(p.site.x+Math.cos(p.site.yaw)*.6*sign,
            p.y+6.62,p.site.z-Math.sin(p.site.yaw)*.6*sign)
          const from=end(a),to=end(b),mid=from.clone().lerp(to,.5)
          mid.y-=Math.min(.86,d*.022)
          segments.push(new TubeGeometry(new CatmullRomCurve3([from,mid,to]),6,.012,3,false))
        }
      }
    }
    if(!segments.length)return
    const geometry=mergeGeometries(segments)
    for(const segment of segments)segment.dispose()
    if(!geometry)return
    this.wires=new Mesh(geometry,this.wireMaterial)
    this.wires.name='Replica utility wire spans'
    this.root.add(this.wires)
  }

  private removeWires(){
    this.wires?.removeFromParent()
    this.wires?.geometry.dispose()
    this.wires=undefined
  }

  private clear(){
    for(const {collider} of this.placed.values())if(collider)this.physics?.removeStreetFixture(collider)
    this.physics?.refreshStreetFixtures()
    this.placed.clear()
    this.refreshAprons(false)
    this.parkingNav=undefined;
    this.clearParking();
    for(const block of this.publicBlocks.values())this.removePublicBlock(block);
    this.publicBlocks.clear();
    for(const block of this.lotBlocks.values())this.removePublicBlock(block);
    this.lotBlocks.clear();
    this.removeWires()
    this.root.removeFromParent()
    this.refreshKey=''
    this.priorQuality=0
  }

  dispose(){
    this.clear()
    for(const pool of this.pools.values()){pool.dispose();pool.geometry.dispose()}
    this.pools.clear()
    if(this.contacts){
      this.contacts.dispose()
      this.contacts.geometry.dispose()
      this.contacts.material.map?.dispose()
      this.contacts.material.dispose()
    }
    this.material.dispose()
    this.lampMaterial?.dispose()
    this.wireMaterial.dispose()
  }
}
