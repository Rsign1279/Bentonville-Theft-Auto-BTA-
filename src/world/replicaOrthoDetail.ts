import {Texture,type MeshStandardMaterial} from 'three';

type OrthoFile = {file:string;bytes:number;sha256:string};
type OrthoMaterial = MeshStandardMaterial & { replicaOriginalOrtho?:Texture; replicaDetailedOrtho?:Texture };
type Entry = {id:string; material:OrthoMaterial; original:Texture; detailed?:Texture; failed?:boolean};
const concurrency=2;
const format='bta-replica-ortho-detail-1';

function readFiles(data:unknown){
  if(!data||typeof data!=='object'||!('format' in data)||data.format!==format||
    !('images' in data)||!data.images||typeof data.images!=='object')return new Map<string,OrthoFile>();
  const files=new Map<string,OrthoFile>();
  for(const [id,item] of Object.entries(data.images)){
    if(!/^-?\d+_-?\d+$/.test(id)||!item||typeof item!=='object')continue;
    if(item.file!==`${id}.jpg`&&item.file!==`${id}.png`)continue;
    if(!Number.isInteger(item.bytes)||item.bytes<256||item.bytes>524288||
      typeof item.sha256!=='string'||!/^[a-f0-9]{64}$/.test(item.sha256))continue;
    files.set(id,{file:item.file,bytes:item.bytes,sha256:item.sha256});
  }
  return files;
}

/** Optional local-only images. Far terrain keeps the archive's original map for Low and fallback. */
export class ReplicaOrthoDetail {
  private readonly entries=new Set<Entry>();
  private readonly loading=new Map<Entry,AbortController>();
  private readonly ready=new Set<Entry>();
  private files?:Map<string,OrthoFile>;
  private manifestRequest?:AbortController;
  private url?:URL;
  private enabled=false;
  private closed=false;

  get pending(){return this.enabled&&!!(this.manifestRequest||this.ready.size||this.loading.size);}
  get attached(){
    let count=0;
    for(const entry of this.entries)if(entry.detailed&&entry.material.map===entry.detailed)count++;
    return count;
  }

  configure(url:URL){
    this.url=url;
    this.schedule();
  }

  attach(id:string,material:OrthoMaterial){
    const original=material.map;
    if(this.closed||!original||!/^-?\d+_-?\d+$/.test(id))return;
    const entry={id,material,original};
    this.entries.add(entry);
    material.addEventListener('dispose',()=>{
      this.loading.get(entry)?.abort();
      this.ready.delete(entry);
      this.entries.delete(entry);
    });
    this.schedule();
  }

  use(enabled:boolean){
    if(this.closed||this.enabled===enabled)return;
    this.enabled=enabled;
    if(!enabled){
      this.manifestRequest?.abort();
      this.ready.clear();
      for(const controller of this.loading.values())controller.abort();
    }
    for(const entry of this.entries)this.apply(entry);
    this.schedule();
  }

  private apply(entry:Entry){
    const map=this.enabled?entry.detailed??entry.original:entry.original;
    if(map===entry.material.map)return;
    entry.material.map=map;
    if(this.enabled&&entry.detailed)entry.detailed.needsUpdate=true;
    if(!this.enabled)entry.detailed?.dispose();
    entry.material.needsUpdate=true;
  }

  private schedule(){
    if(this.closed||!this.enabled||!this.url||!this.entries.size||
      typeof createImageBitmap==='undefined'||!globalThis.crypto?.subtle)return;
    if(!this.files){
      if(this.manifestRequest)return;
      const request=this.manifestRequest=new AbortController();
      void fetch(this.url,{signal:request.signal}).then(response=>response.ok?response.json():undefined)
        .then(data=>{if(!request.signal.aborted)this.files=readFiles(data);},
          ()=>{if(!request.signal.aborted)this.files=new Map();})
        .finally(()=>{this.manifestRequest=undefined;this.schedule();});
      return;
    }
    for(const entry of this.entries){
      if(!entry.detailed&&!entry.failed&&!this.loading.has(entry)&&this.files.has(entry.id))this.ready.add(entry);
    }
    while(this.ready.size&&this.loading.size<concurrency){
      const entry=this.ready.values().next().value!;
      this.ready.delete(entry);
      const file=this.files.get(entry.id)!;
      const request=new AbortController();
      this.loading.set(entry,request);
      void this.load(entry,new URL(file.file,this.url),file,request.signal).catch(()=>{
        if(!request.signal.aborted)entry.failed=true;
      }).finally(()=>{this.loading.delete(entry);this.schedule();});
    }
  }

  private async load(entry:Entry,url:URL,file:OrthoFile,signal:AbortSignal){
    const response=await fetch(url,{signal});
    if(!response.ok)throw Error('Missing local terrain detail');
    const bytes=await response.arrayBuffer();
    if(bytes.byteLength!==file.bytes)throw Error('Local terrain detail length mismatch');
    const digest=await crypto.subtle.digest('SHA-256',bytes);
    if(Array.from(new Uint8Array(digest)).map(byte=>byte.toString(16).padStart(2,'0')).join('')!==file.sha256){
      throw Error('Local terrain detail digest mismatch');
    }
    if(signal.aborted||this.closed||!this.entries.has(entry))return;
    const image=await createImageBitmap(new Blob([bytes]),{colorSpaceConversion:'none'});
    if(signal.aborted||this.closed||!this.entries.has(entry)){image.close();return;}
    if(image.width!==512||image.height!==512){image.close();throw Error('Unexpected local terrain detail dimensions');}
    const texture=new Texture(image);
    const original=entry.original;
    texture.colorSpace=original.colorSpace;
    texture.flipY=original.flipY;
    texture.minFilter=original.minFilter;
    texture.magFilter=original.magFilter;
    texture.generateMipmaps=original.generateMipmaps;
    texture.wrapS=original.wrapS;
    texture.wrapT=original.wrapT;
    texture.anisotropy=Math.max(4,original.anisotropy);
    texture.name='Verified local NAIP detail';
    texture.needsUpdate=true;
    // The stream disposes texture-valued material fields even after a quality switch.
    entry.material.replicaOriginalOrtho=original;
    entry.material.replicaDetailedOrtho=entry.detailed=texture;
    this.apply(entry);
  }

  dispose(){
    this.use(false);
    this.closed=true;
    this.entries.clear();
  }
}
