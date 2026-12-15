import {Group,Quaternion,Vector3} from 'three';
import type {RemasterVehiclePhysics} from '../entities/remasterVehiclePhysics';
import {xnaApron} from './replicaAirfields';
import {xnaServiceVehicles} from './replicaAirfieldDetail';
import {ReplicaParkedArtwork} from './replicaParkedArtwork';
import type {ParkedGround} from './replicaParked';

const up=new Vector3(0,1,0);
const footprint={x:2.04,y:1.49,z:4.55};

/** The original separated airport uses fixed stands outside streamed street-dressing blocks. */
export class ReplicaApronParking {
  private readonly artwork=new ReplicaParkedArtwork(
    xnaServiceVehicles(xnaApron.x,xnaApron.surfaceY,xnaApron.z));
  private readonly colliders=new Map<number,ReturnType<RemasterVehiclePhysics['addStreetFixture']>>();
  private removed:ReadonlySet<number>=new Set();
  private collisionActive=false;

  constructor(root:Group,private readonly physics:RemasterVehiclePhysics){
    this.artwork.root.name='XNA parked road service fleet';
    root.add(this.artwork.root);
  }

  nearbyParked(x:number,y:ParkedGround,z:number,rangeSquared:number){
    if((x-xnaApron.x)**2+(z-xnaApron.z)**2>235**2)return;
    let selected;
    for(const actor of this.artwork.actors){
      const distance=(actor.x-x)**2+(actor.z-z)**2;
      if(this.removed.has(actor.id)||distance>=rangeSquared)continue;
      if(Math.abs((typeof y==='number'?y:y())-xnaApron.surfaceY)>1.55)return;
      selected=actor;
      rangeSquared=distance;
    }
    return selected;
  }

  findParked(id:number){
    if(!this.removed.has(id))return this.artwork.actors.find(actor=>actor.id===id);
  }

  setParkedRemoved(ids:ReadonlySet<number>){
    this.removed=ids;
    this.artwork.update(ids,true);
    if(this.collisionActive)this.syncFixtures();
  }

  /** Airport artwork stays visible in flight while distant service colliders stay out of road queries. */
  focus(x:number,z:number){
    const active=(x-xnaApron.x)**2+(z-xnaApron.z)**2<700**2;
    if(active===this.collisionActive)return;
    this.collisionActive=active;
    this.syncFixtures();
  }

  private syncFixtures(){
    let changed=false;
    for(const {id,x,y,z,yaw} of this.artwork.actors){
      const collider=this.colliders.get(id);
      if(!this.collisionActive||this.removed.has(id)){
        if(!collider)continue;
        this.physics.removeStreetFixture(collider);
        this.colliders.delete(id);
      }else{
        if(collider)continue;
        this.colliders.set(id,this.physics.addStreetFixture(footprint,{x,y:y+footprint.y*.5,z},
          new Quaternion().setFromAxisAngle(up,yaw)));
      }
      changed=true;
    }
    if(changed)this.physics.refreshStreetFixtures();
  }
}
