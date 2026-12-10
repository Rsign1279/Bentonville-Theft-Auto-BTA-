// Dust and debris for car hits (package C1, Medium and above): one pooled
// InstancedMesh of camera-facing quads, one draw call while anything is alive and
// none otherwise. Debris is small dark chips of bumper plastic and pale glass that
// fall and skitter; dust is soft road grit that billows and fades. No blood.
import {
  Color, DataTexture, DoubleSide, DynamicDrawUsage, InstancedBufferAttribute, InstancedMesh, LinearFilter,
  MeshLambertMaterial, Object3D, PlaneGeometry, Quaternion, RGBAFormat, Vector3,
  type Camera, type Scene,
} from 'three';

/** debris: a vehicle strikes a person; dust: a thrown body meets the road. */
export type ParticleBurst='debris'|'dust';
type Ground=(x:number,z:number,ceiling?:number)=>number;
type Particle={x:number;y:number;z:number;vx:number;vy:number;vz:number;age:number;life:number;size:number;grow:number;
  spin:number;turn:number;alpha:number;kind:0|1;color:number;rest:boolean};

const G=9.81;
let seed=0x2f6e2b1;
const random=()=>{seed=(Math.imul(seed^(seed>>>15),seed|1)+0x6d2b79f5)>>>0;return seed/4294967296};
const dustTints=[0x8d8679,0x9a9384,0x7d776c];
const chipTints=[0x2b2d30,0x3c3f43,0x1d1f22,0xc9d6dc,0xa9b8bf];

/** A soft round sprite, generated once (no asset fetch). */
function spriteTexture(){
  const size=32,data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const dx=(x+.5)/size*2-1,dy=(y+.5)/size*2-1,r=Math.min(1,Math.hypot(dx,dy));
    const a=Math.round(255*Math.pow(Math.max(0,1-r),1.6));
    // three's alphaMap reads the green channel, so the falloff goes in RGB as well as A.
    const i=(y*size+x)*4;data[i]=data[i+1]=data[i+2]=data[i+3]=a;
  }
  const texture=new DataTexture(data,size,size,RGBAFormat);
  texture.magFilter=LinearFilter;texture.minFilter=LinearFilter;texture.needsUpdate=true;
  return texture;
}

export class ImpactParticles {
  readonly mesh:InstancedMesh;
  private readonly alpha:InstancedBufferAttribute;
  private readonly pool:Particle[]=[];
  private readonly live:Particle[]=[];
  private readonly dummy=new Object3D();
  private readonly facing=new Quaternion();
  private readonly roll=new Quaternion();
  private readonly axis=new Vector3(0,0,1);
  private readonly tint=new Color();
  private limit:number;
  private shown=true;

  constructor(private readonly scene:Scene,capacity:number,private readonly ground:Ground){
    this.limit=Math.max(1,Math.floor(capacity));
    const geometry=new PlaneGeometry(1,1);
    // Normals point up the sprite so dust is lit like the road it rises from.
    const normals=geometry.getAttribute('normal');
    for(let i=0;i<normals.count;i++)normals.setXYZ(i,0,1,0);
    this.alpha=new InstancedBufferAttribute(new Float32Array(this.limit),1);
    this.alpha.setUsage(DynamicDrawUsage);
    geometry.setAttribute('impactAlpha',this.alpha);
    const material=new MeshLambertMaterial({color:0xffffff,alphaMap:spriteTexture(),transparent:true,depthWrite:false,
      side:DoubleSide});
    material.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nattribute float impactAlpha;\nvarying float vImpactAlpha;')
        .replace('#include <begin_vertex>','#include <begin_vertex>\nvImpactAlpha=impactAlpha;');
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\nvarying float vImpactAlpha;')
        .replace('#include <alphamap_fragment>','#include <alphamap_fragment>\ndiffuseColor.a*=vImpactAlpha;');
    };
    material.customProgramCacheKey=()=>'impact-particles-v1';
    this.mesh=new InstancedMesh(geometry,material,this.limit);
    this.mesh.instanceMatrix.setUsage(DynamicDrawUsage);
    this.mesh.setColorAt(0,this.tint.set(0xffffff));
    this.mesh.instanceColor!.setUsage(DynamicDrawUsage);
    this.mesh.count=0;
    this.mesh.visible=false;
    this.mesh.frustumCulled=false;
    this.mesh.castShadow=this.mesh.receiveShadow=false;
    this.mesh.renderOrder=2;
    this.mesh.name='impact-particles';
    scene.add(this.mesh);
  }

  get count(){return this.live.length}
  get capacity(){return this.limit}

  /** Lowers the live limit (the buffers keep their size); oldest particles go first. */
  setCapacity(capacity:number){
    const next=Math.max(1,Math.min(this.alpha.count,Math.floor(capacity)));
    this.limit=next;
    while(this.live.length>next)this.pool.push(this.live.shift()!);
  }

  setVisible(visible:boolean){this.shown=visible;this.mesh.visible=visible&&this.live.length>0}

  private take(){
    if(this.live.length>=this.limit)this.pool.push(this.live.shift()!);
    const p=this.pool.pop()??{x:0,y:0,z:0,vx:0,vy:0,vz:0,age:0,life:1,size:.1,grow:0,spin:0,turn:0,alpha:1,kind:0,color:0,rest:false};
    this.live.push(p);
    return p;
  }

  /** A burst at a world point; (vx, vz) is the motion that caused it, strength 0..1. */
  spawn(kind:ParticleBurst,x:number,y:number,z:number,vx:number,vz:number,strength:number){
    const s=Math.max(0,Math.min(1,strength)),speed=Math.hypot(vx,vz),dx=speed>1e-3?vx/speed:0,dz=speed>1e-3?vz/speed:0;
    if(kind==='debris'){
      const chips=Math.round(4+10*s),puffs=Math.round(1+3*s);
      for(let i=0;i<chips;i++){
        const p=this.take(),spread=(random()-.5)*2,lift=1.2+random()*3.2*s;
        const forward=speed*(.35+random()*.5);
        p.kind=1;p.x=x+(random()-.5)*.4;p.y=y+random()*.45;p.z=z+(random()-.5)*.4;
        p.vx=dx*forward+dz*spread*2.2;p.vz=dz*forward-dx*spread*2.2;p.vy=lift;
        p.size=.035+random()*.05;p.grow=0;p.life=1.4+random()*1.2;p.age=0;p.alpha=1;
        p.spin=random()*Math.PI*2;p.turn=(random()-.5)*24;p.rest=false;
        p.color=chipTints[(i+(s>.5?0:1))%(s>.55?chipTints.length:3)];
      }
      for(let i=0;i<puffs;i++)this.dust(x,y-.35,z,dx,dz,speed*.12,.6+.6*s,.55+.35*s);
      return;
    }
    const puffs=Math.round(2+4*s);
    for(let i=0;i<puffs;i++)this.dust(x,y,z,dx,dz,speed*.25,.5+.9*s,.5+.4*s);
  }

  private dust(x:number,y:number,z:number,dx:number,dz:number,carry:number,size:number,alpha:number){
    const p=this.take(),a=random()*Math.PI*2,out=.4+random()*1.1;
    p.kind=0;p.x=x+(random()-.5)*.3;p.y=Math.max(y,this.ground(x,z,y+1)+.1);p.z=z+(random()-.5)*.3;
    p.vx=Math.cos(a)*out+dx*carry;p.vz=Math.sin(a)*out+dz*carry;p.vy=.25+random()*.55;
    p.size=size*(.35+random()*.25);p.grow=size*(1.1+random()*.8);p.life=1.1+random()*1.3;p.age=0;p.alpha=alpha*(.45+random()*.35);
    p.spin=random()*Math.PI*2;p.turn=(random()-.5)*.8;p.rest=false;
    p.color=dustTints[Math.floor(random()*dustTints.length)];
  }

  update(dt:number,camera:Camera){
    const step=Math.min(Math.max(dt,0),.1);
    for(let i=this.live.length-1;i>=0;i--){
      const p=this.live[i];
      p.age+=step;
      if(p.age>=p.life){this.pool.push(p);this.live.splice(i,1);continue}
      if(p.kind===1){
        if(!p.rest){
          p.vy-=G*step;
          p.x+=p.vx*step;p.y+=p.vy*step;p.z+=p.vz*step;p.spin+=p.turn*step;
          const floor=this.ground(p.x,p.z,p.y+.5)+p.size*.3;
          if(p.y<floor){
            p.y=floor;
            if(p.vy<-1.2){p.vy*=-.28;p.vx*=.55;p.vz*=.55;p.turn*=.5}
            else{p.vy=0;p.vx*=.2;p.vz*=.2;if(Math.hypot(p.vx,p.vz)<.15)p.rest=true}
          }
        }
      }else{
        const drag=Math.exp(-2.6*step);
        p.vx*=drag;p.vz*=drag;p.vy=p.vy*drag-.05*step;
        p.x+=p.vx*step;p.y+=p.vy*step;p.z+=p.vz*step;p.spin+=p.turn*step;
        p.size+=p.grow*step/p.life;
      }
    }
    const count=this.live.length;
    this.mesh.count=count;
    this.mesh.visible=this.shown&&count>0;
    if(!count)return;
    this.facing.copy(camera.quaternion);
    for(let i=0;i<count;i++){
      const p=this.live[i],t=p.age/p.life;
      const fade=p.kind===1?Math.min(1,(1-t)*3):Math.min(1,p.age*8)*(1-t)*(1-t);
      this.dummy.position.set(p.x,p.y,p.z);
      this.dummy.quaternion.copy(this.facing).multiply(this.roll.setFromAxisAngle(this.axis,p.spin));
      const s=p.kind===1?p.size:p.size;
      this.dummy.scale.set(s,p.kind===1?s*.7:s,s);
      this.dummy.updateMatrix();
      this.mesh.setMatrixAt(i,this.dummy.matrix);
      this.mesh.setColorAt(i,this.tint.set(p.color));
      this.alpha.setX(i,p.alpha*fade);
    }
    this.mesh.instanceMatrix.needsUpdate=true;
    this.mesh.instanceColor!.needsUpdate=true;
    this.alpha.needsUpdate=true;
  }

  dispose(){
    this.scene.remove(this.mesh);
    this.mesh.geometry.dispose();
    const material=this.mesh.material as MeshLambertMaterial;
    material.alphaMap?.dispose();material.dispose();
    this.mesh.dispose();
    this.live.length=this.pool.length=0;
  }
}
