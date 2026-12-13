#!/usr/bin/env node
// Round seven CPU and draw-call harness (plan-round7.md section 1, Package 0).
//
//   npm run bench -- --preset all --out baseline.json [--md BASELINE.md]
//   npm run bench -- --preset low --compare baseline.json --out after.json
//   npm run bench -- --preset low-software,low --write-fixture
//
// Every number is raw Node ms on this machine with three's real WebGLRenderer on a
// fake WebGL2 context; nothing here is a device measurement. Each preset runs in its
// own child process so the start-up heap is that preset's alone and one preset's
// garbage never lands in another preset's frames.
import {spawnSync} from 'node:child_process';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {dirname,join} from 'node:path';
import os from 'node:os';

const here=dirname(new URL(import.meta.url).pathname),root=join(here,'..');
export const PRESETS=['low-software','low','medium','high','ultra'];
export const FIXTURE=join(here,'fixtures','low-invariants.json');
/** Plan section 2: worth optimising at >= 0.3 ms median or >= 1 ms p95 per frame in Node. */
export const THRESHOLD={median:.3,p95:1};
const FRAME_60=1000/60,FRAME_30=1000/30,X=6;

/** Items timed inside another timed item: never add them to their parent. */
export const NESTED={
  'Fabric.stream':'city.update','Fabric.stream reselect-only':'city.update',
  'worldMotion.moveActor':'traffic/peds/wanted/patrol/player and camera',
  'Rig.drive':'actor emit','RagdollSolver.step':'actor emit',
  'StruckBody.advance':'impactCues.update','emit vehicles':'actor emit','emit people':'actor emit','emit player':'actor emit',
  'RegionalCrowds.draw':'actor emit','physics.step':'tick (total)','renderer.render (all passes)':'draw (total)',
};
const parentOf=name=>NESTED[name]??(name.startsWith('StruckBody.advance')?'impactCues.update':
  name==='tick (total)'||name==='draw (total)'?'frame (total)':name==='frame (total)'?null:undefined);

/**
 * Systems game.ts runs that the bench frame does not replay, so they are "not measured"
 * by construction (they need DOM, audio, a network, an activity or a mode the scripted
 * paths never enter). Listed in every report.
 */
export const NOT_REPLAYED=[
  ['ui.update, HUD, map, phone.update','DOM'],
  ['audio.update and ambience sound','no audio device; the ambience module runs with audio locked'],
  ['online.tick / online.draw','network session'],
  ['activities.update, detour tick/draw, races.tick, coopHeist.update','missions and races are never started by the paths'],
  ['regionalStory, planning, reactions, encounters, fleet, gear, landmarkFun, safeZones','gameplay bookkeeping outside the outdoor frame'],
  ['water.step, air.step, bus ride','the paths never swim, fly or ride the bus'],
  ['interiors','outdoor paths only'],
  ['adaptiveResolution, renderTiming','browser frame timing'],
  ['GPU and driver time, shader compiles, texture uploads to a GPU, browser GC','no GPU; fake GL returns at once (getActiveUniform/Attrib are null, so three uploads no uniforms and renderer.render CPU is a lower bound)'],
];

/** The parts of the bench tick (frame.mjs tick()). */
const TICK_PARTS=['impactCues.update','traffic.update','peds.update','physics.step','pedestrianContact','player.walk','solveOutdoorWalk','patrol.step','wanted.update','weather.update','training.update'];

/** Questions the plan left open until P0 (section 0) and the bench items that answer them. */
export const OPEN_QUESTIONS=[
  ['full tick while driving',p=>p==='drive-straight','tick (total)'],
  ['vehicle physics (physics.step)',p=>/drive|pursuit|heist/.test(p),'physics.step'],
  ['worldMotion.moveActor',()=>true,'worldMotion.moveActor'],
  ['wanted at 3-6 stars',p=>/pursuit/.test(p),'wanted.update'],
  ['patrol at 3-6 stars',p=>/pursuit/.test(p),'patrol.step'],
  ['Medium+ world modules',()=>true,/^module /],
  ['skinned rigs (Rig.drive)',()=>true,'Rig.drive'],
  ['crowds (RegionalCrowds.draw)',()=>true,'RegionalCrowds.draw'],
  ['weather (update + prepareFrame)',()=>true,/^weather\./],
  ['ragdoll (RagdollSolver.step)',p=>p==='struck-rest','RagdollSolver.step'],
  ['StruckBody at rest',p=>p==='struck-rest','StruckBody.advance (rest)'],
];

function args(argv){
  const out={preset:'all',rounds:1,processes:3};
  for(let i=0;i<argv.length;i++){
    const a=argv[i],next=()=>argv[++i];
    if(a==='--preset')out.preset=next();
    else if(a==='--out')out.out=next();
    else if(a==='--md')out.md=next();
    else if(a==='--compare')out.compare=next();
    else if(a==='--rounds')out.rounds=Math.max(1,+next()|0);
    else if(a==='--processes')out.processes=Math.max(1,+next()|0);
    else if(a==='--paths-only')out.pathsOnly=true;
    else if(a==='--write-fixture')out.writeFixture=true;
    else if(a==='--worker')out.worker=next();
    else if(a==='--quiet')out.quiet=true;
    else if(a==='--help'||a==='-h')out.help=true;
    else throw new Error(`unknown argument ${a}`);
  }
  return out;
}

const median=list=>{const s=[...list].sort((a,b)=>a-b);return s.length?s[Math.floor((s.length-1)/2)]:0};

/** Child process: one preset, sections C, D, A, B in that order, JSON on stdout. */
async function worker(preset,rounds,pathsOnly){
  const {buildWorld}=await import('./bench/world.mjs');
  const run=await import('./bench/run.mjs');
  const {loadBench}=await import('./bench/bundle.mjs');
  const quietLog=console.log;console.log=(...a)=>process.stderr.write(a.join(' ')+'\n');
  const w=await buildWorld(preset);
  const bundle=await loadBench();
  run.prepare(w);
  const f=run.frameState(w);
  const startup={totalMs:w.build.totalMs,heapUsedMB:w.build.heapUsedMB,rssMB:w.build.rssMB,gcExposed:w.build.gcExposed,
    bundleMs:bundle.bundleMs,bundleBytes:bundle.bytes,steps:w.build.steps,fetchedFiles:w.build.fetched.length};
  // D first, on the fresh world, before any simulation has moved anything.
  const invariants=pathsOnly?null:run.runInvariants(w,f);
  const views=pathsOnly?null:run.benchViews(w.m).map(view=>run.runView(w,f,view));
  // B: one short discarded pass so the JIT settles, then `rounds` interleaved rounds over
  // all paths; per item the median of the round medians and p95s, the max of the maxes.
  const list=run.benchPaths();
  for(const path of list)run.runPath(w,f,path,{steps:120,warm:0});
  const byPath=new Map(list.map(p=>[p.name,[]]));
  for(let r=0;r<rounds;r++)for(const path of list)byPath.get(path.name).push(run.runPath(w,f,path));
  const paths=list.map(path=>{
    const results=byPath.get(path.name),first=results[0];
    const names=new Set(results.flatMap(x=>Object.keys(x.items)));
    const items={};
    for(const name of names){
      const got=results.map(x=>x.items[name]).filter(Boolean);
      items[name]={median:median(got.map(s=>s.median)),p95:median(got.map(s=>s.p95)),max:Math.max(...got.map(s=>s.max)),
        mean:got.reduce((a,s)=>a+s.mean,0)/got.length,n:got.reduce((a,s)=>a+s.n,0),roundMedians:got.map(s=>+s.median.toFixed(4))};
    }
    return {...first,items,rounds};
  });
  const unmeasured=[...w.unmeasured];
  // A module the preset's budget switches on but that never built, or never ran a frame.
  const tier=w.realism?.tier??0;
  if(tier>0){
    for(const key of ['canopy','nightLights','places','streetLife','ambience'])
      if(!w.worldModules.has(key)&&!unmeasured.some(u=>u.name.includes(key)))unmeasured.push({name:`world module ${key}`,reason:'not built headless'});
  }
  for(const [name,value] of [['WorldPostFX',w.worldPostFX],['CascadedSun',w.cascadeSun],['SkyEnvironment',w.s.software?true:w.skyLight]])
    if(!value&&!unmeasured.some(u=>u.name===name))unmeasured.push({name,reason:'not built headless'});
  console.log=quietLog;
  process.stdout.write(JSON.stringify({preset,settings:{distance:w.s.distance,shadows:!!w.s.shadows,software:w.s.software,tier,
    realism:{tier,probe:w.realism?.probe?.size??0}},startup,invariants,views,paths,unmeasured}));
}

/** Runs one preset in a child process (pathsOnly: section B alone). */
export function spawnPreset(preset,{rounds=1,pathsOnly=false}={}){
  const r=spawnSync(process.execPath,['--expose-gc',new URL(import.meta.url).pathname,'--worker',preset,'--rounds',String(rounds),...(pathsOnly?['--paths-only']:[])],
    {cwd:root,encoding:'utf8',maxBuffer:256*2**20});
  if(r.status!==0)throw new Error(`bench worker ${preset} failed (${r.status}):\n${r.stderr.slice(-4000)}`);
  return JSON.parse(r.stdout);
}

/**
 * V8 settles each process differently (JIT tiers, heap layout), and on this VM one process
 * can run a path 30-50% faster than the next. So section B runs in several processes and
 * each item reports the median across them (p95 the median of p95s, max the max).
 */
export function mergeProcesses(full,extra){
  const all=[full,...extra];
  full.paths=full.paths.map(path=>{
    const results=all.map(x=>x.paths.find(p=>p.name===path.name)).filter(Boolean);
    const names=new Set(results.flatMap(x=>Object.keys(x.items)));
    const items={};
    for(const name of names){
      const got=results.map(x=>x.items[name]).filter(Boolean);
      items[name]={median:median(got.map(s=>s.median)),p95:median(got.map(s=>s.p95)),max:Math.max(...got.map(s=>s.max)),
        mean:got.reduce((a,s)=>a+s.mean,0)/got.length,n:got.reduce((a,s)=>a+s.n,0),processMedians:got.map(s=>+s.median.toFixed(4))};
    }
    return {...path,items,processes:results.length};
  });
  return full;
}

function machine(){
  let commit='unknown';
  try{
    commit=spawnSync('git',['rev-parse','--short','HEAD'],{cwd:root,encoding:'utf8'}).stdout.trim()||commit;
    if(spawnSync('git',['status','--porcelain','--','src','tools','package.json'],{cwd:root,encoding:'utf8'}).stdout.trim())commit+=' + uncommitted changes';
  }catch{}
  const cpus=os.cpus();
  return {date:new Date().toISOString(),node:process.version,cpu:cpus[0]?.model??'unknown',cores:cpus.length,commit,platform:`${os.platform()} ${os.arch()}`};
}

/** Every per-frame item crossing the plan's thresholds, worst first. */
export function overThreshold(report){
  const out=[];
  for(const [preset,p] of Object.entries(report.presets)){
    for(const path of p.paths){
      for(const [name,s] of Object.entries(path.items)){
        if(s.median>=THRESHOLD.median||s.p95>=THRESHOLD.p95)
          out.push({preset,path:path.name,name,median:s.median,p95:s.p95,max:s.max,
            nested:parentOf(name)??null,reason:[s.median>=THRESHOLD.median&&'median',s.p95>=THRESHOLD.p95&&'p95'].filter(Boolean).join('+')});
      }
    }
  }
  return out.sort((a,b)=>b.median-a.median||b.p95-a.p95);
}

/** The Low invariants (section D) in fixture form. */
export function fixtureOf(report){
  const out={note:'plan-round7 section D: Low and software Low draws, triangles and bucket hashes. Later packages must reproduce these exactly; regenerate only with a reason (npm run bench -- --preset low-software,low --write-fixture).'};
  for(const preset of ['low-software','low']){
    const p=report.presets[preset];
    if(p)out[preset]=p.invariants;
  }
  return out;
}

const fmt=(v,d=3)=>v===undefined||v===null||Number.isNaN(v)?'-':Number(v).toFixed(d);
const pct=v=>`${(v*100).toFixed(0)}%`;
/** x6 projection cell: ms at 6x and the share of a 60 Hz and a 30 Hz frame. */
const x6=ms=>`${fmt(ms*X,2)} (${pct(ms*X/FRAME_60)} / ${pct(ms*X/FRAME_30)})`;

/** Markdown report. */
export function markdown(report){
  const L=[];
  const {meta}=report;
  L.push('# Round seven baseline (P0 harness)','');
  L.push(`Commit ${meta.commit}, ${meta.date.slice(0,10)}, Node ${meta.node}, ${meta.cpu} (${meta.cores} cores), ${meta.platform}. Seed fixed; ${report.steps} steps per path, first ${report.warm} dropped.`,'');
  L.push('Command: `npm run bench -- --preset all --out baseline.json --md BASELINE.md`.','');
  L.push('## Read this first','');
  L.push('- All times are raw Node ms on this cloud CPU with three\'s real `WebGLRenderer` on a fake WebGL2 context. Nothing was seen in a browser or on a device.');
  L.push(`- The \`x6 (projection)\` column multiplies by ${X} and gives its share of a 16.7 ms (60 Hz) and 33.3 ms (30 Hz) frame. It is a projection in the spirit of DevTools 6x CPU throttling, **not** a device measurement.`);
  L.push('- Excluded: GPU and driver time per draw, shader compiles, texture uploads to a GPU, DOM/HUD, audio, and a real browser\'s GC. The fake context returns no active uniforms, so `renderer.render` CPU is a lower bound.');
  L.push('- Draw calls are three\'s own (`renderer.info.render.calls`, all passes per frame); the fake-GL draw counter matched it on every frame and view (`glMatchesInfo`).');
  L.push('- Acceptance metric for later packages: before/after ratio from this harness, 5 interleaved rounds, median of medians; under 10% is noise.');
  L.push(`- Thresholds (plan section 2): a system is worth optimising at >= ${THRESHOLD.median} ms median or >= ${THRESHOLD.p95} ms p95 per frame in Node (about ${fmt(THRESHOLD.median*X,1)} / ${fmt(THRESHOLD.p95*X,0)} ms at x6).`);
  L.push('- Nested timers (marked with their parent) are already inside their parent; never add them.');
  L.push('- Noise: the same path differs by up to about 25-45% between Node processes on this VM (V8 tiering and heap layout, VM neighbours), so section B takes the median over several processes. Draws, triangles and hashes are exact. For before/after work run both sides with `--processes 5` and compare ratios.','');

  L.push('## Summary per preset','');
  L.push('| preset | build ms | heap MB | worst view | draws | triangles | frame median ms (worst path) | frame p95 ms | x6 median (60/30 Hz share) |');
  L.push('|---|---:|---:|---|---:|---:|---:|---:|---|');
  for(const [name,p] of Object.entries(report.presets)){
    const worst=[...p.views].sort((a,b)=>b.draws-a.draws||b.triangles-a.triangles)[0];
    const frame=p.paths.map(x=>({path:x.name,s:x.items['frame (total)']})).sort((a,b)=>b.s.median-a.s.median)[0];
    L.push(`| ${name} | ${fmt(p.startup.totalMs,0)} | ${fmt(p.startup.heapUsedMB,0)} | ${worst.name} | ${worst.draws} | ${worst.triangles} | ${fmt(frame.s.median)} (${frame.path}) | ${fmt(frame.s.p95)} | ${x6(frame.s.median)} |`);
  }
  L.push('');

  L.push('## A. Render per preset x view','');
  L.push('World plus actors after 20 warm frames, one recorded frame. `render ms` is 30 timed `renderer.render(scene, camera)` calls (main scene only, median).','');
  for(const [name,p] of Object.entries(report.presets)){
    L.push(`### ${name}`,'');
    L.push('| view | hour | draws (main/shadow/other) | triangles | GL draws | programs | geometries | materials | textures MB | geometry MB | render ms |');
    L.push('|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|');
    for(const v of p.views)L.push(`| ${v.name} | ${v.hour} | ${v.draws} (${v.passes.main}/${v.passes.shadow}/${v.passes.other}) | ${v.triangles} | ${v.glDraws} | ${v.programs} | ${v.uniqueGeometries} | ${v.uniqueMaterials} | ${fmt(v.textureMB,1)} | ${fmt(v.geometryMB,1)} | ${fmt(v.rendererRenderMs.median)} |`);
    const worst=[...p.views].sort((a,b)=>b.draws-a.draws)[0];
    L.push('',`Worst view ${worst.name}: top draw contributors ${worst.top.slice(0,8).map(t=>`${t.name} ${t.draws}`).join(', ')}.`);
    if(worst.instancing.length)L.push(`Instancing candidates (3+ meshes, same geometry and material): ${worst.instancing.slice(0,5).map(c=>`${c.meshes}x ${c.names.join('/')} (${c.material})`).join('; ')}.`);
    if(worst.merge.length)L.push(`Merge candidates (meshes sharing one material): ${worst.merge.slice(0,5).map(c=>`${c.meshes} meshes/${c.geometries} geometries on ${c.material} (${c.names.slice(0,3).join(', ')})`).join('; ')}.`);
    L.push('');
  }

  L.push('## B. Frame CPU per preset x scripted path','');
  L.push(`Each path: ${report.processes} processes (interleaved across presets), ${report.rounds} round(s) each after a discarded 120-step warm pass; a cell is the median across processes. ${report.steps} fixed steps of 1/60 s; one step = the outdoor part of game.ts \`tick()\` then \`draw()\` (frame.mjs). Cells are median / p95 ms per frame; "-" means the system did not run on that path.`,'');
  L.push('Before each path: forced GC, `Math.random` re-seeded, traffic and street people respawned around the start (game.ts newGame does `traffic.reset` + `peds.reset`). A driven car pinned for 30 frames after a crash is restarted at the path start (column restarts).','');
  L.push('Paths:');
  const pathNotes=Object.values(report.presets)[0].paths;
  for(const p of pathNotes)L.push(`- **${p.name}**: ${p.note}`);
  L.push('');
  for(const [name,p] of Object.entries(report.presets)){
    L.push(`### ${name}`,'');
    L.push('| path | distance m | mean speed m/s | restarts | crashes | stars | draws median/p95 | triangles median | upload KB median/p95 | frame median / p95 / max ms | x6 median (60/30 Hz share) |');
    L.push('|---|---:|---:|---:|---:|---:|---|---:|---|---|---|');
    for(const x of p.paths){
      const s=x.summary,fr=x.items['frame (total)'];
      L.push(`| ${x.name} | ${fmt(s.distance,0)} | ${fmt(s.meanSpeed,1)} | ${s.restarts} | ${s.crashes} | ${s.starsMax} | ${s.drawCalls.median}/${s.drawCalls.p95} | ${s.triangles.median} | ${fmt(s.uploadKB.median,0)}/${fmt(s.uploadKB.p95,0)} | ${fmt(fr.median)} / ${fmt(fr.p95)} / ${fmt(fr.max,2)} | ${x6(fr.median)} |`);
    }
    L.push('');
    const names=new Set();for(const x of p.paths)for(const k of Object.keys(x.items))names.add(k);
    const order=[...names].sort((a,b)=>{
      const top=n=>Math.max(...p.paths.map(x=>x.items[n]?.median??0));return top(b)-top(a);
    });
    L.push(`| system | ${p.paths.map(x=>x.name).join(' | ')} | worst median x6 (60/30 Hz share) | inside |`);
    L.push(`|---|${p.paths.map(()=>'---').join('|')}|---|---|`);
    for(const n of order){
      const worst=Math.max(...p.paths.map(x=>x.items[n]?.median??0));
      L.push(`| ${n} | ${p.paths.map(x=>x.items[n]?`${fmt(x.items[n].median)} / ${fmt(x.items[n].p95)}`:'-').join(' | ')} | ${x6(worst)} | ${parentOf(n)??''} |`);
    }
    const counters=new Set();for(const x of p.paths)for(const k of Object.keys(x.counters))counters.add(k);
    if(counters.size){
      L.push('','Counts per frame (mean, total over the timed frames):','');
      L.push(`| counter | ${p.paths.map(x=>x.name).join(' | ')} |`);
      L.push(`|---|${p.paths.map(()=>'---').join('|')}|`);
      for(const c of counters)L.push(`| ${c} | ${p.paths.map(x=>x.counters[c]?`${fmt(x.counters[c].perFrame.mean,2)} (${x.counters[c].total})`:'-').join(' | ')} |`);
    }
    const struck=p.paths.find(x=>x.summary.struck)?.summary.struck;
    if(struck)L.push('',`struck-rest: ${Object.entries(struck.byPhase).map(([k,v])=>`${k} ${v.frames} frames, ${v.solverSteps} solver steps, ${v.ragdollFrames} ragdoll frames`).join('; ')}; ragdoll took the body: ${struck.ragdollTookIt}.`);
    const sk=p.paths[0].summary;
    if(sk.skinned||sk.vehicleBodies)L.push('',`Realism actors: skinned ${JSON.stringify(sk.skinned)}; vehicle bodies ${JSON.stringify(sk.vehicleBodies)}.`);
    L.push('');
  }

  L.push('## C. Start-up','');
  L.push('Build ms per constructor and module in game.ts order (synchronous steps; "realism assets" is the async fetch + GLB parse + image decode wait). Heap after build and a forced GC (`--expose-gc`).','');
  L.push('| preset | total ms | heap MB | RSS MB | bundle ms | files fetched | slowest steps |');
  L.push('|---|---:|---:|---:|---:|---:|---|');
  for(const [name,p] of Object.entries(report.presets)){
    const st=p.startup;
    L.push(`| ${name} | ${fmt(st.totalMs,0)} | ${fmt(st.heapUsedMB,0)} | ${fmt(st.rssMB,0)} | ${fmt(st.bundleMs,0)} | ${st.fetchedFiles} | ${[...st.steps].sort((a,b)=>b.ms-a.ms).slice(0,6).map(s=>`${s.name} ${fmt(s.ms,0)}`).join(', ')} |`);
  }
  L.push('');

  L.push('## D. Low invariants','');
  L.push('Camera-only frames on a fresh world (no simulation, no actors): per view draws, triangles and a hash of per-bucket instance counts; per path a hash of the bucket counts at every step. Saved to `tools/fixtures/low-invariants.json`; later packages must reproduce it exactly.','');
  for(const preset of ['low-software','low']){
    const p=report.presets[preset];if(!p)continue;
    L.push(`### ${preset}`,'');
    L.push('| view | draws | triangles | bucket hash |','|---|---:|---:|---|');
    for(const [v,x] of Object.entries(p.invariants.views))L.push(`| ${v} | ${x.draws} | ${x.triangles} | ${x.buckets} |`);
    L.push('',`Paths: ${Object.entries(p.invariants.paths).map(([k,v])=>`${k} ${v.hash}`).join(', ')}.`,'');
  }

  L.push('## Not measured','');
  for(const [name,p] of Object.entries(report.presets))
    if(p.unmeasured.length)L.push(`- ${name}: ${p.unmeasured.map(u=>`${u.name} (${u.reason})`).join('; ')}`);
  if(!Object.values(report.presets).some(p=>p.unmeasured.length))L.push('- Every module the presets build was built and stepped headless.');
  L.push('','Not replayed by the bench frame in any preset (so not measured):','');
  for(const [what,why] of NOT_REPLAYED)L.push(`- ${what}: ${why}.`);
  L.push('');

  if(report.stability){
    const st=report.stability,{frame,item}=st.tally;
    L.push('## Stability (two consecutive runs)','');
    L.push(`- Draws, triangles and invariant hashes identical: **${st.exact?'yes':'no'}**${st.exactDiffs.length?` (${st.exactDiffs.slice(0,10).join('; ')})`:''}.`);
    L.push(`- Frame-total medians within 10%: ${frame.within}/${frame.count}, within 25%: ${frame.within25}/${frame.count}${st.frameOutside.length?` (outside: ${st.frameOutside.join('; ')})`:''}.`);
    L.push(`- Per-system medians >= 0.05 ms within 10%: ${item.within}/${item.count}, within 25%: ${item.within25}/${item.count}${st.itemOutside.length?` (outside: ${st.itemOutside.slice(0,15).join('; ')})`:''}. Medians under 0.05 ms are timer noise and are not compared.`,'');
  }

  L.push('## Over the thresholds','');
  const over=report.overThreshold;
  const leaf=over.filter(o=>!/\(total\)/.test(o.name));
  L.push(`Items at >= ${THRESHOLD.median} ms median or >= ${THRESHOLD.p95} ms p95 per frame in Node. Totals (frame, tick, draw) are listed separately; nested items say what they are inside.`,'');
  if(leaf.length){
    L.push('| system | preset | path | median | p95 | max | crosses | x6 median | inside |','|---|---|---|---:|---:|---:|---|---|---|');
    for(const o of leaf)L.push(`| ${o.name} | ${o.preset} | ${o.path} | ${fmt(o.median)} | ${fmt(o.p95)} | ${fmt(o.max,2)} | ${o.reason} | ${fmt(o.median*X,2)} | ${o.nested??''} |`);
  }else L.push('None.');
  const totals=over.filter(o=>/\(total\)/.test(o.name));
  if(totals.length){
    const by={};for(const o of totals)(by[o.name]??=[]).push(`${o.preset}/${o.path} ${fmt(o.median)}/${fmt(o.p95)}`);
    L.push('','Totals over the thresholds (median/p95 ms):');
    for(const [k,v] of Object.entries(by))L.push(`- ${k}: ${v.join(', ')}`);
  }
  L.push('','### Questions the plan left open until P0','');
  L.push('| question | worst median ms (preset/path) | worst p95 ms (preset/path) | verdict |','|---|---|---|---|');
  for(const q of report.openQuestions)L.push(`| ${q.question} | ${q.median===null?'-':`${fmt(q.median)} (${q.medianAt})`} | ${q.p95===null?'-':`${fmt(q.p95)} (${q.p95At})`} | ${q.verdict} |`);
  L.push('');
  const rest=Object.entries(report.presets).map(([name,p])=>{
    const x=p.paths.find(q=>q.summary.struck);if(!x)return null;
    const r=x.summary.struck.byPhase.rest;if(!r)return `${name}: no rest phase`;
    const solver=x.items['RagdollSolver.step'];
    return `${name}: ${x.summary.struck.ragdollTookIt?`ragdoll took the body; the solver stepped on ${r.solverSteps} of ${r.frames} rest frames${solver?` (RagdollSolver.step max ${fmt(solver.max)} ms per frame)`:''}`:`primitive body (no ragdoll); StruckBody rest ${r.frames} frames`}`;
  }).filter(Boolean);
  if(rest.length)L.push(`Ragdoll and StruckBody at rest (plan 3b asks whether they still step at rest): ${rest.join('; ')}.`,'');
  return L.join('\n');
}

/** The open questions answered from the report. */
export function openQuestions(report){
  return OPEN_QUESTIONS.map(([question,pathOk,item])=>{
    let med=null,medAt='',p95=null,p95At='';
    for(const [preset,p] of Object.entries(report.presets))for(const path of p.paths){
      if(!pathOk(path.name))continue;
      for(const [name,s] of Object.entries(path.items)){
        if(typeof item==='string'?name!==item:!item.test(name))continue;
        if(med===null||s.median>med){med=s.median;medAt=`${preset}/${path.name}${typeof item==='string'?'':` ${name}`}`}
        if(p95===null||s.p95>p95){p95=s.p95;p95At=`${preset}/${path.name}${typeof item==='string'?'':` ${name}`}`}
      }
    }
    let verdict=med===null?'not measured (never ran on the paths)':
      med>=THRESHOLD.median||p95>=THRESHOLD.p95?`over threshold (${[med>=THRESHOLD.median&&'median',p95>=THRESHOLD.p95&&'p95'].filter(Boolean).join('+')})`:'under threshold: leave alone';
    let parts='';
    if(item==='tick (total)'&&med!==null){
      // A total: name its biggest parts on the worst path so the verdict points at a system.
      const [preset,pathName]=medAt.split('/'),path=report.presets[preset].paths.find(x=>x.name===pathName);
      parts=TICK_PARTS.map(n=>[n,path.items[n]?.median??0]).sort((a,b)=>b[1]-a[1]).slice(0,4).map(([n,v])=>`${n} ${fmt(v)}`).join(', ');
      const leafOver=TICK_PARTS.some(n=>Object.values(report.presets).some(p=>p.paths.some(x=>(x.items[n]?.median??0)>=THRESHOLD.median||(x.items[n]?.p95??0)>=THRESHOLD.p95)));
      verdict+=`; a total: ${parts}${leafOver?'':'; no single part crosses'}`;
    }
    return {question,median:med,medianAt:medAt,p95,p95At,verdict};
  });
}

/** Compares two reports: draws/triangles/hashes must match exactly; medians within 10%. */
export function compare(a,b){
  const exactDiffs=[],frameOutside=[],itemOutside=[],rows=[];
  const tally={frame:{count:0,within:0,within25:0},item:{count:0,within:0,within25:0}};
  for(const [preset,pa] of Object.entries(a.presets)){
    const pb=b.presets[preset];if(!pb)continue;
    for(const va of pa.views){
      const vb=pb.views.find(v=>v.name===va.name);if(!vb)continue;
      if(va.draws!==vb.draws||va.triangles!==vb.triangles)exactDiffs.push(`${preset}/${va.name} view ${va.draws}/${va.triangles} -> ${vb.draws}/${vb.triangles}`);
    }
    for(const [k,x] of Object.entries(pa.invariants.views)){
      const y=pb.invariants.views[k];
      if(!y||x.draws!==y.draws||x.triangles!==y.triangles||x.buckets!==y.buckets)exactDiffs.push(`${preset}/${k} invariant`);
    }
    for(const [k,x] of Object.entries(pa.invariants.paths))if(pb.invariants.paths[k]?.hash!==x.hash)exactDiffs.push(`${preset}/${k} path hash`);
    for(const xa of pa.paths){
      const xb=pb.paths.find(x=>x.name===xa.name);if(!xb)continue;
      for(const [name,sa] of Object.entries(xa.items)){
        const sb=xb.items[name];if(!sb)continue;
        const ratio=sb.median/Math.max(1e-9,sa.median);
        rows.push({preset,what:`${xa.name} ${name}`,a:sa.median,b:sb.median,ratio});
        const t=name==='frame (total)'?tally.frame:Math.max(sa.median,sb.median)>=.05?tally.item:null;
        if(!t)continue;
        t.count++;if(Math.abs(ratio-1)<=.25)t.within25++;if(Math.abs(ratio-1)<=.1)t.within++;
        else (name==='frame (total)'?frameOutside:itemOutside).push(`${preset}/${xa.name} ${name} ${fmt(sa.median)}->${fmt(sb.median)} (x${fmt(ratio,2)})`);
      }
    }
  }
  return {exact:exactDiffs.length===0,exactDiffs,tally,frameOutside,itemOutside,rows};
}

function compareText(c){
  const {frame,item}=c.tally;
  const L=[`Draws/triangles/hashes identical: ${c.exact?'yes':'NO'}`];
  for(const d of c.exactDiffs.slice(0,30))L.push(`  ${d}`);
  L.push(`Frame-total medians within 10%: ${frame.within}/${frame.count} (within 25%: ${frame.within25})`);
  for(const d of c.frameOutside)L.push(`  ${d}`);
  L.push(`Per-system medians (>= 0.05 ms) within 10%: ${item.within}/${item.count} (within 25%: ${item.within25})`);
  for(const d of c.itemOutside.slice(0,40))L.push(`  ${d}`);
  L.push('','delta (median ms before -> after, ratio):');
  for(const r of c.rows.filter(r=>r.what.endsWith('frame (total)')||Math.max(r.a,r.b)>=.1))
    L.push(`  ${r.preset.padEnd(12)} ${r.what.padEnd(52)} ${fmt(r.a).padStart(8)} -> ${fmt(r.b).padStart(8)}  x${fmt(r.ratio,2)}`);
  return L.join('\n');
}

async function main(){
  const o=args(process.argv.slice(2));
  if(o.help){process.stdout.write('npm run bench -- [--preset all|name[,name]] [--out file.json] [--md file.md] [--compare before.json] [--processes N (3)] [--rounds N per process (1)] [--write-fixture]\n');return}
  if(o.worker){await worker(o.worker,o.rounds,o.pathsOnly);return}
  const presets=o.preset==='all'?PRESETS:o.preset.split(',');
  for(const p of presets)if(!PRESETS.includes(p))throw new Error(`unknown preset ${p}; one of ${PRESETS.join(', ')}`);
  const started=performance.now();
  const report={meta:machine(),steps:600,warm:60,threshold:THRESHOLD,presets:{}};
  // Interleaved: process k of every preset, then process k+1, so slow minutes spread out.
  const extra=Object.fromEntries(presets.map(p=>[p,[]]));
  for(let k=0;k<o.processes;k++){
    for(const preset of presets){
      const a=performance.now();
      if(!o.quiet)process.stderr.write(`bench ${preset} ${k?'paths':'full'} ${k+1}/${o.processes} ...`);
      const result=spawnPreset(preset,{rounds:o.rounds,pathsOnly:k>0});
      if(k===0)report.presets[preset]=result;else extra[preset].push(result);
      if(!o.quiet)process.stderr.write(` ${((performance.now()-a)/1000).toFixed(1)} s\n`);
    }
  }
  for(const preset of presets)mergeProcesses(report.presets[preset],extra[preset]);
  report.processes=o.processes;report.rounds=o.rounds;
  report.meta.runSeconds=(performance.now()-started)/1000;
  report.notReplayed=NOT_REPLAYED.map(([what,why])=>({what,why}));
  report.overThreshold=overThreshold(report);
  report.openQuestions=openQuestions(report);
  if(o.compare){
    const before=JSON.parse(readFileSync(o.compare,'utf8'));
    const c=compare(before,report);
    report.stability={...c,rows:undefined,against:o.compare};
    process.stdout.write(compareText(c)+'\n');
  }
  if(o.out){mkdirSync(dirname(o.out),{recursive:true});writeFileSync(o.out,JSON.stringify(report,null,1))}
  if(o.md){mkdirSync(dirname(o.md),{recursive:true});writeFileSync(o.md,markdown(report))}
  if(o.writeFixture){writeFileSync(FIXTURE,JSON.stringify(fixtureOf(report),null,1)+'\n');process.stderr.write(`wrote ${FIXTURE}\n`)}
  if(!o.out&&!o.md&&!o.compare)process.stdout.write(markdown(report)+'\n');
  if(!o.quiet)process.stderr.write(`done in ${report.meta.runSeconds.toFixed(1)} s\n`);
}

if(process.argv[1]&&new URL(import.meta.url).pathname===process.argv[1])main().catch(e=>{console.error(e);process.exit(1)});
