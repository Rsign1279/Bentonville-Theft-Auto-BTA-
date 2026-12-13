// Round seven, plan section 3 (no simulation worker): traffic and street people are pure
// data and cost far less than a frame, so they stay on the main thread. This guard keeps
// that decision true: Traffic.update + Peds.update together under 0.1 ms median per 1/60 s
// step in Node, on the bare systems (no physics motion guard; tools/cpu-bench.mjs measures
// the game's hooked-up traffic.update separately).
import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';

const root=new URL('..',import.meta.url).pathname;
const {outputFiles}=await build({stdin:{contents:`
  export {RoadGraph} from './src/world/roadGraph';
  export {Traffic} from './src/systems/traffic';
  export {Peds} from './src/systems/peds';
`,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'error'});
const {RoadGraph,Traffic,Peds}=await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'));

test('traffic + peds update stay under 0.1 ms median per step',()=>{
  const graph=new RoadGraph(),traffic=new Traffic(graph),peds=new Peds(graph);
  traffic.reset(7,33);peds.reset(7,33);
  let t=0;
  const step=i=>{t+=1/60;const x=7+Math.sin(i/300)*120,z=33+i*.02;traffic.update(1/60,x,z,t);peds.update(1/60,x,z,t)};
  for(let i=0;i<600;i++)step(i);
  const times=[];
  for(let i=600;i<3600;i++){const a=performance.now();step(i);times.push(performance.now()-a)}
  times.sort((a,b)=>a-b);
  const median=times[times.length>>1];
  assert.ok(traffic.cars.some(c=>c.active)&&peds.list.some(p=>p.active),'the systems simulate something');
  assert.ok(median<.1,`traffic + peds median ${median.toFixed(4)} ms per step`);
});
