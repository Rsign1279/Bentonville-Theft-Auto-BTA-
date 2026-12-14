// Round seven, step 5: KTX2 (Basis Universal) file textures for Medium+ presets. Loaded
// lazily through core/compressedTextures.ts only; nothing in the start-up graph imports
// this file. One KTX2Loader for the whole game, at most two transcoder workers, the
// transcoder served from public/basis/ (copied from three/examples/jsm/libs/basis).
import * as T from 'three';
import {KTX2Loader} from 'three/examples/jsm/loaders/KTX2Loader.js';
import {compressedFormats} from './compressedTextures';

export const KTX2_WORKER_LIMIT=2;

export type Ktx2Runtime={
  /** The .ktx2 copy's URL next to a file texture (foliage tiles; characters name theirs in the manifest). */
  copyOf(url:string):string;
  /** Transcodes one .ktx2 file (the caller fetched it, so it can count the bytes). */
  parse(buffer:ArrayBuffer):Promise<T.CompressedTexture>;
  /**
   * Turns an existing texture that materials already hold into the compressed one, in
   * place (the foliage atlases start as canvas textures and are swapped when the file
   * arrives). The target keeps its colour space, wrapping and anisotropy.
   */
  adopt(target:T.Texture,source:T.CompressedTexture):T.Texture;
  dispose():void;
};

let shared:Ktx2Runtime|undefined;

export function ktx2Copy(url:string){return url.replace(/\.(png|jpe?g|webp)$/i,'.ktx2')}

/** Absolute so three's FileLoader resolves it the same way in every context. */
function transcoderPath(baseUrl:string){
  const origin=typeof location!=='undefined'?location.href:'http://localhost/';
  return new URL(`${baseUrl}basis/`,origin).href;
}

export function ktx2Runtime(renderer:T.WebGLRenderer,baseUrl:string):Ktx2Runtime{
  if(shared)return shared;
  const loader=new KTX2Loader().setTranscoderPath(transcoderPath(baseUrl)).setWorkerLimit(KTX2_WORKER_LIMIT).detectSupport(renderer);
  // Same view of the GPU as the gate: S3TC only with sRGB support, never PVRTC (the
  // transcoder would otherwise pick it on a GPU that has nothing better).
  const formats=compressedFormats(renderer.extensions);
  loader.workerConfig.dxtSupported=formats.s3tc;
  loader.workerConfig.pvrtcSupported=false;
  shared={
    copyOf:ktx2Copy,
    parse:buffer=>new Promise<T.CompressedTexture>((resolve,reject)=>loader.parse(buffer,resolve,reject)),
    adopt(target,source){
      const t=target as T.Texture&{isCompressedTexture?:boolean};
      t.image=source.image;
      t.mipmaps=source.mipmaps;
      t.format=source.format;
      t.type=source.type;
      t.internalFormat=null;
      t.isCompressedTexture=true;
      // Compressed data are uploaded as stored; the encoder already flipped what used to flip.
      t.flipY=false;
      t.generateMipmaps=false;
      t.premultiplyAlpha=false;
      if(source.mipmaps.length<2)t.minFilter=T.LinearFilter;
      t.needsUpdate=true;
      return t;
    },
    dispose(){loader.dispose();shared=undefined},
  };
  return shared;
}
