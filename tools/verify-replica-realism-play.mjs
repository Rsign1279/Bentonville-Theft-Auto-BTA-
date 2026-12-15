import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {frames,launch,observe,state,url} from './browser.mjs';

const output=resolve(process.env.OUTPUT_DIR||'artifacts/replica-realism-play');
const scope=process.env.REALISM_PLAY_SCOPE||'all';
assert.ok(['all','street','flight'].includes(scope));
await mkdir(output,{recursive:true});
const browser=await launch(process.env.VERIFY_RENDERER||'swiftshader');
const result={};
const minimumGap=340;
const gameUrl=new URL('/?map=replica&verify',url).href;

const checkpoint=page=>page.evaluate(()=>{
  const {cash,x,z,yaw,speed,vehicle,simulationSeconds,stars,draws,triangles,hudPrompt}=window.__game.debug();
  const {height,airborne,horizon,clearance,resident}=window.__game.replicaProof();
  return {cash,x,z,yaw,speed,vehicle,simulationSeconds,stars,hudPrompt,height,airborne,horizon,
    clearance,draws,triangles,far:resident.filter(tile=>tile.lod==='far'&&tile.colliders===0).length};
});
const travel=(page,x,z,yaw=0)=>page.evaluate(([x,z,yaw])=>window.__game.replicaTravel(x,z,yaw),[x,z,yaw]);
const proof=page=>page.evaluate(()=>window.__game.replicaProof());
const wrap=angle=>Math.atan2(Math.sin(angle),Math.cos(angle));
const waitedSeconds=async(page,at,seconds)=>{
  await page.waitForFunction(target=>window.__game.clock()>=target,at+seconds,{timeout:90_000});
};
async function hold(page,keys,seconds){
  const before=await checkpoint(page);
  for(const key of keys)await page.keyboard.down(key);
  try {await waitedSeconds(page,before.simulationSeconds,seconds)}
  finally {for(const key of keys)await page.keyboard.up(key)}
  return checkpoint(page);
}
async function start(page){
  await page.goto(gameUrl,{waitUntil:'domcontentloaded',timeout:120_000});
  await page.locator('[data-action=new]').click({timeout:120_000});
  await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:60_000});
}

async function shopOrPickup(page,kind,sites){
  const attempted=new Set();
  for(const [x,z] of sites){
    if(!await travel(page,x,z))continue;
    await frames(page,6);
    const choices=(await proof(page)).streetProps.filter(p=>p.kind===kind&&p.id.startsWith('replica-street/'));
    for(const prop of choices){
      if(attempted.has(prop.id))continue;
      attempted.add(prop.id);
      for(const side of [0,Math.PI,Math.PI/2,-Math.PI/2]){
        const yaw=prop.yaw+side;
        if(!await travel(page,prop.x-Math.sin(yaw)*1.62,prop.z-Math.cos(yaw)*1.62,yaw))continue;
        await frames(page,4);
        const before=await state(page);
        const expected=kind==='shop'?prop.item:prop.name;
        if(!before.hudPrompt.includes(expected))continue;
        await page.keyboard.press('f');
        await page.waitForFunction(id=>window.__game.streetProof().used.includes(id),prop.id,{timeout:18_000});
        const after=await state(page);
        assert.equal(after.cash-before.cash,prop.value??0);
        if(kind==='blaster')assert.equal(await page.evaluate(()=>window.__game.streetProof().hasBlaster),true);
        return {id:prop.id,kind,name:prop.name,x:prop.x,z:prop.z,cash:after.cash-before.cash};
      }
    }
  }
  assert.fail(`No usable generated ${kind} in the selected street districts; tried ${[...attempted].join(', ')}`);
}

async function wallet(page,sites){
  for(const [x,z] of sites){
    if(!await travel(page,x,z))continue;
    const initial=await checkpoint(page);
    await waitedSeconds(page,initial.simulationSeconds,.9);
    const pedestrians=await page.evaluate(()=>{
      const {x,z}=window.__game.debug();
      return window.__game.peds().filter(p=>p.active&&!p.cop&&Math.hypot(p.x-x,p.z-z)<132)
        .sort((a,b)=>Math.hypot(a.x-x,a.z-z)-Math.hypot(b.x-x,b.z-z));
    });
    for(const candidate of pedestrians.slice(0,6)){
      for(const yaw of [0,Math.PI/2,Math.PI,-Math.PI/2]){
        const ped=await page.evaluate(index=>window.__game.peds().find(p=>p.i===index&&p.active),candidate.i);
        if(!ped)break;
        if(!await travel(page,ped.x-Math.sin(yaw)*.78,ped.z-Math.cos(yaw)*.78,yaw))continue;
        const before=await checkpoint(page);
        // No spawned fixture walker: choose a naturally routed replica pedestrian.
        await page.keyboard.press('i');
        const after=await checkpoint(page);
        if(after.cash>before.cash)return {x:after.x,z:after.z,cash:after.cash-before.cash};
      }
    }
  }
  assert.fail('No eligible ambient walker yielded a wallet payout in the selected districts');
}

async function streetProof(page){
  await start(page);
  const east=[[896,-604],[963,-619],[844,-621]];
  const west=[[-1826,-141],[-1912,-181]];
  const square=[[486,-937],[430,-921]];
  const pickup=await shopOrPickup(page,'blaster',square);
  const afterPickup=await checkpoint(page);
  await waitedSeconds(page,afterPickup.simulationSeconds,.8);
  const shop=await shopOrPickup(page,'shop',west);
  assert.ok(Math.hypot(pickup.x-shop.x,pickup.z-shop.z)>minimumGap);
  await waitedSeconds(page,(await checkpoint(page)).simulationSeconds,.75);
  const westWallet=await wallet(page,west);
  await waitedSeconds(page,(await checkpoint(page)).simulationSeconds,.75);
  const eastWallet=await wallet(page,east);
  assert.ok(Math.hypot(westWallet.x-eastWallet.x,westWallet.z-eastWallet.z)>minimumGap);
  await page.evaluate(()=>window.__game.save());
  const saved=await page.evaluate(()=>{
    const key=Object.keys(localStorage).find(key=>key.startsWith('ozark-after-hours.slot.1.replica.'));
    return JSON.parse(localStorage.getItem(key)).regional.street;
  });
  assert.ok(saved.used.includes(pickup.id)&&saved.used.includes(shop.id));
  assert.ok(saved.walletAreas.length>=2);
  return {pickup,shop,wallets:[westWallet,eastWallet],walletReceiptAreas:saved.walletAreas.length};
}

async function flightProof(page){
  await start(page);
  assert.ok(await travel(page,-8297.5,9218,-.83));
  await page.waitForFunction(()=>window.__game.replicaProof().planes.some(p=>Math.hypot(p.x+8297.5,p.z-9218)<5),
    null,{timeout:45_000});
  await page.keyboard.press('e');
  await page.waitForFunction(()=>window.__game.debug().vehicle==='Plane',null,{timeout:30_000});
  const parked=await checkpoint(page);
  const taxi=await hold(page,['w'],.5);
  assert.ok(taxi.speed>4&&Math.hypot(taxi.x-parked.x,taxi.z-parked.z)>1);
  const flying=await hold(page,['w','Space'],2.12);
  assert.ok(flying.airborne&&flying.height>parked.height+9);
  const steered=await hold(page,['d'],.48);
  assert.ok(wrap(steered.yaw-flying.yaw)>.35,'D turns the airplane promptly while airborne');
  const reversed=await hold(page,['a','s'],.35);
  assert.ok(wrap(reversed.yaw-steered.yaw)<-.24,'A immediately reverses the airplane turn');
  // The stand faces west. Bank toward the surveyed northeast side before capturing the chase view.
  const lookNorthEast=wrap(2.24-reversed.yaw);
  await hold(page,[lookNorthEast<0?'a':'d','s'],Math.abs(lookNorthEast)/1.18);
  await page.waitForFunction(()=>window.__game.replicaProof().resident.some(tile=>tile.lod==='far'&&tile.colliders===0),
    null,{timeout:55_000});
  const flyover=await checkpoint(page);
  assert.ok(flyover.airborne&&flyover.horizon?.radius>=3600&&flyover.far>0,'flight retains a bounded visual-only horizon');
  await page.screenshot({path:resolve(output,'xna-flight.jpg'),type:'jpeg',quality:88,timeout:90_000});
  await page.keyboard.down('s');
  await page.keyboard.down('ShiftLeft');
  try {await page.waitForFunction(()=>!window.__game.replicaProof().airborne,null,{timeout:50_000})}
  finally {await page.keyboard.up('ShiftLeft');await page.keyboard.up('s')}
  const landed=await checkpoint(page);
  assert.ok(!landed.airborne&&Math.abs(landed.height-landed.clearance)<.18);

  // Use the west side of the apron, clear of terminal equipment and service vehicles.
  const carStart={x:-8360,z:9105,yaw:0};
  assert.ok(await travel(page,carStart.x,carStart.z,carStart.yaw));
  await page.evaluate(({x,z,yaw})=>window.__game.drive(x,z,yaw,0),carStart);
  const car=await hold(page,['w'],.6);
  assert.ok(car.vehicle==='Courier'&&car.speed>2);
  await page.keyboard.press('x');
  const carFlying=await hold(page,['w','Space'],1.6);
  assert.ok(carFlying.airborne&&carFlying.height>car.height+8);
  const carSteer=await hold(page,['a'],.4);
  assert.ok(wrap(carSteer.yaw-carFlying.yaw)<-.34);
  await page.screenshot({path:resolve(output,'xna-flying-car.jpg'),type:'jpeg',quality:88,timeout:90_000});
  const landingLane=await checkpoint(page);
  assert.ok(await page.evaluate(({x,z,yaw,clearance})=>window.__game.spawnProof.canPark(x,z,yaw,clearance),landingLane),
    'The surveyed apron is clear under the flying car before requesting landing');
  await page.keyboard.press('x');
  await page.keyboard.down('s');
  try {await page.waitForFunction(()=>!window.__game.replicaProof().airborne,null,{timeout:50_000})}
  finally {await page.keyboard.up('s')}
  const carLanded=await checkpoint(page);
  assert.ok(!carLanded.airborne&&Math.abs(carLanded.height-carLanded.clearance)<.4);
  return {plane:{taxiSpeed:taxi.speed,turnRadians:wrap(steered.yaw-flying.yaw),
      reverseRadians:wrap(reversed.yaw-steered.yaw),maximumHeight:flyover.height,landed:true,backgroundTiles:flyover.far},
    flyingCar:{roadSpeed:car.speed,turnRadians:wrap(carSteer.yaw-carFlying.yaw),maximumHeight:carSteer.height,landed:true}};
}

try{
  for(const [label,verify] of [['street',streetProof],['flight',flightProof]]){
    if(scope!=='all'&&scope!==label)continue;
    const page=await browser.newPage({viewport:{width:960,height:540}});
    const monitor=observe(page);
    try {result[label]=await verify(page);monitor.assertClean()}
    catch(error) {
      const current=await checkpoint(page).catch(()=>null);
      await writeFile(resolve(output,`${label}-failure.json`),JSON.stringify({current,errors:monitor.errors},null,2)+'\n');
      throw error;
    }finally {await page.close()}
    await writeFile(resolve(output,'result.json'),JSON.stringify(result,null,2)+'\n');
    console.log(label,JSON.stringify(result[label]));
  }
}finally{await browser.close()}
