import {launch,state} from './browser.mjs';
const url=process.argv[2],label=process.argv[3];
const b=await launch('swiftshader');const page=await b.newPage({viewport:{width:960,height:540},deviceScaleFactor:1});
await page.addInitScript(()=>{
  const log=window.__p={compile:[],link:[],up:{},tasks:[]};
  for(const C of [WebGL2RenderingContext,WebGLRenderingContext]){
    for(const n of ['compileShader','linkProgram']){const f=C.prototype[n];C.prototype[n]=function(...a){const t=performance.now();const v=f.apply(this,a);log[n==='compileShader'?'compile':'link'].push(performance.now()-t);return v}}
    for(const n of ['texImage2D','texSubImage2D','bufferData','texStorage2D']){const f=C.prototype[n];C.prototype[n]=function(...a){const t=performance.now();const v=f.apply(this,a);const o=log.up[n]??={n:0,ms:0};o.n++;o.ms+=performance.now()-t;return v}}
  }
  new PerformanceObserver(l=>{for(const e of l.getEntries())log.tasks.push([Math.round(e.startTime),Math.round(e.duration)])}).observe({type:'longtask',buffered:true});
});
const u=new URL(url);u.searchParams.set('verify','');u.searchParams.set('map','replica');
await page.goto(u.href,{waitUntil:'domcontentloaded'});
await page.locator('[data-action=new]').click({timeout:120000});
await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:120000});
await page.waitForFunction(()=>window.__game.replicaProof()?.resident.some(t=>t.colliders>0),null,{timeout:120000});
const t0=await page.evaluate(()=>performance.now());
const f0=(await state(page)).frames;
await page.waitForFunction(f=>window.__game.debug().frames>=f+12,f0,{timeout:120000});
const w0=await page.evaluate(()=>performance.now());
await page.waitForFunction(f=>window.__game.debug().frames>=f+60,f0,{timeout:120000});
const w1=await page.evaluate(()=>performance.now());
const r=await page.evaluate(()=>{const p=window.__p;const s=a=>a.reduce((x,y)=>x+y,0);return {compiles:p.compile.length,compileMs:s(p.compile),links:p.link.length,linkMs:s(p.link),up:p.up,tasks:p.tasks}});
const win=r.tasks.filter(([s])=>s>=w0&&s<=w1);
console.log(label,JSON.stringify({compiles:r.compiles,compileMs:+r.compileMs.toFixed(0),links:r.links,linkMs:+r.linkMs.toFixed(0),up:Object.fromEntries(Object.entries(r.up).map(([k,v])=>[k,[v.n,+v.ms.toFixed(0)]])),totalLongTasks:r.tasks.length,longTasksInWalkWindow:win,windowMs:Math.round(w1-w0),preWindowMs:Math.round(w0-t0)}));
await b.close();process.exit(0);
