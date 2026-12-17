#!/usr/bin/env node
import { strict as assert } from 'node:assert';
import { mkdir,readFile,writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { launch,state } from './browser.mjs';
import { installDriveGraphicsProbe } from './bench-replica-graphics.mjs';

const before=process.env.BASELINE_URL||'http://127.0.0.1:4389';
const after=process.env.REPLICA_URL||'http://127.0.0.1:4391';
const baselineMap=process.env.BASELINE_MAP||'legacy';
const candidateFirst=process.env.REPLICA_BENCH_ORDER==='candidate-first';
const browserMode=process.env.REPLICA_BENCH_BROWSER||'shared';
const preset=process.env.REPLICA_PRESET||'low';
const mode=process.env.VERIFY_RENDERER||'swiftshader';
const viewport={width:Number(process.env.VIEW_WIDTH||960),height:Number(process.env.VIEW_HEIGHT||540)};
const count=Number(process.env.REPLICA_BENCH_FRAMES||90);
const route=Number(process.env.REPLICA_BENCH_METRES||0);
const sidewalkWalk=process.env.REPLICA_BENCH_SIDEWALK==='1';
const diagnostics=process.env.REPLICA_BENCH_DIAGNOSTICS==='1';
const browserTrace=process.env.REPLICA_BENCH_CHROMIUM_TRACE==='1';
const observeFrames=diagnostics||browserTrace;
const frameUploads=diagnostics&&process.env.REPLICA_BENCH_FRAME_UPLOADS==='1';
const driveGraphics=diagnostics&&process.env.REPLICA_BENCH_DRIVE_GRAPHICS==='1';
const presentation=process.env.REPLICA_BENCH_PRESENTATION==='1';
const tryDesynchronized=process.env.REPLICA_BENCH_CANDIDATE_DESYNCHRONIZED==='1';
const screenshotOrder=process.env.REPLICA_BENCH_SCREENSHOT_ORDER||'before';
const poseMode=process.env.REPLICA_BENCH_POSE||'native';
const fixedPose=['native','manifest'].includes(poseMode)?null:poseMode.split(',').map(Number);
const out=resolve(process.env.OUTPUT_DIR||'artifacts/replica-performance');
assert.ok(baselineMap==='legacy'||baselineMap==='replica','BASELINE_MAP must be legacy or replica');
assert.ok(browserMode==='shared'||browserMode==='fresh','REPLICA_BENCH_BROWSER must be shared or fresh');
assert.ok(!sidewalkWalk||baselineMap==='replica','The sidewalk benchmark requires two replica builds');
assert.ok(Number.isInteger(count)&&count>0,'REPLICA_BENCH_FRAMES must be a positive integer');
assert.ok(screenshotOrder==='before'||screenshotOrder==='after',
  'REPLICA_BENCH_SCREENSHOT_ORDER must be before or after');
assert.ok(!fixedPose||fixedPose.length===3&&fixedPose.every(Number.isFinite),
  'REPLICA_BENCH_POSE must be native, manifest or x,z,yaw');
await mkdir(out,{recursive:true});

const walkMetres=14;
const sidewalk=sidewalkWalk?JSON.parse(await readFile(new URL('../public/replica/v1/navigation/0_-1.json',import.meta.url),'utf8'))
  .sidewalks.find(segment=>segment.id===12289&&segment.kind==='sidewalk'):null;
assert.ok(!sidewalkWalk||sidewalk,'The replica sidewalk route must be present');
const walkPose=sidewalk?[
  sidewalk.a[0]+(sidewalk.b[0]-sidewalk.a[0])*.28,
  sidewalk.a[1]+(sidewalk.b[1]-sidewalk.a[1])*.28,
  Math.atan2(sidewalk.b[0]-sidewalk.a[0],sidewalk.b[1]-sidewalk.a[1]),
]:null;

const sample=(page,phase)=>page.evaluate(({count,phase,browserTrace,observeFrames})=>new Promise(resolve=>{
  const intervalsMs=[];
  const trace=[];
  const start=performance.now();
  if(browserTrace)performance.mark(`replica-${phase}-start`);
  let prior=0;
  function next(t){
    if(observeFrames)trace.push({at:t,observedAt:performance.now()});
    if(prior)intervalsMs.push(t-prior);
    prior=t;
    if(intervalsMs.length<count){requestAnimationFrame(next);return}
    const sorted=intervalsMs.toSorted((a,b)=>a-b);
    if(browserTrace)performance.mark(`replica-${phase}-finish`);
    resolve({frames:count,intervalsMs,averageMs:intervalsMs.reduce((a,b)=>a+b,0)/count,
      p95Ms:sorted[Math.ceil(count*.95)-1],maxMs:sorted.at(-1),window:[start,performance.now()],
      ...(observeFrames?{trace}:{})});
  }
  requestAnimationFrame(next);
}),{count,phase,browserTrace,observeFrames});

// Keep the unmodified before-capture benchmark as the default. A separately
// labelled control captures after reading the scored animation intervals.
async function captureBenchmarkImage(page,which,phase){
  const mark=suffix=>observeFrames?page.evaluate(name=>performance.mark(name).startTime,`replica-${phase}-${suffix}`):null;
  const startedAt=await mark('screenshot-start');
  const tick=performance.now();
  await page.screenshot({path:resolve(out,`${which}-${phase}.jpg`),quality:87,timeout:90_000});
  const wallMs=performance.now()-tick;
  const finishedAt=await mark('screenshot-finish');
  return {wallMs,...(observeFrames?{startedAt,finishedAt}:{})};
}

async function armStationaryProbe(page,phase){
  await page.evaluate(phase=>new Promise(resolve=>{
    const startedAt=performance.mark(`replica-${phase}-observer-start`).startTime;
    const frames=[];
    let request;
    const sample=at=>{
      frames.push({at,observedAt:performance.now()});
      request=requestAnimationFrame(sample);
      if(frames.length===1)resolve();
    };
    request=requestAnimationFrame(sample);
    window.replicaBenchStopStationaryProbe=()=>{
      cancelAnimationFrame(request);
      delete window.replicaBenchStopStationaryProbe;
      return {startedAt,finishedAt:performance.mark(`replica-${phase}-observer-finish`).startTime,frames};
    };
  }),phase);
}

function intervalWindow(frames,index){
  const {at:start}=frames[index],{at:end,observedAt}=frames[index+1];
  return {index,ms:end-start,start,end,observedAt};
}

function longestWindows(frames){
  return frames.slice(1).map((_,index)=>intervalWindow(frames,index)).sort((a,b)=>b.ms-a.ms).slice(0,3);
}

const uploadsByFrame=(page,frames)=>page.evaluate(frames=>window.replicaBenchUploadsByFrame(frames),frames);

async function stationaryEvents(page,loop,screenshot){
  const observer=await page.evaluate(()=>new Promise(resolve=>{
    // Record the release from capture too. These frames are outside the sample.
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve(window.replicaBenchStopStationaryProbe())));
  }));
  assert.ok(observer.frames[0]?.observedAt<=screenshot.startedAt,'The observer started before the screenshot');
  assert.ok(screenshotOrder==='before'?screenshot.finishedAt<=loop.window[0]:loop.window[1]<=screenshot.startedAt,
    'The screenshot and the scored sample follow the declared order');
  const firstFrame=intervalWindow(loop.trace,0);
  const longestFrames=longestWindows(loop.trace);
  return {observer,firstFrame,longestFrames,...(frameUploads?{uploadsByFrame:await uploadsByFrame(page,loop.trace)}:{}),
    ...(diagnostics?await page.evaluate(({observer,screenshot,firstFrame,longestFrames})=>{
    const details=window.replicaBenchEvents;
    const expand=frame=>({...frame,...details(frame.start,frame.observedAt)});
    return {firstFrame:expand(firstFrame),longestFrames:longestFrames.map(expand),
      captureEvents:details(screenshot.startedAt,screenshot.finishedAt),
      observerEvents:details(observer.startedAt,observer.finishedAt)};
  },{observer,screenshot,firstFrame,longestFrames}):{})};
}

// In route mode both builds cover the same odometer interval. The different
// number of animation frames between those endpoints is part of the result.
const drawLog=process.env.REPLICA_BENCH_DRAWLOG==='1';
const sampleRoute=(page,metres)=>page.evaluate(({metres,diagnostics,browserTrace,drawLog})=>new Promise((resolve,reject)=>{
  const samples=[],drawsSeen=[];
  const trace=[];
  const start=window.__game.debug();
  const first=performance.now();
  if(browserTrace)performance.mark('replica-route-start');
  let prior=0;
  function step(now){
    if(prior)samples.push(now-prior);
    prior=now;
    const current=window.__game.debug();
    if(drawLog){const proof=window.__game.replicaProof();const near=proof.vehicles.filter(v=>Math.hypot(v.x-current.x,v.z-current.z)<90).map(v=>v.kind[0]+v.id+':'+Math.round(Math.hypot(v.x-current.x,v.z-current.z)));drawsSeen.push([current.draws,current.triangles,Math.round(current.x),Math.round(current.z),proof.resident.map(r=>r.id+r.lod[0]).join(' '),near.join(','),window.__drawByProgram?window.__drawByProgram():null]);}
    if(diagnostics)trace.push({at:now,observedAt:performance.now(),frame:current.frames,simulationSeconds:current.simulationSeconds,
      x:current.x,z:current.z,odometer:current.odometer,draws:current.draws,triangles:current.triangles,
      width:current.width,height:current.height});
    if(current.odometer-start.odometer>=metres){
      if(browserTrace)performance.mark('replica-route-finish');
      const sorted=samples.toSorted((a,b)=>a-b);
      resolve({frames:samples.length,averageMs:samples.reduce((total,ms)=>total+ms,0)/samples.length,
        p95Ms:sorted[Math.ceil(samples.length*.95)-1],maxMs:sorted.at(-1),
        start:[start.x,start.z],end:[current.x,current.z],metres:current.odometer-start.odometer,
        intervalsMs:samples,renderTiming:current.renderTiming,
        ...(drawLog?{drawsSeen}:{}),
        ...(diagnostics?{trace,window:[first,performance.now()]}:{})});
    }else if(now-first>90000)reject(new Error('The courier did not finish the measured route'));
    else requestAnimationFrame(step);
  }
  requestAnimationFrame(step);
}),{metres,diagnostics,browserTrace,drawLog});

// Read the already initialized context between samples. Querying the GPU or
// traversing scene textures in the timed callback would change the workload.
const presentationState=page=>page.evaluate(()=>{
  const canvas=document.querySelector('#world');
  const gl=canvas.getContext('webgl2');
  if(!gl)throw new Error('The benchmark requires the game WebGL2 context');
  const {draws,triangles,textures,textureBytes}=window.__game.worldStats();
  const {frames,renderTiming}=window.__game.debug();
  const rect=canvas.getBoundingClientRect();
  return {attributes:gl.getContextAttributes(),buffer:[gl.drawingBufferWidth,gl.drawingBufferHeight],
    canvas:[canvas.width,canvas.height],css:[rect.width,rect.height],frames,draws,triangles,
    reachableTextures:textures,estimatedTextureBytes:textureBytes,renderTiming};
});

async function walkSidewalk(page,which){
  assert.ok(await page.evaluate(pose=>window.__game.replicaTravel(...pose),walkPose));
  const frame=(await state(page)).frames;
  await page.waitForFunction(f=>window.__game.debug().frames>=f+12,frame,{timeout:120_000});
  const initial=await state(page);
  assert.deepEqual([initial.x,initial.z,initial.viewYaw],walkPose);
  assert.ok(!initial.inVehicle,'The sidewalk sample must start on foot');
  await page.keyboard.down('w');
  let walk;
  try {
    walk=await page.evaluate(({pose,metres,observeFrames,browserTrace})=>new Promise((resolve,reject)=>{
      const intervalsMs=[];
      const trace=[];
      const [startX,startZ,yaw]=pose;
      const alongX=Math.sin(yaw),alongZ=Math.cos(yaw);
      const started=performance.now();
      if(browserTrace)performance.mark('replica-sidewalk-start');
      let prior,maxCrossTrack=0;
      function step(now){
        if(prior!==undefined)intervalsMs.push(now-prior);
        prior=now;
        const here=window.__game.debug();
        if(observeFrames)trace.push({at:now,observedAt:performance.now(),frame:here.frames,
          simulationSeconds:here.simulationSeconds,draws:here.draws,triangles:here.triangles});
        if(here.inVehicle||here.screen!=='playing'){
          reject(new Error('The sidewalk sample must stay in on-foot gameplay'));
          return;
        }
        const x=here.x-startX,z=here.z-startZ;
        const progress=x*alongX+z*alongZ;
        maxCrossTrack=Math.max(maxCrossTrack,Math.abs(x*alongZ-z*alongX));
        if(progress>=metres){
          const sorted=intervalsMs.toSorted((a,b)=>a-b);
          if(browserTrace)performance.mark('replica-sidewalk-finish');
          resolve({frames:intervalsMs.length,intervalsMs,metres:progress,maxCrossTrack,
            start:[startX,startZ],end:[here.x,here.z],draws:here.draws,triangles:here.triangles,
            averageMs:intervalsMs.reduce((total,ms)=>total+ms,0)/intervalsMs.length,
            p95Ms:sorted[Math.ceil(sorted.length*.95)-1],maxMs:sorted.at(-1),
            ...(observeFrames?{trace,window:[started,performance.now()]}:{})});
        }else if(now-started>45_000)reject(new Error(`Keyboard walk stopped ${progress.toFixed(2)} m from its start`));
        else requestAnimationFrame(step);
      }
      requestAnimationFrame(step);
    }),{pose:walkPose,metres:walkMetres,observeFrames,browserTrace});
  }finally{await page.keyboard.up('w');}
  if(frameUploads)walk.uploadsByFrame=await uploadsByFrame(page,walk.trace);
  const reasons=[];
  if(walk.frames<=30)reasons.push('30 or fewer measured intervals');
  if(walk.maxCrossTrack>=1.5)reasons.push('1.5 m or more from the sidewalk line');
  if(reasons.length){
    walk.rejectionReasons=reasons;
    await writeFile(resolve(out,`${which}-sidewalk-rejected.json`),JSON.stringify(walk,null,2));
  }
  return walk;
}

async function cpuCounters(){
  try{
    const stat=await readFile('/sys/fs/cgroup/cpu.stat','utf8');
    return Object.fromEntries(stat.trim().split('\n').map(row=>{
      const [key,value]=row.split(' ');
      return [key,Number(value)];
    }));
  }catch(error){
    if(['ENOENT','EACCES','EPERM'].includes(error.code))return null;
    throw error;
  }
}

async function startChromiumTrace(page){
  const session=await page.context().newCDPSession(page);
  await session.send('Profiler.enable');
  await session.send('Profiler.setSamplingInterval',{interval:1000});
  await session.send('Tracing.start',{transferMode:'ReturnAsStream',categories:
    'blink.user_timing,devtools.timeline,gpu,benchmark,cc,viz,v8,disabled-by-default-v8.gc'});
  await session.send('Profiler.start');
  return async which=>{
    const { profile }=await session.send('Profiler.stop');
    const complete=new Promise(resolve=>session.once('Tracing.tracingComplete',resolve));
    await session.send('Tracing.end');
    const { stream }=await complete;
    const chunks=[];
    for(;;){
      const { data,eof,base64Encoded }=await session.send('IO.read',{handle:stream});
      chunks.push(Buffer.from(data,base64Encoded?'base64':'utf8'));
      if(eof)break;
    }
    await session.send('IO.close',{handle:stream});
    await session.detach();
    await Promise.all([
      writeFile(resolve(out,`${which}.trace.json`),Buffer.concat(chunks)),
      writeFile(resolve(out,`${which}.cpuprofile`),JSON.stringify(profile)),
    ]);
  };
}

async function observeStalls(page){
  await page.addInitScript(trackFrames=>{
    const tasks=[],animationFrames=[],graphics=[],uploads=[];
    function uploadBytes(name,args){
      const data=args[name==='bufferData'?1:2];
      if(typeof data==='number')return data;
      if(!data||typeof data.byteLength!=='number')return 0;
      const unit=data.BYTES_PER_ELEMENT??1;
      return args[4]>0?args[4]*unit:Math.max(0,data.byteLength-(args[3]??0)*unit);
    }
    if(PerformanceObserver.supportedEntryTypes.includes('longtask')){
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries())tasks.push({at:entry.startTime,ms:entry.duration});
      }).observe({type:'longtask',buffered:true});
    }
    if(PerformanceObserver.supportedEntryTypes.includes('long-animation-frame')){
      new PerformanceObserver(list=>{
        for(const entry of list.getEntries())animationFrames.push({at:entry.startTime,ms:entry.duration,
          renderStart:entry.renderStart,styleAndLayoutStart:entry.styleAndLayoutStart,blockingDuration:entry.blockingDuration});
      }).observe({type:'long-animation-frame',buffered:true});
    }
    for(const Context of [WebGLRenderingContext,WebGL2RenderingContext]){
      const shaderNames=new WeakMap();
      const shaderSource=Context.prototype.shaderSource;
      Context.prototype.shaderSource=function(shader,source){
        const prefix=source.slice(0,3500);
        const label=prefix.match(/^#define SHADER_NAME (.+)$/m)?.[1]?.trim()||prefix.match(/^#define SHADER_TYPE (.+)$/m)?.[1]?.trim();
        let hash=2166136261;
        for(let i=0;i<source.length;i++)hash=Math.imul(hash^source.charCodeAt(i),16777619);
        const layout=source.includes('actorMatrix()')?'actor':source.includes('plantCentreWorld')?'woodland impostor':
          source.includes('replicaWindTime')?'woodland detail or crossed':'other';
        shaderNames.set(shader,{shader:label,hash:(hash>>>0).toString(16),layout,
          defines:prefix.match(/^#define (?:USE_|DOUBLE_SIDED|TONE_MAPPING|NUM_DIR_LIGHTS|NUM_HEMI_LIGHTS)[^\n]*/gm)??[]});
        return Reflect.apply(shaderSource,this,[shader,source]);
      };
      for(const name of ['compileShader','linkProgram','getProgramInfoLog','getShaderInfoLog','getProgramParameter','getShaderParameter','getActiveAttrib','getActiveUniform']){
        const call=Context.prototype[name];
        Context.prototype[name]=function(...args){
          const at=performance.now();
          const value=Reflect.apply(call,this,args);
          const ms=performance.now()-at;
          if(name==='compileShader'||name==='linkProgram'||ms>3)graphics.push({name,at,ms,...shaderNames.get(args[0])});
          return value;
        };
      }
      for(const name of ['bufferData','bufferSubData','texImage2D','texSubImage2D','texStorage2D',
        'compressedTexImage2D','compressedTexSubImage2D','copyTexImage2D','copyTexSubImage2D',
        'texImage3D','texSubImage3D','texStorage3D','compressedTexImage3D','compressedTexSubImage3D','copyTexSubImage3D']){
        const call=Context.prototype[name];
        if(!call)continue;
        Context.prototype[name]=function(...args){
          const at=performance.now(),value=Reflect.apply(call,this,args);
          const ms=performance.now()-at;
          if(trackFrames&&(name==='bufferData'||name==='bufferSubData')){
            const kind=args[0]===this.ELEMENT_ARRAY_BUFFER?'indices':args[0]===this.ARRAY_BUFFER?'vertices':'other';
            uploads.push({name,at,ms,kind,bytes:uploadBytes(name,args)});
          }else uploads.push({name,at,ms});
          return value;
        };
      }
    }
    if(trackFrames)window.replicaBenchUploadsByFrame=frames=>{
      let next=0;
      return frames.slice(1).map((right,index)=>{
        const left=frames[index],buckets={};
        while(next<uploads.length&&uploads[next].at<left.observedAt)next++;
        while(next<uploads.length&&uploads[next].at<right.observedAt){
          const event=uploads[next++];
          const entry=buckets[event.kind??'texture']??={calls:0,bytes:0,submitMs:0};
          entry.calls++;
          entry.bytes+=event.bytes??0;
          entry.submitMs+=event.ms;
        }
        return {index,intervalMs:right.at-left.at,uploads:buckets};
      });
    };
    window.replicaBenchEvents=(start,end)=>({
      tasks:tasks.filter(event=>event.at<end&&event.at+event.ms>=start),
      animationFrames:animationFrames.filter(event=>event.at<end&&event.at+event.ms>=start),
      graphics:graphics.filter(event=>event.at<end&&event.at+event.ms>=start),
      uploads:uploads.filter(event=>event.at<end&&event.at+event.ms>=start).reduce((summary,event)=>{
        const info=summary[event.name]??={calls:0,totalMs:0,maxMs:0,peakAt:0};
        info.calls++;
        info.totalMs+=event.ms;
        if(event.ms>info.maxMs){info.maxMs=event.ms;info.peakAt=event.at}
        return summary;
      },{}),
      resources:performance.getEntriesByType('resource')
        .filter(entry=>entry.startTime<end&&entry.responseEnd>=start)
        .map(entry=>({path:new URL(entry.name).pathname,at:entry.startTime,ms:entry.duration,bytes:entry.transferSize})),
    });
  },frameUploads);
}

async function compare(browser,which,url,map){
  const page=await browser.newPage({viewport,deviceScaleFactor:1});
  const errors=[];
  const richAssetRequests=[];
  if(tryDesynchronized&&which==='after')await page.addInitScript(()=>{
    // The context attribute is fixed at creation. Test the same app build on
    // both sides and alter only the world canvas's initial WebGL2 request.
    const getContext=HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext=function(kind,options){
      if(kind==='webgl2'&&this.id==='world'&&options){
        return Reflect.apply(getContext,this,[kind,{...options,desynchronized:true}]);
      }
      return Reflect.apply(getContext,this,arguments);
    };
  });
  if(diagnostics)await observeStalls(page);
  if(driveGraphics)await page.addInitScript(installDriveGraphicsProbe);
  if(drawLog)await page.addInitScript(()=>{
    // Diagnostic only (REPLICA_BENCH_DRAWLOG=1): count draw calls per shader program between reads.
    const counts={},labels=new WeakMap();let n=0,current=null;
    window.__drawByProgram=()=>{const out={...counts};for(const k in counts)delete counts[k];return out};
    for(const C of [WebGL2RenderingContext,WebGLRenderingContext]){
      const useProgram=C.prototype.useProgram;
      C.prototype.useProgram=function(p){current=p;return useProgram.call(this,p)};
      for(const name of ['drawElements','drawArrays','drawElementsInstanced','drawArraysInstanced','drawRangeElements']){
        const orig=C.prototype[name];if(!orig)continue;
        C.prototype[name]=function(...a){
          if(current){let l=labels.get(current);if(!l){
            const sh=this.getAttachedShaders(current)||[];const v=sh.map(x=>this.getShaderSource(x)||'').join('|');
            l='p'+(++n)+':'+(v.match(/replicaWindTime/)?'trees':'')+(v.match(/instanceMatrix/)?'inst':'')+(v.match(/replicaGround/)?'ground':'')+(v.match(/skinning|boneTexture/)?'skin':'')+':'+v.length;labels.set(current,l)}
            counts[l]=(counts[l]||0)+1}
          return orig.apply(this,a)};
      }
    }
  });
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',request=>{
    const {pathname}=new URL(request.url());
    if(/\/(?:vehicles|characters|ortho-detail)\//.test(pathname)||
      /\/replica\/v1\/(?:architecture|parcels)\//.test(pathname)||
      /\/assets\/meshopt_decoder[.-]/.test(pathname))richAssetRequests.push(pathname);
  });
    page.on('console',message=>{
      if(message.type()==='error'&&/THREE\.WebGLProgram|GLSL|Shader Error/i.test(message.text()))errors.push(message.text());
    });
  try {
    const address=new URL(url);
    address.searchParams.set('verify','');
    address.searchParams.set('map',map);
    if(preset==='auto')address.searchParams.delete('quality');
    else address.searchParams.set('quality',preset);
    const navigationStart=performance.now();
    await page.goto(address.href,{waitUntil:'domcontentloaded',timeout:120_000});
    const domReady=performance.now();
    await page.locator('[data-action=new]').click({timeout:120_000});
    await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:120_000});
    const playing=performance.now();
    const startup={navigationToPlayingMs:playing-navigationStart,titleToPlayingMs:playing-domReady};
    const isReplica=map==='replica';
    if(isReplica){
      await page.waitForFunction(()=>window.__game.replicaProof()?.resident.some(tile=>tile.colliders>0),null,{timeout:120_000});
    }
    const read=async name=>{
      const first=(await state(page)).frames;
      await page.waitForFunction(f=>window.__game.debug().frames>=f+12,first,{timeout:120_000});
      if(observeFrames)await armStationaryProbe(page,name);
      let screenshot=screenshotOrder==='before'?await captureBenchmarkImage(page,which,name):null;
      const loop=await sample(page,name);
      const {draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height,x,z,viewYaw,renderTiming}=await state(page);
      screenshot??=await captureBenchmarkImage(page,which,name);
      const timeline=observeFrames?await stationaryEvents(page,loop,screenshot):null;
      return {...loop,draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height,pose:[x,z,viewYaw],renderTiming,
        screenshot,...(timeline?{timeline}:{})};
    };
    if(isReplica&&poseMode!=='native'){
      // Same camera on both builds: the manifest spawn or a supplied second pose.
      const reached=await page.evaluate(async fixed=>{
        const {at,yaw}=window.__game.replicaProof().spawn;
        const [x,z,view]=fixed??[at[0],at[1],yaw];
        return window.__game.replicaTravel(x,z,view);
      },fixedPose);
      assert.ok(reached,'both builds must reach the comparison pose');
      await page.waitForFunction(()=>window.__game.replicaProof()?.resident.some(tile=>tile.colliders>0),null,{timeout:120_000});
    }
    const residency=()=>page.evaluate(()=>{
      const proof=window.__game.replicaProof();
      return proof?{streaming:proof.streaming,resident:proof.resident}:null;
    });
    const stopChromiumTrace=browserTrace?await startChromiumTrace(page):null;
    const walkResident=diagnostics&&isReplica?await residency():null;
    const walk=await read('square');
    if(diagnostics){
      walk.diagnostics={...await page.evaluate(([start,end])=>window.replicaBenchEvents(start,end),walk.window),
        residentBefore:walkResident,residentAfter:isReplica?await residency():null};
    }
    const keyboardWalk=walkPose?await walkSidewalk(page,which):null;
    if(isReplica&&walk.graphicsPreset==='low')assert.equal(richAssetRequests.length,0,'Low skips rich replica assets');
    if(isReplica){
      const position=await page.evaluate(()=>window.__game.replicaProof());
      const nearest=position.vehicles.filter(vehicle=>vehicle.kind==='Courier'&&vehicle.id===12)[0];
      assert.ok(nearest,'the starter Courier is parked in the replica');
      await page.evaluate(({x,z,yaw})=>window.__game.replicaTravel(x+Math.cos(yaw)*2.1,z-Math.sin(yaw)*2.1,yaw),nearest);
    }
    await page.keyboard.press('e');
    await page.waitForFunction(()=>window.__game.debug().inVehicle,null,{timeout:25_000});
    const initial=await state(page);
    const probePresentation=presentation||tryDesynchronized;
    const presentationBefore=probePresentation?await presentationState(page):null;
    const residentBefore=diagnostics&&isReplica?await residency():null;
    const cpuBefore=diagnostics?await cpuCounters():null;
    if(driveGraphics)await page.evaluate(()=>window.replicaBenchStartDriveGraphics());
    const firstThrottle=diagnostics||browserTrace?await page.evaluate(()=>performance.mark('replica-throttle-input').startTime):null;
    await page.keyboard.down('w');
    let drive;
    try{
      await page.waitForFunction(d=>window.__game.debug().odometer>d+.65,initial.odometer,{timeout:30_000});
      if(route){
        const loop=await sampleRoute(page,route);
        const {draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height}=await state(page);
        drive={...loop,draws,triangles,adapter,graphicsPreset,softwareRenderer,width,height};
      }else drive=await read('driving');
    }finally{await page.keyboard.up('w')}
    const end=await state(page);
    if(probePresentation)drive.presentation={before:presentationBefore,after:await presentationState(page)};
    if(diagnostics&&route){
      const cpuAfter=await cpuCounters();
      const cpu=cpuBefore&&cpuAfter?Object.fromEntries(Object.entries(cpuAfter).map(([key,value])=>[key,value-cpuBefore[key]])):null;
      const events=await page.evaluate(([start,end])=>({
        ...window.replicaBenchEvents(start,end),
        shadersBeforeDrive:window.replicaBenchEvents(0,start).graphics.filter(event=>event.name==='compileShader'),
      }),drive.window);
      const windows=drive.intervalsMs.map((ms,i)=>({ms,start:drive.trace[i].at,end:drive.trace[i+1].observedAt}))
        .sort((a,b)=>b.ms-a.ms).slice(0,3);
      const phases=await page.evaluate(({first,measured,windows})=>({
        inputToMeasuredRoute:window.replicaBenchEvents(first,measured),
        longestFrames:windows.map(frame=>({...frame,...window.replicaBenchEvents(frame.start,frame.end)})),
      }),{first:firstThrottle,measured:drive.window[0],windows});
      drive.diagnostics={...events,...phases,cpu,residentBefore,residentAfter:isReplica?await residency():null,
        ...(frameUploads?{uploadsByFrame:await uploadsByFrame(page,drive.trace)}:{}),
        ...(driveGraphics?{driveGraphics:await page.evaluate(frames=>window.replicaBenchStopDriveGraphics(frames),drive.trace)}:{})};
    }
    await stopChromiumTrace?.(which);
    if(route)await page.screenshot({path:resolve(out,`${which}-driving.jpg`),quality:87,timeout:90_000});
    assert.ok(end.odometer>initial.odometer+.65,'car travelled under real throttle input');
    assert.deepEqual(errors,[]);
    if(isReplica&&drive.graphicsPreset==='low')assert.equal(richAssetRequests.length,0,'low driving skips rich replica assets');
    return {startup,walk,drive,...(keyboardWalk?{keyboardWalk}:{}),metres:end.odometer-initial.odometer,richAssetRequests};
  } finally {await page.close();}
}

const sharedBrowser=browserMode==='shared'?await launch(mode):null;
async function runBuild(which,url,map){
  if(sharedBrowser)return compare(sharedBrowser,which,url,map);
  const browser=await launch(mode);
  try{return await compare(browser,which,url,map);}
  finally{await browser.close();}
}
try{
  const tests={
    baseline:()=>runBuild('before',before,baselineMap),
    replica:()=>runBuild('after',after,'replica'),
  };
  const results={
    renderer:mode,preset,viewport,baselineMap,poseMode,screenshotOrder,browserMode,order:candidateFirst?'candidate-first':'baseline-first',
    ...(tryDesynchronized?{candidateContextRequest:{desynchronized:true}}:{}),
    ...(route?{routeMetres:route}:{}),
    ...(walkPose?{sidewalkRoute:{tile:'0_-1',id:12289,pose:walkPose,metres:walkMetres}}:{}),
  };
  for(const key of candidateFirst?['replica','baseline']:['baseline','replica']){
    try{results[key]=await tests[key]();}
    catch(error){
      await writeFile(resolve(out,'partial-results.json'),JSON.stringify(results,null,2));
      throw error;
    }
  }
  assert.equal(results.baseline.walk.adapter,results.replica.walk.adapter);
  if(walkPose){
    const {baseline,replica}=results;
    const endpointDifference=Math.hypot(baseline.keyboardWalk.end[0]-replica.keyboardWalk.end[0],
      baseline.keyboardWalk.end[1]-replica.keyboardWalk.end[1]);
    results.sidewalkValidation={endpointDifference,
      valid:endpointDifference<.75&&!baseline.keyboardWalk.rejectionReasons&&!replica.keyboardWalk.rejectionReasons};
  }
  assert.equal(results.baseline.walk.width,results.replica.walk.width);
  assert.equal(results.baseline.walk.height,results.replica.walk.height);
  if(baselineMap==='replica'&&poseMode!=='native'){
    assert.deepEqual(results.baseline.walk.pose,results.replica.walk.pose,'matched walk pose');
  }
  await writeFile(resolve(out,'results.json'),JSON.stringify(results,null,2));
  console.log(JSON.stringify(results,null,2));
  if(results.sidewalkValidation){
    assert.ok(results.sidewalkValidation.endpointDifference<.75,'Both keyboard walks reach the same sidewalk endpoint');
    assert.ok(results.sidewalkValidation.valid,
      'At least one keyboard walk was rejected. Both sides and the rejection reasons are recorded.');
  }
} finally{await sharedBrowser?.close();}
