#!/usr/bin/env node
import { strict as assert } from 'node:assert';
import { mkdir,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { launch,sample,state } from './browser.mjs';

const before=process.env.BASELINE_URL||'http://127.0.0.1:4389';
const after=process.env.REPLICA_URL||'http://127.0.0.1:4391';
const baselineMap=process.env.BASELINE_MAP||'legacy';
const candidateFirst=process.env.REPLICA_BENCH_ORDER==='candidate-first';
const preset=process.env.REPLICA_PRESET||'low';
const mode=process.env.VERIFY_RENDERER||'swiftshader';
const viewport={width:Number(process.env.VIEW_WIDTH||960),height:Number(process.env.VIEW_HEIGHT||540)};
const count=Number(process.env.REPLICA_BENCH_FRAMES||90);
const route=Number(process.env.REPLICA_BENCH_METRES||0);
const out=resolve(process.env.OUTPUT_DIR||'artifacts/replica-performance');
assert.ok(baselineMap==='legacy'||baselineMap==='replica','BASELINE_MAP must be legacy or replica');
await mkdir(out,{recursive:true});

// In route mode both builds cover the same odometer interval. The different
// number of animation frames between those endpoints is part of the result.
const sampleRoute=(page,metres)=>page.evaluate(metres=>new Promise((resolve,reject)=>{
  const samples=[];
  const start=window.__game.debug();
  const first=performance.now();
  let prior=0;
  function step(now){
    if(prior)samples.push(now-prior);
    prior=now;
    const current=window.__game.debug();
    if(current.odometer-start.odometer>=metres){
      const sorted=samples.toSorted((a,b)=>a-b);
      resolve({frames:samples.length,averageMs:samples.reduce((total,ms)=>total+ms,0)/samples.length,
        p95Ms:sorted[Math.ceil(samples.length*.95)-1],maxMs:sorted.at(-1),
        start:[start.x,start.z],end:[current.x,current.z],metres:current.odometer-start.odometer,
        intervalsMs:samples,renderTiming:current.renderTiming});
    }else if(now-first>90000)reject(new Error('The courier did not finish the measured route'));
    else requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}),metres);

async function compare(browser,which,url,map){
  const page=await browser.newPage({viewport,deviceScaleFactor:1});
  const errors=[];
  const richAssetRequests=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{
    const {pathname}=new URL(request.url());
    if(/\/(?:vehicles|characters|ortho-detail)\//.test(pathname))richAssetRequests.push(pathname);
  });
    page.on('console',message=>{
      if(message.type()==='error'&&/THREE\.WebGLProgram|GLSL|Shader Error/i.test(message.text()))errors.push(message.text());
    });
  try {
    const address=new URL(url);
    address.searchParams.set('verify','');
    address.searchParams.set('map',map);
    if(preset==='auto')address.searchParams.delete('quality');
    else address.searchParams.set('quality',preset);
    await page.goto(address.href,{waitUntil:'domcontentloaded',timeout:120_000});
    await page.locator('[data-action=new]').click({timeout:120_000});
    await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:120_000});
    const isReplica=map==='replica';
    if(isReplica){
      await page.waitForFunction(()=>window.__game.replicaProof()?.resident.some(tile=>tile.colliders>0),null,{timeout:120_000});
    }
    const read=async name=>{
      const first=(await state(page)).frames;
      await page.waitForFunction(f=>window.__game.debug().frames>=f+12,first,{timeout:120_000});
      await page.screenshot({path:resolve(out,`${which}-${name}.jpg`),quality:87,timeout:90_000});
      const loop=await sample(page,count);
      const {draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height}=await state(page);
      return {...loop,draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height};
    };
    const walk=await read('square');
    if(isReplica&&walk.graphicsPreset==='low')assert.equal(richAssetRequests.length,0,'Low skips rich replica assets');
    if(isReplica){
      const position=await page.evaluate(()=>window.__game.replicaProof());
      const nearest=position.vehicles.filter(vehicle=>vehicle.kind==='Courier'&&vehicle.id===12)[0];
      assert.ok(nearest,'the starter Courier is parked in the replica');
      await page.evaluate(({x,z,yaw})=>window.__game.replicaTravel(x+Math.cos(yaw)*2.1,z-Math.sin(yaw)*2.1,yaw),nearest);
    }
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__game.debug().inVehicle,null,{timeout:25_000});
    const initial=await state(page);
    await page.keyboard.down('w');
    let drive;
    try{
      await page.waitForFunction(d=>window.__game.debug().odometer>d+.65,initial.odometer,{timeout:30_000});
      if(route){
        const loop=await sampleRoute(page,route);
        const {draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height}=await state(page);
        drive={...loop,draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height};
      }else drive=await read('driving');
    }finally{await page.keyboard.up('w')}
    const end=await state(page);
    if(route)await page.screenshot({path:resolve(out,`${which}-driving.jpg`),quality:87,timeout:90_000});
    assert.ok(end.odometer>initial.odometer+.65,'car travelled under real throttle input');
    assert.deepEqual(errors,[]);
    if(isReplica&&drive.graphicsPreset==='low')assert.equal(richAssetRequests.length,0,'low driving skips rich replica assets');
    return {walk,drive,metres:end.odometer-initial.odometer,richAssetRequests};
  } finally {await page.close();}
}

const browser=await launch(mode);
try{
  const tests={
    baseline:()=>compare(browser,'before',before,baselineMap),
    replica:()=>compare(browser,'after',after,'replica'),
  };
  const results={
    renderer:mode,preset,viewport,baselineMap,order:candidateFirst?'candidate-first':'baseline-first',
    ...(route?{routeMetres:route}:{}),
  };
  for(const key of candidateFirst?['replica','baseline']:['baseline','replica'])results[key]=await tests[key]();
  assert.equal(results.baseline.walk.adapter,results.replica.walk.adapter);
  assert.equal(results.baseline.walk.width,results.replica.walk.width);
  assert.equal(results.baseline.walk.height,results.replica.walk.height);
  await writeFile(resolve(out,'results.json'),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
} finally{await browser.close();}
