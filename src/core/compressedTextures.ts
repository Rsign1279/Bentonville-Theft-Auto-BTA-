// Round seven, step 5: whether this session may swap Medium+ file textures (character
// atlases, the normal map, the foliage atlases) for their .ktx2 copies. Small and free of
// loaders on purpose: it sits in the start-up import graph, while core/ktx2.ts (three's
// KTX2Loader, its worker pool and the /basis/ transcoder) is only ever reached through the
// dynamic import below. Low, software and the legacy quality query never set the gate, so
// they never load that chunk, a .ktx2 file or anything under /basis/.
import type {WebGLRenderer} from 'three';
import type {RealismBudget} from './graphics';
import type {Ktx2Runtime} from './ktx2';

/** basis_transcoder.js + basis_transcoder.wasm in public/basis/ (three r180), fetched once on first use. */
export const KTX2_TRANSCODER_BYTES=57_529+527_333;
/**
 * Smallest download ceiling that switches. Medium (1.3 MB) cannot carry the 0.58 MB
 * transcoder beside the characters' base set (manifest, LOD1, clips and 1k atlas, about
 * 0.79 MB), so Medium keeps WebP/PNG; High and Ultra (4.5 MB) switch.
 */
export const KTX2_MIN_DOWNLOAD_BYTES=2e6;

export function compressedTexturesAllowed(budget:Pick<RealismBudget,'tier'|'downloadBytes'>){
  return budget.tier>0&&budget.downloadBytes>=KTX2_MIN_DOWNLOAD_BYTES;
}

type Extensions=Pick<WebGLRenderer['extensions'],'has'>;
/**
 * Block formats the files can transcode to with an sRGB variant in WebGL2. S3TC counts
 * only with its sRGB extension; PVRTC and ETC1 alone are not enough (alpha, quality).
 */
export function compressedFormats(extensions:Extensions){
  const s3tc=extensions.has('WEBGL_compressed_texture_s3tc')&&extensions.has('WEBGL_compressed_texture_s3tc_srgb');
  return {astc:extensions.has('WEBGL_compressed_texture_astc'),bptc:extensions.has('EXT_texture_compression_bptc'),
    etc2:extensions.has('WEBGL_compressed_texture_etc'),s3tc};
}
export function anyCompressedFormat(extensions:Extensions){
  const f=compressedFormats(extensions);
  return f.astc||f.bptc||f.etc2||f.s3tc;
}

let gate:{renderer:WebGLRenderer;baseUrl:string}|null=null;
let runtime:Promise<Ktx2Runtime|null>|null=null;

/**
 * Set by game.ts before the world is built and again whenever the preset changes. Opens
 * the gate only when the budget allows it and the GPU takes a block format.
 */
export function setCompressedTextures(renderer:WebGLRenderer,budget:Pick<RealismBudget,'tier'|'downloadBytes'>,baseUrl:string){
  gate=compressedTexturesAllowed(budget)&&anyCompressedFormat(renderer.extensions)?{renderer,baseUrl}:null;
}
export function compressedTexturesEnabled(){return gate!==null}

/** The shared KTX2 runtime when the gate is open; null otherwise or if it fails to load (callers keep their files). */
export function compressedTextures():Promise<Ktx2Runtime|null>{
  if(!gate)return Promise.resolve(null);
  if(!runtime){
    const {renderer,baseUrl}=gate;
    runtime=import('./ktx2').then(m=>m.ktx2Runtime(renderer,baseUrl),error=>{
      console.warn('KTX2 runtime unavailable, keeping WebP/PNG',error);
      return null;
    });
  }
  return runtime;
}

/** Tests only: forget the gate and the runtime. */
export function resetCompressedTextures(){gate=null;runtime=null}
