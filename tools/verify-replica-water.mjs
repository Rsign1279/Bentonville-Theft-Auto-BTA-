import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {frames,launch,observe,start,state} from './browser.mjs';

const approach={x:-266,z:1310,yaw:0};
const output=resolve(process.env.OUTPUT_DIR || 'artifacts/replica-water');
await mkdir(output,{recursive:true});
const browser=await launch();
const page=await browser.newPage({viewport:{
  width:Number(process.env.VIEW_WIDTH||1280),
  height:Number(process.env.VIEW_HEIGHT||720),
}});
await page.routeWebSocket(url=>url.pathname==='/'&&url.searchParams.has('token'),()=>{});
page.setDefaultTimeout(90_000);
const telemetry=observe(page);
const swim=()=>page.evaluate(()=>window.__game.waterProof());

async function hold(key,until){
  await page.keyboard.down(key);
  try {await page.waitForFunction(until);}
  finally {await page.keyboard.up(key);}
}

try {
  await start(page,'?map=replica&verify&quality='+encodeURIComponent(process.env.REPLICA_PROOF_QUALITY??'low'));
  await page.waitForFunction(()=>window.__game.debug().screen==='playing');
  const arrived=await page.evaluate(({x,z,yaw})=>window.__game.replicaTravel(x,z,yaw),approach);
  assert.ok(arrived,'reach the dry archived lake approach');
  await frames(page,5);
  const shore=await state(page);
  assert.ok(Math.hypot(shore.x-approach.x,shore.z-approach.z)<.45);
  assert.equal((await swim()).mode,null);
  await page.screenshot({path:resolve(output,'replica-lake-shore.jpg'),type:'jpeg',quality:92});
  console.log('Entered archived lake shore tile');

  await hold('w',()=>window.__game.waterProof().mode==='swim');
  const surface=await swim();
  assert.equal(surface.body,'replicaWater');
  assert.ok(surface.surface>38&&surface.surface<40);
  assert.ok(surface.surface-surface.bottom>3);
  await hold('w',()=>window.__game.waterProof().z>1312.1);
  const swimming=await swim();
  assert.ok(swimming.stroke>surface.stroke);
  await frames(page,3);
  await page.screenshot({path:resolve(output,'replica-lake-surface.jpg'),type:'jpeg',quality:92});

  await page.keyboard.down('c');
  let underwater;
  try {
    await page.waitForFunction(()=>{
      const p=window.__game.waterProof();
      return p.submerged&&p.y<p.surface-1.05;
    });
    underwater=await swim();
    assert.ok(underwater.breath<surface.breath);
    assert.ok(underwater.y>underwater.bottom+.3);
    await page.screenshot({path:resolve(output,'replica-lake-underwater.jpg'),type:'jpeg',quality:92});
  } finally {await page.keyboard.up('c');}
  await hold('Space',()=>!window.__game.waterProof().submerged);
  await page.keyboard.press('f');
  await page.waitForFunction(()=>!window.__game.waterProof().mode);
  const dry=await swim();
  assert.ok(dry.wetness>.2);
  assert.ok(Math.hypot(dry.x-approach.x,dry.z-approach.z)<4);
  telemetry.assertClean();
  console.log(JSON.stringify({surface:surface.surface,bed:surface.bottom,submerged:underwater.y,
    breath:underwater.breath,exit:[dry.x,dry.z],wetness:dry.wetness},null,2));
  console.log('Replica lake browser checks passed for walking entry, swimming, diving, ascent and dry shore exit.');
} finally {
  await browser.close();
}
