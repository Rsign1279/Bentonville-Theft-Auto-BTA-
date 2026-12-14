import type {Control,Navigation,Resident,Road,Sidewalk,XZ} from './BentonvilleStream';
import type {Lane} from './roadGraph';
import type {Rng} from '../core/rng';
import {clamp} from '../core/time';
import type {PursuitObservation, PursuitSignal} from '../systems/pursuitOffenses';

const cellSize=80;
const cellKey=(i:number,j:number)=>i*65536+j;
const pointKey=([x,z]:XZ)=>`${Math.round(x*100)}:${Math.round(z*100)}`;
const cell=(n:number)=>Math.floor(n/cellSize);
const focusRadius=460;
const focusStride=120;
type Focus={x:number;z:number};

class LaneGrid {
  private readonly cells=new Map<number,Lane[]>();

  clear(){this.cells.clear()}

  insert(lane:Lane){
    const {x,z,dx,dz,len}=lane,endX=x+dx*len,endZ=z+dz*len;
    for(let a=cell(Math.min(x,endX));a<=cell(Math.max(x,endX));a++){
      for(let b=cell(Math.min(z,endZ));b<=cell(Math.max(z,endZ));b++){
        const key=cellKey(a,b),bucket=this.cells.get(key);
        if(bucket)bucket.push(lane);else this.cells.set(key,[lane]);
      }
    }
  }

  within(x:number,z:number,radius:number){
    const result=new Set<Lane>();
    for(let a=cell(x-radius);a<=cell(x+radius);a++){
      for(let b=cell(z-radius);b<=cell(z+radius);b++){
        for(const lane of this.cells.get(cellKey(a,b))??[])result.add(lane);
      }
    }
    return result;
  }
}

/** A seam reference is retained by each resident tile. Objects stay stable while any tile owns them. */
function records<K extends 'roads'|'lanes'|'sidewalks'|'controls'>(tiles:Iterable<Navigation>,layer:K,focus?:Focus){
  const result=new Map<number,Navigation[K][number]>();
  const minX=(focus?.x??0)-focusRadius,maxX=(focus?.x??0)+focusRadius;
  const minZ=(focus?.z??0)-focusRadius,maxZ=(focus?.z??0)+focusRadius;
  for(const tile of tiles)for(const record of tile[layer]){
    if(result.has(record.id))continue;
    if(focus){
      if('at' in record){
        const [x,z]=record.at;
        if(x<minX-25||x>maxX+25||z<minZ-25||z>maxZ+25)continue;
      }else{
        const [ax,az]=record.a,[bx,bz]=record.b;
        if(ax<minX&&bx<minX||ax>maxX&&bx>maxX||az<minZ&&bz<minZ||az>maxZ&&bz>maxZ)continue;
      }
    }
    result.set(record.id,record);
  }
  return result;
}

function append<K,T>(table:Map<K,T[]>,key:K,value:T){
  const values=table.get(key);
  if(values)values.push(value);else table.set(key,[value]);
}

function controlNear(lane:Lane,buckets:Map<number,Control[]>){
  const {x,z,dx,dz,len,width}=lane,endX=x+dx*len,endZ=z+dz*len;
  let best:Lane['control'],lowest=Infinity;
  const range=25;
  for(let i=cell(endX-range);i<=cell(endX+range);i++)for(let j=cell(endZ-range);j<=cell(endZ+range);j++){
    for(const signal of buckets.get(cellKey(i,j))??[]){
      const sx=signal.at[0]-x,sz=signal.at[1]-z,along=dx*sx+dz*sz,offset=Math.abs(dx*sz-dz*sx);
      const direction=signal.direction,oriented=Math.hypot(...direction)>.2;
      if(along<Math.max(.25,len-17)||along>len+7||offset>Math.max(4,width*.65)||
        oriented&&Math.abs(direction[0]*dx+direction[1]*dz)<.5)continue;
      const rank=Math.abs(len-along)+offset*1.5;
      if(rank>=lowest)continue;
      lowest=rank;
      best={kind:signal.kind,northSouth:Math.abs(dz)>Math.abs(dx),position:clamp(along-2.65,0,Math.max(0,len-.15))};
    }
  }
  return best;
}

export class ReplicaRoadIndex {
  roads:Lane[]=[];
  terminalNodes:string[]=[];
  revision=0;
  private previous=new Map<string,Navigation>();
  private instances=new Map<string,Lane>();
  private sourceRoads=new Map<number,Road>();
  private focus?:Focus;
  private readonly roadGrid=new LaneGrid();
  private readonly sidewalkGrid=new LaneGrid();

  sync(tiles:ReadonlyMap<string,Pick<Resident,'data'>>,focus?:Focus){
    let count=0,changed=false;
    for(const [key,{data}] of tiles)if(data){count++;if(this.previous.get(key)!==data)changed=true}
    const moved=focus&&(!this.focus||(focus.x-this.focus.x)**2+(focus.z-this.focus.z)**2>=focusStride**2);
    if(moved||!focus&&this.focus){this.focus=focus&&{x:focus.x,z:focus.z};changed=true}
    if(!changed&&count===this.previous.size)return false;
    this.previous=new Map();
    for(const [key,{data}] of tiles)if(data)this.previous.set(key,data);
    this.rebuild();
    this.revision++;
    return true;
  }

  within(x:number,z:number,radius:number,walking:boolean){
    if(!Number.isFinite(x+z+radius)||radius<0)return [];
    return (walking?this.sidewalkGrid:this.roadGrid).within(x,z,Math.min(200,radius));
  }

  nearest(x:number,z:number,walking:boolean,rng:Rng){
    const radius=walking?70:125;
    let shortest=radius**2,selected:Lane|undefined,along=0;
    for(const lane of this.within(x,z,radius,walking)){
      if(!walking&&(!lane.routable||lane.closed))continue;
      const dx=x-lane.x,dz=z-lane.z;
      const s=clamp(dx*lane.dx+dz*lane.dz,0,lane.len);
      const distance=(dx-s*lane.dx)**2+(dz-s*lane.dz)**2;
      if(distance>=shortest)continue;
      shortest=distance;selected=lane;along=s;
    }
    if(!selected)return;
    if(walking&&selected.reverse&&rng.next()>.5)return {lane:selected.reverse,s:selected.len-along};
    return {lane:selected,s:along};
  }

  observe(x:number,z:number,yaw:number,seconds:number):Partial<PursuitObservation>{
    const fx=Math.sin(yaw),fz=Math.cos(yaw),seen=new Set<number>();
    let roadLimit:number|undefined,signal:PursuitSignal|undefined,roadScore=Infinity,signalScore=Infinity;
    for(const lane of this.within(x,z,20,false)){
      const roadId=lane.replica?.road;
      if(roadId===undefined)continue;
      const control=lane.control;
      if(control?.kind==='signal'&&lane.dx*fx+lane.dz*fz>=.48){
        const along=(x-lane.x)*lane.dx+(z-lane.z)*lane.dz;
        const across=Math.abs((x-lane.x)*lane.dz-(z-lane.z)*lane.dx);
        const halfWidth=clamp(lane.width*.25,1.45,2.3),gap=along-control.position;
        const score=across*2+Math.abs(gap);
        if(gap>=-16&&gap<=4&&across<=halfWidth&&score<signalScore){
          signalScore=score;
          signal={id:lane.replica!.key,x:lane.x+lane.dx*control.position,z:lane.z+lane.dz*control.position,
            forwardX:lane.dx,forwardZ:lane.dz,halfWidth,red:control.northSouth!==(Math.floor(seconds/8)%2===0)};
        }
      }
      if(seen.has(roadId))continue;
      seen.add(roadId);
      const road=this.sourceRoads.get(roadId)!;
      const dx=road.b[0]-road.a[0],dz=road.b[1]-road.a[1],length=Math.hypot(dx,dz);
      if(length<.01)continue;
      const rx=x-road.a[0],rz=z-road.a[1],along=(rx*dx+rz*dz)/length;
      if(along<-.5||along>length+.5)continue;
      const halfWidth=road.width*.5,across=Math.abs(rx*dz-rz*dx)/length;
      if(across>halfWidth+.4)continue;
      const direction=Math.abs((dx*fx+dz*fz)/length),score=across/Math.max(1,halfWidth)+(1-direction)*.95;
      if(score<roadScore){roadScore=score;roadLimit=road.limit}
    }
    if(roadLimit!==undefined)return {roadLimit,surface:'road',signal,spillover:false};
    let sidewalk=false;
    for(const lane of this.within(x,z,2,true)){
      const dx=x-lane.x,dz=z-lane.z,along=clamp(dx*lane.dx+dz*lane.dz,0,lane.len);
      if((dx-lane.dx*along)**2+(dz-lane.dz*along)**2>(lane.width*.5+.42)**2)continue;
      if(lane.replica?.trail)return {surface:'park',signal,spillover:false};
      sidewalk=true;
    }
    return {surface:sidewalk?'sidewalk':undefined,signal,spillover:false};
  }

  private rebuild(){
    const sourceRoads=records(this.previous.values(),'roads',this.focus),sourceLanes=records(this.previous.values(),'lanes',this.focus);
    this.sourceRoads=sourceRoads;
    const sourceSidewalks=records(this.previous.values(),'sidewalks',this.focus),controls=records(this.previous.values(),'controls',this.focus);
    const buckets=new Map<number,Control[]>();
    for(const control of controls.values())append(buckets,cellKey(cell(control.at[0]),cell(control.at[1])),control);
    const current=new Map<string,Lane>(),byId=new Map<number,Lane>(),byRoad=new Map<string,Lane>();
    const walkingOut=new Map<string,Lane[]>();
    this.roadGrid.clear();this.sidewalkGrid.clear();

    const load=(key:string,a:XZ,b:XZ,from:string,to:string,width:number,limit:number,highway:boolean,
      replica:NonNullable<Lane['replica']>)=>{
      const previous=this.instances.get(key);
      if(previous){previous.replica!.resident=true;current.set(key,previous);return previous}
      const dx=b[0]-a[0],dz=b[1]-a[1],len=Math.hypot(dx,dz);
      if(!Number.isFinite(a[0]+a[1]+len+width+limit)||len<.01)return;
      const lane:Lane={x:a[0],z:a[1],dx:dx/len,dz:dz/len,len,width,limit,from,to,
        end:[],through:[],routable:false,highway,line:null,replica};
      lane.replica!.resident=true;
      current.set(key,lane);
      return lane;
    };

    for(const raw of sourceLanes.values()){
      const road=sourceRoads.get(raw.road);
      if(!road||road.oneWay&&raw.reverse)continue;
      const key=`l${raw.id}`;
      const from=pointKey(raw.reverse?road.b:road.a),to=pointKey(raw.reverse?road.a:road.b);
      const highway=/^(motorway|trunk|primary_link)/.test(road.kind);
      const lane=load(key,raw.a,raw.b,from,to,road.width,Math.max(2,road.limit),highway,
        {key,road:road.id,crossing:false,resident:true});
      if(!lane)continue;
      byId.set(raw.id,lane);byRoad.set(`${road.id}:${raw.index}:${Number(raw.reverse)}`,lane);
      this.roadGrid.insert(lane);
    }

    const terminal=new Set<string>();
    for(const [id,lane] of byId){
      const raw=sourceLanes.get(id)!;
      const road=sourceRoads.get(raw.road)!;
      lane.reverse=road.oneWay?undefined:byRoad.get(`${road.id}:${raw.index}:${Number(!raw.reverse)}`);
      lane.end=raw.next.flatMap(id=>{const link=byId.get(id);return link&&link.from===lane.to?[link]:[]});
      lane.through=lane.end;
      lane.routable=lane.end.length>0;
      lane.control=controlNear(lane,buckets);
      if(!raw.next.length)terminal.add(lane.to);
    }

    const walking=(raw:Sidewalk,reverse:boolean)=>{
      const key=`w${raw.id}:${Number(reverse)}`,a=reverse?raw.b:raw.a,b=reverse?raw.a:raw.b;
      const lane=load(key,a,b,pointKey(a),pointKey(b),raw.width,2,false,
        {key,crossing:raw.kind==='crossing',trail:raw.kind==='trail',resident:true});
      if(!lane)return;
      append(walkingOut,lane.from,lane);
      if(lane.replica?.crossing)lane.control=controlNear(lane,buckets);
      this.sidewalkGrid.insert(lane);
      return lane;
    };
    for(const raw of sourceSidewalks.values()){
      const a=walking(raw,false),b=walking(raw,true);
      if(a&&b){a.reverse=b;b.reverse=a}
    }
    for(const lanes of walkingOut.values())for(const lane of lanes){
      lane.end=walkingOut.get(lane.to)??[];
      lane.through=lane.end;lane.routable=lane.end.length>0;
    }

    for(const [key,lane] of this.instances)if(!current.has(key)){
      lane.replica!.resident=false;
      lane.end=[];lane.through=[];lane.reverse=undefined;lane.routable=false;
    }
    this.instances=current;
    this.roads=[...byId.values()];
    this.terminalNodes=[...terminal];
  }
}
