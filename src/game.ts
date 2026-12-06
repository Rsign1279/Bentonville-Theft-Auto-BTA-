import * as T from 'three';
import {Input} from './core/input';
import {Loop} from './core/loop';
import {FollowCamera,type CameraSubject} from './core/followCamera';
import {RenderMotion} from './core/renderMotion';
import {ContactShadows} from './core/contactShadows';
import {AdaptiveResolution,graphicsDefaults,presets,type Quality} from './core/graphics';
import {RenderTiming} from './core/renderTiming';
import {ShadowRefresh} from './core/shadowRefresh';
import {attachStaticShadowBatches} from './core/staticShadowBatches';
import {applyExposure,REFLECTION_EXCLUDED_LAYER,WetPuddles} from './core/remasterRendering';
import {angleDelta,clamp,STEP} from './core/time';
import {circleBox,SpatialHash} from './core/spatial';
import type {ScreenMode} from './core/events';
import {Player} from './entities/player';
import {Ped} from './entities/ped';
import {Models} from './entities/models';
import {Vehicle} from './entities/vehicle';
import {RemasterVehiclePhysics} from './entities/remasterVehiclePhysics';
import {RoadGraph} from './world/roadGraph';
import {districtAt,landmarks,views,doors,roadDistance,squareVehicleSurfaces} from './world/mapData';
import {verifyGraft} from './world/osmGraft';
import {City} from './world/city';
import {addStorefronts} from './world/remasterStorefronts';
import {addTerryBlock,isTerryBlockFacade} from './world/terryBlock';
import {installOzarkFoliage} from './world/remasterFoliage';
import {installSquareWinterLights} from './world/squareWinterLights';
import {Weather} from './systems/weather';
import {AudioSystem} from './systems/audio';
import {Traffic} from './systems/traffic';
import {auditTraffic} from './systems/trafficAudit';
import {Peds} from './systems/peds';
import {Wanted} from './systems/wanted';
import {Activities,type ActivityAPI} from './systems/missions';
import {Races,raceModes,type RaceMode} from './systems/remasterRaces';
import {Phone} from './systems/phone';
import {ArcadeGear,gearSite} from './systems/arcadeGear';
import {PhoneUI} from './ui/phone';
import {readSave,saveGame} from './systems/save';
import {UI,type HudState} from './ui';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(59,1,.07,2400);
camera.layers.enable(REFLECTION_EXCLUDED_LAYER);
const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'});
const graphics=graphicsDefaults(renderer.getContext());
const parameters=new URLSearchParams(location.search);
const contractReplay=parameters.has('contractReplay');
const inspect=parameters.has('verify')&&!contractReplay;
const renderTiming=inspect||parameters.has('profile')?new RenderTiming(renderer.getContext(),!graphics.software):null;
const adaptiveResolution=new AdaptiveResolution(graphics.software ? .25 : .60,graphics.software ? .55 : 1);
renderer.shadowMap.type=T.PCFShadowMap;
renderer.shadowMap.enabled=!!graphics.shadows;
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=!!graphics.shadows;
const weather=new Weather(scene,REFLECTION_EXCLUDED_LAYER);
const city=new City(scene,graphics.software),grid=new SpatialHash(city.obstacles),graph=new RoadGraph(),traffic=new Traffic(graph),peds=new Peds(graph),wanted=new Wanted(traffic.cars,grid);
if(!graphics.software)attachStaticShadowBatches(renderer,scene,camera,visit=>city.forShadowPool(visit));
const physicsReady=RemasterVehiclePhysics.boot({
  obstacles:city.obstacles,traffic:traffic.cars,raisedSurfaces:squareVehicleSurfaces,
  surfaceGrip:(x,z)=>1-.24*clamp((roadDistance(x,z)-.35)/2,0,1),
});
let physics:RemasterVehiclePhysics;
const storefronts=addStorefronts(scene,{software:graphics.software,include:b=>Math.abs(b.x)<170&&Math.abs(b.z)<175&&!isTerryBlockFacade(b)});
const terryBlock=addTerryBlock(scene,graphics.software);
const foliage=installOzarkFoliage(scene,graphics.software);
const winter=installSquareWinterLights(scene);
const puddles=new WetPuddles(scene,[{x:-19,z:34.9,w:2.3,d:13.4,yaw:Math.PI/2},{x:14,z:37.9,w:2.2,d:11.1,yaw:Math.PI/2},{x:-37,z:-12,w:1.8,d:9.3}]);
weather.shadows(!!graphics.shadows);city.shadows(!!graphics.shadows);
const models=new Models(scene,graphics.software),player=new Player(),audio=new AudioSystem();
player.setGroundSampler((x,z)=>city.walkableHeight(x,z));
const phone=new Phone();
const contactsAt=[
  {id:'maren',name:'Maren Voss',x:4,z:27,variant:0},
  {id:'tobias',name:'Tobias Rell',x:73,z:81,variant:2},
  {id:'june',name:'June Calloway',x:418,z:-641,variant:4},
  {id:'rae',name:'Rae Mercer',x:151,z:176,variant:6},
].map(c=>({...c,ped:Object.assign(new Ped(c.variant),{x:c.x,z:c.z})}));
let screen:ScreenMode='main',car:Vehicle|null=null,cash=225,t=0,uiTimer=0,saveTimer=0,viewYaw=-Math.PI/2,pitch=.19,cockpit=false;
let distance=graphics.distance,resolution=graphics.resolution||1,modal='',hasSession=false,snap=true,manual=0,fixedView:''|'square'|'museum'|'chase'='',savedInterior='';
let quality:Quality=graphics.quality;
let winterEnabled=true;
try{winterEnabled=localStorage.getItem('ozark-after-hours.winter-lights')!=='off'}catch{}
let autoResolution=false;
const shadowRefresh=new ShadowRefresh();
let padImpact:{reason:'wall'|'traffic';strength:number;at:number}|null=null,padImpactCount=0;
let needsDraw=true;
let sessionOutcome:''|'Busted'|'Wasted'='';
let outcomeContract:{title:string;body:string}|null=null;
const followCamera=new FollowCamera(camera);
const vehicleMotion=new RenderMotion<Vehicle>();
const pedMotion=new RenderMotion<Ped>();
const subject:CameraSubject={x:0,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,crouch:0,headBob:0};
const riderPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
const riderOffset=new T.Vector3(),riderRotation=new T.Euler(0,0,0,'YXZ');
const bodyContact={x:0,z:0,hit:false,nx:0,nz:0};
let previousViewYaw=viewYaw,previousPitch=pitch;
const outdoorCameraClip=(x:number,z:number,endX:number,endZ:number)=>Math.max(0,grid.castCircle(x,z,endX,endZ,.19)-.018);
const indoorCameraClip=(x:number,z:number,endX:number,endZ:number)=>{
  const dx=endX-x,dz=endZ-z;
  const fits=(fraction:number)=>{
    const px=x+dx*fraction,pz=z+dz*fraction,fit=activities.clampInterior(px,pz);
    return Math.abs(fit.x-px)+Math.abs(fit.z-pz)<.001;
  };
  for(let i=1;i<=8;i++){
    if(fits(i/8))continue;
    let low=(i-1)/8,high=i/8;
    for(let pass=0;pass<5;pass++){
      const cut=(low+high)*.5;
      if(fits(cut))low=cut;else high=cut;
    }
    return Math.max(0,low-.015);
  }
  return 1;
};
const frustum=new T.Frustum(), viewProjection=new T.Matrix4(), sphere=new T.Sphere(new T.Vector3(),3);
function visible(x:number,z:number){sphere.center.set(x,1,z);return frustum.intersectsSphere(sphere)}
function foot(x:number,z:number,yaw=player.yaw){
  physics.detach();
  if(car){
    car.occupied=false;car.speed=car.vx=car.vz=0;car.resetRideMotion();
    car=null;
  }
  audio.vehicle(false);
  player.x=x;player.z=z;player.y=0;player.yaw=yaw;player.rider=false;
  player.clearLocomotion();
  viewYaw=yaw;cockpit=false;snap=true;
}
function ride(v:Vehicle){
  physics.detach();
  if(car)car.occupied=false;
  car=v;v.occupied=true;v.traffic=false;v.resetRideMotion();
  physics.mount(v);
  if(v.kind==='Bike')v.bodyHeight=city.walkableHeight(v.x,v.z);
  player.x=v.x;player.z=v.z;player.y=v.kind==='Bike'?.24:0;player.yaw=v.yaw;
  player.rider=v.kind==='Bike';
  if(player.rider)cockpit=false;
  player.clearLocomotion();
  audio.vehicle(v.kind!=='Bike');
  vehicleMotion.capture(v);
  viewYaw=v.yaw;snap=true;
}
function vehicleContains(v:Vehicle,x:number,z:number,radius:number){
  const dx=x-v.x,dz=z-v.z;
  if(Math.abs(dx)>2.8||Math.abs(dz)>2.8)return false;
  const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw);
  return circleBox(dx*cos-dz*sin,dx*sin+dz*cos,radius,v.radius,v.kind==='Bike'?1.02:2.17,bodyContact);
}
function exitVehicle(v:Vehicle){
  const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw),side=v.kind==='Bike'?1.2:2.1;
  const dismount=(x:number,z:number)=>{
    if(grid.castCircle(v.x,v.z,x,z,.31)<1||grid.resolve(x,z,.31).hit)return false;
    if(traffic.cars.some(o=>o!==v&&o.active&&vehicleContains(o,x,z,.31)))return false;
    foot(x,z,v.yaw);
    return true;
  };
  for(const [across,forward] of [[side,0],[-side,0],[0,-2.85],[0,2.85]]){
    if(dismount(v.x+cos*across+sin*forward,v.z-sin*across+cos*forward))return;
  }
  if(v.damage<100){ui.toast('Pull away from the obstruction to step out');return}
  // A wreck cannot move to clear its doors. Look beyond nearby parked cars.
  for(const reach of [3.8,5.2,6.8]){
    for(let i=0;i<12;i++){
      const angle=v.yaw+i*Math.PI/6;
      if(dismount(v.x+Math.sin(angle)*reach,v.z+Math.cos(angle)*reach)){
        ui.toast('Climbed clear of the wreck');return;
      }
    }
  }
  foot(7,33,-Math.PI/2);
  ui.toast('Roadside recovery · Central Avenue');
}
function unlock(){if(document.pointerLockElement)document.exitPointerLock();input.clear()}
function playing(lock=true){screen='playing';modal='';ui.map(false);ui.menu('playing',hasSession);audio.pause(false);if(lock)input.lock(canvas);uiTimer=1}
function modalOpen(name:string){screen='modal';modal=name;unlock();audio.pause(true)}
const api:ActivityAPI={
  get x(){return player.x},get z(){return player.z},get yaw(){return player.yaw},get vehicle(){return car?.kind??''},get speed(){return Math.abs(car?.speed??player.speed)},
  get stars(){return wanted.stars},get cash(){return cash},get sneaking(){return player.crouch},
  teleport:foot,offerVehicle:(k,x,z,yaw)=>{traffic.offer(k,x,z,yaw)},changeCash:n=>{cash=Math.max(0,cash+n)},wanted:n=>wanted.set(n),
  toast:s=>ui.toast(s),result:(a,b,c)=>{
    if(sessionOutcome){outcomeContract={title:a,body:b};return}
    modalOpen('result');ui.result(a,b,c)
  },garage:()=>{modalOpen('garage');ui.garage(cash)},autosave:()=>{if(!sessionOutcome)store()},
  contractEvent:(job,outcome,reason)=>phone.missionResult(job,outcome,reason)
};
const ui=new UI(action,graphics),activities=new Activities(scene,api);
ui.setWinterLights(winterEnabled);
ui.setAudioMuted(audio.muted);
const gear=new ArcadeGear(scene,{
  health:()=>player.health,heal:n=>{player.health=Math.min(100,player.health+n);store()},
  vehicleDamage:()=>car?.damage??0,repair:n=>{if(car){car.damage=Math.max(0,car.damage-n);store()}},
  cash:n=>{cash+=n;store()},toast:s=>ui.toast(s),
  result:(a,b,won)=>{modalOpen('gear');ui.gearResult(a,b,won)},
});
const phoneUI=new PhoneUI(phone,{onVisibilityChange:visible=>{
  if(visible&&screen==='playing'&&canUseGear()&&(!car||Math.abs(car.speed)<=2.5)){screen='phone';unlock();audio.pause(true);ui.phoneAvailable(false)}
  else if(!visible&&screen==='phone')playing(false);
}});
phone.subscribe(event=>{
  if(event.type==='incoming'&&screen==='playing'){audio.phoneRing();ui.toast(`Incoming call from ${event.contact.name} · U to open phone`)}
  if(event.type==='message'||event.type==='story')uiTimer=1;
});
const input=new Input(canvas,key,()=>screen==='playing');
const raceCar=new Vehicle(traffic.cars.length);
traffic.cars.push(raceCar);
const contactShadows=new ContactShadows(scene,traffic.cars.length+peds.list.length+wanted.units.length+contactsAt.length+1,REFLECTION_EXCLUDED_LAYER);
const gearBounds=new T.Sphere(new T.Vector3(gearSite.x,1.5,gearSite.z),12);
const gearDrawRange=graphics.software?58:86;
let raceReturn:{fromTown:boolean;x:number;y:number;z:number;yaw:number;viewYaw:number;pitch:number;cockpit:boolean;health:number;hour:number;car:Vehicle|null;vx:number;vz:number;speed:number;active:Vehicle[]}|null=null;
const races=new Races(scene,{
  teleport:foot,
  offerVehicle:(kind,x,z,yaw)=>{const v=raceCar.place(kind,x,z,yaw);ride(v);return v},
  releaseVehicle:()=>{if(car===raceCar)foot(player.x,player.z,player.yaw);raceCar.active=false},
  toast:s=>ui.toast(s),
  result:(title,body,success)=>{modalOpen('raceResult');ui.raceResult(title,body,success)},
});
function startRace(mode:RaceMode){
  if(raceReturn||activities.interior){ui.toast('Return outside to enter an exhibition race');return}
  raceReturn={fromTown:screen!=='main',x:player.x,y:player.y,z:player.z,yaw:player.yaw,viewYaw,pitch,cockpit,health:player.health,hour:weather.hour,
    car,vx:car?.vx??0,vz:car?.vz??0,speed:car?.speed??0,active:traffic.cars.filter(v=>v.active)};
  for(const v of raceReturn.active)v.active=false;
  player.health=100;fixedView='';manual=0;pitch=.19;audio.unlock();
  races.start(mode,undefined,{teleport:true,vehicles:true});playing();
}
function endRace(){
  const prior=raceReturn;if(!prior)return;
  races.abort(true);raceReturn=null;
  for(const v of prior.active)v.active=true;
  foot(prior.x,prior.z,prior.yaw);
  if(prior.car){Object.assign(prior.car,{vx:prior.vx,vz:prior.vz,speed:prior.speed});ride(prior.car)}
  player.y=prior.y;player.health=prior.health;viewYaw=prior.viewYaw;pitch=prior.pitch;cockpit=prior.cockpit;weather.hour=prior.hour;
  if(prior.fromTown)playing();
  else{screen='main';modal='';unlock();audio.pause(true);ui.menu('main',!!readSave());needsDraw=true}
}
const hud:HudState={x:0,z:0,yaw:0,district:'Downtown Square',cash:225,health:100,stars:0,capture:0,captureLabel:'',speed:0,vehicle:'',hour:16.15,objective:'',prompt:'',station:'',track:'',target:null};
const viewport=new T.Vector2();
function resize(){
  const pixelRatio=Math.min(1.5,devicePixelRatio)*resolution;
  if(renderer.getPixelRatio()!==pixelRatio)renderer.setPixelRatio(pixelRatio);
  renderer.getSize(viewport);
  if(viewport.x!==innerWidth||viewport.y!==innerHeight)renderer.setSize(innerWidth,innerHeight,false);
  camera.aspect=innerWidth/Math.max(1,innerHeight);camera.updateProjectionMatrix();
  needsDraw=true;
}
function setShadows(enabled:boolean){
  renderer.shadowMap.enabled=enabled;
  renderer.shadowMap.needsUpdate=enabled;
  shadowRefresh.invalidate();
  weather.shadows(enabled);city.shadows(enabled);
  needsDraw=true;
}
window.addEventListener('resize',resize);resize();
function store(){if(!hasSession||raceReturn)return;
  saveGame({version:1,x:player.x,z:player.z,yaw:player.yaw,cash,health:player.health,hour:weather.hour,stars:wanted.stars,activities:activities.save(),vehicle:car?{kind:car.kind,color:car.color,damage:car.damage,odometer:car.odometer}:null});
}
function clearResumePose(x:number,z:number,yaw:number,kind?:string){
  const radius=kind==='Bike'?.49:kind?1.06:.31,ends=kind==='Bike'?.65:kind?1.16:0;
  const dx=Math.sin(yaw)*ends,dz=Math.cos(yaw)*ends;
  for(let pass=0;pass<4;pass++){
    if(!grid.resolve(x,z,radius).hit&&!grid.resolve(x-dx,z-dz,radius).hit&&!grid.resolve(x+dx,z+dz,radius).hit)break;
    const q=grid.resolve(x,z,radius+ends+.06);
    x=q.x;z=q.z;
  }
  return {x,z};
}
function start(load:boolean,lock=true){const data=load?readSave():null;wanted.set(0);activities.reset();if(!data&&lock){phone.reset();gear.resetForNewGame()}foot(7,33,-Math.PI/2);player.reset();traffic.reset(data?.x??7,data?.z??33);peds.reset(data?.x??7,data?.z??33);cash=225;saveTimer=0;t=0;weather.hour=16.15;fixedView='';pitch=.19;viewYaw=player.yaw;manual=0;
  padImpact=null;padImpactCount=0;
  if(data){cash=data.cash;weather.hour=data.hour;player.health=data.health;foot(data.x,data.z,data.yaw);wanted.set(data.stars);activities.load(data.activities,!!data.vehicle);
    if(!activities.interior){
      const {x,z}=clearResumePose(data.x,data.z,data.yaw,data.vehicle?.kind);
      if(x!==data.x||z!==data.z)foot(x,z,data.yaw);
      if(data.vehicle){const v=traffic.offer(data.vehicle.kind,x,z,data.yaw);Object.assign(v,data.vehicle);ride(v)}
    }
  }
  hasSession=true;if(lock)audio.unlock();playing(lock);ui.toast(data?'Field notes restored':'Central Avenue · E to take the teal Courier');store();
}
function pause(){if(!hasSession&&!raceReturn)return;store();screen='pause';unlock();audio.pause(true);ui.menu('pause',hasSession,!!raceReturn)}
function action(a:string,v?:number|string){
  if(a==='reload'){location.reload();return}
  if(!physics)return;
  if(a==='phone'){openPhone();return}
  if(a==='continueOutcome'){continueOutcome();return}
  if(a==='winter'){winterEnabled=Number(v)===1;try{localStorage.setItem('ozark-after-hours.winter-lights',winterEnabled?'on':'off')}catch{}needsDraw=true;return}
  if(a==='mute'){audio.toggleMute(Number(v)===1);ui.setAudioMuted(audio.muted);return}
  if(a==='firstAid'){if(screen==='playing'&&canUseGear())gear.useSupply('medkit');return}
  if(a==='repairGear'){if(screen==='playing'&&canUseGear()&&car)gear.useSupply('repair');return}
  if(a==='pulseGear'){if(screen==='playing'&&canUseGear()&&!car)gear.usePulse();return}
  if(a==='closeGear'){playing();return}
  if(a==='endRace'){endRace();return}
  const mode=raceModes.find(r=>a===`race-${r.id}`);
  if(mode){startRace(mode.id);return}
  if(a==='new'||a==='continue'){start(a==='continue');return}
  if(a==='resume'||a==='mapClose'){playing();return}
  if(a==='quality'&&typeof v==='string'&&Object.hasOwn(presets,v)){
    quality=v as Quality;const p=presets[quality],enabled=!!p.shadows&&!graphics.software;
    autoResolution=false;resolution=graphics.software?.4:p.resolution;distance=graphics.software?180:p.distance;
    setShadows(enabled);ui.setGraphicsSettings(resolution,distance,enabled);resize();return
  }
  if(a==='shadows'){setShadows(Boolean(Number(v)));return}
  if(a==='resolution'){
    const scale=Number(v);
    autoResolution=scale===0;
    resolution=autoResolution?adaptiveResolution.reset(resolution):clamp(scale,.25,1.25);
    resize();return;
  }
  if(a==='distance'){distance=clamp(Number(v),140,800);needsDraw=true;return}
  if(a==='quit'){store();screen='main';unlock();audio.pause(true);ui.menu('main',!!readSave());snap=needsDraw=true;return}
  if(a==='buy'){playing();activities.buy(Number(v));return}
  if(a==='retry'){playing();activities.retry();return}
  if(a==='dismiss'){playing();activities.dismiss();return}
}
function key(code:string){
  if(screen==='phone'){
    if(code==='KeyU'||code==='KeyP'||code==='Escape')phone.close();
    return
  }
  if(code==='KeyU'){openPhone();return}
  if(code==='Escape'||code==='KeyP'){if(screen==='playing')pause();else if(screen==='map'||screen==='pause')playing();else if(screen==='modal'){if(modal==='raceResult')endRace();else if(modal==='outcome')continueOutcome();else{playing();activities.dismiss()}}return}
  if(code==='KeyM'&&hasSession&&(screen==='map'||screen==='playing')){if(screen==='map'){playing();return}screen='map';unlock();ui.map(true);audio.pause(true);return}
  if(screen!=='playing')return;
  if(fixedView){fixedView='';snap=true}
  if(raceReturn&&(code==='KeyE'||code==='KeyF'))return;
  if(code==='KeyE'){
    if(car){if(Math.abs(car.speed)>8){ui.toast('Slow down to step out');return}exitVehicle(car);return}
    const v=!activities.interior&&traffic.closest(player.x,player.z);if(v){ride(v);audio.unlock();ui.toast(v.kind==='Bike'?'Trail bike · W to pedal':`${v.kind} · C for driver view`)}
  }else if(code==='KeyF'){
    if(!activities.interact()&&canUseGear()&&!car){
      const person=nearbyContacts()[0];
      if(person){openPhone();phone.openContact(person.id)}
      else if(!activities.active)gear.interact(player)
    }
    uiTimer=1
  }
  else if(code==='KeyG'&&canUseGear()&&!car)gear.usePulse()
  else if(code==='Digit1'&&canUseGear())gear.useSupply('medkit')
  else if(code==='Digit2'&&canUseGear()&&car)gear.useSupply('repair')
  else if(code==='Space'&&!car)player.jump();
  else if(code==='KeyR'&&car&&car.kind!=='Bike'){audio.unlock();audio.cycle();ui.toast(audio.station);uiTimer=1}
  else if(code==='KeyC'&&car&&car.kind!=='Bike'){cockpit=!cockpit;viewYaw=car.yaw;snap=true}
}
function openPhone(){
  if(screen!=='playing'||raceReturn)return;
  if(wanted.stars||activities.interior){ui.toast('Find a safe spot outside before using the phone');return}
  if(car&&Math.abs(car.speed)>2.5){ui.toast('Pull over before using the phone');return}
  phone.open();
}
function canUseGear(){return !raceReturn&&!activities.interior&&!wanted.stars}
function nearbyContacts(){
  if(!canUseGear()||car)return [];
  return contactsAt.filter(c=>Math.hypot(c.x-player.x,c.z-player.z)<3.35);
}
function respawn(reason:'Busted'|'Wasted'){
  if(sessionOutcome)return;
  const busted=reason==='Busted',fee=busted?100:65;
  const interior=activities.interior;
  const location=interior==='museum'?'Crystal Bridges':interior==='garage'?'Motor Works':interior==='shop'?'Five & Dime':
    landmarks.reduce((best,p)=>Math.hypot(p.x-player.x,p.z-player.z)<Math.hypot(best.x-player.x,best.z-player.z)?p:best).name;
  const priorCash=cash;
  sessionOutcome=reason;outcomeContract=null;
  gear.abandonPractice();
  activities.fail(busted?'You were taken into custody.':'You lost all your health.');
  if(activities.interior)activities.leaveForRecovery();
  wanted.set(0);foot(busted?7:-103,busted?33:103,-Math.PI/2);cash=Math.max(0,cash-fee);player.health=100;
  modalOpen('outcome');ui.outcome(reason,location,busted?'Released at Bentonville Square':'Discharged from the clinic',priorCash-cash);
  store();
}
function continueOutcome(){
  if(modal!=='outcome')return;
  const contract=outcomeContract;sessionOutcome='';outcomeContract=null;
  if(contract){modalOpen('result');ui.result(contract.title,contract.body,false)}
  else playing();
}
function contact(v:Vehicle){
  for(let i=0;i<traffic.cars.length;i++){const o=traffic.cars[i];if(!o.active||o===v)continue;
    const dx=v.x-o.x,dz=v.z-o.z;if(Math.abs(dx)>4.7||Math.abs(dz)>4.7)continue;
    const sn=Math.sin(o.yaw),cs=Math.cos(o.yaw),lon=clamp(dx*sn+dz*cs,-1.19,1.19),ex=dx-sn*lon,ez=dz-cs*lon,len=Math.hypot(ex,ez),min=v.radius+o.radius;
    if(len>=min)continue;const nx=len>.01?ex/len:cs,nz=len>.01?ez/len:-sn;v.x+=nx*(min-len);v.z+=nz*(min-len);const imp=(o.vx-v.vx)*nx+(o.vz-v.vz)*nz;
    if(imp>0){v.crash(imp);v.vx+=nx*imp*.73;v.vz+=nz*imp*.73;o.speed*=.62;if(imp>4&&!o.police)wanted.crime();if(o.police)player.health-=Math.min(.7,imp*.035)}
  }
}
function pedestrianContact(v:Vehicle){
  if(Math.abs(v.speed)<=3.5)return;
  for(const p of peds.list){
    if(p.stun>0||!vehicleContains(v,p.x,p.z,.28))continue;
    p.stun=3;wanted.crime();
    if(physics.attached===v)physics.slow(.85);else{v.vx*=.85;v.vz*=.85;v.speed*=.85}
  }
}
function tick(dt:number){
  if(screen==='phone'){phone.update(dt,weather.hour);return}
  if(screen!=='playing')return;
  t+=dt;manual=Math.max(0,manual-dt);
  previousViewYaw=viewYaw;previousPitch=pitch;
  for(const v of traffic.cars)vehicleMotion.capture(v);
  for(const p of peds.list)pedMotion.capture(p);
  for(const u of wanted.units)pedMotion.capture(u.ped);
  if(input.dx||input.dy){viewYaw-=input.dx*.0026;pitch=clamp(pitch+input.dy*.00165,-.55,.77);input.dx=input.dy=0;manual=1.45}
  if(input.pad.lookX||input.pad.lookY){viewYaw-=input.pad.lookX*dt*1.9;pitch=clamp(pitch+input.pad.lookY*dt*.95,-.55,.77);manual=1.0}
  const interior=!!activities.interior;
  if(!interior&&!raceReturn){traffic.update(dt,player.x,player.z,t);peds.update(dt,player.x,player.z,t)}
  if(car){
    let wall=0;
    if(physics.attached===car){
      const hit=physics.step(dt,input.driving,weather.wet);wall=hit.wall;
      if(hit.impact?.other&&!raceReturn){
        const {other,velocityChange}=hit.impact;
        if(other.police)player.health-=Math.min(.7,velocityChange*.035);
        else if(velocityChange>4)wanted.crime();
      }
    }else{
      car.drive(dt,input,weather.wet);wall=car.collide(grid);contact(car);
      car.bodyHeight+=(city.walkableHeight(car.x,car.z)-car.bodyHeight)*-Math.expm1(-18*dt);
    }
    if(!raceReturn)pedestrianContact(car);
    const strength=Math.max(wall,car.impact);
    if(strength>3){
      const reason=wall>=strength?'wall':'traffic';
      padImpact={reason,strength,at:performance.now()};padImpactCount++;input.pad.impact(strength,reason);
    }
    car.x=clamp(car.x,-1980,1980);car.z=clamp(car.z,-1980,1980);if(car.impact>6){player.health=Math.max(0,player.health-(car.impact-5)*.55);car.impact=0}
    player.x=car.x;player.z=car.z;player.yaw=car.yaw;player.y=car.kind==='Bike'?.24:0;player.animate(dt,Math.min(3.5,Math.abs(car.speed)*.5));player.crouch=false;
    if(!manual&&(cockpit||Math.abs(car.speed)>.45))viewYaw+=angleDelta(viewYaw,car.yaw)*-Math.expm1(-dt*(cockpit?17:4.2));
    if(!raceReturn&&Math.abs(car.speed)>25&&car.kind!=='Bike'&&wanted.grace<=0){wanted.crime();wanted.grace=16}
  }else{
    player.walk(dt,input,viewYaw);
    const q=interior?activities.clampInterior(player.x,player.z):
      grid.moveCircle(player.previousX,player.previousZ,player.x,player.z,.31);
    player.x=q.x;player.z=q.z;
    if(!interior){
      let pushed=false;
      for(const v of traffic.cars){
        if(!v.active||!player.contactVehicle(v))continue;
        pushed=true;
        if(Math.abs(v.speed)>6){player.health=Math.max(0,player.health-Math.abs(v.speed)*.35);v.speed*=.65}
      }
      if(pushed){
        const clear=grid.resolve(player.x,player.z,.31);
        player.x=clear.x;player.z=clear.z;
      }
      player.x=clamp(player.x,-1980,1980);player.z=clamp(player.z,-1980,1980);
    }
    player.finishWalk(dt);
  }
  if(raceReturn){
    if(player.health<=0){races.abort(true);modalOpen('raceResult');ui.raceResult('Race ended','The exhibition vehicle was wrecked. Your field journal is unchanged.',false);return}
    if(car)races.tick(dt,car.x,car.z,car.speed,car.vx*Math.cos(car.yaw)-car.vz*Math.sin(car.yaw));
    audio.update(dt,Math.abs(car?.speed??0),!!car&&car.kind!=='Bike',0);return;
  }
  if(player.health<=0){respawn('Wasted');return}
  if(wanted.update(dt,player.x,player.z,player.yaw,car?.speed??player.speed,!!car,interior)){respawn('Busted');return}
  activities.update(dt);if(savedInterior!==activities.interior){snap=true;savedInterior=activities.interior}
  if(canUseGear()){
    phone.setNearby(nearbyContacts().map(c=>c.id));
    phone.update(dt,weather.hour);
    if(activities.active)gear.abandonPractice();
    gear.update(dt,player);
  }else gear.abandonPractice();
  weather.update(dt,player.x,player.z);audio.update(dt,Math.abs(car?.speed??0),!!car&&car.kind!=='Bike',wanted.stars,{intensity:wanted.nearestSiren});
  saveTimer+=dt;if(saveTimer>=60){store();saveTimer=0}
}
function cameraFrame(dt:number,alpha:number){
  if(snap){previousViewYaw=viewYaw;previousPitch=pitch}
  if(screen==='main'||fixedView==='square'||fixedView==='museum'){
    const v=views[fixedView==='museum'?'museum':'square'];
    followCamera.fixed(v.eye,v.look);
  }else if(fixedView==='chase'&&car){
    const cs=Math.cos(car.yaw),sn=Math.sin(car.yaw);
    followCamera.fixed([car.x+sn*8+cs*5,3.2,car.z+cs*8-sn*5],[car.x-sn*7,1,car.z-cs*7]);
  }else{
    if(car){
      const pose=vehicleMotion.sample(car,alpha);
      subject.x=pose.x;subject.y=pose.bodyHeight+(car.kind==='Bike'?.24:0);subject.z=pose.z;subject.yaw=pose.yaw;
      subject.speed=pose.speed;subject.pitch=pose.pitch;subject.roll=pose.roll;
      subject.crouch=0;subject.headBob=0;
    }else{
      const pose=player.renderPose(alpha);
      subject.x=pose.x;subject.y=pose.y;subject.z=pose.z;subject.yaw=pose.yaw;
      subject.crouch=pose.crouch;subject.headBob=pose.headBob;
    }
    const yaw=viewYaw+angleDelta(viewYaw,previousViewYaw)*(1-alpha);
    const elevation=previousPitch+(pitch-previousPitch)*alpha;
    const interior=!!activities.interior;
    followCamera.update(subject,yaw,elevation,car?.kind??'',cockpit,interior,snap,dt,
      interior?indoorCameraClip:outdoorCameraClip);
  }
  snap=false;
}
function refreshHud(){
  hud.x=player.x;hud.z=player.z;hud.yaw=viewYaw;hud.district=activities.interior||districtAt(player.x,player.z);hud.cash=cash;hud.health=Math.ceil(player.health);hud.stars=wanted.stars;hud.speed=Math.round(Math.abs(car?.speed??0)*2.23694);
  hud.capture=wanted.captureProgress;hud.captureLabel=wanted.phase==='boxed'?'Boxed in':wanted.phase==='closing'?'Officers closing in':wanted.phase==='slipping'?'Breaking away':'Arrest risk';
  hud.vehicle=car?.kind??'';hud.hour=weather.hour;hud.target=activities.target;hud.station=car&&car.kind!=='Bike'?(audio.muted?'Radio muted':audio.station):'';hud.track=audio.nowPlaying;
  hud.objective=activities.objective||'Explore Bentonville';const near=!car&&!activities.interior&&traffic.closest(player.x,player.z);
  const interact=input.pad.scheme==='controller'?'B':'F',enter=input.pad.scheme==='controller'?'LB':'E';
  hud.prompt=activities.prompt?`${interact} · ${activities.prompt}`:near?`${enter} · ${near.kind==='Bike'?'Mount bike':'Enter '+near.kind}`:car?.damage===100?`Engine stalled · ${enter} to exit`:wanted.arrest>1?'Move away · arrest imminent':'';
  if(canUseGear()&&!car&&!activities.prompt){
    const person=nearbyContacts()[0],cue=activities.active?'':gear.prompt(player);
    if(person)hud.prompt=`${interact} · Talk to ${person.name}`;
    else if(cue)hud.prompt=cue.replace(/^F · /,`${interact} · `);
    if(!activities.active&&gear.snapshot().practice.active)hud.objective=gear.practiceCue()||hud.objective;
    else if(!activities.active&&phone.storyObjective)hud.objective=phone.storyObjective;
  }
  if(raceReturn){hud.stars=0;hud.capture=0;hud.target=races.target;hud.objective=races.objective;hud.prompt='Exhibition · pause to leave'}
  const inventory=gear.countsView;
  ui.inventory(canUseGear()&&screen==='playing'&&gear.inventory.length>0,gear.inventoryCue(),inventory.medkit>0,inventory.repair>0&&!!car,inventory.pulse>0&&!car&&gear.snapshot().practice.active);
  ui.phoneAvailable(screen==='playing'&&!raceReturn,phone.unread,!!phone.state.incoming);
  ui.update(hud);
}
const renderScene=()=>renderer.render(scene,camera);
function draw(dt:number,interpolation:number){
  const safePhone=(screen==='phone'||screen==='playing')&&canUseGear()&&(!car||Math.abs(car.speed)<=2.5);
  phoneUI.el.inert=!safePhone;phoneUI.el.classList.toggle('phone-unavailable',!safePhone);
  if(!contractReplay&&(screen==='playing'||needsDraw)){
    needsDraw=false;
    renderTiming?.begin();
    const cameraCut=snap;
    const alpha=cameraCut||screen!=='playing'?1:interpolation;
    const renderTime=Math.max(0,t-STEP*(1-alpha));
    cameraFrame(dt,alpha);camera.updateMatrixWorld();
    const outdoor=!activities.interior||screen==='main';
    weather.prepareFrame(camera,quality,graphics.software,outdoor,STEP*(1-alpha));
    city.update(camera.position.x,camera.position.z,outdoor?distance:1,weather.night,weather.wet,renderTime,camera,weather.groundLight);
    storefronts.group.visible=outdoor;
    terryBlock.group.visible=outdoor;
    if(outdoor){
      storefronts.update(weather.night,weather.wet,camera);
      terryBlock.update(weather.night,weather.wet);
    }
    foliage(dt,quality);
    winter.update(dt,outdoor&&winterEnabled?weather.night:0,graphics.software?'performance':quality,camera);
    applyExposure(renderer,weather.hour,weather.wet);
    const reflectActors=puddles.update(weather.wet,camera,outdoor&&!graphics.software&&quality==='cinematic',cameraCut);
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    gear.root.visible=outdoor&&screen!=='main'&&!raceReturn&&
      gearBounds.center.distanceToSquared(camera.position)<gearDrawRange*gearDrawRange&&frustum.intersectsSphere(gearBounds);
    models.begin(reflectActors?undefined:camera.position);contactShadows.begin();
    if(outdoor){
      const detailRange=graphics.software?36:92;
      const view=camera.matrixWorldInverse.elements;
      // Roundoff in bevels stays below one resolution-scaled pixel at this depth.
      const bevelDepth=canvas.height*camera.projectionMatrix.elements[5]/30+3;
      for(const v of traffic.cars){
        if(!v.active)continue;
        const dx=v.x-camera.position.x,dz=v.z-camera.position.z,rangeSq=dx*dx+dz*dz;
        if(v!==car&&(rangeSq>150*150||!visible(v.x,v.z)))continue;
        const pose=vehicleMotion.sample(v,alpha),bike=v.kind==='Bike';
        const ground=city.walkableHeight(pose.x,pose.z),simplified=v!==car&&rangeSq>detailRange*detailRange;
        if(bike&&v!==car)pose.bodyHeight=ground;
        const depth=-(view[2]*pose.x+view[6]*(pose.bodyHeight+1)+view[10]*pose.z+view[14]);
        v.draw(models,renderTime,v===car&&cockpit,pose,simplified,graphics.software||v===car||depth<=bevelDepth);
        if(rangeSq<72*72)contactShadows.add(pose.x,ground,pose.z,pose.yaw,bike?.86:2.65,bike?2.35:5.05);
      }
      if(!raceReturn){
        for(const p of peds.list)if(visible(p.x,p.z))p.draw(models,pedMotion.sample(p,alpha));
        for(const u of wanted.units)if(visible(u.ped.x,u.ped.z))u.ped.draw(models,pedMotion.sample(u.ped,alpha));
        for(const person of contactsAt)if(visible(person.x,person.z)){
          person.ped.yaw=Math.atan2(player.x-person.x,player.z-person.z);
          person.ped.draw(models);
        }
      }
    }
    if(car?.kind==='Bike'){
      const pose=vehicleMotion.sample(car,alpha);
      riderRotation.set(pose.pitch,pose.yaw,pose.roll);
      riderOffset.set(0,player.y,0).applyEuler(riderRotation);
      riderPose.x=pose.x+riderOffset.x;riderPose.y=pose.bodyHeight+riderOffset.y;riderPose.z=pose.z+riderOffset.z;
      riderPose.yaw=pose.yaw;riderPose.pitch=pose.pitch;riderPose.roll=pose.roll;
      player.draw(models,alpha,riderPose);
    }else if(!car){
      const pose=player.renderPose(alpha);
      player.draw(models,alpha);
      if(screen!=='main'){
        const floor=city.walkableHeight(pose.x,pose.z);
        const spread=Math.max(0,pose.y-floor)*.36;
        contactShadows.add(pose.x,floor,pose.z,pose.yaw,.73+spread,.85+spread);
      }
    }
    contactShadows.finish();models.finish();
    const shadows=renderer.shadowMap;
    // Interiors sit outside the outdoor map and have no sun-shadow casters.
    if(shadows.enabled&&outdoor&&shadowRefresh.update(t,player.x,player.z,camera.matrixWorld.elements,quality,weather.wet,cameraCut)){
      shadows.needsUpdate=true;
    }
    if(renderTiming)renderTiming.render(renderScene,shadows.enabled&&shadows.needsUpdate);
    else renderScene();
    if(autoResolution&&screen==='playing'){
      const next=adaptiveResolution.update(dt,resolution);
      if(next!==resolution){resolution=next;resize()}
    }
  }
  uiTimer+=dt;if(uiTimer>=.10){uiTimer=0;refreshHud()}
}
const loop=new Loop(tick,draw,()=>input.update());
function debug(){return {screen,modal,frames:loop.frames,avgFrameMs:loop.average,simulationSeconds:t,x:player.x,z:player.z,yaw:player.yaw,viewYaw,inVehicle:!!car,vehicle:car?.kind??'',odometer:car?.odometer??0,speed:car?.speed??0,damage:car?.damage??0,cash,health:player.health,stars:wanted.stars,clearTime:wanted.clearTime,arrest:wanted.arrest,police:wanted.units.filter(u=>u.car.police&&u.car.active).length,policeUnits:wanted.units.filter(u=>u.ped.active||u.car.police&&u.car.active).map(u=>({x:u.foot?u.ped.x:u.car.x,z:u.foot?u.ped.z:u.car.z,foot:u.foot})),traffic:traffic.cars.filter(c=>c.active&&c.traffic).length,nearbyTraffic:traffic.cars.filter(c=>c.active&&c.traffic&&Math.hypot(c.x-player.x,c.z-player.z)<130).length,peds:peds.list.length,interior:activities.interior,objective:activities.objective,prompt:activities.prompt,target:activities.target,mission:activities.save(),hour:weather.hour,night:weather.night,wet:weather.wet,cockpit,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,autoResolution,resolution,shadows:renderer.shadowMap.enabled,width:canvas.width,height:canvas.height}}
function vantage(name:'square'|'museum'|'chase'){
  if(name==='chase'){foot(14,33,-Math.PI/2);const v=traffic.offer('Courier',14,33,-Math.PI/2);v.speed=8;v.vx=-8;ride(v);weather.hour=22.1;weather.update(0,v.x,v.z);wanted.set(2);wanted.update(1/60,v.x,v.z,v.yaw,v.speed,true,false)}
  else {wanted.set(0);const v=views[name];foot(v.eye[0],v.eye[2]);weather.hour=15.2;weather.update(0,player.x,player.z)}
  fixedView=name;snap=true;uiTimer=1;
}
function stress(){
  start(false,false);
  vantage('chase');
  fixedView='';
  weather.captureRain(player.x,player.z);
  traffic.cars[12].active=false;
  const near=graph.lanes.find(l=>l.from==='36:36'&&l.to==='-36:36');
  const far=graph.lanes.find(l=>l.from==='-36:36'&&l.to==='-119:36');
  if(!near||!far)throw new Error('Central Avenue stress-scene lanes missing');
  for(let i=0;i<6;i++){
    const lane=i<3?near:far;
    const distance=i<3?39+i*10:12+(i-3)*14;
    traffic.stage(i*2,lane,distance);
    traffic.stage(i*2+1,lane.reverse,lane.len-distance);
  }
}
function trafficAround(){
  const radius=30;
  return {
    vehicles:traffic.cars.filter(v=>v.active&&v!==car&&!v.police&&Math.hypot(v.x-player.x,v.z-player.z)<radius).map(v=>({x:v.x,z:v.z,vx:v.vx,vz:v.vz,yaw:v.yaw})),
    pedestrians:peds.list.filter(p=>p.stun<=0&&Math.hypot(p.x-player.x,p.z-player.z)<radius).map(p=>({x:p.x,z:p.z})),
  };
}
function fieldFixture(kind:'capture'|'health'){
  if(screen!=='playing'||raceReturn)return;
  foot(7,33,-Math.PI/2);
  if(kind==='health'){player.health=0;return}
  wanted.set(2);
  for(let i=0;i<2;i++){
    const unit=wanted.units[i];
    unit.foot=true;unit.ped.active=true;unit.ped.x=player.x+(i?1.6:-1.6);unit.ped.z=player.z;
  }
}
Object.assign(window,{__game:{debug:()=>({...debug(),quality,softwareRenderer:graphics.software,adapter:graphics.adapter,drawDistance:distance,renderTiming:renderTiming?.stats,...(renderTiming?{rainSegments:weather.rainSegments,puddles:puddles.stats}:{})}),trafficAround,...(inspect?{vantage,stress,clock:()=>t,auditTraffic:()=>auditTraffic(graph),auditOsm:verifyGraft,travel:foot,doors,save:store,reset:()=>start(false,false),setHour:(h:number)=>{weather.hour=h},race:()=>races.hud,suspension:()=>({vehicle:physics.kind,grounded:physics.grounded}),fieldFixture,phone:()=>phone.state,gear:()=>gear.snapshot(),lights:()=>({...winter.stats,visible:winter.group.visible})}: {})}});
if(parameters.has('padverify'))Object.assign(window,{__padProof:()=>({
  product:'bta-6ix',screen,vehicle:car?.kind??'',x:player.x,z:player.z,yaw:player.yaw,speed:car?.speed??0,
  input:{...input.driving,scheme:input.pad.scheme,profile:input.pad.name,lookX:input.pad.lookX,lookY:input.pad.lookY},
  camera:{x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:viewYaw},
  impact:padImpact,impactCount:padImpactCount,rumble:input.pad.rumble,
})});
window.addEventListener('pagehide',store);
physicsReady.then(ready=>{physics=ready;ui.completeStartup(true,!!readSave());loop.start()}).catch(error=>{
  ui.completeStartup(false,!!readSave());
  console.error('Could not initialize vehicle physics',error);
});
