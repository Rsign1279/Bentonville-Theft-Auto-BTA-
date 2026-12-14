import assert from 'node:assert/strict';
import { launch,state } from './browser.mjs';

const origin=process.env.VERIFY_URL||'http://127.0.0.1:4393';
const url=new URL('/?map=replica&verify',origin).href;
const browser=await launch(process.env.VERIFY_RENDERER||'swiftshader');
try {
  const page=await browser.newPage({viewport:{width:960,height:540}});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(url,{waitUntil:'domcontentloaded'});
  await page.locator('[data-action=new]').click({timeout:120_000});
  await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:120_000});

  const landed=await page.evaluate(()=>window.__game.replicaTravel(844.5,-620.6,Math.PI/2));
  assert.ok(landed,'verified dry sidewalk next to the fictional pickup');
  await page.keyboard.press('f');
  await page.waitForFunction(()=>window.__game.streetProof().hasBlaster,null,{timeout:10_000});
  const first=await state(page);
  await page.waitForFunction(t=>window.__game.clock()>t+.75,first.simulationSeconds,{timeout:30_000});
  await page.evaluate(({x,z})=>window.__game.stageStreetWalker(x+2.5,z,0,0),first);
  await page.keyboard.press('n');
  await page.waitForFunction(()=>window.__game.debug().stars>0,null,{timeout:10_000});
  const result=await state(page);
  assert.equal(result.cash,225,'glow pulses award no money');
  assert.ok(result.stars>=1,'non-injuring street action reaches the wanted system');
  assert.deepEqual(errors,[]);
  console.log(JSON.stringify({pass:true,blaster:true,stars:result.stars},null,2));
}finally{await browser.close()}
