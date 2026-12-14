// Round seven harness: one bench world per preset, built in src/game.ts order
// (game.ts:110-240, the realism systems at game.ts:804-908 and the physics
// hookups at game.ts:2535-2558) from the real classes. game.ts itself cannot
// load in Node, so this file mirrors its construction; keep the two in step.
import {install,settle,pendingWork,seedRandom,fetched} from './stubs.mjs';
import {fakeGL,benchCanvas} from './fake-gl.mjs';
import {loadBench} from './bundle.mjs';

export const PRESETS=['low-software','low','medium','high','ultra'];

/** The graphics settings game.ts derives for a preset (core/graphics.ts graphicsDefaults, never the legacy query). */
export function presetSettings(name,m){
  const software=name==='low-software',preset=software?'low':name;
  const profile=m.getGraphicsProfile(preset,software);
  return {name,preset,software,legacyQuery:false,...profile,realism:m.realismBudget(preset,software,false)};
}

/** Silent stand-ins: the harness has no audio, gamepad or online session. */
const silent=()=>new Proxy({},{get:(t,k)=>k==='then'?undefined:k==='muted'?true:(()=>undefined)});

/** Records ms per build step and the steps that could not be built headless. */
function recorder(){
  const build=[],unmeasured=[];
  const step=(name,fn)=>{const a=performance.now();try{return fn()}finally{build.push({name,ms:performance.now()-a})}};
  const optional=(name,fn,why)=>{
    try{return step(name,fn)}catch(error){unmeasured.push({name,reason:`${why??'construction failed headless'}: ${error.message.split('\n')[0]}`});return undefined}
  };
  return {build,unmeasured,step,optional};
}

/**
 * Builds the world for one preset. Returns everything frame.mjs needs. Async
 * because Rapier boots asynchronously and Medium+ systems fetch their assets.
 */
export async function buildWorld(name,{seed=0x6b7a,realismModules=true}={}){
  install();
  const {module:m}=await loadBench();
  seedRandom(seed);
  fetched.length=0;
  const T=m.T,s=presetSettings(name,m),rec=recorder(),{step,optional}=rec;
  const started=performance.now();
  const canvas=benchCanvas();
  const {gl,counts,snapshot,delta}=fakeGL(canvas);
  canvas.getContext=()=>gl;
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(59,canvas.width/canvas.height,.07,2400);
  camera.layers.enable(m.REFLECTION_EXCLUDED_LAYER);
  const renderer=step('WebGLRenderer',()=>new T.WebGLRenderer({canvas,context:gl,antialias:false,alpha:false,powerPreference:'high-performance'}));
  renderer.debug.checkShaderErrors=false;
  renderer.info.autoReset=false;
  // game.ts:110 (round seven): High/Ultra may load .ktx2 file textures.
  m.setCompressedTextures(renderer,s.realism,'/');
  // game.ts:121-126
  const softShadows=!s.software&&(s.preset==='high'||s.preset==='ultra');
  renderer.shadowMap.type=softShadows?T.PCFSoftShadowMap:T.PCFShadowMap;
  renderer.shadowMap.enabled=!!s.shadows;renderer.shadowMap.autoUpdate=false;renderer.shadowMap.needsUpdate=!!s.shadows;
  const weather=step('Weather',()=>new m.Weather(scene,m.REFLECTION_EXCLUDED_LAYER,s.software));
  const worldPostFX=optional('WorldPostFX',()=>new m.WorldPostFX(renderer));
  const cascadeSun=optional('CascadedSun',()=>new m.CascadedSun(renderer,scene,camera,weather.directionalSun));
  const skyLight=s.software?null:optional('SkyEnvironment',()=>new m.SkyEnvironment(renderer,scene,weather.skyMesh));
  const city=step('City',()=>new m.City(scene,s.software));
  const grid=step('SpatialHash',()=>new m.SpatialHash(city.obstacles));
  const graph=step('RoadGraph',()=>new m.RoadGraph());
  const traffic=step('Traffic',()=>new m.Traffic(graph));
  const peds=step('Peds',()=>new m.Peds(graph));
  const wanted=step('Wanted',()=>new m.Wanted(traffic.cars,grid));
  city.surfaceQuality(s.preset==='high'||s.preset==='ultra');
  const ground=(x,z,ceiling)=>city.walkableHeight(x,z,ceiling);
  const streetView=step('StreetMischiefView',()=>new m.StreetMischiefView(scene,(x,z)=>ground(x,z)));
  const streetMarker=step('StreetJobMarker',()=>new m.StreetJobMarker(scene,(x,z)=>ground(x,z)));
  if(!s.software)step('attachStaticShadowBatches',()=>m.attachStaticShadowBatches(renderer,scene,camera,visit=>city.forShadowPool(visit)));
  step('water terrain',()=>{for(const body of Object.values(m.waterBodies)){
    const bed=m.waterGeometry(body,true,s.software),origin=m.waterMeshOrigin(body);
    city.solidWorld.terrainGeometry(bed,new T.Matrix4().makeTranslation(origin.x,0,origin.z),true,false);bed.dispose();
  }});
  const physicsStarted=performance.now();
  const physicsReady=m.RemasterVehiclePhysics.boot({
    obstacles:city.physicsObstacles,solidWorld:city.solidWorld,includeFlatGround:false,traffic:traffic.cars,raisedSurfaces:m.squareVehicleSurfaces,
    surfaceGrip:(x,z)=>1-.24*m.clamp((m.tireRoadDistance(x,z)-.35)/2,0,1),
  });
  const storefronts=step('addStorefronts',()=>m.addStorefronts(scene,{software:s.software,include:b=>Math.abs(b.x)<170&&Math.abs(b.z)<175&&!m.isTerryBlockFacade(b)}));
  const terryBlock=step('addTerryBlock',()=>m.addTerryBlock(scene,s.software));
  const foliage=step('installOzarkFoliage',()=>m.installOzarkFoliage(scene,s.software));
  let worldMotion;
  const roadLights=s.software?undefined:step('installRoadLights',()=>m.installRoadLights(scene,(x,z)=>ground(x,z,.4),m.REFLECTION_EXCLUDED_LAYER));
  const vehicleBeams=s.software?undefined:step('VehicleBeams',()=>new m.VehicleBeams(scene,m.REFLECTION_EXCLUDED_LAYER,(x,z,c)=>ground(x,z,c),
    (x,y,z,toX,toY,toZ)=>worldMotion.cameraFraction(x,y,z,toX,toY,toZ)));
  const winter=step('installSquareWinterLights',()=>m.installSquareWinterLights(scene));
  const puddles=step('WetPuddles',()=>new m.WetPuddles(scene,[{x:-19,z:34.9,w:2.3,d:13.4,yaw:Math.PI/2},{x:14,z:37.9,w:2.2,d:11.1,yaw:Math.PI/2},{x:-37,z:-12,w:1.8,d:9.3}]));
  weather.shadows(!!s.shadows);city.shadows(!!s.shadows);
  const models=step('Models',()=>new m.Models(scene,s.software));
  const player=step('Player',()=>new m.Player());
  const state={footCeiling:Infinity,car:null,t:0,regionalPursuit:false};
  player.setGroundSampler((x,z)=>ground(x,z,state.footCeiling));
  const regionalLife=step('RegionalLife',()=>new m.RegionalLife(scene));
  const training=step('RegionalTraining',()=>new m.RegionalTraining({reward:()=>{},toast:()=>{}}));
  const trainingView=step('RegionalTrainingView',()=>new m.RegionalTrainingView(scene,(x,z)=>ground(x,z)));
  const patrol=step('RegionalPatrol',()=>new m.RegionalPatrol());
  const patrolView=step('RegionalPatrolView',()=>new m.RegionalPatrolView(scene,(x,z)=>ground(x,z)));
  const water=step('RegionalWater',()=>new m.RegionalWater()),waterView=step('RegionalWaterView',()=>new m.RegionalWaterView(scene));
  const air=step('RegionalAir',()=>new m.RegionalAir()),airView=step('RegionalAirView',()=>new m.RegionalAirView(scene));
  const crowds=step('RegionalCrowds',()=>new m.RegionalCrowds((x,z)=>ground(x,z)));
  const contactsAt=[{x:4,z:27,variant:0},{x:73,z:81,variant:2},{x:418,z:-641,variant:4},{x:151,z:176,variant:6}]
    .map(c=>({...c,ped:Object.assign(new m.Ped(c.variant),{x:c.x,z:c.z})}));
  const followCamera=new m.FollowCamera(camera);
  const audio=silent(),pad=silent();
  let realism=s.realism,skinnedActors,vehicleBodies,localProbe;
  const realismContext=()=>({scene,renderer,budget:realism,baseUrl:'/',ground,reducedMotion:()=>false});
  const impactCues=step('ImpactCues',()=>new m.ImpactCues({...realismContext(),camera:followCamera,audio,pad,online:()=>false,
    skinned:()=>models.skinned,moveActor:(x,y,z,toX,toY,toZ)=>worldMotion.moveActor(x,y,z,toX,toY,toZ)}));
  // game.ts:909-914
  const raceCar=new m.Vehicle(traffic.cars.length),detourCar=new m.Vehicle(traffic.cars.length+1),streetJobCar=new m.Vehicle(traffic.cars.length+2);
  traffic.cars.push(raceCar,detourCar,streetJobCar);
  traffic.setStreetJobVehicle(streetJobCar);
  wanted.prepareResponseSlots();
  const contactShadows=step('ContactShadows',()=>new m.ContactShadows(scene,traffic.cars.length+peds.list.length+wanted.units.length+contactsAt.length+2,m.REFLECTION_EXCLUDED_LAYER));
  const ambientPatrols=m.pursuitTuning.ambientPatrols.map((site,i)=>Object.assign(new m.Ped(i),site,{cop:true}));
  const vehicleMotion=new m.RenderMotion(),pedMotion=new m.RenderMotion();
  const shadowRefresh=new m.ShadowRefresh();
  const occlusion=step('WorldOcclusion',()=>new m.WorldOcclusion(m.opaqueBuildingBoxes(m.buildings,[...Object.values(m.doors),...Object.values(m.regionalVenues).map(venue=>venue.door)])));

  // Physics and the hookups game.ts makes once Rapier is ready (game.ts:2535-2558).
  const physics=await physicsReady;
  rec.build.push({name:'RemasterVehiclePhysics.boot (async, overlaps the builds above)',ms:performance.now()-physicsStarted});
  streetView.attachCollisions(physics);
  worldMotion=step('WorldMotion',()=>new m.WorldMotion(physics.queryWorld));
  const safeWaterExit=(x,z)=>{
    const body=m.waterBodyAt(x,z,'');
    if(body&&ground(x,z)<body.surface+.12)return false;
    return x>m.WORLD_WEST+.4&&x<m.WORLD_EDGE-.4&&Math.abs(z)<m.WORLD_EDGE-.4&&worldMotion.canStand(x,ground(x,z),z);
  };
  const driveableFraction=(vehicle,fromX,fromZ,toX,toZ,toYaw=vehicle.yaw)=>{
    const y=city.walkableHeight(fromX,fromZ,vehicle===state.car&&vehicle.kind==='Bike'?vehicle.bodyHeight+.29:Infinity);
    const toY=city.walkableHeight(toX,toZ,y+.29);
    return worldMotion.vehicleFraction(vehicle,fromX,y,fromZ,toX,toY,toZ,toYaw);
  };
  const pursuitEye=(x,z,riding)=>{
    if(Math.abs(x-player.x)<.5&&Math.abs(z-player.z)<.5){
      if(riding&&state.car)return state.car.bodyHeight+1.02;
      return ground(x,z,state.footCeiling)+player.y+1.47;
    }
    return ground(x,z)+(riding?1.02:1.47);
  };
  const pursuitRoutes=new m.PursuitRoutes(graph,(fromX,fromZ,x,z,yaw,width)=>{
    if(m.campusAt(x,z)||x<=m.WORLD_WEST+3||x>=m.WORLD_EDGE-3||Math.abs(z)>=m.WORLD_EDGE-3)return false;
    if(width===undefined)return grid.castCircle(fromX,fromZ,x,z,.68)>.82;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    for(const side of [-1,0,1]){
      const xx=x+cos*width*.45*side,zz=z-sin*width*.45*side;
      if(m.campusAt(xx,zz)||m.waterBodyAt(xx,zz)&&!safeWaterExit(xx,zz)||grid.resolve(xx,zz,.45).hit)return false;
    }
    return true;
  });
  traffic.setMotionGuard(driveableFraction);
  traffic.setDriverStep((driver,x,z,v)=>{
    const floor=ground(driver.x,driver.z,driver.y+.4),end=ground(x,z,floor+.31);
    const move=worldMotion.moveActor(driver.x,floor,driver.z,x,end,z,traffic.cars,v);
    return {x:move.x,z:move.z,y:ground(move.x,move.z,floor+.31)};
  });
  wanted.setMotionGuard((v,fromX,fromZ,x,z,yaw)=>wanted.lastReported&&m.campusAt(x,z)?0:driveableFraction(v,fromX,fromZ,x,z,yaw),(x,z,yaw,kind)=>{
    if(wanted.lastReported&&m.campusAt(x,z))return null;
    if(!safeWaterExit(x,z))return null;
    const g=ground(x,z);
    return worldMotion.canPark(kind??'Patrol',x,g,z,yaw)?g:null;
  },(x,z,riding,observerX,observerZ,observerOnFoot)=>worldMotion.sightBlocked(
    x,pursuitEye(x,z,riding),z,observerX,ground(observerX,observerZ)+(observerOnFoot?1.47:1.16),observerZ));
  wanted.setPursuitRoute(pursuitRoutes.route,(ped,x,z,v)=>{
    const y=ground(ped.x,ped.z,ped.y+.45),end=ground(x,z,y+.31);
    if(m.campusAt(x,z))return ped;
    const next=worldMotion.moveActor(ped.x,y,ped.z,x,end,z,traffic.cars,v);
    return {x:next.x,y:ground(next.x,next.z,y+.31),z:next.z};
  });
  for(const guard of ambientPatrols)guard.y=ground(guard.x,guard.z);
  const patrolEnvironment={routeRoadblock:pursuitRoutes.roadblock,safeAt:(x,z)=>!!m.campusAt(x,z),ground:(x,z)=>ground(x,z),
    covered:(craftX,craftZ,altitude,x,z)=>worldMotion.sightBlocked(craftX,altitude,craftZ,x,pursuitEye(x,z,!!state.car),z)};

  // Realism systems (game.ts:804-908): tier 1+ only, loaded and attached before the first frame.
  const worldModules=new Map(),worldSolids=new Map();
  const worldContext=name=>{
    const solids=new Set();worldSolids.set(name,solids);
    return {...realismContext(),camera,audio,online:()=>false,treeSites:()=>city.treeSites(),
      addSolid:spec=>{
        const yaw=spec.yaw??0,base=spec.y??ground(spec.x,spec.z);
        const solid=city.solidWorld.addRuntime(spec.shape??'box',spec.x,base+spec.h/2,spec.z,spec.w,spec.h,spec.d,yaw);
        const handle={remove:()=>{solid.remove();solids.delete(handle)}};solids.add(handle);return handle;
      }};
  };
  if(realism.tier>0){
    if(realism.characters.slots>0)skinnedActors=optional('createSkinnedActors',()=>m.createSkinnedActors(realismContext()));
    if(realism.vehicles.lod1>0)vehicleBodies=optional('createVehicleBodies',()=>m.createVehicleBodies(realismContext()));
    if(realism.probe.size>0)localProbe=optional('createLocalProbe',()=>m.createLocalProbe({...realismContext(),hideActors:hidden=>{
      models.setActorsVisible(!hidden);const shown=!hidden&&realism.tier>0;
      skinnedActors?.setVisible(shown);vehicleBodies?.setVisible(shown);impactCues.setVisible(!hidden);
    }}));
    if(realismModules)for(const [key,factory] of [['canopy',m.createCanopy],['nightLights',m.createNightLights],['places',m.createPlaces],
      ['streetLife',m.createStreetLife],['ambience',m.createAmbience]]){
      const module=optional(`world module ${key}`,()=>factory(worldContext(key)));
      if(module)worldModules.set(key,module);
    }
    // Wait for fetches, GLB parses and image decodes. Canopy bakes its atlas inside its first
    // update(), so a module still "loading" with no async work pending is left to the first frame.
    const assetsStarted=performance.now();
    for(let i=0,idle=0;i<400&&idle<3;i++){
      const before=pendingWork();
      await settle();
      const loading=skinnedActors&&!skinnedActors.stats().ready||vehicleBodies&&!vehicleBodies.stats().ready||
        [...worldModules].some(([key,x])=>key!=='canopy'&&x.stats().loading===true);
      idle=!loading&&!before&&!pendingWork()?idle+1:0;
      await new Promise(r=>setTimeout(r,2));
    }
    rec.build.push({name:'realism assets (fetch + parse, async)',ms:performance.now()-assetsStarted});
    if(skinnedActors&&!skinnedActors.stats().ready)rec.unmeasured.push({name:'skinned characters',reason:'assets never became ready headless'});
    if(vehicleBodies&&!vehicleBodies.stats().ready)rec.unmeasured.push({name:'glb vehicle bodies',reason:'assets never became ready headless'});
    // attachRealism (game.ts:874-884)
    models.skinned=skinnedActors;models.vehicleBodies=vehicleBodies;
    for(const hook of [skinnedActors,vehicleBodies]){hook?.setBudget(realism);hook?.setVisible(true)}
    localProbe?.setBudget(realism);
    for(const module of worldModules.values())module.setBudget(realism);
    const probe=realism.probe.size>0?localProbe??null:null;
    waterView.setDetail?.(realism.water,probe);
    city['fountain']?.setDetail?.(realism.water,probe);
  }
  await settle();
  const buildMs=performance.now()-started;
  globalThis.gc?.();
  const heap=process.memoryUsage();
  return {name,m,T,s,scene,camera,canvas,renderer,gl,counts,snapshot,delta,weather,worldPostFX,cascadeSun,skyLight,city,grid,graph,traffic,peds,wanted,
    streetView,streetMarker,physics,worldMotion,storefronts,terryBlock,foliage,roadLights,vehicleBeams,winter,puddles,models,player,state,
    regionalLife,training,trainingView,patrol,patrolView,water,waterView,air,airView,crowds,contactsAt,followCamera,impactCues,
    raceCar,detourCar,streetJobCar,contactShadows,ambientPatrols,vehicleMotion,pedMotion,shadowRefresh,occlusion,pursuitRoutes,patrolEnvironment,
    worldModules,worldSolids,skinnedActors,vehicleBodies,localProbe,realism,ground,driveableFraction,
    build:{steps:rec.build,totalMs:buildMs,heapUsedMB:heap.heapUsed/2**20,rssMB:heap.rss/2**20,gcExposed:typeof globalThis.gc==='function',
      fetched:[...fetched]},
    unmeasured:rec.unmeasured};
}
