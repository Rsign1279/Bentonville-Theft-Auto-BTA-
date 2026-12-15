import assert from 'node:assert/strict';
import {mkdir,readdir,readFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {frames,launch,observe,start,state} from './browser.mjs';

const width = Number(process.env.VIEW_WIDTH || 1280);
const height = Number(process.env.VIEW_HEIGHT || 720);
const output = resolve(process.env.OUTPUT_DIR || 'artifacts/replica-interiors');
const path = new URL('../public/replica/v1/navigation/',import.meta.url);
const wanted = new Set([10,17339,17412]);
const entrances = new Map();
for (const file of await readdir(path)) {
  const tile = JSON.parse(await readFile(new URL(file,path),'utf8'));
  for (const door of tile.doors) if (wanted.has(door.id)) entrances.set(door.id,door);
}
assert.equal(entrances.size,wanted.size);
await mkdir(output,{recursive:true});
const browser = await launch();
const page = await browser.newPage({viewport:{width,height}});
// A development server can receive unrelated edits while this isolated route runs.
await page.routeWebSocket(url=>url.pathname==='/'&&url.searchParams.has('token'),()=>{});
const telemetry = observe(page);
page.setDefaultTimeout(45_000);
const origin = 10000;

async function doorApproach(id) {
  const door=entrances.get(id), [x,,z]=door.point, [nx,nz]=door.normal;
  const yaw=Math.atan2(-nx,-nz);
  const tried=[];
  for(const [offset,across] of [[.95,0],[1.45,0],[1.95,0],[1.45,.6],[1.45,-.6]]){
    const approach={x:x+nx*offset-nz*across,z:z+nz*offset+nx*across,yaw};
    const placed=await page.evaluate(p=>window.__game.replicaTravel(p.x,p.z,p.yaw),approach);
    await frames(page,3);
    const snapshot=await page.evaluate(()=>{
      const {x,z,hudPrompt}=window.__game.debug(),{clearance,doors}=window.__game.replicaProof();
      return {x,z,hudPrompt,clearance,nearby:doors.length};
    });
    if (placed&&snapshot.hudPrompt.includes(door.name)) return snapshot;
    tried.push({placed,approach,snapshot});
  }
  assert.fail(`No playable approach at ${door.name} (${JSON.stringify(tried)})`);
}

async function indoors(id) {
  await page.keyboard.press('f');
  await page.waitForFunction(id=>window.__game.replicaProof()?.room===id,id);
  await frames(page,3);
  const safety=await page.evaluate(()=>window.__game.landmarks());
  assert.equal(safety.combat,false);
  assert.match((await state(page)).hudPrompt,/Return to the street/);
}

async function dryExit(approach) {
  await page.keyboard.press('f');
  await page.waitForFunction(({x,z})=>{
    const p=window.__game.debug();
    return Math.hypot(p.x-x,p.z-z)<.45;
  },approach);
}

async function hold(key,predicate,args) {
  await page.keyboard.down(key);
  try { await page.waitForFunction(predicate,args); }
  finally { await page.keyboard.up(key); }
}

// The prompt is refreshed by the game loop, which is slow under SwiftShader.
async function prompted(pattern) {
  await page.waitForFunction(source=>new RegExp(source).test(window.__game.debug().hudPrompt??''),pattern.source,{timeout:30_000}).catch(()=>{});
}

const stats=[];
async function screenshot(name) {
  await frames(page,6);
  const {draws,triangles}=await state(page);
  assert.ok(draws>0);
  await page.screenshot({path:resolve(output,name+'.jpg'),type:'jpeg',quality:91});
  stats.push({name,draws,triangles});
}

try {
  const quality=process.env.REPLICA_PROOF_QUALITY ?? 'low';
  await start(page,'?map=replica&verify&profile&quality='+encodeURIComponent(quality));
  await page.waitForFunction(()=>window.__game.debug().screen==='playing'&&!!window.__game.replicaTravel);
  console.log('Replica started');
  for(const [id,name] of [[10,'bentonville-high-classroom'],[17412,'west-high-classroom']]){
    const approach=await doorApproach(id);
    await indoors(id);
    // Frame the furnished room after entering through its normal exterior door.
    await hold('w',()=>window.__game.debug().z<10003.3);
    await screenshot(name);
    await page.evaluate(()=>window.__game.travel(10000,9997.10,Math.PI));
    await frames(page,2);
    await prompted(/Review the classroom notes/);
    assert.match((await state(page)).hudPrompt,/Review the classroom notes/);
    const sessions=await page.evaluate(()=>window.__game.landmarks().study);
    await page.keyboard.press('f');
    await page.waitForFunction(before=>window.__game.landmarks().study===before+1,sessions);
    await page.evaluate(()=>window.__game.travel(10000,10004.40,Math.PI));
    await frames(page,3);
    await dryExit(approach);
  }
  const approach=await doorApproach(17339);
  await indoors(17339);
  await screenshot('community-center-welcome');
  // The signed Aquatics connection is on the east side of the welcome lobby.
  await page.evaluate(()=>window.__game.travel(10004.24,10004.41,Math.PI));
  await frames(page,3);
  await prompted(/Aquatics/);
  assert.match((await state(page)).hudPrompt,/Aquatics/);
  await page.keyboard.press('f');
  await page.waitForFunction(()=>window.__game.debug().z>10013);
  await page.evaluate(()=>window.__game.look(10002.1,10012.64,-2.92,.31));
  await screenshot('community-center-aquatics');
  await hold('w',()=>window.__game.waterProof().mode==='swim');
  let water=await page.evaluate(()=>window.__game.waterProof());
  assert.equal(water.body,'replicaWater');
  assert.ok(water.bottom<water.surface-1.5);
  await hold('w',()=>window.__game.debug().z<10010.40);
  await page.keyboard.down('c');
  try {
    await page.waitForFunction(()=>{
      const water=window.__game.waterProof();
      return water.submerged && water.y<water.surface-.78;
    });
    await screenshot('community-center-dive');
  } finally {
    await page.keyboard.up('c');
  }
  await hold('Space',()=>!window.__game.waterProof().submerged);
  // The intervention key selects a reachable deck exit, including a nearby ladder.
  await hold('s',()=>window.__game.debug().z>10010.88);
  await page.keyboard.press('f');
  await page.waitForFunction(()=>!window.__game.waterProof().mode);
  const dry=await page.evaluate(()=>window.__game.waterProof());
  assert.ok(dry.wetness>.2);
  await page.evaluate(({origin})=>window.__game.travel(origin,origin+13.9,Math.PI),{origin});
  await frames(page,3);
  await dryExit(approach);
  telemetry.assertClean();
  console.table(stats);
  console.log('Replica interiors browser checks passed for both high schools and the Community Center pool.');
} finally {
  await browser.close();
}
