// Run against a local production preview. CPU percent is summed across
// Chromium processes, where one fully occupied core is 100%. RSS includes
// shared pages. Apple GPU utilization is system-wide, not process-specific.
import {execFileSync} from 'node:child_process';
import {setTimeout as delay} from 'node:timers/promises';
import {launch,observe,url} from './browser.mjs';

const mean = values => values.length ? values.reduce((a,b)=>a+b,0)/values.length : null;
const mib = 1024**2;
function systemGpu(){
  if(process.platform!=='darwin')return;
  const stats=execFileSync('ioreg',['-r','-c','IOAccelerator','-l'],{encoding:'utf8',maxBuffer:8*mib});
  const value=stats.match(/"Device Utilization %"=(\d+)/);
  if(value)return Number(value[1]);
}
function rssMiB(processes){
  if(process.platform==='win32')return;
  const list=processes.map(p=>p.id).join(',');
  const rss=execFileSync('ps',['-o','rss=','-p',list],{encoding:'utf8'});
  return rss.trim().split(/\s+/).reduce((n,k)=>n+Number(k),0)/1024;
}

async function measure(origin){
  const browser=await launch();
  try{
    const session=await browser.newBrowserCDPSession();
    const processes=async()=> (await session.send('SystemInfo.getProcessInfo')).processInfo;
    const page=await browser.newPage({viewport:{width:960,height:540},deviceScaleFactor:2});
    const observer=observe(page);
    const glWarnings=new Set();
    page.on('console',message=>{
      if(message.type()==='warning'&&/GL_INVALID|WebGL: INVALID|GL_OUT_OF_MEMORY/.test(message.text()))
        glWarnings.add(message.text());
    });
    const cdp=await page.context().newCDPSession(page);
    await page.goto(new URL('/?verify&map=replica&quality=high',origin).href);
    await page.locator('[data-action=new]').click({timeout:90000});
    await page.waitForFunction(()=>window.__game.debug().screen==='playing',null,{timeout:90000});
    const read=()=>page.evaluate(()=>{
      const {frames,width,height,adapter,draws,triangles,renderTiming}=window.__game.debug();
      return {frames,width,height,adapter,draws,triangles,renderTiming};
    });
    const warmed=(await read()).frames+180;
    await page.waitForFunction(n=>window.__game.debug().frames>=n,warmed,{timeout:90000});
    const initial=await read(),start=await processes(),t=performance.now();
    const rss=[],gpu=[],heap=[],buffers=[],timers=[];
    for(let i=0;i<16;i++){
      await delay(400);
      const memory=await cdp.send('Runtime.getHeapUsage');
      heap.push(memory.usedSize/mib);
      if(memory.backingStorageSize!=null)buffers.push(memory.backingStorageSize/mib);
      const current=await read();
      if(current.renderTiming.gpuMs!=null)timers.push(current.renderTiming.gpuMs);
      const size=rssMiB(await processes()),busy=systemGpu();
      if(size!=null)rss.push(size);
      if(busy!=null)gpu.push(busy);
    }
    const end=await processes(),elapsed=(performance.now()-t)/1000,final=await read();
    const seconds=end.reduce((sum,p)=>sum+p.cpuTime-(start.find(q=>q.id===p.id)?.cpuTime??0),0);
    const frames=final.frames-initial.frames;
    console.log(JSON.stringify({origin,...final,glWarnings:[...glWarnings],frames,elapsed,fps:frames/elapsed,cpuPercent:seconds*100/elapsed,
      cpuMsPerFrame:seconds*1000/frames,systemGpuPercent:mean(gpu),gpuMs:mean(timers),
      rssMiB:mean(rss),peakRssMiB:rss.length?Math.max(...rss):null,jsHeapMiB:mean(heap),backingMiB:mean(buffers)}));
    if(observer.errors.length)throw Error(observer.errors.join('\n'));
    const external=observer.externalRequests.find(request=>new URL(request).origin!==new URL(origin).origin);
    if(external)throw Error('Unexpected request: '+external);
    await page.close();
  } finally {await browser.close()}
}

const origins=process.argv.slice(2);
for(const origin of origins.length?origins:[url])await measure(origin);
