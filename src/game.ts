import './core/shadowFilter';
import * as T from 'three';
import {Input} from './core/input';
import {Loop} from './core/loop';
import {FollowCamera,type CameraSubject} from './core/followCamera';
import {RenderMotion} from './core/renderMotion';
import {ContactShadows} from './core/contactShadows';
import {setCompressedTextures} from './core/compressedTextures';
import {AdaptiveResolution,displayDensity,characterBudget,getGraphicsProfile,graphicsDefaults,isGraphicsPreset,realismBudget,saveGraphicsPreset,vehicleBudget,type GraphicsPreset,type Quality,type RealismBudget} from './core/graphics';
import type {ContractKind,LocalProbeHook,RealismContext,SkinnedActorsHook,SolidSpec,VehicleBodiesHook,WaterDetailTarget,
  WorldContext,WorldModule,WorldModuleFactory,WorldModuleName,WorldStats} from './core/realismHooks';
import {RenderTiming} from './core/renderTiming';
import {ShadowRefresh} from './core/shadowRefresh';
import {attachStaticShadowBatches} from './core/staticShadowBatches';
import {CascadedSun,WorldPostFX} from './core/worldPostFX';
import {gradeFor} from './core/cinematicLook';
import {lookControls} from './core/lookControls';
import {setSunState} from './core/sunState';
import {SkyEnvironment,skyEnvironmentIntensity} from './core/skyEnvironment';
import {applyExposure,REFLECTION_EXCLUDED_LAYER,WetPuddles} from './core/remasterRendering';
import {angleDelta,clamp,STEP} from './core/time';
import {circleBox,SpatialHash} from './core/spatial';
import type {ScreenMode} from './core/events';
import {Player} from './entities/player';
import type {LeadAppearance} from './entities/leadAppearance';
import {Ped} from './entities/ped';
import {Models} from './entities/models';
import {Vehicle,bodyStyles,paints} from './entities/vehicle';
import {sweepPassiveVehicle} from './entities/passiveVehicleSweep';
import {RemasterVehiclePhysics} from './entities/remasterVehiclePhysics';
import {RoadGraph} from './world/roadGraph';
import {buildingNear,buildings,districtAt,landmarks,views,doors,tireRoadDistance,squareVehicleSurfaces} from './world/mapData';
import {verifyGraft} from './world/osmGraft';
import {City} from './world/city';
import {ReplicaWorld} from './world/replicaWorld';
import {ReplicaSafeAreas} from './world/replicaSafeAreas';
import {ReplicaParkedFleet,parkedAppearancePaint,parkedModelFor,parkedLockFor,type ParkedActor} from './world/replicaParked';
import {ReplicaApronParking} from './world/replicaApronParking';
import {setParkedArtTier} from './world/replicaParkedArtwork';
import {replicaContracts,replicaRace} from './world/replicaContracts';
import {REPLICA_CONTACT_POSES,REPLICA_DETOUR_MAP,REPLICA_REGIONAL_SITES,projectReplicaPoint} from './world/replicaAnchors';
import {REPLICA_STREET_JOBS} from './world/replicaStreetJobs';
import {ReplicaMapView} from './ui/replicaMapView';
import {ReplicaAircraftFleet,buildXnaApron,replicaAirfields,xnaApron} from './world/replicaAirfields';
import {ReplicaShuttleFleet,ReplicaTwoWheelFleet} from './world/replicaStreetMobility';
import {buildReplicaAirfieldDetail} from './world/replicaAirfieldDetail';
import {AircraftCollision,VehicleFlight,VEHICLE_FLIGHT_HINT,type FlightWorld} from './systems/vehicleFlight';
import {ReplicaInteriors} from './world/replicaInteriors';
import {replicaWaterBody as sampleReplicaWater} from './world/replicaWater';
import {REPLICA_ONLINE_MAP} from './online/mapIdentity';
import {originalMapUrl} from './worldChoice';
import {WorldMotion} from './world/worldMotion';
import {findClearPose,measureCamera,cameraOk,clearChaseYaw,savedCameraFloor,SAVE_CAMERA_SEARCH,type ClearPose} from './world/spawnClearance';
import {isRoom} from './world/interiors';
import {WorldOcclusion,opaqueBuildingBoxes} from './world/worldOcclusion';
import {drawSwimmer} from './world/swimmerPose';
import {waterGeometry,waterMeshOrigin} from './world/waterSurfaces';
import {waterBodies,waterBodyAt,waterBottom} from './systems/waterBodies';
import {addStorefronts} from './world/remasterStorefronts';
import {addTerryBlock,isTerryBlockFacade} from './world/terryBlock';
import {installOzarkFoliage} from './world/remasterFoliage';
import {installRoadLights} from './world/roadLights';
import {VehicleBeams} from './world/vehicleBeams';
import {installSquareWinterLights} from './world/squareWinterLights';
import {Weather} from './systems/weather';
import {AudioSystem} from './systems/audio';
import {Traffic, streetBikeLocation, streetScooterLocation,trafficOccupants,type StreetTakePlan,type StreetTakePoint} from './systems/traffic';
import {VehicleTheftSequence,theftAlarm,theftMinimumStars,type BreakInMethod,type TheftPhase} from './systems/vehicleTheft';
import {TheftWindowShards} from './world/theftWindowShards';
import {auditTraffic} from './systems/trafficAudit';
import {Peds} from './systems/peds';
import {ImpactCues} from './systems/impactCues';
import {VehicleEffects} from './systems/vehicleEffects';
import {Wanted} from './systems/wanted';
import {PursuitOffenses,type PursuitOffense} from './systems/pursuitOffenses';
import {PursuitReports,type PursuitPoint} from './systems/pursuitReports';
import {PursuitScanner} from './systems/pursuitScanner';
import {ORIGINAL_PURSUIT_EXTENT,REPLICA_PURSUIT_EXTENT,setPursuitExtent} from './systems/pursuitExtent';
import {RecordedVoices} from './systems/recordedVoice';
import {VOICE_FILES} from './systems/voiceManifest';
import {defaultPursuitDifficulty,pursuitDifficulties,pursuitDifficultyKey,pursuitTuning,type PursuitDifficulty} from './systems/pursuitConfig';
import {pursuitRoadObservation} from './world/pursuitRoadRules';
import {PursuitRoutes} from './world/pursuitRoutes';
import {Activities,missionPins,type ActivityAPI} from './systems/missions';
import {Races,raceModes,type RaceMode} from './systems/remasterRaces';
import {Phone,phoneSaveKey} from './systems/phone';
import {RegionalStory,regionalSequels,type BondAction,type BondContact} from './systems/regionalStory';
const bondActions:BondAction[]=['text','call','hangout','gym','drive'];
import {RegionalRecreation,type RecreationVenue} from './systems/regionalRecreation';
import {RegionalFleet,reconcileCargo,fleetRequests,type FleetModel} from './systems/regionalFleet';
import {REPLICA_FLEET_LOCATIONS} from './world/replicaFleet';
import {RegionalPlanning,planSymbols,type PlanningResult,type PlanSymbol} from './systems/regionalPlanning';
import {replicaPlanningSites} from './world/replicaPlanning';
import {RegionalReactions,roadIncidentRoute,type ReactionActor,type ReactionObserver,type ReactionIncident,type TalkAction} from './systems/regionalReactions';
import {RegionalTraining} from './systems/regionalTraining';
import {RegionalTrainingView} from './world/regionalTrainingView';
import {PATROL_BEAM_RADIUS,RegionalPatrol,type PatrolEnvironment} from './systems/regionalPatrol';
import {RegionalPatrolView} from './world/regionalPatrolView';
import {RegionalWater,type WaterMode} from './systems/regionalWater';
import {RegionalWaterView} from './world/regionalWaterView';
import {RegionalAir,type AirMode} from './systems/regionalAir';
import type {AirPose,AirStage} from './systems/regionalAir';
import {RegionalAirView} from './world/regionalAirView';
import {ArcadeGear,gearCatalog,gearSaveKey,type GearKind} from './systems/arcadeGear';
import {REPLICA_GEAR_SITE,REPLICA_TRAINING_SITE} from './world/replicaPractice';
import {Encounters,outfitter,shopCatalog,shopItems,type KitItem,type ShopItem} from './systems/encounters';
import {PhoneUI,type FieldPhoneApp} from './ui/phone';
import {RegionalRecreationPanel} from './ui/regionalRecreation';
import {isRegionalVenue,regionalVenues,type RegionalVenue} from './world/regionalVenues';
import {RegionalLife,transitClock,type TransitRide} from './world/regionalLife';
import {replicaAirClub,replicaLakeLaunch} from './world/replicaOutdoors';
import {RegionalCrowds} from './world/regionalCrowds';
import {ReplicaPedestrianSurface} from './world/replicaPedestrianSurface';
import {nearestStreetProp, streetProps, StreetMischiefView, type StreetProp} from './world/streetMischiefView';
import {StreetJobMarker} from './world/streetJobMarker';
import {buildArcadeAirfieldLandscape,type AerialView} from './world/replicaAerial';
import {ReplicaStreetNetwork,replicaStreetSaveIds} from './world/replicaStreetNetwork';
import {StreetActivity, streetActivityAllowed, streetInteractionClear} from './systems/streetActivity';
import {StreetJobs, streetJobs as streetJobCatalog, type StreetJobChange} from './systems/streetJobs';
import {streetControlKeys} from './core/gamepad';
import {readSave as readMapSave,saveGame as writeMapSave,type SaveData} from './systems/save';
import {UI,type HudState} from './ui';
import {readVehicleTelemetry} from './ui/vehicleTelemetry';
import {CoopHeist} from './systems/coop';
import {SafeZones,LandmarkActivities,outdoorStation,campusForVenue,STAND_DOWN} from './systems/landmarks';
import {WORLD_WEST,WORLD_EDGE,campusAt,type StationId,type OutdoorId} from './world/campuses';
import {onlineConfigured,joinCodeFromLocation} from './online/config';
import type {GameBridge,OnlineRuntime,TheftTarget} from './online/bridge';
import type {DetourRuntime} from './systems/detour/runtime';
import type {DetourGame} from './systems/detour/bridge';
import type {DetourActor} from './systems/detour/types';
import type {DetourStoryId} from './systems/detour/storyCatalog';

const canvas=document.querySelector<HTMLCanvasElement>('#world')!;
const scene=new T.Scene(),camera=new T.PerspectiveCamera(59,1,.07,2400);
// The identity scene must not force every static descendant to recompute
// its world matrix on every camera, shadow and reflection pass.
scene.matrixAutoUpdate=false;
camera.layers.enable(REFLECTION_EXCLUDED_LAYER);
const renderer=new T.WebGLRenderer({canvas,antialias:false,alpha:false,powerPreference:'high-performance'});
const graphics=graphicsDefaults(renderer.getContext());
// Round seven: High/Ultra may load .ktx2 file textures; decided before the world builds its foliage.
setCompressedTextures(renderer,realismBudget(graphics.preset,graphics.software,graphics.legacyQuery),import.meta.env.BASE_URL);
const parameters=new URLSearchParams(location.search);
const replicaMode=window.__btaWorld?window.__btaWorld.map==='replica':parameters.get('map')?.toLowerCase()==='replica';
// True when the replica was picked by the default-world rule (not by the URL): a load failure then falls back to the original map.
const autoReplica=replicaMode&&window.__btaWorld?.explicit===false;
const fallBackToOriginal=()=>{try{location.replace(originalMapUrl(location.href))}catch{}};
setPursuitExtent(replicaMode?REPLICA_PURSUIT_EXTENT:ORIGINAL_PURSUIT_EXTENT);
const readSave=()=>readMapSave(replicaMode?REPLICA_ONLINE_MAP:undefined);
const saveGame=(save:SaveData)=>writeMapSave(save,replicaMode?REPLICA_ONLINE_MAP:undefined);
const contractReplay=parameters.has('contractReplay');
const inspect=parameters.has('verify')&&!contractReplay;
const storyPresentation=!parameters.has('verify')||parameters.has('storyStart');
const storyReducedMotion=matchMedia('(prefers-reduced-motion: reduce)');
const storyVoiceKey='bta6ix.detour-voice';
let storyVoiceEnabled=true;
try{storyVoiceEnabled=localStorage.getItem(storyVoiceKey)!=='off'}catch{}
const renderTiming=inspect||parameters.has('profile')?new RenderTiming(renderer.getContext(),!graphics.software):null;
const adaptiveResolution=new AdaptiveResolution(graphics.software ? .25 : .60,graphics.software ? .55 : 1.25);
const softShadows=!graphics.software&&!graphics.legacyQuery&&(graphics.preset==='high'||graphics.preset==='ultra');
renderer.shadowMap.type=softShadows?T.PCFSoftShadowMap:T.PCFShadowMap;
const initialReplicaSun=replicaMode&&graphics.software&&!graphics.legacyQuery&&
  (graphics.preset==='high'||graphics.preset==='ultra');
renderer.shadowMap.enabled=!!graphics.shadows||initialReplicaSun;
renderer.shadowMap.autoUpdate=false;
renderer.shadowMap.needsUpdate=renderer.shadowMap.enabled;
const weather=new Weather(scene,REFLECTION_EXCLUDED_LAYER,graphics.software,replicaMode);
const motionBlurOff=new URLSearchParams(location.search).get('motionblur')==='0',blurSubject=new T.Vector3();
const worldPostFX=new WorldPostFX(renderer),cascadeSun=new CascadedSun(renderer,scene,camera,weather.directionalSun);
const skyLight=graphics.software||graphics.legacyQuery?null:new SkyEnvironment(renderer,scene,weather.skyMesh);
let replicaSkyLight:SkyEnvironment|undefined;
// The sky probe's street horizon (Medium+) only where buildings stand within ~40 m; it stays until none is within ~70 m.
let streetHorizon=true;
const streetAround=(x:number,z:number)=>streetHorizon=buildingNear(x,z,streetHorizon?140:80);
const replica=replicaMode?new ReplicaWorld(scene,graphics.software,!graphics.legacyQuery&&(graphics.preset==='high'||graphics.preset==='ultra'),REFLECTION_EXCLUDED_LAYER,graphics.software&&graphics.preset==='low'):null;
const replicaRooms=replica?new ReplicaInteriors(scene):null;
if(replica){
  replica.addGroundPatch(xnaApron.bounds,xnaApron.surfaceY);
  replica.root.add(buildXnaApron(),
    buildReplicaAirfieldDetail(replica.solidWorld,xnaApron.x,xnaApron.surfaceY,xnaApron.z,true));
}
let replicaSafe:ReplicaSafeAreas|null=null;
const sessionCampusAt=(x:number,z:number)=>replicaSafe?replicaSafe.campusAt(x,z):campusAt(x,z);
const city=replica??new City(scene,graphics.software),grid=new SpatialHash(city.obstacles);
const graph=new RoadGraph(replica?{replica:true}:undefined),traffic=new Traffic(graph),peds=new Peds(graph),wanted=new Wanted(traffic.cars,grid);
const replicaAircraft=replica?new ReplicaAircraftFleet(traffic.cars):null;
const replicaParked=replica?new ReplicaParkedFleet(traffic):null;
let replicaApronParking:ReplicaApronParking|undefined;
const replicaShuttles=replica?new ReplicaShuttleFleet():null;
const replicaWheels=replica?new ReplicaTwoWheelFleet():null;
const replicaWheelWorld={
  collisionReady:(x:number,z:number)=>replica?.collisionReady(x,z)??false,
  groundAt:(x:number,z:number)=>replica?.groundAt(x,z),
  waterAt:(x:number,z:number)=>replica?.stream?.waterAt(x,z)?.surface,
  canPark:(kind:string,x:number,y:number,z:number,yaw:number)=>worldMotion.canPark(kind,x,y,z,yaw),
};
if(replicaShuttles&&replicaWheels){
  traffic.cars.push(...replicaShuttles.vehicles,...replicaWheels.vehicles);
  for(const vehicle of [...replicaShuttles.vehicles,...replicaWheels.vehicles])traffic.registerReplicaParked(vehicle);
}
const rawSpawnPose=()=>replica?.spawn?{x:replica.spawn.at[0],z:replica.spawn.at[1],yaw:replica.spawn.yaw,y:replica.spawn.y}:{x:7,z:33,yaw:-Math.PI/2,y:0};
/** The replica spawn after the camera clearance search (see world/spawnClearance.ts); set once the spawn tile is warm. */
let clearSpawn:{x:number;z:number;yaw:number;y:number}|null=null;
const spawnPose=()=>clearSpawn??rawSpawnPose();
const insideRoom=()=>!!(activities.interior||replicaRooms?.active);
function replicaDoor(){
  if(!replica?.stream||insideRoom()||car||activities.active)return;
  const y=city.walkableHeight(player.x,player.z,footCeiling);
  const door=replica.stream.nearbyDoor([player.x,y,player.z],2.65);
  if(!door)return;
  const [x,h,z]=door.point,[nx,nz]=door.normal;
  return worldMotion.sightBlocked(player.x,y+1,player.z,x+nx*.35,h+1,z+nz*.35)?undefined:door;
}
function interactReplicaDoor(){
  if(!replica||!replicaRooms||car)return false;
  if(replicaRooms.active){
    const result=replicaRooms.interact(player.x,player.z);
    if(result?.kind==='room'){
      foot(result.pose.x,result.pose.z,result.pose.yaw);uiTimer=1;return true;
    }
    const outside=replicaRooms.outside;
    if(result?.kind==='exit'&&outside){
      if(roomExitPending)return true;
      roomExitPending=true;
      void replica.warm(outside.x,outside.z).then(ready=>{
        if(!ready||!safeOutdoorReplica(outside.x,outside.z)){ui.toast('The entrance is temporarily unavailable');return;}
        replicaRooms.close();
        foot(outside.x,outside.z,outside.yaw);store();uiTimer=1;
      }).finally(()=>{roomExitPending=false});
    }
    return true;
  }
  const door=replicaDoor();
  if(!door)return false;
  const pose=replicaRooms.open(door,{x:player.x,z:player.z,yaw:player.yaw});
  foot(pose.x,pose.z,pose.yaw);uiTimer=1;store();return true;
}
let roomExitPending=false;
city.surfaceQuality(!graphics.legacyQuery&&(graphics.preset==='high'||graphics.preset==='ultra'));
const recordedVoices=new RecordedVoices({files:VOICE_FILES,base:`${import.meta.env.BASE_URL}voices/`,
  prefetch:!(navigator as Navigator&{connection?:{saveData?:boolean}}).connection?.saveData});
const pursuitOffenses=new PursuitOffenses(),pursuitReports=new PursuitReports(),pursuitScanner=new PursuitScanner({recorded:recordedVoices});
let pursuitDifficulty=defaultPursuitDifficulty as PursuitDifficulty,pursuitSampleTime=0,paintBaySeen=false,insidePaintBay=false,pitAt=-Infinity;
let scannerCaption='',scannerTime=0,escapeNotice=0;
let hornQueued=false,ambientSees=false,pullOverUntil=0;
let abandonedSuspect:Vehicle|null=null;
try{
  const setting=localStorage.getItem(pursuitDifficultyKey);
  if(setting&&Object.hasOwn(pursuitDifficulties,setting))pursuitDifficulty=setting as PursuitDifficulty;
}catch{}
wanted.setDifficulty(pursuitDifficulty);
const street=new StreetActivity(),streetJobs=new StreetJobs(replica?REPLICA_STREET_JOBS:undefined);
const mappedStreetProps:readonly StreetProp[]=replica?[
  {id:'replica-glow',kind:'blaster',name:'Prism Wave blaster',x:844.5,z:-619.4,yaw:0},
  {id:'replica-mail',kind:'mailbox',name:'Juniper post box',x:870.34,z:-619.07,yaw:0},
  {id:'replica-paper',kind:'shop',name:'Thimblefern Paper Cart',x:894.67,z:-619.42,yaw:0,item:'Folded field notebook',value:4},
  {id:'replica-bench',kind:'bench',name:'Cedar street bench',x:917,z:-618.6,yaw:0},
  {id:'replica-bin',kind:'bin',name:'Cedar litter bin',x:935.83,z:-617.64,yaw:0},
]:streetProps;
let streetView:StreetMischiefView|ReplicaStreetNetwork=replica?null!:new StreetMischiefView(scene,(x,z)=>city.walkableHeight(x,z),mappedStreetProps);
let walkSurface:ReplicaPedestrianSurface|undefined;
const detailPavement=replica?(x:number,z:number,ground:number)=>{
  if(legacyGraphicsQuery||graphicsPreset!=='high'&&graphicsPreset!=='ultra')return;
  walkSurface??=new ReplicaPedestrianSurface();
  return walkSurface.height(replica.stream,streetView instanceof ReplicaStreetNetwork?streetView.sidewalkAprons:undefined,x,z,ground);
}:undefined;
const streetMarker=new StreetJobMarker(scene,(x,z)=>city.walkableHeight(x,z));
const streetPropIds=replica?replicaStreetSaveIds(mappedStreetProps):new Set(mappedStreetProps.map(prop=>prop.id));
if(!graphics.software)attachStaticShadowBatches(renderer,scene,camera,visit=>city.forShadowPool(visit));
for(const body of replica?[]:Object.values(waterBodies)){
  const bed=waterGeometry(body,true,graphics.software);
  const origin=waterMeshOrigin(body);
  city.solidWorld.terrainGeometry(bed,new T.Matrix4().makeTranslation(origin.x,0,origin.z),true,false);
  bed.dispose();
}
const physicsReady=RemasterVehiclePhysics.boot({
  obstacles:city.physicsObstacles,solidWorld:city.solidWorld,includeFlatGround:false,traffic:traffic.cars,raisedSurfaces:replica?[]:squareVehicleSurfaces,
  ...replica?.physicsOptions(),
  surfaceGrip:replica?undefined:(x,z)=>1-.24*clamp((tireRoadDistance(x,z)-.35)/2,0,1),
});
let physics:RemasterVehiclePhysics;
let worldMotion!:WorldMotion;
const replicaFlight=replica?new VehicleFlight():null;
let flightWorld:FlightWorld|null=null;
let standWorld:FlightWorld|null=null;
let lastFlightGround:{x:number;z:number;yaw:number}|null=null;
const storefronts=replica?null:addStorefronts(scene,{software:graphics.software,include:b=>Math.abs(b.x)<170&&Math.abs(b.z)<175&&!isTerryBlockFacade(b)});
const terryBlock=replica?null:addTerryBlock(scene,graphics.software);
const foliage=replica?null:installOzarkFoliage(scene,graphics.software);
const roadLights=replica||graphics.software?undefined:installRoadLights(scene,(x,z)=>city.walkableHeight(x,z,.4),REFLECTION_EXCLUDED_LAYER);
const vehicleBeams=graphics.software?undefined:new VehicleBeams(scene,REFLECTION_EXCLUDED_LAYER,
  (x,z,ceiling)=>city.walkableHeight(x,z,ceiling),
  (x,y,z,toX,toY,toZ)=>worldMotion.cameraFraction(x,y,z,toX,toY,toZ));
const beamPose={x:0,y:0,z:0,yaw:0,kind:''};
const winter=replica?null:installSquareWinterLights(scene);
const puddles=new WetPuddles(scene,replica?[]:[{x:-19,z:34.9,w:2.3,d:13.4,yaw:Math.PI/2},{x:14,z:37.9,w:2.2,d:11.1,yaw:Math.PI/2},{x:-37,z:-12,w:1.8,d:9.3}]);
weather.softwareReplicaShadows(initialReplicaSun);
weather.shadows(renderer.shadowMap.enabled);city.shadows(renderer.shadowMap.enabled);
const models=new Models(scene,graphics.software,replicaMode),player=new Player(),audio=new AudioSystem();
let footCeiling=Infinity;
player.setGroundSampler((x,z)=>replicaRooms?.active?replicaRooms.groundAt(x,z):city.walkableHeight(x,z,footCeiling));
const phone=new Phone(replica?{saveKey:`${phoneSaveKey}.${REPLICA_ONLINE_MAP}`}:undefined);
const regionalStory=new RegionalStory(replica?REPLICA_REGIONAL_SITES:undefined);
const regionalLife=new RegionalLife(scene,replica?{
  navigation:()=>replica.stream?.tiles.get('0_-1')?.data,
  ground:(x,z)=>replica.groundAt(x,z),
  water:(x,z)=>replica.stream?.waterAt(x,z)?.surface,
}:undefined);
const coopHeist=new CoopHeist({enabled:new URLSearchParams(location.search).has('coop')}),planning=new RegionalPlanning(replica?replicaPlanningSites:undefined),reactions=new RegionalReactions();
const trainingView=new RegionalTrainingView(scene,(x,z)=>city.walkableHeight(x,z));
const patrol=new RegionalPatrol(),patrolView=new RegionalPatrolView(scene,(x,z)=>city.walkableHeight(x,z));
const water=new RegionalWater(replica?replicaWaterBody:undefined),waterView=new RegionalWaterView(scene);
const air=new RegionalAir(replica?replicaAirClub:undefined),airView=new RegionalAirView(scene,air.site);
const crowds=new RegionalCrowds((x,z)=>city.walkableHeight(x,z),!!replica,replica?{
  tiles:()=>replica.stream?.tiles.values(),
  dryGround:(x,z)=>{
    const floor=replica.groundAt(x,z),water=replica.stream?.waterAt(x,z);
    return floor!==undefined&&(!water||water.surface+.12<=floor)&&worldMotion?.canStand(x,floor,z)?floor:undefined;
  },
  pavement:detailPavement,
}:undefined);
const contactsAt=[
  {id:'maren',name:'Maren Voss',x:4,z:27,variant:0},
  {id:'tobias',name:'Tobias Rell',x:73,z:81,variant:2},
  {id:'june',name:'June Calloway',x:418,z:-641,variant:4},
  {id:'rae',name:'Rae Mercer',x:151,z:176,variant:6},
].map(c=>{const pose=replica?{...c,...(REPLICA_CONTACT_POSES[c.id]??projectReplicaPoint(c))}:c;return {...pose,ped:Object.assign(new Ped(c.variant),{x:pose.x,z:pose.z})}});
let screen:ScreenMode='main',car:Vehicle|null=null,cash=225,t=0,uiTimer=0,saveTimer=0,viewYaw=-Math.PI/2,pitch=.19,cockpit=false;
let pendingStreetSeat:{vehicle:Vehicle;at:number;value:number}|null=null;
type ReplicaTheft = {
  sequence:VehicleTheftSequence;plan:StreetTakePlan;target:TheftTarget;
  parked?:ParkedActor;remote:boolean;routeIndex:number;claimed:boolean;
  vehicle?:Vehicle;value:number;driverEjected:boolean;alarm:boolean;
};
let vehicleTheft:ReplicaTheft|null=null;
let lastVehicleTheft:{id:number;parkingId?:number;driverEjected:boolean;paint:number;kind:string;method:BreakInMethod|null;alarm:boolean;source:string;side:number;startSpeed:number}|null=null;
const theftPhases:{phase:TheftPhase;at:number;x:number;z:number}[]=[];
let theftShards:TheftWindowShards|undefined,alarmPulseAt=-Infinity;
const ownedAircraft=new Set<number>(),ownedTransit=new Set<number>();
const remoteAircraft=new Set<number>(),remoteTransit=new Set<number>();
let distance=graphics.distance,resolution=graphics.resolution||1,modal='',hasSession=false,snap=true,manual=0,fixedView:''|'square'|'museum'|'chase'='',savedInterior='';
type LandmarkReview={eye:[number,number,number];aim:[number,number,number];hour:number};
let landmarkReview:LandmarkReview|null=null;
let replicaHorizon:AerialView|undefined;
let xnaBackdrop:T.Group|undefined;
const replicaViewDirection=new T.Vector3();
let quality:Quality=graphics.quality;
let graphicsPreset:GraphicsPreset=graphics.preset;
let legacyGraphicsQuery=graphics.legacyQuery;
let busRide:{ride:TransitRide;x:number;z:number;yaw:number}|null=null;
let sharedDrive=0;
let alternateJacket=false,soloCrew=false,gearVisible=false,regionalPursuit=false;
let fieldPhoto='',captureFieldPhoto=false;
/** Online play: null until the player opens the online menu (and only when a server is configured). */
let online:OnlineRuntime|null=null,onlineLoading=false;
let onlineAvatarLook:LeadAppearance|null=null;
let onlinePaint:number|null=null,onlineDecal=0;
let detour:DetourRuntime|null=null,detourLoading:Promise<DetourRuntime>|null=null;
let detourRaw:unknown;
let startingDetour=false;
let detourLaunch=0;
let resumeDetourWhenClear=false;
let winterEnabled=true;
try{winterEnabled=localStorage.getItem('ozark-after-hours.winter-lights')!=='off'}catch{}
let autoResolution=false;
try{weather.setRegionalWeather(localStorage.getItem('bta6ix.regional-weather')==='on')}catch{}
const shadowRefresh=new ShadowRefresh();
let padImpact:{reason:'wall'|'traffic';strength:number;at:number}|null=null,padImpactCount=0;
let collisionFixture=false;
let streetFixtureDriver:Vehicle|null=null;
const collisionTrace:ReturnType<typeof collisionSample>[]=[];
let needsDraw=true;
let sessionOutcome:''|'Busted'|'Wasted'='';
let outcomeContract:{title:string;body:string}|null=null;
const followCamera=new FollowCamera(camera);
const vehicleMotion=new RenderMotion<Vehicle>();
let cameraMotionAlpha=1;
const cameraVehiclePose=(v:Vehicle)=>vehicleMotion.sample(v,cameraMotionAlpha);
const pedMotion=new RenderMotion<Ped>();
const subject:CameraSubject={x:0,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,crouch:0,headBob:0};
const riderPose={x:0,y:0,z:0,yaw:0,pitch:0,roll:0};
const riderOffset=new T.Vector3(),riderRotation=new T.Euler(0,0,0,'YXZ');
const bodyContact={x:0,z:0,hit:false,nx:0,nz:0};
let previousViewYaw=viewYaw,previousPitch=pitch;
const outdoorCameraClip=(x:number,z:number,endX:number,endZ:number,y:number,endY:number)=>{
  const cityHit=worldMotion.cameraFraction(x,y,z,endX,endY,endZ,traffic.cars,car,cameraVehiclePose);
  const storyHit=detour?.lead?detour.barriers.castCircle(x,z,endX,endZ,.19):1;
  return Math.min(cityHit,Math.max(0,storyHit-.018));
};
const indoorCameraClip=(x:number,z:number,endX:number,endZ:number,y:number,endY:number)=>replicaRooms?.active
  ?replicaRooms.cameraFraction(x,y,z,endX,endY,endZ):activities.clipInteriorCamera(x,z,endX,endZ);
const keepSwimCollider:NonNullable<Parameters<WorldMotion['swimFraction']>[7]>=collider=>!replica?.stream?.supportsTerrain(collider);
const swimCameraClip=(x:number,y:number,z:number,endX:number,endY:number,endZ:number)=>Math.min(
  worldMotion.cameraFraction(x,y,z,endX,endY,endZ,traffic.cars,car,cameraVehiclePose,
    replica&&water.submerged&&replica.stream?.waterAt(endX,endZ)?keepSwimCollider:undefined),
  replicaRooms?.active?replicaRooms.cameraFraction(x,y,z,endX,endY,endZ):activities.clipSwimCamera(x,z,endX,endZ),
);
const swimCollision=(x:number,y:number,z:number,endX:number,endY:number,endZ:number)=>replicaRooms?.active
  ?replicaRooms.swimFraction(x,y,z,endX,endY,endZ)
  :worldMotion.swimFraction(x,y,z,endX,endY,endZ,traffic.cars,replica?keepSwimCollider:undefined);
const flightCollision=(from:Readonly<AirPose>,to:Readonly<AirPose>,stage:AirStage)=>
  worldMotion.flightContact(from,to,stage,physics.supportsSceneQuery);
const frustum=new T.Frustum(), viewProjection=new T.Matrix4(), sphere=new T.Sphere(new T.Vector3(),3);
const aircraftViewSphere=new T.Sphere(new T.Vector3(),6.2);
const occlusion=new WorldOcclusion(opaqueBuildingBoxes(buildings,[...Object.values(doors),...Object.values(regionalVenues).map(venue=>venue.door)]));
const occlusionDirection=new T.Vector3();
function visible(x:number,z:number,y?:number){sphere.center.set(x,y??(replica?replica.walkableHeight(x,z)+1:1),z);return frustum.intersectsSphere(sphere)}
function foot(x:number,z:number,yaw=player.yaw,ceiling=Infinity){
  busRide=null;
  pendingStreetSeat=null;
  cancelVehicleTheft();
  replicaApronParking?.focus(x,z);
  const parkedHeight=car?.bodyHeight;
  physics.detach();
  replicaFlight?.reset();lastFlightGround=null;
  if(car){
    if(wanted.pursuit&&!wanted.pursuit.visible)abandonedSuspect=car;
    const height=parkedHeight??car.bodyHeight;
    car.occupied=false;car.speed=car.vx=car.vz=0;car.paintOverride=null;car.decal=0;car.resetRideMotion();
    if(replica)car.bodyHeight=replica.groundAt(car.x,car.z,height+.5)??height;
    car=null;
  }
  audio.vehicle(false);
  footCeiling=replica&&!insideRoom()&&!Number.isFinite(ceiling)?(replica.groundAt(x,z)??spawnPose().y)+.12:ceiling;
  player.x=x;player.z=z;player.y=0;player.yaw=yaw;player.rider=false;
  player.clearLocomotion();
  viewYaw=yaw;cockpit=false;snap=true;
}
function refreshVehicleStyle(){
  if(!car)return;
  const useStyle=!detour?.lead&&!raceReturn&&!(replica&&car.takenFromStreet);
  car.paintOverride=useStyle?onlinePaint:null;
  car.decal=useStyle?onlineDecal:0;
}
function ride(v:Vehicle,restored=false){
  if(replica&&!replica.collisionReady(v.x,v.z)){ui.toast('Wait for the street to load before boarding');return;}
  physics.detach();
  if(car){car.occupied=false;car.paintOverride=null;car.decal=0}
  const parkedHeight=v.bodyHeight;
  car=v;v.occupied=true;v.traffic=false;v.resetRideMotion();refreshVehicleStyle();
  if(replica)v.bodyHeight=v.kind==='Plane'&&parkedHeight!==0?parkedHeight:replica.groundAt(v.x,v.z,parkedHeight+1.5)??replica.walkableHeight(v.x,v.z);
  if(abandonedSuspect&&abandonedSuspect!==v&&wanted.pursuit&&!wanted.witnesses(v.x,v.z,true))wanted.hideIdentity();
  abandonedSuspect=null;
  if(v.kind!=='Plane')physics.mount(v);
  if(replica)lastFlightGround={x:v.x,z:v.z,yaw:v.yaw};
  if(v.kind==='Bike')v.bodyHeight=city.walkableHeight(v.x,v.z);
  player.x=v.x;player.z=v.z;player.y=v.kind==='Bike'?.24:0;player.yaw=v.yaw;
  player.rider=v.kind==='Bike';
  if(player.rider)cockpit=false;
  player.clearLocomotion();
  audio.vehicle(v.kind!=='Bike');
  if(!raceReturn)fleet.mount(v,restored);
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
  if(replicaFlight?.isAirborne(v)){ui.toast('Land before stepping out');return;}
  const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw),side=v.kind==='Plane'?2.7:v.kind==='Bike'?1.2:2.1;
  const support=city.walkableHeight(v.x,v.z,v.bodyHeight+.45);
  if(v.bodyHeight-support>.9&&v.damage<100){ui.toast('Wait for the vehicle to settle');return}
  const dismount=(x:number,z:number)=>{
    const destination=city.walkableHeight(x,z,support+.38);
    if(!worldMotion.canStand(x,destination,z)||detour?.blocks(v.x,v.z,x,z,.31))return false;
    const step=worldMotion.moveActor(v.x,support,v.z,x,destination,z,traffic.cars,v);
    if(Math.hypot(step.x-x,step.z-z)>.08)return false;
    if(traffic.cars.some(o=>o!==v&&o.active&&vehicleContains(o,x,z,.31)))return false;
    foot(x,z,v.yaw,destination+.10);
    // Ditching a tracked premium car shakes its owner's beacon.
    planning.clearTracker(vehicleToken(v));
    return true;
  };
  const end=v.kind==='Bus'?4.9:2.85;
  for(const [across,forward] of v.kind==='Plane'?[[side,-2.35],[-side,-2.35],[0,-6.2],[0,6.2]]:[[side,0],[-side,0],[0,-end],[0,end]]){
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
  planning.clearTracker(vehicleToken(v));
  const recovery=spawnPose();foot(recovery.x,recovery.z,recovery.yaw);
  ui.toast('Roadside recovery');
}
function unlock(){if(document.pointerLockElement)document.exitPointerLock();input.clear()}
function playing(lock=true){screen='playing';modal='';ui.map(false);ui.menu('playing',hasSession);audio.pause(false);if(lock)input.lock(canvas);uiTimer=1}
function modalOpen(name:string){screen='modal';modal=name;unlock();pursuitScanner.stop();audio.pause(true)}
const api:ActivityAPI={
  get x(){return player.x},get z(){return player.z},get yaw(){return player.yaw},get vehicle(){return car?.kind??''},get speed(){return Math.abs(car?.speed??player.speed)},
  get stars(){return wanted.stars},get cash(){return cash},get sneaking(){return player.crouch},
  teleport:(x,z,yaw)=>{
    if(replica&&!activities.interior&&!replica.collisionReady(x,z)){void replicaTravel(x,z,yaw,true);return;}
    const view=replica&&!activities.interior&&!insideRoom()?viewClearPose(x,z,yaw??player.yaw):null;
    if(view){foot(view.x,view.z,view.yaw);return}
    foot(x,z,yaw);
  },
  offerVehicle:(k,x,z,yaw)=>{
    const v=traffic.offer(k,x,z,yaw);
    if(replica)v.bodyHeight=replica.walkableHeight(x,z);
  },changeCash:n=>{cash=Math.max(0,cash+n)},wanted:n=>wanted.set(n),
  toast:s=>ui.toast(s),result:(a,b,c)=>{
    if(sessionOutcome){outcomeContract={title:a,body:b};return}
    modalOpen('result');ui.result(a,b,c)
  },garage:()=>{modalOpen('garage');ui.garage(cash,player.armor)},autosave:()=>{if(!sessionOutcome)store()},
  venue:(room,station)=>visitVenue(room,station),safeZone:()=>safeZones.active,
  contractEvent:(job,outcome,reason)=>{contractKind=outcome==='start'?job:null;phone.missionResult(job,outcome,reason);if(outcome==='complete')encounters.reward(job);regionalStory.contract(job,outcome)}
};
// Campus safe zones and activities (src/systems/landmarks.ts).
const safeZones=new SafeZones(),landmarkFun=new LandmarkActivities();
const ui=new UI(action,graphics,replicaMode?'replica':'legacy'),activities=new Activities(scene,api,graphics.software,replica?replicaContracts((x,z)=>replica.walkableHeight(x,z)):undefined);
ui.setPursuitDifficulty(pursuitDifficulty);
ui.setStoryVoiceEnabled(storyVoiceEnabled);
ui.setStreetJobs(streetJobRows);
ui.setWinterLights(winterEnabled);
ui.setAudioMuted(audio.muted);
const gear=new ArcadeGear(scene,{
  site:replica?REPLICA_GEAR_SITE:undefined,saveKey:replica?`${gearSaveKey}.${REPLICA_ONLINE_MAP}`:undefined,
  health:()=>player.health,heal:n=>{player.health=Math.min(100,player.health+n);store()},
  vehicleDamage:()=>car?.damage??0,repair:n=>{if(car){car.damage=Math.max(0,car.damage-n);store()}},
  cash:n=>{cash+=n;store()},toast:s=>ui.toast(s),
  result:(a,b,won)=>{modalOpen('gear');ui.gearResult(a,b,won)},
});
const recreation=new RegionalRecreation({
  cash:()=>cash,changeCash:n=>{cash+=n},health:()=>player.health,heal:n=>{player.health=Math.min(100,player.health+n)},
  autosave:store,completed:activity=>{if(activity==='workout'&&regionalStory.bond('gym',10))store()},
});
const recUI=new RegionalRecreationPanel(recreation,()=>playing(false));
const fleet=new RegionalFleet({cash:()=>cash,changeCash:n=>{cash+=n},autosave:store},replica?REPLICA_FLEET_LOCATIONS:undefined);
const {crewBay:fleetCrewBay,buyer:fleetBuyer,stops:fleetStops}=fleet.locations;
const training=new RegionalTraining({reward:n=>{cash+=n;store()},toast:s=>ui.toast(s)},replica?REPLICA_TRAINING_SITE:undefined);
const pocketKinds=Object.keys(gearCatalog) as GearKind[];
const encounters=new Encounters({cash:()=>cash,changeCash:n=>{cash=Math.max(0,cash+n);store()},addGear:kind=>gear.movePocket(kind,1),toast:s=>ui.toast(s),witness:()=>reportIncident('visible-gear')});
const encounterActor=()=>({x:player.x,z:player.z,yaw:player.yaw,onFoot:!car&&!busRide&&!activities.interior,gearOut:gearVisible});

function planningActor(){return {x:player.x,z:player.z,lead:regionalStory.lead.id,stars:wanted.stars,onFoot:!car&&!insideRoom()&&!busRide}}
function trainingActor(){return {x:player.x,z:player.z,yaw:viewYaw,onFoot:!car&&!busRide,aiming:input.down('KeyX'),quiet:canUseGear()&&!activities.active}}
const vehicleToken=(v:Vehicle)=>`${v.id}-${v.kind}-${v.color}`;
const claimCandidate=(v:Vehicle)=>({id:vehicleToken(v),kind:v.kind,color:v.color,x:v.x,z:v.z,speed:v.speed,active:v.active,police:v.police});
function relayClaimTarget(){
  const v=traffic.closest(player.x,player.z);
  if(!v||v===streetJobCar&&streetJobCarFor===streetJobs.active?.id||
    traffic.isStreetVehicle(v)&&!v.takenFromStreet&&!streetClear(player.x,player.z,v.x,v.z))return undefined;
  return v;
}
function reactionActor(v=car):ReactionActor{
  return {x:player.x,z:player.z,outfit:`${regionalStory.lead.id}-${alternateJacket?'rain':'town'}`,
    vehicle:v?vehicleToken(v):undefined,gear:gearVisible?'practice-kit':undefined,crew:soloCrew?undefined:'relay-crew',onFoot:!v&&!activities.interior&&!busRide};
}
function witness(p:Ped,index:number):ReactionObserver{return {kind:'person',id:`walker-${index}`,name:'Neighbor',x:p.x,z:p.z,yaw:p.yaw,active:p.active}}
const sightBlocked=(x:number,z:number,toX:number,toZ:number)=>replica
  ?worldMotion.sightBlocked(x,city.walkableHeight(x,z)+1.38,z,toX,city.walkableHeight(toX,toZ)+1.38,toZ)
  :grid.castCircle(x,z,toX,toZ,.05)<.985;
function pursuitEnabled(){
  return hasSession&&!activities.active&&!detour?.lead&&!insideRoom()&&!raceReturn&&!busRide&&!water.mode&&!air.mode&&
    !training.active&&!online?.inLobbySession&&!collisionFixture&&!sessionCampusAt(car?.x??player.x,car?.z??player.z);
}
const pursuitPoint=():PursuitPoint=>({x:car?.x??player.x,z:car?.z??player.z,yaw:car?.yaw??player.yaw,speed:car?.speed??player.speed,riding:!!car});
const ambientPatrols:Ped[]=pursuitTuning.ambientPatrols.map((site,i)=>Object.assign(new Ped(i),replica?projectReplicaPoint(site):site,{cop:true}));
const glowObservers=[...ambientPatrols,...contactsAt.map(contact=>contact.ped)];
function ambientWitness(point:PursuitPoint){
  return ambientPatrols.some(guard=>{
    const dx=point.x-guard.x,dz=point.z-guard.z,distance=dx*dx+dz*dz;
    return distance<=pursuitTuning.ambientVision**2&&
      (distance<6**2||dx*Math.sin(guard.yaw)+dz*Math.cos(guard.yaw)>Math.sqrt(distance)*.49)&&
      !sightBlocked(guard.x,guard.z,point.x,point.z)&&!worldMotion.sightBlocked(guard.x,guard.y+1.5,guard.z,
        point.x,city.walkableHeight(point.x,point.z)+(car?1:1.45),point.z);
  });
}
function raisePursuit(heat:number,instant:boolean,point=pursuitPoint()){
  const changed=wanted.recordOffense(heat,instant,point);
  if(wanted.stars){regionalPursuit=true;if(changed)uiTimer=1}
  return changed;
}
let lastOffense:{kind:string;t:number;x:number;z:number}|null=null;
function reportPursuit(offense:PursuitOffense|null,source?:{id:number|string;x:number;z:number},police=false){
  if(!offense||!pursuitEnabled())return;
  lastOffense={kind:offense.kind,t,x:player.x,z:player.z};
  const point=pursuitPoint();
  if(police||wanted.witnesses(point.x,point.z,!!car)||ambientWitness(point)){
    raisePursuit(offense.heat,true,point);
    return;
  }
  let closest=pursuitTuning.witnessRange**2,witnessId='';
  if(source&&!sightBlocked(source.x,source.z,point.x,point.z)){
    closest=(source.x-point.x)**2+(source.z-point.z)**2;
    witnessId=`driver-${source.id}`;
  }
  for(let i=0;i<peds.list.length;i++){
    const p=peds.list[i];
    if(!p.active||p.stun)continue;
    const dx=point.x-p.x,dz=point.z-p.z,distance=dx*dx+dz*dz;
    if(distance>=closest||(distance>9**2&&dx*Math.sin(p.yaw)+dz*Math.cos(p.yaw)<-Math.sqrt(distance)*.18)||sightBlocked(p.x,p.z,point.x,point.z))continue;
    closest=distance;witnessId=`walker-${i}`;
  }
  if(!witnessId&&offense.kind!=='red-light'&&offense.kind!=='restricted-entry'){
    if(offense.kind==='speeding')pursuitOffenses.unreportedSpeeding();
    return;
  }
  const evidence=witnessId||`${offense.kind}-${Math.floor(point.x/pursuitTuning.witnessCell)}-${Math.floor(point.z/pursuitTuning.witnessCell)}`;
  if(pursuitReports.call(t,evidence,offense.heat,point)&&witnessId)ui.toast('A witness is calling the patrol desk.');
}
function reportIncident(kind:ReactionIncident,extra:ReactionObserver[]=[],v=car){
  if(safeZones.active||activities.active||activities.interior||raceReturn||busRide)return;
  const nearby=peds.list.map(witness);
  const result=reactions.incident(kind,reactionActor(v),[...extra,...nearby],sightBlocked);
  if(result.notice)ui.toast(result.notice);
}
/** Minor road incidents (bumps, pedestrian scares, speeding) go through witnesses outside contracts; contracts keep the legacy counter. */
function roadIncident(kind:'minor'|'disturbance',other?:{id:number|string;x:number;z:number}){
  if(safeZones.active)return;
  lastOffense={kind:`road-${kind}${other?` ${other.id}`:''}`,t,x:player.x,z:player.z};
  if(pursuitEnabled()){
    reportPursuit(pursuitOffenses.report(kind==='minor'?'traffic-impact':'pedestrian-impact',8,false),other);
    return;
  }
  if(roadIncidentRoute({contract:activities.active,interior:!!activities.interior,race:!!raceReturn,bus:!!busRide,reactions:reactions.enabled})==='legacy'){wanted.crime();return}
  if(wanted.grace>0)return;wanted.grace=4.5;
  reportIncident(kind,other?[{id:`driver-${other.id}`,name:'Driver',kind:'owner',x:other.x,z:other.z}]:[]);
}
function talkNearby(act:TalkAction){
  if(car||activities.interior||activities.active||busRide)return;
  let nearest:ReactionObserver|undefined,range=3.2,near=-1;
  for(const [i,p] of peds.list.entries()){
    const d=Math.hypot(p.x-player.x,p.z-player.z);
    if(p.active&&d<range){range=d;nearest=witness(p,i);near=i}
  }
  if(act==='challenge'&&!safeZones.allows('provoke')){ui.toast('Safe zone · Keep it friendly on campus.');return}
  if(act==='challenge'&&near>=0)encounters.provoke(near);
  const result=nearest&&reactions.talk(act,reactionActor(null),nearest,sightBlocked);
  ui.toast(result?.line??'Walk up to a neighbor to talk.');
  if(result?.credit&&act==='greet'&&regionalStory.bond('greet'))store();
}
function planningResult(result:PlanningResult|null,candidate?:Vehicle){
  if(!result)return false;
  cash=Math.max(0,cash+result.cash);ui.toast(result.line);
  if(result.camera){
    reportIncident('restricted',[{id:'relay-booth',name:'Relay Booth Camera',kind:'camera',x:player.x,z:player.z}]);
  }
  if(result.kind==='vehicle'&&candidate&&result.vehicleId===vehicleToken(candidate)){
    if(result.ownerReport)reportIncident('vehicle',[{id:`owner-${result.vehicleId}`,name:'Vehicle owner',kind:'owner',x:player.x,z:player.z}],candidate);
    phone.close();ride(candidate);audio.unlock();
  }
  if(result.kind!=='blocked')store();
  return true;
}

function applyLeadAppearance(){
  const lead=regionalStory.lead;
  player.setLeadAppearance(onlineAvatarLook??(alternateJacket?{...lead,jacket:0x376561,trim:0x183e45,cap:0xe4be66}:lead));
}
function nearLakeLaunch(){
  return replica?Math.hypot(player.x-replicaLakeLaunch.x,player.z-replicaLakeLaunch.z)<6:
    water.nearLaunch(player.x,player.z);
}
function beginOutdoor(mode:WaterMode|AirMode){
  if(car||busRide||insideRoom()||activities.active||wanted.stars||water.mode||air.mode||raceReturn)return false;
  let started=false;
  if(mode==='skydive'||mode==='glider')started=air.launch(mode,player.x,player.z);
  else if(replica){
    if(!nearLakeLaunch()||!safeOutdoorReplica(replicaLakeLaunch.x,replicaLakeLaunch.z))return false;
    const wet=replicaLakeLaunch.water;
    started=water.launchAt(mode,replicaWaterBody(wet.x,wet.z),wet,replicaLakeLaunch);
  }else started=water.enter(mode,player.x,player.z);
  if(!started)return false;
  if(screen==='phone')phone.close();
  const pose=water.mode?water.pose:air.pose;
  player.x=pose.x;player.z=pose.z;player.y=pose.y;player.yaw=viewYaw=pose.yaw;
  player.clearLocomotion();snap=true;needsDraw=true;
  return true;
}

function safeOutdoorReplica(x:number,z:number,ceiling=Infinity,vehicle?:{kind:string;yaw:number},savedFloor?:number){
  const floor=replica?.groundAt(x,z,ceiling);
  if(!replica||floor===undefined||(savedFloor!==undefined&&floor<savedFloor-.65))return false;
  const water=replica.stream?.waterAt(x,z);
  return !(water&&water.surface+.12>floor)&&(vehicle?
    worldMotion.canPark(vehicle.kind,x,floor,z,vehicle.yaw):worldMotion.canStand(x,floor,z));
}
/** Nearest standable pose near (x,z) whose follow camera is not against or inside a wall, facing open street. Replica only. */
function viewClearPose(x:number,z:number,yaw:number,restoring?:{floor?:number}):ClearPose|null{
  if(!replica||!worldMotion)return null;
  const base=restoring?.floor??replica.groundAt(x,z)??replica.spawn?.y??0;
  const ceiling=base+(restoring?.floor===undefined?1.5:.32);
  return findClearPose({x,z,yaw},{
    cast:(a,b,c,d,e,f)=>worldMotion.cameraFraction(a,b,c,d,e,f),
    stand:(cx,cz)=>{
      if(!safeOutdoorReplica(cx,cz,ceiling))return;
      const floor=replica!.groundAt(cx,cz,ceiling);
      // A saved position on a bridge, deck or ramp must stay on that level.
      return restoring?.floor!==undefined&&floor!==undefined&&floor<base-.65?undefined:floor;
    },
    allowed:(cx,cz)=>!detour?.barriers.resolve(cx,cz,.31).hit,
    ...(restoring?{keepUsable:true,maxMove:SAVE_CAMERA_SEARCH}:{}),
  });
}
function rideAtEntry(v:Vehicle){
  ride(v,true);
  if(!replica||insideRoom())return;
  const lens=new T.PerspectiveCamera(59,camera.aspect,camera.near,camera.far);
  const chase=new FollowCamera(lens),direction=new T.Vector3();
  const actor={x:v.x,y:v.bodyHeight+(v.kind==='Bike'?.24:0),z:v.z,yaw:v.yaw,pitch:0,roll:0,
    speed:0,crouch:0,headBob:0};
  viewYaw=clearChaseYaw(v.yaw,yaw=>{
    chase.update(actor,yaw,pitch,v.kind,false,false,true,0,outdoorCameraClip,true);
    if(Math.hypot(lens.position.x-v.x,lens.position.z-v.z)<(v.kind==='Plane'?6:3.8))return false;
    lens.getWorldDirection(direction);
    return cameraOk(measureCamera((a,b,c,d,e,f)=>worldMotion.cameraFraction(a,b,c,d,e,f),
      lens.position,Math.atan2(direction.x,direction.z),Math.asin(direction.y),lens.aspect));
  });
}
function safeWaterExit(x:number,z:number){
  if(replica){
    if(!replicaRooms?.active)return safeOutdoorReplica(x,z);
    const pool=replicaRooms.poolAt(x,z);
    return !(pool&&replica.stream?.waterAt(pool.x,pool.z,pool.buildingId))&&
      replicaRooms.canStand(x,z);
  }
  const room=activities.interior;
  const body=waterBodyAt(x,z,room);
  if(body&&(room||city.walkableHeight(x,z)<body.surface+.12))return false;
  if(room){
    const q=activities.moveInterior(x,z,x,z);
    return Math.hypot(q.x-x,q.z-z)<.06;
  }
  return x>WORLD_WEST+.4&&x<WORLD_EDGE-.4&&Math.abs(z)<WORLD_EDGE-.4&&worldMotion.canStand(x,city.walkableHeight(x,z),z);
}

function replicaWaterBody(x:number,z:number){
  if(!replica?.stream)return;
  return sampleReplicaWater(replica.stream,replicaRooms,x,z,safeWaterExit);
}
function enterWater(x:number,z:number,yaw:number,room:typeof activities.interior){
  const body=replica?replicaWaterBody(x,z):waterBodyAt(x,z,room);
  if(!body||!insideRoom()&&city.walkableHeight(x,z,footCeiling)>body.surface+.12)return false;
  if(!water.enterShore(x,z,yaw,room,safeWaterExit,body))return false;
  player.x=water.pose.x;player.y=water.pose.y;player.z=water.pose.z;
  player.clearLocomotion();snap=true;
  return true;
}

function finishWaterExit(exit:{x:number;z:number;yaw:number}){
  foot(exit.x,exit.z,exit.yaw);
  store();
  ui.toast(activities.interior?'Back on the pool deck':'Back on dry ground');
}

function solveOutdoorWalk(){
  const fromX=player.previousX,fromZ=player.previousZ;
  const base=city.walkableHeight(fromX,fromZ,footCeiling);
  const fromY=base+player.previousJumpHeight;
  const destinationCeiling=base+.31+player.previousJumpHeight, highCeiling=base+.65+player.previousJumpHeight;
  const destinationGround=replica?.groundAt(player.x,player.z,destinationCeiling);
  // A lower hit already proves the destination is loaded on an ordinary step.
  // Keep the wider query for gaps and ledges above the lower probe.
  if(replica&&(destinationGround===undefined||destinationGround<highCeiling-500)&&
    !replica.hasGroundAt(player.x,player.z,highCeiling))return {x:fromX,z:fromZ};
  const endGround=destinationGround??city.walkableHeight(player.x,player.z,destinationCeiling);
  const requestedY=Math.max(endGround,base-.22)+player.y;
  let move=worldMotion.moveActor(fromX,fromY,fromZ,player.x,requestedY,player.z,traffic.cars);
  if(move.blocked&&player.previousJumpHeight<.022&&player.y<.05){
    const x=player.x-fromX,z=player.z-fromZ,length=Math.hypot(x,z);
    if(length>.001){
      const stride=.38/length;
      const rise=city.walkableHeight(fromX+x*stride,fromZ+z*stride,base+.29);
      if(rise>base+.035){
        const original={...move};
        const lift=worldMotion.moveActor(fromX,fromY,fromZ,fromX,rise+.04,fromZ,traffic.cars);
        const height=lift.y;
        if(height>=rise+.02){
          move=worldMotion.moveActor(fromX,height,fromZ,player.x,height,player.z,traffic.cars);
          if((move.x-original.x)*x+(move.z-original.z)*z<=0)move=original;
        }else move=original;
      }
    }
  }
  footCeiling=move.y+.10;
  const sameSupport=destinationGround!==undefined&&move.x===player.x&&move.z===player.z&&
    footCeiling<=destinationCeiling&&footCeiling>=destinationGround;
  const ground=sameSupport?destinationGround:city.walkableHeight(move.x,move.z,footCeiling);
  const jump=Math.max(0,move.y-ground);
  if(jump<.022||move.blocked&&requestedY>move.y+.024&&player.vy>0)player.stopVerticalMotion(jump<.022?0:jump);
  else player.y=jump;
  return move;
}

const canPushReplicaWalker=(v:Vehicle)=>Math.abs(v.bodyHeight-city.walkableHeight(player.x,player.z,footCeiling))<=1.02;

function driveableFraction(vehicle:Vehicle,fromX:number,fromZ:number,toX:number,toZ:number,toYaw=vehicle.yaw,
  support?:number,supportCeiling?:number){
  if(replica&&!replica.collisionReady(toX,toZ))return 0;
  const y=city.walkableHeight(fromX,fromZ,replica?vehicle.bodyHeight+.55:vehicle===car&&vehicle.kind==='Bike'?vehicle.bodyHeight+.29:Infinity);
  const ceiling=y+.29;
  const toY=support!==undefined&&supportCeiling!==undefined&&support+.001<=ceiling&&ceiling<=supportCeiling?
    support:city.walkableHeight(toX,toZ,ceiling);
  return worldMotion.vehicleFraction(vehicle,fromX,y,fromZ,toX,toY,toZ,toYaw);
}

let mapTransition=false;
async function warmReplicaAt(x:number,z:number){
  if(!replica||mapTransition)return false;
  mapTransition=true;
  try{
    const ready=await replica.warm(x,z);
    if(ready)replicaApronParking?.focus(x,z);
    return ready;
  }
  finally{mapTransition=false}
}
async function replicaTravel(x:number,z:number,yaw=player.yaw,faceClear=false){
  if(!replica||mapTransition)return false;
  mapTransition=true;
  try{
    if(!await replica.warm(x,z))return false;
    replicaApronParking?.focus(x,z);
    water.reset();replicaRooms?.close();
    const pose=safeWaterExit(x,z)?{x,z}:clearResumePose(x,z,yaw);
    const reached=Math.hypot(x-pose.x,z-pose.z)<4.2;
    const view=faceClear&&!replicaRooms?.active?viewClearPose(pose.x,pose.z,yaw):null;
    if(view){pose.x=view.x;pose.z=view.z;yaw=view.yaw}
    foot(pose.x,pose.z,yaw);uiTimer=1;needsDraw=true;
    if(replica.stream)graph.syncReplica(replica.stream.tiles,pose);
    return reached;
  }finally{mapTransition=false}
}
/** Verifier hooks (?verify only): the placed camera's clearance and every spawn / respawn / placement entry point. */
const spawnProof={
  camera:()=>{
    const d=camera.getWorldDirection(new T.Vector3()),eye={x:camera.position.x,y:camera.position.y,z:camera.position.z};
    const m=measureCamera((a,b,c,e,f,g)=>worldMotion.cameraFraction(a,b,c,e,f,g),eye,Math.atan2(d.x,d.z),Math.asin(d.y),camera.aspect);
    const ground=replica?.groundAt(player.x,player.z,car?car.bodyHeight+.32:footCeiling);
    const supported=ground!==undefined&&(!car?worldMotion.canStand(player.x,ground,player.z):
      worldMotion.canPark(car.kind,player.x,ground,player.z,car.yaw));
    return {...m,ok:cameraOk(m),eye,player:{x:player.x,y:player.y,z:player.z,yaw:player.yaw},viewYaw,
      boom:Math.hypot(eye.x-player.x,eye.z-player.z),inRoom:insideRoom(),ground:ground??null,supported,bodyHeight:car?.bodyHeight??null};
  },
  raw:()=>rawSpawnPose(),
  clear:()=>clearSpawn,
  respawn:(reason:'Busted'|'Wasted')=>respawn(reason),
  dismiss:()=>continueOutcome(),
  place:(pose:Parameters<DetourGame['place']>[0])=>detourGame.place(pose),
  teleport:(x:number,z:number,yaw:number)=>api.teleport(x,z,yaw),
  view:(x:number,z:number,yaw:number)=>viewClearPose(x,z,yaw),
  canPark:(x:number,z:number,yaw:number,floor:number)=>safeOutdoorReplica(x,z,floor+.32,{kind:'Courier',yaw},floor),
};
function replicaProof(){
  if(!replica?.stream)return null;
  const bakedArtwork={near:{architecture:0,parcels:0},far:{architecture:0,parcels:0}};
  for(const tile of replica.stream.tiles.values())
    for(const layer of tile.bakedLayers??[])bakedArtwork[tile.lod][layer]++;
  return {
    id:replica.stream.manifest.id,spawn:replica.spawn,room:replicaRooms?.active?.id??null,
    roomIndex:replicaRooms?.roomIndex,streaming:replica.stream.streaming,groundArtPending:replica.pendingGroundArt,
    groundDetailTiles:replica.attachedGroundDetail,bakedArtwork,xnaTerrainReady:xnaBackdrop?.userData.terrainDetailReady===true,
    horizon:replicaHorizon,water:water.mode,depth:water.depth,breath:water.breath,
    resident:[...replica.stream.tiles.entries()].map(([id,tile])=>({id,lod:tile.lod,colliders:tile.colliders.size})),
    clearance:city.walkableHeight(player.x,player.z,car?car.bodyHeight+.46:footCeiling),height:car?.bodyHeight??player.renderPose(1).y,
    airborne:car?.airborne??false,
    planes:traffic.cars.filter(v=>v.active&&v.kind==='Plane').map(v=>({x:v.x,z:v.z,y:v.bodyHeight,yaw:v.yaw})),
    vehicles:traffic.cars.filter(v=>v.active&&!v.police).map(v=>({id:v.id,x:v.x,z:v.z,y:v.bodyHeight,yaw:v.yaw,kind:v.kind})),
    doors:[...replica.stream.tiles.values()].flatMap(tile=>tile.data?.doors??[]).filter(door=>Math.hypot(door.point[0]-player.x,door.point[2]-player.z)<150),
    streetProps:streetView instanceof ReplicaStreetNetwork?streetView.props:[],
    airfields:replicaAirfields,credits:replica.stream.manifest.id,
  };
}
function mapWaypoint(p:{x:number;z:number;name:string}){phone.close();if(screen!=='map')key('KeyM');ui.markWaypoint(p)}
function fleetAction(id:string){
  if(id.startsWith('map-')){
    const key=id.slice(4),place=key==='buyer'?fleetBuyer:key==='bay'?fleetCrewBay:fleetStops[key as keyof typeof fleetStops];
    if(place)mapWaypoint(place);
    return;
  }
  if(id==='claim'&&!safeZones.allows('claim')){ui.toast('Vehicle claims are paused on campus.');return}
  if(id==='claim'&&!car){
    const v=fleet.claimDelivery(player,(kind,x,z,yaw)=>{
      const floor=replica?.groundAt(x,z);
      if(replica&&(floor===undefined||!worldMotion.canPark(kind,x,floor,z,yaw)||
        traffic.cars.some(vehicle=>vehicle.active&&Math.hypot(vehicle.x-x,vehicle.z-z)<4&&Math.abs(vehicle.bodyHeight-floor)<1.2)))return null;
      const offered=traffic.offer(kind,x,z,yaw);
      if(floor!==undefined)offered.bodyHeight=floor;
      return offered;
    });
    if(v){ride(v);store()}
  }else if(id.startsWith('book-'))fleet.book(id.slice(5) as FleetModel);
  else if(car){
    if(id==='trade')fleet.handoff(car,wanted.stars);
    else if(id==='refuel'||id==='repair'||id==='rescue')fleet.service(car,id);
    else{
      const item=pocketKinds.find(kind=>id===`stow-${kind}`||id===`get-${kind}`);
      if(!item)return;
      if(id.startsWith('stow-'))fleet.stow(car,item,(kind,entry)=>gear.movePocket(kind,-1,entry));
      else fleet.retrieve(car,item,(kind,entry)=>gear.movePocket(kind,1,entry));
      gear.setStowedSupplies(fleet.view(null).trunk);
    }
  }
  if(fleet.notice)ui.toast(fleet.notice);
}

function boardBus(){
  const stop=regionalLife.stopAt(player.x,player.z);
  if(!stop)return false;
  const ride=regionalLife.board(weather.hour,player.x,player.z);
  if(ride){
    busRide={ride,x:player.x,z:player.z,yaw:player.yaw};
    snap=true;if(replica)store();
    ui.toast(`Walton Link · Next stop ${ride.destination.name}`);
  }else{
    const departure=regionalLife.departure(weather.hour,stop.id);
    if(departure)ui.toast(`${stop.name} · next shuttle at ${transitClock(departure.leavesAt)}`);
  }
  return true;
}
function openRecreation(venue:RecreationVenue,title?:string){modalOpen('recreation');recUI.open(venue,title)}
function visitVenue(venue:RegionalVenue,station?:StationId){
  const campus=campusForVenue(venue);
  if(campus){landmarkActivity(station??campus.counter??'study',regionalVenues[venue].name);return}
  if(venue==='roadhouse'||venue==='diner')detour?.foodStop();
  if(venue==='home'){
    const spent=regionalStory.bond('hangout',8);
    ui.toast(spent?'You and your teammate caught up at the loft.':'Your teammate is getting the next set of notes ready.');
    if(spent)store();
  }else if(venue==='station'){
    const {reputationName}=regionalStory.view(storyActor());
    ui.toast(`Patrol desk · ${reputationName}. Keep crossings clear and let people pass.`);
  }else if(venue==='outfitter'){openPhone();phoneUI.openApp('outfitter');ui.toast(`${outfitter.name} · ${regionalVenues.outfitter.service}`)}
  else{
    const v:{name:string;menu?:RecreationVenue;notice?:string}=regionalVenues[venue];
    if(v.notice)ui.toast(v.notice);else openRecreation(v.menu??venue as RecreationVenue,v.name);
  }
}
function landmarkActivity(station:StationId|OutdoorId,where:string){
  const r=landmarkFun.act(station,where);
  cash+=r.cash;player.health=Math.min(100,player.health+r.health);ui.toast(r.text);store();
}
function storyActor(){
  return {x:player.x,z:player.z,cash,stars:wanted.stars,onFoot:!car&&!activities.interior};
}
function chooseLead(){
  if(raceReturn||!hasSession)return;
  if(detour?.lead){if(!detourBusy())detour.switchLead();return}
  const {lead,health}=regionalStory.switchLead(player.health);
  applyLeadAppearance();player.health=health;
  ui.toast(`Now playing as ${lead.name}`);uiTimer=1;store();
}
const fieldApps:FieldPhoneApp[]=[
  {
    id:'streetjobs',code:'JOBS',title:'Side Jobs',description:'Contracts, challenges and town errands',
    view:()=>({headline:'Bentonville side jobs',lines:streetJobs.active?['Finish or leave your active job before taking another.']:[],
      choices:streetJobs.active?[{id:'leave',label:'Leave active job'}]:[],jobs:streetJobs.view().rows}),
    act:streetJobPhoneAction,
  },
  {
    id:'detour',code:'STORY',title:'The Bentonville Detour',description:'Raul and Samantha’s festival weekend',
    view:()=>detour?.phoneView()??{headline:'The Bentonville Detour',lines:['A late delivery changes the whole weekend.'],choices:[{id:'continue',label:'Open story'}]},
    act:id=>{
      if(id!=='messages'&&id!=='overview')phone.close();
      if(id==='continue')openDetour(true);else detour?.phoneAct(id);
    },
  },
  {
    id:'outfitter',code:outfitter.code,title:outfitter.name,description:outfitter.blurb,
    view:()=>({headline:outfitter.name,lines:[...shopItems.map(i=>`${shopCatalog[i].name} · $${shopCatalog[i].price} · ${shopCatalog[i].blurb}`),
      `Kit: ${encounters.kit.foamBlaster} blaster · ${encounters.kit.flashBeacon} beacon · Trunk locker: ${encounters.locker.foamBlaster+encounters.locker.flashBeacon} / 2`,
      ...(encounters.notice?[encounters.notice]:[])],
    choices:[...shopItems.map(i=>({id:`buy-${i}`,label:`Buy ${shopCatalog[i].name}`,disabled:cash<shopCatalog[i].price})),
      ...(['foamBlaster','flashBeacon'] as KitItem[]).flatMap(k=>[{id:`stow-${k}`,label:`Stow ${shopCatalog[k].name}`,disabled:!car},{id:`take-${k}`,label:`Take ${shopCatalog[k].name}`,disabled:!car}])]}),
    act:id=>{
      if(id.startsWith('buy-'))encounters.buy(id.slice(4) as ShopItem);
      else if(id.startsWith('stow-'))encounters.stow(id.slice(5) as KitItem,!!car);
      else if(id.startsWith('take-'))encounters.stow(id.slice(5) as KitItem,!!car,true);
    },
  },
  {
    id:'crewline',code:'CREW',title:'Crewline',description:'Leads and relay jobs',
    view:()=>{
      const s=regionalStory.view(storyActor());
      return {headline:s.lead.name,lines:[s.title,s.objective,`${s.reputationName} · ${s.reputation}/100 reputation`,
        `Teammate friendship · ${s.friendshipLevel} · ${s.partnerFriendship}/100`,
        `Ready · ${bondActions.map(a=>{const left=regionalStory.cooldown(a);return left?`${a} ${left}s`:a}).join(' · ')}`,
        `Area · ${s.area} · ${s.contractsDone}/${regionalSequels.length} regional contracts`,s.headline,
        ...s.feed.map(post=>`Loopster · ${post}`),...(s.secondsLeft?[`${s.secondsLeft}s relay time left`]:[])],
        choices:[{id:'switch',label:'Switch lead'},{id:'text',label:'Text your teammate',disabled:regionalStory.cooldown('text')>0},
          ...(s.ongoing&&s.target?[{id:'map',label:'Show contract on map'}]:[])]};
    },
    act:id=>{if(id==='switch')chooseLead();else if(id==='map'){const s=regionalStory.view(storyActor());if(s.target)mapWaypoint({...s.target,name:s.title})}else if(id==='text'){
      ui.toast(regionalStory.bond('text')?'Teammate · Nice to hear from you. See you around the Square!':`Your teammate will reply in ${regionalStory.cooldown('text')}s.`);
      store();
    }},
  },
  {
    id:'townmap',code:'MAP',title:'Town Map',description:'Streets and waypoints',
    view:()=>({headline:'Bentonville field map',lines:['Browse dispatch points and mark a route.'],choices:[{id:'map',label:'Open map'}]}),
    act:()=>{phone.close();key('KeyM')},
  },
  {
    id:'dialtone',code:'FM',title:'Dialtone',description:'Vehicle radio',
    view:()=>({headline:car&&car.kind!=='Bike'?audio.station:'Ready when you drive',lines:audio.nowPlaying?[audio.nowPlaying]:['Radio plays from a motor vehicle.'],
      choices:[{id:'station',label:'Next station',disabled:!car||car.kind==='Bike'},{id:'mute',label:audio.muted?'Unmute':'Mute'}]}),
    act:id=>{
      if(id==='station'&&car&&car.kind!=='Bike')audio.cycle()
      if(id==='mute'){audio.toggleMute(!audio.muted);ui.setAudioMuted(audio.muted);if(audio.muted)pursuitScanner.stop()}
    },
  },
  {
    id:'cloudline',code:'SKY',title:'Cloudline',description:'Weather and wind',
    view:()=>{
      const local=weather.regionalReading;
      return {headline:weather.regionalWeatherEnabled?'Regional forecast':'Classic weather',lines:local?
        [`Outside · ${local.condition}`,`Road moisture ${Math.round(local.pavement*100)}%`,`Wind ${Math.round(Math.hypot(local.windX,local.windZ))} m/s`]:
        ['Regional mode brings moving storm fronts and a longer day.'],
        choices:[{id:'weather',label:weather.regionalWeatherEnabled?'Use classic weather':'Enable regional weather'}]};
    },
    act:()=>{
      const enabled=!weather.regionalWeatherEnabled;
      weather.setRegionalWeather(enabled);
      try{localStorage.setItem('bta6ix.regional-weather',enabled?'on':'off')}catch{}
      store();
    },
  },
  {
    id:'motordesk',code:'CAR',title:'Motor Desk',description:'Bookings, trade and trunk',
    view:()=>{
      const {fuel,tank,engine,trunk,trunkSlots,order,buyer}=fleet.view(car);
      const used=Object.values(trunk).reduce((a,b)=>a+b,0),pocket=gear.countsView;
      const atBay=Math.hypot(player.x-fleetCrewBay.x,player.z-fleetCrewBay.z)<=5;
      const atTrade=Math.hypot(player.x-fleetBuyer.x,player.z-fleetBuyer.z)<=7;
      return {headline:car?.kind??'Crew vehicles',lines:[
        fuel===null?'Park a motor vehicle for trunk and service access.':`${fuel.toFixed(1)} / ${tank} L fuel · ${engine}% engine condition`,
        `${used} / ${trunkSlots} trunk slots used`,
        `Wanted cars · ${fleetBuyer.name}`,
        ...buyer.map(request=>`${request.kind} · ${request.complete?'delivered':`$${request.payout} trade request`}`),
        ...(order?[`${order.kind} · ${order.left>0?`ready in ${Math.ceil(order.left)}s of play`:fleetCrewBay.name}`]:[]),
        ...(fleet.notice?[fleet.notice]:[])],choices:[
        {id:'map-buyer',label:`Map ${fleetBuyer.name}`},{id:'map-bay',label:`Map ${fleetCrewBay.name}`},
        ...(Object.keys(fleetStops) as (keyof typeof fleetStops)[]).map(k=>({id:`map-${k}`,label:`Map ${fleetStops[k].name}`})),
        ...(order?[{id:'claim',label:'Collect booking',disabled:!!car||!atBay||order.left>.001}]:fleetRequests.map(r=>({id:`book-${r.kind}`,label:`Book ${r.kind} · $${r.booking}`}))),
        ...(fuel!==null?[
          {id:'refuel',label:'Refuel',disabled:!fleet.serviceAt(player.x,player.z)},
          {id:'repair',label:'Service engine',disabled:!atBay&&!fleet.serviceAt(player.x,player.z)},
          {id:'rescue',label:'Request reserve fuel',disabled:fuel>.001},
          {id:'trade',label:'Complete trade request',disabled:!atTrade},
          ...pocketKinds.flatMap(kind=>[
            {id:`stow-${kind}`,label:`Stow ${gearCatalog[kind].short} (${pocket[kind]})`,disabled:pocket[kind]<=0||used>=trunkSlots},
            {id:`get-${kind}`,label:`Take ${gearCatalog[kind].short} (${trunk[kind]})`,disabled:trunk[kind]<=0||pocket[kind]>=gearCatalog[kind].max},
          ]),
        ]:[]),
      ]};
    },
    act:fleetAction,
  },
  {
    id:'waltonlink',code:'BUS',title:'Walton Link',description:'Shuttle timetables',
    view:()=>({headline:'Walton Link shuttle',lines:regionalLife.stops.map(stop=>{
      const departure=regionalLife.departure(weather.hour,stop.id);
      return departure?`${stop.name} · ${departure.boarding?'boarding':transitClock(departure.leavesAt)} → ${departure.destination.name}`:stop.name;
    }),choices:[{id:'map',label:'Show stops on map'}]}),
    act:()=>{phone.close();key('KeyM')},
  },
  {
    id:'lantern',code:'RUN',title:'Lantern Relay',description:'Plan a route and match cues',
    view:()=>{
      const plan=planning.view(planningActor()),claim=planning.claimView,pattern=claim??plan.board;
      const nearby=!car&&relayClaimTarget();
      return {headline:plan.title,lines:[plan.objective,
        ...(pattern?[`Match ${pattern.symbols.join(' → ')}`,`Cue ${pattern.index+1} of ${pattern.symbols.length}`]:[]),
        ...(claim?[`${claim.model} · ${claim.seconds}s`]:[]),
        ...(plan.marked?[`$${plan.marked} marked play cash · ${plan.seconds}s`]:[]),
        ...(plan.trackerSeconds?[`Vehicle beacon · ${plan.trackerSeconds}s`]:[])],choices:[
          ...(pattern?planSymbols.map(id=>({id,label:id[0].toUpperCase()+id.slice(1)})):[]),
          ...(claim?[{id:'cancel',label:'Close matching card'}]:[]),
          ...(nearby&&nearby.kind!=='Bike'&&!nearby.police?[{id:'claim',label:`Match ${nearby.kind} card`}]:[]),
          {id:'assist',label:plan.assist?'Release second seat':'Invite simulated second seat',disabled:plan.complete},
          {id:'tag',label:'Get Echo Tag · $90',disabled:plan.hasEchoTag},
        ]};
    },
    act:id=>{
      if(activities.active)return;
      if(!safeZones.allows('relay')){ui.toast('Lantern Relay is paused on campus.');return}
      const actor=planningActor();
      const nearby=relayClaimTarget();
      if(id==='tag')planningResult(planning.buyEchoTag(cash));
      else if(id==='assist')planningResult(planning.inviteAssist());
      else if(id==='claim'&&nearby&&!planning.claimView)planningResult(planning.beginClaim(claimCandidate(nearby),undefined,actor));
      else if(id==='cancel')planning.cancelClaim();
      else if(planSymbols.includes(id as PlanSymbol))planningResult(planning.press(id as PlanSymbol,actor,nearby&&claimCandidate(nearby)),nearby);
    },
  },
  {
    id:'neighborhood',code:'TALK',title:'Hello Local',description:'Neighbors and crew signals',
    view:()=>({headline:'Around the neighborhood',lines:['Talk to a nearby neighbor, or change your crew signal.','Change jackets at the Paper & Ink Loft.'],choices:[
      {id:'greet',label:'Greet'},{id:'calm',label:'Calm things down'},{id:'challenge',label:'Challenge'},
      {id:'solo',label:soloCrew?'Link up with your crew':'Split from your crew'},
    ]}),
    act:id=>{if(id==='solo'){soloCrew=!soloCrew;store()}else talkNearby(id as TalkAction)},
  },
  {
    id:'trailclub',code:'OUT',title:'Trail Club',description:'Lake and air activities',
    view:()=>{
      const atLake=!car&&nearLakeLaunch(),atAir=!car&&air.near(player.x,player.z);
      return {headline:'Weekend outings',lines:[`${replica?replicaLakeLaunch.name:'North Lake'} · Swim, scuba or kayak from the marked shore.`,'Orchard Air Club · Skydive or fly a glider.'],choices:[
        {id:'swim',label:'Start swimming',disabled:!atLake},{id:'scuba',label:'Start scuba',disabled:!atLake},{id:'kayak',label:'Launch kayak',disabled:!atLake},
        {id:'skydive',label:'Start skydiving',disabled:!atAir},{id:'glider',label:'Launch glider',disabled:!atAir},
      ]};
    },
    act:id=>{if(!beginOutdoor(id as WaterMode|AirMode))ui.toast('Visit the launch area before starting.')},
  },
  {
    id:'traillens',code:'CAM',title:'Trail Lens',description:'In-game snapshots',
    view:()=>({headline:'Trail Lens',lines:['Capture the current in-game view.'],image:fieldPhoto,
      choices:[{id:'capture',label:fieldPhoto?'Replace photo':'Capture photo'},...(fieldPhoto?[{id:'save',label:'Download photo'}]:[])]}),
    act:id=>{
      if(id==='capture'){captureFieldPhoto=true;needsDraw=true}
      else if(id==='save'&&fieldPhoto){const link=document.createElement('a');link.href=fieldPhoto;link.download='bta6ix-field-photo.jpg';link.click()}
    },
  },
];
const phoneUI=new PhoneUI(phone,{apps:fieldApps,onVisibilityChange:visible=>{
  if(visible&&screen==='playing'&&canUseGear()&&(!car||Math.abs(car.speed)<=2.5)){screen='phone';unlock();pursuitScanner.stop();audio.pause(true);ui.phoneAvailable(false)}
  else if(!visible&&screen==='phone')playing(false);
}});
phoneUI.el.inert=true;
phoneUI.el.classList.add('phone-unavailable');
phone.subscribe(event=>{
  if(event.type==='incoming'&&screen==='playing'){audio.phoneRing();ui.toast(`Incoming call from ${event.contact.name} · U to open phone`)}
  if(event.type==='message'||event.type==='story')uiTimer=1;
  if(event.type==='call-end'&&event.outcome==='completed'&&regionalStory.bond('call',event.duration,event.contact.id as BondContact))store();
});
const input=new Input(canvas,key,()=>screen==='playing');
// Auto Low keeps the optional character, vehicle and probe chunks out of its workload.
function configuredRealism(preset:GraphicsPreset,legacy:boolean):RealismBudget{
  const budget=realismBudget(preset,graphics.software,legacy);
  if(replicaMode&&graphics.software&&!legacy&&preset==='ultra')
    return {...budget,probe:{size:64,facesPerFrame:.5,far:82}};
  return budget;
}
let realism:RealismBudget=configuredRealism(graphics.preset,graphics.legacyQuery);
let skinnedActors:SkinnedActorsHook|undefined,vehicleBodies:VehicleBodiesHook|undefined,localProbe:LocalProbeHook|undefined;
let realismFrame=0,wetOverride:number|null=null;
const probeFocus={x:0,y:0,z:0};
const realismContext=():RealismContext=>({scene,renderer,budget:realism,baseUrl:import.meta.env.BASE_URL,
  ground:(x,z,ceiling)=>city.walkableHeight(x,z,ceiling),reducedMotion:()=>storyReducedMotion.matches});
const currentCharacterBudget=()=>characterBudget(realism,graphicsPreset,graphics.software,legacyGraphicsQuery,!!replica);
const currentVehicleBudget=()=>vehicleBudget(realism,graphicsPreset,graphics.software,legacyGraphicsQuery,!!replica);
const impactCues=new ImpactCues({...realismContext(),camera:followCamera,audio,pad:input.pad,
  online:()=>!!online?.inLobbySession,skinned:()=>models.skinned,
  moveActor:(x,y,z,toX,toY,toZ)=>worldMotion.moveActor(x,y,z,toX,toY,toZ)});
const vehicleEffects=new VehicleEffects(scene,REFLECTION_EXCLUDED_LAYER);
let effectsTime=0;
function hideRealismActors(hidden:boolean){
  models.setActorsVisible(!hidden);
  skinnedActors?.setVisible(!hidden&&currentCharacterBudget().characters.slots>0);
  vehicleBodies?.setVisible(!hidden&&currentVehicleBudget().vehicles.lod1>0);
  impactCues.setVisible(!hidden);
}
type RealismSystem={name:string;needed:(budget:RealismBudget)=>boolean;load:()=>Promise<void>;hook:()=>{dispose():void}|undefined;
  drop:()=>void;loading:boolean;failed:boolean;idleSince:number};
// Round-three world modules (canopy, night lights, places, street life,
// ambience): one lazy chunk each, loaded at tier 1 and up like the systems below.
const worldModules=new Map<WorldModuleName,WorldModule>();
const worldSolids=new Map<WorldModuleName,Set<{remove():void}>>();
function worldContext(name:WorldModuleName):WorldContext{
  const solids=new Set<{remove():void}>();
  worldSolids.set(name,solids);
  return {...realismContext(),camera,audio,online:()=>!!online?.inLobbySession,treeSites:()=>city.treeSites(),
    addSolid:(spec:SolidSpec)=>{
      const yaw=spec.yaw??0,base=spec.y??city.walkableHeight(spec.x,spec.z);
      const solid=city.solidWorld.addRuntime(spec.shape??'box',spec.x,base+spec.h/2,spec.z,spec.w,spec.h,spec.d,yaw);
      const handle={remove:()=>{solid.remove();solids.delete(handle)}};
      solids.add(handle);
      return handle;
    }};
}
function worldSystem(name:WorldModuleName,load:()=>Promise<WorldModuleFactory>):RealismSystem{
  return {name,needed:b=>b.tier>0,hook:()=>worldModules.get(name),
    drop:()=>{worldModules.delete(name);for(const solid of [...worldSolids.get(name)??[]])solid.remove();worldSolids.delete(name)},
    load:()=>load().then(create=>{worldModules.set(name,create(worldContext(name)))}),loading:false,failed:false,idleSince:0};
}
const realismSystems:RealismSystem[]=[
  {name:'characters',needed:()=>currentCharacterBudget().characters.slots>0,hook:()=>skinnedActors,drop:()=>{skinnedActors=undefined},
    load:()=>import('./characters').then(m=>{
      const budget=currentCharacterBudget();
      if(budget.characters.slots)skinnedActors=m.createSkinnedActors({
        ...realismContext(),budget,ambientOnly:graphics.software,replica:!!replica,pavement:detailPavement,
      });
    }),loading:false,failed:false,idleSince:0},
  {name:'vehicles',needed:()=>currentVehicleBudget().vehicles.lod1>0,hook:()=>vehicleBodies,drop:()=>{vehicleBodies=undefined},
    load:()=>import('./vehicles').then(m=>{
      const budget=currentVehicleBudget();
      if(!budget.vehicles.lod1)return;
      const softwareLighting=graphics.software?{
        horizon:()=>weather.horizonColor,zenith:()=>weather.zenithColor,ground:weather.groundLight,
        sun:weather.sunDirection,night:()=>weather.night,
      }:undefined;
      vehicleBodies=m.createVehicleBodies({...realismContext(),budget,softwareLighting,replica:!!replica});
    }),loading:false,failed:false,idleSince:0},
  {name:'probe',needed:b=>b.probe.size>0,hook:()=>localProbe,drop:()=>{localProbe=undefined},
    load:()=>import('./core/localProbe').then(m=>{
      localProbe=m.createLocalProbe({...realismContext(),hideActors:hideRealismActors,staggered:graphics.software});
    }),
    loading:false,failed:false,idleSince:0},
  ...(replica?[]:[
    worldSystem('canopy',()=>import('./canopy').then(m=>m.createCanopy)),
    worldSystem('nightLights',()=>import('./nightlights').then(m=>m.createNightLights)),
    worldSystem('places',()=>import('./places').then(m=>m.createPlaces)),
    worldSystem('streetLife',()=>import('./streetlife').then(m=>m.createStreetLife)),
    worldSystem('ambience',()=>import('./ambience').then(m=>m.createAmbience)),
  ]),
];
const worldFrame={dt:0,time:0,hour:0,night:0,wet:0,camera,outdoor:true,interior:null as string|null,
  player:{x:0,y:0,z:0,yaw:0,speed:0,vehicle:null as string|null},
  mission:{contract:null as ContractKind|null,exhibitionRace:false,stars:0,online:false}};
let contractKind:ContractKind|null=null;
/** Hands the frame to every loaded world module (tier 1 and up only). */
function updateWorldModules(dt:number,time:number,outdoor:boolean){
  if(realism.tier===0||!worldModules.size)return;
  const f=worldFrame,p=f.player,m=f.mission;
  f.dt=dt;f.time=time;f.hour=weather.hour;f.night=weather.night;f.wet=weather.wet;f.outdoor=outdoor;
  f.interior=activities.interior||null;
  if(car){p.x=car.x;p.y=car.bodyHeight;p.z=car.z;p.yaw=car.yaw;p.speed=Math.abs(car.speed);p.vehicle=car.kind}
  else{p.x=player.x;p.y=player.y;p.z=player.z;p.yaw=player.yaw;p.speed=Math.hypot(player.x-player.previousX,player.z-player.previousZ)/STEP;p.vehicle=null}
  if(!activities.active)contractKind=null;
  else if(!contractKind)contractKind=(activities.save() as {job?:ContractKind|null}).job??null;
  m.contract=contractKind;m.exhibitionRace=!!raceReturn;m.stars=wanted.stars;m.online=!!online?.inLobbySession;
  for(const module of worldModules.values())module.update(f);
}
const waterDetail=(view:unknown)=>view as WaterDetailTarget;
/** Hands the current budget to every loaded system and attaches the hooks the budget allows. */
function attachRealism(){
  const crowd=currentCharacterBudget(),crowdOn=crowd.characters.slots>0;
  const fleet=currentVehicleBudget(),fleetOn=fleet.vehicles.lod1>0;
  models.skinned=crowdOn?skinnedActors:undefined;
  models.vehicleBodies=fleetOn?vehicleBodies:undefined;
  skinnedActors?.setBudget(crowd);skinnedActors?.setVisible(crowdOn);
  vehicleBodies?.setBudget(fleet);vehicleBodies?.setVisible(fleetOn);
  localProbe?.setBudget(realism);
  for(const module of worldModules.values())module.setBudget(realism);
  const probe=realism.probe.size>0?localProbe??null:null;
  waterDetail(waterView).setDetail?.(realism.water,probe);
  if(city instanceof City)waterDetail(city['fountain']).setDetail?.(realism.water,probe);
}
function applyRealism(next:RealismBudget){
  realism=next;
  setCompressedTextures(renderer,next,import.meta.env.BASE_URL);
  // Low keeps no round-three solid, even during the 30 s before the modules are disposed.
  if(next.tier===0)for(const set of worldSolids.values())for(const solid of [...set])solid.remove();
  impactCues.setBudget(next);
  attachRealism();
}
/** Starts lazy loads the budget needs; disposes systems left unused for 30 s. Nothing happens on Low. */
function updateRealismSystems(now:number){
  for(const system of realismSystems){
    const hook=system.hook();
    if(system.needed(realism)){
      system.idleSince=0;
      if(hook||system.loading||system.failed)continue;
      system.loading=true;
      system.load().then(attachRealism,error=>{system.failed=true;console.warn('Realism module unavailable',error)})
        .finally(()=>{system.loading=false});
    }else if(hook){
      if(!system.idleSince)system.idleSince=now;
      else if(now-system.idleSince>30000){system.idleSince=0;hook.dispose();system.drop();attachRealism()}
    }
  }
}
if(realism.tier>0)attachRealism();
const raceCar=new Vehicle(traffic.cars.length);
const detourCar=new Vehicle(traffic.cars.length+1);
const streetJobCar=new Vehicle(traffic.cars.length+2);
traffic.cars.push(raceCar,detourCar,streetJobCar);
traffic.setStreetJobVehicle(streetJobCar);
wanted.prepareResponseSlots();
let streetJobCarFor='';
const contactShadows=new ContactShadows(scene,traffic.cars.length+peds.list.length+wanted.units.length+contactsAt.length+2,REFLECTION_EXCLUDED_LAYER);
const gearBounds=new T.Sphere(new T.Vector3(gear.site.x,gear.site.y+1.5,gear.site.z),12);
const gearDrawRange=graphics.software?58:86;
let raceReturn:{fromTown:boolean;x:number;y:number;z:number;yaw:number;floor?:number;viewYaw:number;pitch:number;cockpit:boolean;health:number;armor:number;hour:number;car:Vehicle|null;vx:number;vz:number;speed:number;active:Vehicle[]}|null=null;
const races=new Races(scene,{
  ground:replica?(x,z)=>replica.walkableHeight(x,z):undefined,
  teleport:foot,
  offerVehicle:(kind,x,z,yaw)=>{const v=raceCar.place(kind,x,z,yaw);ride(v);return v},
  releaseVehicle:()=>{if(car===raceCar)foot(player.x,player.z,player.yaw);raceCar.active=false},
  toast:s=>ui.toast(s),
  result:(title,body,success)=>{modalOpen('raceResult');ui.raceResult(title,body,success)},
});
function startRace(mode:RaceMode,ready=false){
  if(raceReturn||insideRoom()||busRide||water.mode||air.mode||car?.airborne){
    ui.toast('Return to town on foot or in a car to enter an exhibition race.');return;
  }
  if(replica&&!ready){
    const route=replicaRace(mode);
    void warmReplicaAt(route.start.x,route.start.z).then(loaded=>{
      if(loaded)startRace(mode,true);else ui.toast('That race area could not load');
    });
    return;
  }
  raceReturn={fromTown:screen!=='main',x:player.x,y:player.y,z:player.z,yaw:player.yaw,
    floor:replica?.groundAt(player.x,player.z,car?car.bodyHeight+.45:footCeiling),viewYaw,pitch,cockpit,health:player.health,armor:player.armor,hour:weather.hour,
    car,vx:car?.vx??0,vz:car?.vz??0,speed:car?.speed??0,active:traffic.cars.filter(v=>v.active)};
  for(const v of raceReturn.active)v.active=false;
  player.health=100;player.setArmor(0);fixedView='';manual=0;pitch=.19;audio.unlock();
  races.start(mode,replica?replicaRace(mode):undefined,{teleport:true,vehicles:true});playing();
}
function endRace(ready=false){
  const prior=raceReturn;if(!prior)return;
  if(replica&&!ready){
    const destination=prior.fromTown?prior:spawnPose();
    void warmReplicaAt(destination.x,destination.z).then(loaded=>{
      if(loaded)endRace(true);
      else ui.toast('The town tile could not load. Try returning again.');
    });
    return;
  }
  races.abort(true);raceReturn=null;
  for(const v of prior.active)v.active=true;
  const destination=replica&&!prior.fromTown?spawnPose():prior;
  foot(destination.x,destination.z,destination.yaw,prior.floor===undefined?Infinity:prior.floor+.18);
  if(prior.car){Object.assign(prior.car,{vx:prior.vx,vz:prior.vz,speed:prior.speed,...(prior.floor!==undefined?{bodyHeight:prior.floor}:{})});ride(prior.car)}
  player.y=prior.y;player.health=prior.health;player.setArmor(prior.armor);viewYaw=prior.viewYaw;pitch=prior.pitch;cockpit=prior.cockpit;weather.hour=prior.hour;
  if(prior.fromTown)playing();
  else{screen='main';modal='';unlock();audio.pause(true);ui.menu('main',!!readSave());needsDraw=true}
}
const hud:HudState={x:0,z:0,yaw:0,heading:0,district:'Downtown Square',cash:225,health:100,armor:0,stars:0,capture:0,captureLabel:'',vehicle:'',hour:16.15,objective:'',prompt:'',missions:replica?activities.pins:missionPins,target:null};
const viewport=new T.Vector2();
function resize(){
  const pixelRatio=displayDensity(devicePixelRatio,innerWidth,innerHeight,graphicsPreset,graphics.software||legacyGraphicsQuery)*resolution;
  renderer.getSize(viewport);
  if(renderer.getPixelRatio()!==pixelRatio||viewport.x!==innerWidth||viewport.y!==innerHeight)
    renderer.setDrawingBufferSize(innerWidth,innerHeight,pixelRatio);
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
  const airborne=!!(car&&replicaFlight?.isAirborne(car));
  const pose=replicaRooms?.outside??busRide??(water.mode?water.safeExit:air.mode?air.safeExit:airborne?lastFlightGround??spawnPose():player);
  const streetJobId=streetJobs.active?.id;
  const isJobRide=!!streetJobId&&streetJobId===streetJobCarFor&&streetJobCar.active;
  const reports=pursuitReports.count?pursuitReports.save(t):undefined;
  saveGame({version:1,x:pose.x,z:pose.z,yaw:pose.yaw,
    ...(replica&&!activities.interior?{floor:replica.groundAt(pose.x,pose.z,car&&!airborne?car.bodyHeight+.6:footCeiling)}:{}),cash,health:detour?.legacyHealth??player.health,armor:player.armor,hour:weather.hour,stars:wanted.stars,activities:activities.save(),
    vehicle:car?{kind:car.kind,color:car.color,damage:car.damage,odometer:car.odometer,
      ...(replica&&car.takenFromStreet?{stolen:true}:{}),
      ...(car.kind==='Plane'?{aircraftId:car.renderAircraftId??car.id}:{}),
      ...(car.scooter?{scooter:true}:{}),...(isJobRide&&car===streetJobCar?{streetJobId}:{})}:null,
    regional:{story:regionalStory.save(detour?.legacyHealth??player.health),detour:detour?.save()??detourRaw,recreation:recreation.save(),weather:weather.saveRegionalWeather(),fleet:fleet.save(car),outfitter:encounters.save(),
      planning:planning.save(),reactions:reactions.save(),training:training.save(),outdoors:air.save(),landmarks:landmarkFun.save(),wardrobe:{alternateJacket,soloCrew},regionalPursuit,
      ...(wanted.pursuit?{activePursuit:true,pursuit:wanted.savePursuit(),...(atPaintBay()?{paintBayWatched:!insidePaintBay||paintBaySeen}:{})}:{}),
      ...(reports?{pursuitReports:reports}:{}),
      streetJobs:streetJobs.save(),street:{...street.save(peds.walletMask),...(replica?{walletAreas:peds.walletAreas,mappedParked:replicaParked?.receipts(),
        ownedAircraft:[...ownedAircraft],ownedTransit:[...ownedTransit]}:{}),parkedReceipts:traffic.parkedStreetReceipts,...(isJobRide?{
        jobRide:{id:streetJobId,x:streetJobCar.x,z:streetJobCar.z,yaw:streetJobCar.yaw,damage:streetJobCar.damage,odometer:streetJobCar.odometer},
      }:{})}}});
}
function clearResumePose(x:number,z:number,yaw:number,kind?:string,clear?: (x:number,z:number)=>boolean,floor?:number):
  {x:number;z:number;recovered?:boolean}{
  const radius=kind==='Plane'?5.2:kind==='Bike'?.49:kind?1.06:.31,ends=kind==='Plane'?4.7:kind==='Bike'?.65:kind?1.16:0;
  const dx=Math.sin(yaw)*ends,dz=Math.cos(yaw)*ends;
  const recovery=spawnPose();
  const fallback={x:recovery.x,z:recovery.z,recovered:true};
  const inside=(cx:number,cz:number)=>replica?replica.contains(cx,cz,radius+ends):cx>WORLD_WEST+radius+Math.abs(dx)&&cx<WORLD_EDGE-radius-Math.abs(dx)&&
    Math.abs(cz)<WORLD_EDGE-radius-Math.abs(dz);
  const ceiling=floor===undefined?Infinity:floor+.32,vehicle=kind?{kind,yaw}:undefined;
  const fits=(cx:number,cz:number)=>inside(cx,cz)&&(replica?
    safeOutdoorReplica(cx,cz,ceiling,vehicle,floor):
    safeWaterExit(cx,cz)&&(!kind||worldMotion.canPark(kind,cx,city.walkableHeight(cx,cz,ceiling),cz,yaw)))&&(!clear||clear(cx,cz));
  if(!inside(x,z))return fallback;
  for(let pass=0;pass<4;pass++){
    if(!grid.resolve(x,z,radius).hit&&!grid.resolve(x-dx,z-dz,radius).hit&&!grid.resolve(x+dx,z+dz,radius).hit)break;
    const q=grid.resolve(x,z,radius+ends+.06);
    x=q.x;z=q.z;
  }
  if(!fits(x,z)){
    // Some sloped lane exports have valid pedestrian support but need up to 6 m of same-level chassis clearance.
    for(const reach of replica&&kind?[.45,.9,1.5,2.4,4,6]:[.45,.9,1.5,2.4,4])for(let i=0;i<12;i++){
      const angle=yaw+i*Math.PI/6,cx=x+Math.sin(angle)*reach,cz=z+Math.cos(angle)*reach;
      if(fits(cx,cz))return {x:cx,z:cz};
    }
    return fallback;
  }
  return {x,z};
}
let sessionLoading:Promise<void>|null=null;
async function startReady(load:boolean,lock=true,restoreDetour=true,opening?:{story:DetourRuntime}|{freeRoam:true}){
  if(!replica){start(load,lock,restoreDetour,opening);return}
  if(sessionLoading)return sessionLoading;
  const data=load?readSave():null;
  const initial=data??spawnPose();
  sessionLoading=(async()=>{
    const warmed=await replica.warm(initial.x,initial.z);
    if(warmed)replicaApronParking?.focus(initial.x,initial.z);
    const indoorSave=isRoom((data?.activities as {interior?:unknown}|null)?.interior);
    const needsRecovery=!warmed||!!(data&&!indoorSave&&
      clearResumePose(data.x,data.z,data.yaw,data.vehicle?.kind,undefined,data.floor).recovered);
    if(needsRecovery){
      const recovery=spawnPose();
      if(!await replica.warm(recovery.x,recovery.z)){
        if(autoReplica){ui.toast('The replica could not load. Opening the original map.');fallBackToOriginal();return}
        ui.toast('The map could not load. Try again.');return;
      }
    }
    if(!clearSpawn&&(!data||needsRecovery)&&worldMotion){
      const raw=rawSpawnPose(),found=viewClearPose(raw.x,raw.z,raw.yaw);
      if(found)clearSpawn={x:found.x,z:found.z,yaw:found.yaw,y:found.y};
    }
    if(opening&&'story' in opening){
      const garage=REPLICA_DETOUR_MAP.places.garage;
      if(!await replica.warm(garage.x,garage.z)){ui.toast('Torres Repair could not load');return;}
    }
    if(replica.stream)graph.syncReplica(replica.stream.tiles,opening&&'story' in opening?
      REPLICA_DETOUR_MAP.places.garage:needsRecovery?spawnPose():initial);
    start(load,lock,restoreDetour,opening);
  })().finally(()=>{sessionLoading=null});
  return sessionLoading;
}
function start(load:boolean,lock=true,restoreDetour=true,opening?:{story:DetourRuntime}|{freeRoam:true}){
  detourLaunch++;
  resumeDetourWhenClear=false;
  landmarkReview=null;
  const openingStory=opening&&'story' in opening?opening.story:null;
  const initial=spawnPose();
  const data=load?readSave():null;detour?.reset();detourRaw=data?.regional?.detour;
  const freeRoam=!!(opening&&'freeRoam' in opening), storyVehicle=savedDetourMounted();
  if(freeRoam&&savedDetourActive())detourRaw={...detourRaw as object,mode:'off'};
  wanted.set(0);activities.reset();if(!data&&lock){phone.reset();gear.resetForNewGame()}replicaRooms?.close();player.reset();foot(initial.x,initial.z,initial.yaw,replica?initial.y+.12:Infinity);traffic.reset(data?.x??initial.x,data?.z??initial.z);replicaAircraft?.reset();replicaParked?.reset();if(standWorld)replicaAircraft?.refresh(standWorld,data??initial);peds.reset(data?.x??initial.x,data?.z??initial.z);cash=225;saveTimer=0;t=0;weather.hour=16.15;fixedView='';pitch=.19;viewYaw=player.yaw;manual=0;
  replicaShuttles?.reset(regionalLife);replicaWheels?.reset();lastVehicleTheft=null;alarmPulseAt=-Infinity;
  ownedAircraft.clear();ownedTransit.clear();remoteAircraft.clear();remoteTransit.clear();
  pursuitOffenses.reset();pursuitReports.reset();pursuitScanner.reset();scannerCaption='';scannerTime=escapeNotice=pursuitSampleTime=pullOverUntil=0;
  if(!online?.inLobbySession)pursuitReports.load(data?.regional?.pursuitReports,t);
  paintBaySeen=insidePaintBay=hornQueued=ambientSees=false;abandonedSuspect=null;pitAt=-Infinity;
  const wardrobe=data?.regional?.wardrobe as {alternateJacket?:unknown;soloCrew?:unknown}|undefined;
  alternateJacket=wardrobe?.alternateJacket===true;soloCrew=wardrobe?.soloCrew===true;
  gearVisible=false;regionalPursuit=data?.regional?.regionalPursuit===true;
  regionalStory.load(data?.regional?.story);applyLeadAppearance();
  recreation.load(data?.regional?.recreation);weather.resetRegionalWeather();weather.restoreRegionalWeather(data?.regional?.weather);
  encounters.load(data?.regional?.outfitter);encounters.resetMoods();fleet.load(data?.regional?.fleet);if(data)reconcileCargo(gear,fleet);gear.setStowedSupplies(fleet.view(null).trunk);sharedDrive=0;
  planning.load(data?.regional?.planning);reactions.load(data?.regional?.reactions);reactions.setEnabled(true);
  training.load(data?.regional?.training);landmarkFun.load(data?.regional?.landmarks);safeZones.reset();air.load(data?.regional?.outdoors);water.reset();patrol.reset();
  const streetSave=data?.regional?.street as {walletMask?:unknown;walletAreas?:unknown;parkedReceipts?:unknown;mappedParked?:unknown;
    ownedAircraft?:unknown;ownedTransit?:unknown;jobRide?:unknown}|undefined;
  street.load(streetSave,streetPropIds);peds.restoreWallets(streetSave?.walletMask,streetSave?.walletAreas,data??undefined);
  traffic.restoreParkedStreetReceipts(streetSave?.parkedReceipts);
  replicaParked?.restore(streetSave?.mappedParked);
  if(replica&&Array.isArray(streetSave?.ownedAircraft))for(const id of streetSave.ownedAircraft.slice(0,20)){
    if(Number.isInteger(id)&&replicaAircraft?.suppress(id))ownedAircraft.add(id);
  }
  if(replica&&Array.isArray(streetSave?.ownedTransit))for(const id of streetSave.ownedTransit.slice(0,20)){
    if(Number.isInteger(id)&&consumeTransitTheft(id))ownedTransit.add(id);
  }
  streetJobs.load(data?.regional?.streetJobs);streetJobCarFor='';streetView.reset(street.used);
  padImpact=null;padImpactCount=0;
  collisionFixture=false;streetFixtureDriver=null;
  if(data){cash=data.cash;weather.hour=data.hour;player.health=data.health;player.setArmor(data.armor);foot(data.x,data.z,data.yaw,data.floor===undefined?Infinity:data.floor+.18);activities.load(data.activities,!!data.vehicle);
    if(data.regional?.activePursuit!==true){
      if(regionalPursuit&&!activities.active)wanted.setRegionalPressure(data.stars);else wanted.set(data.stars);
    }
    if(activities.interior){
      const {x,z}=activities.moveInterior(data.x,data.z,data.x,data.z);
      if(x!==data.x||z!==data.z)foot(x,z,data.yaw);
    }else{
      const {x,z,recovered}=clearResumePose(data.x,data.z,data.yaw,data.vehicle?.kind,undefined,data.floor);
      const moved=x!==data.x||z!==data.z;
      const floor=recovered?undefined:data.floor,yaw=recovered&&!data.vehicle?initial.yaw:data.yaw;
      const walkView=replica&&!data.vehicle?viewClearPose(x,z,yaw,{floor:recovered?undefined:savedCameraFloor(data,x,z)}):null;
      if(walkView?.clear&&walkView.adjusted)foot(walkView.x,walkView.z,walkView.yaw,walkView.y+.12);
      else if(moved)foot(x,z,yaw,replica?.groundAt(x,z,floor===undefined?Infinity:floor+.4)??Infinity);
      if(data.vehicle&&!(!activities.active&&storyVehicle)){
        const run=streetJobs.active;
        const useAssignment=run&&data.vehicle.streetJobId===run.id&&run.assignment?.kind===data.vehicle.kind;
        const v=useAssignment?streetJobCar.place(data.vehicle.kind,x,z,data.yaw):
          (flightWorld&&data.vehicle.kind==='Plane'?replicaAircraft?.restore(x,z,data.yaw,data.vehicle.color,flightWorld,data.vehicle.aircraftId):null)??
          traffic.offer(data.vehicle.scooter?'Scooter':data.vehicle.kind,x,z,data.yaw);
        if(replica&&v.kind!=='Plane')v.bodyHeight=replica.walkableHeight(x,z,floor===undefined?Infinity:floor+.32);
        v.color=data.vehicle.color;v.damage=data.vehicle.damage;v.odometer=data.vehicle.odometer;
        if(data.vehicle.stolen)v.takenFromStreet=true;
        if(useAssignment){streetJobCarFor=run.id;v.takenFromStreet=true}
        rideAtEntry(v);
      }
    }
    if(data.regional?.activePursuit===true){
      regionalPursuit=!!data.stars&&!activities.active&&!online?.inLobbySession;
      if(regionalPursuit){
        wanted.loadPursuit(data.stars,data.regional?.pursuit,pursuitPoint());
        if(atPaintBay()){insidePaintBay=true;paintBaySeen=data.regional?.paintBayWatched!==false}
      }
    }
  }
  online?.restoreTheftSources();
  placeStreetJobCar(streetSave?.jobRide);
  hasSession=true;if(lock)audio.unlock();playing(lock&&!openingStory);
  if(openingStory){openingStory.open(undefined,'detour',false,undefined,false,true);return}
  ui.toast(data?'Field notes restored':replica?'Bentonville Square · Explore the replica':'Central Avenue · E to take the teal Courier');
  if(restoreDetour&&savedDetourActive()&&!online?.inLobbySession)openDetour(true,'detour',true);else store();
}
function startNewGame(){
  if(online?.inLobbySession){ui.toast('Leave the lobby before starting a solo game');return}
  if(!storyPresentation){void startReady(false);return}
  if(startingDetour)return;
  startingDetour=true;ui.setStoryLoading(true);audio.unlock();
  void loadDetour().then(async story=>{
    if(!online?.inLobbySession)await startReady(false,true,false,{story});
  }).catch(error=>{
    console.warn('Campaign could not load',error);
    ui.toast('The campaign could not open. Please try again.');
  }).finally(()=>{startingDetour=false;ui.setStoryLoading(false)});
}
function pause(){if(!hasSession&&!raceReturn)return;cancelVehicleTheft();store();screen='pause';unlock();pursuitScanner.stop();audio.pause(true);ui.menu('pause',hasSession,!!raceReturn)}
function tuneRadio(direction:-1|1){
  if(screen!=='playing'||!car||car.kind==='Bike')return;
  audio.unlock();audio.cycle(direction);uiTimer=1;
}
function streetClear(x:number,z:number,toX:number,toZ:number){
  const allowed=replica?streetAllowed(x,z)&&streetAllowed(toX,toZ)&&streetAllowed((x+toX)/2,(z+toZ)/2)
    :streetInteractionClear({x,z},{x:toX,z:toZ});
  return allowed&&!sightBlocked(x,z,toX,toZ);
}
const streetAllowed=(x:number,z:number)=>replica?replica.collisionReady(x,z)&&!!replicaSafe?.streetAllowed(x,z):streetActivityAllowed(x,z);
function inSideJobRestrictedScene(){
  return !hasSession||!!raceReturn||activities.active||insideRoom()||safeZones.active||!!detour?.lead||
    training.active||!!busRide||!!water.mode||!!air.mode||!!(car&&replicaFlight?.isAirborne(car))||!!online?.inLobbySession;
}
function streetAvailable(){
  return !inSideJobRestrictedScene()&&streetAllowed(player.x,player.z);
}
function canStartReplicaTheft(){
  return !!replica&&hasSession&&!car&&!raceReturn&&!activities.active&&!insideRoom()&&!safeZones.active&&
    !detour?.lead&&!training.active&&!busRide&&!water.mode&&!air.mode&&player.y<.15&&streetAllowed(player.x,player.z);
}
function nearbyBakedParked(allowed=canStartReplicaTheft()){
  if(!replicaParked||!allowed)return;
  const parked=replicaParked.nearby(player.x,()=>city.walkableHeight(player.x,player.z,footCeiling),player.z);
  if(!parked||!streetAllowed(parked.x,parked.z))return;
  const dx=parked.x-player.x,dz=parked.z-player.z,range=Math.hypot(dx,dz);
  const reach=Math.max(0,(range-1.2)/Math.max(.01,range));
  if(sightBlocked(player.x,player.z,player.x+dx*reach,player.z+dz*reach))return;
  return parked;
}
function canTakeStreet(v:Vehicle){
  return !v.airborne&&streetAvailable()&&streetClear(player.x,player.z,v.x,v.z);
}
const theftStand=(x:number,z:number,vehicle:Vehicle)=>{
  if(!streetAllowed(x,z))return;
  const floor=replica?.groundAt(x,z,vehicle.bodyHeight+.55);
  if(floor===undefined||Math.abs(floor-vehicle.bodyHeight)>.72||!worldMotion.canStand(x,floor,z))return;
  const wet=replica?.stream?.waterAt(x,z);
  if(!wet||wet.surface<floor+.06)return floor;
};
const theftLeg=(from:StreetTakePoint,to:StreetTakePoint,vehicle:Vehicle)=>{
  if(Math.abs(from.y-to.y)>.62||!streetAllowed((from.x+to.x)/2,(from.z+to.z)/2))return false;
  const move=worldMotion.moveActor(from.x,from.y,from.z,to.x,to.y,to.z,traffic.cars);
  return Math.hypot(move.x-to.x,move.z-to.z)<.12&&Math.abs(move.y-to.y)<.18;
};
const parkedClaimVehicle=new Vehicle(-7);
const remoteClaimVehicle=new Vehicle(-8);
traffic.registerReplicaParked(parkedClaimVehicle);
traffic.registerReplicaParked(remoteClaimVehicle);
const adoptedTheftVehicles:Vehicle[]=[];
function theftTarget(vehicle:Vehicle):TheftTarget{
  const {id,kind,x,z,yaw,bodyHeight:y,color:paint,placementGeneration:generation}=vehicle;
  const policeSlot=wanted.units.findIndex(unit=>unit.car===vehicle);
  const source:TheftTarget['source']=policeSlot>=0?{type:'police',id:policeSlot*2,generation}:kind==='Plane'
    ?{type:'aircraft',id}:replicaShuttles?.owns(vehicle)||replicaWheels?.owns(vehicle)
      ?{type:'transit',id}:{type:'traffic',id:traffic.cars.indexOf(vehicle),generation};
  return {source,kind:vehicle.scooter?'Scooter':kind,x,y,z,yaw,paint,speed:vehicle.speed};
}
function makeTheftPlan(vehicle:Vehicle){
  return traffic.planStreetTake(vehicle,player.x,player.z,theftStand,theftLeg);
}
function parkedTheftTarget(parked:ParkedActor):TheftTarget{
  const {id,x,y,z,yaw}=parked;
  return {source:{type:'parked',id},x,y,z,yaw,kind:parkedModelFor(parked),paint:parkedAppearancePaint(parked)};
}
function tryReplicaTheft(){
  if(!canStartReplicaTheft())return false;
  replicaShuttles?.refresh(regionalLife,weather.hour,player.x,player.z,0);
  const local=traffic.findStreetTake(player.x,player.z,v=>!v.airborne&&streetAllowed(v.x,v.z),theftStand,theftLeg);
  const parked=nearbyBakedParked(true);
  const onlineTarget=online?.nearbyTheft(player.x,player.z,4.85,p=>streetAllowed(p.x,p.z));
  if(!local&&!parked&&!onlineTarget)return false;
  const distance=(p:{x:number;z:number})=>(p.x-player.x)**2+(p.z-player.z)**2;
  const normal=traffic.approach(player.x,player.z,false);
  const ranked:{target:TheftTarget;plan:StreetTakePlan|null;parked?:ParkedActor;remote:boolean}[]=[];
  if(local)ranked.push({plan:local,target:theftTarget(local.vehicle),remote:false});
  if(parked){
    const target=parkedTheftTarget(parked);
    parkedClaimVehicle.place(target.kind,target.x,target.z,target.yaw).bodyHeight=target.y;
    ranked.push({plan:makeTheftPlan(parkedClaimVehicle),target,parked,remote:false});
  }
  if(onlineTarget){
    const {kind,x,y,z,yaw,speed=0,source}=onlineTarget;
    const v=remoteClaimVehicle.place(kind,x,z,yaw);
    v.bodyHeight=replica?.groundAt(x,z,y+.65)??y;
    v.traffic=!!onlineTarget.occupied;v.police=source.type==='police';
    v.streetOccupants=!onlineTarget.occupied?0:source.type==='traffic'?trafficOccupants(kind,source.id):1;
    v.speed=speed;
    ranked.push({plan:makeTheftPlan(v),target:onlineTarget,remote:true});
  }
  ranked.sort((a,b)=>distance(a.target)-distance(b.target));
  const available=ranked.find(item=>item.plan);
  if(normal&&(!available||distance(normal.vehicle)+.1<distance(available.target)))return false;
  if(!available?.plan){ui.toast('Move around the vehicle to a clear door');return true}
  const {plan,target,remote}=available;
  if(!available.parked&&!remote&&!vehicleDoorSwingClear(plan.vehicle,plan.side)){
    ui.toast('The door needs more room');return true;
  }
  if(!available.parked&&!remote&&!traffic.reserveStreetTake(plan)){ui.toast('That vehicle is no longer available');return true}
  const locked=available.parked!==undefined&&parkedLockFor(available.parked.id)==='locked';
  vehicleTheft={...available,plan,sequence:new VehicleTheftSequence(locked,plan.occupied,!!online?.inLobbySession),
    routeIndex:0,claimed:false,value:0,driverEjected:false,alarm:false};
  if(inspect){theftPhases.length=0;recordTheftPhase('approach')}
  audio.unlock();uiTimer=1;
  return true;
}
function suppressTheftSource(target:TheftTarget){
  const {type,id,generation}=target.source;
  if(type==='parked'){replicaParked?.removeRemote(id);return}
  if(type==='aircraft'){
    if(!ownedAircraft.has(id)&&replicaAircraft?.find(id)!==car&&replicaAircraft?.suppress(id))remoteAircraft.add(id);
    return;
  }
  if(type==='transit'){
    if(!ownedTransit.has(id)&&consumeTransitTheft(id))remoteTransit.add(id);
    return;
  }
  const vehicle=type==='police'?wanted.units[id/2]?.car:traffic.cars[id];
  if(!vehicle||vehicle===car||!vehicle.active||vehicle.placementGeneration!==generation)return;
  if(vehicleTheft?.plan.vehicle===vehicle)cancelVehicleTheft();
  if(type==='police')wanted.releasePatrol(vehicle);
  vehicle.active=vehicle.traffic=false;
  vehicle.speed=vehicle.vx=vehicle.vz=0;
}
function consumeTransitTheft(id:number,keep=false){
  return replicaShuttles?.consume(regionalLife,id,keep)||replicaWheels?.consume(id,keep);
}
function clearRemoteThefts(){
  replicaParked?.clearRemote();
  for(const id of remoteAircraft)if(!ownedAircraft.has(id))replicaAircraft?.releaseSuppressed(id);
  for(const id of remoteTransit)if(!ownedTransit.has(id)&&!replicaShuttles?.release(regionalLife,id))replicaWheels?.release(id);
  remoteAircraft.clear();remoteTransit.clear();
}
function cancelVehicleTheft(notice?:string){
  const attempt=vehicleTheft;
  if(!attempt)return;
  vehicleTheft=null;
  if(!attempt.parked&&!attempt.remote)traffic.cancelStreetTake(attempt.plan);
  if(attempt.claimed&&!attempt.vehicle)suppressTheftSource(attempt.target);
  if(notice)ui.toast(notice);
  uiTimer=1;
}
function chooseTheftMethod(method:BreakInMethod){
  const attempt=vehicleTheft;
  if(!attempt?.sequence.choose(method))return;
  recordTheftPhase('unlocking');
  player.streetGesture(method==='window'?'breakWindow':'latch');
  uiTimer=1;
}
function recordTheftPhase(phase:TheftPhase){
  if(inspect)theftPhases.push({phase,at:t,x:player.x,z:player.z});
}
function theftPhaseChanged(attempt:ReplicaTheft){
  const {sequence,plan,target}=attempt;
  recordTheftPhase(sequence.phase);
  uiTimer=1;
  switch(sequence.phase){
    case 'claiming':
      void online?.claimTheft(target).then(allowed=>{
        if(vehicleTheft!==attempt){if(allowed)suppressTheftSource(target);return}
        if(!allowed){cancelVehicleTheft('That ride is unavailable in this lobby');return}
        attempt.claimed=true;
        if(sequence.confirmClaim())theftPhaseChanged(attempt);
      }).catch(()=>{if(vehicleTheft===attempt)cancelVehicleTheft('The lobby could not reserve this ride')});
      break;
    case 'opening': {
      if(!attempt.parked&&!attempt.remote&&!traffic.openStreetTake(plan,t)){
        cancelVehicleTheft('The door is blocked');return;
      }
      if(sequence.method==='window'){
        const angle=target.yaw;
        const dx=plan.side*Math.cos(angle),dz=-plan.side*Math.sin(angle);
        const shape=bodyStyles[target.kind as keyof typeof bodyStyles]??bodyStyles.Courier;
        (theftShards??=new TheftWindowShards(scene)).show(target.x+dx*shape.width*.43,target.y+shape.belt+.22,target.z+dz*shape.width*.43,dx,dz);
        audio.impact(.85,'glass');
      }else{
        if(sequence.method!=='bypass')player.streetGesture('latch');
        audio.impact(.14,'wall',.45);
      }
      break;
    }
    case 'ejecting':
      player.streetGesture('pull');
      break;
    case 'boarding':
      player.streetGesture('climbIn');
      break;
  }
}
function materializeRemoteTheft(attempt:ReplicaTheft){
  const {target,plan}=attempt;
  let vehicle=adoptedTheftVehicles.find(v=>!v.active||!v.occupied&&Math.hypot(v.x-player.x,v.z-player.z)>180);
  if(!vehicle){
    if(adoptedTheftVehicles.length>=6)return;
    vehicle=new Vehicle(3400+adoptedTheftVehicles.length);
    adoptedTheftVehicles.push(vehicle);traffic.cars.push(vehicle);
  }
  vehicle.place(target.kind,target.x,target.z,target.yaw);
  vehicle.bodyHeight=plan.vehicle.bodyHeight;
  vehicle.color=target.paint??plan.vehicle.color;
  if(target.source.type==='aircraft')vehicle.renderAircraftId=target.source.id;
  vehicle.police=target.source.type==='police';
  vehicle.traffic=plan.occupied;vehicle.streetOccupants=plan.occupied?1+plan.passengers.length:0;
  return vehicle;
}
function commitReplicaTheft(attempt:ReplicaTheft){
  const {plan,parked,remote,sequence}=attempt;
  let result:ReturnType<Traffic['commitStreetTake']>=null;
  if(parked){
    const v=replicaParked?.take(parked);
    if(v){
      v.takenFromStreet=true;
      if(vehicleDoorSwingClear(v,plan.side))v.beginDriverExit(t,plan.side);
      result={vehicle:v,taking:true,label:v.kind,stolenValue:traffic.stolenValueFor(v)};
    }
  }else if(remote){
    const v=materializeRemoteTheft(attempt);
    if(v){
      result=traffic.commitAdoptedStreetTake(plan,v,t);
      if(!result)v.active=false;
    }
  }else result=traffic.commitStreetTake(plan,player.x,player.z,t);
  if(!result){cancelVehicleTheft('The vehicle moved or the door is blocked');return false}
  const {vehicle:v,stolenValue,witness}=result;
  if(attempt.target.source.type==='aircraft')ownedAircraft.add(attempt.target.source.id);
  if(attempt.target.source.type==='transit'){
    ownedTransit.add(attempt.target.source.id);
    consumeTransitTheft(attempt.target.source.id,true);
  }
  if(v.police)wanted.releasePatrol(v);
  if(streetFixtureDriver===v){streetFixtureDriver=null;collisionFixture=false}
  attempt.vehicle=v;
  attempt.value=stolenValue;
  attempt.driverEjected=plan.occupied;
  attempt.alarm=!!(sequence.method&&theftAlarm(parked?.id??v.id,sequence.method));
  const minimum=theftMinimumStars(v.kind,plan.police);
  if(attempt.alarm){
    audio.vehicleHorn();alarmPulseAt=t+.52;
    ui.toast('Vehicle alarm · neighbors may call it in');
  }
  raiseStreetWanted(minimum,'vehicle-taking');
  const owner=witness??(attempt.alarm?{id:`alarm-${v.id}`,kind:'owner',name:'Vehicle owner',x:v.x,z:v.z} as const:undefined);
  if(pursuitEnabled())reportPursuit({kind:'vehicle-taking',minor:false,heat:.50},owner);
  else reportIncident('vehicle',owner?[owner]:[],v);
  return true;
}
function tickReplicaTheft(dt:number){
  const attempt=vehicleTheft;
  if(!attempt)return;
  if(!canStartReplicaTheft()||attempt.parked&&!attempt.vehicle&&!replicaParked?.find(attempt.parked.id)){
    cancelVehicleTheft();return;
  }
  const {sequence,plan}=attempt;
  let point=plan.route[attempt.routeIndex]??plan.door;
  if(sequence.phase==='approach'&&attempt.routeIndex<plan.route.length&&Math.hypot(point.x-player.x,point.z-player.z)<.10){
    attempt.routeIndex++;
    point=plan.route[attempt.routeIndex]??plan.door;
  }
  const {vehicle}=plan;
  const look=sequence.phase==='approach'&&Math.hypot(point.x-player.x,point.z-player.z)>.23
    ?Math.atan2(point.x-player.x,point.z-player.z):Math.atan2(vehicle.x-player.x,vehicle.z-player.z);
  player.walkToVehicle(dt,point.x,point.z,look);
  const move=solveOutdoorWalk();player.x=move.x;player.z=move.z;
  player.finishWalk(dt);
  if(!manual)viewYaw+=angleDelta(viewYaw,look)*-Math.expm1(-dt*3.4);
  const previousPhase=sequence.phase;
  const atDoor=attempt.routeIndex>=plan.route.length&&Math.hypot(plan.door.x-player.x,plan.door.z-player.z)<.19;
  const next=sequence.step(dt,atDoor);
  if(next==='timeout'){cancelVehicleTheft(previousPhase==='choice'?'Break-in canceled':'Could not reach the vehicle door');return}
  if(next==='commit'&&!commitReplicaTheft(attempt))return;
  if(previousPhase!==sequence.phase)theftPhaseChanged(attempt);
  if(next==='finish'&&attempt.vehicle){
    const v=attempt.vehicle;
    vehicleTheft=null;
    ride(v);
    if(v.occupied){
      lastVehicleTheft={id:v.id,parkingId:attempt.parked?.id,driverEjected:attempt.driverEjected,paint:v.color,kind:v.kind,
        method:sequence.method,alarm:attempt.alarm,source:attempt.target.source.type,side:plan.side,startSpeed:plan.motion};
      streetRideReward(v,attempt.value);
    }
    uiTimer=1;
  }
}
function driverDoorClear(v:Vehicle){
  if(!vehicleDoorSwingClear(v,-1))return false;
  const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw);
  const exitX=v.x-cos*1.34+sin*.13,exitZ=v.z+sin*1.34+cos*.13;
  const floor=city.walkableHeight(exitX,exitZ,v.bodyHeight+.34);
  return worldMotion.canStand(exitX,floor,exitZ);
}
function vehicleDoorSwingClear(v:Vehicle,side:-1|1){
  if(v.kind==='Bike'||v.kind==='Plane')return true;
  const {width,front,rear,roof}=bodyStyles[v.kind as keyof typeof bodyStyles]??bodyStyles.Courier;
  const bus=v.kind==='Bus',sin=Math.sin(v.yaw),cos=Math.cos(v.yaw),hinge=bus?3.63:front+.15;
  const length=bus?1.12:hinge-Math.max(rear+.08,hinge-1.02);
  const x=v.x+side*cos*width/2+sin*hinge,z=v.z-side*sin*width/2+cos*hinge;
  for(const height of [.52,.8,1.08,Math.min(roof,1.36)]){
    const y=v.bodyHeight+height;
    for(const angle of [0,.34,.68,1.02]){
      const across=side*length*Math.sin(angle),along=-length*Math.cos(angle);
      if(worldMotion.cameraFraction(x,y,z,x+cos*across+sin*along,y,z-sin*across+cos*along,traffic.cars,v)<1)return false;
    }
  }
  return true;
}
function streetRideReward(v:Vehicle,value:number){
  const assignment=v===streetJobCar?streetJobs.active?.assignment:undefined;
  if(!assignment)cash+=value;
  ui.toast(`${v.scooter?'Scooter':v.kind} taken · ${assignment?`Value $${assignment.value}`:`+$${value}`}`);
  store();
}
function streetActor(interact=false,escaped=false,checkpointAllowed=true){
  return {x:player.x,z:player.z,vehicleKind:car?.scooter?'Scooter':car?.kind,
    jobVehicle:car===streetJobCar&&streetJobCarFor===streetJobs.active?.id,stars:wanted.stars,interact,escaped,checkpointAllowed};
}
function streetJobRows(){
  const {active,rows}=streetJobs.view();
  return rows.map(row=>active?.id===row.id&&active.target?{...row,location:active.target}:row);
}
function raiseStreetWanted(minimum=0,kind:PursuitOffense['kind']='vandalism'){
  if(pursuitEnabled()){
    const offense=pursuitOffenses.report(kind,undefined,false);
    if(offense)raisePursuit(offense.heat,true);
    if(minimum>wanted.stars){regionalPursuit=true;wanted.restorePursuit(minimum,pursuitPoint())}
    uiTimer=1;
    return;
  }
  const next=Math.max(minimum,Math.min(3,wanted.stars+1));
  regionalPursuit=true;
  if(next>wanted.stars)wanted.setRegionalPressure(next);
  else wanted.clearTime=0;
  uiTimer=1;
}
function policeLead(){
  if(!car)return;
  const sin=Math.sin(car.yaw),cos=Math.cos(car.yaw);
  let gap=13, lead:Vehicle|undefined;
  for(const {car:other} of wanted.units){
    if(!other.active||!other.police||other===car)continue;
    const dx=other.x-car.x,dz=other.z-car.z;
    const forward=dx*sin+dz*cos;
    if(forward<=0||forward>=gap+4.2||Math.abs(dx*cos-dz*sin)>2.2||Math.cos(other.yaw-car.yaw)<.68)continue;
    gap=Math.max(0,forward-4.2);lead=other;
  }
  return lead&&{gap,closing:car.speed-lead.speed,police:true};
}
function observePursuit(dt:number){
  pursuitSampleTime+=dt;
  if(pursuitSampleTime+1e-7<pursuitTuning.observationInterval)return;
  const step=pursuitSampleTime; pursuitSampleTime=0;
  const point=pursuitPoint(),available=pursuitEnabled();
  const road=available?(graph.replica?graph.replicaRoadObservation(point.x,point.z,point.yaw,t):pursuitRoadObservation(point.x,point.z,point.yaw,t)):undefined;
  ambientSees=available&&!!wanted.stars&&ambientWitness(point);
  const lead=available?policeLead():undefined;
  const honk=hornQueued;hornQueued=false;
  if(wanted.lastReported&&(wanted.phase==='closing'||wanted.phase==='boxed'))pullOverUntil=t+pursuitTuning.stopWindow;
  const resisting=!!wanted.lastReported&&t<pullOverUntil&&
    (car?input.driving.throttle>.36:player.speed>3.5);
  for(const offense of pursuitOffenses.update(step,{...point,...road,driving:!!car,safe:!available,lead,resisting,honk,
    honkAtPolice:honk&&ambientWitness(point)})){
    const observed=offense.kind==='tailgating'||offense.kind==='horn-harassment'||offense.kind==='resisting';
    reportPursuit(offense,undefined,observed);
  }
}
function atPaintBay(){
  const bay=replica?{x:933.69,z:-609.27,radius:7}:pursuitTuning.resprayBay;
  return !!car&&car.kind!=='Bike'&&(car.x-bay.x)**2+(car.z-bay.z)**2<bay.radius**2;
}
function canRequestRespray(){return !!wanted.lastReported&&atPaintBay()&&pursuitEnabled()}
function paintBayWitnessed(){
  const point=pursuitPoint();
  return wanted.tracksSuspect||wanted.witnesses(point.x,point.z,true)||ambientWitness(point);
}
function respray(){
  if(!car||!canRequestRespray())return false;
  if(Math.abs(car.speed)>pursuitTuning.respraySpeed)ui.toast('Come to a stop in the paint bay first.');
  else if(!insidePaintBay||paintBaySeen||paintBayWitnessed())ui.toast('Patrol saw this approach. Motor Works is unavailable.');
  else if(cash<pursuitTuning.resprayFee)ui.toast(`A respray costs $${pursuitTuning.resprayFee}.`);
  else{
    car.color=paints[(paints.indexOf(car.color)+1)%paints.length];
    cash-=pursuitTuning.resprayFee;
    wanted.set(0);patrol.reset();pursuitReports.reset();regionalPursuit=false;
    showPursuitEscape();
    ui.toast('Motor Works respray complete · Patrol lost the vehicle.');
    advanceStreetJob(0,true);
    store();
  }
  uiTimer=1;
  return true;
}
function canSubmitToPatrol(){
  return !car?.airborne&&!!wanted.lastReported&&pursuitEnabled()&&(wanted.phase==='closing'||wanted.phase==='boxed')&&Math.abs(car?.speed??player.speed)<1.6;
}
function applyStreetJob(change:StreetJobChange|null){
  if(!change)return false;
  const job=streetJobCatalog.find(entry=>entry.id===change.job);
  if(change.wanted)raiseStreetWanted(change.wanted);
  if(change.payout){cash+=change.payout;ui.toast(`${job?.name??'Side job'} complete · +$${change.payout}`)}
  else if(change.failed)ui.toast(`${job?.name??'Side job'} ended · Start again from Side Jobs`);
  else ui.toast(streetJobs.active?.objective??'Side job checkpoint saved');
  store();uiTimer=1;
  return true;
}
function advanceStreetJob(dt:number,escaped=false){
  if(streetJobs.active){
    if(replica&&streetJobs.active.assignment&&streetJobs.active.id!==streetJobCarFor)placeStreetJobCar();
    applyStreetJob(streetJobs.update(dt,streetActor(false,escaped,streetAvailable())));
  }
}
function placeStreetJobCar(raw?:unknown){
  const run=streetJobs.active, assignment=run?.assignment;
  if(!run||!assignment||car===streetJobCar)return;
  const saved=raw&&typeof raw==='object'?raw as {id?:unknown;x?:number;z?:number;yaw?:number;damage?:number;odometer?:number}:null;
  const last=saved?.id===run.id&&typeof saved.x==='number'&&typeof saved.z==='number'&&typeof saved.yaw==='number'&&
    Number.isFinite(saved.yaw)&&streetAllowed(saved.x,saved.z)&&
    worldMotion.canPark(assignment.kind,saved.x,city.walkableHeight(saved.x,saved.z),saved.z,saved.yaw)?saved:null;
  const x=last?.x??assignment.point.x,z=last?.z??assignment.point.z,yaw=last?.yaw??assignment.yaw;
  const floor=replica?.groundAt(x,z);
  if(replica&&(floor===undefined||!worldMotion.canPark(assignment.kind,x,floor,z,yaw)))return;
  streetJobCar.place(assignment.kind,x,z,yaw);
  if(floor!==undefined)streetJobCar.bodyHeight=floor;
  if(run.stageIndex>0)streetJobCar.takenFromStreet=true;
  if(last){
    if(Number.isFinite(last.damage))streetJobCar.damage=clamp(last.damage!,0,100);
    if(Number.isFinite(last.odometer))streetJobCar.odometer=Math.max(0,last.odometer!);
  }
  streetJobCarFor=run.id;
}
function streetJobPhoneAction(id:string){
  if(id.startsWith('map:')){
    const row=streetJobRows().find(job=>job.id===id.slice(4));
    if(row)mapWaypoint({...row.location,name:row.name});
    return;
  }
  if(!streetAvailable()||wanted.stars){
    ui.toast('Stop in an ordinary street outside to change side jobs.');
    return;
  }
  if(id==='leave'){
    const run=streetJobs.active;
    if(streetJobs.cancel()){
      if(run?.assignment&&streetJobCarFor===run.id){
        if(car!==streetJobCar)streetJobCar.active=false;
        streetJobCarFor='';
      }
      store();ui.toast('Side job left');
    }
    return;
  }
  if(!id.startsWith('start:'))return;
  const job=streetJobCatalog.find(entry=>entry.id===id.slice(6));
  if(car===streetJobCar&&job&&'assignment' in job){ui.toast('Step out before starting another vehicle retrieval');return}
  if(job&&streetJobs.start(job.id)){
    placeStreetJobCar();phone.close();
    store();ui.toast(streetJobs.active?.name??'Side job started');
  }
}
const streetPropPrompt=(prop:StreetProp)=>prop.kind==='blaster'?`Pick up ${prop.name}`:prop.kind==='shop'?
  `Take ${prop.item??'small item'} · $${prop.value??0}`:prop.kind==='bench'?'Tip the bench':prop.kind==='mailbox'?'Tip the post box':'Knock over the bin';
function findStreetProp(allowed=streetAvailable()){
  if(car||!allowed)return null;
  const prop=streetView instanceof ReplicaStreetNetwork?
    streetView.nearest(player.x,player.z,street.used):nearestStreetProp(player.x,player.z,street.used,2.4,mappedStreetProps);
  return prop&&streetClear(player.x,player.z,prop.x,prop.z)?prop:null;
}
function takeStreetProp(prop:StreetProp){
  if(!street.ready(t)||!street.take(prop.id))return true;
  street.cooldown(t);
  if(prop.kind==='blaster'){
    street.hasBlaster=true;
    ui.toast(`${prop.name} collected · N to send a glow pulse`);
  }else{
    raiseStreetWanted(0,prop.kind==='shop'?'shoplifting':'vandalism');
    if(prop.kind==='shop'){
      const value=prop.value??0;cash+=value;
      ui.toast(`${prop.name} · ${prop.item??'Small item'} taken · +$${value}`);
    }else{
      streetView.topple(prop.id,t);
      ui.toast(`${prop.name} tipped · Patrol alerted`);
    }
  }
  store();uiTimer=1;
  return true;
}
function streetPeopleAction(kind:'wallet'|'punch'|'shove'|'pulse'){
  if(car||!streetAvailable()||!street.ready(t))return;
  const actor={x:player.x,z:player.z,yaw:kind==='pulse'?viewYaw:player.yaw};
  const blocked=(x:number,z:number,toX:number,toZ:number)=>!streetClear(x,z,toX,toZ);
  if(kind==='wallet'){
    const taken=peds.wallet(actor,streetAllowed,blocked);
    if(!taken){ui.toast('No wallet in reach');return}
    cash+=taken.value;street.cooldown(t);raiseStreetWanted(0,'vehicle-taking');
    ui.toast(`Wallet taken · +$${taken.value}`);
  }else{
    player.streetGesture(kind);
    street.cooldown(t,kind==='pulse'?.9:.62);
    if(replica&&kind==='pulse'){
      const officers=[...wanted.units.filter(unit=>unit.foot).map(unit=>unit.ped),...ambientPatrols];
      let target=peds.glowTarget(actor,streetAllowed,blocked);
      let distance=target?Math.hypot(target.x-actor.x,target.z-actor.z):8;
      const sin=Math.sin(actor.yaw),cos=Math.cos(actor.yaw);
      for(const person of [...officers,...contactsAt.map(contact=>contact.ped)]){
        if(!person.active||person.stun>0||person.cop&&!wanted.stars&&!ambientPatrols.includes(person))continue;
        const dx=person.x-actor.x,dz=person.z-actor.z,reach=Math.hypot(dx,dz);
        if(reach>=distance||reach<.1||dx*sin+dz*cos<reach*.82||blocked(actor.x,actor.z,person.x,person.z))continue;
        distance=reach;target=person;
      }
      if(target){
        impactCues.glowHit(target,actor.yaw);
        streetView.emitPulse(actor,target,t);
        if(target.cop)raisePursuit(pursuitTuning.officerStrike,true);
        else raiseStreetWanted();
        ui.toast(target.cop?'Officer dazed · More units responding':'Neighbor dazed · Patrol alerted');
        store();uiTimer=1;
        return;
      }
    }
    const target=peds.strike(actor,kind,streetAllowed,blocked);
    if(kind==='pulse'){
      let end=target?.ped as {x:number;z:number}|undefined;
      if(!end){
      end=actor;
        for(let reach=1;reach<=8;reach++){
          const point={x:actor.x+Math.sin(actor.yaw)*reach,z:actor.z+Math.cos(actor.yaw)*reach};
          if(!streetClear(actor.x,actor.z,point.x,point.z))break;
          end=point;
        if(traffic.cars.some(vehicle=>vehicle.active&&vehicle.police&&vehicleContains(vehicle,point.x,point.z,.2))){
          raisePursuit(pursuitTuning.officerStrike,true);
          ui.toast('Patrol vehicle tagged · More units are responding.');
          store();uiTimer=1;
          break;
        }
        }
      }
      streetView.emitPulse(actor,end,t);
    }
    if(!target)return;
    raiseStreetWanted();
    ui.toast('Neighbor dazed · Patrol alerted');
  }
  store();uiTimer=1;
}
const streetPedMovement={
  canMove:(x:number,z:number,toX:number,toZ:number,support?:number,supportCeiling?:number)=>{
    const y=city.walkableHeight(x,z),ceiling=y+.31;
    // The highest surface below the tested ceiling is also the highest
    // below a lower ceiling that still clears it. Raised decks and ledges
    // outside that interval keep the separate capsule endpoint query.
    const end=support!==undefined&&supportCeiling!==undefined&&
      support+.001<=ceiling&&ceiling<=supportCeiling?support:city.walkableHeight(toX,toZ,ceiling);
    const pose=worldMotion.moveActor(x,y,z,toX,end,toZ,traffic.cars);
    return streetAllowed(toX,toZ)&&Math.hypot(pose.x-toX,pose.z-toZ)<.03;
  },
  pushback:()=>{if(!car&&streetAvailable())player.streetGesture('recoil')},
  vehicles:traffic.cars,
};
function action(a:string,v?:number|string){
  if(a==='world-map'&&(v==='replica'||v==='legacy')){
    store();const next=new URL(location.href);next.searchParams.set('map',v);next.searchParams.delete('join');location.assign(next);return;
  }
  if(a==='reload'){location.reload();return}
  if(!physics||startingDetour)return;
  if(Object.hasOwn(streetControlKeys,a)){key(streetControlKeys[a as keyof typeof streetControlKeys]);return}
  if(a==='phone'){openPhone();return}
  if(a==='detour-crew'){key('CrewWheel');return}
  if(a==='hudMap'||a==='hudSeat'){key(a==='hudMap'?'KeyM':'KeyE');return}
  if(a==='radioPrevious'||a==='radioNext'){tuneRadio(a==='radioPrevious'?-1:1);return}
  if(a==='online'){openOnline();return}
  if(a==='detour-start'||a==='detour-restart'||a==='detour-continue'){openDetour(a==='detour-continue');return}
  if(a==='continueOutcome'){continueOutcome();return}
  if(a==='winter'){winterEnabled=Number(v)===1;try{localStorage.setItem('ozark-after-hours.winter-lights',winterEnabled?'on':'off')}catch{}needsDraw=true;return}
  if(a==='mute'){audio.toggleMute(Number(v)===1);ui.setAudioMuted(audio.muted);if(audio.muted)pursuitScanner.stop();return}
  if(a==='pursuit-difficulty'&&typeof v==='string'&&Object.hasOwn(pursuitDifficulties,v)){
    pursuitDifficulty=v as PursuitDifficulty;wanted.setDifficulty(pursuitDifficulty);ui.setPursuitDifficulty(pursuitDifficulty);
    try{localStorage.setItem(pursuitDifficultyKey,v)}catch{}
    return;
  }
  if(a==='story-voice'){
    storyVoiceEnabled=Number(v)===1;
    try{localStorage.setItem(storyVoiceKey,storyVoiceEnabled?'on':'off')}catch{}
    detour?.setVoiceEnabled(storyVoiceEnabled);ui.setStoryVoiceEnabled(storyVoiceEnabled);
    return;
  }
  if(a==='firstAid'){if(screen==='playing'&&canUseGear())gear.useSupply('medkit');return}
  if(a==='repairGear'){if(screen==='playing'&&canUseGear()&&car)gear.useSupply('repair');return}
  if(a==='pulseGear'){if(screen==='playing'&&combatOK()&&!car)gear.usePulse();return}
  if(a==='shopRecreation'){if(screen==='playing'&&activities.interior==='shop')openRecreation('shop');return}
  if(a==='closeGear'){playing();return}
  if(a==='endRace'){endRace();return}
  const mode=raceModes.find(r=>a===`race-${r.id}`);
  if(mode){startRace(mode.id);return}
  if(a==='new'){startNewGame();return}
  if(a==='continue'){if(online?.inLobbySession&&hasSession)playing();else void startReady(true);return}
  if(a==='free-roam'){
    if(online?.inLobbySession)ui.toast('Leave the lobby before starting solo free roam');
    else void startReady(!!readSave(),true,false,{freeRoam:true});
    return;
  }
  if(a==='resume'||a==='mapClose'){playing();return}
  if(a==='quality'&&isGraphicsPreset(v)){
    graphicsPreset=v;legacyGraphicsQuery=false;saveGraphicsPreset(v);
    renderer.shadowMap.type=!graphics.software&&(v==='high'||v==='ultra')?T.PCFSoftShadowMap:T.PCFShadowMap;
    scene.traverseVisible(object=>{
      const mesh=object as T.Mesh;
      if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material])if(material)material.needsUpdate=true;
    });
    const profile=getGraphicsProfile(v,graphics.software);
    const replicaSun=replicaMode&&graphics.software&&(v==='high'||v==='ultra');
    const enabled=!!profile.shadows||replicaSun;
    weather.softwareReplicaShadows(replicaSun);
    quality=profile.quality;autoResolution=false;resolution=profile.resolution;distance=profile.distance;
    city.surfaceQuality(v==='high'||v==='ultra');
    replica?.softwareQuality(v==='low',v==='high'||v==='ultra');
    applyRealism(configuredRealism(v,false));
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
  if(a==='quit'){detourLaunch++;resumeDetourWhenClear=false;store();screen='main';unlock();pursuitScanner.stop();audio.pause(true);ui.menu('main',!!readSave());snap=needsDraw=true;return}
  if(a==='buy'){playing();activities.buy(Number(v));return}
  if(a==='fitArmor'&&screen==='modal'&&modal==='garage'&&activities.interior==='garage'){
    player.setArmor(100);playing();ui.toast('Protective padding fitted · Armor 100%');store();return
  }
  if(a==='retry'){playing();activities.retry();return}
  if(a==='dismiss'){playing();activities.dismiss();return}
}
function key(code:string){
  if(screen==='phone'){
    if(code==='KeyU'||code==='KeyP'||code==='Escape')phone.close();
    return
  }
  if(code==='CrewConfirm'){detour?.confirmCrew();return}
  if(vehicleTheft&&screen==='playing'){
    if(code==='KeyE')chooseTheftMethod('bypass');
    else if(code==='KeyF')chooseTheftMethod('window');
    else if((code==='Escape'||code==='KeyP')&&!vehicleTheft.claimed&&!vehicleTheft.vehicle&&vehicleTheft.sequence.phase!=='claiming')
      cancelVehicleTheft('Vehicle entry canceled');
    return;
  }
  if(code==='KeyU'){openPhone();return}
  if(code==='Escape'||code==='KeyP'){if(screen==='playing')pause();else if(screen==='map'||screen==='pause')playing();else if(screen==='modal'){if(modal==='recreation')recUI.close();else if(modal==='raceResult')endRace();else if(modal==='outcome')continueOutcome();else if(modal==='detour')detour?.closeDialog();else{playing();activities.dismiss()}}return}
  if(code==='KeyM'&&hasSession&&(screen==='map'||screen==='playing')){if(screen==='map'){playing();return}screen='map';unlock();ui.map(true);pursuitScanner.stop();audio.pause(true);return}
  if(screen!=='playing')return;
  if(code==='KeyJ'){chooseLead();return}
  if(code==='KeyI'&&detour?.lead){detour.meetUp();return}
  if((code==='CrewWheel'||code==='KeyH'&&storyPresentation)&&detour?.lead&&!detourBusy()){detour.crewWheel();return}
  if(busRide){if(code==='KeyF')ui.toast(`Next stop · ${busRide.ride.destination.name}`);return}
  if(water.mode||air.mode){
    if(code==='KeyF'){
      if(water.mode){
        const next=water.leave(true,safeWaterExit);
        if(next)finishWaterExit(next);
      }else{
        const next=air.abort();
        if(next){foot(next.x,next.z,next.yaw);store();ui.toast('Back at the launch area')}
      }
    }else if(code==='Space'&&air.mode)air.deploy();
    return;
  }
  if(fixedView||landmarkReview){fixedView='';landmarkReview=null;snap=true}
  if(raceReturn&&(code==='KeyE'||code==='KeyF'))return;
  if(code==='KeyX'&&car&&car.kind!=='Bus'&&replicaFlight&&flightWorld){
    const result=replicaFlight.toggle(car,flightWorld);
    if(result==='launched'){
      const {bodyHeight,pitch,roll}=car;
      physics.detach();
      Object.assign(car,{bodyHeight,pitch,roll});
      ui.toast(VEHICLE_FLIGHT_HINT);
    }
    else if(result==='landing')ui.toast('Landing assist · steer toward open ground');
    else if(result==='plane')ui.toast(VEHICLE_FLIGHT_HINT);
    else if(result==='held')ui.toast('Move to clear ground before taking off');
    return;
  }
  if(code==='KeyE'){
    if(car){if(Math.abs(car.speed)>8){ui.toast('Slow down to step out');return}exitVehicle(car);return}
    if(insideRoom()||pendingStreetSeat)return;
    if(replica&&tryReplicaTheft())return;
    if(replica){
      const parked=replicaParked?.nearby(player.x,()=>city.walkableHeight(player.x,player.z,footCeiling),player.z);
      const blockedPlace=replicaSafe?.placeAt(player.x,player.z)
        ??(parked?replicaSafe?.placeAt(parked.x,parked.z):null);
      if(blockedPlace&&(parked||traffic.approach(player.x,player.z,false))){
        ui.toast(`Safe zone · Vehicles stay parked at ${blockedPlace.name}.`);
        return;
      }
    }
    const seat=traffic.approach(player.x,player.z,replica?false:canTakeStreet);
    if(!seat)return;
    const movedDriver=seat.taking&&seat.vehicle.traffic&&seat.vehicle.kind!=='Bike';
    if(movedDriver&&!driverDoorClear(seat.vehicle)){ui.toast('The door needs more room');return}
    const boarded=traffic.takeSeat(seat.vehicle,player.x,player.z,t);
    if(!boarded)return;
    const {vehicle:v,stolenValue,witness}=boarded;
    if(replica&&stolenValue&&v.police)wanted.releasePatrol(v);
    if(streetFixtureDriver===v){streetFixtureDriver=null;collisionFixture=false}
    if(witness&&!pursuitEnabled())reportIncident('vehicle',[witness],v);
    if(movedDriver){player.streetGesture('pull');pendingStreetSeat={vehicle:v,at:t+.32,value:stolenValue}}
    else ride(v);
    audio.unlock();
    if(stolenValue){
      raiseStreetWanted(0,'vehicle-taking');
      if(!movedDriver)streetRideReward(v,stolenValue);
    }else ui.toast(v.scooter?'Electric scooter · W to move':v.kind==='Bike'?'Trail bike · W to pedal':`${v.kind} · C for driver view`);
    uiTimer=1;
  }else if(code==='KeyF'){
    if(replicaRooms?.active){
      const spot=replicaRooms.activityAt(player.x,player.z);
      if(spot){landmarkActivity(spot.id,spot.where);uiTimer=1;return;}
      if(interactReplicaDoor())return;
    }
    if(respray())return;
    if(canSubmitToPatrol()){respawn('Busted');return}
    const spot=safeZones.active&&!car&&!activities.interior&&!activities.active&&outdoorStation(player.x,player.z);
    if(spot){landmarkActivity(spot.id,safeZones.current!.name);uiTimer=1;return}
    if(!activities.active&&!insideRoom()&&detour?.interact())return;
    if(streetJobs.active&&streetAvailable()&&streetJobs.approach(streetActor())&&applyStreetJob(streetJobs.update(0,streetActor(true))))return;
    const prop=findStreetProp();
    if(prop&&takeStreetProp(prop))return;
    const planned=!safeZones.active&&!activities.active&&wanted.stars&&planningResult(planning.advance(planningActor()));
    if(!planned&&!activities.interact()&&!interactReplicaDoor()&&canUseGear()&&!car){
      const plan=!safeZones.active&&!activities.active&&planningResult(planning.advance(planningActor()));
      const practice=!plan&&!activities.active&&training.interact(trainingActor()).kind!=='idle';
      const relay=!plan&&!practice&&!activities.active&&!safeZones.active&&regionalStory.interact(storyActor());
      const person=nearbyContacts()[0];
      if(relay){cash+=relay.cash;ui.toast(relay.text);if(relay.kind!=='blocked')store()}
      else if(!plan&&!practice){
        if(person){if(regionalStory.bond('greet',0,person.id as BondContact))store();openPhone();phone.openContact(person.id)}
        else if(!activities.active&&!beginOutdoor('swim')&&!beginOutdoor('skydive')&&!boardBus())gear.interact(player);
      }
    }
    uiTimer=1
  }
  else if(code==='KeyH'&&activities.interior==='shop'&&!car)openRecreation('shop')
  else if(code==='KeyH'&&activities.interior==='home'&&!car&&!detour?.lead){alternateJacket=!alternateJacket;applyLeadAppearance();ui.toast('Jacket changed');store()}
  else if(code==='KeyT'&&combatOK()&&!car){const res=encounters.takedown(encounterActor(),peds.list);if(res.text)ui.toast(res.text)}
  else if(code==='StreetPulse'||code==='KeyN'&&street.hasBlaster){if(street.hasBlaster)streetPeopleAction('pulse')}
  else if(code==='KeyN'&&combatOK()&&!car){const res=encounters.useBlaster(encounterActor(),peds.list);if(res.text)ui.toast(res.text)}
  else if(code==='KeyO'&&combatOK()&&!car){const res=encounters.useBeacon(encounterActor(),peds.list);if(res.text)ui.toast(res.text);store()}
  else if(code==='KeyG'&&combatOK()&&!car){if(training.active)training.pulse(trainingActor());else gear.usePulse()}
  else if(code==='KeyV'&&training.active)training.tag(trainingActor());
  else if(code==='KeyV'&&car&&!raceReturn){hornQueued=true;audio.vehicleHorn()}
  else if(code==='KeyI'||code==='StreetWallet')streetPeopleAction('wallet')
  else if(code==='KeyZ'||code==='StreetPunch')streetPeopleAction('punch')
  else if((code==='KeyX'||code==='StreetShove')&&!training.active)streetPeopleAction('shove')
  else if(code==='KeyY')talkNearby('greet');
  else if(code==='KeyK')talkNearby('calm');
  else if(code==='KeyL')talkNearby('challenge');
  else if(code==='KeyB'&&safeZones.active&&!car){gearVisible=false;ui.toast('Safe zone · Practice gear stays stowed on campus.')}
  else if(code==='KeyB'&&!car&&!activities.interior&&!activities.active){
    gearVisible=!gearVisible&&gear.countsView.tagger>0;
    if(gearVisible)reportIncident('visible-gear');
    ui.toast(gearVisible?'Practice kit out. Keep it stowed around neighbors.':'Practice kit stowed.');
  }
  else if(code==='Digit1'&&canUseGear())gear.useSupply('medkit')
  else if(code==='Digit2'&&canUseGear()&&car)gear.useSupply('repair')
  else if(code==='Space'&&!car)player.jump();
  else if(code==='KeyR'||code==='ArrowUp'||code==='ArrowDown')tuneRadio(code==='ArrowDown'?-1:1);
  else if(code==='KeyC'&&car&&car.kind!=='Bike'){cockpit=!cockpit;viewYaw=car.yaw;snap=true}
}
function openPhone(){
  if(screen!=='playing'||raceReturn||busRide||water.mode||air.mode)return;
  if(wanted.stars||insideRoom()){ui.toast('Find a safe spot outside before using the phone');return}
  if(car&&Math.abs(car.speed)>2.5){ui.toast('Pull over before using the phone');return}
  phone.open();
}
function canUseGear(){return !raceReturn&&!insideRoom()&&!wanted.stars}
/** Foam blaster, flash beacon, stun pulse and tackles: never inside a campus safe zone. */
function combatOK(){return canUseGear()&&safeZones.allows('combatGear')}
function nearbyContacts(){
  if(!canUseGear()||car)return [];
  return contactsAt.filter(c=>Math.hypot(c.x-player.x,c.z-player.z)<3.35);
}
function respawn(reason:'Busted'|'Wasted'){
  if(sessionOutcome)return;
  const busted=reason==='Busted',fee=busted?(pursuitTuning.fineByStar[wanted.stars]||pursuitTuning.fineByStar[1]):65;
  pursuitScanner.reset();
  const custody=busted?pursuitScanner.update(STEP,{stage:'capture',active:true,stars:Math.max(1,wanted.stars),inRange:true}):null;
  const interior=activities.interior;
  const location=interior==='museum'?'Crystal Bridges':interior==='garage'?'Motor Works':interior==='shop'?'Five & Dime':
    isRegionalVenue(interior)?regionalVenues[interior].name:landmarks.reduce((best,p)=>Math.hypot(p.x-player.x,p.z-player.z)<Math.hypot(best.x-player.x,best.z-player.z)?p:best).name;
  const priorCash=cash;
  sessionOutcome=reason;outcomeContract=null;
  gear.abandonPractice();
  streetJobs.interrupt();
  activities.fail(busted?'You were taken into custody.':'You lost all your health.');
  if(activities.interior)activities.leaveForRecovery();
  wanted.set(0);regionalPursuit=false;patrol.reset();pursuitReports.reset();pursuitOffenses.reset();abandonedSuspect=null;
  const station=replica?{...spawnPose(),x:430.99,z:-670.03}:pursuitTuning.patrolStation;
  if(replica){replicaRooms?.close();const exit=busted?station:spawnPose();void replicaTravel(exit.x,exit.z,exit.yaw,true).then(ready=>{if(ready)store()})}
  else if(busted){const exit=clearResumePose(station.x,station.z,station.yaw);foot(exit.x,exit.z,station.yaw)}
  else foot(-103,103,-Math.PI/2);
  cash=Math.max(0,cash-fee);player.health=100;
  modalOpen('outcome');ui.outcome(reason,location,busted?'Released at the patrol station · In-game fine':'Discharged from the clinic',priorCash-cash,
    storyPresentation?detour?.checkpointName:undefined,custody?`${custody.speaker} · ${custody.text}`:undefined);
  store();
}
function continueOutcome(){
  if(modal!=='outcome')return;
  const contract=outcomeContract;sessionOutcome='';outcomeContract=null;
  if(contract){modalOpen('result');ui.result(contract.title,contract.body,false)}
  else{playing();detour?.recover()}
}
function reportTrafficImpact(o:Vehicle,strength:number){
  if(raceReturn)return;
  if(pursuitEnabled()){
    reportPursuit(pursuitOffenses.report(o.police?'officer-impact':'traffic-impact',strength,false),o,o.police);
    if(car&&o.police&&wanted.stars>=3&&physics.attached===car&&Math.abs(car.speed)>=pursuitTuning.pitMinSpeed&&
      t-pitAt>=pursuitTuning.pitCooldown&&strength>2.5&&Math.cos(car.yaw-o.yaw)>.54){
      const side=(car.x-o.x)*Math.cos(car.yaw)-(car.z-o.z)*Math.sin(car.yaw);
      physics.patrolDeflect(side);pitAt=t;
      ui.toast('Patrol interceptor clipped the car · Recover control.');
    }
  }else if(o.police)player.applyDamage(Math.min(.7,strength*.035));
  else if(strength>4)roadIncident('minor',o);
}
function advanceBike(v:Vehicle,dt:number){
  const x=v.x,z=v.z,yaw=v.yaw;
  v.drive(dt,input,weather.wet);
  const toX=v.x,toZ=v.z,toYaw=v.yaw;
  v.x=x;v.z=z;v.yaw=yaw;
  let fraction=driveableFraction(v,x,z,toX,toZ,toYaw);
  if(detour?.lead){
    for(const end of [-.7,0,.7])fraction=Math.min(fraction,detour.barriers.castCircle(
      x+Math.sin(yaw)*end,z+Math.cos(yaw)*end,toX+Math.sin(toYaw)*end,toZ+Math.cos(toYaw)*end,.39));
  }
  let collided:Vehicle|undefined;
  for(const other of traffic.cars){
    if(!other.active||other===v)continue;
    const hit=sweepPassiveVehicle(v,toX,toZ,toYaw,other,fraction);
    if(hit<fraction){fraction=hit;collided=other}
  }
  v.x=x+(toX-x)*fraction;v.z=z+(toZ-z)*fraction;
  v.yaw=yaw+angleDelta(yaw,toYaw)*fraction;
  v.bodyHeight+=(city.walkableHeight(v.x,v.z,v.bodyHeight+.29)-v.bodyHeight)*-Math.expm1(-18*dt);
  if(fraction>=1)return 0;
  const strength=collided?Math.hypot(v.vx-collided.vx,v.vz-collided.vz):Math.hypot(v.vx,v.vz)*(1-fraction);
  v.vx*=.12;v.vz*=.12;v.speed*=.12;
  if(collided){
    v.crash(strength);collided.speed*=.62;
    reportTrafficImpact(collided,strength);
    return 0;
  }
  v.damage=Math.min(100,v.damage+Math.max(0,strength-2)*.8);
  return strength;
}
function pedestrianContact(v:Vehicle){
  if(Math.abs(v.speed)<=3.5)return;
  for(const p of peds.list){
    if(p.stun>0||replica&&(!p.active||Math.abs(p.y-v.bodyHeight)>.95)||!vehicleContains(v,p.x,p.z,.28))continue;
    p.stun=3;roadIncident('disturbance');impactCues.pedHit(p,v);
    if(physics.attached===v)physics.slow(.85);else{v.vx*=.85;v.vz*=.85;v.speed*=.85}
  }
}
const pursuitRoutes=new PursuitRoutes(graph,(fromX,fromZ,x,z,yaw,width)=>{
  if(sessionCampusAt(x,z)||(replica?!replica.contains(x,z,3):x<=WORLD_WEST+3||x>=WORLD_EDGE-3||Math.abs(z)>=WORLD_EDGE-3))return false;
  if(width===undefined)return grid.castCircle(fromX,fromZ,x,z,.68)>.82;
  const sin=Math.sin(yaw),cos=Math.cos(yaw);
  for(const side of [-1,0,1]){
    const xx=x+cos*width*.45*side,zz=z-sin*width*.45*side;
    if(sessionCampusAt(xx,zz)||(replica?replica.stream?.waterAt(xx,zz):waterBodyAt(xx,zz))&&!safeWaterExit(xx,zz)||grid.resolve(xx,zz,.45).hit)return false;
  }
  return true;
});
function pursuitEye(x:number,z:number,riding:boolean){
  if(Math.abs(x-player.x)<.5&&Math.abs(z-player.z)<.5){
    if(riding&&car)return car.bodyHeight+1.02;
    return city.walkableHeight(x,z,footCeiling)+player.y+1.47;
  }
  return city.walkableHeight(x,z)+(riding?1.02:1.47);
}
const patrolEnvironment:PatrolEnvironment={
  routeRoadblock:pursuitRoutes.roadblock,safeAt:(x,z)=>!!sessionCampusAt(x,z),ground:(x,z)=>city.walkableHeight(x,z),
  covered:(craftX,craftZ,altitude,x,z)=>worldMotion.sightBlocked(craftX,altitude,craftZ,x,pursuitEye(x,z,!!car),z),
};
function showPursuitEscape(){
  pursuitScanner.reset();scannerCaption='';scannerTime=0;escapeNotice=4;uiTimer=1;
}
function advanceScanner(dt:number){
  scannerTime=Math.max(0,scannerTime-dt);if(!scannerTime)scannerCaption='';
  escapeNotice=Math.max(0,escapeNotice-dt);
  const active=!!wanted.pursuit||escapeNotice>0;
  const stage=!wanted.stars?(active?'release':'calm'):wanted.phase==='closing'||wanted.phase==='boxed'?'contact':wanted.tracksSuspect?'chase':'search';
  const cue=pursuitScanner.update(dt,{stage,stars:wanted.stars,active,inRange:wanted.nearestSiren>.06});
  if(cue){scannerCaption=`${cue.speaker} · ${cue.text}`;scannerTime=cue.seconds;audio.scannerChirp(pursuitScanner.play(cue,audio.muted));uiTimer=1}
}
function tick(dt:number){
  if(online)online.tick(dt);
  if(screen==='phone'){phone.update(dt,weather.hour);planningResult(planning.update(dt));return}
  if(screen!=='playing'||mapTransition)return;
  if(resumeDetourWhenClear&&!detourBusy()&&!online?.inLobbySession){
    resumeDetourWhenClear=false;openDetour(true,'detour',true);
  }
  t+=dt;manual=Math.max(0,manual-dt);
  theftShards?.step(dt);
  if(t>=alarmPulseAt&&alarmPulseAt!==-Infinity){alarmPulseAt=-Infinity;audio.vehicleHorn()}
  if(pendingStreetSeat&&t>=pendingStreetSeat.at){
    const {vehicle:v,value}=pendingStreetSeat;
    pendingStreetSeat=null;
    if(!car&&v.active&&!v.occupied&&Math.hypot(player.x-v.x,player.z-v.z)<3.6&&canTakeStreet(v)){ride(v);streetRideReward(v,value)}
  }
  previousViewYaw=viewYaw;previousPitch=pitch;
  for(const v of traffic.cars)vehicleMotion.capture(v);
  for(const p of peds.list)pedMotion.capture(p);
  for(const u of wanted.units)pedMotion.capture(u.ped);
  if(input.dx||input.dy){viewYaw-=input.dx*.0026;pitch=clamp(pitch+input.dy*.00165,-.55,.77);input.dx=input.dy=0;manual=1.45}
  if(input.pad.lookX||input.pad.lookY){viewYaw-=input.pad.lookX*dt*1.9;pitch=clamp(pitch+input.pad.lookY*dt*.95,-.55,.77);manual=1.0}
  const interior=insideRoom();
  detour?.syncWorld(!!(activities.active||interior||raceReturn));
  if(replica){
    const focus=replicaRooms?.outside??player;
    replicaApronParking?.focus(focus.x,focus.z);
    replica.follow(focus.x,focus.z,car?.vx,car?.vz,car?.airborne,interior?undefined:replicaHorizon);
    if(replica.stream)graph.syncReplica(replica.stream.tiles,focus);
    if(flightWorld&&standWorld){
      replicaAircraft?.refresh(standWorld,focus);
      if(!online?.inLobbySession)replicaAircraft?.taxi(dt,flightWorld,focus);
    }
    if(!interior&&!raceReturn){
      replicaShuttles?.refresh(regionalLife,weather.hour,focus.x,focus.z,dt);
      replicaWheels?.refresh(replicaWheelWorld,focus.x,focus.z);
    }
  }
  if(!interior&&!raceReturn){
    if(!collisionFixture)traffic.update(dt,player.x,player.z,t);
    else if(streetFixtureDriver&&streetFixtureDriver.speed&&!streetFixtureDriver.stealReserved){
      const fixture=streetFixtureDriver;
      fixture.x+=fixture.vx*dt;fixture.z+=fixture.vz*dt;
    }
    if(stagedHit)advanceStagedHit(dt);
    peds.update(dt,player.x,player.z,t,streetPedMovement)
  }
  if(busRide){
    advanceStreetJob(dt);
    weather.update(dt,player.x,player.z);
    const next=regionalLife.passenger(weather.hour,busRide.ride);
    if(next.arrived){foot(next.x,next.z);ui.toast(`Arrived at ${next.name}`);store()}
    else{
      player.x=next.x;player.z=next.z;player.y=next.y;player.yaw=next.yaw;
      if(replica)footCeiling=replica.walkableHeight(next.x,next.z)+.12;
      player.clearLocomotion();
    }
    return;
  }
  if(water.mode||air.mode){
    advanceStreetJob(dt);
    const {throttle,brake,steer}=input.driving,wind=weather.windAt(player.x,player.z);
    weather.update(dt,player.x,player.z);
    if(water.mode){
      const dive=input.down('ControlLeft')||input.down('ControlRight')||input.down('KeyC')||input.pad.water.dive;
      const freestyle=input.down('ShiftLeft')||input.down('ShiftRight')||input.pad.water.freestyle;
      const handbrake=input.down('Space')||input.pad.water.ascend;
      const forward=input.pad.scheme==='controller'&&Math.abs(input.pad.walk)>.02?input.pad.walk:throttle-brake;
      const exit=water.step(dt,{forward,side:steer,vertical:+handbrake-+dive,freestyle},viewYaw,wind.x,wind.z,safeWaterExit,swimCollision);
      if(exit){finishWaterExit(exit);return}
    }else{
      const result=air.step(dt,{steer,trim:throttle-brake},wind,
        (x,z,y)=>y<=city.walkableHeight(x,z,y)+.9&&safeWaterExit(x,z),flightCollision);
      if(result){foot(result.x,result.z,result.yaw);cash+=result.cash;store();ui.toast(`Flight complete · score ${result.score}${result.cash?` · +$${result.cash}`:''}`);return}
    }
    const pose=water.mode?water.pose:air.pose;
    player.x=pose.x;player.z=pose.z;player.y=pose.y;player.yaw=pose.yaw;
    audio.update(dt,0,false,0);
    return;
  }
  water.dry(dt);
  if(car){
    let wall=0;
    if(physics.attached===car){
      const driving=car.doorAngle(t)>0?{throttle:0,brake:1,steer:0,handbrake:true}:input.driving;
      const hit=physics.step(dt,!raceReturn&&!fleet.engineEnabled(car)?{...driving,engineAllowed:false}:driving,weather.wet);wall=hit.wall;
      if(hit.impact?.other)reportTrafficImpact(hit.impact.other,hit.impact.velocityChange);
    }else if(replicaFlight?.owns(car)&&flightWorld){
      const hit=replicaFlight.step(dt,car,{...input.driving,climb:input.pad.handbrake||input.down('Space'),
        descend:input.down('ShiftLeft')||input.down('ShiftRight')||input.pad.water.dive},flightWorld);
      wall=hit.wall;
      if(hit.landed&&car.kind!=='Plane')physics.mount(car);
    }else wall=advanceBike(car,dt);
    if(replica&&(!replicaFlight?.isAirborne(car))&&replica.collisionReady(car.x,car.z)){
      lastFlightGround={x:car.x,z:car.z,yaw:car.yaw};
    }
    if(!raceReturn&&!car.airborne)pedestrianContact(car);
    if(wall>5&&pursuitEnabled()){
      const v=car;
      const prop=streetView.hitFurniture(v.x,v.z,item=>streetClear(v.x,v.z,item.x,item.z)&&vehicleContains(v,item.x,item.z,.55));
      if(prop&&street.take(prop.id)){
        streetView.topple(prop.id,t);
        reportPursuit(pursuitOffenses.report('property-impact',wall,false));
        ui.toast(`${prop.name} tipped`);store();
      }
    }
    const strength=Math.max(wall,car.impact);
    if(strength>3){
      const reason=wall>=strength?'wall':'traffic';
      padImpact={reason,strength,at:performance.now()};padImpactCount++;input.pad.impact(strength,reason);impactCues.crash(strength,reason);vehicleEffects.crash(car,strength);
    }
    if(!replica){car.x=clamp(car.x,WORLD_WEST,WORLD_EDGE);car.z=clamp(car.z,-WORLD_EDGE,WORLD_EDGE)}
    if(car.impact>6){player.applyDamage((car.impact-5)*.55);car.impact=0}
    player.x=car.x;player.z=car.z;player.yaw=car.yaw;player.y=car.kind==='Bike'?.24:0;player.animate(dt,Math.min(3.5,Math.abs(car.speed)*.5));player.crouch=false;
    if(collisionFixture&&collisionTrace.length<280)collisionTrace.push(collisionSample());
    if(!manual&&(cockpit||Math.abs(car.speed)>.45))viewYaw+=angleDelta(viewYaw,car.yaw)*-Math.expm1(-dt*(cockpit?17:4.2));
    if(activities.active&&!raceReturn&&Math.abs(car.speed)>25&&car.kind!=='Bike'&&wanted.grace<=0){wanted.crime();wanted.grace=16}
  }else if(vehicleTheft)tickReplicaTheft(dt);
  else{
    player.walk(dt,input,viewYaw);
    const pool=waterBodies.memorialPool,shape=pool.shape;
    const outsideMemorial=!interior&&shape.kind==='rect'&&Math.abs(player.x-shape.x)<shape.halfWidth+1&&
      Math.abs(player.z-shape.z)<shape.halfDepth+1;
    if(!wanted.stars&&!activities.active&&!raceReturn&&player.y<.2&&(outsideMemorial||activities.interior==='commons'||!!replicaRooms?.active)){
      const dx=player.x-player.previousX,dz=player.z-player.previousZ,speed=Math.hypot(dx,dz);
      if(speed>.008){
        if(interior&&enterWater(player.x+dx/speed*.22,player.z+dz/speed*.22,viewYaw,activities.interior))return;
        if(outsideMemorial){
          const x=player.x+dx/speed*.64,z=player.z+dz/speed*.64;
          if(Math.abs(x-shape.x)<shape.halfWidth&&Math.abs(z-shape.z)<shape.halfDepth&&
            swimCollision(player.previousX,pool.surface+.32,player.previousZ,x,pool.surface+.32,z)===1&&
            enterWater(x,z,viewYaw,''))return;
        }
      }
    }
    const roomStep=replicaRooms?.active?replicaRooms.move(player.previousX,player.previousZ,player.x,player.z,player.y,player.previousJumpHeight):null;
    if(roomStep){
      if(roomStep.hitHead)player.stopVerticalMotion(roomStep.jumpHeight);
      else player.y=roomStep.jumpHeight;
    }
    const step=roomStep??(interior?activities.moveInterior(player.previousX,player.previousZ,player.x,player.z):solveOutdoorWalk());
    const path=detour?.lead&&!interior?detour.barriers.moveCircle(player.previousX,player.previousZ,step.x,step.z,.31):step;
    const q=training.active?training.resolveMovement(player.previousX,player.previousZ,path.x,path.z):path;
    player.x=q.x;player.z=q.z;
    if(!interior){
      if(!wanted.stars&&!activities.active&&!raceReturn&&player.y<.2&&
        Math.hypot(player.x-player.previousX,player.z-player.previousZ)>.004&&enterWater(player.x,player.z,viewYaw,''))return;
      let pushed=false;
      for(const v of traffic.cars){
        if(!v.active||replica&&(v.airborne||v.kind==='Plane')||!player.contactVehicle(v,replica?canPushReplicaWalker:undefined))continue;
        pushed=true;
        if(Math.abs(v.speed)>6){impactCues.playerHit(v);player.applyDamage(Math.abs(v.speed)*.35);v.speed*=.65}
      }
      if(pushed){
        const height=city.walkableHeight(player.previousX,player.previousZ,footCeiling)+player.y;
        const clear=worldMotion.moveActor(player.previousX,height,player.previousZ,player.x,height,player.z);
        player.x=clear.x;player.z=clear.z;
      }
      if(!replica){player.x=clamp(player.x,WORLD_WEST,WORLD_EDGE);player.z=clamp(player.z,-WORLD_EDGE,WORLD_EDGE)}
    }
    player.finishWalk(dt);
  }
  if(raceReturn){
    if(player.health<=0){races.abort(true);modalOpen('raceResult');ui.raceResult('Race ended','The exhibition vehicle was wrecked. Your field journal is unchanged.',false);return}
    if(car)races.tick(dt,car.x,car.z,car.speed,car.vx*Math.cos(car.yaw)-car.vz*Math.sin(car.yaw));
    audio.update(dt,Math.abs(car?.speed??0),!!car&&car.kind!=='Bike',0);return;
  }
  if(player.health<=0){respawn(wanted.pursuit?'Busted':'Wasted');return}
  const zone=safeZones.update(dt,player.x,player.z,activities.interior,replicaSafe&&!activities.interior?(car?.airborne?null:replicaSafe.campusAt(player.x,player.z,replicaRooms?.active)):undefined);landmarkFun.update(dt);
  if(zone.entered){gearVisible=false;pursuitReports.reset();ui.toast(`${zone.zone!.name} · Safe zone. Police stand down here and practice gear stays stowed.`)}
  if(zone.zone&&safeZones.dwell>=STAND_DOWN&&wanted.stars){wanted.set(0);regionalPursuit=false;streetJobs.interrupt();ui.toast('Police stood down · campus safe zone');store()}
  observePursuit(dt);
  if(pursuitEnabled())pursuitReports.dispatch(t,(heat,point)=>{if(raisePursuit(heat,!wanted.stars,point))store()});
  const paintActive=!!wanted.pursuit&&atPaintBay();
  if(paintActive&&!insidePaintBay)paintBaySeen=paintBayWitnessed();
  insidePaintBay=paintActive;
  if(!activities.active){
    const report=reactions.update(dt,wanted.stars);
    if(report.patrolStars!==null&&safeZones.allows('raiseWanted')){
      regionalPursuit=true;
      if(wanted.pursuit)wanted.restorePursuit(report.patrolStars);else wanted.setRegionalPressure(report.patrolStars);
      store();
    }
    for(const notice of report.toasts)ui.toast(notice);
  }
  const advanced=wanted.pursuit;
  patrolEnvironment.aim=wanted.lastReported??undefined;
  patrolEnvironment.searching=!wanted.tracksSuspect;
  const support=patrol.step(dt,{x:player.x,z:player.z,yaw:player.yaw,speed:car?.speed??player.speed,stars:regionalPursuit&&!activities.active?wanted.stars:0,
    riding:!!car,outdoor:!interior&&!safeZones.active,night:weather.night},(x,z,radius)=>grid.resolve(x,z,radius).hit,advanced?patrolEnvironment:undefined);
  if(support.notice)ui.toast(support.notice);
  if(support.bark)audio.patrolBark();
  if(car&&support.slow<1){
    if(physics.attached===car)physics.slow(support.slow);else{car.vx*=support.slow;car.vz*=support.slow;car.speed*=support.slow}
  }
  const starsBeforePatrol=wanted.stars;
  const wantAirCordon=!!car?.airborne;
  if(wanted.update(dt,player.x,player.z,player.yaw,car?.speed??player.speed,!!car,interior||safeZones.active,
    advanced?{...support,airborne:wantAirCordon,groundSight:!interior&&!safeZones.active&&ambientSees,roadblock:patrol.roadblock??undefined}:
      regionalPursuit&&wantAirCordon?{...support,airborne:true}:regionalPursuit?support:undefined)){respawn('Busted');return}
  if(replica&&street.hasBlaster)for(const ped of glowObservers){
    if(ped.stun<=0)continue;
    ped.stun=Math.max(0,ped.stun-dt);
    const motion=ped.impact as {advance?(ped:Ped,dt:number):void}|undefined;
    motion?.advance?.(ped,dt);
  }
  if(!wanted.stars)regionalPursuit=false;
  advanceStreetJob(dt,starsBeforePatrol>0&&!wanted.stars&&!inSideJobRestrictedScene());
  if(advanced&&!wanted.stars){showPursuitEscape();store()}
  advanceScanner(dt);
  activities.update(dt);detour?.tick(dt,!!(activities.active||interior));if(savedInterior!==activities.interior){snap=true;savedInterior=activities.interior}
  const relayNotice=regionalStory.update(dt);if(relayNotice)ui.toast(relayNotice);
  planningResult(planning.update(dt));training.update(dt,trainingActor());
  if(coopHeist.enabled){const a=planningActor(),p=planning.view(a);planningResult(coopHeist.update(dt,p.assist?p.board:null,planning,a))}
  recreation.observeActivity(dt,car?0:player.speed*dt);
  fleet.update(dt,car);
  sharedDrive=car&&car.kind!=='Bike'&&Math.abs(car.speed)>4&&!wanted.stars&&!activities.active?sharedDrive+dt:0;
  if(sharedDrive>=15){if(regionalStory.bond('drive',sharedDrive))store();sharedDrive=0}
  if(canUseGear()){
    phone.setNearby(nearbyContacts().map(c=>c.id));
    phone.update(dt,weather.hour);
    if(activities.active)gear.abandonPractice();
    gear.update(dt,player);
    if(!activities.active)encounters.update(dt,encounterActor(),peds.list);
  }else gear.abandonPractice();
  weather.update(dt,player.x,player.z);audio.update(dt,Math.abs(car?.speed??0),!!car&&car.kind!=='Bike',wanted.stars,{intensity:wanted.nearestSiren});
  saveTimer+=dt;if(saveTimer>=60){store();saveTimer=0}
}
const detourCameraPose: Parameters<DetourRuntime['cinematics']['frame']>[1]=(eye,aim)=>followCamera.fixed(eye,aim);
let detourShotApplied=false;
function cameraFrame(dt:number,alpha:number,renderTime:number){
  cameraMotionAlpha=alpha;
  if(snap){previousViewYaw=viewYaw;previousPitch=pitch}
  detourShotApplied=!!detour?.cinematics.active&&detour.cinematics.frame(dt,detourCameraPose,outdoorCameraClip,storyReducedMotion.matches,camera.aspect);
  if(detourShotApplied){
    snap=false;return;
  }
  if(landmarkReview)followCamera.fixed(landmarkReview.eye,landmarkReview.aim);
  else if(screen==='main'&&replica){
    followCamera.fixed(REPLICA_DETOUR_MAP.overview.eye,REPLICA_DETOUR_MAP.overview.look);
  }
  else if(screen==='main'||fixedView==='square'||fixedView==='museum'){
    const v=views[fixedView==='museum'?'museum':'square'];
    followCamera.fixed(v.eye,v.look);
  }else if(fixedView==='chase'&&car){
    const cs=Math.cos(car.yaw),sn=Math.sin(car.yaw);
    followCamera.fixed([car.x+sn*8+cs*5,3.2,car.z+cs*8-sn*5],[car.x-sn*7,1,car.z-cs*7]);
  }else if(water.mode){
    followCamera.resetFov();
    waterView.camera(camera,water,renderTime,alpha,viewYaw,pitch,snap,dt,swimCameraClip);
  }else if(air.mode){
    followCamera.resetFov();
    airView.camera(camera,air,alpha,pitch);
    const p=air.pose;
    const fraction=worldMotion.cameraFraction(p.x,p.y+.55,p.z,camera.position.x,camera.position.y,camera.position.z);
    if(fraction<1)camera.position.set(p.x+(camera.position.x-p.x)*fraction,
      p.y+.55+(camera.position.y-p.y-.55)*fraction,p.z+(camera.position.z-p.z)*fraction);
  }
  else{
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
    const interior=insideRoom();
    followCamera.update(subject,yaw,elevation,car?.kind??'',cockpit,interior,snap,dt,
      interior?indoorCameraClip:outdoorCameraClip,storyReducedMotion.matches);
  }
  snap=false;
}
let campaignMarker: {x:number;z:number}|null=null;
function refreshHud(){
  campaignMarker=null;
  hud.streetInteract=undefined;
  hud.detourCrew=false;
  hud.x=player.x;hud.z=player.z;hud.yaw=viewYaw;hud.heading=player.yaw;hud.district=safeZones.active?safeZones.label:replicaRooms?.label||activities.interior||(replica?'Bentonville replica':districtAt(player.x,player.z));hud.cash=cash;hud.health=Math.ceil(player.health);hud.armor=Math.ceil(player.armor);hud.stars=wanted.stars;
  hud.capture=wanted.captureProgress;hud.captureLabel=wanted.phase==='boxed'?'Boxed in':wanted.phase==='closing'?'Officers closing in':wanted.phase==='slipping'?'Breaking away':'Arrest risk';
  hud.vehicle=car?.kind??'';hud.hour=weather.hour;hud.target=activities.target;
  hud.dashboard=car?readVehicleTelemetry(car,fleet.telemetry(car),{station:audio.station,track:audio.nowPlaying,muted:audio.muted}):undefined;
  const jobsInView=streetJobs.active;

  const streetAllowed=(!car||!!jobsInView)&&streetAvailable();
  const canTake=replica?canStartReplicaTheft():streetAllowed;
  hud.objective=activities.objective||'Explore Bentonville';const seat=!car&&!insideRoom()&&
    traffic.approach(player.x,player.z,canTake&&((v:Vehicle)=>streetClear(player.x,player.z,v.x,v.z)));
  const near=seat&&seat.vehicle;
  const parked=near?undefined:nearbyBakedParked(canTake);
  const parkedPrompt=parked?(parkedLockFor(parked.id)==='locked'?'Open locked ':'Take parked ')+parkedModelFor(parked):undefined;
  const remotePrompt=!near&&!parked&&canTake&&online?.nearbyTheft(player.x,player.z,4.85)?'Open driver door':undefined;
  hud.controller=input.pad.scheme==='controller';
  hud.seatAction=!raceReturn&&!busRide&&!water.mode&&!air.mode&&!pendingStreetSeat?(car?'Exit vehicle':near?
    (seat.taking||near.scooter?seat.label:near.kind==='Bike'?'Mount bike':'Enter vehicle'):parkedPrompt??remotePrompt):undefined;
  const interact=input.pad.scheme==='controller'?'B':'F',enter=input.pad.scheme==='controller'?'LB':'E';
  hud.prompt=activities.prompt?`${interact} · ${activities.prompt}`:near&&!pendingStreetSeat?`${enter} · ${near.kind==='Bike'&&!near.scooter&&!seat.taking?'Mount bike':seat.label}`:car?.damage===100?`Engine stalled · ${enter} to exit`:wanted.arrest>1?'Move away · arrest imminent':'';
  if(canUseGear()&&!car&&!activities.prompt){
    const person=nearbyContacts()[0],cue=activities.active?'':gear.prompt(player);
    const relay=regionalStory.view(storyActor());
    const plan=planning.view(planningActor()),skills=training.view(trainingActor());
    if(!activities.active&&plan.prompt)hud.prompt=`${interact} · ${plan.prompt}`;
    else if(!activities.active&&skills.prompt)hud.prompt=skills.prompt.replace(/^F · /,`${interact} · `);
    else if(!activities.active&&relay.prompt)hud.prompt=`${interact} · ${relay.prompt}`;
    else if(person)hud.prompt=`${interact} · Talk to ${person.name}`;
    else if(cue)hud.prompt=cue.replace(/^F · /,`${interact} · `);
    else if(!activities.active){
      const stop=regionalLife.stopAt(player.x,player.z);
      const departure=stop&&regionalLife.departure(weather.hour,stop.id);
      if(departure)hud.prompt=departure.boarding?`${interact} · Board Walton Link`:`Walton Link · Next shuttle ${transitClock(departure.leavesAt)}`;
    }
    if(!activities.active&&skills.active){hud.objective=skills.objective;hud.target=skills.target}
    else if(!activities.active&&plan.started&&!plan.complete){hud.objective=plan.objective;hud.target=plan.site}
    else if(!activities.active&&gear.practiceActive)hud.objective=gear.practiceCue()||hud.objective;
    else if(!activities.active&&relay.ongoing){hud.objective=relay.objective;hud.target=relay.target}
    else if(!activities.active&&phone.storyObjective)hud.objective=phone.storyObjective;
  }
  const nearestDoor=replicaDoor();
  const doorPrompt=replicaRooms?.active?replicaRooms.prompt(player.x,player.z):nearestDoor?`Enter ${nearestDoor.name??'building'}`:undefined;
  const roomActivity=replicaRooms?.activityAt(player.x,player.z);
  if(roomActivity&&!water.mode){
    const skill=landmarkFun.cue(roomActivity.prompt);
    hud.prompt=`${interact} · ${roomActivity.prompt}${skill?` · ${skill}`:''}`;
  }
  if(!hud.prompt&&(parkedPrompt||remotePrompt))hud.prompt=`${enter} · ${parkedPrompt??remotePrompt}`;
  if(doorPrompt&&!activities.prompt&&!car&&!water.mode)hud.prompt=`${interact} · ${doorPrompt}`;
  if(replica&&car&&car.kind!=='Bike'&&car.kind!=='Bus'&&!raceReturn)hud.prompt=car.kind==='Plane'||car.airborne?VEHICLE_FLIGHT_HINT:'X · Switch to flight';
  const cue=landmarkFun.cue(activities.prompt);if(cue)hud.prompt=`${interact} · ${activities.prompt} · ${cue}`;
  if(safeZones.active&&!car&&!activities.interior&&!activities.prompt){const spot=outdoorStation(player.x,player.z),spotCue=spot&&landmarkFun.cue(spot.prompt);if(spot)hud.prompt=`${interact} · ${spot.prompt}${spotCue?` · ${spotCue}`:''}`}
  if(activities.interior==='shop'&&!hud.prompt)hud.prompt='H · Browse snacks and store shifts';
  if(activities.interior==='home'&&!hud.prompt)hud.prompt='H · Change jacket';
  const plan=planning.view(planningActor());
  if(!activities.active&&!raceReturn&&plan.marked){hud.target=plan.site;hud.objective=`${plan.objective} · ${plan.seconds}s`}
  hud.evidence=!activities.active&&!raceReturn?reactions.view(reactionActor()).badges:[];
  hud.players=online?.dots();
  if(busRide){hud.vehicle='Walton Link';hud.objective=`Next stop · ${busRide.ride.destination.name}`;hud.prompt='Riding the shuttle'}
  hud.breath=water.submerged?water.breath:undefined;
  if(water.mode){
    hud.objective=water.prompt;
    const exit=water.exitKind==='ladder'?'Climb ladder':water.exitKind==='shore'?'Climb out':'Return to shore';
    const keyboardWater=water.mode==='scuba'?'C/Ctrl · Descend   Space · Ascend':
      'C/Ctrl · Dive   Space · Ascend   Shift · Freestyle';
    const instructions=input.pad.scheme==='controller'?(water.mode==='scuba'?'Y · Descend   A · Ascend':
      'Y · Dive   A · Ascend   X · Freestyle'):keyboardWater;
    hud.prompt=water.mode==='kayak'?`${interact} · ${exit}`:`${instructions}   ${interact} · ${exit}`;
  }
  else if(air.mode){hud.objective=air.stage==='freefall'?'Orchard Air Club · Space to open canopy':'Orchard Air Club · Steer toward the landing ring';hud.prompt='F · Return to the air club'}
  else if(!activities.active&&!car&&!wanted.stars&&!activities.interior&&!hud.prompt){
    if(water.nearLaunch(player.x,player.z))hud.prompt='F · Swim · Trail Club for scuba and kayak';
    else if(air.near(player.x,player.z))hud.prompt='F · Skydive · Trail Club for glider';
  }
  if(car&&!raceReturn&&!fleet.engineEnabled(car))hud.prompt='Tank empty · Motor Desk can send reserve fuel';
  if(raceReturn){hud.stars=0;hud.capture=0;hud.target=races.target;hud.objective=races.objective;hud.prompt='Exhibition · pause to leave'}
  if(detour?.lead&&!activities.active&&!activities.interior&&!raceReturn&&!busRide&&!water.mode&&!air.mode){
    const story=detour.hud();
    if(story){
      hud.objective=storyPresentation&&story.missionName&&story.kind!=='start'?`${story.missionName} · ${story.objective}`:story.objective;
      hud.target=story.target;
      if(story.prompt){hud.prompt=`${interact} · ${story.prompt}`;if(storyPresentation)hud.streetInteract=story.prompt}
      if(storyPresentation&&['start','goto','drive','walk'].includes(story.kind))campaignMarker=story.target;
      hud.detourCrew=storyPresentation&&(story.switchUnlocked||story.canSwitch);
    }
    if(car===detourCar)hud.vehicle=detour.vehicleName;
  }
  const streetJob=streetAllowed?jobsInView:null;
  hud.streetActions=streetAllowed&&!car;
  hud.streetPulse=hud.streetActions&&street.hasBlaster;
  if(streetJob){
    hud.objective=`${streetJob.name} · ${streetJob.objective}`;
    hud.target=streetJob.target;
    const prompt=streetJobs.approach(streetActor());
    if(prompt){hud.streetInteract=prompt;hud.prompt=`${interact} · ${prompt}`}
  }
  if(!hud.streetInteract&&hud.streetActions){
    const prop=findStreetProp(streetAllowed);
    if(prop){hud.streetInteract=streetPropPrompt(prop);hud.prompt=`${interact} · ${hud.streetInteract}`}
  }
  if(car&&canRequestRespray()){
    const moving=Math.abs(car.speed)>pursuitTuning.respraySpeed;
    hud.streetInteract=moving||paintBaySeen?'Ask about the paint bay':`Respray at Motor Works · $${pursuitTuning.resprayFee}`;
    hud.prompt=moving?'Motor Works paint bay · Come to a stop':paintBaySeen?'Motor Works paint bay · Patrol saw your approach':`${interact} · ${hud.streetInteract}`;
  }else if(canSubmitToPatrol()){
    hud.streetInteract='Stop for patrol';hud.prompt=`${interact} · ${hud.streetInteract}`;
  }
  if(vehicleTheft){
    const phase=vehicleTheft.sequence.phase;
    const messages={approach:'Approaching the door',choice:`${enter} · Bypass lock   ${interact} · Break window`,
      unlocking:'Opening the lock',claiming:'Waiting for the crew lobby',opening:'Opening the door',
      ejecting:vehicleTheft.target.kind==='Plane'?'Pilot leaving the aircraft':'Occupants getting clear',boarding:'Taking the controls'};
    hud.prompt=messages[phase];hud.seatAction=phase==='choice'?'Bypass lock':undefined;
    hud.streetInteract=phase==='choice'?'Break window':undefined;hud.streetActions=false;hud.streetPulse=false;
  }
  const pursuit=raceReturn?null:wanted.pursuit,light=patrol.searchlight;
  hud.pursuit=pursuit?{
    phase:pursuit.visible?(wanted.phase==='closing'||wanted.phase==='boxed'?'spotted':'pursuit'):'searching',
    search:!pursuit.visible&&pursuit.lastKnown?{x:pursuit.lastKnown.x,z:pursuit.lastKnown.z,radius:32+wanted.stars*7,
      progress:1-pursuit.secondsRemaining/pursuit.cooldown}:undefined,
    air:light?{x:light.x,z:light.z}:undefined,
    beam:light?.open?{x:light.targetX,z:light.targetZ,radius:PATROL_BEAM_RADIUS}:undefined,
    roadblock:patrol.roadblock??undefined,scanner:scannerCaption||undefined,
  }:!raceReturn&&escapeNotice>0?{phase:'escaped',scanner:scannerCaption||undefined}:undefined;
  const vision=pursuitDifficulties[pursuitDifficulty].vision;
  hud.police=hud.stars&&!activities.interior?wanted.units.flatMap(unit=>{
    const actor=unit.foot?unit.ped:unit.car;
    return actor.active&&(unit.foot||unit.car.police&&!unit.car.occupied)?[{x:actor.x,z:actor.z,yaw:actor.yaw,foot:unit.foot,
      ...(pursuit?{range:pursuitTuning.sightRange[wanted.stars]*vision,halfAngle:pursuitTuning.visionHalfAngle[wanted.stars]*vision}:{})}]:[];
  }):undefined;
  const inventory=gear.countsView;
  ui.inventory(canUseGear()&&screen==='playing'&&gear.inventory.length>0,gear.inventoryCue(),inventory.medkit>0,inventory.repair>0&&!!car,inventory.pulse>0&&!car&&gear.practiceActive);
  ui.phoneAvailable(screen==='playing'&&!wanted.stars&&!activities.interior&&!raceReturn&&!busRide&&!water.mode&&!air.mode,phone.unread,phone.hasIncomingCall);
  ui.shopRecreationAvailable(screen==='playing'&&activities.interior==='shop');
  ui.update(hud);
}
let regionalPostFX=false,regionalCascades=false;
const cameraParking=(active:boolean)=>{
  replica?.cameraParking(frustum,active);
};
const renderBase=()=>worldPostFX.render(scene,camera,regionalPostFX,replica&&!graphics.software?cameraParking:undefined);
const renderWorld=()=>cascadeSun.render(regionalCascades,renderBase);
const renderScene=()=>{
  replica?.waterOptics.capture(renderer,scene,camera);
  waterView.render(camera,renderWorld);
};
function draw(dt:number,interpolation:number){
  updateRealismSystems(performance.now());
  const safePhone=(screen==='phone'||screen==='playing')&&canUseGear()&&(!car||Math.abs(car.speed)<=2.5);
  if(phoneUI.el.inert===safePhone){
    phoneUI.el.inert=!safePhone;phoneUI.el.classList.toggle('phone-unavailable',!safePhone);
  }
  if(!contractReplay&&(screen==='playing'||needsDraw||detour?.cinematics.active)){
    needsDraw=false;
    renderTiming?.begin();
    const cameraCut=snap;
    const alpha=cameraCut||screen!=='playing'?1:interpolation;
    const renderTime=Math.max(0,t-STEP*(1-alpha));
    cameraFrame(dt,alpha,renderTime);camera.updateMatrixWorld();
    replica?.stream?.setWaterBedsVisible(!!water.mode&&camera.position.y<water.surface-.08&&!insideRoom());
    const outdoor=!insideRoom()||screen==='main';
    replicaRooms?.update(dt);
    if(wetOverride!==null)weather.wet=wetOverride;
    const artTier=legacyGraphicsQuery?0:graphicsPreset==='ultra'?3:graphicsPreset==='high'?2:graphicsPreset==='medium'?1:0;
    const replicaSoftwareLook=replicaMode&&graphics.software&&artTier>=2;
    if(replicaMode){weather.setReplicaArtTier(artTier);setParkedArtTier(artTier)}
    const ultraGraphics=!graphics.software&&!legacyGraphicsQuery&&graphicsPreset==='ultra';
    const lookFX=!graphics.software&&!legacyGraphicsQuery&&(graphicsPreset==='high'||ultraGraphics);
    lookControls.ao.value=lookControls.lock.ao??(lookFX||replicaSoftwareLook?1:0);
    const reflectionsAvailable=replicaSoftwareLook||(!graphics.software&&!legacyGraphicsQuery);
    const reflectionStrength=lookFX?1:reflectionsAvailable ? .6 : 0;
    lookControls.reflections.value=lookControls.lock.reflections??reflectionStrength;
    weather.prepareFrame(camera,quality,graphics.software,outdoor,STEP*(1-alpha));
    const airborne=!!car?.airborne||!!air.mode;
    const airReach=replica&&outdoor?replica.viewReach(camera.position.y,camera.position.x,camera.position.z,airborne):0;
    if(replica){
      if(!xnaBackdrop&&outdoor&&replica.stream&&
         (camera.position.x-xnaApron.x)**2+(camera.position.z-xnaApron.z)**2<6000**2){
        xnaBackdrop=buildArcadeAirfieldLandscape(xnaApron.x,xnaApron.z,xnaApron.surfaceY,xnaApron.bounds,
          replica.stream.manifest.tiles.map(tile=>tile.bounds));
        replica.root.add(xnaBackdrop);
      }
      const far=airReach||2400;
      const aerialCamera=!!airReach&&camera.position.y>(replica.spawn?.y??38)+55;
      const near=aerialCamera&&!cockpit ? .58 : .07;
      if(camera.far!==far||camera.near!==near){
        camera.far=far;camera.near=near;camera.updateProjectionMatrix();
      }
      replicaHorizon=undefined;
      if(airReach){
        camera.getWorldDirection(replicaViewDirection);
        const {x,z}=replicaViewDirection,length=Math.hypot(x,z);
        replicaHorizon={radius:airReach,forwardX:length>.03?x/length:Math.sin(viewYaw),
          forwardZ:length>.03?z/length:Math.cos(viewYaw),tileLimit:graphics.software?19:36};
        if(landmarkReview)replica.follow(player.x,player.z,0,0,false,replicaHorizon);
      }
      const groundY=replicaSoftwareLook&&!aerialCamera?camera.position.y-2:undefined;
      weather.prepareReplicaFrame(camera,airReach,airborne||aerialCamera,groundY,outdoor,renderTime);
      if(replica.stream)
        replica.waterOptics.update(replica.stream.tiles.values(),replica.stream.tileVersion,camera,artTier,renderTime,weather,outdoor);
      const groundVehicleMounted=!airborne&&(!!busRide||(car!==null&&car.kind!=='Plane'));
      replica.update(camera.position.x,camera.position.z,outdoor?distance:1,weather.night,weather.wet,renderTime,
        camera,weather.groundLight,t,artTier,airReach,weather.sunDirection,groundVehicleMounted);
    }else city.update(camera.position.x,camera.position.z,outdoor?distance:1,weather.night,weather.wet,renderTime,camera,weather.groundLight,t,realism.tier);

    regionalLife.update(weather.hour,renderTime,camera.position.x,camera.position.z,outdoor);
    trainingView.update(camera,training,outdoor);
    if(replica)waterView.updateReplica(camera,water,alpha,weather.night,weather.wet);
    else waterView.update(camera,water,renderTime,alpha,weather.night,weather.wet,outdoor,graphics.software,{room:activities.interior});
    if(streetView instanceof ReplicaStreetNetwork)
      streetView.update(camera,outdoor&&!airborne,street.used,renderTime,player,artTier);
    else streetView.update(camera,outdoor,street.used,renderTime);
    const jobAt=outdoor&&!activities.active&&!detour?.lead&&!raceReturn&&!online?.inLobbySession?streetJobs.active:null;
    streetMarker.update(jobAt?.target??(outdoor&&screen==='playing'?campaignMarker:null),camera,renderTime,jobAt?.stage.kind==='collect');
    airView.update(camera,air,alpha,outdoor,regionalStory.lead.id==='drew');
    patrolView.update(camera,patrol,outdoor&&!raceReturn,renderTime,graphics.software);
    if(storefronts)storefronts.group.visible=outdoor;
    if(terryBlock)terryBlock.group.visible=outdoor;
    if(outdoor){
      storefronts?.update(weather.night,weather.wet,camera);
      terryBlock?.update(weather.night,weather.wet);
    }
    foliage?.(dt,quality,camera,outdoor);
    const roadLighting=outdoor&&!legacyGraphicsQuery&&!graphics.software;
    const beamLighting=roadLighting&&graphicsPreset!=='low';
    roadLights?.(camera,weather.night,weather.wet,roadLighting);
    if(vehicleBeams){
      const litCar=beamLighting&&weather.night>.38&&car&&(car.kind!=='Bike'||car.scooter)?car:null;
      if(litCar){
        const pose=vehicleMotion.sample(litCar,alpha);
        beamPose.x=pose.x;beamPose.y=pose.bodyHeight;beamPose.z=pose.z;beamPose.yaw=pose.yaw;beamPose.kind=litCar.kind;
      }
      vehicleBeams.update(litCar?beamPose:undefined,weather.night,weather.wet);
    }
    winter?.update(dt,outdoor&&winterEnabled?weather.night:0,graphics.software?'performance':quality,camera);
    if(!replica)updateWorldModules(dt,renderTime,outdoor);
    applyExposure(renderer,weather.hour,weather.wet);
    setSunState(weather.sunDirection,weather.sunColor);
    const radiance=weather.replicaRadianceTexture;
    if(radiance){
      const probe=skyLight??(replicaSkyLight??=new SkyEnvironment(renderer,scene,weather.skyMesh));
      if(outdoor)probe.useRadiance(radiance,.46);
      else scene.environmentIntensity=0;
    }else if(skyLight){
      skyLight.configure(graphicsPreset,streetAround(camera.position.x,camera.position.z));
      skyLight.update(weather.sunDirection,weather.horizonColor,outdoor?skyEnvironmentIntensity:0,renderTime);
    }else if(replicaSkyLight){
      replicaSkyLight.dispose();
      replicaSkyLight=undefined;
    }
    worldPostFX.setGrade(gradeFor(weather.golden,weather.wet,weather.night));
    // Speed blur: hardware High and Ultra only, never for reduced-motion players.
    const blurSubjectCar=car?vehicleMotion.sample(car,alpha):undefined;
    if(blurSubjectCar)blurSubject.set(blurSubjectCar.x,blurSubjectCar.bodyHeight+.8,blurSubjectCar.z);
    else blurSubject.set(player.x,camera.position.y-.6,player.z);
    worldPostFX.setMotion(lookFX&&!motionBlurOff&&!storyReducedMotion.matches?{time:renderTime,cut:cameraCut,subject:blurSubject,
      radius:car?(car.kind==='Plane'?9:car.kind==='Bus'?6.5:car.kind==='Bike'?1.5:3.1):1.3}:undefined);
    if(skyLight||replicaSoftwareLook){
      const haze=weather.fogRange;
      worldPostFX.setAtmosphere({sunDirection:weather.sunDirection,sunTint:weather.sunColor,haze:weather.fogColor,
        density:outdoor?.45*(1-.72*weather.night)*(1-.5*weather.wet)/Math.max(240,haze.far):0,height:0,falloff:62,
        grade:outdoor?(radiance ? .9 : 1):0,contact:replicaSoftwareLook?1.20:undefined,
        replicaRadiance:outdoor?radiance:undefined,softwareOcclusion:replicaSoftwareLook?(artTier===3?8:0):undefined,
        antialias:1,wet:weather.wet,realism});
    }
    const reflectActors=puddles.update(weather.wet,camera,outdoor&&!graphics.software&&quality==='cinematic',cameraCut);
    frustum.setFromProjectionMatrix(viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    gear.root.visible=outdoor&&screen!=='main'&&!raceReturn&&
      gearBounds.center.distanceToSquared(camera.position)<gearDrawRange*gearDrawRange&&frustum.intersectsSphere(gearBounds);
    const lowActorDetail=graphics.software||quality==='performance';
    models.begin(reflectActors?undefined:camera.position,{eye:camera.position,
      range:lowActorDetail?8:quality==='cinematic'?24:16,nearbyActors:lowActorDetail?2:6,
      compact:lowActorDetail,night:weather.night,regional:!legacyGraphicsQuery,ultra:ultraGraphics,
      replicaDetail:!!replica&&artTier>=2});
    realismFrame++;
    models.skinned?.begin(camera,dt,realismFrame);
    models.vehicleBodies?.begin(camera);
    impactCues.frame(dt,camera);
    vehicleEffects.setTier(graphics.software?0:realism.tier);
    const effectsStep=clamp(renderTime-effectsTime,0,.1);effectsTime=renderTime;
    vehicleEffects.setVisible(outdoor);
    contactShadows.begin();
    if(replicaRooms?.active)online?.draw(models,camera,visible);
    if(outdoor){
      const detailRange=graphics.software?36:92;
      const flyoverTraffic=!!airReach&&artTier>=2&&camera.position.y>(replica?.spawn?.y??38)+55;
      const view=camera.matrixWorldInverse.elements;
      let occlusionPrepared=false;
      // Roundoff in bevels stays below one resolution-scaled pixel at this depth.
      const bevelDepth=canvas.height*camera.projectionMatrix.elements[5]/30+3;
      for(const v of traffic.cars){
        if(!v.active)continue;
        const dx=v.x-camera.position.x,dz=v.z-camera.position.z,rangeSq=dx*dx+dz*dz;
        const aircraft=flyoverTraffic&&v.kind==='Plane';
        const viewRange=aircraft?490:flyoverTraffic?230:150;
        if(v!==car){
          if(rangeSq>viewRange*viewRange)continue;
          if(aircraft){
            aircraftViewSphere.center.set(v.x,v.bodyHeight+1,v.z);
            if(!frustum.intersectsSphere(aircraftViewSphere))continue;
          }else if(!visible(v.x,v.z,v.bodyHeight+1))continue;
        }
        const pose=vehicleMotion.sample(v,alpha),bike=v.kind==='Bike';
        if(!reflectActors&&v!==car&&v.traffic&&!v.police&&rangeSq>75*75){
          if(!occlusionPrepared){occlusion.prepare(camera.position,camera.getWorldDirection(occlusionDirection));occlusionPrepared=true}
          if(occlusion.hidden(pose.x,pose.bodyHeight+1.15,pose.z,3.3,1.4))continue;
        }
        const castsContactShadow=rangeSq<72*72||aircraft&&!v.airborne&&rangeSq<235*235;
        const ground=castsContactShadow||bike&&v!==car?city.walkableHeight(pose.x,pose.z):pose.bodyHeight;
        const nearbyDetail=v.police&&graphics.software?19:detailRange;
        const simplified=v!==car&&rangeSq>nearbyDetail*nearbyDetail;
        if(bike&&v!==car)pose.bodyHeight=ground;
        const depth=-(view[2]*pose.x+view[6]*(pose.bodyHeight+1)+view[10]*pose.z+view[14]);
        v.draw(models,renderTime,v===car&&cockpit,pose,simplified,graphics.software||v===car||depth<=bevelDepth);
        if(castsContactShadow)contactShadows.add(pose.x,ground,pose.z,pose.yaw,
          aircraft?10.2:bike?.86:2.65,aircraft?6.5:bike?2.35:5.05);
        if(rangeSq<65*65)vehicleEffects.vehicle(v,effectsStep,weather.wet,v===car?input.driving:undefined);
      }
      vehicleEffects.update(renderTime,weather.groundLight);
      traffic.drawDrivers(models,visible);
      replicaWheels?.drawRiders(models,visible);
      if(!raceReturn){
        for(const [i,p] of peds.list.entries()){
          if(!p.active)continue;
          const pose=pedMotion.sample(p,alpha);
          // The replica pose already carries the walker's selected deck.
          // An unrestricted ground ray could hit a roof above that deck.
          if(!(replica?visible(pose.x,pose.z,pose.y+1):visible(p.x,p.z)))continue;
          const id=`walker-${i}`,reaction=reactions.reaction(id);
          const grounded=(ultraGraphics||!!replica&&artTier>=2)&&models.hasActorDetail(pose.x,pose.y,pose.z,44);
          const call=pursuitReports.onPhone(id);
          if(reaction||call){
            const look=call??reaction!.lookAt, retreat=call?0:reaction!.retreat;
            const yaw=Math.atan2(look.x-pose.x,look.z-pose.z);
            const x=pose.x-Math.sin(yaw)*retreat,z=pose.z-Math.cos(yaw)*retreat;
            let y=grounded?city.walkableHeight(x,z,pose.y+.32):pose.y;
            if(grounded&&!p.impact&&!p.streetFall&&!p.stun)y=detailPavement?.(x,z,y)??y;
            p.draw(models,{...pose,yaw,x,y,z,phone:!!call||reaction?.mood==='reporting'});
          }else{
            if(grounded){
              pose.y=city.walkableHeight(pose.x,pose.z,pose.y+.32);
              if(!p.impact&&!p.streetFall&&!p.stun)pose.y=detailPavement?.(pose.x,pose.z,pose.y)??pose.y;
            }
            p.draw(models,pose);
          }
        }
        if(!regionalPursuit)crowds.draw(models,camera,renderTime,weather.hour,weather.wet,outdoor);
        for(const {ped} of wanted.units){
          if(!ped.active)continue;
          const pose=pedMotion.sample(ped,alpha);
          if(replica?visible(pose.x,pose.z,pose.y+1):visible(ped.x,ped.z))ped.draw(models,pose);
        }
        if(!wanted.stars&&pursuitEnabled())for(const guard of ambientPatrols){
          if((guard.x-camera.position.x)**2+(guard.z-camera.position.z)**2<86**2&&
            visible(guard.x,guard.z,replica?guard.y+1:undefined))guard.draw(models);
        }
        for(const person of contactsAt)if(visible(person.x,person.z)){
          person.ped.yaw=Math.atan2(player.x-person.x,player.z-person.z);
          person.ped.draw(models);
        }
      }
      if(online)online.draw(models,camera,visible);
      if(!raceReturn)detour?.draw(models,camera,visible,renderTime,alpha,detourShotApplied);
    }
    if(car?.kind==='Bike'){
      const pose=vehicleMotion.sample(car,alpha);
      riderRotation.set(pose.pitch,pose.yaw,pose.roll);
      riderOffset.set(0,player.y,0).applyEuler(riderRotation);
      riderPose.x=pose.x+riderOffset.x;riderPose.y=pose.bodyHeight+riderOffset.y;riderPose.z=pose.z+riderOffset.z;
      riderPose.yaw=pose.yaw;riderPose.pitch=pose.pitch;riderPose.roll=pose.roll;
      player.draw(models,alpha,riderPose);
    }else if(water.mode){
      drawSwimmer(models,water,player.appearance,renderTime,alpha);
    }else if(!car&&!busRide&&!air.mode&&!(detourShotApplied&&detour?.cinematics.stagesCast)){
      const pose=player.renderPose(alpha);
      player.draw(models,alpha,undefined,water.wetness);
      if(screen!=='main'){
        const floor=replicaRooms?.active?replicaRooms.groundAt(pose.x,pose.z):city.walkableHeight(pose.x,pose.z);
        const spread=Math.max(0,pose.y-floor)*.36;
        contactShadows.add(pose.x,floor,pose.z,pose.yaw,.73+spread,.85+spread);
      }
    }
    if(!outdoor&&!replicaRooms?.active)activities.prepareInteriorView(models,camera,renderTime,visible);
    models.skinned?.finish();models.vehicleBodies?.finish();
    contactShadows.finish();models.finish();
    if(localProbe&&realism.probe.size>0&&(!replica||(outdoor&&!airReach))){
      const focus=car?vehicleMotion.sample(car,alpha):null;
      if(focus){probeFocus.x=focus.x;probeFocus.y=focus.bodyHeight+1.1;probeFocus.z=focus.z}
      else{probeFocus.x=camera.position.x;probeFocus.y=camera.position.y;probeFocus.z=camera.position.z}
      localProbe.update(renderer,scene,probeFocus);
    }
    const shadows=renderer.shadowMap;
    regionalPostFX=lookFX||replicaSoftwareLook;
    regionalCascades=lookFX&&outdoor&&shadows.enabled;
    // Interiors sit outside the outdoor map and have no sun-shadow casters.
    if(shadows.enabled&&outdoor&&shadowRefresh.update(t,player.x,player.z,camera.matrixWorld.elements,quality,weather.wet,cameraCut)){
      shadows.needsUpdate=true;
    }
    if(renderTiming)renderTiming.render(renderScene,shadows.enabled&&shadows.needsUpdate);
    else renderScene();
    if(captureFieldPhoto){
      captureFieldPhoto=false;
      fieldPhoto=canvas.toDataURL('image/jpeg',.85);
      phoneUI.refresh();
    }
    if(autoResolution&&screen==='playing'){
      const next=adaptiveResolution.update(dt,resolution);
      if(next!==resolution){resolution=next;resize()}
    }
  }
  uiTimer+=dt;if(uiTimer>=.10){uiTimer=0;refreshHud()}
}
// A hit-stop slows the simulation by skipping whole fixed steps, so every
// step keeps its length; the render alpha follows the slowed clock meanwhile.
let hitStopCarry=0,hitStopping=false;
function simulate(dt:number){
  impactCues.update(dt);
  const scale=impactCues.timeScale;
  if(scale>=1){hitStopping=false;hitStopCarry=0;tick(dt);return}
  hitStopping=true;hitStopCarry+=dt*scale;
  if(hitStopCarry+1e-9>=dt){hitStopCarry-=dt;tick(dt)}
}
const loop=new Loop(simulate,(dt,alpha)=>draw(dt,hitStopping?hitStopCarry/STEP:alpha),()=>input.update());
function debug(){return {lastOffense,screen,modal,frames:loop.frames,avgFrameMs:loop.average,simulationSeconds:t,x:player.x,z:player.z,yaw:player.yaw,viewYaw,inVehicle:!!car,vehicle:car?.kind??'',odometer:car?.odometer??0,speed:car?.speed??0,damage:car?.damage??0,cash,health:player.health,armor:player.armor,stars:wanted.stars,clearTime:wanted.clearTime,arrest:wanted.arrest,police:wanted.units.filter(u=>u.car.police&&u.car.active).length,policeUnits:wanted.units.filter(u=>u.ped.active||u.car.police&&u.car.active).map(u=>({x:u.foot?u.ped.x:u.car.x,z:u.foot?u.ped.z:u.car.z,foot:u.foot})),traffic:traffic.cars.filter(c=>c.active&&c.traffic).length,nearbyTraffic:traffic.cars.filter(c=>c.active&&c.traffic&&Math.hypot(c.x-player.x,c.z-player.z)<130).length,peds:peds.list.length,interior:activities.interior,objective:activities.objective,prompt:activities.prompt,hudPrompt:hud.prompt,target:activities.target,mission:activities.save(),hour:weather.hour,night:weather.night,wet:weather.wet,cockpit,draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,autoResolution,resolution,shadows:renderer.shadowMap.enabled,width:canvas.width,height:canvas.height}}
/** ?verify: pins pavement wetness (0..1) for captures; null or a negative value restores the weather's own. */
function setWet(value:number|null){
  wetOverride=value===null||!Number.isFinite(value)||value<0?null:clamp(value,0,1);needsDraw=true;
  return wetOverride;
}
/** ?verify: the realism budget and what each lazily loaded system reports. */
function realismProof(){
  const characters=skinnedActors?.stats()??null,vehicles=vehicleBodies?.stats()??null;
  const world=worldStats();
  // A world module still building its assets (stats().loading) counts as loading, so captures wait for it.
  const loading=Object.fromEntries(realismSystems.map(system=>[system.name,system.loading||
    world.modules[system.name as WorldModuleName]?.loading===true]));
  return {budget:realism,attached:{characters:!!models.skinned,vehicles:!!models.vehicleBodies},loading,
    characters,vehicles,probe:localProbe?.stats()??null,impact:impactCues.stats(),crowds:{...crowds.stats},
    bytesLoaded:(characters?.bytesLoaded??0)+(vehicles?.bytesLoaded??0),world};
}
const textureTally={key:'',textures:0,bytes:0};
/** Textures reachable from the scene (materials, uniforms, background, environment, shadow maps): count and w*h*4*1.33 bytes. Cached until the renderer's texture count changes. */
function sceneTextures(){
  const key=`${renderer.info.memory.textures}:${Math.floor(realismFrame/120)}`;
  if(key===textureTally.key)return textureTally;
  const seen=new Set<T.Texture>();
  const visit=(value:unknown)=>{
    if(value instanceof T.Texture)seen.add(value);
    else if(value instanceof T.WebGLRenderTarget)for(const texture of value.textures)seen.add(texture);
  };
  visit(scene.background);visit(scene.environment);
  scene.traverse(object=>{
    const light=object as T.Light;
    if(light.isLight&&light.shadow?.map)visit(light.shadow.map);
    const mesh=object as T.Mesh;
    if(!mesh.material)return;
    for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
      for(const value of Object.values(material))visit(value);
      const uniforms=(material as T.ShaderMaterial).uniforms;
      if(uniforms)for(const uniform of Object.values(uniforms))visit(uniform?.value);
    }
  });
  let bytes=0;
  for(const texture of seen){
    const image=texture.image as {width?:number;height?:number;depth?:number}|{width?:number;height?:number}[]|null;
    const faces=Array.isArray(image)?image:[image];
    for(const face of faces){
      const w=Number(face?.width)||0,h=Number(face?.height)||0,depth=Number((face as {depth?:number}|null)?.depth)||1;
      bytes+=w*h*depth*4*1.33;
    }
  }
  Object.assign(textureTally,{key,textures:seen.size,bytes:Math.round(bytes)});
  return textureTally;
}
/** ?verify: round-three world modules, draw counts and texture memory. */
function worldStats():WorldStats{
  const names:WorldModuleName[]=['canopy','nightLights','places','streetLife','ambience'];
  const textures=sceneTextures();
  return {tier:realism.tier,
    modules:Object.fromEntries([...worldModules].map(([name,module])=>[name,module.stats()])),
    loading:Object.fromEntries(names.map(name=>[name,realismSystems.find(system=>system.name===name)?.loading??false])) as Record<WorldModuleName,boolean>,
    solids:Object.fromEntries([...worldSolids].map(([name,set])=>[name,set.size])),
    draws:renderer.info.render.calls,triangles:renderer.info.render.triangles,textures:textures.textures,textureBytes:textures.bytes};
}
/** ?verify: drives a car into street person `index` at `speed` m/s through the ordinary contact path. */
function stageVehicleHit(index:number,speed=12){
  const p=peds.list[index];
  if(!p?.active||p.stun>0||!Number.isFinite(speed)||speed<=3.5)return false;
  const yaw=p.yaw,v=traffic.offer('Courier',p.x-Math.sin(yaw)*1.2,p.z-Math.cos(yaw)*1.2,yaw);
  v.speed=speed;v.vx=Math.sin(yaw)*speed;v.vz=Math.cos(yaw)*speed;
  pedestrianContact(v);
  // The staged car is no traffic agent, so nothing would move it: drive it on through the person.
  stagedHit=p.stun>0?{v,speed,age:0}:null;
  return {hit:p.stun>0,ped:index,vehicle:{x:v.x,z:v.z,yaw,speed:v.speed}};
}
/** ?verify: the car of stageVehicleHit keeps the requested speed for STAGED_DRIVE s, then brakes to a stop. */
const STAGED_DRIVE=1,STAGED_BRAKE=7;
let stagedHit:{v:Vehicle;speed:number;age:number}|null=null;
function advanceStagedHit(dt:number){
  const s=stagedHit!,v=s.v;
  if(!v.active||v.occupied||v.traffic){stagedHit=null;return}
  s.age+=dt;
  const speed=Math.max(0,s.speed-STAGED_BRAKE*Math.max(0,s.age-STAGED_DRIVE));
  const fx=Math.sin(v.yaw),fz=Math.cos(v.yaw),toX=v.x+fx*speed*dt,toZ=v.z+fz*speed*dt;
  let fraction=driveableFraction(v,v.x,v.z,toX,toZ,v.yaw);
  for(const other of traffic.cars)if(other!==v&&other.active)fraction=Math.min(fraction,sweepPassiveVehicle(v,toX,toZ,v.yaw,other,fraction));
  v.x+=(toX-v.x)*fraction;v.z+=(toZ-v.z)*fraction;
  v.speed=fraction<1?0:speed;v.vx=fx*v.speed;v.vz=fz*v.speed;v.braking=s.age>STAGED_DRIVE&&v.speed>0;
  if(!v.speed){v.braking=false;stagedHit=null}
}
function pursuitBenchmark(level:number){
  if(!inspect||online?.inLobbySession||!Number.isInteger(level)||level<1||level>6)return false;
  wanted.restorePursuit(level,{...pursuitPoint(),riding:!!car});regionalPursuit=true;uiTimer=1;
  return !!wanted.pursuit;
}
function pursuitProof(){
  return {pursuit:wanted.pursuit,difficulty:pursuitDifficulty,pendingReports:pursuitReports.count,
    ambientWitness:ambientWitness(pursuitPoint()),station:pursuitTuning.patrolStation,
    paintBay:{...pursuitTuning.resprayBay,inside:insidePaintBay,seen:paintBaySeen},roadblock:patrol.roadblock,
    searchlight:patrol.searchlight,scanner:scannerCaption};
}

function waterProof(){
  const p=water.pose;
  return {mode:water.mode,body:water.bodyId,x:player.x,y:player.y,z:player.z,surface:water.surface,
    bottom:water.bottom(p.x,p.z),breath:water.breath,wetness:water.wetness,stroke:p.stroke,
    freestyle:water.freestyle,submerged:water.submerged,exitKind:water.exitKind,safeExit:water.safeExit};
}

function isolateCollisionFixture(){
  collisionFixture=true;
  collisionTrace.length=0;
  for(const vehicle of traffic.cars)if(!vehicle.occupied)vehicle.active=false;
}

function collisionSample(){
  return {x:player.x,z:player.z,speed:car?.speed??0,yaw:player.yaw,health:player.health,
    inVehicle:!!car,vehicle:car?.kind??'',damage:car?.damage??0,simulationSeconds:t,screen,
    impact:padImpact,impactCount:padImpactCount,vehicleY:car?.bodyHeight};
}

type ImpactFixture={id:string;kind:'wall';x:number;z:number;yaw:number;stopDistance:number;speed?:number};
let impactFixtures:ImpactFixture[]|undefined;
function solidProof(){
  if(!impactFixtures){
    impactFixtures=[{id:'tree',kind:'wall',x:1511.93780402,z:-1432.49015138,yaw:Math.PI/2,stopDistance:13.68814711}];
    for(const kind of ['hill','mountain'] as const){
      let sample:ImpactFixture|undefined;
      for(const feature of city.impactExamples){
        if(feature.kind!==kind)continue;
        for(const yaw of [0,Math.PI,Math.PI/2,-Math.PI/2,.72,-.72,2.35,-2.35]){
          const sx=Math.sin(yaw),sz=Math.cos(yaw),radius=(Math.abs(sx)*feature.w+Math.abs(sz)*feature.d)/2;
          const x=feature.x-sx*(radius+10),z=feature.z-sz*(radius+10);
          const flat=city.walkableHeight(x,z);
          if(flat>.23||!worldMotion.canStand(x,flat,z))continue;
          const hit=worldMotion.cameraHit(x,.69,z,sx,sz,radius+10);
          if(!hit||hit.timeOfImpact<8||Math.abs(hit.normal.y)>.62||!physics.supportsSceneQuery(hit.collider))continue;
          // Aim at the face itself, so driving diagonally around its shoulder
          // cannot be mistaken for passing through the terrain.
          if(-hit.normal.x*sx-hit.normal.z*sz<.90)continue;
          const faceX=x+sx*hit.timeOfImpact,faceZ=z+sz*hit.timeOfImpact;
          if(Math.abs(faceX-feature.x)>feature.w*.62||Math.abs(faceZ-feature.z)>feature.d*.62||
            city.walkableHeight(faceX+sx*4,faceZ+sz*4)<2)continue;
          sample={id:kind,kind:'wall',x,z,yaw,stopDistance:hit.timeOfImpact,speed:38};
          break;
        }
        if(sample)break;
      }
      if(sample)impactFixtures.push(sample);
    }
  }
  return {fixtures:impactFixtures,vehicleY:car?.bodyHeight??0,counts:city.solidWorld.counts,
    openShore:{x:-392,z:-1310,yaw:Math.PI}};
}
function vantage(name:'square'|'museum'|'chase'){
  landmarkReview=null;
  if(name==='chase'){foot(14,33,-Math.PI/2);const v=traffic.offer('Courier',14,33,-Math.PI/2);v.speed=8;v.vx=-8;ride(v);weather.hour=22.1;weather.update(0,v.x,v.z);wanted.set(2);wanted.update(1/60,v.x,v.z,v.yaw,v.speed,true,false)}
  else {wanted.set(0);const v=views[name];foot(v.eye[0],v.eye[2]);weather.hour=15.2;weather.update(0,player.x,player.z)}
  fixedView=name;snap=true;uiTimer=1;
}
function landmarkView(view:LandmarkReview){
  if(online?.inLobbySession||![...view.eye,...view.aim,view.hour].every(Number.isFinite))return;
  foot(view.eye[0],view.eye[2]);
  wanted.set(0);fixedView='';landmarkReview=view;
  weather.hour=view.hour;weather.update(0,player.x,player.z);
  snap=needsDraw=true;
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
    if(lane.reverse)traffic.stage(i*2+1,lane.reverse,lane.len-distance);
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
function stageStreetDriver(x:number,z:number,yaw:number,options:{side?:1|-1;speed?:number;kind?:string;passengers?:number;offset?:number}={}){
  const side=options.side===1?1:-1,offset=clamp(options.offset??2.10,1.8,3.8)*side;
  foot(x+offset*Math.cos(yaw),z-offset*Math.sin(yaw),yaw);
  const candidate=traffic.cars[0].place(options.kind??'Courier',x,z,yaw);
  if(replica)candidate.bodyHeight=replica.walkableHeight(x,z);
  candidate.speed=clamp(options.speed??0,0,3.4);
  candidate.vx=Math.sin(yaw)*candidate.speed;candidate.vz=Math.cos(yaw)*candidate.speed;
  if(options.passengers!==undefined)candidate.streetOccupants=1+clamp(options.passengers,0,4);
  candidate.traffic=true;
  streetFixtureDriver=candidate;collisionFixture=true;
  vehicleMotion.capture(candidate);uiTimer=1;
  return {id:candidate.id,x:candidate.x,z:candidate.z,speed:candidate.speed};
}
function theftProof(parkingId?:number){
  const attempt=vehicleTheft;
  const parked=parkingId===undefined?nearbyBakedParked():replicaParked?.find(parkingId);
  const v=attempt?.vehicle??attempt?.plan.vehicle??car;
  return {phase:attempt?.sequence.phase??null,phases:theftPhases,parked:parked?{...parkedTheftTarget(parked),id:parked.id,
    locked:parkedLockFor(parked.id)==='locked'}:null,candidate:attempt?{...attempt.target,id:attempt.plan.vehicle.id,
    parkingId:attempt.parked?.id,doorOpen:v?.doorAngle(t)??0,side:attempt.plan.side}:null,
    last:lastVehicleTheft,vehicle:car?{id:car.id,kind:car.kind,paint:car.color,scooter:car.scooter}:null,
    stage:streetFixtureDriver?{id:streetFixtureDriver.id,x:streetFixtureDriver.x,z:streetFixtureDriver.z,speed:streetFixtureDriver.speed}:null,
    drivers:traffic.driverReactions().map(({driver,reaction,vehicle})=>({id:vehicle.id,x:driver.x,z:driver.z,
      stun:driver.stun,ragdoll:!!driver.impact,reaction}))};
}
function stageStreetWalker(x:number,z:number,yaw:number,index:number){
  const ped=peds.list[index];
  if(ped){Object.assign(ped,{x,z,yaw,active:true,stun:0,...(replica?{y:replica.walkableHeight(x,z)}:{})});pedMotion.capture(ped)}
}
function streetProof(){
  return {jobs:streetJobs.view(),props:streetProps,used:[...street.used],hasBlaster:street.hasBlaster,
    parked:{bike:streetBikeLocation,scooter:streetScooterLocation},
    vehicle:car?{id:car.id,scooter:car.scooter,doorOpen:car.doorAngle(t)}:null,
    driverExitCount:traffic.activeDriverExits,street:peds.list.map((_,index)=>peds.streetMood(index))};
}
Object.assign(window,{__game:{debug:()=>({...debug(),quality,graphicsPreset,softwareRenderer:graphics.software,adapter:graphics.adapter,drawDistance:distance,renderTiming:renderTiming?.stats,...(inspect?{vehicleStyle:car?{paint:car.paintOverride,decal:car.decal}:null}:{}),...(renderTiming?{rainSegments:weather.rainSegments,puddles:puddles.stats}:{})}),trafficAround,...(inspect?{fx:lookControls,vantage,landmarkView,stress,pursuitBenchmark,pursuitProof,clock:()=>t,solidProof,waterProof,streetProof,replicaTravel,replicaProof,spawnProof,stageStreetDriver,stageStreetWalker,theftProof,hudProof:()=>ui.hudProof(),isolateCollisionFixture,collisionSample,collisionTrace:()=>collisionTrace,auditTraffic:()=>auditTraffic(graph),auditOsm:verifyGraft,travel:foot,relayPanel:()=>{const s=planning.sites;foot(s.panel.x,s.panel.z);const a=planningActor();planning.advance({...a,x:s.casing.x,z:s.casing.z});if(!planning.view(a).assist)planning.inviteAssist();return planning.advance(planningActor())?.kind??null},relayView:()=>{const v=planning.view(planningActor());return {stage:v.stage,assist:v.assist,board:v.board}},doors,save:store,reset:()=>start(false,false),setHour:(h:number)=>{weather.hour=h},race:()=>races.hud,suspension:()=>({vehicle:physics.kind,grounded:physics.grounded}),fieldFixture,look:(x:number,z:number,yaw:number,p=.3)=>{foot(x,z,yaw);viewYaw=yaw;pitch=p;snap=true;weather.hour=15.2},landmarks:()=>({safe:safeZones.label,campus:safeZones.current?.id??'',combat:combatOK(),gearVisible,district:hud.district,...landmarkFun.save()}),phone:()=>phone.state,gear:()=>gear.snapshot(),waypoint:()=>ui.waypoint,regional:()=>({lead:regionalStory.lead.id,story:regionalStory.save(player.health),plan:planning.view(planningActor()),training:{...training.view(trainingActor()),targets:training.targets,clears:training.clears},water:water.mode,air:air.mode,airStage:air.stage}),lights:()=>({...winter?.stats,visible:winter?.group.visible??false}),rain:()=>weather.captureRain(player.x,player.z),wanted:(n:number)=>wanted.set(n),kit:()=>encounters.save(),drive:(x:number,z:number,yaw:number,speed:number)=>{foot(x,z,yaw);const v=traffic.offer('Courier',x,z,yaw);v.speed=speed;v.vx=Math.sin(yaw)*speed;v.vz=Math.cos(yaw)*speed;ride(v)},peds:()=>peds.list.map((p,i)=>({i,x:p.x,z:p.z,y:p.y,yaw:p.yaw,active:p.active,cop:!!p.cop,mood:encounters.moodOf(i),stun:p.stun,fall:p.streetFall,dizzy:p.streetDizzy,ragdoll:!!p.impact})),setWet,realism:realismProof,hit:stageVehicleHit,worldStats,worldModule:(name:WorldModuleName)=>worldModules.get(name),effects:()=>({system:vehicleEffects,car}),postFX:()=>worldPostFX}: {})}});
if(parameters.has('padverify'))Object.assign(window,{__padProof:()=>({
  product:'bta-6ix',screen,vehicle:car?.kind??'',x:player.x,z:player.z,yaw:player.yaw,speed:car?.speed??0,
  input:{...input.driving,scheme:input.pad.scheme,profile:input.pad.name,lookX:input.pad.lookX,lookY:input.pad.lookY},
  camera:{x:camera.position.x,y:camera.position.y,z:camera.position.z,yaw:viewYaw},
  impact:padImpact,impactCount:padImpactCount,rumble:input.pad.rumble,
})});
window.addEventListener('pagehide',store);
function detourActor():DetourActor{
  return {x:player.x,z:player.z,yaw:player.yaw,health:player.health,speed:car?.speed??player.speed,
    vehicle:car===detourCar?(car.kind==='Wagon'?'van':'loaner'):car?(car.kind==='Bike'?'bike':'other'):null};
}
function savedDetourActive(){return (detourRaw as {mode?:unknown}|null|undefined)?.mode==='on'}
function savedDetourMounted(){
  const saved=detourRaw as {active?:'raul'|'samantha';leads?:Partial<Record<'raul'|'samantha',{inVan?:unknown}>>}|null|undefined;
  return savedDetourActive()&&!!saved?.active&&saved.leads?.[saved.active]?.inVan===true;
}
function loadDetour(){
  return detour?Promise.resolve(detour):detourLoading??=(import('./systems/detour/runtime')
    .then(module=>detour=module.createDetour(detourGame))
    .finally(()=>{detourLoading=null}));
}
function detourBusy(){return !!(raceReturn||activities.active||insideRoom()||busRide||water.mode||air.mode)}
function detourAvailable(){return !detourBusy()&&!wanted.stars}
function detourCanOpen(restoring:boolean){
  if(detourBusy()&&restoring){resumeDetourWhenClear=true;return false}
  if(!restoring&&!detourAvailable()){ui.toast('Finish your current activity before starting the story');return false}
  return true;
}
function openDetour(resume:boolean,id:DetourStoryId='detour',restoring=false){
  if(online?.inLobbySession&&!restoring){ui.toast('Open a crew story from the lobby');return}
  if(!detourCanOpen(restoring))return;
  const initial=(!hasSession||screen==='main')?startReady(!!readSave(),false,false):undefined;
  if(hasSession&&screen!=='playing')playing(false);
  const launch=++detourLaunch;
  void Promise.resolve(initial).then(async()=>{
    if(replica&&!resume){
      const garage=REPLICA_DETOUR_MAP.places.garage;
      if(!await replica.warm(garage.x,garage.z))throw new Error('Story start collision is unavailable');
    }
    return loadDetour();
  }).then(story=>{
    if((!initial&&launch!==detourLaunch)||online?.inLobbySession)return;
    if(screen!=='playing'){if(restoring)resumeDetourWhenClear=true;return}
    if(!detourCanOpen(restoring))return;
    const raw=story.save()??detourRaw;
    story.open(raw,id,resume,undefined,false,storyPresentation&&(!resume||!raw));
  }).catch(error=>{
    console.warn('Story could not load',error);ui.toast('The story could not load. Try again from the menu.');
  });
}
const detourGame:DetourGame={
  map:replica?REPLICA_DETOUR_MAP:undefined,
  graph,get physics(){return physics},car:detourCar,software:graphics.software,verify:inspect,presentation:storyPresentation,
  storyVoiceEnabled:()=>storyVoiceEnabled,
  recordedVoice:recordedVoices.playStory,prefetchVoice:id=>recordedVoices.prefetch(id),
  actor:detourActor,
  ground:(x,z)=>city.walkableHeight(x,z),
  move:(x,z,toX,toZ)=>{
    const y=city.walkableHeight(x,z),end=city.walkableHeight(toX,toZ,y+.31);
    return worldMotion.moveActor(x,y,z,toX,Math.max(y-.22,end),toZ,traffic.cars);
  },
  moveSupportingActor:(kind,from,to)=>{
    const y=city.walkableHeight(from.x,from.z),end=city.walkableHeight(to.x,to.z,y+.29);
    if(kind==='escort'){
      const step=worldMotion.moveActor(from.x,y,from.z,to.x,Math.max(y-.22,end),to.z,traffic.cars);
      return {x:step.x,z:step.z,yaw:to.yaw};
    }
    const tail={kind:'Courier',x:from.x,z:from.z,yaw:from.yaw,bodyHeight:y};
    let fraction=worldMotion.vehicleFraction(tail,from.x,y,from.z,to.x,end,to.z,to.yaw);
    for(const other of traffic.cars)if(other.active)fraction=sweepPassiveVehicle(tail,to.x,to.z,to.yaw,other,fraction);
    return {x:from.x+(to.x-from.x)*fraction,z:from.z+(to.z-from.z)*fraction,
      yaw:from.yaw+angleDelta(from.yaw,to.yaw)*fraction};
  },
  place:pose=>{
    if(replica&&!replica.collisionReady(pose.x,pose.z)){
      void replicaTravel(pose.x,pose.z,pose.yaw,!pose.inVan).then(ready=>{
        if(!ready)return;
        if(pose.health!==undefined)player.health=pose.health;
        if(pose.inVan&&detourCar.active)rideAtEntry(detourCar);
      });
      return;
    }
    const clear=detour?.barriers.resolve(pose.x,pose.z,.55);
    const yaw=clear?.hit&&!pose.inVan?Math.atan2(-clear.nx,-clear.nz):pose.yaw;
    const x=clear?.x??pose.x,z=clear?.z??pose.z;
    const mounted=pose.inVan&&detourCar.active;
    const standing=mounted||safeWaterExit(x,z)?{x,z}:clearResumePose(x,z,yaw,undefined,
      (cx,cz)=>!detour?.barriers.resolve(cx,cz,.31).hit);
    const view=replica&&!mounted&&!insideRoom()?viewClearPose(standing.x,standing.z,yaw):null;
    foot(view?.x??standing.x,view?.z??standing.z,view?.yaw??yaw);
    if(pose.health!==undefined)player.health=pose.health;
    if(mounted)rideAtEntry(detourCar);
  },
  appearance:look=>{if(look)player.setLeadAppearance(look);else applyLeadAppearance();refreshVehicleStyle();needsDraw=true},
  spawnVehicle:(kind,pose,damage)=>{
    const mounted=car===detourCar;
    if(mounted)foot(player.x,player.z,player.yaw);
    detourCar.place(kind==='van'?'Wagon':'Courier',pose.x,pose.z,pose.yaw);
    detourCar.color=kind==='van'?0x557c86:0xb77c43;
    detourCar.damage=damage;
    if(replica)detourCar.bodyHeight=replica.walkableHeight(pose.x,pose.z);
    vehicleMotion.capture(detourCar);
    if(mounted)ride(detourCar,true);
  },
  clearVehicle:()=>{if(car===detourCar)foot(player.x,player.z,player.yaw);detourCar.active=detourCar.occupied=false},
  clearRoadClosures:exit=>{
    for(const v of traffic.cars){
      if(!v.active||v.traffic||v.police)continue;
      const next=exit(v.x,v.z,v.yaw);
      if(!next)continue;
      const mounted=v===car;
      if(mounted)physics.detach();
      v.x=next.x;v.z=next.z;v.yaw=next.yaw;v.speed=v.vx=v.vz=0;
      if(mounted)ride(v,true);else vehicleMotion.capture(v);
    }
  },
  sendStoryAct:(verb,step,choice)=>online?.storyAction(verb,step,choice)??false,
  hour:value=>{weather.hour=value;weather.update(0,player.x,player.z)},
  toast:text=>{ui.toast(text);uiTimer=1},pay:amount=>{cash=Math.max(0,cash+amount)},save:store,
  modal:(open,lock=false)=>{if(open)modalOpen('detour');else if(modal==='detour'){playing(lock);if(storyPresentation)snap=true}needsDraw=true},
  ring:()=>audio.phoneRing(),
  waypoint:(x,z,name)=>mapWaypoint({x,z,name}),
  companionShadow:(x,y,z,yaw)=>contactShadows.add(x,y,z,yaw,.73,.85),drawCount:()=>renderer.info.render.calls,
  verifyDrive:(x,z,yaw,speed)=>{
    if(!detourCar.active)return;
    foot(x,z,yaw);detourCar.x=x;detourCar.z=z;detourCar.yaw=yaw;
    detourCar.speed=speed;detourCar.vx=Math.sin(yaw)*speed;detourCar.vz=Math.cos(yaw)*speed;ride(detourCar,true);
  },
};
/** Wire indexes shared with online/protocol.ts (a unit test keeps them equal). */
const ambientKinds=['','Courier','Wagon','Sprint','GT','Bike'],ambientPoliceForms=['Patrol','Sprint','Wagon'];
const onlineBridge:GameBridge={
  map:()=>replicaMode?REPLICA_ONLINE_MAP:undefined,
  pose:()=>{
    const anim=car?(car.airborne?'fly':car.kind==='Bike'?'ride':'drive'):water.mode?'swim':air.mode?'fly':player.speed>4.5?'run':player.speed>.3?'walk':'idle';
    const lead=detour?.lead??regionalStory.lead.id;
    return car?{x:car.x,y:car.bodyHeight,z:car.z,yaw:car.yaw,vehicle:car.scooter?'Scooter':car.kind,anim,lead}
      :{x:player.x,y:water.mode||air.mode||!replica?player.y:player.renderPose(1).y,z:player.z,yaw:player.yaw,vehicle:'',anim,lead,
        ...(replicaRooms?.active?{room:{door:replicaRooms.active.id,index:replicaRooms.roomIndex}}:{})};
  },
  world:()=>({hour:weather.hour,regional:weather.regionalWeatherEnabled}),
  setWorld:(hour,regional)=>{
    if(Math.abs(angleDelta(weather.hour/24*Math.PI*2,hour/24*Math.PI*2))>.013)weather.hour=hour;
    if(weather.regionalWeatherEnabled!==regional)weather.setRegionalWeather(regional);
  },
  playing:()=>screen==='playing',
  started:()=>hasSession,
  play:()=>{if(physics)void startReady(!!readSave())},
  resume:()=>{if(hasSession)playing()},
  teleport:async(x,z)=>{
    if(!hasSession||raceReturn||activities.active||insideRoom()||busRide||water.mode||air.mode||car?.airborne){ui.toast('Finish what you are doing first, then meet up');return}
    if(replica){if(!await replicaTravel(x,z))ui.toast('That meetup point is unavailable');return;}
    const destination=safeWaterExit(x,z)?{x,z}:clearResumePose(x,z,player.yaw);
    foot(destination.x,destination.z);
  },
  toast:text=>ui.toast(text),
  releasePointer:unlock,
  ground:(x,z)=>city.walkableHeight(x,z),
  cosmetics:(color,decal)=>{
    onlinePaint=color;onlineDecal=decal;
    refreshVehicleStyle();needsDraw=true;
  },
  avatar:look=>{
    onlineAvatarLook=look;
    if(!detour?.lead)applyLeadAppearance();
    needsDraw=true;
  },
  ambient:{
    source:sink=>{
      for(let i=0;i<traffic.cars.length;i++){
        const v=traffic.cars[i],k=ambientKinds.indexOf(v.kind);
        if(v.active&&v.traffic&&!v.occupied&&!v.police&&v!==car&&k>0&&
          !replicaWheels?.owns(v))sink.car(i,k,v.x,v.z,v.yaw,v.placementGeneration,v.color,v.bodyHeight);
      }
      for(let i=0;i<wanted.units.length;i++){
        const {car:c,ped:p}=wanted.units[i],form=ambientPoliceForms.indexOf(c.kind);
        if(c.active&&c.police&&!c.occupied&&form>=0)sink.police(i*2,form,c.x,c.z,c.yaw,c.placementGeneration,c.color,c.bodyHeight);
        if(p.active)sink.police(i*2+1,3,p.x,p.z,p.yaw);
      }
      for(let i=0;i<peds.list.length;i++){const p=peds.list[i];if(p.active&&!p.cop&&p.stun<=0)sink.ped(i,p.x,p.z,p.yaw)}
    },
    suppress:on=>{traffic.ambientOff=on;peds.ambientOff=on;needsDraw=true},
  },
  theft:{removed:suppressTheftSource,cleared:clearRemoteThefts},
  coop:()=>{const a=planningActor(),p=planning.view(a);return {board:p.assist?p.board:null,target:planning,actor:a,result:r=>planningResult(r)}},
  story:{
    available:detourAvailable,
    start:async(id,recover)=>{if(!hasSession)await startReady(!!readSave(),false,false);(await loadDetour()).open(detour?.save()??detourRaw,id,true,recover,true)},
    snapshot:()=>detour?.crewSnapshot()??null,
    mirror:async(snapshot,lead)=>{if(!hasSession)await startReady(!!readSave(),false,false);(await loadDetour()).mirror(snapshot,lead,detourRaw)},
    peer:(lead,pose)=>detour?.peer(lead,pose),
    act:(lead,act,pose)=>detour?.remoteAct(lead,act,pose),
    close:()=>detour?.endCrew(),
  },
};
/** Loads the online module on first use. Without VITE_ONLINE_URL this never runs. */
function openOnline(code=''){
  if(!onlineConfigured)return;
  const saved=hasSession?null:readSave();
  if(wanted.lastReported||saved?.regional?.activePursuit===true&&saved.stars>0){
    ui.toast('Clear the active solo pursuit before entering a lobby.');return;
  }
  if(online){online.open(code);return}
  if(onlineLoading)return;
  onlineLoading=true;
  import('./online/runtime').then(m=>{online=m.createOnline(onlineBridge);online.open(code)})
    .catch(error=>{console.warn('Online menu failed to load',error);ui.toast('Online play could not load. Try refreshing.')})
    .finally(()=>{onlineLoading=false});
}
physicsReady.then(async ready=>{
  physics=ready;
  worldMotion=new WorldMotion(ready.queryWorld);
  if(replica){
    await replica.open(ready,new URL('replica/v1/manifest.json',new URL(import.meta.env.BASE_URL,document.baseURI)));
    if(autoReplica)ui.toast('Playing in the Bentonville replica. Switch worlds in Settings.');
    const stream=replica.stream!;
    if(stream.manifest.id!==REPLICA_ONLINE_MAP)throw new Error(`Unexpected replica revision ${stream.manifest.id}`);
    const assetBase=new URL('replica/v1/',new URL(import.meta.env.BASE_URL,document.baseURI));
    void replicaParked?.load(stream,new URL('parked-actors.json',assetBase));
    const mapView=new ReplicaMapView(stream.manifest,()=>stream.tiles,new URL('atlas-roads.bin',assetBase));
    replica.setGroundOverview(()=>mapView.overviewRoads(),new URL('ortho-detail/index.json',assetBase));
    mapView.landmarks.push(...replicaAirfields.map(({x,z,name})=>({x,z,name})),replicaLakeLaunch,replicaAirClub.field,...regionalLife.stops,REPLICA_TRAINING_SITE,{...REPLICA_GEAR_SITE,name:'Fresh Paint Practice'});
    ui.setReplicaMap(mapView);
    replicaSafe=new ReplicaSafeAreas(stream);
    graph.syncReplica(stream.tiles,spawnPose());
    traffic.setReplicaSupport((x,z,ceiling)=>replica.groundAt(x,z,ceiling),(kind,x,y,z,yaw)=>worldMotion.canPark(kind,x,y,z,yaw));
    peds.setReplicaSupport((x,z,ceiling)=>replica.groundAt(x,z,ceiling));
    const sweep=new AircraftCollision(ready.queryWorld,ready.supportsSceneQuery,()=>traffic.cars).sweep;
    flightWorld={
      loaded:(x,z)=>{
        if(replica.collisionReady(x,z))return true;
        const bounds=replica.bounds;
        if(!bounds||x<bounds.minX||x>bounds.maxX||z<bounds.minZ||z>bounds.maxZ)return false;
        return !replica.containsArchive(x,z);
      },
      minimumAltitude:(x,z)=>replica.contains(x,z)?undefined:90,
      groundAt:(x,z,ceiling)=>replica.groundAt(x,z,ceiling),
      sweep,
      landable:(x,z,floor)=>{const wet=stream.waterAt(x,z);return !wet||wet.surface<floor+.07},
    };
    standWorld={...flightWorld,loaded:(x,z)=>replica.collisionReady(x,z)};
    streetView=new ReplicaStreetNetwork(scene,stream,(x,z)=>city.walkableHeight(x,z),streetAllowed,mappedStreetProps,(x,z)=>{
      const floor=replica.groundAt(x,z);
      return floor!==undefined&&!stream.waterAt(x,z)&&worldMotion.canStand(x,floor,z);
    });
    replicaApronParking=new ReplicaApronParking(replica.root,ready);
    replicaParked?.setDecoration(streetView,replicaApronParking);
  }
  streetView.attachCollisions(physics);
  traffic.setMotionGuard(driveableFraction);
  traffic.setDriverStep((driver,x,z,v)=>{
    const floor=city.walkableHeight(driver.x,driver.z,driver.y+.4),end=city.walkableHeight(x,z,floor+.31);
    const move=worldMotion.moveActor(driver.x,floor,driver.z,x,end,z,traffic.cars,v);
    return {x:move.x,z:move.z,y:city.walkableHeight(move.x,move.z,floor+.31)};
  });
  traffic.setDriverImpact((driver,x,z)=>impactCues.driverPulled(driver,x,z));
  traffic.setDriverDefense(()=>{
    if(canStartReplicaTheft()&&!vehicleTheft){player.streetGesture('recoil');player.applyDamage(2);}
  });
  if(replica)wanted.setCaptureGuard(y=>!car?.airborne&&Math.abs(y-(car?.bodyHeight??player.renderPose(1).ground))<1.7);
  wanted.setMotionGuard((v,fromX,fromZ,x,z,yaw)=>wanted.lastReported&&sessionCampusAt(x,z)?0:driveableFraction(v,fromX,fromZ,x,z,yaw),(x,z,yaw,kind)=>{
    if(wanted.lastReported&&sessionCampusAt(x,z))return null;
    if(!safeWaterExit(x,z))return null;
    const ground=city.walkableHeight(x,z);
    return worldMotion.canPark(kind??'Patrol',x,ground,z,yaw)?ground:null;
  },(x,z,riding,observerX,observerZ,observerOnFoot)=>worldMotion.sightBlocked(
    x,pursuitEye(x,z,riding),z,
    observerX,city.walkableHeight(observerX,observerZ)+(observerOnFoot?1.47:1.16),observerZ));
  wanted.setPursuitRoute(pursuitRoutes.route,(ped,x,z,v)=>{
    const y=city.walkableHeight(ped.x,ped.z,ped.y+.45),end=city.walkableHeight(x,z,y+.31);
    if(sessionCampusAt(x,z))return ped;
    const next=worldMotion.moveActor(ped.x,y,ped.z,x,end,z,traffic.cars,v);
    return {x:next.x,y:city.walkableHeight(next.x,next.z,y+.31),z:next.z};
  });
  for(const guard of ambientPatrols)guard.y=city.walkableHeight(guard.x,guard.z);
  if(replica&&graphics.software&&graphicsPreset==='low'){
    applyExposure(renderer,weather.hour,weather.wet);
    await models.prewarmReplicaLowShaders(renderer,camera,trainingView.prepareShaderMeshes())
      .catch(error=>console.warn('Could not prepare replica shaders before play',error));
  }
  ui.completeStartup(true,!!readSave());loop.start();
  const join=joinCodeFromLocation(location.search);
  if(join&&onlineConfigured)openOnline(join);
}).catch(error=>{
  if(autoReplica){console.warn('Replica failed to initialize; using the original map',error);fallBackToOriginal();return}
  ui.completeStartup(false,!!readSave());
  if(replica)ui.toast('Replica package unavailable. Switch to Original Bentonville from Settings.');
  console.error('Could not initialize the game world',error);
});
