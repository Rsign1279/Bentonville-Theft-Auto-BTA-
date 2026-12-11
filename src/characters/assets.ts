// Lazy loading of the baked characters in public/characters/ (package A's
// contract, see tools/characters/README.md). LOD1, the animations and the 1k
// atlas come first; LOD0, the 2k atlas and the normal map follow on High and
// Ultra. Every byte fetched is counted against the budget's download ceiling.
import * as T from 'three';
import {GLTFLoader} from 'three/examples/jsm/loaders/GLTFLoader.js';
import {MeshoptDecoder} from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import type {CharacterBone} from '../core/realismHooks';
import type {VariantInfo} from './appearance';

export type ClipInfo=Readonly<{name:string;duration:number;speed:number;stride:number;loop:boolean;
  /** Per-key ground contact of each foot ('1' planted), for locomotion clips. */
  contacts?:Readonly<{left:string;right:string}>|null}>;
export type ManifestVariant=VariantInfo&Readonly<{
  index:number;hipHeight:number;groundOffset:number;
  joints:readonly (readonly [number,number,number])[];
  gait:Readonly<Record<string,Readonly<{speed:number;stride:number}>>>;
}>;
export type CharacterManifest=Readonly<{
  version:number;
  rig:Readonly<{joints:readonly CharacterBone[];parents:readonly number[]}>;
  files:Readonly<Record<string,Readonly<{file:string;bytes:number}>>>;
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
  private readonly loader=new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  constructor(private readonly base:string,private ceiling:number){}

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
  private async texture(file:string,srgb:boolean){
    const buffer=await this.fetchBytes(file);
    const bitmap=await createImageBitmap(new Blob([buffer],{type:'image/webp'}),{imageOrientation:'none',premultiplyAlpha:'none',colorSpaceConversion:'none'});
    const texture=new T.Texture(bitmap as unknown as HTMLImageElement);
    texture.flipY=false;
    texture.colorSpace=srgb?T.SRGBColorSpace:T.NoColorSpace;
    texture.generateMipmaps=true;
    texture.minFilter=T.LinearMipmapLinearFilter;
    texture.magFilter=T.LinearFilter;
    texture.anisotropy=4;
    texture.needsUpdate=true;
    return texture;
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
    const manifestBuffer=await this.fetchBytes('manifest.json');
    const manifest=JSON.parse(new TextDecoder().decode(manifestBuffer)) as CharacterManifest;
    const need=['lod1','anim','atlas1k'].reduce((sum,k)=>sum+(manifest.files[k]?.bytes??0),0);
    if(this.bytes+need>this.ceiling)throw new Error('character download over budget');
    const [body,anim,atlas]=await Promise.all([this.gltf(manifest.files.lod1.file),this.gltf(manifest.files.anim.file),
      this.texture(manifest.files.atlas1k.file,true)]);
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
    const need=['lod0','atlas2k','normal1k'].reduce((sum,k)=>sum+(files[k]?.bytes??0),0);
    if(this.bytes+need>this.ceiling){this.detailRequested=false;return}
    try{
      const [body,atlas,normal]=await Promise.all([this.gltf(files.lod0.file),this.texture(files.atlas2k.file,true),
        files.normal1k?this.texture(files.normal1k.file,false):Promise.resolve(undefined)]);
      if(this.disposed){atlas.dispose();normal?.dispose();return}
      assets.lod0=this.bodies(body,assets.manifest);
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
