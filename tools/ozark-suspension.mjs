import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {build} from 'esbuild';

const root=path.resolve(import.meta.dirname,'..');
const bundle=await build({stdin:{contents:`export {RemasterVehiclePhysics,remasterKinds} from './src/entities/remasterVehiclePhysics';
  export {Models} from './src/entities/models';
  export {Vehicle} from './src/entities/vehicle';
  export {Scene} from 'three';`,resolveDir:root,loader:'ts'},
  bundle:true,platform:'node',format:'esm',write:false});
const {RemasterVehiclePhysics,remasterKinds,Models,Vehicle,Scene}=await import('data:text/javascript;base64,'+Buffer.from(bundle.outputFiles[0].text).toString('base64'));

class FixtureCar{
  x=0;z=0;yaw=0;vx=0;vz=0;speed=0;steer=0;roll=0;odometer=0;damage=0;impact=0;active=false;occupied=false;police=false;cooldown=0;
  kind='Courier';color=0xe8aa50;traffic=false;
  constructor(id=0){this.id=id}
  crash(intensity){if(intensity>3&&this.cooldown<=0){this.damage=Math.min(100,this.damage+(intensity-2)*1.65);this.impact=intensity;this.cooldown=.8}}
}
const idle={throttle:0,brake:0,steer:0,handbrake:false};
const run=(rig,car,frames,input,wet=0)=>{let last=null;for(let i=0;i<frames;i++)last=rig.step(1/60,{...idle,...input},wet);return last};
const lateralOf=(car)=>car.vx*Math.cos(car.yaw)-car.vz*Math.sin(car.yaw);
const rows=[];

{
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  assert.deepEqual([...remasterKinds],['Courier','Wagon','Sprint','GT','Patrol']);
  const bike=new FixtureCar();bike.kind='Bike';
  assert.equal(rig.mount(bike),false,'Bike must keep legacy physics');
  assert.equal(rig.mounted,false);
  rig.dispose();
  rows.push({gate:'kinds',result:'five remastered cars, Bike refused'});
}

{
  const saved=new FixtureCar();
  Object.assign(saved,{kind:'GT',x:31.5,z:-8.25,yaw:1.23,damage:42,odometer:1207.5,color:0x123456});
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  assert.equal(rig.mount(saved),true);
  assert.ok(Math.abs(saved.x-31.5)<1e-6&&Math.abs(saved.z+8.25)<1e-6&&Math.abs(saved.yaw-1.23)<1e-6,'mount must keep the saved pose');
  assert.deepEqual({damage:saved.damage,odometer:saved.odometer,kind:saved.kind,color:saved.color},{damage:42,odometer:1207.5,kind:'GT',color:0x123456},'mount must not reset save fields');
  run(rig,saved,120,{});
  assert.equal(saved.damage,42);assert.equal(saved.kind,'GT');assert.equal(saved.color,0x123456);
  assert.ok(Math.abs(saved.x-31.5)<.2&&Math.abs(saved.z+8.25)<.2,'mount must hold saved position');
  assert.ok(saved.odometer>=1207.5&&saved.odometer<1210,'odometer continues from the save');
  rig.dispose();
  rows.push({gate:'save',result:'kind, colour, damage, odometer and pose preserved'});
}

{
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]}),peaks={};
  for(const kind of remasterKinds){
    const car=new FixtureCar();car.kind=kind;
    assert.equal(rig.mount(car),true,`${kind} refused`);
    run(rig,car,60,{});
    assert.equal(rig.grounded,4,`${kind} rests on ${rig.grounded} wheels`);
    let peak=0;
    for(let i=0;i<300;i++){rig.step(1/60,{...idle,throttle:1});peak=Math.max(peak,car.speed);assert.ok(rig.grounded>=3,`${kind} left the ground mid-run`)}
    assert.ok(peak>15,`${kind} only reached ${peak.toFixed(1)} m/s`);
    peaks[kind]=peak;rig.detach();
  }
  assert.ok(peaks.GT>peaks.Wagon+5,`GT ${peaks.GT.toFixed(1)} vs Wagon ${peaks.Wagon.toFixed(1)}`);
  assert.ok(peaks.Sprint>peaks.Courier+3,`Sprint ${peaks.Sprint.toFixed(1)} vs Courier ${peaks.Courier.toFixed(1)}`);
  rows.push({gate:'fleet',result:Object.entries(peaks).map(([k,v])=>`${k} ${v.toFixed(1)}`).join(', ')+' m/s in 5 s'});
  rig.dispose();
}
{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,60,{});
  const z0=car.z,o0=car.odometer;let peak=0;
  for(let i=0;i<420;i++){rig.step(1/60,{...idle,throttle:1});peak=Math.max(peak,car.speed)}
  assert.ok(peak>16,`Courier never accelerated: ${peak.toFixed(2)}`);
  assert.ok(car.z-z0>60,`Courier travelled ${(car.z-z0).toFixed(1)} m`);
  assert.ok(Math.abs(car.x)<2,'straight run drifted sideways');
  assert.ok(car.odometer-o0>60,'odometer did not follow the drive');
  assert.ok(Math.abs(car.speed-(car.vx*Math.sin(car.yaw)+car.vz*Math.cos(car.yaw)))<.02,'speed must stay the signed forward component');
  rows.push({gate:'courier',result:`peak ${peak.toFixed(2)} m/s, ${(car.z-z0).toFixed(1)} m in 7 s`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,60,{});
  run(rig,car,1800,{throttle:1});
  assert.ok(car.speed<33,`Courier topped ${car.speed.toFixed(2)} m/s above its 31 m/s limit`);
  assert.ok(car.speed>27,'Courier did not approach its limit');
  rows.push({gate:'topspeed',result:`${car.speed.toFixed(2)} m/s against a 31 m/s limit`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,60,{});
  while(car.speed<20)rig.step(1/60,{...idle,throttle:1});
  const z0=car.z;let frames=0;
  while(car.speed>.3&&frames<360){rig.step(1/60,{...idle,brake:1});frames++}
  const distance=Math.abs(car.z-z0);
  assert.ok(car.speed<.6,`braking left ${car.speed.toFixed(2)} m/s`);
  assert.ok(distance<45,`braking distance ${distance.toFixed(1)} m`);
  rows.push({gate:'brake',result:`${distance.toFixed(1)} m from ${(20*2.23694).toFixed(0)} mph in ${(frames/60).toFixed(2)} s`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,60,{});
  run(rig,car,240,{brake:1});
  assert.ok(car.speed<-1.5,`reverse never engaged: ${car.speed.toFixed(2)}`);
  run(rig,car,900,{brake:1});
  assert.ok(car.speed<=-6.4&&car.speed>=-7.6,`reverse cap ${car.speed.toFixed(2)}`);
  rows.push({gate:'reverse',result:`${car.speed.toFixed(2)} m/s capped at -7`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,60,{});
  run(rig,car,180,{throttle:1});
  const yaw0=car.yaw;let slip=0;
  for(let i=0;i<100;i++){rig.step(1/60,{...idle,steer:.9,handbrake:true});slip=Math.max(slip,Math.abs(lateralOf(car)))}
  assert.ok(Math.abs(car.yaw-yaw0)>.4,`handbrake yaw ${Math.abs(car.yaw-yaw0).toFixed(2)} rad`);
  assert.ok(slip>1,`handbrake slip ${slip.toFixed(2)} m/s`);
  assert.ok(Math.abs(car.speed)>.8,'handbrake stopped the car outright');
  rows.push({gate:'handbrake',result:`${Math.abs(car.yaw-yaw0).toFixed(2)} rad yaw, ${slip.toFixed(2)} m/s lateral slip`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[{x:0,z:20,w:12,d:2}]});
  rig.mount(car);run(rig,car,60,{});
  let hit=null,peak=0;
  for(let i=0;i<360;i++){const r=rig.step(1/60,{...idle,throttle:1});peak=Math.max(peak,car.speed);if(r.impact)hit=hit??{...r.impact,frame:i,z:car.z}}
  assert.ok(hit&&hit.kind==='wall',`no wall impact: ${JSON.stringify(hit)}`);
  assert.ok(hit.velocityChange>3,`wall impact ${hit.velocityChange.toFixed(2)}`);
  assert.ok(car.z<18.2,`chassis reached z=${car.z.toFixed(2)} through the wall face at 19`);
  assert.ok(car.damage>0,'wall impact did not damage the car');
  assert.ok(peak>10,`vehicle only reached ${peak.toFixed(1)} m/s before the wall`);
  rows.push({gate:'wall',result:`${hit.velocityChange.toFixed(1)} m/s change, chassis held at z=${car.z.toFixed(2)}, damage ${car.damage.toFixed(0)}`});
  rig.dispose();
}

{
  const car=new FixtureCar(),traffic=new FixtureCar(1);
  Object.assign(traffic,{x:0,z:14,kind:'Wagon',active:true,traffic:true,speed:10});
  const rig=await RemasterVehiclePhysics.boot({obstacles:[],traffic:[traffic]});
  rig.mount(car);run(rig,car,60,{});
  let hit=null;
  for(let i=0;i<300;i++){const r=rig.step(1/60,{...idle,throttle:1});if(r.impact&&r.impact.kind==='traffic')hit=hit??{...r.impact,trafficSpeed:traffic.speed,z:car.z}}
  assert.ok(hit,`no traffic impact: ${JSON.stringify(hit)}`);
  assert.equal(hit.other,traffic,'impact must identify the traffic car');
  assert.ok(hit.trafficSpeed<6.3,`traffic speed ${hit.trafficSpeed.toFixed(2)} was not reduced`);
  assert.ok(car.z<10.5,`player passed through solid traffic to z=${car.z.toFixed(2)}`);
  assert.equal(car.kind,'Courier');
  assert.ok(Math.abs(car.speed-(car.vx*Math.sin(car.yaw)+car.vz*Math.cos(car.yaw)))<.05,'speed stays mission-readable');
  rows.push({gate:'traffic',result:`solid at z=${car.z.toFixed(2)}, traffic slowed ${hit.trafficSpeed.toFixed(1)} m/s, kind and speed intact`});
  rig.dispose();
}

{
  const car=new FixtureCar();
  const rig=await RemasterVehiclePhysics.boot({obstacles:[]});
  rig.mount(car);run(rig,car,30,{});
  rig.detach();
  assert.equal(rig.mounted,false);
  assert.equal(rig.mount(car),true,'remount after detach');
  run(rig,car,30,{});
  rig.dispose();
  rows.push({gate:'lifecycle',result:'mount, detach and remount keep the same vehicle object'});
}

{
  const outcomes = [];
  for (const hz of [30, 60, 120]) {
    const rig = await RemasterVehiclePhysics.boot({
      obstacles: [{x: 0, z: 45, w: 24, d: 1}],
      raisedSurfaces: [{x: 0, z: 10, width: 8, length: 9, height: .13, bevel: .52}],
    });
    const car = new FixtureCar();
    rig.mount(car);
    let maxImpact = 0;
    for (let i = 0; i < hz * 6; i++) {
      const elapsed = i / hz;
      const steer = elapsed < 3 ? 0 : elapsed < 4 ? .12 : -.04;
      const hit = rig.step(1 / hz, {...idle, throttle: .83, steer}, .4);
      maxImpact = Math.max(maxImpact, hit.wall);
    }
    outcomes.push({x: car.x, z: car.z, yaw: car.yaw, speed: car.speed, damage: car.damage, maxImpact});
    rig.dispose();
  }
  assert.deepEqual(outcomes[0], outcomes[1], '30 Hz and 60 Hz must integrate the same number of ticks');
  assert.deepEqual(outcomes[2], outcomes[1], '120 Hz and 60 Hz must integrate the same number of ticks');
  assert.ok(outcomes[0].damage > 0 && outcomes[0].maxImpact > 3, 'the test course must exercise damage and impact telemetry');
  rows.push({gate: 'fixed step', result: `identical at 30/60/120 Hz across pavers, steering and a ${outcomes[0].maxImpact.toFixed(1)} m/s wall impact`});
}

{
  const results = [];
  for (const wet of [0, 1]) {
    const rig = await RemasterVehiclePhysics.boot({obstacles: []});
    const car = new FixtureCar();
    rig.mount(car);
    run(rig, car, 60, {});
    let frames = 0, lift = 0, dive = 0;
    while (car.speed < 20 && frames++ < 540) {
      rig.step(1 / 60, {...idle, throttle: 1}, wet);
      lift = Math.min(lift, car.pitch);
    }
    assert.ok(car.speed >= 20, 'both surfaces can reach the brake test speed');
    const start = car.z;
    frames = 0;
    while (car.speed > .3 && frames++ < 300) {
      rig.step(1 / 60, {...idle, brake: 1}, wet);
      dive = Math.max(dive, car.pitch);
    }
    assert.ok(car.speed <= .3, 'both surfaces can stop the car');
    assert.ok(lift < -.006 && dive > .006, 'the chassis must pitch from load transfer in both directions');
    results.push({distance: car.z - start, frames});
    rig.dispose();
  }
  const [dry, wet] = results;
  assert.ok(wet.distance > dry.distance + 1.5 && wet.frames > dry.frames, 'wet tires have a longer stopping distance');
  rows.push({gate: 'load and grip', result: `nose lift and dive; 45 mph stopping distance ${dry.distance.toFixed(1)} m dry, ${wet.distance.toFixed(1)} m wet`});
}

{
  const rig = await RemasterVehiclePhysics.boot({obstacles: [], raisedSurfaces: [
    {x: 0, z: 10, width: 8, length: 9, height: .13, bevel: .52}
  ]});
  const car = new FixtureCar();
  rig.mount(car);
  let lifted = 0, left = 0, minContacts = 4;
  for (let i = 0; i < 400; i++) {
    rig.step(1 / 60, {...idle, throttle: .38});
    if (car.z > 8 && car.z < 12) lifted = Math.max(lifted, car.bodyHeight);
    if (car.z > 20) left = Math.max(left, Math.abs(car.bodyHeight));
    if (i > 10) minContacts = Math.min(minContacts, rig.grounded);
  }
  assert.ok(car.z > 25 && lifted >= .10 && lifted <= .19, 'tires follow a beveled 13 cm rise');
  assert.ok(left < .035 && minContacts >= 2, 'the suspension settles again after returning to the road');
  assert.equal(car.damage, 0, 'the paved rise does not act as a wall');
  rig.place(0, 10, 0);
  assert.ok(Math.abs(car.bodyHeight - .13) < .001, 'restoring a pose on a paver starts at its surface height');
  run(rig, car, 60, {});
  assert.ok(Math.abs(car.bodyHeight - .13) < .009 && Math.abs(car.z - 10) < .001 && rig.grounded === 4,
    'the restored paver pose stays settled');
  rig.dispose();
  rows.push({gate: 'raised pavers', result: `13 cm rise drove ${(lifted * 100).toFixed(1)} cm of heave; ${minContacts} or more wheels on the ground`});
}

{
  const scene = new Scene(), models = new Models(scene);
  for (const kind of remasterKinds) {
    models.begin();
    for (let i = 0; i < 25; i++) {
      const car = new Vehicle(i).place(kind, i * 3, 0, 0);
      car.occupied = i === 0;
      car.draw(models, 0, car.occupied);
    }
    models.finish();
    for (const {geometry} of scene.children) {
      assert.ok(geometry.instanceCount <= geometry.getAttribute('actorTransform0').count);
      assert.ok(geometry.instanceCount <= geometry.getAttribute('instanceColor').count);
    }
  }
  rows.push({gate: 'fleet render', result: 'all 25 vehicle slots and the cockpit fit every instanced geometry batch'});
}

{
  const bike = new Vehicle(0).place('Bike', 0, 0, 0);
  bike.damage = 100;
  for (let i = 0; i < 120; i++) bike.drive(1 / 60, {driving: {...idle, throttle: 1}}, 0);
  assert.equal(bike.odometer, 0, 'a wrecked bike cannot propel itself');
  bike.vz = 5;
  for (let i = 0; i < 120; i++) bike.drive(1 / 60, {driving: {...idle, brake: 1}}, 0);
  assert.equal(Math.abs(bike.speed), 0, 'the brakes still work while coasting on a wrecked bike');
  rows.push({gate: 'bike stall', result: 'a wrecked bike cannot propel itself and keeps braking ability'});
}

{
  const car = new Vehicle(0).place('Courier', 0, 0, 0);
  car.occupied = true;
  const motion = {
    lastTravel: -.04, travel: .02, lastAngle: .10, angle: .22, lastSpin: Math.PI * 2 - .08, spin: .12,
  };
  Object.assign(car.wheelMotion[0], motion);
  Object.assign(car.wheelMotion[1], motion);
  const samples = new Map();
  const model = {
    at() {},
    segment() {},
    part(type, x, y, z, width, _height, _depth, _color, spin, angle) {
      if (type === 'roadWheel' && z > 0 && width === .248) samples.set(Math.sign(x), {y, spin, angle});
    },
  };
  car.draw(model, 0, false, {x: 0, z: 0, yaw: 0, bodyHeight: 0, pitch: 0, roll: 0, alpha: .5});
  for (const side of [-1, 1]) {
    const sample = samples.get(side);
    const outward = side < 0 ? Math.PI : 0;
    assert.ok(sample && Math.abs(sample.y - .36) < 1e-6 && Math.abs(sample.angle - outward - .16) < 1e-6,
      'each outward-facing wheel uses half-step suspension travel and steer');
    assert.ok(Math.abs(side * Math.sin(sample.spin) - Math.sin(.02)) < 1e-6,
      'interpolated spin takes the short path around the wrap on both sides');
  }
  rows.push({gate: 'wheel interpolation', result: 'half-step steering, spring travel and wrapped wheel rotation'});
}

const out=path.join(root,'artifacts/ozark-suspension.json');
fs.mkdirSync(path.dirname(out),{recursive:true});
fs.writeFileSync(out,JSON.stringify({fixture:'isolated Rapier world; flat ground, one wall box, one kinematic traffic car. No Ozark save or scene touched.',rapier:'0.19.3',rows},null,2));
console.table(rows);
console.log(`PASS ${rows.length} suspension gates · ${out}`);
