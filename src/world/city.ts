import * as T from 'three'
import {SpatialHash} from '../core/spatial'
import { buildings, doors, downtownLandmarks, landmarks, squarePavement, nodes, edges, trailCenterline, roadDistance, routeDistance, buildingNear, museumServiceRoads, museumServiceRoadWidth, rand, type Footprint } from './mapData'
import { registeredCenterline } from './osmGraft'
import { Fabric, bench, lamp, tree, flowerbed } from './props'
import {showroomDepth,storefrontBays} from './shopDepth'
import {OZARK_CANOPY_ANCHORS} from './remasterFoliage'
import {isTerryBlockFacade} from './terryBlock'
import {DowntownLandmarks, isHistoricChurch} from './downtownLandmarks'
import {WalkableSurface} from './walkableSurface'
import {SquareFountainWater} from './squareFountainWater'
import {facadeCell} from './blockFacades'
import {facadeFrame,reliefAwning,reliefBelts,reliefCornice,reliefDoor,reliefPiers,reliefPlinth,reliefShopSoffit,reliefSignShelf,reliefWindow} from './storefrontRelief'
import {SquareDetails} from './squareDetails'
import {laneCount, scale, upperStoreys} from './scale'
import {lakeTerrainGeometry, northLakeVisible, waterTerrainGeometry} from './regionalWaterView'
import {northLakeDock, waterBodies, type WaterBody} from '../systems/waterBodies'
import {pursuitTuning} from '../systems/pursuitConfig'
import {SolidWorld} from './solidWorld'
import {campusList,lakeBellaVista,onCampusLot,WORLD_EDGE,WORLD_WEST} from './campuses'
import {buildCampuses} from './campusView'
import {regionalVenues} from './regionalVenues'
import {streetProps} from './streetMischiefView'
import {drawRegionalTree,drawRegionalUnderstory,tagPlainTree,tagShrub} from './regionalVegetation'
import {installRegionalTreeModels} from './regionalTreeModels'
import {placeRegionalVergeTrees} from './regionalVergeTrees'
import {drawRegionalRoadFurnishings,type RegionalStreetFixture} from './regionalStreetDetail'
import {drawPavingUtilities,drawRoadsideUtilities} from './roadsideUtilities'
import {registerRoadLight} from './roadLights'
import {drawRegionalHouse} from './regionalLots'
import {drawRefinedCommercialBay} from './refinedResidential'
import {projectRegionalGround,regionalGroundMap} from './regionalGround'
import {buildCrystalBridgesDetail} from './crystalBridgesDetail'

const tau=Math.PI*2, stone=0xc4b89d, trim=0xe0d4bb, iron=0x3c4746, dark=0x394942
const leaves=[0x67814c,0x7d9055,0x526e4b,0x89975d,0x829653,0x577b54,0x9b985a]
const bricks=[0xb0603f,0x8d432c,0xa9724f,0xb78368,0x895143,0xa36a52,0xc08c68]
const storefront=[0x365954,0x793f3a,0x455455,0x555b41,0x38545f,0x8d6550]
const shopNames=['CLAY & KILN','GROVE PROVISIONS','OAK STREET','NORTHWEST GOODS','SPRING PRESS','OZARK OUTFITTERS','MOSS & FERN','THE CORNER','BENTON BICYCLES','LOCAL COLOR','TRADING POST','WEST END']
const residential=[0xb4afa0,0xaaa68b,0xc3b9a1,0xacc1b1,0xb2b9ba,0xbba18e,0x8a9d95]
const roofs=[0x585c56,0x686b62,0x635951,0x5c6565]
const blockMasonry=[0x9f5647,0xb06550,0xab7855,0x4b7380,0xc1ab83,0x777e62,0x8a4d41,0xbcb092]
const historicBrick:Record<string,number>={
  'DRY GOODS':0x96513a,'SQUARE BOOKS':0xa85545,'FIELD SUPPLY':0x9e574c,'OZARK COFFEE':0xb59b76,
  'VINYL ROOM':0x3c7483,'HARDWARE':0xa05040,'LANTERN STUDIO':0x6e8060,
}
type Obstacle={x:number;z:number;w:number;d:number}
type EntryPoint={x:number;z:number;yaw:number}
type StreetClearance=(x:number,z:number,margin:number)=>boolean
type EntryFinish={frame:number;sill:number;offset?:number;label?:string;keepDoor?:boolean}
const retailEntry:EntryFinish={frame:0x3c5751,sill:0x9c8b73}
const civicEntry:EntryFinish={frame:0x43575d,sill:0xa7a397}
const shopEntry:EntryFinish={frame:0x755047,sill:0xb8aa91,keepDoor:true}
const regionalEntries={
  diner:{...retailEntry,frame:0x48645a,offset:.50},
  gym:{...civicEntry,label:'STRIDE HOUSE'},
  pool:{...retailEntry,frame:0x665448,offset:.50,label:'GAME ROOM'},
  home:{...shopEntry,sill:0xab967a},
  station:{...civicEntry,label:'SQUARE PATROL DESK'},
  outfitter:{...retailEntry,label:'TRAILHEAD OUTFITTERS'},
  roadhouse:{...retailEntry,frame:0x855348},
  precinct:civicEntry,
  commons:{...civicEntry,frame:0x4b6e79,label:'COMMUNITY CENTER'},
  tigerGym:{...civicEntry,frame:0x615647,label:'TIGER GYM'},
  wolverineGym:{...civicEntry,frame:0x3c535e,label:'WOLVERINE GYM'},
  library:{...civicEntry,frame:0x526a59,sill:0xb8a88b,label:'READING ROOM'},
  amazeum:{...civicEntry,frame:0x397782,sill:0xb39c76,label:'MAIN ENTRANCE'},
  thaden:{...civicEntry,frame:0x38546d,label:'TERMINAL ENTRANCE'},
} satisfies Record<Exclude<keyof typeof regionalVenues,'lobby'>,EntryFinish>
const choose=<A>(a:A[],r:()=>number)=>a[Math.floor(r()*a.length)]
const yawOf=(face:Footprint['face'])=>face==='E'?Math.PI/2:face==='W'?-Math.PI/2:face==='N'?Math.PI:0
const nodeLookup=new Map(nodes.map(n=>[n.id,n]))
const decorAnchors=[...landmarks,...Object.values(doors),...Object.values(regionalVenues).map(v=>v.door)]
const campusDrives=[...campusList.map(campus=>campus.drive),lakeBellaVista.drive]
const nearSquare=(x:number,z:number)=>Math.abs(x)<108&&Math.abs(z)<105

function clearRegionalDetail(x:number,z:number,radius:number,roadBuffer:number){
  return !nearSquare(x,z)&&roadDistance(x,z)>radius+roadBuffer&&!buildingNear(x,z,radius*2)&&!onCampusLot(x,z,radius)&&
    !campusDrives.some(drive=>Math.abs(drive.x-x)<drive.w/2+radius&&Math.abs(drive.z-z)<drive.d/2+radius)&&
    ((x-329)/174)**2+((z+751)/125)**2>1&&((x+416)/218)**2+((z+1490)/195)**2>1&&
    !decorAnchors.some(point=>Math.abs(point.x-x)<radius+8&&Math.abs(point.z-z)<radius+8)
}

function entryWallGap(door:EntryPoint,box:Obstacle){
  const c=Math.cos(door.yaw),s=Math.sin(door.yaw),x=door.x-box.x,z=door.z-box.z
  const halfWidth=(Math.abs(c)*box.w+Math.abs(s)*box.d)/2
  if(Math.abs(x*c-z*s)>halfWidth-1.4)return Infinity
  const halfDepth=(Math.abs(s)*box.w+Math.abs(c)*box.d)/2
  const gap=x*s+z*c-halfDepth
  return gap>=0?gap:Infinity
}

/** Shoulder lines, lane dashes, cobra-head lights and sign gantries on I-49. */
function paintHighwayCorridor(clearStreet:StreetClearance,f:Fabric,at:(t:number,side:number)=>number[],len:number,width:number,yaw:number){
  const lanes=laneCount(width,'highway')/2,inner=.6+.85/2
  for(const side of [-1,1]){
    const n=Math.ceil(len/90)
    for(let j=0;j<n;j++){const [x,z]=at(len*(j+.5)/n,side*(width/2-2.5));f.box(x,.085,z,.15,.012,len/n-.2,0xd9d6bd,'marking',yaw)}
    for(let l=1;l<lanes;l++)for(let t=6;t<len-6;t+=12){const [x,z]=at(t,side*(inner+l*scale.freewayLane));f.box(x,.085,z,.13,.012,3,0xd9d6bd,'marking',yaw)}
    for(let t=25;t<len-10;t+=60){
      const [x,z]=at(t,side*(width/2+1.2)),[ax,az]=at(t,side*(width/2-1.4))
      if(clearStreet(x,z,1.2)){
        f.post(x,5,z,.22,10,iron);f.bar(x,9.9,z,ax,9.9,az,.14,iron)
        if(f.hardwareDetail){
          f.shape('bulb',ax,9.86,az,.41,.17,.24,0xffdfa5,'lamp',yaw)
          registerRoadLight(f.scene,ax,az,9.86,0xffdfa5,yaw)
        }
      }
    }
  }
  const gantry=[len*.5,len*.5-20,len*.5+20].find(t=>[-1,1].every(side=>{
    const [x,z]=at(t,side*(width/2+.8))
    return clearStreet(x,z,1.2)
  }))
  if(gantry===undefined)return
  const [lx,lz]=at(gantry,-(width/2+.8)),[rx,rz]=at(gantry,width/2+.8),[cx,cz]=at(gantry,0)
  f.post(lx,3.6,lz,.32,7.2,iron);f.post(rx,3.6,rz,.32,7.2,iron);f.bar(lx,7,lz,rx,7,rz,.3,iron)
  f.box(cx,6.1,cz,width*.6,1.7,.12,0x1f6b45,'paint',yaw)
}

/**
 * One tree the city planted, for later packages that refine trees (read-only).
 * y is the trunk base (0 on flat ground, raised on the museum hills); solid trees
 * carry the collision footprint height*.048 in the city obstacles.
 */
export type TreeSite=Readonly<{x:number;z:number;y:number;height:number;radius:number;seed:number;
  source:'square'|'plaza'|'hillside'|'ravine'|'museum'|'regional'|'verge';solid:boolean}>

export class City{
  obstacles:Obstacle[]=[]
  readonly solidWorld=new SolidWorld()
  readonly impactExamples:{kind:'tree'|'hill'|'mountain';x:number;z:number;w:number;d:number}[]=[]
  private readonly detailedObstacles=new Set<Obstacle>()
  private readonly walkable=new WalkableSurface()
  private readonly refinedTrees?:ReturnType<typeof installRegionalTreeModels>
  private readonly trees:TreeSite[]=[]
  private f:Fabric
  private landmarks:DowntownLandmarks
  private fountain:SquareFountainWater
  private squareDetails:SquareDetails
  private crystalSurfaces?:T.Object3D
  private refineCrystalSurfaces?:(enabled:boolean)=>void
  private random=rand(80303)
  private terrainColor=new T.Color(0x8fa866)
  private flatTerrain=new T.MeshBasicMaterial({color:this.terrainColor})
  private litTerrain=new T.MeshLambertMaterial({color:this.terrainColor})
  // Keep the low, late-drawn ground stable where it meets road and path tiles.
  private readonly flatGround=new T.PlaneGeometry(9400,9400,4,4)
  private readonly lakeGround=lakeTerrainGeometry()
  private readonly pondGround=waterTerrainGeometry([waterBodies.museumPond])
  private readonly creekGround=waterTerrainGeometry([waterBodies.colerCreek])
  private readonly memorialGround=waterTerrainGeometry([waterBodies.memorialPool])
  private terrain=new T.Mesh<T.BufferGeometry,T.Material>(this.flatGround,this.flatTerrain)
  constructor(scene:T.Scene,private readonly software=false){
    this.f=new Fabric(scene,software,this.solidWorld,(x,z)=>buildingNear(x,z,.42))
    const terrain=this.terrain
    terrain.rotation.x=-Math.PI/2;terrain.position.y=-.09;terrain.receiveShadow=true;terrain.name='Ozark grassland'
    const regionalMap=regionalGroundMap(software)
    for(const material of [this.flatTerrain,this.litTerrain]){
      material.map=regionalMap
      projectRegionalGround(material,software)
    }
    // The ground only fills gaps between opaque streets and buildings. Their
    // depth can reject covered terrain fragments before lighting and fog.
    terrain.renderOrder=8000
    scene.add(terrain)
    this.roads()
    for(const b of buildings){
      this.detailedObstacle({x:b.x,z:b.z,w:b.w,d:b.d})
      this.solidWorld.boxAt(b.x,b.h/2-.09,b.z,b.w,b.h,b.d)
      if(b.style!=='museum'&&!isTerryBlockFacade(b)&&!isHistoricChurch(b))this.building(b)
    }
    this.landmarks=new DowntownLandmarks(this.f,buildings,software)
    this.obstacles.push(...this.landmarks.towerSupports)
    this.squareDetails=new SquareDetails(scene,software,this.solidWorld)
    this.square();this.museum();this.districts()
    buildCampuses(this.f,this.walkable,this.obstacles,software,this.solidWorld,obstacle=>this.detailedObstacle(obstacle))
    this.venueEntrances();this.landscape()
    if(!software)this.refinedTrees=installRegionalTreeModels(scene)
    this.installGround()
    this.fountain=new SquareFountainWater(scene,software)
  }
  /** Every tree the city planted, in planting order. Read-only; the list never changes after start-up. */
  treeSites():readonly TreeSite[]{return this.trees}
  private treeSite(x:number,z:number,y:number,height:number,radius:number,seed:number,source:TreeSite['source'],solid=false){
    this.trees.push(Object.freeze({x,z,y,height,radius,seed,source,solid}))
  }
  get physicsObstacles(){return this.obstacles.filter(obstacle=>!this.detailedObstacles.has(obstacle))}
  walkableHeight(x:number,z:number,ceiling=Infinity){return this.solidWorld.height(x,z,this.walkable.height(x,z,ceiling),ceiling)}
  private detailedObstacle(obstacle:Obstacle){
    this.obstacles.push(obstacle)
    this.detailedObstacles.add(obstacle)
  }
  private installGround(){
    const bodies:readonly WaterBody[]=[waterBodies.northLake,waterBodies.museumPond,waterBodies.colerCreek,waterBodies.memorialPool]
    const ground=waterTerrainGeometry(bodies)
    const transform=new T.Matrix4().makeRotationX(-Math.PI/2).setPosition(0,-.09,0)
    this.solidWorld.terrainGeometry(ground,transform,true,false)
    ground.dispose()
    const span=WORLD_EDGE-WORLD_WEST,mid=(WORLD_EDGE+WORLD_WEST)/2,thickness=6
    for(const side of [-1,1]){
      const outside=side<0?WORLD_WEST-thickness/2:WORLD_EDGE+thickness/2
      this.solidWorld.boxAt(outside,160,0,thickness,420,WORLD_EDGE*2+2*thickness)
      this.solidWorld.boxAt(mid,160,side*(WORLD_EDGE+thickness/2),span+2*thickness,420,thickness)
    }
    const dock=northLakeDock
    this.solidWorld.boxAt(dock.x,(dock.top+dock.bottom)/2,dock.z,dock.w,dock.top-dock.bottom,dock.d,0,true)
    for(const post of dock.posts){
      this.solidWorld.boxAt(post.x,(post.top+post.bottom)/2,post.z,post.w,post.top-post.bottom,post.d)
    }
  }
  forShadowPool(visit:Parameters<Fabric['forShadowPool']>[0]){this.f.forShadowPool(visit)}
  surfaceQuality(enabled:boolean){this.f.setSurfaceQuality(enabled)}
  shadows(enabled:boolean){this.terrain.material=enabled?this.litTerrain:this.flatTerrain;this.f.shadows(enabled)}
  /**
   * treeTier is the realism tier (0 Low, 1 Medium, 2 High, 3 Ultra). Today
   * refined buildings, card trees and the museum surfaces switch on at 3 only.
   */
  update(x:number,z:number,reach:number,night:number,wet:number,time:number,camera?:T.Camera,groundLight?:T.Color,signalTime=time,treeTier:0|1|2|3=0){
    const refineExterior=treeTier>=3&&reach>1
    if(this.refinedTrees){
      this.f.setRefinedBuildings(refineExterior)
      this.f.setRefinedTrees(camera?this.refinedTrees(camera,refineExterior,time):undefined)
    }
    this.terrain.visible=reach>1
    if(this.crystalSurfaces){
      this.crystalSurfaces.visible=reach>1&&Math.hypot(x-329,z+751)<reach+185
      if(this.crystalSurfaces.visible)this.refineCrystalSurfaces?.(refineExterior)
    }
    this.terrain.geometry=reach>1&&northLakeVisible(x,z)?this.lakeGround:
      Math.hypot(x-329,z+751)<420?this.pondGround:
      x>-1340&&x<-845&&z>810&&z<1275?this.creekGround:
      Math.hypot(x-1700,z+405)<200?this.memorialGround:this.flatGround
    if(groundLight)this.flatTerrain.color.copy(this.terrainColor).multiply(groundLight)
    this.landmarks.update(x,z,reach)
    this.fountain.update(x,z,reach,night,time)
    this.squareDetails.update(x,z,reach)
    this.f.stream(x,z,reach,camera);this.f.updateLight(night,wet,signalTime,groundLight)
  }
  /** Entrance finish stays in the static batches. The existing world doors and solids drive gameplay. */
  private venueEntrances(){
    const walls=[...buildings,...campusList.flatMap(campus=>campus.blocks)]
    const attach=(door:EntryPoint,finish:EntryFinish)=>{
      let gap=Infinity
      for(const wall of walls)gap=Math.min(gap,entryWallGap(door,wall))
      if(gap<=3)this.entryTrim(door,finish,gap)
    }
    attach({...doors.shop,yaw:Math.PI/2},shopEntry)
    attach({...doors.garage,yaw:Math.PI},{frame:0x4a5353,sill:0x9d9789,offset:.23})
    attach({...doors.museum,yaw:0},{...civicEntry,offset:.21})
    for(const room of Object.keys(regionalEntries) as (keyof typeof regionalEntries)[]){
      const {door,yaw}=regionalVenues[room]
      attach({...door,yaw},regionalEntries[room])
    }

    // The museum lobby entrance is west of the gallery shell. Extend its roof
    // line over an open connector, keeping the existing turning space clear.
    const f=this.f,{door}=regionalVenues.lobby
    const deckEnd=doors.museum.x-19+.30,deckStart=door.x-3.15
    f.tier='mid'
    f.box((deckStart+deckEnd)/2,3.47,door.z-2.25,deckEnd-deckStart,.24,4.05,0x777d70)
    f.box((deckStart+deckEnd)/2,3.30,door.z-.31,deckEnd-deckStart,.14,.18,0x876d53)
    f.box(door.x,.090,door.z+1.80,5.5,.02,4.40,0xb3aa96)
    for(const x of [door.x-2.63,door.x+2.63,deckEnd-.24]){
      f.box(x,1.60,door.z-1.15,.23,3.2,.23,0x575f55)
      f.box(x,3.22,door.z-2.17,.24,.18,2.95,0xb4946d)
    }
    f.plaque(door.x,3.08,door.z-.21,5.05,.37,0,'CRYSTAL BRIDGES LOBBY','#4c5852','#eee3c9',false)
    f.tier='items'
    this.entryTrim({...door,yaw:0},{...civicEntry,keepDoor:true},.36)
  }
  private entryTrim(door:EntryPoint,finish:EntryFinish,gap:number){
    const f=this.f,c=Math.cos(door.yaw),s=Math.sin(door.yaw)
    const offset=finish.offset??.13,front=offset-gap
    const box=(u:number,y:number,depth:number,w:number,h:number,d:number,color:number,surface:Parameters<Fabric['box']>[7]='paint')=>
      f.box(door.x+u*c+depth*s,y,door.z-u*s+depth*c,w,h,d,color,surface,door.yaw)
    const paving=Math.max(.135,this.walkable.height(door.x,door.z)+.022)
    const sillBack=Math.min(.03,front+.06)
    const sillFront=.24
    f.tier='detail'
    box(0,paving,(sillFront+sillBack)/2,2.17,.025,sillFront-sillBack,finish.sill)
    box(0,paving+.003,sillFront,2.18,.015,.043,0x675c4d)
    if(!finish.keepDoor){
      box(0,1.34,front,2.12,2.48,.13,0x333c39)
      for(const side of [-1,1]){
        box(side*.51,1.42,front+.08,.93,1.91,.046,side<0?0x718683:0x5d7778,'glass')
        box(side*1.02,1.43,front+.135,.13,2.59,.16,finish.frame)
        box(side*.51,.36,front+.10,.93,.25,.065,finish.frame)
        box(side*.17,1.22,front+.145,.052,.25,.053,0xac9770)
      }
      box(0,1.42,front+.128,.071,2.04,.081,finish.frame)
      box(0,2.73,front+.14,2.22,.15,.22,finish.frame)
      box(0,2.64,front+.19,2.09,.037,.09,finish.sill)
    }
    if(finish.label){
      const width=Math.min(4.6,Math.max(2.8,finish.label.length*.205)),distance=front+.24
      f.plaque(door.x+s*distance,3.07,door.z+c*distance,width,.33,door.yaw,finish.label,'#354640','#eedfc0',false)
    }
    f.tier='items'
  }
  private roads(){
    const f=this.f, degree=new Map<string,number>(),widthAt=new Map<string,number>(),r=this.random
    const roadside:RegionalStreetFixture[]=[]
    const streets=edges.filter(e=>e.kind==='street').map(e=>({a:nodeLookup.get(e.a)!,b:nodeLookup.get(e.b)!,width:e.width}))
    for(const e of edges){
      const a=nodeLookup.get(e.a)!,b=nodeLookup.get(e.b)!,dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz),ex=dx/len,ez=dz/len
      const at=(t:number,side:number)=>[a.x+ex*t+ez*side,a.z+ez*t-ex*side]
      const trail=e.kind==='trail',hwy=e.kind==='highway',dirt=e.name.startsWith('Coler')
      if(!trail)for(const id of [e.a,e.b]){degree.set(id,(degree.get(id)??0)+1);widthAt.set(id,Math.max(widthAt.get(id)??0,e.width))}
      const detour=trailCenterline(e),line=(e.kind==='street'?registeredCenterline(e.a,e.b):detour)??[a,b]
      for(let j=1;j<line.length;j++){
        const p=line[j-1],q=line[j],sx=q.x-p.x,sz=q.z-p.z,span=Math.hypot(sx,sz)
        if(span<.05)continue;
        roadside.push({a:p,b:q,kind:trail?'trail':hwy?'highway':'street',width:e.width,name:e.name,speed:e.speed,
          pointDistance:roadDistance,canPlace:(x,z,radius)=>clearRegionalDetail(x,z,radius,0)&&
            !streetProps.some(prop=>Math.hypot(prop.x-x,prop.z-z)<radius+3)})
        const heading=Math.atan2(sx,sz),count=Math.ceil(span/92),part=span/count
        for(let i=0;i<count;i++){
          const t=(i+.5)/count,x=p.x+sx*t,z=p.z+sz*t,downtown=Math.abs(x)<248&&Math.abs(z)<245
          const y=trail?.024:hwy?.049:.036,paving=downtown&&!detour?4.25:!hwy&&!trail?1.7:0
          if(paving)f.box(x,.005,z,e.width+2*paving,.105,part+.06,downtown?0xcabca5:0xb6b5a3,'paving',heading)
          if(paving)this.walkable.add(x,z,e.width+2*paving,part+.06,.0575,heading)
          f.box(x,y,z,e.width,.054,part+.035,trail?(dirt?0xb39670:0x8b9586):hwy?0x53565a:0x616160,trail?'paint':'road',heading)
          this.walkable.add(x,z,e.width,part+.035,y+.027,heading)
          if(!trail&&!hwy)for(const s of [-1,1]){
            const offset=s*(e.width/2+.12)
            if(downtown){
              f.box(x+sz/span*offset,.086,z-sx/span*offset,.24,.14,Math.max(.02,part-.10),0xe0d7c3,'paint',heading)
              this.walkable.add(x+sz/span*offset,z-sx/span*offset,.24,Math.max(.02,part-.10),.156,heading)
            }else{
              const X=x+sz/span*offset,Z=z-sx/span*offset,length=Math.max(.02,part-.10)
              if(this.software){
                f.box(X,.049,Z,.27,.030,length,0xaaa99c,'paint',heading)
              }else{
                f.box(X,.072,Z,.27,.086,length,0xc8c4b6,'concrete',heading)
                const inner=offset-s*.135
                f.shape('tile',x+sz/span*inner,.086,z-sx/span*inner,length,1,.056,0xb7b3a8,'concrete',heading-s*Math.PI/2,0,Math.PI/2)
                this.walkable.add(X,Z,.27,length,.115,heading)
              }
            }
          }
          if(line.length>2&&(e.width>=11||downtown))for(const side of [-.13,.13]){
            if(!trail&&part>1)f.box(x+sz/span*side,.084,z-sx/span*side,.11,.014,part-.1,0xc3a367,'marking',heading)
          }
        }
        if(detour)for(let s=2;s<span-1;s+=4.5){
          f.box(p.x+sx*s/span,.17,p.z+sz*s/span,.18,.016,1.45,0x6cb38e,'paint',heading)
        }
      }
      if(!trail){
        if(line.length===2&&(e.width>=11||Math.abs(a.x)<370&&Math.abs(a.z)<370)){
          for(const side of [-.13,.13]){
            const n=Math.ceil((len-16)/88);for(let j=0;j<n;j++){const [x,z]=at(8+(len-16)*(j+.5)/n,side);f.box(x,.084,z,.11,.014,(len-16)/n+.01,0xc3a367,'marking',yaw)}
          }
        }
        if(e.width>=17)for(let t=13;t<len-9;t+=12)for(const side of [-1,1]){const [x,z]=at(t,side*e.width*.25);f.box(x,.09,z,.14,.015,4.6,0xd9d6bd,'marking',yaw)}
        if(hwy){
          const streetsNearby=streets.filter(({a:p,b:q})=>
            Math.max(p.x,q.x)>=Math.min(a.x,b.x)-28&&Math.min(p.x,q.x)<=Math.max(a.x,b.x)+28&&
            Math.max(p.z,q.z)>=Math.min(a.z,b.z)-28&&Math.min(p.z,q.z)<=Math.max(a.z,b.z)+28)
          const clearStreet:StreetClearance=(x,z,margin)=>!streetsNearby.some(({a:p,b:q,width})=>{
            const dx=q.x-p.x,dz=q.z-p.z,span=dx*dx+dz*dz
            const t=Math.max(0,Math.min(1,((x-p.x)*dx+(z-p.z)*dz)/span))
            return Math.hypot(x-p.x-dx*t,z-p.z-dz*t)<=width/2+margin
          })
          const shoulder=e.width/2-.45
          for(let t=10;t<len-8;t+=30){
            // Keep the painted centerline traversable. Concrete protects the
            // east shoulder and stops before every crossing street or ramp.
            if([-14,-7,0,7,14].some(offset=>{
              const [x,z]=at(t+offset,shoulder)
              return !clearStreet(x,z,4)
            }))continue
            const [x,z]=at(t,shoulder)
            f.box(x,.51,z,.85,.96,28,0xb9b5a3,'paint',yaw)
          }
          const highwayCorridor=paintHighwayCorridor.bind(undefined,clearStreet)
          highwayCorridor(f,at,len,e.width,yaw)
        }else if(e.name==='Central Avenue'||e.name==='Main Street'||e.name==='Walton Blvd / US-71B'){
          for(let t=20;t<len-12;t+=32){const [x,z]=at(t,(e.width/2+1.3)*(Math.floor(t/32)%2?1:-1));if(Math.abs(x)<250&&Math.abs(z)<240&&Math.abs(x)+Math.abs(z)>43)lamp(f,x,z,5.0)}
        }
      } else if(!dirt&&!detour)for(let t=5;t<len-3;t+=14){const [x,z]=at(t,0);f.box(x,.061,z,.075,.014,2.25,0xe3c57f,'paint',yaw)}
    }
    for(const n of nodes){
      const x=n.x,z=n.z,w=widthAt.get(n.id)??0,deg=degree.get(n.id)??0
      if(deg<2||w>19)continue
      f.box(x,.069,z,w+.04,.026,w+.04,0x616160,'road')
      this.walkable.add(x,z,w+.04,w+.04,.082)
      if(Math.abs(x)===36&&Math.abs(z)===36){
        f.box(x,.084,z,w+.26,.022,w+.26,0x815b4d,'brick')
        for(const side of [-1,1]){
          f.box(x,.091,z+side*(w/2+.10),w+.33,.016,.18,0xb28670,'brick')
          f.box(x+side*(w/2+.10),.091,z,.18,.016,w+.33,0xb28670,'brick')
        }
      }
      if(deg<3||Math.abs(x)>425||Math.abs(z)>420)continue
      f.tier='mid'
      const downtown=Math.abs(x)<180&&Math.abs(z)<168
      const stripes=Math.max(3,Math.floor((w-1.25)/2.65))
      if(downtown||w>=12)for(const dir of [-1,1])for(let i=-stripes;i<=stripes;i++){
        f.box(x+i*.98,.101,z+dir*(w/2+1.65),.47,.012,2.1,0xe3dcc7,'marking')
        f.box(x+dir*(w/2+1.65),.102,z+i*.98,2.1,.012,.47,0xe3dcc7,'marking')
      }
      if(!downtown&&r()>.4){f.tier='items';continue}
      for(const s of [-1,1]){
        const X=x+s*(w/2+1.85),Z=z+s*(w/2+1.85) // 1.85 m back from the kerb corner: a tight turn clears the post
        f.post(X,2.25,Z,.20,4.5,iron)
        f.bar(X,4.2,Z,X-s*2.65,4.2,Z,.13,iron)
        f.box(X-s*2.65,3.90,Z,.45,1.06,.37,0x333831)
        const zn=Z+s*.20
        f.shape('ball',X-s*2.65,4.18,zn,.24,.24,.12,0xffffff,'redNS')
        f.shape('ball',X-s*2.65,3.66,zn,.24,.24,.12,0xffffff,'greenNS')
        f.box(X,3.9,Z-s*.6,.37,1.06,.45,0x343b36)
        const xn=X+s*.20
        f.shape('ball',xn,4.18,Z-s*.6,.12,.24,.24,0xffffff,'redEW')
        f.shape('ball',xn,3.66,Z-s*.6,.12,.24,.24,0xffffff,'greenEW')
        if(downtown&&s===1){f.plaque(X,3.0,Z+.13,2.9,.43,0,z===36?'CENTRAL AVE':x===36?'MAIN ST':'DOWNTOWN','#315851','#f2e7cc',false)}
      }
      f.tier='items'
    }
    drawRegionalRoadFurnishings(f,roadside,this.software)
    drawPavingUtilities(f,roadside,this.software)
    drawRoadsideUtilities(f,roadside,this.software)
  }
  private building(b:Footprint){
    const f=this.f,r=rand((b.x*2438+b.z*3671)|0),{x,z,w,d,h,style}=b,yaw=yawOf(b.face)
    const c=Math.cos(yaw),s=Math.sin(yaw),W=Math.abs(c)>.5?w:d,D=Math.abs(c)>.5?d:w
    const point=(u:number,n:number)=>[x+u*c+n*s,z-u*s+n*c]
    const box=(u:number,y:number,n:number,ww:number,hh:number,dd:number,color:number,mat:Parameters<Fabric['box']>[7]='paint')=>{const [a,b]=point(u,n);f.box(a,y,b,ww,hh,dd,color,mat,yaw)}
    const sign=(u:number,y:number,n:number,ww:number,hh:number,text:string,bg?:string,fg?:string,serif=true)=>{const [a,b]=point(u,n);f.plaque(a,y,b,ww,hh,yaw,text,bg,fg,serif)}
    const front=D/2
    const bank=choose(storefront,r),wall=choose(bricks,r),roof=choose(roofs,r)
    if(style==='house'){
      const siding=choose(residential,r),along=w>d?Math.PI/2:0
      const drawHouseShell=()=>{
        f.box(x,h/2,z,w,h,d,siding)
        f.shape('roof',x,h+.99,z,Math.min(w,d)+1.1,2.7,Math.max(w,d)+1.0,roof,'paint',along)
      }
      if(!nearSquare(x,z)){
        drawRegionalHouse(f,b,siding,roof,yaw,W,D,this.software,(x,z,radius)=>clearRegionalDetail(x,z,radius,1.8),drawHouseShell)
        return
      }
      drawHouseShell()
      if(Math.abs(x)<385&&Math.abs(z)<380){
        f.tier='mid'
        for(const side of [-1,1])for(const n of [-D*.24,D*.24]){
          const [X,Z]=point(side*(W/2+.024),n)
          f.facade(X,h*.5,Z,D*.50,h-.08,yaw+side*Math.PI/2,facadeCell.house,siding)
        }
        f.tier='items'
      }
      f.detail=true
      box(-W*.29,h*.55,front+.04,W*.16,1.45,.11,0x5b7271,'glass')
      box(W*.31,h*.56,front+.04,W*.15,1.36,.11,0xdac297,'window')
      box(.3,1.08,front+.04,1.15,2.15,.13,bank)
      box(0,2.64,front+.85,4.2,.24,2.15,roof);box(0,.16,front+.85,4.2,.28,2.15,stone)
      for(const u of [-1.75,1.75])box(u,1.37,front+1.75,.16,2.55,.16,trim)
      box(-W*.23,h+1.37,0,1.12,2.2,1.23,0xa47f6d,'brick')
      f.detail=false
      return
    }
    if(style==='court'){
      const buff=0xc8bda4,terra=0xded7c7,dress=0xbdb29d,limestone=0xc9c2ae,center=-1.4,half=14.7,porch=3.35
      const pane=0x4a6460
      const arched=(u:number,base:number,aw:number,ah:number)=>{
        const rad=aw/2,top=base+ah
        box(u,base+ah/2,front+.03,aw,ah,.12,pane)
        for(let k=0;k<9;k++){
          const c=(-1+2*(k+.5)/9)*rad,hh=Math.sqrt(Math.max(.001,rad*rad-c*c))
          box(u+c,top+hh/2,front+.03,aw/9+.012,hh,.12,pane)
        }
        for(const s of [-1,1])box(u+s*(rad+.10),base+ah/2,front+.12,.21,ah+.02,.25,terra,'stone')
        for(let k=0;k<12;k++){
          const a=Math.PI*k/12,b=Math.PI*(k+1)/12
          const [ax,az]=point(u+(rad+.10)*Math.cos(a),front+.12),[bx,bz]=point(u+(rad+.10)*Math.cos(b),front+.12)
          f.bar(ax,top+(rad+.10)*Math.sin(a),az,bx,top+(rad+.10)*Math.sin(b),bz,.23,terra,'stone','box',.28)
        }
        box(u,top+rad+.16,front+.14,.37,.58,.30,terra,'stone')
        box(u,base+.10,front+.14,aw+.54,.20,.38,dress,'stone')
        box(u,base-.17,front+.14,aw+.30,.15,.32,terra,'stone')
        box(u,base+ah*.52,front+.15,aw,.07,.10,terra,'stone')
        box(u,base+ah*.74,front+.045,aw-.26,.34,.05,0x6f8e88)
      }
      const small=(u:number,y:number,aw:number,ah:number)=>{
        box(u,y,front+.03,aw,ah,.10,pane)
        for(const s of [-1,1])box(u+s*(aw/2+.08),y,front+.10,.17,ah+.02,.20,terra,'stone')
        box(u,y+ah/2+.10,front+.10,aw+.42,.20,.23,terra,'stone')
        box(u,y+ah/2+.25,front+.11,aw*.44,.09,.26,terra,'stone')
        box(u,y-ah/2-.09,front+.10,aw+.38,.16,.25,dress,'stone')
      }
      box(0,7.4,-porch/2,W,14.8,D-porch,buff,'stone')
      for(const side of [-1,1]){
        const width=(W/2-half)-side*center,u=side*(W/2-width/2)
        box(u,7.4,front-porch/2,width,14.8,porch, buff,'stone')
        box(u,.86,front+.06,width-.08,1.72,.16,dress,'stone')
        for(const y of [.94,1.40,1.86])box(u,y,front+.15,width-.24,.05,.10,terra,'stone')
        box(u,1.80,front+.14,width+.18,.20,.36,terra,'stone')
        box(u,14.36,front+.12,width+.20,.32,.42,terra,'stone')
        for(const d of [-1.6,1.6]){
          arched(u+d,2.55,1.74,2.55)
          arched(u+d,8.02,1.74,2.10)
          small(u+d,12.42,1.22,1.18)
        }
        box(u,7.6,front+.06,.36,12.9,.24,terra,'stone')
        box(u,6.82,front+.09,.52,.30,.30,terra,'stone')
        for(const s of [-1,1])box(u+s*(width/2-.34),7.6,front+.06,.44,12.9,.25,terra,'stone')
        const quoin=side*(W/2-.30)
        for(let k=0;k<7;k++)box(quoin,1.5+k*1.9,front+.07,k%2?.86:.60,.70,.20,terra,'stone')
      }
      box(center,10.58,front-.24,29.4,8.5,.48,buff,'stone')
      box(center,1.22,front-1.62,29.4,2.44,3.25,limestone,'stone')
      for(let step=0;step<14;step++){
        const y=(step+1)*2.44/14,d=(14-step)*.256
        box(center,y/2,front+d/2,23.4,y,d,limestone,'stone')
      }
      for(let c=0;c<6;c++){
        const u=center-half+c*5.88,[X,Z]=point(u,front+.18);
        box(u,4.25,front-.20,.71,3.62,.83,terra,'stone')
        f.post(X,10.27,Z,.71,7.87,terra,'stone')
        box(u,6.53,front+.18,1.04,.34,1.02,terra,'stone')
        box(u,6.78,front+.18,1.16,.12,1.14,terra,'stone')
        box(u,14.18,front+.16,1.07,.47,1.04,terra,'stone')
        box(u,14.49,front+.16,1.22,.15,1.18,terra,'stone')
        for(const s of [-1,1])box(u+s*.40,14.18,front+.16,.17,.44,.20,terra,'stone')
      }
      for(let i=0;i<5;i++){
        const u=center+(i-2)*5.88,r=1.8,n=front-porch+.07
        box(u,3.60,n,3.28,2.96,.10,0x40544e,'glass')
        for(let k=0;k<9;k++){
          const c=(-1+2*(k+.5)/9)*1.66,hh=Math.sqrt(Math.max(.001,1.66*1.66-c*c))
          box(u+c,5.08+hh/2,n,3.32/9+.012,hh,.10,0x4a615c)
        }
        for(const s of [-1,1]){
          box(u+s*1.68,3.60,n+.05,.17,3.04,.16,terra,'stone')
          box(u+s*.56,2.86,n+.06,.10,1.60,.12,0x2f3d38)
          box(u+s*1.12,2.86,n+.06,.10,1.60,.12,0x2f3d38)
        }
        box(u,5.04,n+.06,3.36,.15,.18,terra,'stone')
        box(u,2.13,n+.06,3.44,.17,.22,terra,'stone')
        box(u,3.57,n+.075,.09,2.94,.10,terra,'stone')
        box(u,5.72,n+.075,.09,1.36,.10,terra,'stone')
        box(u,2.52,n+.075,2.28,.07,.08,0x8f8467)
        for(let j=0;j<12;j++){
          const a=Math.PI*j/12,b=Math.PI*(j+1)/12,ah=5.08+r*Math.sin(a),bh=5.08+r*Math.sin(b)
          const [ax,az]=point(u+r*Math.cos(a),n+.05),[bx,bz]=point(u+r*Math.cos(b),n+.05)
          f.bar(ax,ah,az,bx,bh,bz,.27,terra,'stone','box',.38)
        }
        box(u,6.93,n+.02,.39,.48,.51,terra,'stone')
        arched(u,7.62,2.28,2.12)
        small(u,12.10,1.78,1.30)
      }
      box(center,14.62,front+.07,29.4,.34,.34,terra,'stone')
      f.box(x,15.03,z,w+.6,.66,d+.66,terra,'stone');f.box(x,15.47,z,w+.84,.25,d+.85,terra,'stone');
      f.box(x,16.29,z,w,1.40,d,buff,'stone');f.box(x,17.05,z,w+.22,.30,d+.22,terra,'stone');
      for(let i=0;i<47;i++)box((i-23)*1.02,14.72,front+.31,.28,.26,.26,terra,'stone')
      const pedW=23.8,pedH=2.34,pedY=15.62
      box(center,pedY+.04,front+.03,pedW+.9,.30,.86,terra,'stone')
      for(let k=0;k<11;k++){
        const t=k/10
        box(center,pedY+.30+t*(pedH-.30),front-.10,pedW*(1-t*.935),pedH/10+.14,.62,buff,'stone')
      }
      for(const side of [-1,1]){
        const [ax,az]=point(center,front+.14),[bx,bz]=point(center+side*pedW/2,front+.14)
        f.bar(ax,pedY+pedH+.24,az,bx,pedY+.10,bz,.48,terra,'stone','box',.78)
      }
      const [mx,mz]=point(center,front+.30)
      f.shape('circle',mx,pedY+1.02,mz,1.34,.14,1.34,0xdcd4c2,'stone',0,Math.PI/2)
      f.shape('circle',mx,pedY+1.02,mz,.86,.06,.86,0xc1b6a1,'stone',0,Math.PI/2)
      for(const sx of [-1,1])for(const sz of [-1,1])f.post(x+sx*(w/2-.35),17.42,z+sz*(d/2-.35),.52,.62,terra,'stone')
      for(const side of [-1,1]){
        const wz=side<0?z-d/2:z+d/2,off=side<0?-.07:.07
        for(let i=0;i<6;i++){
          const wx=x-w/2+7.4+i*8.5
          for(const [wy,wh,aw] of [[4.55,2.45,1.86],[9.35,2.00,1.70]]){
            const rad=aw/2,top=wy+wh/2
            f.box(wx,wy,wz+off,aw,wh,.12,pane)
            for(let k=0;k<9;k++){
              const c=(-1+2*(k+.5)/9)*rad,hh=Math.sqrt(Math.max(.001,rad*rad-c*c))
              f.box(wx+c,top+hh/2,wz+off,aw/9+.012,hh,.12,pane)
            }
            for(const s of [-1,1])f.box(wx+s*(rad+.10),wy,wz+off,.20,wh+.02,.22,terra,'stone')
            for(let k=0;k<10;k++){
              const a=Math.PI*k/10,b=Math.PI*(k+1)/10
              f.bar(wx+(rad+.10)*Math.cos(a),top+(rad+.10)*Math.sin(a),wz+off*.7,wx+(rad+.10)*Math.cos(b),top+(rad+.10)*Math.sin(b),wz+off*.7,.21,terra,'stone','box',.26)
            }
            f.box(wx,top+rad+.14,wz+off,.35,.54,.26,terra,'stone')
            f.box(wx,wy-wh/2-.10,wz+off,aw+.46,.18,.32,dress,'stone')
          }
          f.box(wx,7.5,wz+off*.7,.32,12.4,.20,terra,'stone')
        }
        f.box(x-w/2+7.4+2.5*8.5,1.30,wz+off*.7,w-14.2,.34,.26,terra,'stone')
      }
      sign(center,15.1,front+.47,23,.56,b.label!,'#ddd6c6','#4c463b',false)
      return
    }
    if(['campus','museum','factory','market','garage','gas','retail'].includes(style)){
      const industrial=style==='factory'||style==='market',glass=style==='campus'||style==='museum'
      const motorWorks=style==='garage'&&b.label==='MOTOR WORKS'
      const body=industrial?0xa96952:style==='garage'?0x777f73:glass?0xadac99:0xc4baa1
      f.box(x,h/2,z,w,h,d,body,industrial?'brick':'paint');f.box(x,h+.12,z,w+.75,.35,d+.75,glass?0x727f76:iron)
      const bays=Math.max(3,Math.round(W/(industrial?5:6)))
      for(let i=0;i<bays;i++){
        const a=W*((i+.5)/bays-.5),ww=W/bays*.81
        if(motorWorks&&i===Math.floor(bays/2)){
          box(a,2.19,front+.05,ww,4.15,.12,0x5a635e)
          box(a,3.38,front+.14,ww-.18,.83,.10,0x718489,'glass')
          for(const side of [-1,1])box(a+side*.92,3.38,front+.205,.082,.91,.085,0x453e36)
          box(a,3.83,front+.17,ww,.13,.18,0xa69d8d)
        }else if(style==='garage'){
          box(a,2.19,front+.08,ww,4.15,.2,0x545f5d);for(let j=0;j<7;j++)box(a,.56+j*.50,front+.21,ww,.055,.045,0x8b9690)
        }else{
          box(a,h*.51,front+.06,ww,h*(glass?.68:.44),.18,glass?0x547677:0x536b6b,'glass')
          box(a,h*.51,front+.17,.13,h*(glass?.71:.45),.12,trim)
          box(a,h*.57,front+.19,ww,.13,.12,trim)
        }
      }
      if(b.label){box(0,h-.65,front+.20,Math.min(W-.8,28),1.23,.47,dark);sign(0,h-.66,front+.45,Math.min(W-1,27.8),1.1,b.label,industrial?'#98583f':'#314540','#f4e3b6',!glass)}
      if(motorWorks){
        const bay=pursuitTuning.resprayBay,markZ=bay.z+4.15
        const label='PAINT BAY',background='#46514d',lettering='#f6dfa0'
        sign((bay.x-x)*c,4.68,front+.31,3.85,.45,label,background,lettering,false)
        const cell=f.press.add(label,background,lettering,false)
        // The stencil sits on the shop side of the street, inside the trigger.
        f.shape('face',bay.x,.081,markZ,3.45,.56,1,0xffffff,'letter',Math.PI,0,-Math.PI/2,cell)
        for(const side of [-1,1])for(const end of [-1,1]){
          f.box(bay.x+side*2.18,.076,markZ+end*.64,.11,.012,.39,0xcaa66a)
          f.box(bay.x+side*1.92,.076,markZ+end*.78,.52,.012,.11,0xcaa66a)
        }
      }
      if(style==='factory'){
        f.post(x+23,12,z+4,8.5,24,0xbdb9a7);f.post(x+23,24.25,z+4,8.85,.52,0xcec9b6)
        f.post(x+13,8,z+4,6.4,16,0xb2ac98);f.post(x-23,16,z-1,2.15,32,0x956d55)
        f.plaque(x+23,20.3,z+8.31,6,1.6,0,'MOMENTARY','#b8b5a1','#535a53',false)
      }
      if(style!=='gas'){
        f.tier='mid'
        const count=Math.max(2,Math.round(D/(glass?7:6))),span=D/count
        for(const side of [-1,1])for(let i=0;i<count;i++){
          const n=(i+.5)*span-D/2
          const [X,Z]=point(side*(W/2+.028),n)
          const kind=glass?facadeCell.office:style==='garage'?facadeCell.workshop:
            i===Math.floor(count/2)?facadeCell.warehouse:facadeCell.alley
          f.facade(X,h*.52,Z,span-.025,h*(glass?.86:.71),yaw+side*Math.PI/2,kind,body)
        }
        f.facade(x,h+.31,z,w-.52,d-.52,0,facadeCell.roof,0x9f9d90,-Math.PI/2)
        f.tier='items'
      }
      if(style==='campus'||style==='market')box(0,3.8,front+1.55,W+.55,.24,3.95,industrial?0x7c8581:0x636f69)
      if(style==='gas'){box(0,3.55,front+4,W*.83,.52,6,0xbd7e55);for(const a of [-W*.27,W*.27]){box(a,1.5,front+4,.29,3,.29,trim);box(a,.65,front+4.3,.85,1.3,.56,0x787e71)}}
      return
    }
    const hero=Math.abs(x)<83&&Math.abs(z)<83
    const colored=(b.label&&historicBrick[b.label])||(style==='dime'?0xc7b396:style==='hotel'?0xab785b:wall),depth=showroomDepth(b)
    if(!depth){this.outerStorefront(b,yaw,W,D,choose(blockMasonry,r),bank,roof,r);return}
    const relief=facadeFrame(f,x,z,yaw,front,W)
    box(0,(h+2.79)/2,0,W,h-2.79,D,colored,'brick')
    box(0,1.395,-depth/2,W,2.79,D-depth,colored,'brick')
    for(const side of [-1,1])box(side*(W/2-.16),1.395,front-depth/2,.32,2.79,depth,colored,'brick')
    f.box(x,h+.09,z,w+.43,.33,d+.45,stone)
    f.tier='proxy'
    box(0,h*.68,front+.025,W-.95,1.55,.07,0x607877,'glass')
    f.tier='detail'
    f.box(x,h+.45,z,w+.72,.26,d+.71,trim)
    f.box(x,h+.59,z,w-.25,.1,d-.3,0x77776c)
    box(0,.17,front+.03,W,.31,.24,stone)
    box(0,3.13,front+.10,W-.38,.68,.35,style==='dime'?0xb73e32:bank)
    const splits=storefrontBays(b,Math.max(3,Math.floor(W/4)))
    const doorIndex=Math.floor(splits/2)
    box(W*((doorIndex+.5)/splits-.5),1.35,front+.045,1.53,2.65,.17,bank)
    const rows=upperStoreys(h),cols=Math.max(3,Math.floor(W/3.65))
    for(let row=0;row<rows;row++)for(let i=0;i<cols;i++){
      const u=W*((i+.5)/cols-.5),y=4.13+(h-4.22)*(row+.5)/rows,ww=Math.min(1.65,W/cols*.53),hh=Math.min(1.82,(h-3.7)/rows*.64)
      const light=(i+row+Math.floor(x))%3===0
      const [X,Z]=point(u,front+.055);f.sash(X,y,Z,ww+.29,hh+.24,yaw,light)
      if(hero)f.withCosmetic(()=>reliefWindow(relief,u,y,ww+.29,hh+.24,stone))
    }
    if((hero&&b.label)||Math.hypot(x-downtownLandmarks.waterTower.x,z-downtownLandmarks.waterTower.z)<42){
      for(const side of [-1,1]){
        if(b.label==='DRY GOODS'&&side===1||b.label==='VINYL ROOM'&&side===-1)continue
        const [adjacentX,adjacentZ]=point(side*(W/2+3),0)
        if(buildingNear(adjacentX,adjacentZ,.75,.75))continue
        const u=side*(W/2+.06),sideYaw=yaw+side*Math.PI/2
        box(u,h-.51,0,.24,.20,D,trim)
        box(u,3.17,0,.13,.16,D,stone,'stone')
        box(u,.26,0,.14,.38,D,stone,'stone')
        for(let row=0;row<Math.min(rows,2);row++)for(const n of [-D*.31,0,D*.31]){
          const wy=4.13+(h-4.22)*(row+.5)/rows,wh=Math.min(1.81,(h-3.7)/rows*.64)
          const [px,pz]=point(u,n)
          f.sash(px,wy,pz,1.29,wh,sideYaw,(row+Math.round(n))%3===0)
          box(u,wy-wh/2-.11,n,.22,.14,1.63,trim)
          box(u,wy+wh/2+.095,n,.14,.14,1.68,trim)
        }
      }
    }
    const headline=b.label??choose(shopNames,r),bg=style==='dime'?'#b53530':style==='cafe'?'#35584e':style==='hotel'?'#43534b':'#444b43'
    box(0,3.58,front+.14,W-.38,.93,.48,bank)
    sign(0,3.60,front+.391,W-.72,.81,headline,bg,style==='dime'?'#fff0cd':'#f4dfb8')
    f.withCosmetic(()=>{
      reliefPlinth(relief,stone)
      reliefBelts(relief,h,rows,stone)
      reliefCornice(relief,h+.30,stone)
      reliefSignShelf(relief,4.24,W-.38,stone)
      reliefDoor(relief,W*((doorIndex+.5)/splits-.5),1.53,2.65,stone)
      reliefPiers(relief,cols,h,trim)
      reliefShopSoffit(relief,depth,dark)
    })
    const awning=style==='cafe'||style==='dime'||hero&&style!=='hotel'||r()<.32
    if(awning){
      const stripe=style==='dime'?0xbc483c:style==='cafe'?0x557c69:bank,pieces=hero?Math.ceil(W/1.0):1
      for(let i=0;i<pieces;i++){
        const span=(W-.72)/pieces,u=(i+.5)*span-(W-.72)/2
        const [X,Z]=point(u,front+.79);f.shape('box',X,2.92,Z,span+.008,.13,1.63,i%2?0xe9d7b4:stripe,'paint',yaw,0,.17)
        box(u,2.67,front+1.58,span+.008,.3,.095,i%2?0xe9d7b4:stripe)
      }
      f.withCosmetic(()=>reliefAwning(relief,2.92,W-.79,1.55,stripe))
    }
    if(hero){
      for(let i=0;i<Math.floor(W/.95);i++){box(-W/2+.5+i*.95,h-.27,front+.24,.32,.35,.37,stone)}
      box(0,h-.55,front+.04,W,.16,.27,trim)
      if(style==='hotel'){
        const [X,Z]=point(-W*.39,front+1.3)
        f.box(X,8.05,Z,1.2,7.9,.42,0x9a4d3c,'paint',yaw)
        for(let i=0;i<5;i++)sign(-W*.39,10.79-i*1.38,front+1.55,.98,1.16,'HOTEL'[i],'#974a39','#ffe6ae',false)
      }
      if(style==='cafe'||style==='shop'){
        const signPoint=[.34,.25,.15].map(side=>point(W*side,front+1.83)).find(([X,Z])=>roadDistance(X,Z)>.45)
        if(signPoint){
          const [X,Z]=signPoint
          f.box(X,.61,Z,.64,1.2,.08,dark,'paint',yaw)
          f.plaque(X+s*.06,.66,Z+c*.06,.58,.32,yaw,style==='cafe'?'COFFEE':'OPEN','#364843','#e9d7ab')
        }
      }
      if(b.label==='VINYL ROOM'){
        const sideX=x+w/2
        for(const dz of [-d/2+2.7,-d/2+7.15,-d/2+11.6]){
          f.sash(sideX+.068,5.48,z+dz,1.36,2.05,Math.PI/2,false)
          f.box(sideX+.074,4.33,z+dz,.20,.13,1.71,trim)
          f.box(sideX+.076,6.62,z+dz,.23,.18,1.79,trim)
        }
        f.box(sideX+.075,3.03,z-4.25,.25,.13,12.7,trim)
        f.box(sideX+.050,7.72,z,.14,.29,d+.16,trim)
        f.plaque(sideX+.139,2.21,z-4.1,9.2,1.98,Math.PI/2,'DOWNTOWN RECORDS & TAPES','#315867','#f5e7c8',false)
      }
    }
    f.box(x+w*.23,h+.94,z-d*.21,2.15,.79,1.55,0x8e9489);f.tier='items'
  }
  private outerStorefront(b:Footprint,yaw:number,width:number,depth:number,masonry:number,wood:number,roof:number,r:()=>number){
    const {x,z,w,d,h,style}=b,f=this.f
    const frontHeight=3.25,upper=h-frontHeight-.26
    const stories=Math.max(1,Math.round(upper/2.9)),story=upper/stories
    const surround=r()<.78?0xddd2bc:0xbcb198
    const headingCos=Math.cos(yaw),headingSin=Math.sin(yaw)
    const mainWindow=style==='cafe'?facadeCell.cafe:style==='mercantile'?facadeCell.goods:facadeCell.display
    const upperWindow=choose([facadeCell.arch,facadeCell.lintel,facadeCell.pediment,facadeCell.paired],r)
    const roofLine=choose([.42,.52,.62,.76],r)
    const roofDeck=h+.04
    f.box(x,h/2,z,w,h,d,masonry,'brick')
    // A shallow perimeter cap leaves the membrane and mechanical equipment visible from above.
    f.box(x,roofDeck,z,w+.20,.14,d+.20,surround)
    f.facade(x,roofDeck+.082,z,w-.28,d-.28,0,facadeCell.roof,new T.Color(roof).lerp(new T.Color(0xd3d2cc),.79).getHex(),-Math.PI/2)

    const elevation=(angle:number,span:number,offset:number,isFront:boolean,isBack:boolean)=>{
      const c=Math.cos(angle),s=Math.sin(angle)
      const count=isFront?storefrontBays(b,Math.max(2,Math.round(span/4.6))):Math.max(2,Math.round(span/5.0)),bay=span/count
      const location=(u:number,reach=offset)=>[x+u*c+reach*s,z-u*s+reach*c]
      const wallBays=(edge:number)=>[-edge,0,edge].some(u=>{
        const [X,Z]=location(u,offset+1.5)
        return !buildingNear(X,Z,.6,.6)
      })
      if(!isFront&&!wallBays(span*.32))return
      f.tier=isFront?'items':'mid'
      const muntin=isFront?upperWindow:facadeCell.lintel
      // The far alternate of a refined bay keeps its painted sash, so it gains
      // the same sill and reveal jambs as geometry.
      const bayRelief=(u:number,y:number,style:number)=>{
        if(style===facadeCell.brick||Math.hypot(x,z)>260)return
        const frame=facadeFrame(f,x,z,angle,offset,span)
        f.withCosmetic(()=>{
          if(style===facadeCell.paired)for(const side of [-.174,.166])reliefWindow(frame,u+side*bay,y+.069*story,bay*.207,story*.496,surround,true)
          else reliefWindow(frame,u,y+.070*story,bay*.336,story*.547,surround,true)
        })
      }
      for(let i=0;i<count;i++){
        const [X,Z]=location((i+.5)*bay-span*.5,offset+.031)
        const ground=isFront?(i===Math.floor(count/2)?facadeCell.entry:mainWindow):
          i===Math.floor(count/2)&&isBack?facadeCell.service:i%3===1?facadeCell.alley:facadeCell.brick
        f.facade(X,frontHeight/2+.035,Z,bay-.014,frontHeight-.07,angle,ground,masonry)
        for(let storyIndex=0;storyIndex<stories;storyIndex++){
          const style=isBack&&i%2===0?facadeCell.brick:muntin
          const y=frontHeight+(storyIndex+.5)*story
          const fallback=()=>{
            f.facade(X,y,Z,bay-.014,story-.012,angle,style,masonry)
            if(isFront)bayRelief((i+.5)*bay-span*.5,y,style)
          }
          if(style===facadeCell.brick||h<6)fallback()
          else f.withRefinement(X,Z,78,fallback,()=>drawRefinedCommercialBay(f,X,y,Z,bay,story,angle,surround,style,(i+storyIndex)%3===0))
        }
      }
      const [X,Z]=location(0,offset-.14)
      f.box(X,h+roofLine*.34,Z,span,roofLine,.32,masonry,'brick',angle)
      f.box(X,h+roofLine*.86,Z,span+.20,.18,.52,surround,'paint',angle)
    }
    elevation(yaw,width,depth/2,true,false)
    elevation(yaw+Math.PI/2,depth,width/2,false,false)
    elevation(yaw-Math.PI/2,depth,width/2,false,false)
    elevation(yaw+Math.PI,width,depth/2,false,true)

    const front=(u:number,n:number)=>[x+u*headingCos+n*headingSin,z-u*headingSin+n*headingCos]
    const ledge=depth/2
    f.tier='detail'
    const [X,Z]=front(0,ledge+.115)
    f.box(X,3.45,Z,width-.11,.26,.34,surround,'paint',yaw)
    const [SX,SZ]=front(0,ledge+.24)
    const label=b.label??choose(shopNames,r)
    const nameWidth=Math.min(width-.73,Math.max(7.7,label.length*.58))
    f.box(SX,3.51,SZ,nameWidth+.15,.74,.23,wood,'paint',yaw)
    const [PX,PZ]=front(0,ledge+.367)
    f.plaque(PX,3.51,PZ,nameWidth,.62,yaw,label,style==='cafe'?'#39534a':'#524438','#f3e0b7')
    // Shallow awnings on select storefronts keep the varied street silhouette.
    const relief=facadeFrame(f,x,z,yaw,ledge,width)
    if(style==='cafe'||r()<.38){
      const [AX,AZ]=front(0,ledge+.69)
      f.shape('box',AX,2.91,AZ,width-.66,.10,1.35,wood,'paint',yaw,0,.17)
      const [VX,VZ]=front(0,ledge+1.33)
      f.box(VX,2.77,VZ,width-.66,.21,.09,wood,'paint',yaw)
      f.withCosmetic(()=>reliefAwning(relief,2.91,width-.66,1.27,wood))
    }
    if(Math.hypot(x,z)<260)f.withCosmetic(()=>{
      reliefPlinth(relief,surround)
      reliefBelts(relief,h,stories,surround)
      reliefCornice(relief,h+roofLine*.30,surround)
      reliefSignShelf(relief,4.10,Math.min(width-.6,nameWidth+.6),surround)
      reliefDoor(relief,0,1.44,2.58,surround)
    })
    for(const [u,n] of [[-.19,-.14],[.26,-.20]]){
      const [RX,RZ]=front(u*width,n*depth)
      f.box(RX,h+.46,RZ,2.46,.60,1.74,0x92988f,'paint',yaw)
      f.box(RX,h+.79,RZ,2.54,.11,1.80,0xb6b8aa,'paint',yaw)
    }
    f.tier='items'
  }
  private square(){
    const f=this.f,details=this.squareDetails
    const stoneCurb=0xc6bba2,redPaver=0xb16d57
    const tulipColours=[0xc9352c,0xd4442f,0xb92b27,0xdf9f34,0xd06a7a,0xece1c9]
    const bed=(x:number,z:number,w:number,d:number,seed:number,tone:'red'|'gold'|'mixed')=>{
      const rr=rand(seed),rim=.26
      f.box(x,.19,z-d/2+rim/2,w,.38,rim,0xc9bda3,'stone')
      f.box(x,.19,z+d/2-rim/2,w,.38,rim,0xc9bda3,'stone')
      f.box(x-w/2+rim/2,.19,z,rim,.38,d,0xc9bda3,'stone')
      f.box(x+w/2-rim/2,.19,z,rim,.38,d,0xc9bda3,'stone')
      f.box(x,.30,z,w-.44,.10,d-.44,0x5b4b38)
      const iw=w-.66,id=d-.62,nx=Math.max(2,Math.round(iw/.43)),nz=Math.max(1,Math.round(id/.50))
      for(let i=0;i<nx;i++)for(let k=0;k<nz;k++){
        const px=x-iw/2+(i+.5)*iw/nx+(rr()-.5)*.23,pz=z-id/2+(k+.5)*id/nz+(rr()-.5)*.24,pick=rr()
        const c=tone==='gold'?(pick<.55?0xe6a834:pick<.82?0xefe6cc:0xd23a2c):tone==='red'?(pick<.74?tulipColours[Math.floor(rr()*3)]:pick<.88?0xe6a834:0xd06a7a):tulipColours[Math.floor(rr()*tulipColours.length)]
        details.flower(px,.345,pz,c,.65+rr()*.55)
      }
      const ends=w>3?[[x-w/2+.40,z],[x+w/2-.40,z]]:[[x,z-d/2+.40],[x,z+d/2-.40]]
      for(const [ex,ez] of ends){
        f.shape('crown',ex,.50,ez,.66,.52,.66,0x415c33)
        f.shape('crown',ex,.78,ez,.44,.30,.44,0x4d6b3a)
      }
    }
    const seat=(x:number,z:number,yaw:number)=>{
      bench(f,x,z,yaw)
      const c=Math.cos(yaw),s=Math.sin(yaw)
      for(const i of [-.86,.86])f.box(x+i*c-.32*s,.82,z-i*s-.32*c,.10,.64,.10,0x3c4746,'paint',yaw)
    }
    for(const [i,{x,z,width,length,height,thickness}] of squarePavement.entries()){
      f.box(x,height-thickness/2,z,width,thickness,length,i===0?redPaver:0xb58165,'brick')
      this.walkable.add(x,z,width,length,height)
    }
    for(const x of [36.62,51.48])f.box(x,.135,2,.30,.16,51.2,stoneCurb,'stone')
    for(const x of [36.62,51.48])this.walkable.add(x,2,.30,51.2,.215)
    for(const z of [-19.8,-11.0,-2.2,6.6,15.4,22.6])f.box(44.05,.132,z,15.3,.05,.34,stoneCurb,'stone')
    const walkBeds:[number,number,number,number,number,'red'|'gold'|'mixed',number][]=[
      [41.75,-19,1.5,6.2,711,'red',1],[41.75,-3.5,1.5,6.2,712,'mixed',1],[41.75,12,1.5,6.2,713,'gold',1],
      [50.7,-19.5,1.2,6.2,714,'red',-1],[50.7,-4,1.2,6.2,715,'mixed',-1],[50.5,14,1.2,6.2,716,'gold',-1]
    ]
    for(const [x,z,w,d,seed,tone,side] of walkBeds){
      bed(x,z,w,d,seed,tone)
      seat(x+side*1.38,z,side>0?-Math.PI/2:Math.PI/2)
      if(side>0)seat(x-side*1.38,z,Math.PI/2)
    }
    // Painted diagonal spaces on the north frontage apron. These share the
    // existing street batches and leave the roadway and walkable curb intact.
    const bayZ=-42.73,stallAngle=Math.PI*.19
    f.shape('tile',.2,.061,bayZ,41.4,1,3.24,0x70706f,'road')
    for(let i=-5;i<=5;i++)f.shape('tile',i*3.72+.2,.068,bayZ,.096,1,3.42,0xd0c8b4,'paint',stallAngle)
    for(const sx of [-1,1])for(const sz of [-1,1]){
      const x=sx*16,z=sz*15.1
      f.box(x,.143,z,25.6,.09,23.65,0x687b42,'turf')
      this.walkable.add(x,z,25.6,23.65,.188)
      f.box(x,.190,z,25.08,.017,23.13,sx===sz?0x82934f:0x77894c,'turf')
      this.walkable.add(x,z,25.08,23.13,.1985)
      for(const side of [-1,1]){
        f.box(x+side*12.64,.166,z,.34,.118,23.65,stoneCurb,'stone')
        this.walkable.add(x+side*12.64,z,.34,23.65,.225)
        f.box(x,.166,z+side*11.64,25.6,.118,.34,stoneCurb,'stone')
        this.walkable.add(x,z+side*11.64,25.6,.34,.225)
      }
      // Radial brick walks from the square corners to the fountain.
      const ax=sx*5.6,az=2+sz*5.7,bx=sx*28.8,bz=sz*25.8
      const heading=Math.atan2(bx-ax,bz-az),length=Math.hypot(bx-ax,bz-az)
      f.box((ax+bx)/2,.206,(az+bz)/2,2.86,.052,length,stoneCurb,'stone',heading)
      this.walkable.add((ax+bx)/2,(az+bz)/2,2.86,length,.232,heading)
      f.box((ax+bx)/2,.228,(az+bz)/2,2.52,.023,length,redPaver,'brick',heading)
      this.walkable.add((ax+bx)/2,(az+bz)/2,2.52,length,.2395,heading)
    }
    for(const [x,z,tone,seed] of [[-16,-14.8,'mixed',731],[16,-14.8,'red',732],[-16,15.1,'gold',733],[16,15.1,'mixed',734]] as [number,number,'red'|'gold'|'mixed',number][]){
      bed(x,z,6.8,2.6,seed,tone)
      seat(x-4.9,z,Math.PI/2)
      seat(x+4.9,z,-Math.PI/2)
      for(const sx of [-1,1])for(const sz of [-1,1])f.shape('crown',x+sx*8.7,.44,z+sz*7.5,.92,.64,.92,0x47603a)
    }
    f.shape('circle',0,.30,2,15.6,.12,15.6,0xc2b49b,'paving')
    this.walkable.add(0,2,15.6,15.6,.36,0,true)
    this.walkable.add(0,2,15.02,15.02,.368,0,true)
    this.walkable.add(0,2,10.92,10.92,.375,0,true)
    for(let i=0;i<4;i++){
      const a=Math.PI/4+i*Math.PI/2,bx=Math.cos(a)*5.85,bz=2+Math.sin(a)*5.85
      f.shape('circle',bx,.392,bz,2.35,.10,2.35,0xc9bda3,'stone')
      f.shape('circle',bx,.406,bz,2.02,.06,2.02,0x5b4b38,'paving')
      for(let k=0;k<14;k++){
        const t=tau*k/14+i*.41,rr=Math.sqrt((k+.5)/14)*.78,px=bx+Math.cos(t)*rr,pz=bz+Math.sin(t)*rr
        details.flower(px,.435,pz,tulipColours[k%tulipColours.length],.73+k%3*.15)
      }
      f.shape('crown',bx,.64,bz,.78,.58,.78,0x415c33)
    }
    f.shape('circle',0,.26,2,7.90,.52,7.90,0xb3a894,'stone')
    f.shape('circle',0,.681,2,2.78,.21,2.78,0xd2c6ad,'stone')
    f.shape('circle',0,.794,2,2.50,.031,2.50,0x6b5844)
    for(let i=0;i<18;i++){
      const a=tau*i/18,radius=(i%3===0?.68:1.0)
      const x=Math.cos(a)*radius,z=2+Math.sin(a)*radius
      f.shape('crown',x,.93,z,.42,.29,.42,i%2?0x75814d:0x63733e)
      if(i%2===0)f.shape('bulb',x,1.10,z,.17,.20,.17,i%4===0?0xe2a63d:0xbc624f)
    }
    f.shape('crown',0,1.15,2,1.53,.70,1.53,0x546b3d)
    this.detailedObstacle({x:0,z:2,w:7.9,d:7.9})
    for(const {x,z,limb,species} of OZARK_CANOPY_ANCHORS)if(species!=='ornamental'){
      f.shape('circle',x,.30,z,2.30,.06,2.30,0xc2b49b,'paving')
      f.shape('circle',x,.34,z,1.86,.05,1.86,0x6f6249,'paving')
      f.shape('taper',x,(limb+.52)/2,z,.91,limb+.52,.86,0x786553)
      f.shape('taper',x,.22,z,1.11,.45,1.05,0x756350)
      this.obstacles.push({x,z,w:.68,d:.68})
    }
    for(const [x,z,w,d,seed,tone] of [
      [-12.3,21.2,6.6,1.9,725,'red'],[12.3,21.2,6.6,1.9,726,'mixed']
    ] as [number,number,number,number,number,'red'|'gold'|'mixed'][])bed(x,z,w,d,seed,tone)
    for(const x of [-8.1,8.1])for(const z of [-1.3,6.3])seat(x,z,x<0?Math.PI/2:-Math.PI/2)
    for(const [x,z,yaw] of [[0,18.6,Math.PI],[0,-14.2,0],[16.4,2,-Math.PI/2],[-16.4,2,Math.PI/2]])seat(x,z,yaw)
    for(const x of [-27.5,27.5])for(const z of [-25.5,25.5])lamp(f,x,z,5.9)
    for(const x of [-11.5,11.5])lamp(f,x,24.6,4.4)
    for(const [x,z] of [[37.0,-22.4],[50.8,-22.4],[37.0,24.2],[50.8,24.2]])lamp(f,x,z,4.6)
    for(const z of [21.8,28]){
      for(const x of [-27.5,0,27.5]){f.post(x,3.15,z,.12,6.3,dark)}
      for(const first of [-27.5,0])for(let i=0;i<14;i++){
        const u=i/14,v=(i+1)/14,y=(t:number)=>6.22-4*.95*t*(1-t)
        f.bar(first+u*27.5,y(u),z,first+v*27.5,y(v),z,.035,0x444c44)
        f.shape('ball',first+u*27.5,y(u)-.1,z,.15,.19,.15,0xffdeb0,'lamp')
      }
    }
    f.box(8.5,.51,19,5.5,.63,.47,0xa8a08c,'stone')
    f.box(8.5,.83,19,5.68,.16,.58,0xc6bba3,'stone')
    f.plaque(8.5,.56,19.24,5.02,.45,0,'BENTONVILLE CITY SQUARE','#465b4d','#f3e5bd')
    for(const [x,z,yaw] of [[-44,12,Math.PI/2],[14,45.1,Math.PI],[-7.5,45.1,Math.PI],[-42.4,-19,Math.PI/2],[45,15,-Math.PI/2]])seat(x,z,yaw)
    for(const [x,z] of [[-24,44.8],[.1,45.3],[25.9,45.1],[-44,24.6],[-44,-8.4],[44.2,-23]]){
      f.box(x,.48,z,1.25,.84,1.25,0x8a8577);tree(f,x,z,4.25,1.55,0x748852,.68,0,false);this.treeSite(x,z,0,4.25,1.55,.68,'square')
    }
    f.box(-43.66,.051,9.1,3.26,.028,37.7,0xb87860,'brick')
    f.box(-41.97,.052,9.1,.16,.025,37.7,0xc8ad94,'paving')
    f.tier='detail'
    for(const [x,z] of [[-43.65,18.05],[-43.65,26.05]]){
      f.post(x,1.19,z,.066,2.26,0x4e4f49)
      f.shape('cone',x,2.27,z,2.05,.45,2.05,0x325d8d)
      f.shape('circle',x,.82,z,1.07,.075,1.07,0x444640)
      for(const direction of [-1,1]){
        const zz=z+direction*.88
        f.box(x,.51,zz,.47,.06,.42,0x444640)
        f.box(x,.79,zz+direction*.18,.44,.51,.051,0x55534b)
        for(const xx of [x-.17,x+.17])f.post(xx,.30,zz,.043,.46,0x454841)
      }
    }
    f.tier='items'
    details.finish()
  }
  private museum(){
    const f=this.f,r=rand(9237)
    for(let i=0;i<235;i++){
      // Preserve the seed used by the hillside trees and shoreline stones.
      for(let value=0;value<5;value++)r()
    }
    const {obstacles,mesh,setRefined}=buildCrystalBridgesDetail(f,this.software)
    this.crystalSurfaces=mesh
    this.refineCrystalSurfaces=setRefined
    for(const obstacle of obstacles)this.detailedObstacle(obstacle)
    const post=(x:number,y:number,z:number,width:number,height:number,color:number)=>{
      if(this.software)f.box(x,y,z,width,height,width,color)
      else f.post(x,y,z,width,height,color)
    }
    // The visible bases keep the Greenway and east service road clear.
    for(const [x,z,rx,rz,peak] of [[252,-872,67,34,16],[311,-899,61,32,27],[395,-886,85,32,24],[463,-852,57,29,26],[494,-794,30,64,34],[498,-714,24,61,28]]){
      f.shape('hill',x,-1,z,rx*2,(peak+1)*2,rz*2,choose([0x708858,0x829263,0x7e946b],r))
      this.detailedObstacle({x,z,w:rx*1.16,d:rz*1.14})
      this.impactExamples.push({kind:'hill',x,z,w:rx*2,d:rz*2})
      for(let i=0;i<20;i++){
        const a=tau*r(),rr=Math.sqrt(r())*.95,X=x+Math.cos(a)*rx*rr,Z=z+Math.sin(a)*rz*rr,h=7+r()*5
        const crown=h*(.33+r()*.13),tint=choose(leaves,r),seed=r(),y=(peak+1)*Math.sqrt(1-rr*rr)-1.7
        tagPlainTree(f,X,Z,y,h,crown,tint,seed,()=>tree(f,X,Z,h,crown,tint,seed,y));this.treeSite(X,Z,y,h,crown,seed,'hillside')
      }
    }
    for(let i=0;i<27;i++){
      const a=tau*r(),X=329+Math.cos(a)*155,Z=-751+Math.sin(a)*107
      if(Z>-678&&X>380)continue
      f.shape('hill',X,.1,Z,10+r()*10,1.45+r(),7+r()*5,0x8b996b)
      for(let j=0;j<3;j++){const xx=X+(r()-.5)*7,zz=Z+(r()-.5)*4,tint=choose(leaves,r);tagShrub(f,xx,.35,zz,1.35,1.95,tint,j,()=>f.shape('crown',xx,1.26,zz,2.5,1.95,2.8,tint))}
    }
    // The wooded west slope sits behind the existing Greenway instead of across
    // it. The southern ravine shoulder leaves the plaza and service drives open.
    const forest=rand(49126), ravineTint=[0x4d713f,0x547e4b,0x416345,0x6f8a50,0x3c633f]
    for(const [x,z,rx,rz,peak] of [[109,-812,23,29,9],[111,-759,24,27,14],[122,-704,21,24,9],[296,-596,44,17,6]]){
      f.shape('hill',x,-1,z,rx*2,(peak+1)*2,rz*2,choose(ravineTint,forest))
      this.detailedObstacle({x,z,w:rx*1.06,d:rz*1.04})
      for(let i=0;i<(this.software?10:16);i++){
        const a=tau*forest(),rr=Math.sqrt(forest())*.87,tx=x+Math.cos(a)*rx*rr,tz=z+Math.sin(a)*rz*rr
        const h=6.2+forest()*6.8, crown=h*(.39+forest()*.10)
        const tint=choose(ravineTint,forest),seed=forest(),y=(peak+1)*Math.sqrt(1-rr*rr)-1.55
        tagPlainTree(f,tx,tz,y,h,crown,tint,seed,()=>tree(f,tx,tz,h,crown,tint,seed,y));this.treeSite(tx,tz,y,h,crown,seed,'ravine')
      }
    }
    for(const [x,z,rx,rz] of [[175,-854,18,22],[197,-625,20,16],[286,-619,35,12],[338,-618,19,12],[502,-655,14,17]]){
      for(let i=0;i<(this.software?5:8);i++){
        const a=tau*forest(),rr=Math.sqrt(forest()),tx=x+Math.cos(a)*rx*rr,tz=z+Math.sin(a)*rz*rr
        if(roadDistance(tx,tz)<6)continue
        const h=6.8+forest()*7.0
        const tint=choose(ravineTint,forest),seed=forest()
        if(routeDistance(tx,tz)<4.4)continue
        if(this.software)tree(f,tx,tz,h,h*.43,tint,seed,.025)
        else drawRegionalTree(f,tx,tz,h,h*.43,tint,seed,false)
        this.treeSite(tx,tz,this.software?.025:0,h,h*.43,seed,'museum')
      }
    }
    f.box(206,.72,-657,19.5,.35,3.8,0xb29e7d,'paint',-.35)
    this.solidWorld.boxAt(206,.72,-657,19.5,.35,3.8,-.35,true)
    for(let i=0;i<5;i++){const x=198+i*3.8,z=-662+i*1.36;post(x,1.22,z,.17,2.05,0x846e52);if(i<4)f.bar(x,2.13,z,x+3.8,2.13,z+1.36,.095,0x96866b)}
    const apronHeight=.083
    f.box(429,apronHeight-.06,-641,49,.12,25,0xb8ad94,'paving')
    this.walkable.add(429,-641,49,25,apronHeight)
    // Maintenance crews use the compacted road around the east hillside.
    const surfaceHeight=.066,roadTint=0x79786c
    for(const line of museumServiceRoads){
      for(const {x,z} of line)f.shape('circle',x,surfaceHeight-.032,z,museumServiceRoadWidth,.06,museumServiceRoadWidth,roadTint,'road')
      for(let i=1;i<line.length;i++){
        const a=line[i-1],b=line[i],dx=b.x-a.x,dz=b.z-a.z
        const x=(a.x+b.x)/2,z=(a.z+b.z)/2,length=Math.hypot(dx,dz),yaw=Math.atan2(dx,dz)
        f.box(x,surfaceHeight-.03,z,museumServiceRoadWidth,.06,length,roadTint,'road',yaw)
        this.walkable.add(x,z,museumServiceRoadWidth,length,surfaceHeight,yaw)
      }
    }
    for(let j=0;j<7;j++){const X=403+j*8.5;post(X,1.15,-633,.27,2.2,iron);f.shape('ball',X,2.31,-633,.35,.23,.35,0xffe1ab,'lamp')}
    for(let i=0;i<4;i++){
      const x=189+i*13,z=-610+i*3.1
      for(let j=0;j<3;j++)f.shape('box',x+(j-1)*.92,1.6+Math.sin(j+1)*.7,z,.63,3.5+j*.65,1.13,0xac664d,'paint',i*.42,(j-1)*.37)
    }
    for(let i=0;i<52;i++){
      const a=i*tau/52,X=329+Math.cos(a)*(163+r()*8),Z=-751+Math.sin(a)*(116+r()*5)
      if(Z>-676&&X>321||roadDistance(X,Z)<2)continue
      f.shape('stone',X,.30,Z,1.5+r()*4,1+r()*1.3,1.7+r()*3,choose([0xb5af96,0x969680,0x9e927b],r),'paint',r()*tau)
    }
  }
  private districts(){
    const f=this.f,r=this.random
    f.box(109,.035,-130,71,.17,35,0xc4bda8,'paving')
    this.walkable.add(109,-130,71,35,.12)
    f.box(109,.15,-128,31,.12,20,0x8aa7a4)
    for(let j=0;j<4;j++)for(let i=0;i<7;i++){
      const x=98+i*3.55,z=-134+j*3.5
      f.post(x,.43,z,.12,.49,0xc3e0d5);f.shape('ball',x,.70,z,.16,.22,.16,0xdeece0)
    }
    for(let i=0;i<6;i++){bench(f,83+i*9,-114.5,Math.PI);tagPlainTree(f,81+i*11,-145.5,0,7.5,3.7,leaves[i],.7,()=>tree(f,81+i*11,-145.5,7.5,3.7,leaves[i],.7));this.treeSite(81+i*11,-145.5,0,7.5,3.7,.7,'plaza')}
    f.plaque(110,2.8,-110,12,1.14,0,'LAWRENCE PLAZA');f.box(110,1.45,-110.18,12.2,3.1,.33,0x8e9b82)
    f.shape('circle',100,.055,-314,95,.17,102,0x87996a)
    for(let j=0;j<25;j++){
      const a=j*tau/25,b=(j+1)*tau/25
      f.bar(102+Math.cos(a)*32,.16,-316+Math.sin(a)*34,102+Math.cos(b)*32,.16,-316+Math.sin(b)*34,2.4,0xc5b99b,'paint','box',.09)
      if(j%4===0)flowerbed(f,102+Math.cos(a)*24,-316+Math.sin(a)*25,6.2,3.2)
    }
    for(const [x,z,w,d] of [[-556,374,130,17],[-553,298,43,17],[450,490,84,9]]){
      f.box(x,.025,z,w,.15,d,0x737471,'road')
      this.walkable.add(x,z,w,d,.10)
      for(let j=0;j<w/3;j++)f.box(x-w/2+j*3,.124,z,.09,.016,d*.66,0xe3dcc8)
    }
    for(const [x,z] of [[-674,381],[396,532],[188,-558],[-940,971]]){
      f.post(x-1.9,1.35,z,.19,2.7,0x725c42);f.post(x+1.9,1.35,z,.19,2.7,0x725c42)
      f.box(x,2.16,z,4.5,1.45,.20,dark)
      f.plaque(x,2.19,z+.11,4.3,.92,0,x< -900?'COLER PRESERVE':x<0?'HOME OFFICE':x<300?'GREENWAY':'MARKET DISTRICT')
    }
    for(let j=0;j<4;j++)this.walkable.add(-416,-1315.85-j*3.9,2.57,3.9,.287+j*.035)
  }
  private landscape(){
    const f=this.f,r=rand(20189)
    const tower=downtownLandmarks.waterTower
    const plant=(x:number,z:number,h:number,rad:number,seed:number)=>{
      // Infill lots are tested after the leaf draw so they never shift the seeded
      // tree stream (trees near contract routes are physical obstacles).
      if(roadDistance(x,z)<Math.max(.7,rad*.28)||buildingNear(x,z,rad*.73,rad*.73,false))return
      if(Math.abs(x)<87&&Math.abs(z)<85||((x-329)/166)**2+((z+751)/116)**2<1||((x+416)/208)**2+((z+1490)/181)**2<1)return
      if(x>185&&x<488&&z>-649&&z<-608||x>70&&x<151&&z>-150&&z<-109)return
      const leaf=choose(leaves,r)
      if(onCampusLot(x,z,rad))return
      if(Math.hypot(x-tower.x,z-tower.z)<11||buildingNear(x,z,rad*.73,rad*.73))return
      if(nearSquare(x,z))tagPlainTree(f,x,z,0,h,rad,leaf,seed,()=>tree(f,x,z,h,rad,leaf,seed))
      else drawRegionalTree(f,x,z,h,rad,leaf,seed,this.software)
      this.detailedObstacle({x,z,w:h*.048,d:h*.048})
      this.treeSite(x,z,0,h,rad,seed,nearSquare(x,z)?'square':'regional',true)
      if(this.impactExamples.length<350)this.impactExamples.push({kind:'tree',x,z,w:h*.054,d:h*.057})
    }
    for(let i=0;i<6900;i++){
      const x=r()*4000-2000,z=r()*4000-2000,h=5+r()*8
      plant(x,z,h,h*(.27+r()*.16),r())
    }
    for(const [x,z,rx,rz,num] of [[336,-776,257,205,465],[-1050,1110,285,283,540],[113,-317,49,55,59],[-535,338,129,109,25]]){
      for(let j=0;j<num;j++){const a=tau*r(),t=Math.sqrt(r()),h=6.9+r()*10;plant(x+rx*t*Math.cos(a),z+rz*t*Math.sin(a),h,h*(.31+r()*.13),r())}
    }
    for(let j=0;j<25;j++){
      let x=99+j*19+r()*12,z=-954-r()*67
      const h=13+r()*24
      if(roadDistance(x,z)<25)continue
      // Move the visible rock and its collision mesh together off the trail.
      if(j===8){x-=9;z-=2}
      if(j===12){x+=7;z+=5}
      if(j===13){x+=7;z+=4}
      if(j===14)z+=1
      const w=66+r()*75,d=65+r()*40
      f.shape('stone',x,-h*.23,z,w,h*1.2,d,choose([0x8c9c6f,0x85946c,0x798f66],r),'paint',r()*tau,.05)
      this.impactExamples.push({kind:'mountain',x,z,w,d})
    }
    const vergeObstacles=new SpatialHash(this.obstacles)
    placeRegionalVergeTrees(({x,z,radius})=>clearRegionalDetail(x,z,1,3)&&
      !vergeObstacles.resolve(x,z,Math.min(2.0,radius*.48)).hit&&
      !streetProps.some(prop=>Math.hypot(prop.x-x,prop.z-z)<3.25)&&this.walkableHeight(x,z)<.34,
    ({x,z,height,radius,seed})=>{
      drawRegionalTree(f,x,z,height,radius,leaves[Math.floor(seed*leaves.length)],seed,this.software)
      this.detailedObstacle({x,z,w:height*.048,d:height*.048})
      this.treeSite(x,z,0,height,radius,seed,'verge',true)
    })
    drawRegionalUnderstory(f,(x,z,radius)=>clearRegionalDetail(x,z,radius,3),this.software,f.scene,(x,z)=>this.walkableHeight(x,z))
    // Far-side ridgelines extend the view past the driveable boundary. Visual
    // water and road cutouts, as well as the reachable height field, stay intact.
    const edgeRandom=rand(71822)
    for(const side of [-1,1])for(let along=WORLD_WEST;along<WORLD_EDGE;along+=188){
      const edge=WORLD_EDGE+65+edgeRandom()*48
      const across=side<0?WORLD_WEST-(edge-WORLD_EDGE):edge
      const height=19+edgeRandom()*48,tint=choose([0x74865b,0x818f64,0x687b53],edgeRandom)
      f.shape('stone',along,-height*.26,side*edge,105+edgeRandom()*80,height,39+edgeRandom()*39,tint)
      f.shape('stone',across,-height*.26,along,40+edgeRandom()*48,height,108+edgeRandom()*68,tint)
    }
  }
}
