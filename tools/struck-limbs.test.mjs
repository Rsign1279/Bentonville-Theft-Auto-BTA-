// Round seven, plan step 6: loose limbs on Low's struck person (src/entities/struckLimbs.ts).
// The limbs only read the StruckBody, so its path, stun and stand-up spot must equal the
// round-six body exactly; the limbs stay inside their joint ranges and above the ground,
// come to rest, fade out over the get-up and add no parts to the drawn person.
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export * as T from 'three';
  export {Ped} from './src/entities/ped';
  export {StruckBody,impactStrength,GET_UP_SECONDS} from './src/systems/impactCues';
  export {StruckLimbs,LIMBS,LIMB_COUNT,LIMB_RATE,LIMB_RECOVERY,limbIndex,ARM,LEG,HEAD,WAIST} from './src/entities/struckLimbs';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {T,Ped,StruckBody,impactStrength,StruckLimbs,LIMBS,LIMB_COUNT,LIMB_RATE,LIMB_RECOVERY,limbIndex,WAIST}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

const hash=text=>{let h=0x811c9dc5;for(let i=0;i<text.length;i++){h^=text.charCodeAt(i);h=Math.imul(h,0x01000193)}return (h>>>0).toString(16).padStart(8,'0')};
// A kerb 0.15 m high beyond x > 3 and a wall at z = 9, so ground steps and wall contacts are covered.
const kerb=(x,z)=>x>3?.15:0;
const world={ground:kerb,move:(x,y,z,toX,toZ)=>({x:toX,z:Math.min(toZ,9)})};
const person=variant=>({x:0,y:0,z:0,yaw:0,variant,stun:0,streetFall:0,pace:0,stride:0,crouch:false,impact:undefined,active:true});
const COM=.98;

/**
 * One strike, stepped at 60 Hz as Peds does (stun counts down, then advance): the car brakes
 * at 9 m/s² after 0.4 s. every(frame) sees the body after each step.
 */
function strike(hit,{ped=person(hit.variant),frames=600,every}={}){
  const car={kind:hit.kind,x:-hit.offset,z:-2.3,yaw:0,vx:0,vz:hit.speed,speed:hit.speed,bodyHeight:0,active:true,occupied:true};
  const strength=impactStrength(hit.speed);
  const body=new StruckBody(ped,car,world,{x:0,y:.5,z:0,vx:0,vz:hit.speed,strength});
  ped.impact=body;ped.stun=3+1.4*strength;
  let text='',steps=0;
  for(let f=0;f<frames;f++){
    const t=(f+1)/60;
    if(t>.4)car.vz=Math.max(0,car.vz-9/60);car.z+=car.vz/60;
    if(body.phase!=='done'){
      ped.stun-=1/60;body.advance(ped,1/60);steps++;
      text+=[body.x,body.y,body.z,body.qx,body.qy,body.qz,body.qw,ped.x,ped.y,ped.z,ped.yaw,body.lift,body.roll,body.pitch,body.spin,ped.pace,ped.stride]
        .map(v=>v.toFixed(9)).join(',')+body.phase+';';
    }
    every?.(f,body,ped);
  }
  return {body,ped,steps,hash:hash(text)};
}

// Recorded on the round-seven P0 commit (0ff5a4a), before the limbs existed: the frame count
// to the end of the stun, a hash of the body's state, the person's pose numbers and phase on
// every step, and where the person stood up.
const fixed=[
  {hit:{name:'courier-6',kind:'Courier',speed:6,offset:0,variant:1},
    steps:193,hash:'f1df199c',end:{x:1.240996,z:5.202576,yaw:1.718328},travel:5.348539},
  {hit:{name:'courier-12-offset',kind:'Courier',speed:12,offset:.45,variant:4},
    steps:220,hash:'d4e33408',end:{x:1.430531,z:8.461181,yaw:-2.96891},travel:8.581259},
  {hit:{name:'wagon-16',kind:'Wagon',speed:16,offset:-.3,variant:6},
    steps:239,hash:'02148207',end:{x:-0.540641,z:6.461513,yaw:-0.221612},travel:6.484091},
];
const more=[
  {name:'bike-9',kind:'Bike',speed:9,offset:.2,variant:2},
  {name:'sprint-20',kind:'Sprint',speed:20,offset:.6,variant:5},
  {name:'patrol-4',kind:'Patrol',speed:4,offset:-.7,variant:3},
  {name:'gt-14',kind:'GT',speed:14,offset:-.1,variant:0},
];
const hits=[...fixed.map(f=>f.hit),...more];

test('the struck body is untouched: same path, stun length and stand-up spot as before the limbs',()=>{
  for(const f of fixed){
    const {body,ped,steps,hash}=strike(f.hit);
    assert.equal(steps,f.steps,`${f.hit.name}: stun steps`);
    assert.equal(hash,f.hash,`${f.hit.name}: body path and pose numbers`);
    assert.deepEqual({x:+ped.x.toFixed(6),z:+ped.z.toFixed(6),yaw:+ped.yaw.toFixed(6)},f.end,`${f.hit.name}: stand-up spot`);
    assert.equal(+body.travel.toFixed(6),f.travel);
    assert.ok(body.limbs instanceof StruckLimbs);
  }
});

const inside=(v,[lo,hi])=>v>=lo-1e-9&&v<=hi+1e-9;

test('over 600 steps the limbs stay finite, inside their joint ranges and swing rates',()=>{
  for(const hit of hits){
    let moved=0;
    strike(hit,{every:(f,body)=>{
      const L=body.limbs;
      assert.ok(L.weight>=0&&L.weight<=1);
      for(let i=0;i<LIMB_COUNT;i++){
        const spec=LIMBS[i],where=`${hit.name} frame ${f} limb ${i}`;
        for(const v of [L.pitch[i],L.splay[i],L.flex[i],L.pitchRate[i],L.splayRate[i]])assert.ok(Number.isFinite(v),where);
        assert.ok(inside(L.pitch[i],spec.pitch),`${where}: pitch ${L.pitch[i]}`);
        assert.ok(inside(L.splay[i],spec.splay),`${where}: splay ${L.splay[i]}`);
        assert.ok(L.flex[i]>=-1e-9&&L.flex[i]<=Math.max(spec.flex,1.2)+1e-9,`${where}: flex ${L.flex[i]}`);
        assert.ok(Math.abs(L.pitchRate[i])<=LIMB_RATE+1e-9&&Math.abs(L.splayRate[i])<=LIMB_RATE+1e-9,where);
        if(body.phase==='tumble')moved=Math.max(moved,Math.abs(L.pitchRate[i]),Math.abs(L.splayRate[i]));
      }
    }});
    // Loose, not a plank: the strike and the landings swing the limbs hard.
    assert.ok(moved>6,`${hit.name}: fastest swing while tumbling ${moved.toFixed(2)} rad/s`);
  }
});

/** Height of a limb's far end (a bent limb's hand or foot; a head's face or back) above the ground under it, less its radius. */
function clearance(body,L,i){
  const spec=LIMBS[i],up=spec.up,e=spec.elbow+L.flex[i],th=L.pitch[i]+spec.bend*e/2,ph=L.splay[i],R=spec.reach*Math.cos(e/2);
  const q=new T.Quaternion(body.qx,body.qy,body.qz,body.qw),at=new T.Vector3(body.x,body.y,body.z);
  const end=new T.Vector3(spec.px-up*Math.cos(th)*Math.sin(ph)*R,spec.py+up*Math.cos(th)*Math.cos(ph)*R-COM,spec.pz+up*Math.sin(th)*R);
  const ahead=new T.Vector3(Math.sin(th)*Math.sin(ph),-Math.sin(th)*Math.cos(ph),Math.cos(th)).multiplyScalar(spec.depth);
  let low=Infinity;
  for(const k of [-1,1]){
    const v=end.clone().addScaledVector(ahead,k).applyQuaternion(q).add(at);
    low=Math.min(low,v.y-Math.max(kerb(body.x,body.z),kerb(v.x,v.z))-spec.radius);
  }
  return low;
}

test('the limbs come to rest lying down (all rates 0 by 3 s), above the ground, and fade out over the get-up',()=>{
  for(const hit of hits){
    let restAt=-1,sleepAt=-1,getupAt=-1,lowest=Infinity,where='',frozen=null;
    strike(hit,{every:(f,body)=>{
      const L=body.limbs;
      if(body.phase==='rest'){
        if(restAt<0)restAt=f;
        for(let i=0;i<LIMB_COUNT;i++){const c=clearance(body,L,i);if(c<lowest){lowest=c;where=`frame ${f} limb ${i}`}}
      }
      if(L.asleep&&sleepAt<0)sleepAt=f;
      if(L.asleep&&body.phase==='rest'){
        for(let i=0;i<LIMB_COUNT;i++)assert.ok(L.pitchRate[i]===0&&L.splayRate[i]===0,`${hit.name}: asleep with a rate`);
        const now=[...L.pitch,...L.splay].join();
        if(frozen&&frozen.f===f-1)assert.equal(now,frozen.now,`${hit.name}: limbs move while asleep`);
        frozen={f,now};
      }
      if(body.phase==='getup'){
        if(getupAt<0)getupAt=f;
        for(let i=0;i<LIMB_COUNT;i++)assert.ok(L.pitchRate[i]===0&&L.splayRate[i]===0,`${hit.name}: rates during the get-up`);
      }
      if(body.phase==='done')assert.equal(L.weight,0,`${hit.name}: limbs gone once standing`);
    }});
    assert.ok(restAt>0&&getupAt>restAt,`${hit.name}: lies down, then gets up`);
    // At rest by 3 s after the strike (the get-up stops them too, if it starts first).
    assert.ok(sleepAt>0&&sleepAt<=getupAt&&(sleepAt+1)/60<=3,`${hit.name}: limbs asleep at ${((sleepAt+1)/60).toFixed(2)} s`);
    assert.ok(lowest>-.01,`${hit.name}: a limb end ${(-lowest*100).toFixed(1)} cm into the ground (${where})`);
  }
});

test('the get-up eases the limbs back in the first part of it',()=>{
  const ped=person(4),{body}=strike(fixed[1].hit,{ped,frames:1});
  const L=body.limbs;
  for(const [s,w] of [[0,1],[LIMB_RECOVERY/2,.5],[LIMB_RECOVERY,0],[1,0]]){
    L.release(s);
    assert.ok(Math.abs(L.weight-w)<1e-9,`weight ${L.weight} at ${s}`);
  }
});

/** Records parts and segments in world space, composing at() frames the way Models does. */
function recorder(){
  const rootM=new T.Matrix4(),pos=new T.Vector3(),q=new T.Quaternion(),e=new T.Euler(),s=new T.Vector3(),local=new T.Matrix4();
  const calls=[];let frames=0;
  return {calls,get frames(){return frames},refinedActors:false,regionalActors:false,hasActorDetail:()=>false,remaining:()=>999,
    at(x,y,z,yaw,lean=0,pitch=0,sy=1,sxz=1){frames++;rootM.compose(pos.set(x,y,z),q.setFromEuler(e.set(pitch,yaw,lean,'YXZ')),s.set(sxz,sy,sxz))},
    part(type,x,y,z,w,h,d,tint,rx=0,ry=0,rz=0){
      local.compose(pos.set(x,y,z),q.setFromEuler(e.set(rx,ry,rz,'YXZ')),s.set(w,h,d));
      calls.push({k:'part',type,m:new T.Matrix4().multiplyMatrices(rootM,local)});
    },
    segment(type,x,y,z,ex,ey,ez){calls.push({k:'seg',type,a:new T.Vector3(x,y,z).applyMatrix4(rootM),b:new T.Vector3(ex,ey,ez).applyMatrix4(rootM)})}};
}
const draw=(ped,limbs)=>{
  const m=recorder(),keep=ped.impact.limbs;
  if(!limbs)ped.impact.limbs=undefined;
  try{ped.draw(m)}finally{ped.impact.limbs=keep}
  return m;
};
const struckPed=(hit,at)=>{const ped=new Ped(hit.variant);strike(hit,{ped,frames:at});return ped};

test('drawing the limbs adds no part or segment: the same shapes in the same order, every phase',()=>{
  for(const hit of fixed.map(f=>f.hit))for(const at of [3,30,90,140,200]){
    const ped=struckPed(hit,at);
    if(!ped.impact)continue;
    const a=draw(ped,true),b=draw(ped,false);
    assert.deepEqual(a.calls.map(c=>c.k+c.type),b.calls.map(c=>c.k+c.type),`${hit.name} at frame ${at}`);
  }
});

test('with every limb angle 0 the person is drawn exactly as before; a splay turns the arm about its shoulder',()=>{
  const ped=struckPed(fixed[2].hit,40),L=ped.impact.limbs;
  const saved=[Float64Array.from(L.pitch),Float64Array.from(L.splay),Float64Array.from(L.flex)],pace=ped.pace;
  // The limbs take over from the windmill (Ped.draw scales it down while they are on), so compare without it.
  ped.pace=0;L.pitch.fill(0);L.splay.fill(0);L.flex.fill(0);
  try{
    const a=draw(ped,true),b=draw(ped,false);
    assert.equal(a.calls.length,b.calls.length);
    a.calls.forEach((c,i)=>{
      const d=b.calls[i];
      if(c.k==='part')c.m.elements.forEach((v,j)=>assert.ok(Math.abs(v-d.m.elements[j])<1e-9,`part ${i} (${c.type})`));
    });
    // The +x arm splayed 0.8 rad: its parts are the plain drawing turned about the shoulder joint.
    L.splay[limbIndex('arm',1)]=.8;
    const c=draw(ped,true);
    // The person's frame, from the first part drawn (the hips box at (0, 0.99, 0), unturned).
    const hips=new T.Matrix4().compose(new T.Vector3(0,.99,0),new T.Quaternion(),new T.Vector3(.35,.28,.24));
    const frame=new T.Matrix4().multiplyMatrices(b.calls[0].m,hips.invert());
    const turn=new T.Matrix4().makeTranslation(.271,1.447,0)
      .multiply(new T.Matrix4().makeRotationZ(.8)).multiply(new T.Matrix4().makeTranslation(-.271,-1.447,0));
    const about=new T.Matrix4().multiplyMatrices(frame,turn).multiply(new T.Matrix4().copy(frame).invert());
    let turned=0;
    c.calls.forEach((call,i)=>{
      if(call.k!=='part')return;
      const plain=b.calls[i].m,moved=call.m.elements.some((v,j)=>Math.abs(v-plain.elements[j])>1e-6);
      if(!moved)return;
      turned++;
      const want=new T.Matrix4().multiplyMatrices(about,plain);
      call.m.elements.forEach((v,j)=>assert.ok(Math.abs(v-want.elements[j])<1e-9,`turned part ${i}`));
    });
    assert.ok(turned>=2&&turned<=3,`${turned} parts moved (upper arm, forearm or hand)`);
  }finally{ped.pace=pace;L.pitch.set(saved[0]);L.splay.set(saved[1]);L.flex.set(saved[2])}
});

test('the drawn person stays above the ground while lying down',()=>{
  for(const hit of hits){
    const ped=new Ped(hit.variant);
    let lowest=Infinity,before=Infinity;
    strike(hit,{ped,every:(f,body)=>{
      if(body.phase!=='rest'||f%3)return;
      const ground=kerb(body.x,body.z);
      for(const [limbs,keep] of [[true,v=>lowest=Math.min(lowest,v)],[false,v=>before=Math.min(before,v)]]){
        for(const c of draw(ped,limbs).calls)if(c.k==='part')keep(new T.Vector3().setFromMatrixPosition(c.m).y-ground);
      }
    }});
    // Part centres (half a limb's thickness above its underside) never sink below the old pose's lowest, nor below the ground.
    assert.ok(lowest>Math.min(0,before)-.005,`${hit.name}: lowest part centre ${lowest.toFixed(3)} m (before the limbs ${before.toFixed(3)} m)`);
  }
});

test('cost: stepping one struck person\'s limbs takes well under 0.01 ms in Node',()=>{
  const bodies=hits.map(hit=>strike(hit,{frames:30}).body);
  const L=new StruckLimbs(3),body={qx:0,qy:0,qz:0,qw:1,vx:0,vy:0,vz:0,wx:0,wy:0,wz:0};
  // Tumbling, the expensive case: a spinning, falling body, never asleep.
  const run=n=>{for(let i=0;i<n;i++){body.vx=Math.sin(i*.1)*3;body.vy=-2+Math.cos(i*.13);body.wx=4*Math.sin(i*.07);body.wy=3;L.step(1/60,body,.9+.3*Math.sin(i*.05),false)}};
  run(2000);
  const n=20000,a=performance.now();run(n);const ms=(performance.now()-a)/n;
  assert.ok(ms<.01,`${ms.toFixed(5)} ms per step`);
  assert.ok(bodies.length===hits.length);
});

test('the limbs module is pure numbers, and Low draws them with the parts it already had',()=>{
  const limbs=readFileSync(new URL('../src/entities/struckLimbs.ts',import.meta.url),'utf8');
  assert.doesNotMatch(limbs,/^\s*import\s/m,'struckLimbs.ts imports nothing');
  const ped=readFileSync(new URL('../src/entities/ped.ts',import.meta.url),'utf8');
  assert.doesNotMatch(ped,/from 'three'/,'ped.ts does not pull three.js math in for the limbs');
  const hooks=readFileSync(new URL('../src/core/realismHooks.ts',import.meta.url),'utf8');
  assert.match(hooks,/limbs\?:Readonly<\{pitch:ArrayLike<number>;splay:ArrayLike<number>;flex:ArrayLike<number>;weight:number\}>/);
  assert.equal(WAIST,LIMB_COUNT-1);
});
