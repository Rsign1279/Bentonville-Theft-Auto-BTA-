// Round seven, plan step 3c: what Rapier simulates. Driving, the only dynamic body is the
// player's car and the traffic around it is kinematic proxies within the 80 m box of the
// car (remasterVehiclePhysics.syncTraffic). On foot there is no dynamic body at all and the
// physics world is not stepped. Runs the bench paths on the headless Low world.
import test from 'node:test';
import assert from 'node:assert/strict';
import {buildWorld} from './bench/world.mjs';
import {frameState,prepare,benchPaths,runPath} from './bench/run.mjs';

const BOX=80,SLACK=6; // a proxy follows its car one physics tick late; a respawn jump is at most 6 m

function census(w){
  const out={dynamic:0,kinematic:0,fixed:0,far:0};
  const car=w.state.car,proxies=w.physics.trafficBodies;
  const owner=new Map([...proxies].map(([vehicle,entry])=>[entry.body.handle,vehicle]));
  w.physics.world.forEachRigidBody(b=>{
    if(b.isDynamic())out.dynamic++;
    else if(b.isKinematic()){
      out.kinematic++;
      const v=owner.get(b.handle);
      assert.ok(v,'every kinematic body is a traffic proxy');
      if(car){
        const t=b.translation();
        assert.notEqual(v,car,'the mounted car has no proxy');
        if(Math.max(Math.abs(t.x-car.x),Math.abs(t.z-car.z))>BOX+SLACK)out.far++;
      }
    }else out.fixed++;
  });
  return out;
}

test('Low: one dynamic body (the player\'s car) while driving, none on foot; traffic proxies only near the car',async()=>{
  const w=await buildWorld('low');
  prepare(w);
  const f=frameState(w);
  const world=w.physics.world,step=world.step.bind(world);
  let steps=0;world.step=(...a)=>{steps++;return step(...a)};
  const seen={};
  for(const path of benchPaths().filter(p=>['drive-straight','turn-square','heist-wagon','pursuit-6','struck-rest'].includes(p.name))){
    steps=0;
    runPath(w,f,path,{steps:150,warm:0});
    const riding=!!w.state.car,c=census(w);
    seen[path.name]={riding,...c,steps};
    if(riding){
      assert.equal(c.dynamic,1,`${path.name}: dynamic bodies while driving`);
      assert.equal(c.far,0,`${path.name}: proxies outside the ${BOX} m box`);
      assert.ok(c.kinematic>0&&c.kinematic<=w.physics.trafficBodies.size,`${path.name}: ${c.kinematic} proxies`);
      assert.ok(steps>0,`${path.name}: the world steps while driving`);
    }else{
      assert.equal(c.dynamic,0,`${path.name}: no dynamic body on foot`);
      // Proxies left from the last drive stay where they were, inert: nothing steps them.
      assert.equal(steps,0,`${path.name}: the physics world is not stepped on foot`);
    }
  }
  assert.deepEqual(Object.values(seen).map(s=>s.riding),[true,false,true,true,false],JSON.stringify(seen));
});
