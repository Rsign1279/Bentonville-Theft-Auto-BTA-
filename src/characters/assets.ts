// Lazy loading of the baked characters in public/characters/ (package A's
// contract, see tools/characters/README.md). LOD1, the animations and the 1k
// atlas come first; LOD0, the 2k atlas and the normal map follow on High and
// Ultra. Every byte fetched is counted against the budget's download ceiling.
// Round seven: a texture whose manifest entry has a ktx2 copy loads that instead
// when core/compressedTextures.ts allows it (High and Ultra with a block format) and
// the copy plus the one-time transcoder fit the ceiling; on any failure it falls back
// to the WebP.
import * as T from 'three';
import {compressedTextures,KTX2_TRANSCODER_BYTES} from '../core/compressedTextures';
import type {Ktx2Runtime} from '../core/ktx2';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {CharacterBone} from '../core/realismHooks';
import type {VariantInfo} from './appearance';
import {tailorStreetBody} from './streetTailoring';

export type ClipInfo=Readonly<{name:string;duration:number;speed:number;stride:number;loop:boolean;
  /** Per-key ground contact of each foot ('1' planted), for locomotion clips. */
  contacts?:Readonly<{left:string;right:string}>|null}>;
export type ManifestVariant=VariantInfo&Readonly<{
  index:number;hipHeight:number;groundOffset:number;footClearanceRest?:number;
  joints:readonly (readonly [number,number,number])[];
  gait:Readonly<Record<string,Readonly<{speed:number;stride:number}>>>;
}>;
/** One file of the set; textures may carry a block-compressed .ktx2 copy (tools/textures/encode-ktx2.mjs). */
export type ManifestFile=Readonly<{file:string;bytes:number;size?:number;
  ktx2?:Readonly<{file:string;bytes:number;mode:'uastc'|'etc1s';psnr:number}>}>;
export type CharacterManifest=Readonly<{
  version:number;
  rig:Readonly<{joints:readonly CharacterBone[];parents:readonly number[]}>;
  files:Readonly<Record<string,ManifestFile>>;
  material:Readonly<{alphaRegion:number;alphaCutoff:number;roughness:Readonly<Record<string,number>>}>;
  clips:readonly ClipInfo[];
  variants:readonly ManifestVariant[];
}>;

/** One variant's mesh data in one LOD. */
export type BodyLod=Readonly<{geometry:T.BufferGeometry;inverses:readonly T.Matrix4[]}>;

export type CharacterAssets={
  manifest:CharacterManifest;
  /** Rest rotations of the 23 bones, in rig joint order. */
  rest:readonly T.Quaternion[];
  clips:ReadonlyMap<string,T.AnimationClip>;
  lod1:readonly BodyLod[];
  atlas1k:T.Texture;
  lod0?:readonly BodyLod[];
  atlas2k?:T.Texture;
  normal?:T.Texture;
};

export class CharacterLoader {
  bytes=0;
  assets?:CharacterAssets;
  failed=false;
  private detailRequested=false;
  private disposed=false;
  private transcoderCounted=false;
  private readonly loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  constructor(private readonly base:string,private ceiling:number,private readonly replica=false){}

  setCeiling(bytes:number){this.ceiling=bytes}

  private async fetchBytes(file:string){
    const response=await fetch(this.base+file);
    if(!response.ok)throw new Error(`${file}: ${response.status}`);
    const buffer=await response.arrayBuffer();
    this.bytes+=buffer.byteLength;
    return buffer;
  }
  private async gltf(file:string){
    const buffer=await this.fetchBytes(file);
    return this.loader.parseAsync(buffer,this.base);
  }
  /**
   * Bytes a set of files will add, and whether their ktx2 copies are used: only when the
   * runtime is there and the copies plus the transcoder (once) fit under the ceiling.
   */
  private plan(files:CharacterManifest['files'],keys:readonly string[],textures:readonly string[],runtime:Ktx2Runtime|null){
    const plain=keys.reduce((sum,k)=>sum+(files[k]?.bytes??0),0);
    const swapped=textures.filter(k=>files[k]?.ktx2);
    if(!runtime||!swapped.length)return {need:plain,ktx2:false};
    const need=plain+swapped.reduce((sum,k)=>sum+files[k].ktx2!.bytes-files[k].bytes,0)+(this.transcoderCounted?0:KTX2_TRANSCODER_BYTES);
    return this.bytes+need<=this.ceiling?{need,ktx2:true}:{need:plain,ktx2:false};
  }
  private async texture(entry:ManifestFile,srgb:boolean,runtime:Ktx2Runtime|null){
    if(runtime&&entry.ktx2){
      try{
        const buffer=await this.fetchBytes(entry.ktx2.file);
        if(!this.transcoderCounted){this.transcoderCounted=true;this.bytes+=KTX2_TRANSCODER_BYTES}
        return configure(await runtime.parse(buffer),srgb);
      }catch(error){
        console.warn(`Character texture ${entry.ktx2.file} unavailable, using ${entry.file}`,error);
      }
    }
    const buffer=await this.fetchBytes(entry.file);
    const bitmap=await createImageBitmap(new Blob([buffer],{type:'image/webp'}),{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});
    const texture=new T.Texture(bitmap as unknown as HTMLImageElement);
    texture.flipY=false;
    texture.generateMipmaps=true;
    return configure(texture,srgb);
  }
  private bodies(gltf:{scene:T.Object3D},manifest:CharacterManifest):BodyLod[]{
    const byName=new Map<string,T.SkinnedMesh>();
    gltf.scene.traverse(o=>{if((o as T.SkinnedMesh).isSkinnedMesh)byName.set(o.name,o as T.SkinnedMesh)});
    return manifest.variants.map(v=>{
      const mesh=byName.get(`variant_${v.id}`);
      if(!mesh)throw new Error(`character variant ${v.id} missing`);
      const order=manifest.rig.joints.map(name=>mesh.skeleton.bones.findIndex(b=>b.name===name));
      if(order.some(i=>i<0))throw new Error(`character variant ${v.id} lacks a joint`);
      return {geometry:mesh.geometry,inverses:order.map(i=>mesh.skeleton.boneInverses[i].clone())};
    });
  }

  /** Manifest, LOD1, clips and the 1k atlas. Resolves with the usable assets. */
  async loadBase(){
    const ktx2=compressedTextures();
    const manifestBuffer=await this.fetchBytes('manifest.json');
    const manifest=JSON.parse(new TextDecoder().decode(manifestBuffer)) as CharacterManifest;
    const plan=this.plan(manifest.files,['lod1','anim','atlas1k'],['atlas1k'],await ktx2);
    if(this.bytes+plan.need>this.ceiling)throw new Error('character download over budget');
    const runtime=plan.ktx2?await ktx2:null;
    const [body,anim,atlas]=await Promise.all([this.gltf(manifest.files.lod1.file),this.gltf(manifest.files.anim.file),
      this.texture(manifest.files.atlas1k,true,runtime)]);
    if(this.disposed){atlas.dispose();throw new Error('disposed')}
    let source:T.SkinnedMesh|undefined;
    body.scene.traverse(o=>{if(!source&&(o as T.SkinnedMesh).isSkinnedMesh)source=o as T.SkinnedMesh});
    if(!source)throw new Error('no skinned body');
    const bones=source.skeleton.bones;
    const rest=manifest.rig.joints.map(name=>bones.find(b=>b.name===name)!.quaternion.clone());
    const clips=new Map(anim.animations.map(clip=>[clip.name,clip] as const));
    this.assets={manifest,rest,clips,lod1:this.bodies(body,manifest),atlas1k:atlas};
    return this.assets;
  }

  /** LOD0, 2k atlas and normal map, when the budget allows them. */
  async loadDetail(){
    const assets=this.assets;
    if(!assets||this.detailRequested)return;
    this.detailRequested=true;
    const files=assets.manifest.files;
    const ktx2=await compressedTextures();
    const plan=this.plan(files,['lod0','atlas2k','normal1k'],['atlas2k','normal1k'],ktx2);
    if(this.bytes+plan.need>this.ceiling){this.detailRequested=false;return}
    const runtime=plan.ktx2?ktx2:null;
    try{
      const [body,atlas,normal]=await Promise.all([this.gltf(files.lod0.file),this.texture(files.atlas2k,true,runtime),
        files.normal1k?this.texture(files.normal1k,false,runtime):Promise.resolve(undefined)]);
      if(this.disposed){atlas.dispose();normal?.dispose();return}
      assets.lod0=this.bodies(body,assets.manifest).map((lod,index)=>{
        if(!this.replica)return lod;
        const tailored=tailorStreetBody(lod,assets.manifest.variants[index],assets.rest[0]);
        if(tailored!==lod)lod.geometry.dispose();
        return tailored;
      });
      assets.atlas2k=atlas;assets.normal=normal;
    }catch(error){
      console.warn('Character detail unavailable',error);
    }
  }

  dispose(){
    this.disposed=true;
    const a=this.assets;
    if(!a)return;
    for(const lod of [a.lod1,a.lod0])for(const body of lod??[])body.geometry.dispose();
    a.atlas1k.dispose();a.atlas2k?.dispose();a.normal?.dispose();
    for(const texture of [a.atlas1k,a.atlas2k,a.normal]){
      const image=texture?.image as {close?:()=>void}|undefined;
      image?.close?.();
    }
    this.assets=undefined;
  }
}

/** Sampling shared by the WebP and KTX2 paths (both are stored top row first, flipY false). */
function configure<X extends T.Texture>(texture:X,srgb:boolean){
  texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
  texture.minFilter=texture.mipmaps?.length===1?T.LinearFilter:T.LinearMipmapLinearFilter;
  texture.magFilter=T.LinearFilter;
  texture.anisotropy=4;
  texture.needsUpdate=true;
  return texture;
}
