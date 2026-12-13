// Round seven harness: sections A (render per view), B (frame CPU per path),
// C (start-up) and D (Low invariants) for one bench world.
import {seedRandom} from './stubs.mjs';
import {Timers,bindTimers,frameState,prepare,tick,draw,ride,foot} from './frame.mjs';
import {benchViews,benchPaths,invariantPaths} from './views.mjs';

const STEP=1/60;

export function stats(list){
  if(!list.length)return {median:0,p95:0,max:0,mean:0,n:0};
  const s=Float64Array.from(list).sort();
  const at=q=>s[Math.min(s.length-1,Math.floor(q*(s.length-1)+.5))];
  return {median:at(.5),p95:at(.95),max:s[s.length-1],mean:s.reduce((a,b)=>a+b,0)/s.length,n:s.length};
}
/** FNV-1a over a string, as 8 hex digits. */
export function hash(text){let h=0x811c9dc5;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)}return (h>>>0).toString(16).padStart(8,'0')}

/** Per-bucket instance counts of the city's Fabric, sorted by bucket key. */
export function bucketCounts(w){
  const out=[];
  for(const [key,b] of w.city['f'].buckets)out.push(`${key}=${b.pool?.visible?b.pool.count:0}`);
  return out.sort().join(',');
}

function helpers(w,f){
  const {m}=w;
  const h={
    line:null,waypoint:0,
    /** Mounts the player in a fresh car at x,z, rolling at speed m/s (as if already cruising). */
    ride(kind,x,z,yaw,speed=0){
      foot(w,f,x,z,yaw);
      if(h.fresh)respawn(w,x,z);
      const v=w.raceCar.place(kind,x,z,yaw);
      v.bodyHeight=w.city.walkableHeight(x,z);
      ride(w,f,v);h.line={kind,x,z,yaw,speed};h.waypoint=0;h.stall=0;f.fixed=null;
      if(speed)w.physics['body']?.setLinvel({x:Math.sin(yaw)*speed,y:0,z:Math.cos(yaw)*speed},true);
    },
    foot(x,z,yaw){foot(w,f,x,z,yaw);if(h.fresh)respawn(w,x,z);f.fixed=null;h.line=null},
    drive(target,yawError){
      const car=w.state.car,speed=car.speed,abs=Math.abs(yawError);
      const d=f.input.driving;
      d.steer=Math.max(-1,Math.min(1,-yawError*2.5));
      d.throttle=speed<target-.25?1:0;d.brake=speed>target+1.25?1:0;d.handbrake=false;
      f.input.set([]);
      return abs;
    },
    /** Holds the line through the ride's start at heading yaw, at speed m/s. */
    hold(yaw,speed){
      const car=w.state.car,l=h.line,sx=Math.sin(yaw),sz=Math.cos(yaw);
      const along=(car.x-l.x)*sx+(car.z-l.z)*sz+20;
      const tx=l.x+sx*along,tz=l.z+sz*along;
      const want=Math.atan2(tx-car.x,tz-car.z);
      h.drive(speed,m.angleDelta(car.yaw,want));
      // A crash into traffic or a parked car can pin the car; after 30 stalled frames the
      // run restarts it at the line's start so the path stays a driving path (counted).
      h.stall=car.speed<1?(h.stall??0)+1:0;
      if(h.stall>=30){h.restarts=(h.restarts??0)+1;h.ride(l.kind,l.x,l.z,l.yaw,l.speed)}
    },
    /** Follows [x,z,radius,limit] waypoints like the contract bot's steering law (tools/playthrough.mjs). */
    follow(points){
      const car=w.state.car;
      if(h.waypoint>=points.length){h.drive(0,0);return}
      // Same stall rule as hold(): pinned for 30 frames restarts the ride at its start.
      h.stall=Math.abs(car.speed)<.5?(h.stall??0)+1:0;
      if(h.stall>=30){const l=h.line;h.restarts=(h.restarts??0)+1;h.ride(l.kind,l.x,l.z,l.yaw,l.speed);return}
      const [x,z,r=4,max=8]=points[h.waypoint],d=Math.hypot(car.x-x,car.z-z);
      if(d<r){h.waypoint++;return h.follow(points)}
      const angle=m.angleDelta(car.yaw,Math.atan2(x-car.x,z-car.z)),abs=Math.abs(angle);
      const target=Math.min(max,abs>1.2?4.2:abs>.62?6.5:abs>.28?9.8:max);
      h.drive(target,angle);
    },
    pursuit(stars){
      const p=w.player;
      w.wanted.restorePursuit(stars,{x:p.x,z:p.z,yaw:p.yaw,speed:0,riding:!!w.state.car});
      w.state.regionalPursuit=true;
    },
    target:null,
    /** A 12 m/s car strikes the person the camera follows (game.ts pedestrianContact). */
    strike(){
      const p=h.target;if(!p)return;
      const v=w.detourCar.place('Courier',p.x-Math.sin(.4)*2.6,p.z-Math.cos(.4)*2.6,.4);
      v.traffic=false;v.speed=12;v.vx=Math.sin(.4)*12;v.vz=Math.cos(.4)*12;
      p.stun=3;w.impactCues.pedHit(p,v);
      h.struck=p;
    },
  };
  return h;
}

/** Resets pursuit and per-path state between paths. */
/**
 * game.ts newGame (game.ts:1009): traffic.reset and peds.reset around the start, so every
 * path and view starts from the same street population whatever ran before it.
 */
function respawn(w,x,z){w.traffic.reset(x,z);w.peds.reset(x,z)}

function resetBetween(w,f){
  w.wanted.set(0);w.state.regionalPursuit=false;
  f.input.set([]);Object.assign(f.input.driving,{throttle:0,brake:0,steer:0,handbrake:false});
  f.fixed=null;f.wet=null;f.crashes=0;f.busted=0;
  w.detourCar.active=false;
}

/** Section B: one scripted path, steps frames, the first warm frames dropped. */
export function runPath(w,f,path,{steps=600,warm=60}={}){
  globalThis.gc?.();seedRandom(0x6b7a);
  resetBetween(w,f);
  const T=new Timers(),h=helpers(w,f);
  bindTimers(T);
  h.fresh=true;path.setup(w,f,h);h.fresh=false;
  if(path.name==='struck-rest'){
    // The person nearest the square camera, followed by a fixed camera from 6 m.
    let best=null,d=Infinity;
    for(const p of w.peds.list){if(!p.active||p.stun>0)continue;const k=Math.hypot(p.x-16,p.z-28.5);if(k<d){d=k;best=p}}
    h.target=best;
  }
  const frames=[],phases=[];
  let lastX=w.player.x,lastZ=w.player.z,travel=0,starsMax=0,unitsMax=0,speedSum=0;
  for(let i=0;i<steps;i++){
    const keep=i>=warm;
    T.active=true;
    path.control(w,f,i,h);
    if(h.target){const p=h.target.impact??h.target;f.fixed={eye:[p.x+5,2.2,p.z+5],look:[p.x,.8,p.z]}}
    const a=performance.now();
    T.time('tick (total)',()=>tick(w,f,T,STEP));
    const r=T.time('draw (total)',()=>draw(w,f,T,STEP));
    T.add('frame (total)',performance.now()-a);
    if(h.struck){
      const body=h.struck.impact;
      phases.push({phase:body?.phase??'none',solver:T.counts.get('RagdollSolver.step')??0,ragdolls:w.skinnedActors?.stats().ragdolls??0});
    }
    {const d=Math.hypot(w.player.x-lastX,w.player.z-lastZ);if(d<5)travel+=d;lastX=w.player.x;lastZ=w.player.z}
    if(keep){
      frames.push(r);
      starsMax=Math.max(starsMax,w.wanted.stars);
      unitsMax=Math.max(unitsMax,w.wanted.units.filter(u=>u.car.police&&u.car.active||u.ped.active).length);
      speedSum+=Math.abs(w.state.car?.speed??w.player.speed??0);
    }
    T.end(keep);
  }
  bindTimers(null);
  const items={};
  for(const [name,list] of T.series)items[name]=stats(list);
  const counters={};
  for(const [name,list] of T.countSeries)counters[name]={perFrame:stats(list),total:list.reduce((a,b)=>a+b,0)};
  const calls=frames.map(r=>r.calls),upload=frames.map(r=>r.uploadBytes/1024);
  const summary={
    distance:travel,restarts:h.restarts??0,meanSpeed:speedSum/Math.max(1,frames.length),
    end:{x:+w.player.x.toFixed(2),z:+w.player.z.toFixed(2)},starsMax,policeUnitsMax:unitsMax,crashes:f.crashes??0,busted:f.busted??0,
    drawCalls:stats(calls),triangles:stats(frames.map(r=>r.triangles)),uploadKB:stats(upload),
    glMatchesInfo:frames.every(r=>r.glDraws===r.calls),shadowPasses:frames.filter(r=>r.shadowPass).length,
    skinned:w.skinnedActors?.stats()??null,vehicleBodies:w.vehicleBodies?.stats()??null,
  };
  if(phases.length){
    const by={};
    for(const p of phases){const k=p.phase;(by[k]??={frames:0,solverSteps:0,ragdollFrames:0});by[k].frames++;by[k].solverSteps+=p.solver;if(p.ragdolls)by[k].ragdollFrames++}
    summary.struck={byPhase:by,ragdollTookIt:phases.some(p=>p.ragdolls>0),target:!!h.target};
  }
  resetBetween(w,f);
  return {name:path.name,note:path.note,steps,warm,items,counters,summary};
}

/** Scene analysis for section A: who draws, what could be instanced or merged, texture and geometry bytes. */
function analyse(w,drawn){
  const T=w.T;
  const byName=new Map(),nonInstanced=new Map(),byMaterial=new Map();
  for(const {object,material,geometry,shadow} of drawn){
    const name=(object.name||object.parent?.name||object.type)+(object.isInstancedMesh?' [instanced]':'')+(shadow?' (shadow)':'');
    byName.set(name,(byName.get(name)??0)+1);
    if(shadow||object.isInstancedMesh||object.isSkinnedMesh||object.isBatchedMesh||!object.isMesh)continue;
    const key=geometry.uuid+'|'+material.uuid;
    const entry=nonInstanced.get(key)??{geometry,material,names:new Set(),count:0};
    entry.count++;entry.names.add(object.name||object.parent?.name||'(unnamed)');nonInstanced.set(key,entry);
    const mat=byMaterial.get(material.uuid)??{material,objects:new Set(),geometries:new Set(),names:new Set()};
    mat.objects.add(object);mat.geometries.add(geometry.uuid);mat.names.add(object.name||object.parent?.name||'(unnamed)');byMaterial.set(material.uuid,mat);
  }
  const top=[...byName].sort((a,b)=>b[1]-a[1]).slice(0,15).map(([name,draws])=>({name,draws}));
  const instancing=[...nonInstanced.values()].filter(e=>e.count>=3).sort((a,b)=>b.count-a.count).slice(0,10)
    .map(e=>({meshes:e.count,material:e.material.name||e.material.type,names:[...e.names].slice(0,4)}));
  const merge=[...byMaterial.values()].filter(e=>e.objects.size>=2).sort((a,b)=>b.objects.size-a.objects.size).slice(0,10)
    .map(e=>({meshes:e.objects.size,geometries:e.geometries.size,material:e.material.name||e.material.type,names:[...e.names].slice(0,4)}));
  // Textures reachable from the scene (the game's sceneTextures(), game.ts:2165), compressed formats by block size.
  const seen=new Set();
  const visit=v=>{if(v?.isTexture)seen.add(v);else if(v?.isWebGLRenderTarget)for(const t of v.textures)seen.add(t)};
  visit(w.scene.background);visit(w.scene.environment);
  const geometries=new Set();
  w.scene.traverse(o=>{
    if(o.isLight&&o.shadow?.map)visit(o.shadow.map);
    if(o.geometry)geometries.add(o.geometry);
    if(!o.material)return;
    for(const mat of Array.isArray(o.material)?o.material:[o.material]){
      for(const v of Object.values(mat))visit(v);
      if(mat.uniforms)for(const u of Object.values(mat.uniforms))visit(u?.value);
    }
  });
  let textureBytes=0;
  for(const t of seen){
    const faces=Array.isArray(t.image)?t.image:[t.image];
    for(const face of faces){
      const wd=Number(face?.width)||0,ht=Number(face?.height)||0,depth=Number(face?.depth)||1;
      if(t.isCompressedTexture){const block=/DXT1|ETC1|ETC2_RGB|BPTC_UNORM/i.test(String(t.format))?8:16;textureBytes+=Math.ceil(wd/4)*Math.ceil(ht/4)*block*1.33}
      else textureBytes+=wd*ht*depth*4*1.33;
    }
  }
  let geometryBytes=0;
  for(const g of geometries){
    for(const a of Object.values(g.attributes))geometryBytes+=a.array?.byteLength??0;
    if(g.index)geometryBytes+=g.index.array.byteLength;
    for(const a of Object.values(g.morphAttributes??{}))for(const x of a)geometryBytes+=x.array?.byteLength??0;
  }
  // InstancedMesh matrices and colours live on the mesh, not the geometry.
  w.scene.traverse(o=>{if(o.isInstancedMesh){geometryBytes+=o.instanceMatrix.array.byteLength+(o.instanceColor?.array.byteLength??0)}});
  const programs=new Set(drawn.map(d=>d.program).filter(Boolean)).size;
  return {top,instancing,merge,textures:seen.size,textureMB:textureBytes/2**20,geometryMB:geometryBytes/2**20,
    uniqueGeometries:new Set(drawn.map(d=>d.geometry.uuid)).size,uniqueMaterials:new Set(drawn.map(d=>d.material.uuid)).size,programs};
}

/** Records every renderBufferDirect call (main and shadow passes) for one render. */
function recordDraws(w,fn){
  const r=w.renderer,drawn=[],original=r.renderBufferDirect;
  r.renderBufferDirect=function(camera,scene,geometry,material,object,group){
    const depth=material?.isMeshDepthMaterial||material?.isMeshDistanceMaterial;
    const pass=camera===w.camera?'main':depth?'shadow':'other';
    const before=w.counts.draws;
    const out=original.apply(this,arguments);
    if(w.counts.draws>before)drawn.push({object,material,geometry,pass,shadow:pass==='shadow',program:r.properties.get(material)?.currentProgram});
    return out;
  };
  try{fn()}finally{r.renderBufferDirect=original}
  return drawn;
}

function setHour(w,f,view){
  w.weather.hour=view.hour;w.weather.update(0,view.eye[0],view.eye[2]);
  f.wet=view.wet;w.weather.wet=view.wet;
}

/** Section A: one fixed camera, world plus actors after warm frames; draws, analysis and render ms. */
export function runView(w,f,view,{warm=20,timed=30}={}){
  resetBetween(w,f);
  const T=new Timers();bindTimers(T);
  foot(w,f,view.eye[0],view.eye[2],0);
  respawn(w,view.eye[0],view.eye[2]);
  if(view.car){const v=w.raceCar.place(view.car.kind,view.car.x,view.car.z,view.car.yaw);v.bodyHeight=w.city.walkableHeight(v.x,v.z)}
  f.fixed={eye:view.eye,look:view.look};
  setHour(w,f,view);
  for(let i=0;i<warm;i++){tick(w,f,T,STEP);w.weather.hour=view.hour;draw(w,f,T,STEP);T.end(false)}
  let result;
  const drawn=recordDraws(w,()=>{result=draw(w,f,T,STEP)});
  T.end(false);
  const renderMs=[];
  for(let i=0;i<timed;i++){
    const a=performance.now();
    w.renderer.info.reset();
    w.renderer.render(w.scene,w.camera);
    renderMs.push(performance.now()-a);
  }
  bindTimers(null);
  w.raceCar.active=false;
  return {name:view.name,hour:view.hour,wet:view.wet,draws:result.calls,triangles:result.triangles,glDraws:result.glDraws,
    glMatchesInfo:result.glDraws===result.calls,passes:{main:drawn.filter(d=>d.pass==='main').length,shadow:drawn.filter(d=>d.pass==='shadow').length,other:drawn.filter(d=>d.pass==='other').length},
    rendererRenderMs:stats(renderMs),...analyse(w,drawn),geometriesInMemory:result.geometries,texturesInMemory:result.textures};
}

/**
 * Section D on a fresh world: camera-only frames (no simulation, no actors), so the
 * numbers depend only on the world build, the stream and the camera.
 */
export function runInvariants(w,f){
  const T=new Timers();bindTimers(T);
  f.actors=false;
  const views={};
  for(const view of benchViews(w.m)){
    f.fixed={eye:view.eye,look:view.look};f.t=0;
    w.weather.elapsed=0;setHour(w,f,view);
    let r;
    for(let i=0;i<3;i++){r=draw(w,f,T,STEP);T.end(false)}
    views[view.name]={draws:r.calls,triangles:r.triangles,buckets:hash(bucketCounts(w))};
  }
  const paths={};
  for(const path of invariantPaths()){
    let text='';
    f.t=0;w.weather.hour=16.15;w.weather.elapsed=0;w.weather.update(0,0,0);w.weather.wet=0;
    for(let i=0;i<600;i++){
      const {eye,look}=path.at(i);
      w.camera.position.set(...eye);w.camera.lookAt(...look);w.camera.updateMatrixWorld(true);
      T.time('city.update',()=>w.city.update(eye[0],eye[2],w.s.distance,0,0,i/60,w.camera,undefined,i/60,w.realism.tier));
      text+=bucketCounts(w)+';';
      T.end(false);
    }
    paths[path.name]={steps:600,hash:hash(text)};
  }
  bindTimers(null);
  f.actors=true;f.fixed=null;f.wet=null;
  return {views,paths};
}

export {frameState,prepare,benchViews,benchPaths};
