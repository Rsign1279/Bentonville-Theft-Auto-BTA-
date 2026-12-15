import {Vehicle} from '../entities/vehicle';
import type {Traffic} from '../systems/traffic';
import type {BentonvilleStream} from './BentonvilleStream';
import {parkedAppearancePaint,parkedModelFor,setParkedVehicleBody,type ParkedAppearance,type ParkedBodyKind} from './replicaParkedArtwork';

export {parkedAppearancePaint,parkedKindFor,parkedModelFor} from './replicaParkedArtwork';

export type ParkedSlice = {
  readonly tile:string;
  readonly faces:readonly number[];
  readonly meshes:Readonly<Record<number,readonly number[]>>;
  readonly instances:ReadonlyArray<readonly [node:number,index:number]>;
};
export type ParkedActor = {
  readonly id:number;
  readonly x:number;
  readonly y:number;
  readonly z:number;
  readonly yaw:number;
  readonly color:number;
  readonly model?:ParkedBodyKind;
  readonly appearanceSeed?:number;
  readonly slices:readonly ParkedSlice[];
};
type Lease = {vehicle:Vehicle;source:ParkedActor|null};
export type ParkedGround = number | (()=>number);
type Decoration = {
  nearbyParked(x:number,y:ParkedGround,z:number,rangeSquared:number):ParkedAppearance|undefined;
  findParked(id:number):ParkedAppearance|undefined;
  setParkedRemoved(ids:ReadonlySet<number>):void;
};
const cellSize=12;
const cell=(n:number)=>Math.floor(n/cellSize);
const key=(x:number,z:number)=>`${x}:${z}`;
const validId=(id:number)=>Number.isInteger(id)&&id>=0&&id<10_000_000;
const noSlices:readonly ParkedSlice[]=[];
const asActor=(actor:ParkedAppearance):ParkedActor=>({...actor,slices:noSlices});

/** The same stationary car stays locked across quality changes, reloads and peers. */
export const parkedLockFor=(id:number)=>id%3===0?'unlocked':'locked';

function validSlice(slice:ParkedSlice){
  return /^-?\d+_-?\d+$/.test(slice.tile)&&Array.isArray(slice.faces)&&slice.faces.length<=460&&
    slice.meshes&&Object.keys(slice.meshes).length<=24&&Object.values(slice.meshes).every(Array.isArray)&&
    Array.isArray(slice.instances)&&slice.instances.length<=1&&slice.instances.every(i=>Array.isArray(i)&&i.length===2);
}

/** Allocate the dynamic vehicle only as the player takes the stationary scene prop. */
export class ReplicaParkedFleet {
  private stream:BentonvilleStream|null=null;
  private decorations:readonly Decoration[]=[];
  private readonly actors=new Map<number,ParkedActor>();
  private readonly buckets=new Map<string,ParkedActor[]>();
  private readonly taken=new Set<number>();
  private readonly remote=new Set<number>();
  private readonly pool:Lease[];

  constructor(private readonly traffic:Traffic){
    this.pool=Array.from({length:6},(_,index)=>{
      const vehicle=new Vehicle(3000+index);
      traffic.cars.push(vehicle);traffic.registerReplicaParked(vehicle);
      return {vehicle,source:null};
    });
  }

  setDecoration(...decorations:Decoration[]){
    this.decorations=decorations;
    for(const decoration of decorations)decoration.setParkedRemoved(this.taken);
  }

  async load(stream:BentonvilleStream,url:URL){
    this.stream=stream;
    try{
      const response=await fetch(url);
      if(!response.ok)return false;
      const index: {release:string;cars:ParkedActor[]} = await response.json();
      if(index.release!==stream.manifest.id||!Array.isArray(index.cars)||index.cars.length>500)return false;
      const ids=new Set<number>();
      for(const car of index.cars){
        if(!validId(car.id)||ids.has(car.id)||!Number.isFinite(car.x+car.y+car.z+car.yaw+car.color)||
          !Array.isArray(car.slices)||!car.slices.length||car.slices.length>4||!car.slices.every(validSlice))return false;
        ids.add(car.id);
      }
      this.actors.clear();
      this.buckets.clear();
      for(const car of index.cars){
        this.actors.set(car.id,car);
        const k=key(cell(car.x),cell(car.z)),bucket=this.buckets.get(k)??[];
        bucket.push(car);this.buckets.set(k,bucket);
        if(this.taken.has(car.id))stream.setParkedActorSuppressed(car.id,car.slices,true,false);
      }
      stream.registerParkedArtwork(index.cars);
      return true;
    }catch{return false;}
  }

  nearby(x:number,y:ParkedGround,z:number){
    const stream=this.stream;
    const range=3.25;
    let floor:number|undefined;
    const ground=()=>typeof y==='number'?y:(floor??=y());
    let closest=range*range, selected:ParkedActor|undefined;
    if(stream)for(let a=cell(x-range);a<=cell(x+range);a++)for(let b=cell(z-range);b<=cell(z+range);b++){
      for(const car of this.buckets.get(key(a,b))??[]){
        if(this.taken.has(car.id))continue;
        const distance=(x-car.x)**2+(z-car.z)**2;
        if(distance>=closest||!stream.parkedReady(car.slices)||Math.abs(ground()-car.y)>1.55)continue;
        closest=distance;selected=car;
      }
    }
    for(const decoration of this.decorations){
      const decorated=decoration.nearbyParked(x,ground,z,closest);
      if(!decorated)continue;
      closest=(x-decorated.x)**2+(z-decorated.z)**2;
      selected=asActor(decorated);
    }
    return selected;
  }

  find(id:number){
    if(this.taken.has(id))return;
    const surveyed=this.actors.get(id);
    if(surveyed)return this.stream?.parkedReady(surveyed.slices)?surveyed:undefined;
    for(const decoration of this.decorations){
      const decorated=decoration.findParked(id);
      if(decorated)return asActor(decorated);
    }
  }

  remove(id:number){
    return this.consume(id,false);
  }

  /** Suppress another crew member’s source without charging it to this player's save. */
  removeRemote(id:number){
    return this.consume(id,true);
  }

  private consume(id:number,remote:boolean){
    if(!validId(id)||this.taken.has(id))return false;
    const surveyed=this.actors.get(id);
    if(surveyed)this.stream?.setParkedActorSuppressed(id,surveyed.slices,true,false);
    this.taken.add(id);
    if(remote)this.remote.add(id);
    if(!surveyed)for(const decoration of this.decorations)decoration.setParkedRemoved(this.taken);
    return true;
  }

  private restoreSource(id:number){
    const surveyed=this.actors.get(id);
    if(surveyed)this.stream?.setParkedActorSuppressed(id,surveyed.slices,false);
    this.taken.delete(id);
  }

  clearRemote(){
    if(!this.remote.size)return;
    for(const id of this.remote)this.restoreSource(id);
    this.remote.clear();
    for(const decoration of this.decorations)decoration.setParkedRemoved(this.taken);
  }

  receipts(){return [...this.taken].filter(id=>!this.remote.has(id)).sort((a,b)=>a-b)}

  restore(receipts:unknown){
    if(!Array.isArray(receipts))return;
    for(const id of receipts.slice(0,10_000)){
      if(typeof id==='number'&&!this.remote.delete(id))this.remove(id);
    }
  }

  take(actor:ParkedActor){
    const stream=this.stream;
    const source=this.find(actor.id);
    if(!stream||!source)return;
    const slot=this.pool.find(lease=>!lease.vehicle.active)??this.pool.find(({vehicle,source})=>
      source&&!vehicle.occupied&&Math.hypot(vehicle.x-actor.x,vehicle.z-actor.z)>170&&Math.hypot(source.x-actor.x,source.z-actor.z)>170);
    if(!slot||this.traffic.cars.some(car=>car.active&&
      Math.abs(car.bodyHeight-source.y)<1.55&&Math.hypot(car.x-source.x,car.z-source.z)<2.35)||
      !this.remove(source.id))return;
    this.release(slot);
    slot.source=source;
    const model=parkedModelFor(source);
    const vehicle=slot.vehicle.place(model,source.x,source.z,source.yaw);
    setParkedVehicleBody(vehicle,source.id,model);
    vehicle.bodyHeight=stream.groundAt(source.x,source.z,source.y+.35)??source.y;
    vehicle.color=parkedAppearancePaint(source);
    return vehicle;
  }

  reset(){
    for(const slot of this.pool)this.release(slot);
    for(const id of this.taken)this.restoreSource(id);
    this.remote.clear();
    for(const decoration of this.decorations)decoration.setParkedRemoved(this.taken);
  }

  private release(slot:Lease){
    const source=slot.source;
    if(!source)return;
    slot.vehicle.active=false;slot.vehicle.occupied=false;slot.source=null;
    setParkedVehicleBody(slot.vehicle);
  }
}
