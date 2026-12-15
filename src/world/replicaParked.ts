import {Vehicle} from '../entities/vehicle';
import type {Traffic} from '../systems/traffic';
import type {BentonvilleStream} from './BentonvilleStream';
import {setParkedVehicleBody} from './replicaParkedArtwork';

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
  readonly slices:readonly ParkedSlice[];
};
type Lease = {vehicle:Vehicle;source:ParkedActor|null};
const cellSize=12;
const cell=(n:number)=>Math.floor(n/cellSize);
const key=(x:number,z:number)=>`${x}:${z}`;

function validSlice(slice:ParkedSlice){
  return /^-?\d+_-?\d+$/.test(slice.tile)&&Array.isArray(slice.faces)&&slice.faces.length<=460&&
    slice.meshes&&Object.keys(slice.meshes).length<=24&&Object.values(slice.meshes).every(Array.isArray)&&
    Array.isArray(slice.instances)&&slice.instances.length<=1&&slice.instances.every(i=>Array.isArray(i)&&i.length===2);
}

/** Allocate the dynamic vehicle only as the player takes the stationary scene prop. */
export class ReplicaParkedFleet {
  private stream:BentonvilleStream|null=null;
  private readonly buckets=new Map<string,ParkedActor[]>();
  private readonly taken=new Set<number>();
  private readonly pool:Lease[];

  constructor(private readonly traffic:Traffic){
    this.pool=Array.from({length:6},(_,index)=>{
      const vehicle=new Vehicle(3000+index);
      traffic.cars.push(vehicle);traffic.registerReplicaParked(vehicle);
      return {vehicle,source:null};
    });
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
        if(!Number.isInteger(car.id)||ids.has(car.id)||!Number.isFinite(car.x+car.y+car.z+car.yaw+car.color)||
          !Array.isArray(car.slices)||!car.slices.length||car.slices.length>4||!car.slices.every(validSlice))return false;
        ids.add(car.id);
      }
      this.buckets.clear();
      for(const car of index.cars){
        const k=key(cell(car.x),cell(car.z)),bucket=this.buckets.get(k)??[];
        bucket.push(car);this.buckets.set(k,bucket);
      }
      stream.registerParkedArtwork(index.cars);
      return true;
    }catch{return false;}
  }

  nearby(x:number,y:number,z:number){
    const stream=this.stream;
    if(!stream||!this.buckets.size)return;
    const range=3.25;
    let closest=range*range, selected:ParkedActor|undefined;
    for(let a=cell(x-range);a<=cell(x+range);a++)for(let b=cell(z-range);b<=cell(z+range);b++){
      for(const car of this.buckets.get(key(a,b))??[]){
        if(this.taken.has(car.id)||Math.abs(y-car.y)>1.55)continue;
        const distance=(x-car.x)**2+(z-car.z)**2;
        if(distance>=closest||!stream.parkedReady(car.slices))continue;
        closest=distance;selected=car;
      }
    }
    return selected;
  }

  take(actor:ParkedActor){
    const stream=this.stream;
    const slot=this.pool.find(lease=>!lease.vehicle.active)??this.pool.find(({vehicle,source})=>
      source&&!vehicle.occupied&&Math.hypot(vehicle.x-actor.x,vehicle.z-actor.z)>170&&Math.hypot(source.x-actor.x,source.z-actor.z)>170);
    if(!stream||!slot||this.taken.has(actor.id)||this.traffic.cars.some(car=>car.active&&
      Math.abs(car.bodyHeight-actor.y)<1.55&&Math.hypot(car.x-actor.x,car.z-actor.z)<2.35)||
      !stream.setParkedActorSuppressed(actor.id,actor.slices,true))return;
    this.release(slot);
    slot.source=actor;this.taken.add(actor.id);
    const vehicle=slot.vehicle.place('Courier',actor.x,actor.z,actor.yaw);
    setParkedVehicleBody(vehicle,actor.id);
    vehicle.bodyHeight=stream.groundAt(actor.x,actor.z,actor.y+.35)??actor.y;
    vehicle.color=actor.color;
    return vehicle;
  }

  reset(){
    for(const slot of this.pool)this.release(slot);
  }

  private release(slot:Lease){
    const source=slot.source;
    if(!source)return;
    slot.vehicle.active=false;slot.vehicle.occupied=false;slot.source=null;
    setParkedVehicleBody(slot.vehicle);
    this.stream?.setParkedActorSuppressed(source.id,source.slices,false);
    this.taken.delete(source.id);
  }
}
