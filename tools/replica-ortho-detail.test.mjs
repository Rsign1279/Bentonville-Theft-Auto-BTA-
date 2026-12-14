import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';
import { MeshStandardMaterial, SRGBColorSpace, Texture } from 'three';

const { outputFiles:[bundle] }=await build({
  entryPoints:[fileURLToPath(new URL('../src/world/replicaOrthoDetail.ts',import.meta.url))],
  platform:'node',format:'esm',bundle:true,write:false,
  plugins:[{name:'share-three',setup(build){
    build.onResolve({filter:/^three$/},({path})=>({path:import.meta.resolve(path),external:true}));
  }}],
});
const {ReplicaOrthoDetail}=await import('data:text/javascript;base64,'+Buffer.from(bundle.contents).toString('base64'));

const bytes=new Uint8Array(330).fill(74);
const digest=createHash('sha256').update(bytes).digest('hex');
const manifestUrl=new URL('http://127.0.0.1/replica/v1/ortho-detail/index.json');
const row=id=>({file:`${id}.jpg`,bytes:bytes.byteLength,sha256:digest});
const turn=()=>new Promise(resolve=>setImmediate(resolve));
async function until(predicate){
  for(let i=0;i<160&&!predicate();i++)await new Promise(resolve=>setTimeout(resolve,4));
  assert.ok(predicate(),'async local texture work settled');
}

test('local detail fetches at most two rich resident maps and restores the Low map',async()=>{
  const originalFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
  const app=new ReplicaOrthoDetail();
  const ids=['0_0','1_0','2_0'];
  const materials=ids.map(()=>new MeshStandardMaterial({map:new Texture()}));
  const original=materials.map(({map})=>map);
  for(const map of original){map.colorSpace=SRGBColorSpace;map.flipY=false;}
  const requests=[];
  const pending=new Map();
  globalThis.createImageBitmap=async()=>({width:512,height:512,close(){}});
  globalThis.fetch=async(url,{signal}={})=>{
    const name=new URL(url).pathname.split('/').at(-1);
    requests.push(name);
    if(name==='index.json')return Response.json({format:'bta-replica-ortho-detail-1',images:Object.fromEntries(ids.map(id=>[id,row(id)]))});
    return new Promise((resolve,reject)=>{
      pending.set(name,()=>{pending.delete(name);resolve(new Response(bytes));});
      signal?.addEventListener('abort',()=>{pending.delete(name);reject(signal.reason);},{once:true});
    });
  };
  try{
    app.configure(manifestUrl);
    ids.forEach((id,i)=>app.attach(id,materials[i]));
    await turn();
    assert.deepEqual(requests,[]);
    app.use(true);
    await until(()=>pending.size===2);
    assert.equal(requests.length,3,'manifest plus two resident images');
    assert.equal(app.pending,true);
    pending.get('0_0.jpg')();
    await until(()=>pending.has('2_0.jpg'));
    pending.get('1_0.jpg')();
    pending.get('2_0.jpg')();
    await until(()=>!app.pending);
    assert.equal(app.attached,3);
    assert.ok(materials.every(({map},i)=>map!==original[i]&&map.image.width===512&&map.colorSpace===SRGBColorSpace&&!map.flipY));
    const detailed=materials.map(({map})=>map);
    app.use(false);
    assert.equal(app.attached,0);
    assert.deepEqual(materials.map(({map})=>map),original);
    app.use(true);
    assert.deepEqual(materials.map(({map})=>map),detailed);
    assert.equal(requests.length,4,'quality toggles reuse resident maps');
  }finally{
    app.dispose();materials.forEach(material=>material.dispose());
    globalThis.fetch=originalFetch;
    if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;
  }
});

test('eviction aborts requested images and a bad digest keeps the archive map',async()=>{
  const originalFetch=globalThis.fetch,oldBitmap=globalThis.createImageBitmap;
  const app=new ReplicaOrthoDetail(),old=new Texture(),tile=new MeshStandardMaterial({map:old});
  const stale=new MeshStandardMaterial({map:new Texture()});
  let aborted=false,decoded=0;
  globalThis.createImageBitmap=async()=>{decoded++;return {width:512,height:512,close(){}};};
  globalThis.fetch=async(url,{signal}={})=>{
    const name=new URL(url).pathname.split('/').at(-1);
    if(name==='index.json')return Response.json({format:'bta-replica-ortho-detail-1',images:{
      '0_0':{...row('0_0'),sha256:'f'.repeat(64)},'1_0':row('1_0'),
    }});
    if(name==='0_0.jpg')return new Response(bytes);
    return new Promise((_,reject)=>signal.addEventListener('abort',()=>{aborted=true;reject(signal.reason);},{once:true}));
  };
  try{
    app.configure(manifestUrl);
    app.attach('0_0',tile);app.attach('1_0',stale);
    app.use(true);
    await turn();await turn();
    stale.dispose();
    await until(()=>!app.pending);
    assert.equal(aborted,true);
    assert.equal(decoded,0);
    assert.equal(tile.map,old);
  }finally{
    app.dispose();tile.dispose();
    globalThis.fetch=originalFetch;
    if(oldBitmap===undefined)delete globalThis.createImageBitmap;else globalThis.createImageBitmap=oldBitmap;
  }
});
