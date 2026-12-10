// Round three, Package C: the geometry kit every place is built with.
// A place collects its parts into up to six buckets (matte, sheen, lit, sign,
// ground, glass) and each bucket becomes one merged mesh, so a whole place costs
// at most six draws. Everything is code geometry; text and art come from the
// run-time canvas atlas (atlas.ts).
import * as T from 'three';
import type {AtlasCell} from './atlas';

export type Bucket='matte'|'sheen'|'lit'|'sign'|'ground'|'blink';
export type Vec3=readonly [number,number,number];

const tmp=new T.Color();
const hex=(c:number)=>tmp.setHex(c,T.SRGBColorSpace);

/** Raw vertex streams for one bucket. Non-indexed triangles. */
class Stream{
  constructor(readonly litDefault=false){}
  readonly p:number[]=[];readonly n:number[]=[];readonly c:number[]=[];readonly uv:number[]=[];
  /** lit: night colour; sign: glow strength in .x. */
  readonly extra:number[]=[];
  get count(){return this.p.length/3}
  tri(a:Vec3,b:Vec3,c:Vec3,n:Vec3,color:T.Color,uv?:readonly number[],extra?:Vec3){
    this.p.push(...a,...b,...c);
    for(let i=0;i<3;i++){this.n.push(n[0],n[1],n[2]);this.c.push(color.r,color.g,color.b)}
    this.uv.push(...(uv??[0,0,0,0,0,0]));
    const e=extra??(this.litDefault?[color.r,color.g,color.b]:[0,0,0]);
    for(let i=0;i<3;i++)this.extra.push(e[0],e[1],e[2]);
  }
}

/** A local frame: origin, yaw about +y (radians, 0 = local +z faces world +z). */
export type Frame=Readonly<{x:number;y:number;z:number;yaw:number}>;
export const frame=(x:number,y:number,z:number,yaw=0):Frame=>({x,y,z,yaw});

/** Collects geometry for one place. Coordinates are world metres unless a frame is given. */
export class Kit{
  readonly streams:Record<Bucket,Stream>={matte:new Stream(),sheen:new Stream(),lit:new Stream(true),sign:new Stream(),ground:new Stream(),blink:new Stream()};
  /** Detail level of the build (1 shells and big props, 2 full, 3 full plus small props and every bulb). */
  constructor(readonly level:number){}

  /** Runs `fn` only when the build's level is at least `min`. */
  at(min:number,fn:()=>void){if(this.level>=min)fn()}

  private local(f:Frame|undefined,x:number,y:number,z:number):Vec3{
    if(!f)return [x,y,z];
    const s=Math.sin(f.yaw),c=Math.cos(f.yaw);
    return [f.x+x*c+z*s,f.y+y,f.z-x*s+z*c];
  }
  private dir(f:Frame|undefined,x:number,y:number,z:number):Vec3{
    if(!f)return [x,y,z];
    const s=Math.sin(f.yaw),c=Math.cos(f.yaw);
    return [x*c+z*s,y,-x*s+z*c];
  }

  /** One flat quad a,b,c,d (counter-clockwise seen from the front). */
  quad(bucket:Bucket,a:Vec3,b:Vec3,c:Vec3,d:Vec3,color:number,uv?:readonly number[],extra?:Vec3,night?:number){
    const u=[b[0]-a[0],b[1]-a[1],b[2]-a[2]],v=[d[0]-a[0],d[1]-a[1],d[2]-a[2]];
    let n:Vec3=[u[1]*v[2]-u[2]*v[1],u[2]*v[0]-u[0]*v[2],u[0]*v[1]-u[1]*v[0]];
    const len=Math.hypot(...n)||1;n=[n[0]/len,n[1]/len,n[2]/len];
    const s=this.streams[bucket],col=hex(color).clone();
    const e=night!==undefined?(()=>{const k=hex(night);return [k.r,k.g,k.b] as Vec3})():extra;
    const q=uv??[0,0,1,0,1,1,0,1];
    s.tri(a,b,c,n,col,[q[0],q[1],q[2],q[3],q[4],q[5]],e);
    s.tri(a,c,d,n,col,[q[0],q[1],q[4],q[5],q[6],q[7]],e);
  }

  /**
   * An oriented box: centre cx,cy,cz in frame f (or world), size w (local x),
   * h, d (local z). bottom=false skips the underside (things standing on ground).
   */
  box(bucket:Bucket,cx:number,cy:number,cz:number,w:number,h:number,d:number,color:number,f?:Frame,opt?:{pitch?:number;bottom?:boolean;night?:number;top?:number}){
    const hw=w/2,hh=h/2,hd=d/2,p=opt?.pitch??0,sp=Math.sin(p),cp=Math.cos(p);
    const pt=(x:number,y:number,z:number)=>this.local(f,cx+x,cy+y*cp-z*sp,cz+y*sp+z*cp);
    const v=[pt(-hw,-hh,-hd),pt(hw,-hh,-hd),pt(hw,hh,-hd),pt(-hw,hh,-hd),pt(-hw,-hh,hd),pt(hw,-hh,hd),pt(hw,hh,hd),pt(-hw,hh,hd)];
    const night=opt?.night;
    this.quad(bucket,v[4],v[5],v[6],v[7],color,undefined,undefined,night);// +z
    this.quad(bucket,v[1],v[0],v[3],v[2],color,undefined,undefined,night);// -z
    this.quad(bucket,v[5],v[1],v[2],v[6],color,undefined,undefined,night);// +x
    this.quad(bucket,v[0],v[4],v[7],v[3],color,undefined,undefined,night);// -x
    this.quad(bucket,v[7],v[6],v[2],v[3],opt?.top??color,undefined,undefined,night);// top
    if(opt?.bottom!==false)this.quad(bucket,v[0],v[1],v[5],v[4],color,undefined,undefined,night);
  }

  /** A vertical cylinder (or cone with r2) standing at x,y0,z, height h. */
  cyl(bucket:Bucket,x:number,y0:number,z:number,r:number,h:number,color:number,f?:Frame,seg=8,r2=r,cap=true){
    const s=this.streams[bucket],col=hex(color).clone();
    const [cx,cy,cz]=this.local(f,x,y0,z);
    const slope=(r-r2)/h;
    for(let i=0;i<seg;i++){
      const a=i/seg*Math.PI*2,b=(i+1)/seg*Math.PI*2,m=(a+b)/2;
      const p0:Vec3=[cx+Math.sin(a)*r,cy,cz+Math.cos(a)*r],p1:Vec3=[cx+Math.sin(b)*r,cy,cz+Math.cos(b)*r];
      const p2:Vec3=[cx+Math.sin(b)*r2,cy+h,cz+Math.cos(b)*r2],p3:Vec3=[cx+Math.sin(a)*r2,cy+h,cz+Math.cos(a)*r2];
      const nl=Math.hypot(1,slope),n:Vec3=[Math.sin(m)/nl,slope/nl,Math.cos(m)/nl];
      s.tri(p0,p1,p2,n,col);s.tri(p0,p2,p3,n,col);
      if(cap&&r2>0)s.tri([cx,cy+h,cz],p3,p2,[0,1,0],col);
    }
  }

  /** A round or square bar from a to b (world or frame), thickness t. */
  bar(bucket:Bucket,a:Vec3,b:Vec3,t:number,color:number,f?:Frame,seg=6){
    const A=this.local(f,...a),B=this.local(f,...b);
    const d=new T.Vector3(B[0]-A[0],B[1]-A[1],B[2]-A[2]),len=d.length();
    if(len<1e-4)return;
    d.divideScalar(len);
    const up=Math.abs(d.y)>.9?new T.Vector3(1,0,0):new T.Vector3(0,1,0);
    const u=new T.Vector3().crossVectors(d,up).normalize(),v=new T.Vector3().crossVectors(u,d);
    const s=this.streams[bucket],col=hex(color).clone(),r=t/2;
    for(let i=0;i<seg;i++){
      const a0=(i+.5)/seg*Math.PI*2,a1=(i+1.5)/seg*Math.PI*2,am=(i+1)/seg*Math.PI*2;
      const o0=u.clone().multiplyScalar(Math.cos(a0)*r).addScaledVector(v,Math.sin(a0)*r);
      const o1=u.clone().multiplyScalar(Math.cos(a1)*r).addScaledVector(v,Math.sin(a1)*r);
      const n=u.clone().multiplyScalar(Math.cos(am)).addScaledVector(v,Math.sin(am));
      const p0:Vec3=[A[0]+o0.x,A[1]+o0.y,A[2]+o0.z],p1:Vec3=[A[0]+o1.x,A[1]+o1.y,A[2]+o1.z];
      const p2:Vec3=[B[0]+o1.x,B[1]+o1.y,B[2]+o1.z],p3:Vec3=[B[0]+o0.x,B[1]+o0.y,B[2]+o0.z];
      s.tri(p0,p2,p1,[n.x,n.y,n.z],col);s.tri(p0,p3,p2,[n.x,n.y,n.z],col);
    }
  }

  /** A UV sphere (rings x segments) centred x,y,z. */
  sphere(bucket:Bucket,x:number,y:number,z:number,r:number,color:number,rings=6,seg=10,squash=1){
    const s=this.streams[bucket],col=hex(color).clone();
    const pt=(i:number,j:number):[Vec3,Vec3]=>{
      const a=Math.PI*i/rings,b=Math.PI*2*j/seg,n:Vec3=[Math.sin(a)*Math.sin(b),Math.cos(a),Math.sin(a)*Math.cos(b)];
      return [[x+n[0]*r,y+n[1]*r*squash,z+n[2]*r],n];
    };
    for(let i=0;i<rings;i++)for(let j=0;j<seg;j++){
      const [a,na]=pt(i,j),[b,nb]=pt(i+1,j),[c,nc]=pt(i+1,j+1),[d,nd]=pt(i,j+1);
      const n:Vec3=[(na[0]+nb[0]+nc[0]+nd[0])/4,(na[1]+nb[1]+nc[1]+nd[1])/4,(na[2]+nb[2]+nc[2]+nd[2])/4];
      if(i>0)s.tri(a,b,d,n,col);
      if(i<rings-1)s.tri(b,c,d,n,col);
    }
  }

  /** A small emissive bulb (octahedron) on the lit bucket. */
  bulb(x:number,y:number,z:number,r:number,day:number,night:number){
    const p:Vec3[]=[[x+r,y,z],[x,y,z+r],[x-r,y,z],[x,y,z-r]],top:Vec3=[x,y+r,z],bot:Vec3=[x,y-r*1.3,z];
    const s=this.streams.lit,col=hex(day).clone(),k=hex(night),e:Vec3=[k.r,k.g,k.b];
    for(let i=0;i<4;i++){
      const a=p[i],b=p[(i+1)%4];
      s.tri(b,a,top,[0,1,0],col,undefined,e);s.tri(a,b,bot,[0,-1,0],col,undefined,e);
    }
  }

  /**
   * A string of festoon bulbs hanging from a to b with sag (metres). Wire in
   * matte, bulbs in lit. `every` is the bulb spacing; level 3 halves it.
   */
  festoon(a:Vec3,b:Vec3,sag:number,every=1.1,warm=0xffc879){
    const len=Math.hypot(b[0]-a[0],b[2]-a[2]),steps=Math.max(2,Math.ceil(len/1.6));
    const at=(t:number):Vec3=>[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t-sag*4*t*(1-t),a[2]+(b[2]-a[2])*t];
    for(let i=0;i<steps;i++)this.bar('matte',at(i/steps),at((i+1)/steps),.025,0x2a2826,undefined,3);
    const spacing=this.level>=3?every*.6:every,count=Math.max(1,Math.floor(len/spacing));
    for(let i=1;i<count;i++){
      const [x,y,z]=at(i/count);
      this.bulb(x,y-.09,z,.075,0xd9d0bd,warm);
    }
  }

  /**
   * A text or art panel facing yaw (its front normal points along local +z of
   * frame (x,y,z,yaw)). glow 0 painted, up to 1 lit at night.
   */
  panel(cell:AtlasCell,x:number,y:number,z:number,w:number,h:number,yaw:number,glow=0,pitch=0){
    const s=Math.sin(yaw),c=Math.cos(yaw),sp=Math.sin(pitch),cp=Math.cos(pitch);
    const pt=(u:number,v:number):Vec3=>{
      const ly=v*cp,lz=v*sp;
      return [x+u*c+lz*s,y+ly,z-u*s+lz*c];
    };
    const a=pt(-w/2,-h/2),b=pt(w/2,-h/2),cc=pt(w/2,h/2),d=pt(-w/2,h/2);
    const {u0,v0,u1,v1}=cell;
    this.quad('sign',a,b,cc,d,0xffffff,[u0,v0,u1,v0,u1,v1,u0,v1],[glow,0,0]);
  }

  /** panel() placed in a local frame: lx,ly,lz in the frame, yaw relative to it. */
  panelIn(f:Frame,cell:AtlasCell,lx:number,ly:number,lz:number,w:number,h:number,yaw:number,glow=0,pitch=0){
    const [x,y,z]=this.local(f,lx,ly,lz);
    this.panel(cell,x,y,z,w,h,f.yaw+yaw,glow,pitch);
  }

  /**
   * A flat ground patch (gravel, pavers, paint) following the terrain: the
   * rectangle centred x,z (w along local x, d along local z, rotated yaw),
   * lifted `lift` metres. Subdivided so it hugs gentle slopes.
   */
  patch(x:number,z:number,w:number,d:number,yaw:number,color:number,groundAt:(x:number,z:number)=>number,lift=.045,tile=4,bucket:Bucket='ground'){
    const nx=Math.max(1,Math.ceil(w/tile)),nz=Math.max(1,Math.ceil(d/tile));
    const s=Math.sin(yaw),c=Math.cos(yaw);
    const pt=(i:number,j:number):Vec3=>{
      const u=-w/2+w*i/nx,v=-d/2+d*j/nz,X=x+u*c+v*s,Z=z-u*s+v*c;
      return [X,groundAt(X,Z)+lift,Z];
    };
    for(let i=0;i<nx;i++)for(let j=0;j<nz;j++){
      const a=pt(i,j+1),b=pt(i+1,j+1),cc=pt(i+1,j),dd=pt(i,j);
      const uv=[a[0]/3,a[2]/3,b[0]/3,b[2]/3,cc[0]/3,cc[2]/3,dd[0]/3,dd[2]/3];
      this.quad(bucket,a,b,cc,dd,color,uv);
    }
  }
}

/** Shared uniforms for every place material. */
export const placeUniforms={night:{value:0}};

let matte:T.MeshLambertMaterial|undefined,sheen:T.MeshStandardMaterial|undefined,lit:T.MeshBasicMaterial|undefined;
let groundMat:T.MeshLambertMaterial|undefined;
/** Flashing amber beacons: the module sets its colour scalar every frame. */
export const blinkMaterial=new T.MeshBasicMaterial({vertexColors:true});
const signMats=new Map<T.Texture,T.MeshLambertMaterial>();

function litMaterial(){
  const m=new T.MeshBasicMaterial({vertexColors:true});
  m.onBeforeCompile=shader=>{
    shader.uniforms.placeNight=placeUniforms.night;
    shader.vertexShader='attribute vec3 nightColor;\nuniform float placeNight;\n'+shader.vertexShader.replace('#include <color_vertex>',
      '#include <color_vertex>\n  vColor.rgb = mix(vColor.rgb, nightColor, clamp(placeNight, 0.0, 1.0));');
  };
  m.customProgramCacheKey=()=>'places-lit-v1';
  return m;
}

function signMaterial(map:T.Texture){
  const m=new T.MeshLambertMaterial({map,transparent:false,alphaTest:.35,side:T.DoubleSide});
  m.onBeforeCompile=shader=>{
    shader.uniforms.placeNight=placeUniforms.night;
    shader.vertexShader='attribute vec3 glow;\nvarying float vGlow;\n'+shader.vertexShader.replace('#include <uv_vertex>','#include <uv_vertex>\n  vGlow = glow.x;');
    shader.fragmentShader='uniform float placeNight;\nvarying float vGlow;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
      '#include <emissivemap_fragment>\n  totalEmissiveRadiance += diffuseColor.rgb * (vGlow * clamp(placeNight, 0.0, 1.0) * 0.9 + 0.16 * (1.0 - clamp(placeNight, 0.0, 1.0)));');
  };
  m.customProgramCacheKey=()=>'places-sign-v2';
  m.polygonOffset=true;m.polygonOffsetFactor=-1;m.polygonOffsetUnits=-1;
  return m;
}

/** A tiling grain texture for gravel, pavers and lot surfaces (tinted by vertex colour). */
function grainTexture(){
  const size=256,canvas=document.createElement('canvas');canvas.width=canvas.height=size;
  const g=canvas.getContext('2d')!,img=g.createImageData(size,size);
  let seed=91;const rnd=()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296};
  const base=new Float32Array(size*size);
  for(let i=0;i<base.length;i++)base[i]=.80+rnd()*.24;
  // pebbles: soft blobs, wrapped so the tile repeats
  for(let k=0;k<1400;k++){
    const cx=rnd()*size,cy=rnd()*size,r=1+rnd()*3.2,v=.62+rnd()*.58;
    for(let y=-4;y<=4;y++)for(let x=-4;x<=4;x++){
      const d=Math.hypot(x,y)/r;if(d>1)continue;
      const px=((Math.floor(cx+x)%size)+size)%size,py=((Math.floor(cy+y)%size)+size)%size;
      base[py*size+px]=base[py*size+px]*(.35+d*.65)+v*(1-d)*.65;
    }
  }
  for(let i=0;i<base.length;i++){
    const v=Math.max(0,Math.min(255,base[i]*232));
    img.data[i*4]=v;img.data[i*4+1]=v*.985;img.data[i*4+2]=v*.96;img.data[i*4+3]=255;
  }
  g.putImageData(img,0,0);
  const t=new T.CanvasTexture(canvas);
  t.wrapS=t.wrapT=T.RepeatWrapping;t.colorSpace=T.SRGBColorSpace;t.anisotropy=4;
  return t;
}

export function placeMaterials(atlas:T.Texture){
  matte??=new T.MeshLambertMaterial({vertexColors:true});
  sheen??=Object.assign(new T.MeshStandardMaterial({vertexColors:true,roughness:.38,metalness:.55}),{envMapIntensity:1.4});
  lit??=litMaterial();
  if(!groundMat){
    groundMat=new T.MeshLambertMaterial({vertexColors:true,map:grainTexture()});
    groundMat.polygonOffset=true;groundMat.polygonOffsetFactor=-2;groundMat.polygonOffsetUnits=-2;
  }
  let sign=signMats.get(atlas);
  if(!sign){sign=signMaterial(atlas);signMats.set(atlas,sign)}
  return {matte,sheen,lit,sign,ground:groundMat,blink:blinkMaterial} as Record<Bucket,T.Material>;
}

export function disposeSignMaterial(atlas:T.Texture){
  signMats.get(atlas)?.dispose();signMats.delete(atlas);
}

/** Turns a kit into meshes (one per non-empty bucket). */
export function kitMeshes(kit:Kit,materials:Record<Bucket,T.Material>,name:string):T.Mesh[]{
  const out:T.Mesh[]=[];
  for(const bucket of ['matte','sheen','lit','sign','ground','blink'] as Bucket[]){
    const s=kit.streams[bucket];
    if(!s.count)continue;
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(s.p,3));
    g.setAttribute('normal',new T.Float32BufferAttribute(s.n,3));
    g.setAttribute('color',new T.Float32BufferAttribute(s.c,3));
    if(bucket==='sign'||bucket==='ground')g.setAttribute('uv',new T.Float32BufferAttribute(s.uv,2));
    if(bucket==='lit')g.setAttribute('nightColor',new T.Float32BufferAttribute(s.extra,3));
    if(bucket==='sign')g.setAttribute('glow',new T.Float32BufferAttribute(s.extra,3));
    g.computeBoundingSphere();
    const mesh=new T.Mesh(g,materials[bucket]);
    mesh.name=`places/${name}/${bucket}`;
    mesh.castShadow=bucket==='matte'||bucket==='sheen';
    mesh.receiveShadow=bucket!=='lit'&&bucket!=='blink';
    mesh.matrixAutoUpdate=false;mesh.updateMatrix();
    out.push(mesh);
  }
  return out;
}
