// Glb vehicle bodies (package D). Loaded with import() only when the realism
// budget has vehicle bodies, so Low never fetches this chunk or the models.
//
// Each frame: begin(camera), draw() from Vehicle.draw for every visible car
// (true = the glb drew it, the caller skips the primitive body), finish().
// Cars beyond the budget's ranges or counts, kinds without a model (bike,
// scooter, police-marked street cars) and anything drawn before the models
// arrive stay primitive.
import * as T from 'three';
import type {RealismBudget,VehicleBodiesContext,VehicleBodiesHook,VehicleBodiesStats} from '../core/realismHooks';
import type {Vehicle,VehiclePose} from '../entities/vehicle';
import {bodyStyles} from '../entities/vehicleShells';
import {lookControls} from '../core/lookControls';
import {angleDelta} from '../core/time';
import {chassisOf,isBodyKind,modelKinds,parseKind,parseWheel,type ModelKind,type VehicleManifest} from './assets';
import {LodAssigner,bikePadFor,pickupFor} from './assign';
import {kindCapacity,kindSets,wheelSets,type KindSets,type WheelSet} from './bodies';
import {Lamp,lampMask,steerFromYawRate} from './lamps';
import {createCarMaterial} from './paint';
import {parkedModelGeometry} from './parked';
import {parkedVehicleBody,registerDetailedParkedShell} from '../world/replicaParkedArtwork';

/** Patrol livery: the paint Vehicle.draw passes is the light colour; the dark panels are this. */
const patrolDark=0x263747;
/** Layer the camera draws but reflection passes skip (remasterRendering's REFLECTION_EXCLUDED_LAYER). */
const noReflectionLayer=1;

/** Underbody occlusion and the four tire contacts share an instanced footprint. */
function occlusionTexture(){
  const w=64,h=128,data=new Uint8Array(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const u=Math.abs((x+.5)/(w/2)-1),v=Math.abs((y+.5)/(h/2)-1);
    const qx=Math.max(0,(u-.32)/.68),qy=Math.max(0,(v-.53)/.47);
    const d=Math.min(1,Math.hypot(qx,qy));
    const body=Math.pow(1-d,1.6)*.71;
    const dx=(u-.78)/.16,dy=(v-.61)/.17;
    const contact=.86*Math.max(0,1-dx*dx-dy*dy)**2;
    data[(y*w+x)*4+3]=Math.round(Math.max(body,contact)*255);
  }
  const texture=new T.DataTexture(data,w,h,T.RGBAFormat);
  texture.magFilter=texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}
const wheelRadius=.36;
const blend=(from:number,to:number,alpha:number)=>from+(to-from)*alpha;

type Track={yaw:number;time:number;steer:number};
/** The body a Wagon wears, fixed while it keeps its paint (a respawn repaints it). */
type Look={pickup:boolean;color:number};

export class VehicleBodies implements VehicleBodiesHook {
  private budget:RealismBudget;
  private readonly scene:T.Scene;
  private readonly baseUrl:string;
  private readonly materials:Record<'body'|'glass'|'wheel',T.MeshPhysicalMaterial>;
  private readonly kinds=new Map<ModelKind,KindSets>();
  private readonly looks=new WeakMap<Vehicle,Look>();
  private wheels:[WheelSet,WheelSet]|null=null;
  private readonly assigner=new LodAssigner();
  private readonly keys=new WeakMap<Vehicle,number>();
  private nextKey=1;
  private readonly tracks=new Map<number,Track>();
  private readonly eye=new T.Vector3();
  private readonly abort=new AbortController();
  private readonly parkedCleanup:(()=>void)[]=[];
  private readonly replica:boolean;
  private shown=true;
  private disposed=false;
  private bytes=0;
  private readonly drawn=[0,0];
  private failed=false;
  private readonly body=new T.Matrix4();
  private readonly local=new T.Matrix4();
  private readonly wheel=new T.Matrix4();
  private readonly euler=new T.Euler(0,0,0,'YXZ');
  private readonly quaternion=new T.Quaternion();
  private readonly position=new T.Vector3();
  private readonly bodyScale=new T.Vector3(1,1,1);
  private readonly paint=new T.Color();
  private readonly paint2=new T.Color();
  private readonly pads:T.InstancedMesh;
  private padCount=0;
  private readonly padMatrix=new T.Matrix4();
  private readonly padQuaternion=new T.Quaternion();
  private readonly padScale=new T.Vector3();
  private static readonly yAxis=new T.Vector3(0,1,0);

  constructor(context:VehicleBodiesContext){
    this.budget=context.budget;
    this.scene=context.scene;
    this.baseUrl=context.baseUrl;
    this.replica=!!context.replica;
    this.materials={body:createCarMaterial('body',context.softwareLighting,this.replica),glass:createCarMaterial('glass',context.softwareLighting),
      wheel:createCarMaterial('wheel',context.softwareLighting)};
    const padMaterial=new T.MeshBasicMaterial({color:0x000000,map:occlusionTexture(),transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-2,polygonOffsetUnits:-2});
    padMaterial.name='Vehicle ground occlusion';
    this.pads=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),padMaterial,(kindCapacity[0]+kindCapacity[1])*4);
    this.pads.name='Glb car ground occlusion';
    this.pads.frustumCulled=false;this.pads.count=0;this.pads.visible=false;
    this.pads.matrixAutoUpdate=false;
    this.pads.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.pads.layers.set(noReflectionLayer);
    this.pads.renderOrder=-1;
    this.scene.add(this.pads);
    this.setBudget(context.budget);
    void this.load();
  }

  private async fetchBuffer(file:string){
    const response=await fetch(this.baseUrl+'vehicles/'+file,{signal:this.abort.signal});
    if(!response.ok)throw new Error(`vehicles/${file}: HTTP ${response.status}`);
    const buffer=await response.arrayBuffer();
    this.bytes+=buffer.byteLength;
    return buffer;
  }

  private async load(){
    try{
      const response=await fetch(this.baseUrl+'vehicles/manifest.json',{signal:this.abort.signal});
      if(!response.ok)throw new Error(`vehicles/manifest.json: HTTP ${response.status}`);
      const text=await response.text();
      this.bytes+=text.length;
      const manifest=JSON.parse(text) as VehicleManifest;
      const wheel=this.fetchBuffer(manifest.wheel.file).then(parseWheel).then(geometry=>{
        if(this.disposed)return;
        this.wheels=wheelSets(geometry,this.materials.wheel);
        for(const set of this.wheels)this.scene.add(set.mesh);
        this.applyShadows();
      });
      const kinds=modelKinds.map(kind=>{
        const entry=(manifest.kinds as Partial<Record<ModelKind,VehicleManifest['kinds']['Wagon']>>)[kind];
        if(!entry)return Promise.resolve();
        return this.fetchBuffer(entry.file)
          .then(buffer=>parseKind(buffer,kind,entry,bodyStyles[chassisOf(kind)].belt))
          .then(geometry=>{
            if(this.disposed)return;
            const sets=kindSets(geometry,this.materials);
            this.kinds.set(kind,sets);
            this.applyShadows();
            for(const set of sets.lods)for(const mesh of set.meshes)this.scene.add(mesh);
          })
          .catch(error=>{if(!this.disposed)console.warn(`Vehicle model ${kind} unavailable`,error)});
      });
      await Promise.all([wheel,...kinds]);
      const tyres=this.wheels?.[1].mesh.geometry;
      if(this.replica&&!this.disposed&&tyres){
        for(const kind of ['Courier','Wagon','Sprint','GT','Pickup'] as const){
          const body=this.kinds.get(kind)?.geometry;
          if(body)this.parkedCleanup.push(registerDetailedParkedShell(kind,
            ()=>parkedModelGeometry(body,tyres),()=>parkedModelGeometry(body,tyres,0)));
        }
      }
    }catch(error){
      if(!this.disposed){this.failed=true;console.warn('Vehicle models unavailable; cars stay primitive',error)}
    }
  }

  private key(vehicle:Vehicle){
    let key=this.keys.get(vehicle);
    if(key===undefined){key=this.nextKey++;this.keys.set(vehicle,key)}
    return key;
  }

  begin(camera:T.Camera){
    camera.getWorldPosition(this.eye);
    this.assigner.begin();
    this.padCount=0;
    for(const sets of this.kinds.values())for(const set of sets.lods)set.count=0;
    if(this.wheels)for(const set of this.wheels)set.count=0;
    const reflections=lookControls.reflections.value;
    this.materials.body.envMapIntensity=1.05*reflections;
    this.materials.wheel.envMapIntensity=.9*reflections;
    this.materials.glass.envMapIntensity=1.5*reflections;
  }

  /**
   * Street Wagons (spawned as traffic) wear the Pickup body by id; the body
   * stays when the player takes the car and after they leave it. Mission and
   * owned cars never spawn as traffic, so they stay Wagons.
   */
  private pickup(vehicle:Vehicle){
    let look=this.looks.get(vehicle);
    if(look&&look.color!==vehicle.color)look=undefined;
    if(!look){
      if(!vehicle.traffic)return false;
      look={pickup:pickupFor(vehicle.id),color:vehicle.color};
      this.looks.set(vehicle,look);
    }
    return look.pickup;
  }

  draw(vehicle:Vehicle,pose:VehiclePose,paint:number,t:number){
    const kind=vehicle.kind;
    if(this.disposed||(kind!=='Pickup'&&!isBodyKind(kind))||vehicle.police&&kind!=='Patrol')return false;
    const pickup=kind==='Wagon'&&this.pickup(vehicle)&&this.kinds.has('Pickup');
    const parked=this.replica?parkedVehicleBody(vehicle):undefined;
    const wearingParkedBody=parked!==undefined&&this.kinds.has(parked);
    const model=wearingParkedBody?parked:pickup?'Pickup':kind;
    const sets=this.kinds.get(model),wheels=this.wheels;
    const key=this.key(vehicle);
    const distance=Math.hypot(pose.x-this.eye.x,pose.z-this.eye.z);
    const lod=this.assigner.request(key,distance,vehicle.occupied?0:1,!!sets&&!!wheels);
    if(lod===-1||!sets||!wheels)return false;
    const set=sets.lods[lod];
    if(set.count>=set.capacity)return false;
    const manifest=sets.geometry.manifest;
    const alpha=pose.alpha??1;

    this.euler.set(pose.pitch,pose.yaw,pose.roll,'YXZ');
    this.quaternion.setFromEuler(this.euler);
    this.position.set(pose.x,pose.bodyHeight,pose.z);
    this.bodyScale.set(1,1,1);
    if(wearingParkedBody&&model!==kind){
      const chassis=bodyStyles[kind],body=bodyStyles[chassisOf(model)];
      this.bodyScale.set(chassis.width/body.width,1,chassis.length/body.length);
    }
    this.body.compose(this.position,this.quaternion,this.bodyScale);

    // Steering: the physics wheel angle for driven cars; for AI cars, the
    // angle that matches how fast their path turns.
    let steer=0;
    const track=this.tracks.get(key);
    if(!vehicle.occupied){
      const wheelbase=manifest.wheels[0].position[2]-manifest.wheels[2].position[2];
      if(track){
        const dt=t-track.time;
        if(dt>1e-4&&dt<.5){
          const target=steerFromYawRate(angleDelta(track.yaw,pose.yaw)/dt,vehicle.speed,wheelbase);
          track.steer+=(target-track.steer)*(1-Math.exp(-dt*7));
        }else if(dt>=.5)track.steer=0;
        track.yaw=pose.yaw;track.time=t;
        steer=track.steer;
      }else this.tracks.set(key,{yaw:pose.yaw,time:t,steer:0});
    }else{
      if(track)this.tracks.delete(key);
      const front=vehicle.wheelMotion[1];
      steer=blend(front.lastAngle,front.angle,alpha);
    }

    const door=Math.min(vehicle.doorAngle(t),manifest.door.maxAngle);
    const patrol=kind==='Patrol';
    const mask=lampMask({night:vehicle.lampNight,braking:vehicle.braking,reverse:vehicle.reverseDrive,steer,
      speed:vehicle.speed,time:t,id:vehicle.id,patrol,traffic:vehicle.traffic,doorOpen:door>0,wrecked:vehicle.damage>=100})
      |(pickup&&bikePadFor(vehicle.id)?Lamp.trim:0);
    this.paint.setHex(paint);
    if(patrol)this.paint2.setHex(patrolDark);
    else this.paint2.copy(this.paint).multiplyScalar(.55);
    const hinge=sets.geometry.door;
    set.write(this.body,door*hinge.sign,mask,hinge.hingeX,hinge.hingeZ,this.paint,this.paint2);
    if(this.padCount<this.pads.instanceMatrix.count){
      const b=manifest.bounds;
      this.padQuaternion.setFromAxisAngle(VehicleBodies.yAxis,pose.yaw);
      this.padScale.set((b.max[0]-b.min[0])*1.06*this.bodyScale.x,1,(b.max[2]-b.min[2])*this.bodyScale.z);
      this.position.set(pose.x,pose.bodyHeight+.02,pose.z);
      this.padMatrix.compose(this.position,this.padQuaternion,this.padScale);
      this.pads.setMatrixAt(this.padCount++,this.padMatrix);
    }

    const wheelSet=wheels[lod];
    const odometerSpin=(pose.odometer??vehicle.odometer)/wheelRadius;
    for(const placement of manifest.wheels){
      const left=placement.position[0]>0,frontAxle=placement.position[2]>0;
      // wheelMotion order: front right, front left, rear right, rear left (the physics controller's).
      const motion=vehicle.wheelMotion[(frontAxle?0:2)+(left?1:0)];
      const travel=blend(motion.lastTravel,motion.travel,alpha);
      const angle=!placement.steers?0:vehicle.occupied?blend(motion.lastAngle,motion.angle,alpha):steer;
      const spin=vehicle.occupied?motion.lastSpin+angleDelta(motion.lastSpin,motion.spin)*alpha:odometerSpin;
      this.local.makeRotationY(angle+(placement.flipped?Math.PI:0));
      this.local.setPosition(placement.position[0],placement.position[1]+travel,placement.position[2]);
      this.wheel.multiplyMatrices(this.body,this.local);
      wheelSet.write(this.wheel,placement.flipped?-spin:spin);
    }
    return true;
  }

  finish(){
    this.assigner.finish();
    this.drawn[0]=this.drawn[1]=0;
    for(const sets of this.kinds.values())sets.lods.forEach((set,lod)=>{this.drawn[lod]+=set.count;set.finish(this.shown)});
    if(this.wheels)for(const set of this.wheels)set.finish(this.shown);
    this.pads.count=this.padCount;
    this.pads.visible=this.shown&&this.padCount>0;
    if(this.padCount){
      this.pads.instanceMatrix.clearUpdateRanges();
      this.pads.instanceMatrix.addUpdateRange(0,this.padCount*16);
      this.pads.instanceMatrix.needsUpdate=true;
    }
    if(this.tracks.size>256)this.tracks.clear();
  }

  /** Ultra: the near (LOD0) cars cast cascade shadows; everything else keeps the contact blobs. */
  private applyShadows(){
    const cast=this.budget.vehicles.castShadows;
    for(const sets of this.kinds.values())sets.lods[0].body.castShadow=cast;
    if(this.wheels)this.wheels[0].mesh.castShadow=cast;
  }

  setBudget(budget:RealismBudget){
    this.budget=budget;
    this.applyShadows();
    const v=budget.vehicles;
    this.assigner.setCaps({lod0:Math.min(v.lod0,kindCapacity[0]),lod0Range:v.lod0Range,
      lod1:Math.min(v.lod1,kindCapacity[1]),lod1Range:v.lod1Range});
  }

  setVisible(visible:boolean){
    this.shown=visible;
    for(const sets of this.kinds.values())for(const set of sets.lods)set.setShown(visible);
    if(this.wheels)for(const set of this.wheels)set.setShown(visible);
    this.pads.visible=visible&&this.padCount>0;
  }

  /** The glb paint surface for primitive decals: half-width at the decal line and the roof top. */
  decalSurface(kind:string){
    return isBodyKind(kind)?this.kinds.get(kind)?.geometry.decal:undefined;
  }

  stats():VehicleBodiesStats{
    return {ready:!this.failed&&!!this.wheels&&this.kinds.size===modelKinds.length,lod0:this.drawn[0],lod1:this.drawn[1],
      bytesLoaded:this.bytes};
  }

  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.abort.abort();
    for(const cleanup of this.parkedCleanup)cleanup();
    this.parkedCleanup.length=0;
    for(const sets of this.kinds.values())for(const set of sets.lods)set.dispose();
    this.kinds.clear();
    if(this.wheels)for(const set of this.wheels)set.dispose();
    this.wheels=null;
    this.pads.removeFromParent();this.pads.geometry.dispose();
    const padMaterial=this.pads.material as T.MeshBasicMaterial;
    padMaterial.map?.dispose();padMaterial.dispose();this.pads.dispose();
    for(const material of Object.values(this.materials))material.dispose();
  }
}

export function createVehicleBodies(context:VehicleBodiesContext):VehicleBodiesHook{
  return new VehicleBodies(context);
}
