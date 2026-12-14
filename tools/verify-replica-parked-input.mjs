import assert from 'node:assert/strict';
import {mkdir,readFile,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {frames,launch,observe,start,state} from './browser.mjs';

const output=resolve(process.env.OUTPUT_DIR||'artifacts/replica-parked');
const catalog=JSON.parse(await readFile(new URL('../public/replica/v1/parked-actors.json',import.meta.url)));
const car=catalog.cars.find(record=>record.id===0);
assert.ok(car);
const x=car.x-Math.cos(car.yaw)*1.85,z=car.z+Math.sin(car.yaw)*1.85;
const yaw=Math.atan2(car.x-x,car.z-z);
await mkdir(output,{recursive:true});

const browser=await launch();
try{
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const telemetry=observe(page);
  await page.routeWebSocket(url=>url.pathname==='/'&&url.searchParams.has('token'),()=>{});
  await start(page,'?map=replica&verify&profile');
  await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:60_000});
  assert.ok(await page.evaluate(p=>window.__game.replicaTravel(p.x,p.z,p.yaw),{x,z,yaw}));
  await page.waitForFunction(()=>window.__game.debug().hudPrompt==='E · Take parked Courier');
  const pre=await state(page);
  await page.screenshot({path:resolve(output,'before.jpg'),quality:90,type:'jpeg'});

  await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__game.debug().inVehicle);
  await frames(page,4);
  const after=await state(page);
  const proof=await page.evaluate(()=>window.__game.replicaProof());
  const actor=proof.vehicles.find(v=>v.id>=3000&&v.id<3006);
  assert.ok(actor,'the verified parking prop supplied the new vehicle');
  assert.equal(after.vehicle,'Courier');
  assert.ok(after.stars>pre.stars,'taking the parked vehicle raises wanted level');
  assert.ok(after.cash>pre.cash,'the normal stolen value is credited');
  await page.screenshot({path:resolve(output,'after.jpg'),quality:90,type:'jpeg'});
  telemetry.assertClean();
  const result={car:car.id,actor,before:{cash:pre.cash,stars:pre.stars},
    after:{cash:after.cash,stars:after.stars,vehicle:after.vehicle},screenshots:['before.jpg','after.jpg']};
  await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2));
  console.log(JSON.stringify(result));
}finally{await browser.close();}
