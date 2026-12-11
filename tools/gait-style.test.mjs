// Round four: how the player's walk, run, jump and landing look (primitive gait; the skinned
// body follows the same feet), and street people's feet staying on the pavement.
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export {Player} from './src/entities/player';
  export {Ped} from './src/entities/ped';
  export {pedestrianStep,pedestrianCycle,pedestrianStance} from './src/entities/pedestrianMotion';
  export {refinedPedestrianStride} from './src/entities/refinedPedestrian';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false});
const {Player,Ped,pedestrianStep,pedestrianCycle,pedestrianStance,refinedPedestrianStride}=
  await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const keyboard=keys=>({down:c=>keys.includes(c),pad:{scheme:'keyboard',walk:0,steer:0}});
const paces={walk:['KeyW','AltLeft'],jog:['KeyW'],sprint:['KeyW','ShiftLeft']};

/** Runs the player; calls look(player, gait, frame) after every 1/60 s step. */
function run(script,look){
  const p=new Player(),g=p.gait;let frame=0;
  for(const [seconds,keys,action] of script){
    if(action==='jump')p.jump();
    const input=keyboard(keys);
    for(let t=0;t<seconds-1e-9;t+=1/60){p.walk(1/60,input,0);p.finishWalk(1/60);look?.(p,g,frame++)}
  }
  return p;
}
const body=(p,f)=>{const cs=Math.cos(p.yaw),sn=Math.sin(p.yaw);return {forward:(f.x-p.x)*sn+(f.z-p.z)*cs,height:f.y}};

// Overshoot: a fast foot has to swing back a little to touch down still (swing-leg retraction).
for(const [name,minHeel,maxForward,overshoot] of [['jog',.24,.56,.14],['sprint',.36,.62,.25]]){
  test(`${name}: the swinging heel comes up early and high behind, and the foot never reaches far past its landing`,()=>{
    const swings=[];let current=null,hips=Infinity;
    run([[3,paces[name]],[2.5,paces[name]]],(p,g,frame)=>{
      if(frame<200)return;
      hips=Math.min(hips,g.current.hips);
      const f=g.feet[0],b=body(p,f);
      if(f.stepping){
        if(!current)swings.push(current={peak:0,peakAt:0,forward:-9,landing:0});
        if(b.height>current.peak){current.peak=b.height;current.peakAt=f.swingProgress;current.peakForward=b.forward}
        current.forward=Math.max(current.forward,b.forward);
      }else if(current){current.landing=b.forward;current=null}
    });
    const done=swings.filter(s=>s.landing!==0);
    assert.ok(done.length>=3,`${done.length} swings`);
    for(const s of done){
      assert.ok(s.peak>=minHeel,`heel peak ${s.peak.toFixed(3)} m`);
      assert.ok(s.peakAt<.45,`heel peaks at ${(s.peakAt*100).toFixed(0)}% of the swing`);
      assert.ok(s.peakForward<0,'the heel peaks behind the hip (heel recovery), not under or ahead of it');
      assert.ok(s.forward<maxForward,`foot reaches ${s.forward.toFixed(2)} m ahead (landing at ${s.landing.toFixed(2)})`);
      assert.ok(s.forward-s.landing<overshoot,`swing overshoot ${(s.forward-s.landing).toFixed(2)} m`);
    }
    // The body stays up over a running stride instead of sinking into a lunge.
    assert.ok(hips>(name==='jog'?.8:.76),`pelvis down to ${hips.toFixed(3)} m`);
  });
}

test('walking keeps its low, even swing (the running heel kick fades in only when running)',()=>{
  // Round five: the swing starts from the heel-off roll (the ankle already up on the ball), so the
  // lift is measured mid-swing; over the whole swing the ankle stays below a running heel.
  let peak=0,mid=0;
  run([[4,paces.walk]],(p,g,frame)=>{if(frame<=150)return;const f=g.feet[0];peak=Math.max(peak,f.y);
    if(f.stepping&&f.swingProgress>.4&&f.swingProgress<.6)mid=Math.max(mid,f.y)});
  assert.ok(mid>.06&&mid<.11,`walking foot lift mid-swing ${mid.toFixed(3)} m`);
  assert.ok(peak<.16,`walking ankle peak ${peak.toFixed(3)} m`);
});

for(const name of ['jog','sprint']){
  test(`a running jump (${name}) is a leap: lead foot reaching, trailing heel up, arms opposite, body cycle frozen`,()=>{
    let checked=0;
    run([[3,paces[name]],[.05,paces[name],'jump'],[.6,paces[name]]],(p,g,frame)=>{
      if(p.y<.25)return;
      const lead=g.airLead,trail=1-lead;
      assert.ok(lead>=0,'running take-off picks a lead foot');
      const a=body(p,g.feet[lead]),b=body(p,g.feet[trail]);
      const rig=g.rig({x:p.x,y:p.y,z:p.z,yaw:p.yaw,ground:0},1,p.appearance);
      if(rig.leap<.9)return;
      assert.ok(a.forward-b.forward>.45,`legs split ${(a.forward-b.forward).toFixed(2)} m`);
      assert.ok(b.height>a.height+.08,'trailing heel higher than the reaching foot');
      // feet[0] of the rig is the left foot (gait foot 1); the left arm swings back (+) when the left leg leads.
      const leftLeads=lead===1;
      assert.ok(leftLeads?g.current.swing<-.05:g.current.swing>.05,`arm swing ${g.current.swing.toFixed(2)} opposes the lead leg`);
      // Rig feet ride with the body in the air (the skinned legs are posed onto them).
      for(const f of rig.feet)assert.ok(f.y>p.y-.05,'air plants lifted with the body');
      checked++;
    });
    assert.ok(checked>10,`${checked} airborne frames checked`);
  });
}

test('landing gives at the knees in proportion to the fall, and much less when running on',()=>{
  const dip=(script)=>{
    let base=null,deepest=0,deepestAt=0,landed=-1;
    run(script,(p,g,frame)=>{
      if(landed<0&&frame>30&&p.y===0&&g.landing>0)landed=frame;
      if(landed>=0&&frame-landed<40&&g.landing>deepest){deepest=g.landing;deepestAt=frame-landed}
    });
    return {deepest,deepestAt};
  };
  const stand=dip([[1,[]],[.05,[],'jump'],[1.5,[]]]);
  const jog=dip([[2,paces.jog],[.05,paces.jog,'jump'],[1.5,paces.jog]]);
  assert.ok(stand.deepest>.08&&stand.deepest<.13,`standing landing gives ${stand.deepest.toFixed(3)} m`);
  assert.ok(stand.deepestAt>=2&&stand.deepestAt<=8,`deepest ${stand.deepestAt} frames after touchdown, not at once`);
  assert.ok(jog.deepest<stand.deepest*.5,`running landing gives ${jog.deepest.toFixed(3)} m`);
});

test('street people keep their stance feet planted at every walking and running speed',()=>{
  for(const kind of ['primitive','refined'])for(const speed of [1.05,1.37,1.69,2.7,4.8]){
    // Round five: the refined (Medium) body is held to it at 4.8 m/s too (it slid 7% there).
    const p=new Ped(0);let z=0,last=null,slid=0,n=0;
    for(let f=0;f<300;f++){
      p.animate(1/60,speed);z+=speed/60;if(f<60)continue;
      const phase=p.stride,pace=p.pace,v=p.gaitSpeed;
      const run=Math.min(1,Math.max(0,(v-1.9)/1.3)),mid=Math.abs(Math.cos(phase-Math.PI*pedestrianStance(v)));
      const bob=((mid+(1-2*mid)*run)*.025-.012-.045*run)*pace;
      const s=kind==='primitive'?pedestrianStep(phase,pace,bob,-1,v):refinedPedestrianStride(phase,pace,-1,v);
      const grounded=kind==='primitive'?Math.abs(s.ankleY+bob-.1025)<1e-6:Math.abs(s.ankleY+s.bob-.103)<1e-6;
      if(grounded&&last?.grounded){slid+=Math.abs(z+s.ankleZ-last.at);n++}
      last={grounded,at:z+s.ankleZ};
    }
    assert.ok(n>20,`${kind} ${speed}: stance frames`);
    const rate=slid/n*60/speed;
    assert.ok(rate<.03,`${kind} at ${speed} m/s: stance foot slides at ${(rate*100).toFixed(1)}% of walking speed`);
  }
  // A street person's stride lengthens with speed and the stance shortens into a run.
  assert.ok(pedestrianCycle(1.3)>1.35&&pedestrianCycle(1.3)<1.5);
  assert.ok(pedestrianCycle(4.8)>pedestrianCycle(2.7)&&pedestrianCycle(2.7)>pedestrianCycle(1.3));
  assert.ok(pedestrianStance(1.3)>.55&&pedestrianStance(4.8)<.42);
});
