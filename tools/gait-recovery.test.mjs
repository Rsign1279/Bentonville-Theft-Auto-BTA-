// The walking gait recovers from jumps and sudden changes: after a running jump, a
// reverse, a sharp turn, a zigzag, a sudden stop or a change of pace, the stride
// returns to normal steps instead of a lasting shuffle of recovery steps.
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`export {Player} from './src/entities/player';`,resolveDir:root,loader:'ts'},
  bundle:true,platform:'node',format:'esm',write:false});
const {Player}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));
const keyboard=keys=>({down:c=>keys.includes(c),pad:{scheme:'keyboard',walk:0,steer:0}});

function run(script){
  const player=new Player(),gait=player.gait;
  let time=0;const recoveries=[],plants=[[],[]];const was=[false,false];
  for(const [seconds,keys,action] of script){
    if(action==='jump')player.jump();
    const input=keyboard(keys);
    for(let t=0;t<seconds-1e-9;t+=1/60){
      const before=gait.feet.map(f=>f.catchUp);
      player.walk(1/60,input,0);player.finishWalk(1/60);time+=1/60;
      gait.feet.forEach((f,i)=>{
        if(before[i]===0&&f.catchUp>0)recoveries.push(time);
        const planted=!f.stepping&&f.catchUp===0&&f.y<.004&&player.y===0;
        if(planted&&!was[i])plants[i].push({time,x:f.x,z:f.z});
        was[i]=planted;
      });
    }
  }
  return {time,recoveries,plants};
}
const strides=(plants,from)=>plants.map(p=>{const q=p.filter(s=>s.time>from);return q.slice(1).map((s,j)=>Math.hypot(s.x-q[j].x,s.z-q[j].z))});

for(const [name,keys] of [['walking',['KeyW','AltLeft']],['jogging',['KeyW']],['sprinting',['KeyW','ShiftLeft']]]){
  test(`${name} after a running jump keeps both legs on the same full stride`,()=>{
    const before=run([[.5,[]],[3,keys]]);
    const after=run([[.5,[]],[3,keys],[.05,keys,'jump'],[4,keys]]);
    const normal=strides(before.plants,1.5).flat();
    const stride=normal.reduce((a,b)=>a+b)/normal.length;
    const late=strides(after.plants,after.time-2.4);
    for(const leg of late){
      assert.ok(leg.length>=1,'each leg keeps stepping');
      for(const s of leg)assert.ok(Math.abs(s-stride)<.05*stride,`stride ${s.toFixed(3)} vs ${stride.toFixed(3)}`);
    }
    assert.equal(after.recoveries.filter(t=>t>after.time-2.4).length,0,'no recovery steps once running straight');
  });
}

const changes={
  reverse:[[.5,[]],[2,['KeyW']],[.6,['KeyS']],[3,['KeyW']]],
  'sharp circle':[[.5,[]],[2,['KeyW']],[3,['KeyW','KeyA']],[3,['KeyW']]],
  zigzag:[[.5,[]],[1,['KeyW']],[.3,['KeyW','KeyA']],[.3,['KeyW','KeyD']],[.3,['KeyW','KeyA']],[.3,['KeyW','KeyD']],[3,['KeyW']]],
  'sudden stop':[[.5,[]],[2,['KeyW','ShiftLeft']],[.25,[]],[3,['KeyW','ShiftLeft']]],
  'change of pace':[[.5,[]],[2,['KeyW','AltLeft']],[1,['KeyW','ShiftLeft']],[1,['KeyW','AltLeft']],[3,['KeyW']]],
  'two jumps':[[.5,[]],[2,['KeyW']],[.05,['KeyW'],'jump'],[.85,['KeyW']],[.05,['KeyW'],'jump'],[3,['KeyW']]],
};
for(const [name,script] of Object.entries(changes)){
  test(`after a ${name} the stride settles back into normal steps`,()=>{
    const {time,recoveries}=run(script);
    assert.equal(recoveries.filter(t=>t>time-2.2).length,0);
  });
}

test('a recovery step that lands while the other foot is in the air lets that foot finish its swing',()=>{
  // Restarting the stride on a recovery touchdown used to put a foot that was still swinging
  // straight down at its target, a jump of up to 0.66 m in one frame (walking reverse).
  const limits={walking:.145,jogging:.23,sprinting:.35};
  for(const [name,keys] of [['walking',['KeyW','AltLeft']],['jogging',['KeyW']],['sprinting',['KeyW','ShiftLeft']]]){
    const mode=keys.slice(1);
    for(const turn of ['KeyS','KeyD'])for(let delay=0;delay<.9;delay+=1/15){
      const player=new Player(),gait=player.gait;
      const script=[[2.3+delay,keys],[1.5,[turn,...mode]],[1,[]]];
      for(const [seconds,held] of script){
        const input=keyboard(held);
        for(let t=0;t<seconds-1e-9;t+=1/60){
          player.walk(1/60,input,0);player.finishWalk(1/60);
          for(const f of gait.feet){
            const move=Math.hypot(f.x-f.lastX,f.z-f.lastZ);
            assert.ok(move<limits[name],`${name} ${turn} +${delay.toFixed(2)} s: foot moved ${move.toFixed(3)} m in one frame`);
          }
        }
      }
    }
  }
});
