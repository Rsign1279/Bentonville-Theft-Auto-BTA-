import assert from 'node:assert/strict';
import {mkdir,writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';
import {adapter,launch,observe,state,url} from './browser.mjs';
import {deliveryRoutes,heistRoutes,raceRoutes} from './contract-routes.mjs';

const out=resolve(process.env.OUTPUT_DIR||'artifacts');
await mkdir(out,{recursive:true});
const selected=(process.env.PLAY_MISSIONS||'delivery,race,heist').split(',');
const mode=process.env.VERIFY_RENDERER||(process.platform==='linux'?'swiftshader':'hardware');
const replayMode=mode==='swiftshader'&&process.env.PLAYTHROUGH_RENDER!=='1';
// PLAYTHROUGH_PRESET=medium|high|ultra runs the contracts with that preset forced on
// SwiftShader (the capture tool's adapter rename), so Medium+ solids are proven clear of
// the routes. Slow; default runs stay as they were.
const forcedPreset=['medium','high','ultra'].includes(process.env.PLAYTHROUGH_PRESET)?process.env.PLAYTHROUGH_PRESET:'';
const entry=replayMode?new URL(`?verify&contractReplay${forcedPreset?`&quality=${forcedPreset}`:''}`,url).href:url;
const gap=(s,x,z)=>Math.hypot(s.x-x,s.z-z);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const limits={delivery:180,race:100,heist:300};
const stashes=[35,30,45,45,40,65,65,50,85,75];
// Bot driving caps. A leg fails when one fires; the failure text names it.
const caps={legSeconds:180,noProgressSeconds:18.5,recoveries:3};

class Driver {
  held=new Set();
  escapedInCar=null;
  constructor(page,job){this.page=page;this.job=job;this.log=[];}
  async state(frames=3){
    if(replayMode)await this.page.evaluate(count=>window.__replayClock.step(count),frames);
    return state(this.page);
  }
  async keys(...want){
    for(const k of this.held)if(!want.includes(k)){await this.page.keyboard.up(k);this.held.delete(k)}
    for(const k of want)if(!this.held.has(k)){await this.page.keyboard.down(k);this.held.add(k)}
  }
  async wait(check,label,ms=4000){
    const end=Date.now()+ms;
    do {const s=await this.state(6);if(check(s))return s;if(!replayMode)await sleep(50)}while(Date.now()<end);
    throw Error(`Timeout: ${label}: ${JSON.stringify(await this.state())}`);
  }
  async event(label){
    const s=await this.state();
    const {x,z,vehicle,stars,cash,mission,speed,damage,clearTime,policeUnits,screen,interior}=s;
    const row={label,x,z,vehicle,stars,cash,phase:mission.phase,step:mission.step,left:mission.left,speed,damage,clearTime,policeUnits,screen,interior};
    this.log.push(row);console.log(this.job,label,`(${x.toFixed(1)},${z.toFixed(1)})`,`${stars}★`,`${cash}$`,`${mission.phase}/${mission.step}`,`${s.damage.toFixed(0)} damage`);
    return s;
  }
  async foot(x,z,{r=.8,sneak=false,carrySneak=false}={}){
    await this.keys(...(sneak?['Control']:[]));
    await this.page.evaluate(({x,z,r,sneak,carrySneak})=>new Promise((resolve,reject)=>{
      if(window.__replayClock)window.__replayClock.fast=true;
      const slow=()=>{if(window.__replayClock)window.__replayClock.fast=false};
      const steer=[['KeyW'],['KeyW','KeyA'],['KeyA'],['KeyS','KeyA'],['KeyS'],['KeyS','KeyD'],['KeyD'],['KeyW','KeyD']];
      let best=Infinity,progress=0,detourUntil=0,detourSide=1;
      const switchKeys=window.__contractKeys(sneak?['ControlLeft']:[]);
      const tick=()=>{
        const s=window.__game.debug(),d=Math.hypot(s.x-x,s.z-z),now=s.mission.time;
        if(d<r){switchKeys(carrySneak?['ControlLeft']:[]);slow();resolve();return;}
        if(s.screen!=='playing'||s.vehicle){switchKeys([]);slow();reject(Error(`Interrupted walking to ${x},${z}: ${JSON.stringify(s)}`));return;}
        if(d<best-.15){best=d;progress=now;}
        if(now-progress>7.5){switchKeys([]);slow();reject(Error(`Blocked on foot to ${x},${z}: ${JSON.stringify(s)}`));return;}
        if(d>2&&now-progress>1.1&&now>detourUntil+1){detourUntil=now+.52;detourSide=-detourSide;}
        const offset=Math.atan2(x-s.x,z-s.z)-s.viewYaw+(now<detourUntil?detourSide*Math.PI/2:0);
        const a=Math.atan2(Math.sin(offset),Math.cos(offset));
        const keys=steer[(Math.round(a/(Math.PI/4))+8)%8].slice();
        if(sneak)keys.push('ControlLeft');else if(d>9)keys.push('ShiftLeft');else if(d<3)keys.push('AltLeft');
        switchKeys(keys);
        requestAnimationFrame(tick);
      };
      tick();
    }),{x,z,r,sneak,carrySneak});
    if(!carrySneak)await this.keys();
  }
  async press(k){await this.page.keyboard.press(k)}
  async act(check,label){
    await this.press('f');return this.wait(check,label);
  }
  async mount(kind){
    await this.press('e');return this.wait(s=>s.vehicle===kind,`mounted ${kind}`,1600);
  }
  async leave(){
    await this.brake();
    await this.press('e');return this.wait(s=>!s.vehicle,'dismounted ride',1600);
  }
  async brake(){
    for(let i=0;i<100;i++){
      const s=await this.state();if(!s.vehicle||Math.abs(s.speed)<.62||s.screen!=='playing')break;
      await this.keys(s.speed>0?'s':'w','Space');if(!replayMode)await sleep(40);
    }
    await this.keys();
  }
  async ride(points,{limit=22,stop=true,allowResult=false,watchEscape=false,cautious=false,haltForWanted=false}={}){
    await this.keys();
    const result=await this.page.evaluate(options=>new Promise((resolve,reject)=>{
      if(window.__replayClock)window.__replayClock.fast=true;
      const slow=()=>{if(window.__replayClock)window.__replayClock.fast=false};
      const {points,limit,stop,allowResult,watchEscape,cautious,haltForWanted,caps}=options;
      let i=0,progress=0,reverseUntil=0,origin=null,escapedInCar=null,start=null,firstPursuit=null;
      // Progress: at least 0.5 m closer to the waypoint over a 2 s window.
      // Recovery: throttle held under 0.4 m/s for 2.5 s backs off 1.2 s with
      // the opposite lock, at most caps.recoveries times per leg.
      let windowAt=null,windowDistance=Infinity,stallSince=null,recoveries=0,recoverSteer=null,lastSteer=null;
      const route=[];
      const change=window.__contractKeys();
      const finish=(interrupted)=>{change([]);slow();resolve({route,interrupted,escapedInCar});};
      const fail=message=>{
        change([]);slow();
        const pursuit=firstPursuit?' First pursuit state '+JSON.stringify(firstPursuit):'';
        reject(Error(message+pursuit));
      };
      const tick=()=>{
        const s=window.__game.debug(),now=s.mission.time;
        if(start===null){start=now;progress=now;}
        if(allowResult&&s.screen==='modal'&&s.modal==='result')return finish();
        if(haltForWanted&&s.stars)return finish(i);
        const [x,z,r=4,max=limit]=points[i],d=Math.hypot(s.x-x,s.z-z),final=i===points.length-1;
        if(s.screen!=='playing'||!s.vehicle||s.damage>=100)return fail(`Interrupted driving to ${x},${z}: ${JSON.stringify(s)}`);
        if(s.stars&&!firstPursuit)firstPursuit={x:s.x,z:s.z,speed:s.speed,damage:s.damage,stars:s.stars};
        if(watchEscape&&!escapedInCar&&s.stars===0&&Math.abs(s.speed)>.5){
          escapedInCar={x:s.x,z:s.z,vehicle:s.vehicle,speed:s.speed,odometer:s.odometer};
        }
        if(d<r&&(!final||!stop||Math.abs(s.speed)<1.15)){
          origin=[x,z];progress=now;windowAt=null;stallSince=null;
          route.push({waypoint:++i,x:s.x,z:s.z,damage:s.damage,stars:s.stars});
          if(i===points.length)return finish();
          return void requestAnimationFrame(tick);
        }
        if(windowAt===null){windowAt=now;windowDistance=d;}
        else if(now-windowAt>=2){if(windowDistance-d>=.5)progress=now;windowAt=now;windowDistance=d;}
        const cap=now-start>caps.legSeconds?`leg time cap ${caps.legSeconds} s`:now-progress>caps.noProgressSeconds?`no-progress cap ${caps.noProgressSeconds} s`:'';
        if(cap)return fail(`Stuck on waypoint ${i+1}/${points.length} (${x},${z}), ${cap} fired after ${recoveries} recoveries: ${JSON.stringify(s)}`);
        let tx=x,tz=z;
        if(cautious){
          origin??=[s.x,s.z];const dx=x-origin[0],dz=z-origin[1],len=Math.hypot(dx,dz);
          if(len>10){const t=Math.min(1,Math.max(0,((s.x-origin[0])*dx+(s.z-origin[1])*dz)/(len*len))+9/len);tx=origin[0]+dx*t;tz=origin[1]+dz*t;}
        }
        const difference=Math.atan2(tx-s.x,tz-s.z)-s.yaw;
        const angle=Math.atan2(Math.sin(difference),Math.cos(difference)),abs=Math.abs(angle),keys=[];
        if(i>0&&d>r&&abs>2.35&&Math.abs(s.speed)<3.5&&now-progress>2.4&&now>reverseUntil+.9){reverseUntil=now+1.05;recoverSteer=null;}
        if(now>=reverseUntil&&lastSteer!==null&&lastSteer.throttle&&Math.abs(s.speed)<.4)stallSince??=now;else if(now>=reverseUntil)stallSince=null;
        if(stallSince!==null&&now-stallSince>=2.5){
          if(recoveries>=caps.recoveries)return fail(`Stuck on waypoint ${i+1}/${points.length} (${x},${z}), recovery cap ${caps.recoveries} reversals fired: ${JSON.stringify(s)}`);
          recoveries++;stallSince=null;reverseUntil=now+1.2;
          // Back off with the wheel turned the other way from the lock that wedged the car.
          recoverSteer=lastSteer.steer==='KeyA'?'KeyD':lastSteer.steer==='KeyD'?'KeyA':(angle>0?'KeyD':'KeyA');
        }
        const reversing=now<reverseUntil;
        let target=final&&stop&&d<r?0:Math.min(max,abs>1.2?4.2:abs>.62?6.5:abs>.28?9.8:max,
          final&&stop?Math.sqrt(Math.max(0,d-r*.72)*12):Infinity);
        const sn=Math.sin(s.yaw),cs=Math.cos(s.yaw),speed=Math.abs(s.speed);
        const neighbors=window.__game.trafficAround?.();
        for(const v of neighbors?.vehicles??[]){
          const dx=v.x-s.x,dz=v.z-s.z,ahead=dx*sn+dz*cs,side=dx*cs-dz*sn,along=v.vx*sn+v.vz*cs,cross=v.vx*cs-v.vz*sn;
          const futureSide=side+cross*Math.min(cautious?1.55:.60,Math.max(0,ahead)/Math.max(4,speed));
          if(ahead>0&&ahead<Math.max(cautious?16:10,speed*.62+6)&&(Math.abs(side)<(s.vehicle==='Bike'?1.7:2.15)||Math.abs(futureSide)<2.05))
            target=Math.min(target,Math.max(0,Math.min(along,12)+Math.max(0,ahead-4.8)*1.15));
          if(cautious&&Math.abs(cross)>.8){
            const crossing=-side/cross;
            if(crossing>0&&crossing<2.2&&Math.abs(ahead+(along-speed)*crossing)<5)
              target=Math.min(target,Math.max(0,(ahead-4.8)*1.15));
          }
        }
        for(const p of neighbors?.pedestrians??[]){
          const dx=p.x-s.x,dz=p.z-s.z,ahead=dx*sn+dz*cs;
          if(cautious&&ahead>0&&ahead<speed*.82+6&&Math.abs(dx*cs-dz*sn)<2.55)
            target=Math.min(target,Math.max(0,(ahead-3.1)*1.35));
          else if(ahead>0&&ahead<Math.max(5,speed*.52+2)&&Math.abs(dx*cs-dz*sn)<1.82)
            target=Math.min(target,Math.max(0,(ahead-1.95)*1.7));
        }
        if(reversing)keys.push('KeyS');
        else if(s.speed>target+(s.vehicle==='Bike'?2.6:1.25))keys.push(s.vehicle==='Bike'&&target>=1?'Space':'KeyS');
        else if(s.speed<target-.25)keys.push(target>0?'KeyW':s.speed>.55?'KeyS':'Space');
        if(reversing&&recoverSteer)keys.push(recoverSteer);
        else if(abs>.085&&target>0)keys.push((angle>0)!==reversing?'KeyA':'KeyD');
        if(!reversing)recoverSteer=null;
        lastSteer={throttle:keys.includes('KeyW'),steer:keys.find(k=>k==='KeyA'||k==='KeyD')??null};
        change(keys);
        requestAnimationFrame(tick);
      };
      tick();
    }),{points,limit,stop,allowResult,watchEscape,cautious,haltForWanted,caps});
    for(const w of result.route)console.log(this.job,'waypoint',w.waypoint,`(${w.x.toFixed(1)},${w.z.toFixed(1)})`,`${w.stars}★`,`${w.damage.toFixed(0)} dmg`);
    this.escapedInCar??=result.escapedInCar;
    if(typeof result.interrupted==='number')return result.interrupted;
    if(stop)await this.brake();
  }
  async saveMid(){
    await this.keys();
    const before=await this.state();assert.equal(before.mission.job,this.job);assert.ok(before.mission.left<limits[this.job]);
    await this.press('p');await this.wait(s=>s.screen==='pause','saved by pausing');
    await this.page.reload({waitUntil:'networkidle'});
    await this.page.getByRole('button',{name:'Continue game'}).click();
    const after=await this.wait(s=>s.screen==='playing'&&s.mission.job===this.job,'continued mid-contract');
    for(const key of ['job','phase','step','interior','taken'])assert.equal(after.mission[key],before.mission[key],key);
    assert.equal(after.cash,before.cash);assert.equal(after.vehicle,before.vehicle);assert.equal(after.stars,before.stars);
    assert.ok(gap(after,before.x,before.z)<.9,'save position');
    assert.ok(Math.abs(after.mission.left-before.mission.left)<1.25,'save timer');
    await this.event('save restored');
    return {phase:after.mission.phase,step:after.mission.step,vehicle:after.vehicle,interior:after.interior,timerBefore:before.mission.left,timerAfter:after.mission.left};
  }
  async result(title,before,delta,why){
    await this.keys();
    await this.page.getByRole('heading',{name:title,exact:true}).waitFor({timeout:7000});
    const description=await this.page.locator('[data-ui=card] p').innerText();
    assert.match(description,why);
    const s=await this.state(),added=s.mission.economy.collected&~before.mission.economy.collected;
    const pickups=stashes.reduce((sum,v,i)=>sum+((added&(1<<i))?v:0),0);
    assert.equal(s.cash-before.cash,delta+pickups,description);
    if(delta>0)assert.ok(description.includes(`+$${delta}`),description);
    await this.event(title);
    return {title,description,cashBefore:before.cash,cashAfter:s.cash,delta:s.cash-before.cash,contractAmount:delta,pickups};
  }
}

async function delivery(d){
  await d.foot(8,27);
  await d.act(s=>s.mission.job==='delivery','started Market Express');
  await d.foot(12,32.8,{r:2.2});await d.mount('Courier');
  await d.wait(s=>s.mission.phase==='route','secured dispatch cargo');
  await d.event('Courier mounted');
  await d.ride(deliveryRoutes.dispatch,{limit:13});
  const saved=await d.saveMid();
  const cash=await d.state();
  await d.ride(deliveryRoutes.market,{limit:12,cautious:true,allowResult:true});
  return {saved,result:await d.result('Market Express complete',cash,360,/Market order delivered/)};
}

async function race(d){
  for(const [x,z] of [[35,34],[62,36],[74,40],[75,75],[76.7,77.5]])await d.foot(x,z,{r:1.4});
  await d.act(s=>s.mission.job==='race','started Greenway Sprint');
  await d.foot(75,74,{r:2});await d.mount('Bike');
  await d.wait(s=>s.mission.phase==='route','started cycling');
  await d.ride(raceRoutes.first,{limit:11});
  await d.wait(s=>s.mission.step===1,'first gate registered');
  const saved=await d.saveMid(),cash=await d.state();
  await d.ride(raceRoutes.second,{limit:13,stop:false,allowResult:true});
  return {saved,result:await d.result('Greenway Sprint complete',cash,460,/All four trail gates cleared/)};
}

async function heist(d){
  for(const [x,z,r] of [[36,36,1.5],[36,-170,2],[36,-399,2],[36,-539,1.3],[194,-539,2],[375,-539,1.6],[422,-588,1.8],[421,-615,1.2]]){
    await d.foot(x,z,{r});await d.event('museum approach');
  }
  await d.foot(421,-644,{r:1});
  await d.act(s=>s.mission.job==='heist'&&s.mission.phase==='enter','accepted the Closing Bell contract');
  const enter=async()=>{await d.foot(427.7,-649.1,{r:.6});await d.act(s=>s.interior==='museum'&&s.mission.phase==='collect','entered the gallery')};
  await enter();await d.event('entered for detection check');
  const cash=await d.state();
  try{await d.foot(6380,6205.6,{r:.4})}catch(e){if((await d.state()).modal!=='result')throw e}
  await d.wait(s=>s.modal==='result','standing in patrol cone triggered failure',23000);
  const failed=await d.result('After the Closing Bell failed',cash,-90,/The gallery patrol identified you/);
  if(!replayMode)await d.page.screenshot({path:resolve(out,'contract-heist-detected.png')});
  await d.page.getByRole('button',{name:'Retry contract'}).click();
  await d.wait(s=>s.mission.job==='heist'&&s.mission.phase==='enter','restarted from staging marker');
  await enter();const saved=await d.saveMid();
  for(const [x,z] of [[6391.4,6212.5],[6391.4,6186.2],[6380.5,6185.5]])await d.foot(x,z,{r:.38,sneak:true,carrySneak:true});
  await d.act(s=>s.mission.phase==='leave'&&s.mission.taken,'took the print while sneaking');
  await d.event('print lifted');
  for(const [x,z] of [[6391.4,6186.2],[6391.4,6214.5],[6380,6214.8]])await d.foot(x,z,{r:.38,sneak:true,carrySneak:true});
  await d.keys();await d.act(s=>s.mission.phase==='escape'&&!s.interior&&s.stars===2,'exited under two stars');
  await d.event('two-star escape began');
  const getawaySave=await d.saveMid();
  assert.equal(getawaySave.phase,'escape','continued the outdoor escape before mounting');
  assert.equal(getawaySave.vehicle,'','restored the on-foot checkpoint near the Wagon');
  await d.foot(430.5,-644,{r:3.4});const mounted=await d.mount('Wagon');
  assert.equal(mounted.stars,2,'mounted the getaway Wagon under pursuit');
  await d.event('Wagon mounted under two stars');
  const escape={limit:23,stop:false,watchEscape:true};
  await d.ride(heistRoutes.escape,escape);
  const loop=heistRoutes.loop;
  for(let lap=0;lap<3&&(await d.state()).stars;lap++){
    await d.ride(loop,escape);await d.event('drove behind cover');
  }
  const s=await d.event('vehicle escape cleared');
  assert.equal(s.stars,0,'police lost before receiver');
  assert.equal(d.escapedInCar?.vehicle,'Wagon','lost the wanted level while moving in the Wagon');
  assert.ok(d.escapedInCar.odometer>30,'escape involved driving');
  await d.wait(s=>s.objective.includes('Museum Way'),'museum return guidance appeared after pursuit cleared');
  const receiver=heistRoutes.receiver;
  const interrupted=await d.ride(receiver,{limit:13,allowResult:true,cautious:true,haltForWanted:true});
  let receiverMode='Wagon';
  if(typeof interrupted==='number'){
    await d.event('a new road incident interrupted the receiver drive');
    await d.leave();receiverMode='on foot after driving escape';
    const footRoute=receiver.slice(interrupted);
    for(const [x,z] of footRoute){
      try{await d.foot(x,z,{r:2})}catch(e){if((await d.state()).modal==='result')break;throw e}
    }
  }
  return {saved,getawaySave,failed,escape:{mountedStars:mounted.stars,...d.escapedInCar},receiverMode,result:await d.result('After the Closing Bell complete',s,920,/gallery courier signed for the print/)};
}

// Keep software replays on the game's real loop with stable frame timestamps.
// Between steering segments, the driver advances frames before sampling state
// so browser automation delays do not change traffic, patrol, or save timing.
function installContractControls(accelerated){
  window.__contractKeys=(initialKeys=[])=>{
    let held=new Set(initialKeys);
    const send=(code,type)=>document.body.dispatchEvent(new KeyboardEvent(type,{code,bubbles:true}));
    return wanted=>{
      for(const code of held)if(!wanted.includes(code))send(code,'keyup');
      for(const code of wanted)if(!held.has(code))send(code,'keydown');
      held=new Set(wanted);
    };
  };
  if(!accelerated)return;

  const callbacks=new Map();
  const channel=new MessageChannel();
  const steps=[];
  let sequence=0,scheduled=false,timestamp=performance.now(),fast=false;
  const schedule=()=>{
    if(scheduled||(!fast&&!steps.length)||!callbacks.size)return;
    scheduled=true;
    channel.port2.postMessage(null);
  };
  window.__replayClock={
    get fast(){return fast;},
    set fast(value){fast=value;schedule();},
    step(count){
      return new Promise(resolve=>{
        steps.push({count,resolve});
        schedule();
      });
    },
  };
  channel.port1.onmessage=()=>{
    scheduled=false;
    timestamp+=1000/60;
    const pending=[...callbacks.values()];
    callbacks.clear();
    for(const callback of pending)callback(timestamp);
    if(steps.length&&--steps[0].count===0)steps.shift().resolve();
    schedule();
  };
  window.requestAnimationFrame=callback=>{
    const id=++sequence;
    callbacks.set(id,callback);
    schedule();
    return id;
  };
  window.cancelAnimationFrame=id=>callbacks.delete(id);
}

const jobs={delivery,race,heist},summary={mode,presentation:replayMode?'simulation-only':'rendered',contracts:{}};
const browser=await launch(mode);
try {
  for(const job of selected){
    assert.ok(job in jobs,`Unknown contract: ${job}`);
    const page=await browser.newPage({viewport:{width:replayMode?960:1920,height:replayMode?540:1080},deviceScaleFactor:1});
    page.setDefaultTimeout(120000);
    await page.addInitScript(installContractControls,replayMode);
    if(forcedPreset)await page.addInitScript(()=>{
      // As tools/capture-realism/session.mjs: no pointer lock (headless mouse floods), and
      // SwiftShader reported under another name so the game does not pin Low.
      Element.prototype.requestPointerLock=function(){return Promise.resolve()};
      const original=WebGL2RenderingContext.prototype.getParameter;
      WebGL2RenderingContext.prototype.getParameter=function(parameter){
        const value=original.call(this,parameter);
        return parameter===0x9246&&/SwiftShader/i.test(String(value))?'Full-effects test classification':value;
      };
    });
    const observer=observe(page),driver=new Driver(page,job),report={};
    try{
      await page.goto(entry,{waitUntil:'networkidle'});
      await page.getByRole('button',{name:replayMode?'Start new game':'Explore in free roam'}).click();
      assert.equal(await page.evaluate(()=>typeof window.__game.travel),'undefined','playthrough cannot use staging hooks');
      await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{polling:50});
      report.adapter=await adapter(page);
      Object.assign(report,await jobs[job](driver));
      if(!replayMode)await page.screenshot({path:resolve(out,`contract-${job}-complete.png`)});
      observer.assertClean();
    } catch(e){
      process.exitCode=1;report.failure=String(e);report.finalState=await driver.state().catch(()=>null);
      console.error(e);
      if(!replayMode)await page.screenshot({path:resolve(out,`contract-${job}-failure.png`),timeout:5000}).catch(()=>{});
    } finally {
      report.events=driver.log;report.errors=observer.errors;report.externalRequests=observer.externalRequests;
      summary.contracts[job]=report;await writeFile(resolve(out,`contract-${job}.json`),JSON.stringify(report,null,2));await page.close();
    }
  }
}finally{
  await writeFile(resolve(out,'playthroughs.json'),JSON.stringify(summary,null,2));await browser.close();
}
