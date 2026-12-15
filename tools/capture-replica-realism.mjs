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
const addresses={before:process.env.BASELINE_URL||'http://127.0.0.1:4450',after:process.env.REPLICA_URL||'http://127.0.0.1:4451'};
const pass=process.env.GALLERY_PASS||'after';
const viewport={width:Number(process.env.VIEW_WIDTH||1280),height:Number(process.env.VIEW_HEIGHT||720)};
const preset=process.env.REPLICA_PRESET||'ultra';
const folder=resolve(process.env.OUTPUT_DIR||'gallery/realism-pass-5',pass);
const filter=process.env.GALLERY_CAMERAS?.split(',');
const requireOrthoDetail=process.env.GALLERY_REQUIRE_ORTHO_DETAIL==='1';
const requireBaked=process.env.GALLERY_REQUIRE_BAKED==='1';
const timeout=Number(process.env.GALLERY_SETTLE_TIMEOUT||90_000);
const metadata=resolve(folder,'cameras.json');
assert.ok(addresses[pass]);
assert.ok(Number.isFinite(timeout)&&timeout>0);
await mkdir(folder,{recursive:true});

const results=process.env.GALLERY_RESUME==='1'
  ? new Map(JSON.parse(await readFile(metadata,'utf8')).map(entry=>[entry.name,entry]))
  : new Map();
const browser=await launch(process.env.VERIFY_RENDERER||'swiftshader');
try{
  const page=await browser.newPage({viewport});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('console',message=>{
    if(message.type()==='error'&&/THREE\.WebGLProgram|GLSL|Shader Error/i.test(message.text()))errors.push(message.text());
  });
  const url=new URL('/?map=replica&verify',addresses[pass]);
  url.searchParams.set('quality',preset);
  await page.goto(url.href,{waitUntil:'domcontentloaded'});
  await page.locator('[data-action=new]').click({timeout:120_000});
  await page.waitForFunction(()=>window.__game?.debug().screen==='playing',null,{timeout:120_000});
  await page.addStyleTag({content:'body :not(#world){visibility:hidden!important} #world{visibility:visible!important}'});
  for(const view of cameras.filter(view=>(!filter||filter.includes(view.name))&&!results.has(view.name))){
    console.log(pass,view.name,'settling');
    await page.evaluate(async view=>{
      const game=window.__game;
      await game.replicaTravel(view.eye[0],view.eye[2]);
      game.landmarkView(view);
      // The verification camera is independent of the avatar. Keep the avatar
      // just behind the lens so its head and gear never occlude a street view.
      const dx=view.aim[0]-view.eye[0],dz=view.aim[2]-view.eye[2];
      const distance=Math.hypot(dx,dz);
      game.travel(view.eye[0]-5*dx/distance,view.eye[2]-5*dz/distance);
    },view);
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
    assert.deepEqual(errors,[],`render errors while settling ${view.name}`);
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
      software:current.softwareRenderer,internal:[current.width,current.height],resident:resident.length,
      residentTiles:resident.map(({id,lod})=>({id,lod})).sort((a,b)=>a.id.localeCompare(b.id)),
      ...(groundDetailTiles===undefined?{}:{groundDetailTiles}),bakedArtwork,actors,aircraft,probe});
    await writeFile(metadata,JSON.stringify(cameras.flatMap(({name})=>results.has(name)?[results.get(name)]:[]),null,2)+'\n');
    console.log(pass,view.name,`${current.draws} draws, ${current.triangles} triangles, ${resident.length} tiles`);
  }
  assert.deepEqual(errors,[]);
}finally{await browser.close()}
