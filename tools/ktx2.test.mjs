// Round seven, package C (plan step 5): KTX2 file textures for High and Ultra.
// - every shipped .ktx2 meets the ship rules (GPU bytes, file size, PSNR, full mips,
//   colour space), every texture that failed them has no .ktx2;
// - the manifest and foliageTiles name exactly the shipped files; public/basis is three's
//   own transcoder;
// - core/ktx2.ts and KTX2Loader are reachable only through a dynamic import, never from
//   the start-up graph (Low, software) nor statically from the characters chunk (Medium);
// - the gate: Low, software, the legacy query and Medium stay closed; no block format closes it;
// - the loaders fall back to the WebP/PNG when the gate is closed, the bytes do not fit,
//   or the file is broken; Low and software request no .ktx2 and nothing under /basis/.
import test from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,readFileSync,statSync} from 'node:fs';
import {join} from 'node:path';
import {build} from 'esbuild';
import {ktx2Header} from './textures/basis-node.mjs';
import {judge,reference,RULES,TARGETS} from './textures/encode-ktx2.mjs';
import {transcoderFiles} from './textures/basis-node.mjs';

const root=new URL('..',import.meta.url).pathname;
const report=JSON.parse(readFileSync(join(root,'tools/textures/ktx2-report.json'),'utf8'));
const manifest=JSON.parse(readFileSync(join(root,'public/characters/manifest.json'),'utf8'));

test('every shipped .ktx2 meets the ship rules; failed textures ship none',async()=>{
  assert.deepEqual(Object.keys(report.textures).sort(),TARGETS.map(t=>t.id).sort());
  for(const target of TARGETS){
    const entry=report.textures[target.id],out=join(root,target.output);
    if(!entry.shipped){assert.ok(!existsSync(out),`${target.output} must not ship`);continue}
    assert.ok(existsSync(out),`${target.output} exists`);
    const bytes=readFileSync(out);
    const chosen=entry.tried.find(t=>t.label===entry.chosen);
    assert.equal(bytes.byteLength,chosen.bytes,`${target.id} file is the one the report judged`);
    const result=await judge(target,bytes,chosen.mode,await reference(target));
    assert.ok(result.pass,`${target.id}: ${JSON.stringify(result.checks)}`);
    assert.ok(result.fileRatio<=RULES.fileRatio);
    assert.ok(result.psnr>=RULES.psnr[chosen.mode],`${target.id} ${result.psnr.toFixed(2)} dB`);
    assert.ok(result.gpuBytesLevel0.bc7*4<=result.gpuBytesLevel0.rgba8&&result.gpuBytesLevel0.astc4x4*4<=result.gpuBytesLevel0.rgba8);
    const header=ktx2Header(bytes);
    assert.equal(header.levels,Math.floor(Math.log2(Math.max(header.width,header.height)))+1,'full mip chain');
    assert.equal(header.srgb,target.colour==='srgb');
  }
});

test('manifest, foliage tiles and public/basis name exactly what shipped',async()=>{
  for(const target of TARGETS.filter(t=>t.manifest)){
    const entry=manifest.files[target.manifest],shipped=report.textures[target.id].shipped;
    if(!shipped){assert.equal(entry.ktx2,undefined,`${target.manifest} has no ktx2 entry`);continue}
    assert.equal(entry.ktx2.file,target.output.split('/').pop());
    assert.equal(entry.ktx2.bytes,statSync(join(root,target.output)).size);
  }
  const {module}=await bundle();
  const named=[...module.compressedFoliageTiles].map(url=>module.ktx2Copy(url).replace(/^\//,'public/')).sort();
  const shipped=TARGETS.filter(t=>!t.manifest&&report.textures[t.id].shipped).map(t=>t.output).sort();
  assert.deepEqual(named,shipped);
  for(const [kind,file] of Object.entries(transcoderFiles)){
    const served=readFileSync(join(root,`public/basis/basis_transcoder.${kind}`));
    assert.ok(served.equals(readFileSync(file)),`public/basis/basis_transcoder.${kind} is three's copy`);
  }
  assert.equal(module.KTX2_TRANSCODER_BYTES,statSync(transcoderFiles.js).size+statSync(transcoderFiles.wasm).size);
});

/** Output chunks reachable from a chunk through static imports, and the source files in them. */
function staticChunks(outputs,start){
  const seen=new Set(),stack=[start];
  while(stack.length){
    const key=stack.pop();
    if(seen.has(key))continue;
    seen.add(key);
    for(const i of outputs[key].imports)if(i.kind==='import-statement'&&outputs[i.path])stack.push(i.path);
  }
  return seen;
}
function staticClosure(outputs,start){
  const seen=new Set(),stack=[start];
  while(stack.length){
    const key=stack.pop();
    if(seen.has(key))continue;
    seen.add(key);
    for(const i of outputs[key].imports)if(i.kind==='import-statement'&&outputs[i.path])stack.push(i.path);
  }
  return new Set([...seen].flatMap(key=>Object.keys(outputs[key].inputs)));
}

test('ktx2.ts and KTX2Loader are only behind a dynamic import',async()=>{
  const {metafile,outputFiles}=await build({entryPoints:[join(root,'src/game.ts')],bundle:true,splitting:true,format:'esm',outdir:'/tmp/bta-ktx2-graph',
    write:false,metafile:true,absWorkingDir:root,define:{'import.meta.env.BASE_URL':'"/"'},logLevel:'error'});
  const outputs=metafile.outputs;
  const entry=Object.keys(outputs).find(k=>outputs[k].entryPoint==='src/game.ts');
  const banned=p=>/src\/core\/ktx2\.ts$|KTX2Loader\.js$|basis_transcoder/.test(p);
  const startUp=[...staticClosure(outputs,entry)];
  assert.deepEqual(startUp.filter(banned),[],'start-up graph (Low, software)');
  assert.ok(startUp.some(p=>p.endsWith('src/core/compressedTextures.ts')),'the gate itself is static');
  // No compressed file or transcoder URL is even written in the start-up code.
  const chunks=staticChunks(outputs,entry);
  const text=outputFiles.filter(f=>[...chunks].some(k=>f.path.endsWith(k.replace(/^.*?bta-ktx2-graph/,'bta-ktx2-graph')))).map(f=>f.text);
  assert.equal(text.length,chunks.size);
  for(const code of text)assert.doesNotMatch(code,/\.ktx2\b|basis\/|basis_transcoder/);
  const characters=Object.keys(outputs).find(k=>Object.keys(outputs[k].inputs).some(p=>p.endsWith('src/characters/assets.ts')));
  assert.ok(characters&&characters!==entry);
  assert.deepEqual([...staticClosure(outputs,characters)].filter(banned),[],'characters chunk (Medium)');
  const ktx2=Object.keys(outputs).filter(k=>Object.keys(outputs[k].inputs).some(p=>p.endsWith('src/core/ktx2.ts')));
  assert.equal(ktx2.length,1);
  assert.ok(Object.keys(outputs[ktx2[0]].inputs).some(p=>p.endsWith('KTX2Loader.js')));
  // The gate is set before the world builds, and again on every preset change.
  const game=readFileSync(join(root,'src/game.ts'),'utf8');
  assert.ok(game.indexOf('setCompressedTextures(renderer,realismBudget(')<game.indexOf('new City('));
  assert.match(game,/function applyRealism\(next:RealismBudget\)\{\n  realism=next;\n  setCompressedTextures\(renderer,next,/);
});

let bundled;
async function bundle(){
  bundled??=build({stdin:{contents:`
    export {CharacterLoader} from './src/characters/assets';
    export {photographicTile,foliageTiles,compressedFoliageTiles} from './src/world/foliageTiles';
    export * from './src/core/compressedTextures';
    export {ktx2Copy} from './src/core/ktx2';
    export {realismBudget} from './src/core/graphics';
    export * as T from 'three';
  `,resolveDir:root,loader:'ts'},bundle:true,platform:'node',format:'esm',write:false,logLevel:'error',
  define:{'import.meta.env.BASE_URL':'"/"'}}).then(async({outputFiles})=>({module:await import('data:text/javascript;base64,'+Buffer.from(outputFiles[0].text).toString('base64'))}));
  return bundled;
}
const renderer=(...extensions)=>({extensions:{has:name=>extensions.includes(name),get:()=>null}});

test('gate: Low, software, legacy query and Medium stay closed; High/Ultra open only with a block format',async()=>{
  const {module:m}=await bundle();
  const gpu=renderer('EXT_texture_compression_bptc');
  const open=(r,budget)=>{m.setCompressedTextures(r,budget,'/');const on=m.compressedTexturesEnabled();m.resetCompressedTextures();return on};
  for(const preset of ['low','medium','high','ultra']){
    assert.equal(open(gpu,m.realismBudget(preset,true,false)),false,`${preset} software`);
    assert.equal(open(gpu,m.realismBudget(preset,false,true)),false,`${preset} legacy query`);
  }
  assert.equal(open(gpu,m.realismBudget('low',false,false)),false);
  assert.equal(open(gpu,m.realismBudget('medium',false,false)),false,'Medium cannot fit the transcoder');
  assert.ok(m.realismBudget('medium',false,false).downloadBytes<m.KTX2_MIN_DOWNLOAD_BYTES);
  for(const preset of ['high','ultra']){
    const budget=m.realismBudget(preset,false,false);
    assert.equal(open(gpu,budget),true,preset);
    assert.equal(open(renderer(),budget),false,`${preset} without a block format`);
    assert.equal(open(renderer('WEBGL_compressed_texture_s3tc'),budget),false,'S3TC without sRGB');
    assert.equal(open(renderer('WEBGL_compressed_texture_pvrtc'),budget),false,'PVRTC alone');
    for(const ext of ['WEBGL_compressed_texture_astc','WEBGL_compressed_texture_etc'])assert.equal(open(renderer(ext),budget),true,ext);
    assert.equal(open(renderer('WEBGL_compressed_texture_s3tc','WEBGL_compressed_texture_s3tc_srgb'),budget),true);
  }
  m.resetCompressedTextures();
  assert.equal(await m.compressedTextures(),null);
});

test('loaders: WebP/PNG without a block format, over budget or on a broken file; KTX2 on High',async()=>{
  const stubs=await import('./bench/stubs.mjs');
  stubs.install();
  const {module:m}=await bundle();
  const high=m.realismBudget('high',false,false),medium=m.realismBudget('medium',false,false);
  const requests=()=>stubs.fetched.map(f=>f.file);
  // Fetch bodies and worker replies are a few macrotasks apart; poll until the swap lands.
  const until=async(done,ms=5000)=>{const end=Date.now()+ms;while(!done()&&Date.now()<end){await stubs.settle();await new Promise(r=>setTimeout(r,5))}};
  const realFetch=globalThis.fetch;
  const breakFile=name=>{globalThis.fetch=url=>String(url).endsWith(name)?Promise.resolve(new Response(new Uint8Array(64).fill(7))):realFetch(url)};
  const characters=async(ceiling,detail)=>{
    const loader=new m.CharacterLoader('/characters/',ceiling);
    const assets=await loader.loadBase();
    if(detail)await loader.loadDetail();
    await stubs.settle();
    return {loader,assets};
  };

  // No block format: the gate stays shut, WebP only, nothing compressed is requested.
  m.setCompressedTextures(renderer(),high,'/');
  stubs.fetched.length=0;
  let {assets}=await characters(high.downloadBytes,true);
  assert.ok(!assets.atlas1k.isCompressedTexture&&!assets.normal.isCompressedTexture);
  assert.equal(assets.atlas1k.flipY,false);
  assert.equal(assets.atlas1k.colorSpace,m.T.SRGBColorSpace);
  assert.equal(assets.normal.colorSpace,m.T.NoColorSpace);
  assert.deepEqual(requests().filter(f=>/\.ktx2$|^basis\//.test(f)),[]);
  assert.ok(requests().includes('characters/atlas-1k.webp'));

  // Gate open but Medium's ceiling: the transcoder does not fit, so WebP.
  m.setCompressedTextures(renderer('EXT_texture_compression_bptc'),high,'/');
  stubs.fetched.length=0;
  ({assets}=await characters(medium.downloadBytes,false));
  assert.ok(!assets.atlas1k.isCompressedTexture);
  assert.deepEqual(requests().filter(f=>/\.ktx2$|^basis\//.test(f)),[]);

  // High: the 1k atlas and the normal map transcode (BC7 here), the 2k atlas stays WebP (it failed the rules).
  stubs.fetched.length=0;
  const result=await characters(high.downloadBytes,true);
  assets=result.assets;
  assert.ok(assets.atlas1k.isCompressedTexture&&assets.normal.isCompressedTexture);
  assert.equal(!!assets.atlas2k.isCompressedTexture,report.textures.atlas2k.shipped);
  assert.equal(assets.atlas1k.format,m.T.RGBA_BPTC_Format);
  assert.equal(assets.atlas1k.mipmaps.length,11);
  assert.equal(assets.atlas1k.flipY,false);
  assert.equal(assets.atlas1k.colorSpace,m.T.SRGBColorSpace);
  assert.equal(assets.normal.colorSpace,m.T.NoColorSpace);
  assert.equal(assets.atlas1k.minFilter,m.T.LinearMipmapLinearFilter);
  assert.ok(result.loader.bytes<=high.downloadBytes,`${result.loader.bytes} bytes`);
  assert.equal(requests().filter(f=>f==='basis/basis_transcoder.wasm').length,1,'one transcoder download');
  assert.ok(requests().includes('characters/atlas-1k.ktx2')&&!requests().includes('characters/atlas-1k.webp'));
  // Foliage: swapped in place; stored bottom row first, so the texture no longer flips.
  const canopy=new m.T.Texture();
  canopy.colorSpace=m.T.SRGBColorSpace;canopy.anisotropy=8;canopy.flipY=true;
  assert.equal(m.photographicTile(m.foliageTiles.canopy,canopy),canopy);
  await until(()=>canopy.isCompressedTexture);
  assert.ok(canopy.isCompressedTexture&&canopy.mipmaps.length===11&&canopy.flipY===false&&canopy.generateMipmaps===false);
  assert.equal(canopy.colorSpace,m.T.SRGBColorSpace);
  assert.equal(canopy.anisotropy,8);
  assert.deepEqual([canopy.image.width,canopy.image.height],[1024,1024]);

  // A broken file falls back to the WebP / PNG.
  breakFile('atlas-1k.ktx2');
  const warn=console.warn;console.warn=()=>{};
  try{
    ({assets}=await characters(high.downloadBytes,false));
    assert.ok(!assets.atlas1k.isCompressedTexture&&assets.atlas1k.image.width===1024);
    breakFile('roadside-atlas.ktx2');
    const roadside=new m.T.Texture();
    m.photographicTile(m.foliageTiles.roadside,roadside);
    await until(()=>roadside.image?.width);
    assert.ok(!roadside.isCompressedTexture&&roadside.image?.width===1024&&roadside.flipY===true,'roadside PNG fallback');
  }finally{console.warn=warn;globalThis.fetch=realFetch}

  // Gate shut again (a switch to Low): a new canopy tile loads the PNG and nothing compressed.
  m.setCompressedTextures(renderer('EXT_texture_compression_bptc'),m.realismBudget('low',false,false),'/');
  stubs.fetched.length=0;
  const canopyPng=new m.T.Texture({width:2,height:2});
  let released=0;
  canopyPng.addEventListener('dispose',()=>{assert.equal(canopyPng.image.width,2);released++});
  m.photographicTile(m.foliageTiles.canopy,canopyPng);
  await until(()=>canopyPng.image?.width===1024);
  assert.equal(released,1);
  const cached=new m.T.Texture();
  assert.equal(m.photographicTile(m.foliageTiles.canopy,cached),cached);
  assert.equal(cached.source,canopyPng.source);
  assert.ok(canopyPng.image?.width===1024&&!canopyPng.isCompressedTexture&&canopyPng.flipY===true,'canopy PNG');
  assert.deepEqual(requests(),['textures/foliage/canopy-atlas.png']);
  m.resetCompressedTextures();
});

test('Low and software worlds request no .ktx2 and nothing under /basis/ (bench world, fake GL with BPTC)',async()=>{
  const {buildWorld}=await import('./bench/world.mjs');
  for(const preset of ['low-software','low']){
    const world=await buildWorld(preset);
    const files=world.build.fetched.map(f=>f.file);
    if(preset==='low')assert.ok(files.includes('textures/foliage/canopy-atlas.png'),'Low on a GPU still loads the PNG');
    assert.deepEqual(files.filter(f=>/\.ktx2$|^basis\//.test(f)),[],preset);
    world.renderer.dispose?.();
  }
});
