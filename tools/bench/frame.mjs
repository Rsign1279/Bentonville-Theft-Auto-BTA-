// Round seven harness: one bench frame = one fixed simulation step (the outdoor
// part of tick(), game.ts:1617-1798, plus simulate()'s impactCues.update at
// game.ts:2134) followed by draw() (game.ts:1965-2125) with the same culling
// rules: 150 m range, frustum visible(), occlusion past 75 m, simplified past
// the detail range (game.ts:2054-2105). Skipped from tick(): UI/HUD, audio,
// save, phone, missions, story, planning, reactions, recreation, fleet, gear,
// encounters, safe zones, races, detour and online (listed as not measured).

const now=()=>performance.now();

/** Per-frame millisecond accumulators and counters, collected into series. */
export class Timers{
  constructor(){this.frame=new Map();this.counts=new Map();this.series=new Map();this.countSeries=new Map();this.active=true}
  add(name,ms){if(this.active)this.frame.set(name,(this.frame.get(name)??0)+ms)}
  count(name,n=1){if(this.active)this.counts.set(name,(this.counts.get(name)??0)+n)}
  time(name,fn){const a=now();try{return fn()}finally{this.add(name,now()-a)}}
  /** Closes a frame: every name seen so far gets a sample (0 when not called this frame). */
  end(keep=true){
    if(keep){
      for(const name of this.frame.keys())if(!this.series.has(name))this.series.set(name,new Array(this.samples()).fill(0));
      for(const [name,list] of this.series)list.push(this.frame.get(name)??0);
      for(const name of this.counts.keys())if(!this.countSeries.has(name))this.countSeries.set(name,new Array(this.samples(true)).fill(0));
      for(const [name,list] of this.countSeries)list.push(this.counts.get(name)??0);
      this.n=(this.n??0)+1;
    }
    this.frame.clear();this.counts.clear();
  }
  samples(){return this.n??0}
}

let current=null;
const wrapped=new WeakSet();
/** Wraps obj[key] once; time goes to the Timers bound with bindTimers(). */
function wrap(obj,key,label,after){
  const original=obj[key];
  if(!original||wrapped.has(original))return;
  const fn=function(...args){
    const t=current;
    if(!t)return original.apply(this,args);
    const a=now();
    try{return original.apply(this,args)}finally{const ms=now()-a;t.add(label,ms);t.count(label);after?.(t,ms,this,args)}
  };
  wrapped.add(fn);obj[key]=fn;
}

/**
 * Instruments the world: stream reselects (props.ts Fabric.stream), every
 * worldMotion.moveActor, Rig.drive, StruckBody.advance by phase and ragdoll
 * solver steps. These run nested inside other timed calls (moveActor inside
 * peds.update, Rig.drive inside the actor emit); the report marks them nested.
 */
export function instrument(w){
  const f=w.city['f'];
  if(!f.__benchStream){
    const stream=f.stream;
    f.stream=function(x,z,reach,camera){
      const before=[this.cx,this.cz,this.lastReach,this.lastProjection,this.prevDir.x,this.prevDir.y,this.prevDir.z];
      const a=now();
      stream.call(this,x,z,reach,camera);
      const ms=now()-a,t=current;
      if(!t)return;
      const after=[this.cx,this.cz,this.lastReach,this.lastProjection,this.prevDir.x,this.prevDir.y,this.prevDir.z];
      t.add('Fabric.stream',ms);
      if(after.some((v,i)=>!Object.is(v,before[i]))){t.add('Fabric.stream reselect-only',ms);t.count('stream reselects')}
    };
    f.__benchStream=true;
  }
  wrap(w.worldMotion,'moveActor','worldMotion.moveActor');
  const m=w.m;
  wrap(m.Rig.prototype,'drive','Rig.drive');
  wrap(m.RagdollSolver.prototype,'step','RagdollSolver.step');
  if(!m.StruckBody.prototype.__bench){
    const advance=m.StruckBody.prototype.advance;
    m.StruckBody.prototype.advance=function(ped,dt){
      const t=current,phase=this.phase;
      if(!t)return advance.call(this,ped,dt);
      const a=now();
      try{return advance.call(this,ped,dt)}finally{const ms=now()-a;t.add(`StruckBody.advance (${phase})`,ms);t.count(`StruckBody.advance (${phase})`)}
    };
    m.StruckBody.prototype.__bench=true;
  }
}
export function bindTimers(t){current=t}

/** Scripted keyboard input in the shape Player.walk and physics.step read. */
export function scriptedInput(){
  const keys=new Set();
  return {keys,dx:0,dy:0,down:k=>keys.has(k),pad:{scheme:'keyboard',walk:0,steer:0,lookX:0,lookY:0,impact(){}},
    driving:{throttle:0,brake:0,steer:0,handbrake:false},set(list){keys.clear();for(const k of list)keys.add(k)}};
}

/** The fresh per-world frame state (game.ts globals the frame reads). */
export function frameState(w){
  const T=w.T;
  return {t:0,viewYaw:-Math.PI/2,pitch:.19,previousViewYaw:-Math.PI/2,previousPitch:.19,snap:true,manual:0,
    input:scriptedInput(),fixed:null,wet:null,actors:true,simulate:true,realismFrame:0,
    frustum:new T.Frustum(),viewProjection:new T.Matrix4(),sphere:new T.Sphere(new T.Vector3(),3),occlusionDirection:new T.Vector3(),
    subject:{x:0,y:0,z:0,yaw:0,pitch:0,roll:0,speed:0,crouch:0,headBob:0},beamPose:{x:0,y:0,z:0,yaw:0,kind:''},
    probeFocus:{x:0,y:0,z:0},used:new Set(),drivenBy:null,
    regionalPostFX:false,regionalCascades:false,lastDraw:null};
}

/** game.ts ride(): mounts the player in v with physics. */
export function ride(w,f,v){
  w.physics.detach();
  const car=w.state.car;
  if(car){car.occupied=false}
  w.state.car=v;v.occupied=true;v.traffic=false;v.resetRideMotion();
  w.physics.mount(v);
  w.player.x=v.x;w.player.z=v.z;w.player.y=0;w.player.yaw=v.yaw;w.player.rider=false;w.player.clearLocomotion();
  w.vehicleMotion.capture(v);
  f.viewYaw=v.yaw;f.snap=true;
}
/** game.ts foot(): puts the player on foot at x,z. */
export function foot(w,f,x,z,yaw){
  w.physics.detach();
  const car=w.state.car;
  if(car){car.occupied=false;car.speed=car.vx=car.vz=0;car.resetRideMotion();w.state.car=null}
  w.state.footCeiling=Infinity;
  const p=w.player;p.x=x;p.z=z;p.y=0;p.yaw=yaw;p.rider=false;p.clearLocomotion();
  f.viewYaw=yaw;f.snap=true;
}

function vehicleContains(w,v,x,z,radius,contact){
  const dx=x-v.x,dz=z-v.z;
  if(Math.abs(dx)>2.8||Math.abs(dz)>2.8)return false;
  const sin=Math.sin(v.yaw),cos=Math.cos(v.yaw);
  return w.m.circleBox(dx*cos-dz*sin,dx*sin+dz*cos,radius,v.radius,v.kind==='Bike'?1.02:2.17,contact);
}

/** solveOutdoorWalk (game.ts:515-544). */
function solveOutdoorWalk(w){
  const {player,city,worldMotion,traffic,state}=w;
  const fromX=player.previousX,fromZ=player.previousZ;
  const base=city.walkableHeight(fromX,fromZ,state.footCeiling);
  const fromY=base+player.previousJumpHeight;
  const endGround=city.walkableHeight(player.x,player.z,base+.31+player.previousJumpHeight);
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
  state.footCeiling=move.y+.10;
  const ground=city.walkableHeight(move.x,move.z,state.footCeiling);
  const jump=Math.max(0,move.y-ground);
  if(jump<.022||move.blocked&&requestedY>move.y+.024&&player.vy>0)player.stopVerticalMotion(jump<.022?0:jump);
  else player.y=jump;
  return move;
}

/** One fixed step: impactCues.update + the outdoor part of tick(). */
export function tick(w,f,T,dt){
  const {m,traffic,peds,wanted,player,physics,impactCues,state,patrol,weather}=w;
  T.time('impactCues.update',()=>impactCues.update(dt));
  f.t+=dt;state.t=f.t;f.manual=Math.max(0,f.manual-dt);
  f.previousViewYaw=f.viewYaw;f.previousPitch=f.pitch;
  for(const v of traffic.cars)w.vehicleMotion.capture(v);
  for(const p of peds.list)w.pedMotion.capture(p);
  for(const u of wanted.units)w.pedMotion.capture(u.ped);
  const input=f.input;
  T.time('traffic.update',()=>traffic.update(dt,player.x,player.z,f.t));
  T.time('peds.update',()=>peds.update(dt,player.x,player.z,f.t,w.streetPedMovement));
  const car=state.car;
  if(car){
    let wall=0;
    if(physics.attached===car){
      const hit=T.time('physics.step',()=>physics.step(dt,input.driving,weather.wet));wall=hit.wall;
    }
    T.time('pedestrianContact',()=>{
      if(Math.abs(car.speed)<=3.5)return;
      for(const p of peds.list){
        if(p.stun>0||!vehicleContains(w,car,p.x,p.z,.28,w.bodyContact))continue;
        p.stun=3;impactCues.pedHit(p,car);
        if(physics.attached===car)physics.slow(.85);else{car.vx*=.85;car.vz*=.85;car.speed*=.85}
      }
    });
    const strength=Math.max(wall,car.impact);
    if(strength>3){impactCues.crash(strength,wall>=strength?'wall':'traffic');f.crashes=(f.crashes??0)+1}
    car.x=m.clamp(car.x,m.WORLD_WEST,m.WORLD_EDGE);car.z=m.clamp(car.z,-m.WORLD_EDGE,m.WORLD_EDGE);if(car.impact>6)car.impact=0;
    player.x=car.x;player.z=car.z;player.yaw=car.yaw;player.y=0;player.animate(dt,Math.min(3.5,Math.abs(car.speed)*.5));player.crouch=false;
    if(!f.manual&&Math.abs(car.speed)>.45)f.viewYaw+=m.angleDelta(f.viewYaw,car.yaw)*-Math.expm1(-dt*4.2);
  }else{
    T.time('player.walk',()=>player.walk(dt,input,f.viewYaw));
    const step=T.time('solveOutdoorWalk',()=>solveOutdoorWalk(w));
    player.x=step.x;player.z=step.z;
    let pushed=false;
    for(const v of traffic.cars){
      if(!v.active||!player.contactVehicle(v))continue;
      pushed=true;
      if(Math.abs(v.speed)>6){impactCues.playerHit(v);player.applyDamage(Math.abs(v.speed)*.35);v.speed*=.65}
    }
    if(pushed){
      const height=w.city.walkableHeight(player.previousX,player.previousZ,state.footCeiling)+player.y;
      const clear=w.worldMotion.moveActor(player.previousX,height,player.previousZ,player.x,height,player.z);
      player.x=clear.x;player.z=clear.z;
    }
    player.x=m.clamp(player.x,m.WORLD_WEST,m.WORLD_EDGE);player.z=m.clamp(player.z,-m.WORLD_EDGE,m.WORLD_EDGE);
    player.finishWalk(dt);
    if(player.health<20)player.health=100;
  }
  const advanced=wanted.pursuit;
  w.patrolEnvironment.aim=wanted.lastReported??undefined;
  w.patrolEnvironment.searching=!wanted.tracksSuspect;
  const support=T.time('patrol.step',()=>patrol.step(dt,{x:player.x,z:player.z,yaw:player.yaw,speed:car?.speed??player.speed,
    stars:state.regionalPursuit?wanted.stars:0,riding:!!car,outdoor:true,night:weather.night},
    (x,z,radius)=>w.grid.resolve(x,z,radius).hit,advanced?w.patrolEnvironment:undefined));
  if(car&&support.slow<1){if(physics.attached===car)physics.slow(support.slow);else{car.vx*=support.slow;car.vz*=support.slow;car.speed*=support.slow}}
  const busted=T.time('wanted.update',()=>wanted.update(dt,player.x,player.z,player.yaw,car?.speed??player.speed,!!car,false,
    advanced?{...support,groundSight:false,roadblock:patrol.roadblock??undefined}:state.regionalPursuit?support:undefined));
  if(busted){f.busted=(f.busted??0)+1;wanted.arrest=0}
  T.time('weather.update',()=>weather.update(dt,player.x,player.z));
  if(f.wet!==null)weather.wet=f.wet;
  // game.ts:1782 trainingActor(); the bench player never aims and is never in an activity.
  T.time('training.update',()=>w.training.update(dt,{x:player.x,z:player.z,yaw:f.viewYaw,onFoot:!car,aiming:false,quiet:true}));
}

/** cameraFrame (game.ts:1800-1843), outdoor branches only. */
function cameraFrame(w,f,dt){
  const {followCamera,player,state,m}=w,car=state.car;
  if(f.snap){f.previousViewYaw=f.viewYaw;f.previousPitch=f.pitch}
  if(f.fixed){followCamera.fixed(f.fixed.eye,f.fixed.look);f.snap=false;return}
  const s=f.subject;
  if(car){
    const pose=w.vehicleMotion.sample(car,1);
    s.x=pose.x;s.y=pose.bodyHeight;s.z=pose.z;s.yaw=pose.yaw;s.speed=pose.speed;s.pitch=pose.pitch;s.roll=pose.roll;s.crouch=0;s.headBob=0;
  }else{
    const pose=player.renderPose(1);
    s.x=pose.x;s.y=pose.y;s.z=pose.z;s.yaw=pose.yaw;s.crouch=pose.crouch;s.headBob=pose.headBob;
  }
  const yaw=f.viewYaw,elevation=f.pitch;
  followCamera.update(s,yaw,elevation,car?.kind??'',false,false,f.snap,dt,
    (x,z,endX,endZ,y,endY)=>w.worldMotion.cameraFraction(x,y,z,endX,endY,endZ,w.traffic.cars,car,v=>w.vehicleMotion.sample(v,1)),false);
  f.snap=false;
}

/** draw() (game.ts:1965-2125) for an outdoor frame at alpha 1. Returns this frame's render numbers. */
export function draw(w,f,T,dt){
  const {m,camera,weather,city,state,models,renderer,s}=w,car=state.car,player=w.player;
  const renderTime=f.t;
  T.time('cameraFrame',()=>{cameraFrame(w,f,dt);camera.updateMatrixWorld()});
  const quality=s.quality,software=s.software,ultra=!software&&s.preset==='ultra',lookFX=!software&&(s.preset==='high'||ultra);
  m.lookControls.ao.value=m.lookControls.lock.ao??(lookFX?1:0);
  m.lookControls.reflections.value=m.lookControls.lock.reflections??(lookFX?1:!software?.6:0);
  if(f.wet!==null)weather.wet=f.wet;
  T.time('weather.prepareFrame',()=>weather.prepareFrame(camera,quality,software,true,0));
  T.time('city.update',()=>city.update(camera.position.x,camera.position.z,s.distance,weather.night,weather.wet,renderTime,camera,weather.groundLight,f.t,w.realism.tier));
  T.time('regionalLife.update',()=>w.regionalLife.update(weather.hour,renderTime,camera.position.x,camera.position.z,true));
  T.time('regional views',()=>{
    w.trainingView.update(camera,w.training,true);
    w.waterView.update(camera,w.water,renderTime,1,weather.night,weather.wet,true,software,{room:''});
    w.streetView.update(camera,true,f.used,renderTime);
    w.streetMarker.update(null,camera,renderTime,false);
    w.airView.update(camera,w.air,1,true,false);
    w.patrolView.update(camera,w.patrol,true,renderTime,software);
  });
  w.storefronts.group.visible=true;w.terryBlock.group.visible=true;
  T.time('storefronts+terryBlock.update',()=>{w.storefronts.update(weather.night,weather.wet,camera);w.terryBlock.update(weather.night,weather.wet)});
  T.time('foliage',()=>w.foliage(dt,quality,camera,true));
  T.time('roadLights+beams+winter',()=>{
    w.roadLights?.(camera,weather.night,weather.wet,!software);
    if(w.vehicleBeams){
      const litCar=s.preset!=='low'&&!software&&weather.night>.38&&car&&car.kind!=='Bike'?car:null;
      if(litCar){const pose=w.vehicleMotion.sample(litCar,1),b=f.beamPose;b.x=pose.x;b.y=pose.bodyHeight;b.z=pose.z;b.yaw=pose.yaw;b.kind=litCar.kind}
      w.vehicleBeams.update(litCar?f.beamPose:undefined,weather.night,weather.wet);
    }
    w.winter.update(dt,weather.night,software?'performance':quality,camera);
  });
  // updateWorldModules (game.ts:860-872)
  if(w.realism.tier>0&&w.worldModules.size){
    const frame=w.worldFrame??={dt:0,time:0,hour:0,night:0,wet:0,camera,outdoor:true,interior:null,
      player:{x:0,y:0,z:0,yaw:0,speed:0,vehicle:null},mission:{contract:null,exhibitionRace:false,stars:0,online:false}};
    frame.dt=dt;frame.time=renderTime;frame.hour=weather.hour;frame.night=weather.night;frame.wet=weather.wet;
    const p=frame.player;
    if(car){p.x=car.x;p.y=car.bodyHeight;p.z=car.z;p.yaw=car.yaw;p.speed=Math.abs(car.speed);p.vehicle=car.kind}
    else{p.x=player.x;p.y=player.y;p.z=player.z;p.yaw=player.yaw;p.speed=Math.hypot(player.x-player.previousX,player.z-player.previousZ)/m.STEP;p.vehicle=null}
    frame.mission.stars=w.wanted.stars;
    for(const [name,module] of w.worldModules)T.time(`module ${name}.update`,()=>module.update(frame));
  }
  m.applyExposure(renderer,weather.hour,weather.wet);
  m.setSunState(weather.sunDirection,weather.sunColor);
  if(w.skyLight)T.time('skyLight+postFX setup',()=>{
    const haze=weather.fogRange;
    w.skyLight.configure(s.preset,m.buildingNear(camera.position.x,camera.position.z,140));
    w.skyLight.update(weather.sunDirection,weather.horizonColor,m.skyEnvironmentIntensity,renderTime);
    w.worldPostFX?.setAtmosphere({sunDirection:weather.sunDirection,sunTint:weather.sunColor,haze:weather.fogColor,
      density:.45*(1-.72*weather.night)*(1-.5*weather.wet)/Math.max(240,haze.far),height:0,falloff:62,
      grade:1-.95*weather.night,antialias:1,wet:weather.wet,realism:w.realism});
  });
  const reflectActors=T.time('puddles.update',()=>w.puddles.update(weather.wet,camera,!software&&quality==='cinematic',false,renderTime*1000));
  f.frustum.setFromProjectionMatrix(f.viewProjection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
  const visible=(x,z)=>{f.sphere.center.set(x,1,z);return f.frustum.intersectsSphere(f.sphere)};
  const lowActorDetail=software||quality==='performance';
  T.time('actor emit',()=>{
    models.begin(reflectActors?undefined:camera.position,{eye:camera.position,range:lowActorDetail?8:quality==='cinematic'?24:16,
      nearbyActors:lowActorDetail?2:6,compact:lowActorDetail,night:weather.night,regional:true,ultra});
    f.realismFrame++;
    models.skinned?.begin(camera,dt,f.realismFrame);
    models.vehicleBodies?.begin(camera);
    w.impactCues.frame(dt,camera);
    w.contactShadows.begin();
    if(f.actors)emitActors(w,f,T,visible,renderTime,reflectActors,ultra);
    models.skinned?.finish();models.vehicleBodies?.finish();
    w.contactShadows.finish();models.finish();
  });
  if(w.localProbe&&w.realism.probe.size>0)T.time('localProbe.update',()=>{
    const focus=car?w.vehicleMotion.sample(car,1):null,p=f.probeFocus;
    if(focus){p.x=focus.x;p.y=focus.bodyHeight+1.1;p.z=focus.z}else{p.x=camera.position.x;p.y=camera.position.y;p.z=camera.position.z}
    w.localProbe.update(renderer,w.scene,p);
  });
  const shadows=renderer.shadowMap;
  f.regionalPostFX=lookFX;f.regionalCascades=lookFX&&shadows.enabled;
  if(shadows.enabled&&w.shadowRefresh.update(f.t,player.x,player.z,camera.matrixWorld.elements,quality,weather.wet,false))shadows.needsUpdate=true;
  const shadowPass=shadows.enabled&&shadows.needsUpdate;
  const gl0=w.snapshot();
  renderer.info.reset();
  T.time('renderer.render (all passes)',()=>renderScene(w,f));
  const gl=w.delta(gl0);
  const result={calls:renderer.info.render.calls,triangles:renderer.info.render.triangles,glDraws:gl.draws,shadowPass,
    uploadBytes:gl.bufferBytes+gl.bufferSubBytes+gl.textureBytes,bufferSubData:gl.bufferSubData,texUploads:gl.texImage2D+gl.texSubImage2D,
    programs:renderer.info.programs?.length??0,geometries:renderer.info.memory.geometries,textures:renderer.info.memory.textures};
  f.lastDraw=result;
  return result;
}

/** The renderScene chain: waterView.render -> cascadeSun.render -> worldPostFX.render (game.ts:1962-1964). */
function renderScene(w,f){
  const base=()=>w.worldPostFX?w.worldPostFX.render(w.scene,w.camera,f.regionalPostFX):w.renderer.render(w.scene,w.camera);
  const world=()=>w.cascadeSun?w.cascadeSun.render(f.regionalCascades,base):base();
  w.waterView.render(w.camera,world);
}

/** The outdoor actor loop (game.ts:2047-2105) and the player (game.ts:2107-2125). */
function emitActors(w,f,T,visible,renderTime,reflectActors,ultra){
  const {camera,models,traffic,peds,wanted,city,state,s,contactShadows}=w,car=state.car;
  const detailRange=s.software?36:92;
  const view=camera.matrixWorldInverse.elements;
  let occlusionPrepared=false;
  const bevelDepth=720*camera.projectionMatrix.elements[5]/30+3;
  T.time('emit vehicles',()=>{
    for(const v of traffic.cars){
      if(!v.active)continue;
      const dx=v.x-camera.position.x,dz=v.z-camera.position.z,rangeSq=dx*dx+dz*dz;
      if(v!==car&&(rangeSq>150*150||!visible(v.x,v.z)))continue;
      const pose=w.vehicleMotion.sample(v,1),bike=v.kind==='Bike';
      if(!reflectActors&&v!==car&&v.traffic&&!v.police&&rangeSq>75*75){
        if(!occlusionPrepared){w.occlusion.prepare(camera.position,camera.getWorldDirection(f.occlusionDirection));occlusionPrepared=true}
        if(w.occlusion.hidden(pose.x,pose.bodyHeight+1.15,pose.z,3.3,1.4))continue;
      }
      const castsContactShadow=rangeSq<72*72;
      const ground=castsContactShadow||bike&&v!==car?city.walkableHeight(pose.x,pose.z):pose.bodyHeight;
      const nearbyDetail=v.police&&s.software?19:detailRange;
      const simplified=v!==car&&rangeSq>nearbyDetail*nearbyDetail;
      if(bike&&v!==car)pose.bodyHeight=ground;
      const depth=-(view[2]*pose.x+view[6]*(pose.bodyHeight+1)+view[10]*pose.z+view[14]);
      v.draw(models,renderTime,false,pose,simplified,s.software||v===car||depth<=bevelDepth);
      if(castsContactShadow)contactShadows.add(pose.x,ground,pose.z,pose.yaw,bike?.86:2.65,bike?2.35:5.05);
    }
    traffic.drawDrivers(models,visible);
  });
  T.time('emit people',()=>{
    for(const p of peds.list)if(visible(p.x,p.z)){
      const pose=w.pedMotion.sample(p,1);
      if(ultra&&p.active&&models.hasActorDetail(pose.x,pose.y,pose.z,44))pose.y=city.walkableHeight(pose.x,pose.z,pose.y+.32);
      p.draw(models,pose);
    }
    for(const u of wanted.units)if(visible(u.ped.x,u.ped.z))u.ped.draw(models,w.pedMotion.sample(u.ped,1));
    if(!wanted.stars)for(const guard of w.ambientPatrols){
      if((guard.x-camera.position.x)**2+(guard.z-camera.position.z)**2<86**2&&visible(guard.x,guard.z))guard.draw(models);
    }
    for(const person of w.contactsAt)if(visible(person.x,person.z)){
      person.ped.yaw=Math.atan2(w.player.x-person.x,w.player.z-person.z);person.ped.draw(models);
    }
  });
  if(!state.regionalPursuit)T.time('RegionalCrowds.draw',()=>w.crowds.draw(models,camera,renderTime,w.weather.hour,w.weather.wet,true));
  if(!car&&!f.fixed)T.time('emit player',()=>{
    const pose=w.player.renderPose(1);
    w.player.draw(models,1,undefined,0);
    const floor=city.walkableHeight(pose.x,pose.z),spread=Math.max(0,pose.y-floor)*.36;
    contactShadows.add(pose.x,floor,pose.z,pose.yaw,.73+spread,.85+spread);
  });
}

/** Hooks world.mjs leaves to the frame: the street-people movement test (game.ts:1316). */
export function prepare(w){
  w.bodyContact??={x:0,z:0,hit:false,nx:0,nz:0};
  w.streetPedMovement??={
    canMove:(x,z,toX,toZ)=>{
      const y=w.city.walkableHeight(x,z),end=w.city.walkableHeight(toX,toZ,y+.31);
      const pose=w.worldMotion.moveActor(x,y,z,toX,end,toZ,w.traffic.cars);
      return w.m.streetActivityAllowed(toX,toZ)&&Math.hypot(pose.x-toX,pose.z-toZ)<.03;
    },
    pushback:()=>{},
  };
  instrument(w);
}
