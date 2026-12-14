// Round seven harness: the browser globals the world, actor and realism classes
// touch while they build and update, so they run in Node. Canvas 2D calls are
// no-ops (generated textures come out blank, with their real sizes), fetch is
// served from public/, and createImageBitmap reads the real image size with sharp.
// Math.random is replaced by a seeded generator so every run is repeatable.
import {readFileSync,existsSync} from 'node:fs';
import {join} from 'node:path';
import sharp from 'sharp';

const root=new URL('../..',import.meta.url).pathname;
export const publicDir=join(root,'public');

const imageData=(w,h)=>({data:new Uint8ClampedArray(Math.max(1,w|0)*Math.max(1,h|0)*4),width:w|0,height:h|0});
const gradient=()=>({addColorStop(){}});
function context2d(canvas){
  const state={canvas};
  return new Proxy(state,{
    get(t,k){
      if(k in t)return t[k];
      if(k==='getImageData')return (x,y,w,h)=>imageData(w,h);
      if(k==='createImageData')return (w,h)=>typeof w==='object'?imageData(w.width,w.height):imageData(w,h);
      if(k==='measureText')return text=>({width:String(text).length*6,actualBoundingBoxAscent:8,actualBoundingBoxDescent:2,
        actualBoundingBoxLeft:0,actualBoundingBoxRight:String(text).length*6,fontBoundingBoxAscent:9,fontBoundingBoxDescent:3});
      if(k==='createLinearGradient'||k==='createRadialGradient'||k==='createConicGradient'||k==='createPattern')return gradient;
      if(k==='getTransform')return ()=>({a:1,b:0,c:0,d:1,e:0,f:0});
      if(k==='getLineDash')return ()=>[];
      if(k==='isPointInPath'||k==='isPointInStroke')return ()=>false;
      if(typeof k==='symbol')return undefined;
      return ()=>{};
    },
    set(t,k,v){t[k]=v;return true},
  });
}
export class FakeCanvas{
  constructor(){this.width=300;this.height=150;this.style={};this._ctx=null;this.isFakeCanvas=true}
  getContext(kind){
    if(kind==='2d'||kind==='bitmaprenderer')return this._ctx??=context2d(this);
    return null;
  }
  addEventListener(){} removeEventListener(){} setAttribute(){} getAttribute(){return null}
  toDataURL(){return 'data:,'} toBlob(cb){cb?.(new Blob([]))}
  getBoundingClientRect(){return {left:0,top:0,width:this.width,height:this.height,right:this.width,bottom:this.height}}
  get clientWidth(){return this.width} get clientHeight(){return this.height}
}

function element(tag){
  if(tag==='canvas')return new FakeCanvas();
  if(tag==='img')return new FakeImage();
  return {tagName:String(tag).toUpperCase(),style:{},dataset:{},classList:{add(){},remove(){},toggle(){},contains:()=>false},
    children:[],appendChild(c){this.children.push(c);return c},removeChild(){},append(){},remove(){},
    addEventListener(){},removeEventListener(){},setAttribute(){},getAttribute(){return null},querySelector:()=>null,querySelectorAll:()=>[],
    getContext:()=>null,innerHTML:'',textContent:''};
}
/** Async work the stubs started (image decodes); settle() awaits it all. */
const pending=new Set();
function track(promise){pending.add(promise);promise.finally(()=>pending.delete(promise));return promise}
/** Number of stub-started async jobs still running. */
export const pendingWork=()=>pending.size;
export async function settle(){
  for(let round=0;round<20&&pending.size;round++){await Promise.allSettled([...pending]);await new Promise(r=>setImmediate(r))}
}
/** An <img> that "decodes" a file under public/: real width/height from sharp, then load/error events. */
class FakeImage{
  constructor(){this.width=0;this.height=0;this.naturalWidth=0;this.naturalHeight=0;this.complete=false;this._listeners={};this.onload=null;this.onerror=null}
  addEventListener(kind,fn){(this._listeners[kind]??=[]).push(fn)}
  removeEventListener(kind,fn){const list=this._listeners[kind];if(list)this._listeners[kind]=list.filter(f=>f!==fn)}
  _emit(kind){const event={type:kind,target:this};for(const fn of this._listeners[kind]??[])fn.call(this,event);this['on'+kind]?.call(this,event)}
  decode(){return this._loading??Promise.resolve()}
  set src(v){
    this._src=v;
    this._loading=track((async()=>{
      await new Promise(r=>setImmediate(r));
      const file=resolvePublic(v);
      if(!file||!existsSync(file)){this._emit('error');return}
      const bytes=readFileSync(file);
      fetched.push({file:file.slice(publicDir.length+1),bytes:bytes.byteLength});
      const meta=await sharp(bytes).metadata();
      this.width=this.naturalWidth=meta.width;this.height=this.naturalHeight=meta.height;this.complete=true;
      this._emit('load');
    })());
  }
  get src(){return this._src}
}

/** Seeded Math.random, reset per bench world so runs repeat. */
export function seedRandom(seed=0x6b7a){
  let s=seed>>>0;
  Math.random=()=>{s=(s+0x6D2B79F5)>>>0;let t=s;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296};
}

/** Files fetched from public/ (bytes), for section C. */
export const fetched=[];

function resolvePublic(url){
  if(url&&typeof url==='object'&&!(url instanceof URL)&&typeof url.url==='string')url=url.url; // a fetch Request (three's FileLoader)
  let path=String(url instanceof URL?url.pathname:url);
  path=path.replace(/^https?:\/\/[^/]+/,'').split('?')[0].split('#')[0];
  const file=join(publicDir,decodeURIComponent(path).replace(/^\/+/,''));
  return file.startsWith(publicDir)?file:null;
}

export function install(){
  if(globalThis.__btaBenchStubs)return;
  globalThis.__btaBenchStubs=true;
  const g=globalThis;
  const listeners={add(){},remove(){}};
  g.window=g;g.self=g;
  g.document={createElement:element,createElementNS:(_,tag)=>element(tag),querySelector:()=>null,querySelectorAll:()=>[],
    getElementById:()=>null,body:element('body'),head:element('head'),documentElement:element('html'),
    addEventListener(){},removeEventListener(){},pointerLockElement:null,exitPointerLock(){},visibilityState:'visible',hidden:false};
  g.Image=FakeImage;g.HTMLImageElement=FakeImage;g.HTMLCanvasElement=FakeCanvas;
  g.OffscreenCanvas=class extends FakeCanvas{constructor(w,h){super();this.width=w;this.height=h}};
  Object.defineProperty(g,'location',{value:{search:'',href:'http://bench.local/',origin:'http://bench.local',pathname:'/',hash:'',host:'bench.local',protocol:'http:'},configurable:true,writable:true});
  g.matchMedia=()=>({matches:false,addEventListener(){},removeEventListener(){},addListener(){},removeListener(){}});
  const store=new Map();
  g.localStorage={getItem:k=>store.has(k)?store.get(k):null,setItem:(k,v)=>store.set(k,String(v)),removeItem:k=>store.delete(k),clear:()=>store.clear()};
  try{Object.defineProperty(g,'navigator',{value:{userAgent:'bench',hardwareConcurrency:4,deviceMemory:8,getGamepads:()=>[],maxTouchPoints:0,language:'en-US',connection:{saveData:true}},configurable:true})}catch{}
  g.requestAnimationFrame=()=>0;g.cancelAnimationFrame=()=>{};
  g.addEventListener=listeners.add;g.removeEventListener=listeners.remove;
  g.devicePixelRatio=1;g.innerWidth=1280;g.innerHeight=720;
  g.fetch=(url)=>track((async()=>{
    await new Promise(r=>setImmediate(r));
    const file=resolvePublic(url);
    if(!file||!existsSync(file))return new Response(null,{status:404,statusText:'not found'});
    const bytes=readFileSync(file);
    fetched.push({file:file.slice(publicDir.length+1),bytes:bytes.byteLength});
    return new Response(bytes,{status:200});
  })());
  g.createImageBitmap=async(source)=>{
    let buffer;
    if(source instanceof Blob)buffer=Buffer.from(await source.arrayBuffer());
    else if(source&&typeof source.width==='number')return {width:source.width,height:source.height,close(){}};
    else throw new Error('createImageBitmap: unsupported source');
    const meta=await track(sharp(buffer).metadata());
    return {width:meta.width,height:meta.height,close(){},isBenchBitmap:true};
  };
  if(typeof g.ImageBitmap==='undefined')g.ImageBitmap=class{};
  g.URL.createObjectURL=blob=>{const url=`blob:bench/${++blobCount}`;blobs.set(url,blob);return url};
  g.URL.revokeObjectURL=url=>{blobs.delete(url)};
  g.Worker=BenchWorker;
  g.ProgressEvent??=class ProgressEvent extends Event{constructor(type,init={}){super(type);Object.assign(this,init)}}; // three's FileLoader
}

// Round seven, package C: an in-process Web Worker for three's KTX2Loader. The worker
// source (a Blob URL) runs in its own function scope with a worker-like self; messages
// are delivered on later macrotasks, and every outstanding transcode is tracked so
// settle() waits for it. Same code as the browser's worker, run on this thread.
const blobs=new Map();
let blobCount=0;
class BenchWorker{
  constructor(url){
    this._listeners={};this.onmessage=null;this.onerror=null;this._waiting=[];
    const inside=[];
    const scope={location:{href:'http://bench.local/'},addEventListener:(kind,fn)=>{if(kind==='message')inside.push(fn)},removeEventListener(){},
      postMessage:data=>setImmediate(()=>{this._emit('message',{data});this._waiting.shift()?.()})};
    scope.self=scope;
    this._ready=track((async()=>{
      const blob=blobs.get(url);
      if(!blob)throw new Error(`Worker: unknown script ${url}`);
      const source=await blob.text();
      new Function('self','importScripts','process','require','module','exports','define','window','document',source)
        (scope,()=>{},undefined,undefined,undefined,undefined,undefined,undefined,undefined);
      this._deliver=data=>{for(const fn of inside)fn({data})};
    })());
  }
  postMessage(data){
    if(data?.type&&data.type!=='init')track(new Promise(resolve=>this._waiting.push(resolve)));
    this._ready.then(()=>setImmediate(()=>this._deliver(data)));
  }
  addEventListener(kind,fn){(this._listeners[kind]??=[]).push(fn)}
  removeEventListener(kind,fn){const list=this._listeners[kind];if(list)this._listeners[kind]=list.filter(f=>f!==fn)}
  terminate(){}
  _emit(kind,event){for(const fn of this._listeners[kind]??[])fn(event);this['on'+kind]?.(event)}
}
