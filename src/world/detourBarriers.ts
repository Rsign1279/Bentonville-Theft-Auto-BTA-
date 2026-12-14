import {SpatialHash} from '../core/spatial';
import {clamp} from '../core/time';
import type {ExtraObstacle,RemasterVehiclePhysics} from '../entities/remasterVehiclePhysics';
import {closuresByDay,DETOUR_PLACES,type DetourMap} from '../systems/detour/places';
import {lanePose,type Lane,type RoadGraph} from './roadGraph';

export type FestivalDay = keyof typeof closuresByDay;
export type FestivalBarrier = ExtraObstacle & {
  kind: 'road'|'trail'|'cart'|'garage'|'dock';
  yaw: number;
};

type ClosureOptions = {suspended?:boolean;trailClosed?:boolean;cartClosed?:boolean};

function roadBarrier(lane:Lane,distance:number):FestivalBarrier{
  let {x,z}=lanePose(lane,distance,0);
  if(lane.replica&&lane.reverse){
    const reverse=lanePose(lane.reverse,lane.reverse.len*(1-distance/lane.len),0);
    x=(x+reverse.x)*.5;z=(z+reverse.z)*.5;
  }
  const acrossZ=Math.abs(lane.dx)>Math.abs(lane.dz);
  const span=lane.width-.6;
  return {x,z,w:acrossZ?.8:span,d:acrossZ?span:.8,height:1.15,yaw:acrossZ?Math.PI/2:0,kind:'road'};
}

/** Route closures and temporary obstacles are allowed to change independently of the town. */
export class DetourBarriers {
  private pattern='';
  private roadDay:FestivalDay|null=null;
  private roadRevision=0;
  private closedRoads:Lane[]=[];
  private roadBarriers:FestivalBarrier[]=[];
  private blockers:FestivalBarrier[]=[];
  private spatial=new SpatialHash([]);

  constructor(private readonly graph:RoadGraph,private readonly physics:Pick<RemasterVehiclePhysics,'setExtraObstacles'>,
    private readonly map?:DetourMap,private readonly ground?:(x:number,z:number)=>number){}

  get grid(){return this.spatial}
  get boxes():readonly FestivalBarrier[]{return this.blockers}

  sync(day:FestivalDay|null,{suspended=false,trailClosed=false,cartClosed=false}:ClosureOptions={}){
    const roadDay=day&&!suspended?day:null;
    const trail=!!roadDay&&trailClosed,cart=!!roadDay&&cartClosed;
    const revision=this.map&&day?this.graph.replicaRevision:0;
    const pattern=`${day}:${roadDay}:${trail}:${cart}:${revision}`;
    if(this.pattern===pattern)return false;
    this.pattern=pattern;

    if(this.roadDay!==roadDay||this.roadRevision!==revision){
      this.roadDay=roadDay;
      this.roadRevision=revision;
      const keys=roadDay?(this.map?.closuresByDay??closuresByDay)[roadDay]:[];
      this.graph.setClosed(keys);
      if(this.map){
        const roads=new Set<number>();
        this.closedRoads=this.graph.lanes.filter(lane=>{
          const road=lane.replica?.road;
          if(!lane.closed||road===undefined||roads.has(road))return false;
          roads.add(road);
          return true;
        });
      }else this.closedRoads=this.graph.lanes.filter((lane,i)=>i%2===0&&lane.closed);
      this.roadBarriers=this.closedRoads.flatMap(lane=>{
        const inset=this.map?Math.min(9,lane.len*.26):9;
        return [roadBarrier(lane,inset),roadBarrier(lane,lane.len-inset)];
      });
    }

    this.blockers=[...this.roadBarriers];
    const places=this.map?.places??DETOUR_PLACES;
    if(day){
      const garage=places.garageCenter,dock=places.loadingBay;
      this.blockers.push(
        {x:garage.x,z:garage.z,w:18,d:14,height:5.8,yaw:0,kind:'garage'},
        {x:dock.x,z:dock.z-3.4,w:10,d:6.4,height:3.4,yaw:0,kind:'dock'},
      );
    }
    if(trail){
      const fence=places.trailFence;
      this.blockers.push({x:fence.x,z:fence.z-3,w:9,d:.55,height:1.25,yaw:0,kind:'trail'});
    }
    if(cart){
      const lot=places.lotCart;
      this.blockers.push({x:lot.x,z:lot.z,w:1.9,d:6.3,height:1.38,yaw:Math.PI/2,kind:'cart'});
    }
    this.spatial=new SpatialHash(this.blockers);
    this.physics.setExtraObstacles(this.map&&this.ground?this.blockers.map(box=>({...box,baseY:this.ground!(box.x,box.z)})):this.blockers);
    return true;
  }

  moveCircle(x:number,z:number,toX:number,toZ:number,r:number){return this.spatial.moveCircle(x,z,toX,toZ,r)}
  resolve(x:number,z:number,r:number){return this.spatial.resolve(x,z,r)}
  castCircle(x:number,z:number,toX:number,toZ:number,r:number){return this.spatial.castCircle(x,z,toX,toZ,r)}

  /** A parked or restored car in a closed block needs a legal exit outside both barricades. */
  exitPoint(x:number,z:number,_yaw?:number){
    if(!this.spatial.resolve(x,z,1.4).hit&&!this.closedRoads.some(lane=>{
      const dx=x-lane.x,dz=z-lane.z,along=dx*lane.dx+dz*lane.dz;
      return along>4&&along<lane.len-4&&Math.abs(dx*lane.dz-dz*lane.dx)<lane.width*.5+.9;
    }))return null;

    let best=Infinity,exit:ReturnType<typeof lanePose>|null=null;
    for(const lane of this.graph.lanes){
      if(lane.closed||!lane.routable)continue;
      const inset=Math.min(10,lane.len*.3);
      const s=clamp((x-lane.x)*lane.dx+(z-lane.z)*lane.dz,inset,lane.len-inset);
      const pose=lanePose(lane,s,lane.width*.24);
      const distance=(pose.x-x)**2+(pose.z-z)**2;
      if(distance>=best||this.spatial.resolve(pose.x,pose.z,1.5).hit)continue;
      best=distance;
      exit=pose;
    }
    return exit;
  }
}
