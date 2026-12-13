// Round seven 8a: the heist receiver drive, reproducible without a browser. The contract bot's
// steering law (tools/contract-bot.mjs, the same code the browser playthrough runs) drives a
// Wagon with the real RemasterVehiclePhysics against the real city solids, traffic and street
// people (the bench world, tools/bench/world.mjs), on the software and the GPU city builds, from
// 8 jittered starts each (position, heading and the signal clock). Every drive must arrive
// inside the final radius with no stall (throttle held with the car stopped) longer than 2.5 s,
// no recovery reversal, and no pedestrian struck.
//
// It drives the receiver route from J Street at (173,27) to the gallery corner, where the browser
// run flaked: there the route keeps to the left to stop at the north kerb, and a car coming the
// other way stops nose to nose with the Wagon (with the round-six bot, a standoff until the
// no-progress cap in jitter 0). The browser flake's other cause, a walker stepping off the kerb
// into the Wagon, does not come up in these 16 drives; the walkers' kerb wait (peds.ts) is
// covered by street-pedestrians.test.mjs. Dry pavement, 16:09.
// Opt-in, not yet passing in Node (round seven): HEIST_WET=0.5 or 1 (wet pavement: the Wagon runs
// wide into the north kerb and stops for walkers on the pavement there), and HEIST_FULL=1 (the
// whole receiver route from the loop's end; the Wagon queues behind a traffic car that never
// moves off). HEIST_LOG=1 prints one line per drive.
import test from 'node:test';
import assert from 'node:assert/strict';
import {heistRoutes,routeStarts} from './contract-routes.mjs';
import {createRide,trafficAround,drivingFromKeys} from './contract-bot.mjs';
import {buildWorld} from './bench/world.mjs';
import {prepare,frameState,tick,ride,foot,Timers,bindTimers} from './bench/frame.mjs';
import {seedRandom} from './bench/stubs.mjs';

const STEP=1/60;
const full=process.env.HEIST_FULL==='1';
const receiver=heistRoutes.receiver;
const from=full?-1:receiver.findIndex(([x,z])=>x===173&&z===27);
const points=receiver.slice(from+1);
const [startX,startZ]=full?routeStarts['heist.receiver']:receiver[from];
// The ride as playthrough.mjs drives it: limit 13, cautious, stopping at the end.
const options={points,limit:13,stop:true,cautious:true,caps:{legSeconds:180,noProgressSeconds:18.5,recoveries:3}};
const final=points[points.length-1];

/** Eight starts: up to 1.2 m across and 3 m along the lane, 0.1 rad of heading, and the clock. */
const jitters=Array.from({length:8},(_,j)=>({
  side:[0,.8,-.8,1.2,-1.2,.4,-.4,0][j],back:[0,1.5,-1.5,3,0,-3,2,-2][j],yaw:[0,.06,-.06,.1,-.1,.03,-.03,0][j],clock:j*2.35,
}));

function drive(w,f,jitter){
  seedRandom(0x6b7a);
  const head=Math.atan2(points[0][0]-startX,points[0][1]-startZ);
  const sx=Math.sin(head),sz=Math.cos(head);
  const x=startX-sx*jitter.back+sz*jitter.side,z=startZ-sz*jitter.back-sx*jitter.side,yaw=head+jitter.yaw;
  // Each drive starts from the same world state: no pursuit, a dry 16:09 afternoon (the weather
  // clock and its showers would otherwise carry over from the drive before).
  w.wanted.set(0);w.state.regionalPursuit=false;w.detourCar.active=false;
  w.weather.hour=16.15;f.wet=+(process.env.HEIST_WET??0);f.crashes=0;
  f.input.set([]);Object.assign(f.input.driving,{throttle:0,brake:0,steer:0,handbrake:false});
  foot(w,f,x,z,yaw);
  f.t=jitter.clock;
  w.traffic.reset(x,z);w.peds.reset(x,z);
  const v=w.raceCar.place('Wagon',x,z,yaw);
  v.bodyHeight=w.city.walkableHeight(x,z);
  ride(w,f,v);
  const bot=createRide(options),T=new Timers();bindTimers(T);
  const car=w.state.car;
  let held=[],stall=0,longestStall=0,still=0,longestStill=0,hits=0,closest=Infinity,frames=0,result=null;
  const stunned=new Set(w.peds.list.filter(p=>p.stun>0));
  while(!result&&frames<(full?60*400:60*120)){
    const s={mission:{time:f.t},screen:'playing',modal:'',x:w.player.x,z:w.player.z,yaw:w.player.yaw,speed:car.speed,
      vehicle:car.kind,damage:car.damage,stars:w.wanted.stars,odometer:car.odometer};
    const out=bot.step(s,()=>trafficAround(w.traffic.cars,w.peds.list,w.player,car));
    if(out.fail||out.done){result=out;break}
    if(out.keys)held=out.keys;
    Object.assign(f.input.driving,drivingFromKeys(held));
    T.active=false;tick(w,f,T,STEP);frames++;
    const stopped=Math.abs(car.speed)<.4;
    stall=stopped&&held.includes('KeyW')?stall+STEP:0;longestStall=Math.max(longestStall,stall);
    still=stopped?still+STEP:0;longestStill=Math.max(longestStill,still);
    for(const p of w.peds.list){
      if(!p.active)continue;
      if(p.stun>0&&!stunned.has(p)){stunned.add(p);hits++}
      else if(p.stun<=0)stunned.delete(p);
      const dx=p.x-car.x,dz=p.z-car.z,c=Math.cos(car.yaw),n=Math.sin(car.yaw);
      // Clearance from the Wagon's body box (half width car.radius, half length 2.17 m).
      const lx=Math.abs(dx*c-dz*n)-car.radius,lz=Math.abs(dx*n+dz*c)-2.17;
      closest=Math.min(closest,Math.hypot(Math.max(0,lx),Math.max(0,lz)));
    }
  }
  const d=Math.hypot(car.x-final[0],car.z-final[1]);
  return {result:result??{fail:`frame cap after ${frames} frames`},seconds:frames/60,distance:d,speed:car.speed,
    longestStall,longestStill,hits,closest,recoveries:bot.recoveries,crashes:f.crashes??0,stars:w.wanted.stars,
    waypoint:bot.waypoint,x:car.x,z:car.z};
}

for(const preset of ['low-software','low']){
  test(`the heist receiver drive arrives from 8 jittered starts (${preset==='low-software'?'software':'GPU'} city)`,{timeout:full?900_000:300_000},async()=>{
    const w=await buildWorld(preset,{realismModules:false});
    prepare(w);
    // game.ts streetPedMovement, with the walkers' kerb look-out (traffic.cars, the player's car among them).
    w.streetPedMovement.vehicles=w.traffic.cars;
    const f=frameState(w);
    const rows=[];
    for(const [j,jitter] of jitters.entries()){
      const r=drive(w,f,jitter);rows.push(r);
      const line=`${preset} jitter ${j}: ${r.result.fail?'FAIL '+r.result.fail.slice(0,160):'arrived'} in ${r.seconds.toFixed(1)} s, `+
        `${r.distance.toFixed(2)} m from the end, stall ${r.longestStall.toFixed(2)} s, standing ${r.longestStill.toFixed(2)} s, `+
        `pedestrian clearance ${r.closest.toFixed(2)} m, hits ${r.hits}, crashes ${r.crashes}`;
      if(process.env.HEIST_LOG)console.log(line);
      assert.ok(r.result.done,line);
      assert.ok(r.distance<final[2],line);
      assert.ok(r.longestStall<=2.5,line);
      assert.equal(r.recoveries,0,line);
      assert.equal(r.hits,0,line);
    }
  });
}
