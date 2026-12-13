// Loads three's own Basis Universal transcoder (examples/jsm/libs/basis, the
// copy the game serves from public/basis/) in Node, without a browser or a
// Worker, so the encoder and the tests can decode a .ktx2 exactly the way the
// game's KTX2Loader worker will. Build and test tool only; the game never imports this.
import {readFileSync} from 'node:fs';

const libs=new URL('../../node_modules/three/examples/jsm/libs/basis/',import.meta.url);
export const transcoderFiles={js:new URL('basis_transcoder.js',libs),wasm:new URL('basis_transcoder.wasm',libs)};

/** Runs basis_transcoder.js as if inside a Web Worker (the emscripten build would otherwise take its Node path). */
export function basisFactory(source=readFileSync(transcoderFiles.js,'utf8')){
  const workerSelf={location:{href:'http://localhost/'}};
  const run=new Function('self','importScripts','process','require','module','exports','define','window','document',
    `${source}\nreturn BASIS;`);
  return run(workerSelf,()=>{},undefined,undefined,undefined,undefined,undefined,undefined,undefined);
}

let ready;
/** The initialised transcoder module (KTX2File, initializeBasis, transcoder formats). */
export function basisModule(){
  ready??=new Promise((resolve,reject)=>{
    const wasmBinary=readFileSync(transcoderFiles.wasm);
    const Module={wasmBinary,onRuntimeInitialized:()=>{Module.initializeBasis();resolve(Module)}};
    Promise.resolve(basisFactory()(Module)).catch(reject);
  });
  return ready;
}

// basisu transcoder_texture_format values (basisu_transcoder.h), as KTX2Loader.TranscoderFormat.
export const TranscoderFormat={ETC1:0,BC1:2,BC3:3,BC7_M5:6,ASTC_4x4:10,RGBA32:13};

/**
 * Header facts and the level-0 pixels of a .ktx2, decoded by the real transcoder.
 * pixels is RGBA8, rows top to bottom as stored in the file.
 */
export async function decodeKtx2(bytes,{level=0,format=TranscoderFormat.RGBA32}={}){
  const basis=await basisModule();
  const file=new basis.KTX2File(new Uint8Array(bytes));
  try{
    if(!file.isValid())throw new Error('invalid .ktx2');
    if(!file.startTranscoding())throw new Error('startTranscoding failed');
    const width=file.getWidth(),height=file.getHeight(),levels=file.getLevels();
    const info=file.getImageLevelInfo(level,0,0);
    const size=file.getImageTranscodedSizeInBytes(level,0,0,format);
    const data=new Uint8Array(size);
    if(!file.transcodeImage(data,level,0,0,format,0,-1,-1))throw new Error(`transcode of level ${level} failed`);
    return {width,height,levels,hasAlpha:!!file.getHasAlpha(),uastc:!!file.isUASTC(),etc1s:!!file.isETC1S(),
      levelWidth:info.origWidth,levelHeight:info.origHeight,data};
  }finally{file.close();file.delete()}
}

/** KTX2 container header (KTX 2.0 spec section 3): identifier, vkFormat, levels, supercompression, DFD transfer function. */
export function ktx2Header(bytes){
  const b=Buffer.from(bytes);
  const id=b.subarray(0,12).toString('latin1');
  const u32=o=>b.readUInt32LE(o);
  const dfdOffset=u32(48);
  // Basic DFD block: totalSize (4), then vendorId/descriptorType (4), versionNumber/descriptorBlockSize (4),
  // colorModel, colorPrimaries, transferFunction, flags (1 byte each).
  const transfer=b[dfdOffset+4+10];
  return {identifier:id,valid:id==='«KTX 20»\r\n\u001a\n',vkFormat:u32(12),typeSize:u32(16),width:u32(20),height:u32(24),
    depth:u32(28),layers:u32(32),faces:u32(36),levels:u32(40),supercompression:u32(44),srgb:transfer===2,transfer};
}

/** PSNR in dB between two RGBA8 buffers of the same size, over the given channels. */
export function psnr(a,b,channels=[0,1,2,3]){
  if(a.length!==b.length)throw new Error(`size mismatch ${a.length} vs ${b.length}`);
  let sum=0,n=0;
  for(let i=0;i<a.length;i+=4)for(const c of channels){const d=a[i+c]-b[i+c];sum+=d*d;n++}
  const mse=sum/n;
  return mse===0?Infinity:10*Math.log10(255*255/mse);
}
