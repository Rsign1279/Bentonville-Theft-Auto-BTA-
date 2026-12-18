#!/usr/bin/env node
import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {launch,state} from './browser.mjs';

const cameras = [
  // Street eyes sit just above verified navigation surfaces and outside shell collisions.
  {name:'street-square',eye:[553.48,46.45,-905.43],aim:[569,47,-950],hour:15.4},
  {name:'street-eighth',eye:[1350,45.42,-20],aim:[1417,45.1,-3],hour:14.8},
  {name:'street-crystal',eye:[1032.4,8.98,-2161],aim:[1052,15,-2120],hour:16.7},
  {name:'street-museum',eye:[579,47.35,-939.8],aim:[553,49.4,-944.9],hour:17.3},
  {name:'street-neighborhood',eye:[-809,36.08,-1178],aim:[-812,35.2,-1248],hour:15.9},
  {name:'aerial-square',eye:[525,125,-861],aim:[584,44,-959],hour:16.1},
  {name:'aerial-eighth',eye:[1268,124,93],aim:[1378,43,-6],hour:15.2},
  {name:'aerial-crystal',eye:[1057.5,119,-2184],aim:[1135,21,-1984],hour:17.4},
  {name:'aerial-neighborhood',eye:[-955,133,-1091],aim:[-804,35,-1200],hour:14.6},
  {name:'aerial-xna',eye:[-8410,265,9333],aim:[-8080,40,9020],hour:16.1},
  {name:'street-storefront-row',eye:[558.2,46.7,-976.1],aim:[549,47.4,-947],hour:15.85},
  {name:'street-residential-driveway',eye:[-803,35.25,-1225.4],aim:[-789,35.75,-1232],hour:15.35},
];
// Fixed subjects use archived walk lines or paved approaches attached to the survey.
// The same native civilian index is used on both builds and in all repeat views.
const walkerFixtures={
  'street-square':{x:553.607,z:-915.525,yaw:-.01,site:'sidewalk 12257'},
  'street-eighth':{x:1361.036,z:-20.034,yaw:3.11,site:'sidewalk 11159'},
  'street-crystal':{x:1033.37,z:-2149.517,yaw:-2.71,site:'campus walk 15483'},
  'street-museum':{x:572.505,z:-943.551,yaw:3.12,site:'sidewalk 12354'},
  'street-neighborhood':{x:-800.058,z:-1209.6,yaw:3.1,site:'pavement beside road 5823'},
  'street-storefront-row':{x:557.628,z:-965.052,yaw:3.12,site:'sidewalk 4829'},
  'street-residential-driveway':{x:-798.4,z:-1230.38,yaw:1.65,site:'paved approach to entrance 1265'},
};
const addresses={before:process.env.BASELINE_URL||'http://127.0.0.1:4450',after:process.env.REPLICA_URL||'http://127.0.0.1:4451'};
const pass=process.env.GALLERY_PASS||'after';
const viewport={width:Number(process.env.VIEW_WIDTH||1280),height:Number(process.env.VIEW_HEIGHT||720)};
const preset=process.env.REPLICA_PRESET||'ultra';
const folder=resolve(process.env.OUTPUT_DIR||'gallery/realism-pass-5',pass);
const filter=process.env.GALLERY_CAMERAS?.split(',');
const stageWalker=process.env.GALLERY_STAGE_WALKER==='1';
const requireOrthoDetail=process.env.GALLERY_REQUIRE_ORTHO_DETAIL==='1';
const requireBaked=process.env.GALLERY_REQUIRE_BAKED==='1';
const requireFullBaked=process.env.GALLERY_REQUIRE_FULL_BAKED==='1';
const bakeLayers=['architecture','parcels'];
const timeout=Number(process.env.GALLERY_SETTLE_TIMEOUT||90_000);
const metadata=resolve(folder,'cameras.json');
assert.ok(addresses[pass]);
assert.ok(Number.isFinite(timeout)&&timeout>0);
if(stageWalker)assert.ok(filter?.length&&filter.every(name=>Object.hasOwn(walkerFixtures,name)),
  'The staged-walker repeat accepts only the standard street cameras');
await mkdir(folder,{recursive:true});

const bakeIndexes=requireFullBaked?await Promise.all(bakeLayers.map(async layer=>{
  const response=await fetch(new URL(`/replica/v1/${layer}/index.json`,addresses[pass]));
  assert.ok(response.ok,`Could not read the published ${layer} index for ${pass}`);
  const {version,tiles}=await response.json();
  assert.ok(version===1&&tiles&&typeof tiles==='object',`Unexpected ${layer} index format for ${pass}`);
  return tiles;
})):null;

const results=process.env.GALLERY_RESUME==='1'
  ? new Map(JSON.parse(await readFile(metadata,'utf8')).map(entry=>[entry.name,entry]))
  : new Map();
const browser=await launch(process.env.VERIFY_RENDERER||'swiftshader');
try{
  const errors=[];
  let page=null;
  // Pass 32: the ordinary weather front is a function of the weather clock, which game.reset() does not rewind. A single page that
  // visits 12 cameras drifts into rain/overcast (Pass 31 aerials were shot in rain). Every camera now gets a fresh page (weather
  // clock near zero = clear sunny front for the first ~105 simulated seconds), the sun hour is re-pinned right before the shot, and
  // the shot is rejected and retried on a fresh page if any rain segments are drawn.
  const openPage=async()=>{
    if(page)await page.close().catch(()=>{});
    page=await browser.newPage({viewport});
    page.on('pageerror',error=>errors.push(error.message));
    page.on('console',message=>{
      if(message.type()==='error'&&/THREE\.WebGLProgram|GLSL|Shader Error/i.test(message.text()))errors.push(message.text());
    });
    await page.addInitScript(()=>{let n=270027;Math.random=()=>{n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}});
    const url=new URL('/?map=replica&verify',addresses[pass]);
    url.searchParams.set('quality',preset);
    await page.goto(url.href,{waitUntil:'domcontentloaded'});
    await page.locator('[data-action=new]').click({timeout:120_000});
    await page.waitForFunction(()=>window.__game?.debug().screen==='playing',null,{timeout:120_000});
    await page.addStyleTag({content:'body :not(#world){visibility:hidden!important} #world{visibility:visible!important}'});
  };
  for(const view of cameras.filter(view=>(!filter||filter.includes(view.name))&&!results.has(view.name))){
    console.log(pass,view.name,'settling');
    await openPage();
    const behindCamera=(()=>{
      const dx=view.aim[0]-view.eye[0],dz=view.aim[2]-view.eye[2],distance=Math.hypot(dx,dz);
      return [view.eye[0]-5*dx/distance,view.eye[2]-5*dz/distance];
    })();
    await page.evaluate(async ({view,behindCamera,restart})=>{
      const game=window.__game;
      // Pass 30: the ordinary weather front is a function of the simulation clock, so cameras captured at different clock values
      // (a slower build, more clear-lane retries) saw different cloud cover and rain. Restart the simulation before every standard
      // camera so both builds are captured within the first ~60 simulated seconds, where the sky is clear. (Staged repeats already reset.)
      if(restart)game.reset();
      if(game.debug().screen==='pause'){
        // A staged repeat pauses the page between cameras. Resume before
        // warming the next area so the render and probe queues can settle.
        for(const kind of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(kind,{code:'KeyP',bubbles:true}));
      }
      await game.replicaTravel(view.eye[0],view.eye[2]);
      game.landmarkView(view);
      // The verification camera is independent of the avatar. Keep the avatar
      // just behind the lens so its head and gear never occlude a street view.
      game.travel(...behindCamera);
    },{view,behindCamera,restart:!stageWalker});
    const frame=(await state(page)).frames;
    await page.waitForFunction(frame=>window.__game.debug().frames>=frame+8,frame,{timeout});
    // Keep the fixed camera active until the scene and its optional detail maps settle.
    await page.waitForFunction(()=>{
      const world=window.__game.replicaProof();
      return !world?.streaming&&!world?.groundArtPending;
    },null,{timeout});
    if(view.name.startsWith('street-')){
      await page.waitForFunction(({eye})=>{
        const {probe,loading}=window.__game.realism();
        return !loading.probe&&(!probe||probe.size!==64||
          (probe.ready&&Math.hypot(...probe.center.map((axis,i)=>axis-eye[i]))<9));
      },view,{timeout});
    }
    if(view.name==='aerial-xna'){
      await page.waitForFunction(()=>window.__game.replicaProof()?.xnaTerrainReady!==false,null,{timeout});
      const terrainFrame=(await state(page)).frames;
      await page.waitForFunction(frame=>window.__game.debug().frames>=frame+2,terrainFrame,{timeout});
    }
    let stagedWalker;
    if(stageWalker){
      const {site,...pose}=walkerFixtures[view.name];
      const walker={index:6,...pose};
      const previousFrame=(await state(page)).frames;
      await page.evaluate(({view,behindCamera,walker})=>{
        const game=window.__game;
        // Warm the archive first, then reset and enter pause in one browser task.
        // This holds the simulation clock at zero on both unmodified builds.
        game.reset();
        for(const kind of ['keydown','keyup'])window.dispatchEvent(new KeyboardEvent(kind,{code:'KeyP',bubbles:true}));
        game.landmarkView(view);
        game.travel(...behindCamera);
        // While paused, use the existing crowd visibility gate without running a pursuit tick.
        if(!game.pursuitBenchmark(1))throw Error('Could not isolate the staged walker');
        game.wanted(0);
        // Keep any NPCs seeded at the default spawn behind the camera too.
        for(const {i,active} of game.peds()){
          if(active&&i!==walker.index)game.stageStreetWalker(...behindCamera,0,i);
        }
        game.stageStreetWalker(walker.x,walker.z,walker.yaw,walker.index);
      },{view,behindCamera,walker});
      await page.waitForFunction(frame=>window.__game.debug().frames>=frame+3,previousFrame,{timeout});
      stagedWalker=await page.evaluate(index=>{
        const game=window.__game,{screen,simulationSeconds,stars,police}=game.debug();
        const {i,x,y,z,yaw,active,cop}=game.peds()[index];
        const {x:eyeX,y:eyeY,z:eyeZ}=game.spawnProof.camera().eye;
        return {screen,simulationSeconds,stars,police,eye:[eyeX,eyeY,eyeZ],index:i,x,y,z,yaw,active,cop};
      },walker.index);
      const {screen,simulationSeconds,stars,police,eye,y,active,cop,...placement}=stagedWalker;
      assert.equal(screen,'pause');
      assert.equal(simulationSeconds,0);
      assert.equal(stars,0);
      assert.equal(police,0);
      assert.ok(Math.hypot(...eye.map((axis,i)=>axis-view.eye[i]))<.001,'The fixed street camera stayed at its original eye');
      assert.ok(Number.isFinite(y)&&active&&!cop,'The staged sidewalk resident is active on the surveyed ground');
      assert.deepEqual(placement,walker);
      stagedWalker.site=site;
    }
    assert.deepEqual(errors,[],`render errors while settling ${view.name}`);
    if(bakeIndexes){
      const {resident,bakedArtwork}=await page.evaluate(()=>{
        const {resident,bakedArtwork}=window.__game.replicaProof();
        return {resident,bakedArtwork};
      });
      const expected={near:{architecture:0,parcels:0},far:{architecture:0,parcels:0}};
      for(const {id,lod} of resident){
        for(const [index,layer] of bakeLayers.entries()){
          if(bakeIndexes[index][id]?.[lod])expected[lod][layer]++;
        }
      }
      assert.deepEqual(bakedArtwork,expected,`${pass} ${view.name} mounted every indexed bake for its resident tiles`);
    }
    // Clear-lane rule (identical for both builds): a street frame is accepted when no moving ground
    // vehicle is within 40 m inside the +-45 degree view cone or within 9 m of the eye, and at least one
    // active civilian walks inside the +-50 degree cone within 45 m (so occupancy is comparable on both
    // builds). Positions are sampled 350 ms apart; up to 40 samples (about 35 s) are tried, otherwise the
    // last frame is kept and recorded as laneClear:false / pedVisible:false.
    // Pass 29: the first samples additionally require a near, unoccluded civilian (clearPeople); later samples relax that (Pass 30: up to 70 samples, relaxing after 45).
    let laneAttempts=0,laneClear=null,pedVisible=null,busVisible=null;
    if(view.name.startsWith('street-')&&!stageWalker){
      for(;laneAttempts<70;laneAttempts++){
        laneClear=await page.evaluate(async ({eye,aim})=>{
          const sample=()=>new Map(window.__game.replicaProof().vehicles.filter(v=>v.kind!=='Plane').map(v=>[v.id,[v.x,v.z]]));
          const a=sample();await new Promise(r=>setTimeout(r,350));const b=sample();
          const yaw=Math.atan2(aim[0]-eye[0],aim[2]-eye[2]);
          for(const [id,[x,z]] of b){
            const before=a.get(id);
            if(!before||Math.hypot(x-before[0],z-before[1])<.12)continue;
            const d=Math.hypot(x-eye[0],z-eye[2]);
            let off=Math.atan2(x-eye[0],z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
            if(d<9||d<40&&Math.abs(off)<Math.PI/4)return {lane:false,people:false,clearPeople:false};
          }
          // Pass 30: a stopped vehicle within 13 m inside the +-40 degree cone (it can fill the lens) also rejects the frame.
          for(const [id,[x,z]] of b){
            const d=Math.hypot(x-eye[0],z-eye[2]);
            let off=Math.atan2(x-eye[0],z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
            if(d<13&&Math.abs(off)<Math.PI*40/180)return {lane:false,people:false,clearPeople:false};
          }
          const peopleCount=window.__game.peds().filter(({x,z,active,cop})=>{
            if(!active||cop)return false;
            const d=Math.hypot(x-eye[0],z-eye[2]);
            let off=Math.atan2(x-eye[0],z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
            return d>3&&d<45&&Math.abs(off)<Math.PI*50/180;
          }).length;
          const people=peopleCount>0;
          // Pass 29: the first samples want a civilian who is near and cleanly visible: 4-18 m away, inside the
          // +-32 degree cone and not hidden behind a vehicle (no ground vehicle within 1.9 m of the sight line).
          const clearPeople=window.__game.peds().some(({x,z,active,cop})=>{
            if(!active||cop)return false;
            const d=Math.hypot(x-eye[0],z-eye[2]);
            let off=Math.atan2(x-eye[0],z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
            if(d<4||d>18||Math.abs(off)>Math.PI*32/180)return false;
            const dx=(x-eye[0])/d,dz=(z-eye[2])/d;
            for(const [,[vx,vz]] of b){
              const along=(vx-eye[0])*dx+(vz-eye[2])*dz;
              if(along<0||along>d)continue;
              if(Math.abs((vx-eye[0])*dz-(vz-eye[2])*dx)<1.9)return false;
            }
            return true;
          });
          // Pass 30: street-square also wants the transit shuttle in view (14-75 m, inside the +-45 degree cone), as in the baseline
          // frame; every build is held to the same rule, with a fallback after 30 samples.
          const bus=window.__game.replicaProof().vehicles.some(v=>{
            if(v.kind!=='Bus')return false;
            const d=Math.hypot(v.x-eye[0],v.z-eye[2]);
            let off=Math.atan2(v.x-eye[0],v.z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
            return d>14&&d<75&&Math.abs(off)<Math.PI/4;
          });
          return {lane:true,people,peopleCount,clearPeople,bus};
        },view);
        // Prefer a clear lane with a civilian in view; after 20 samples accept any clear lane.
        const crowd=laneClear.peopleCount??0;pedVisible=laneClear.people;const clearPed=laneClear.clearPeople;busVisible=laneClear.bus??false;laneClear=laneClear.lane;
        const busNeeded=view.name==='street-square'&&!busVisible&&laneAttempts<45;
        // Pass 32: street-eighth also wants street life (at least two civilians in the cone), identical on both builds, with the same fallback.
        const crowdNeeded=view.name==='street-eighth'&&crowd<2&&laneAttempts<45;
        if(laneClear&&!busNeeded&&!crowdNeeded&&(clearPed||(pedVisible&&laneAttempts>=45)||laneAttempts>=60))break;
        await page.waitForTimeout(500);
      }
    }
    // Pass 28 aerial occupancy rule (identical on both builds): an aerial frame is accepted once at least
    // four ground vehicles (planes excluded) are inside 320 m of the aim point, so neither build is
    // captured through an empty-street moment. Positions are sampled 350 ms apart; up to 40 samples are
    // tried, otherwise the last frame is kept and recorded as aerialCars below the target.
    let aerialAttempts=0,aerialCars=null;
    if(view.name.startsWith('aerial-')&&view.name!=='aerial-xna'){
      for(;aerialAttempts<40;aerialAttempts++){
        aerialCars=await page.evaluate(({aim})=>window.__game.replicaProof().vehicles
          .filter(v=>v.kind!=='Plane'&&Math.hypot(v.x-aim[0],v.z-aim[2])<320).length,view);
        if(aerialCars>=4)break;
        await page.waitForTimeout(700);
      }
    }
    // Pass 31: busVisible is re-measured at the instant of the shot (the search loop's value is from an earlier sample):
    // a shuttle bus within 120 m inside the camera's horizontal field of view (about +-41 degrees for 59 deg vertical at 16:9).
    if(view.name.startsWith('street-')){
      busVisible=await page.evaluate(({eye,aim})=>{
        const yaw=Math.atan2(aim[0]-eye[0],aim[2]-eye[2]);
        return window.__game.replicaProof().vehicles.some(v=>{
          if(v.kind!=='Bus')return false;
          const d=Math.hypot(v.x-eye[0],v.z-eye[2]);
          let off=Math.atan2(v.x-eye[0],v.z-eye[2])-yaw;off=Math.atan2(Math.sin(off),Math.cos(off));
          return d>6&&d<120&&Math.abs(off)<Math.PI*41/180;
        });
      },view);
    }
    // Pass 32: re-pin the sun hour (it advances while the camera settles), then require a clear sky at the instant of the shot.
    await page.evaluate(({hour})=>window.__game.setHour(hour),view);
    const pinFrame=(await state(page)).frames;
    await page.waitForFunction(frame=>window.__game.debug().frames>=frame+3,pinFrame,{timeout});
    const sky=await page.evaluate(()=>{const d=window.__game.debug();return {rainSegments:d.rainSegments??null,simulationSeconds:d.simulationSeconds,screen:d.screen}});
    if(sky.rainSegments!==0)throw Error(`${pass} ${view.name}: rain segments ${sky.rainSegments} at capture (sim ${sky.simulationSeconds}); rerun on a fresh page`);
    const weatherState={clear:true,rainSegments:sky.rainSegments,sunHour:view.hour,weatherClockSimSeconds:sky.simulationSeconds,fresh_page:true};
    const name=`${view.name}.jpg`;
    await page.screenshot({path:resolve(folder,name),quality:89,timeout});
    const current=await state(page);
    const {resident,groundDetailTiles,bakedArtwork,actors,aircraft,probe}=await page.evaluate(({name,eye})=>{
      const game=window.__game;
      const {resident,groundDetailTiles,bakedArtwork,planes}=game.replicaProof();
      const {characters,vehicles,probe}=game.realism();
      return {resident,groundDetailTiles,bakedArtwork,actors:name.startsWith('street-')?{characters,vehicles}:undefined,
        probe:probe?.size===64?{ready:probe.ready,faces:probe.facesRendered,center:probe.center}:undefined,
        aircraft:name==='aerial-xna'?planes.filter(({x,z})=>Math.hypot(x-eye[0],z-eye[2])<490):undefined};
    },view);
    if(requireOrthoDetail&&view.name.startsWith('aerial-')){
      assert.ok(groundDetailTiles>0,`${view.name} uses verified local terrain detail`);
    }
    if(requireBaked&&view.name!=='aerial-xna'){
      assert.ok((bakedArtwork?.near.architecture??0)>0,`${view.name} loaded baked building replacements`);
      if(view.name.startsWith('aerial-'))assert.ok(bakedArtwork.far.architecture>0,`${view.name} loaded baked distant buildings`);
      if(view.name.endsWith('eighth'))assert.ok(bakedArtwork.near.parcels>0,`${view.name} loaded baked parcels`);
    }
    results.set(view.name,{...view,file:name,draws:current.draws,triangles:current.triangles,
      captureSimulationSeconds:current.simulationSeconds,
      software:current.softwareRenderer,internal:[current.width,current.height],resident:resident.length,
      weather:weatherState,laneAttempts,laneClear,pedVisible,busVisible,aerialAttempts,aerialCars,residentTiles:resident.map(({id,lod})=>({id,lod})).sort((a,b)=>a.id.localeCompare(b.id)),
      ...(groundDetailTiles===undefined?{}:{groundDetailTiles}),bakedArtwork,actors,aircraft,probe,stagedWalker});
    await writeFile(metadata,JSON.stringify(cameras.flatMap(({name})=>results.has(name)?[results.get(name)]:[]),null,2)+'\n');
    console.log(pass,view.name,`${current.draws} draws, ${current.triangles} triangles, ${resident.length} tiles`);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
