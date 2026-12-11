// Riders and joggers (Medium and up): road cyclists in twos and threes on the
// Greenway, mountain bikers on the Coler loop, joggers on both trails and round
// the Square mornings and evenings. Kinematic along the trail centre lines.
// Everything is drawn in three instanced meshes: bike frames, wheels and one
// capsule batch for every body part, crank and helmet.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {WorldContext,WorldFrame} from '../core/realismHooks';
import {streetBeacon} from './beacon';
import {hash} from './sites';
import {pedestrianCycle,pedestrianStance,pedestrianStep} from '../entities/pedestrianMotion';
import {nearestOnPath,paths,samplePath,type PathName,type TrailPath} from './paths';

export type TravellerKind='road'|'mtb'|'jog';

type Member={
  kind:TravellerKind;seed:number;
  /** Metres behind the group's lead along the path, and to the right of the centre line. */
  back:number;lateral:number;
  scale:number;jersey:number;shorts:number;skin:number;helmet:number;shoe:number;frame:number;
  crank:number;spin:number;phase:number;
  /** Seconds left lying down after a knock; 0 when riding. */
  down:number;downSide:number;
  x:number;y:number;z:number;yaw:number;roll:number;
};
type Group={path:TrailPath;s:number;dir:1|-1;speed:number;cruise:number;members:Member[];coastUntil:number;id:number};

const jerseys=[0xc8342b,0x1d5fae,0xf0c419,0xf4f4f0,0x1c1d21,0x1f8f8a,0xe0772b,0x6d3fa0,0x2e9b4f,0xd6457c];
const skins=[0xf0c8a6,0xdba882,0xb98260,0x8d5a3b,0x5e3a26,0xe8b996];
const helmets=[0xf4f4f0,0x1c1d21,0xc8342b,0x1d5fae,0x2f3a42,0xf0c419];
const frames=[0xc8342b,0x1c1d21,0xf4f4f0,0x1d5fae,0x2f6f4f,0x8a8f94,0xe0772b,0x16405e];
const darkPart=0x24272b;

const capacity={pills:200,frames:40,wheels:80};

/** Unit capsule: radius .5, total height 2 (y -1..1). */
function capsule(){
  const g=new T.CapsuleGeometry(.5,1,2,8);
  g.deleteAttribute('uv');
  return g;
}

function tube(a:T.Vector3,b:T.Vector3,r:number,color:number,radial=6){
  const length=a.distanceTo(b);
  const g=new T.CylinderGeometry(r,r,length,radial,1,false);
  g.deleteAttribute('uv');
  const q=new T.Quaternion().setFromUnitVectors(new T.Vector3(0,1,0),b.clone().sub(a).normalize());
  g.applyQuaternion(q);
  g.translate((a.x+b.x)/2,(a.y+b.y)/2,(a.z+b.z)/2);
  return paint(g,color);
}
function box(x:number,y:number,z:number,w:number,h:number,d:number,color:number){
  const g=new T.BoxGeometry(w,h,d);g.deleteAttribute('uv');g.translate(x,y,z);return paint(g,color);
}
function paint(g:T.BufferGeometry,color:number){
  const c=new T.Color(color),n=g.getAttribute('position').count,a=new Float32Array(n*3);
  for(let i=0;i<n;i++){a[i*3]=c.r;a[i*3+1]=c.g;a[i*3+2]=c.b}
  g.setAttribute('color',new T.BufferAttribute(a,3));
  return g.index?g.toNonIndexed():g;
}

/** Bike frame in bike space: ground under the middle of the wheelbase, +z forward. White parts take the instance colour. */
export const bike={rear:new T.Vector3(0,.34,-.5),front:new T.Vector3(0,.34,.5),bb:new T.Vector3(0,.28,-.06),
  seat:new T.Vector3(0,.86,-.23),headTop:new T.Vector3(0,.86,.33),headBottom:new T.Vector3(0,.69,.38),
  saddle:new T.Vector3(0,.93,-.26),bar:new T.Vector3(0,.95,.4),crank:.17,wheel:.34};
function frameGeometry(){
  const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
  const w=0xffffff,parts:T.BufferGeometry[]=[];
  const {rear,front,bb,seat,headTop,headBottom,saddle,bar}=bike;
  parts.push(tube(seat,headTop,.019,w),tube(bb,headBottom,.024,w),tube(bb,seat,.019,w),tube(headBottom,headTop,.026,w));
  for(const side of [-1,1]){
    const r=v(side*.065,rear.y,rear.z);
    parts.push(tube(bb.clone().setX(side*.03),r,.011,w),tube(seat.clone().setX(side*.02),r,.01,w));
    parts.push(tube(headBottom.clone().setX(side*.02),v(side*.05,front.y,front.z),.014,w));
  }
  // Stem, bars with grips, seat post and saddle, chainring and a bottle.
  parts.push(tube(headTop,bar,.014,darkPart),tube(v(-.27,bar.y,bar.z+.02),v(.27,bar.y,bar.z+.02),.012,darkPart));
  for(const side of [-1,1])parts.push(tube(v(side*.2,bar.y,bar.z+.02),v(side*.27,bar.y,bar.z+.02),.017,0x15171a));
  parts.push(tube(seat,saddle,.012,0x9a9da0),box(0,saddle.y+.015,saddle.z+.03,.12,.04,.27,0x15171a));
  const ring=new T.CylinderGeometry(.1,.1,.012,14);ring.deleteAttribute('uv');ring.rotateZ(Math.PI/2);ring.translate(-.055,bb.y,bb.z);
  parts.push(paint(ring,0x8d9296));
  parts.push(tube(v(0,.5,-.03),v(0,.66,.06),.034,0xd9dde0));
  return mergeGeometries(parts.map(p=>p.index?p.toNonIndexed():p))!;
}
function wheelGeometry(){
  const parts:T.BufferGeometry[]=[];
  const tyre=new T.TorusGeometry(bike.wheel-.02,.02,5,16);tyre.deleteAttribute('uv');tyre.rotateY(Math.PI/2);
  parts.push(paint(tyre,0x1b1c1e));
  const rim=new T.TorusGeometry(bike.wheel-.045,.011,3,16);rim.deleteAttribute('uv');rim.rotateY(Math.PI/2);
  parts.push(paint(rim,0x9ea3a8));
  for(let i=0;i<4;i++){
    const spoke=new T.BoxGeometry(.004,(bike.wheel-.05)*2,.006);spoke.deleteAttribute('uv');spoke.rotateX(i*Math.PI/4);
    parts.push(paint(spoke,0xb8bcc0));
  }
  const hub=new T.CylinderGeometry(.025,.025,.1,8);hub.deleteAttribute('uv');hub.rotateZ(Math.PI/2);parts.push(paint(hub,0x5a5f64));
  return mergeGeometries(parts.map(p=>p.index?p.toNonIndexed():p))!;
}

const tmpA=new T.Vector3(),tmpB=new T.Vector3(),tmpC=new T.Vector3(),tmpD=new T.Vector3();
const basisX=new T.Vector3(),basisY=new T.Vector3(),basisZ=new T.Vector3();
const sample={x:0,z:0,dx:0,dz:0};

/** Two-bone IK in the plane of root, target and a pole hint: returns the middle joint in out. */
export function solveTwoBone(root:T.Vector3,target:T.Vector3,upper:number,lower:number,pole:T.Vector3,out:T.Vector3){
  const d=tmpA.subVectors(target,root);
  let len=d.length();
  const reach=upper+lower-1e-3;
  if(len>reach){d.multiplyScalar(reach/len);len=reach}
  len=Math.max(len,Math.abs(upper-lower)+1e-3);
  const dir=d.normalize();
  const a=(upper*upper-lower*lower+len*len)/(2*len);
  const h=Math.sqrt(Math.max(0,upper*upper-a*a));
  const bend=tmpB.copy(pole).addScaledVector(dir,-pole.dot(dir));
  if(bend.lengthSq()<1e-8)bend.set(0,0,1);
  bend.normalize();
  return out.copy(root).addScaledVector(dir,a).addScaledVector(bend,h);
}

export class Riders {
  private readonly pills:T.InstancedMesh;
  private readonly frames:T.InstancedMesh;
  private readonly wheels:T.InstancedMesh;
  private readonly groups:Group[]=[];
  private nextId=1;
  private quota=0;
  private pillCount=0;frameCount=0;wheelCount=0;
  private readonly matrix=new T.Matrix4();
  private readonly bikeMatrix=new T.Matrix4();
  private readonly local=new T.Matrix4();
  private readonly color=new T.Color();
  private readonly quaternion=new T.Quaternion();
  private readonly euler=new T.Euler(0,0,0,'YXZ');
  private readonly frustum=new T.Frustum();
  private readonly projection=new T.Matrix4();
  private readonly sphere=new T.Sphere(new T.Vector3(),1.4);
  private staged=new Set<PathName>();
  private readonly lastEye=new T.Vector3(1e9,0,0);
  private time=0;
  readonly counts={riders:0,joggers:0,drawn:0,down:0};

  constructor(private readonly context:WorldContext){
    const pills=new T.MeshStandardMaterial({color:0xffffff,roughness:.72,metalness:0});
    pills.name='Street life people';
    const metal=new T.MeshStandardMaterial({vertexColors:true,roughness:.42,metalness:.35});
    metal.name='Street life bikes';
    this.pills=this.batch(capsule(),pills,capacity.pills,'Street life people');
    this.frames=this.batch(frameGeometry(),metal,capacity.frames,'Street life bike frames');
    this.wheels=this.batch(wheelGeometry(),metal,capacity.wheels,'Street life bike wheels');
    this.pills.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity.pills*3),3);
    this.frames.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity.frames*3),3);
    this.wheels.instanceColor=new T.InstancedBufferAttribute(new Float32Array(capacity.wheels*3),3);
  }

  private batch(geometry:T.BufferGeometry,material:T.Material,count:number,name:string){
    const mesh=new T.InstancedMesh(geometry,material,count);
    mesh.name=name;mesh.count=0;mesh.frustumCulled=false;mesh.visible=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.context.scene.add(mesh);
    return mesh;
  }

  setBudget(quota:number,shadows:boolean){
    this.quota=quota;
    for(const mesh of [this.pills,this.frames,this.wheels])mesh.castShadow=shadows;
    if(quota<=0){this.groups.length=0;this.hide()}
  }

  /** Puts riders in front of the camera now, on whichever trail is nearest (for captures). */
  stage(){this.staged.clear();this.groups.length=0;this.forceStage=true}
  private forceStage=false;

  private member(kind:TravellerKind,seed:number,back:number,lateral:number):Member{
    const u=(k:number)=>hash(seed*97+k);
    const pick=<V>(list:readonly V[],k:number)=>list[Math.floor(u(k)*list.length)%list.length];
    return {kind,seed,back,lateral,scale:.93+u(1)*.13,jersey:pick(jerseys,2),shorts:kind==='jog'&&u(3)<.4?pick([0x2c3e57,0x5a5f66,0x1c1d21],4):0x16171a,
      skin:pick(skins,5),helmet:kind==='jog'?(u(6)<.5?pick([0x3a2a1e,0x1a1410,0x8a6a45,0xc7a66b],7):pick(helmets,8)):pick(helmets,9),
      shoe:pick([0xf2f2ee,0x1c1d21,0xd94b3c,0x3c6fd1],10),frame:kind==='mtb'?pick([0x2f6f4f,0xe0772b,0x1c1d21,0x16405e,0x8a8f94],11):pick(frames,12),
      crank:u(13),spin:u(14)*6,phase:u(15),down:0,downSide:u(16)<.5?-1:1,x:0,y:0,z:0,yaw:0,roll:0};
  }

  /** A new group on path at arc length s. */
  private spawn(path:TrailPath,s:number,dir:1|-1,kind:TravellerKind,size:number){
    const seed=this.nextId*131+Math.floor(this.time*7);
    const cruise=kind==='road'?5.6+hash(seed)*2.4:kind==='mtb'?4+hash(seed)*2:2.5+hash(seed)*.9;
    const members:Member[]=[];
    const keep=kind==='jog'?(path.name==='coler'?.75:1.25):path.name==='coler'?.3:.85;
    for(let i=0;i<size;i++){
      const side=kind==='jog'&&size===2?(i?.42:-.42):(i%2&&kind==='road'?.16:0)+(hash(seed+i)-.5)*.12;
      members.push(this.member(kind,seed+i*17,kind==='jog'&&size===2?0:i*(kind==='road'?1.95:kind==='mtb'?6.5:2.2),keep+side));
    }
    this.groups.push({path,s,dir,speed:cruise*.9,cruise,members,coastUntil:0,id:this.nextId++});
  }

  private wanted(frame:WorldFrame){
    const hour=frame.hour,eye=frame.camera.position;
    const out:{path:TrailPath;count:number;near:number}[]=[];
    if(this.quota<=0||!frame.outdoor||frame.night>.65)return out;
    const daylight=hour>=6&&hour<20.6;
    const commute=hour>=6&&hour<9.2||hour>=16.8&&hour<20.2;
    for(const name of ['greenway','coler','square'] as const){
      const path=paths[name];
      if(name==='greenway'&&(frame.mission.contract==='race'||frame.mission.exhibitionRace))continue;
      if(name==='square'?!commute:!daylight)continue;
      const near=nearestOnPath(path,eye.x,eye.z);
      if(near.distance>230)continue;
      out.push({path,count:0,near:near.distance});
    }
    out.sort((a,b)=>a.near-b.near);
    // The nearest trail gets most of the quota; the square only ever a few joggers.
    let left=this.quota;
    for(const [i,w] of out.entries()){
      const share=i===0?left:Math.min(left,Math.ceil(this.quota/3));
      w.count=w.path.name==='square'?Math.min(share,3):share;
      left-=w.count;
    }
    return out;
  }

  update(frame:WorldFrame,player:Readonly<{x:number;z:number;speed:number;vehicle:string|null}>,listener:T.Vector3){
    const dt=Math.min(.1,Math.max(0,frame.dt));
    this.time+=dt;
    const want=this.wanted(frame);
    // Drop groups on trails no longer wanted, or far along the path from the camera.
    const eye=frame.camera.position;
    for(let i=this.groups.length-1;i>=0;i--){
      const g=this.groups[i],w=want.find(x=>x.path===g.path);
      const lead=g.members[0];
      const far=Math.hypot(lead.x-eye.x,lead.z-eye.z)>260&&lead.x!==0;
      if(!w||far){this.groups.splice(i,1);continue}
    }
    // A camera cut (teleport, cutscene, capture) re-stages the trails in view.
    const jumped=this.lastEye.distanceTo(eye)>40;
    this.lastEye.copy(eye);
    for(const w of want){
      const stage=this.forceStage||jumped||!this.staged.has(w.path.name);
      if(stage)for(let i=this.groups.length-1;i>=0;i--)if(this.groups[i].path===w.path)this.groups.splice(i,1);
      let have=this.groups.filter(g=>g.path===w.path).reduce((n,g)=>n+g.members.length,0);
      const at=nearestOnPath(w.path,eye.x,eye.z).s;
      const forward=this.forwardAlong(w.path,at,frame.camera);
      let tries=0,placed=0;
      while(have<w.count&&tries++<8){
        const left=w.count-have,id=this.nextId;
        const kind:TravellerKind=w.path.name==='square'?'jog':
          (w.path.name==='greenway'?(hash(id*7+3)<.3?'jog':'road'):(hash(id*7+3)<.25?'jog':'mtb'));
        const size=Math.min(left,kind==='road'?(hash(id)<.55?2:3):kind==='jog'?(hash(id+5)<.3?2:1):(hash(id+2)<.45?2:1));
        let s:number,d:1|-1;
        if(stage){
          // In view now: the nearest group rides away from the camera, the next comes toward it, and so on.
          const ahead=[10,22,36,52,70][Math.min(4,placed)]+hash(id*3)*5;
          s=at+forward*ahead;
          d=(placed%2===0?forward:-forward) as 1|-1;
        }else{
          // Out past the view along the path; most groups head toward the camera.
          s=at+(hash(id*5)<.5?1:-1)*(150+hash(id*9)*60);
          d=(hash(id*11)<.65?Math.sign(at-s)||1:Math.sign(s-at)||1) as 1|-1;
        }
        if(w.path.name==='coler')d=kind==='jog'?-1:1;
        if(w.path.name==='square')d=1;
        placed++;
        if(!w.path.loop&&(s<5||s>w.path.length-5)){have+=size;continue}
        this.spawn(w.path,s,d,kind,size);
        have+=size;
      }
      this.staged.add(w.path.name);
    }
    this.forceStage=false;
    // Simulate.
    let freewheel=Infinity,anyRider=Infinity;
    this.counts.riders=this.counts.joggers=this.counts.down=0;
    for(const g of this.groups)this.step(g,dt,frame,player);
    for(const g of this.groups)for(const m of g.members){
      const d=Math.hypot(m.x-listener.x,m.z-listener.z);
      if(m.kind!=='jog'){
        this.counts.riders++;
        anyRider=Math.min(anyRider,d);
        if(this.time<g.coastUntil||g.speed<g.cruise*.8)freewheel=Math.min(freewheel,d);
      }else this.counts.joggers++;
      if(m.down>0)this.counts.down++;
    }
    streetBeacon.freewheel=freewheel;streetBeacon.rider=anyRider;
    this.draw(frame);
  }

  /** +1 when increasing arc length points the way the camera looks, else -1. */
  private forwardAlong(path:TrailPath,s:number,camera:T.Camera){
    samplePath(path,s,1,0,sample);
    camera.getWorldDirection(tmpC);
    return sample.dx*tmpC.x+sample.dz*tmpC.z>=0?1:-1;
  }

  private step(g:Group,dt:number,frame:WorldFrame,player:Readonly<{x:number;z:number;speed:number;vehicle:string|null}>){
    const path=g.path;
    let target=g.cruise;
    // Slow behind the player on the trail; stop short of a street when a car is near the crossing.
    const lead=g.members[0];
    if(lead.x||lead.z){
      const ax=player.x-lead.x,az=player.z-lead.z;
      samplePath(path,g.s,g.dir,0,sample);
      const ahead=ax*sample.dx+az*sample.dz,side=Math.abs(-ax*sample.dz+az*sample.dx);
      if(ahead>0&&ahead<14&&side<2.6)target=Math.min(target,Math.max(player.vehicle?0:1.3,(ahead-3.5)*.7));
    }
    for(const c of path.crossings){
      const to=g.dir>0?c.s0-g.s:g.s-c.s1;
      if(to<-.5||to>16)continue;
      const car=player.vehicle&&Math.hypot(player.x-c.x,player.z-c.z)<20;
      if(car&&to>0)target=Math.min(target,Math.max(0,(to-2.2)*.9));
    }
    if(g.members.some(m=>m.down>0))target=0;
    // Riders coast now and then (and the freewheel ticks).
    if(lead.kind!=='jog'&&this.time>g.coastUntil+6&&hash(g.id*13+Math.floor(this.time))<.04*dt*60)g.coastUntil=this.time+1.5+hash(g.id)*2;
    const rate=target<g.speed?2.6:1.1;
    g.speed+=Math.max(-rate*dt,Math.min(rate*dt,target-g.speed));
    if(g.speed<.05&&target===0)g.speed=0;
    g.s+=g.dir*g.speed*dt;
    if(!path.loop&&(g.s<2||g.s>path.length-2)){g.dir=g.dir>0?-1:1;g.s=Math.max(2,Math.min(path.length-2,g.s))}
    const coasting=this.time<g.coastUntil||target<g.speed-.2;
    for(const m of g.members){
      const s=g.s-g.dir*m.back;
      samplePath(path,s,g.dir,m.lateral+Math.sin(this.time*.7+m.seed)*.05,sample);
      const yaw=Math.atan2(sample.dx,sample.dz);
      // Lean into corners: the change of heading over the last frame.
      const turn=m.yaw===0&&m.x===0?0:Math.atan2(Math.sin(yaw-m.yaw),Math.cos(yaw-m.yaw))/Math.max(dt,1e-3);
      m.roll+=((m.kind==='jog'?0:Math.max(-.35,Math.min(.35,turn*g.speed*.11)))-m.roll)*Math.min(1,dt*4);
      m.x=sample.x;m.z=sample.z;m.yaw=yaw;
      m.y=this.context.ground(m.x,m.z);
      if(m.kind==='jog'){
        // One stride cycle per pedestrianCycle metres, so the stance foot keeps pace with the trail.
        m.phase+=dt*g.speed/(pedestrianCycle(g.speed)*m.scale*.93/.9);
      }else{
        if(!coasting||g.speed<.4)m.crank+=dt*(g.speed/g.cruise)*1.45*(g.speed<.4?0:1);
        m.spin+=dt*g.speed/bike.wheel;
      }
      // A car that strikes a rider or runner knocks them down for a few seconds (no injury shown).
      if(m.down>0)m.down=Math.max(0,m.down-dt);
      else if(player.vehicle&&player.speed>3&&Math.hypot(player.x-m.x,player.z-m.z)<1.7){
        m.down=4.5;m.downSide=Math.sign(-(player.x-m.x)*Math.cos(yaw)+(player.z-m.z)*Math.sin(yaw))||1;
        this.context.audio.impact(Math.min(1,player.speed/16),'body');
      }
    }
  }

  private draw(frame:WorldFrame){
    this.pillCount=this.frameCount=this.wheelCount=0;
    this.counts.drawn=0;
    const camera=frame.camera;
    this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    for(const g of this.groups)for(const m of g.members){
      this.sphere.center.set(m.x,m.y+1,m.z);
      if(!this.frustum.intersectsSphere(this.sphere)||camera.position.distanceTo(this.sphere.center)>160)continue;
      this.counts.drawn++;
      if(m.kind==='jog')this.drawJogger(m,g.speed);
      else this.drawRider(m,g.speed,this.time<g.coastUntil);
    }
    this.finish();
  }

  /** Extra bikes this frame (roof racks): x,y,z,yaw,seed per bike, drawn lying on their side in a rack. */
  rackBikes(list:readonly number[],camera:T.Camera){
    if(!this.frames.visible&&!list.length)return;
    for(let i=0;i<list.length;i+=5){
      const x=list[i],y=list[i+1],z=list[i+2],yaw=list[i+3],seed=list[i+4];
      // Roof bikes read only up close; past 50 m they are a few pixels.
      if(camera.position.distanceToSquared(tmpA.set(x,y,z))>50*50)continue;
      // Upright in a roof tray, facing forward, lowered so the wheels sit in the tray.
      this.euler.set(0,yaw,0,'YXZ');
      this.quaternion.setFromEuler(this.euler);
      this.bikeMatrix.compose(tmpA.set(x,y-.02,z),this.quaternion,tmpB.set(.92,.92,.92));
      this.bikeParts(this.bikeMatrix,frames[Math.floor(hash(seed*5)*frames.length)],0,hash(seed)*6,hash(seed*3)<.5);
    }
    this.finish();
  }

  private bikeParts(m:T.Matrix4,frameColor:number,crank:number,spin:number,mtb:boolean){
    if(this.frameCount>=capacity.frames||this.wheelCount+2>capacity.wheels)return;
    this.frames.setMatrixAt(this.frameCount,m);
    this.frames.setColorAt(this.frameCount++,this.color.setHex(frameColor));
    for(const axle of [bike.rear,bike.front]){
      this.local.makeRotationX(spin);
      if(mtb)this.local.scale(tmpA.set(1.8,1.05,1.05));
      this.local.setPosition(axle.x,axle.y,axle.z);
      this.matrix.multiplyMatrices(m,this.local);
      this.wheels.setMatrixAt(this.wheelCount,this.matrix);
      this.wheels.setColorAt(this.wheelCount++,this.color.setHex(0xffffff));
    }
    void crank;
  }

  /** One capsule from a to b (bike or body space through m), radius r, widened across by wide and deep by deep. */
  private pill(m:T.Matrix4|null,a:T.Vector3,b:T.Vector3,r:number,color:number,wide=1,deep=1){
    if(this.pillCount>=capacity.pills)return;
    const pa=tmpC.copy(a),pb=tmpD.copy(b);
    if(m){pa.applyMatrix4(m);pb.applyMatrix4(m)}
    basisY.subVectors(pb,pa);
    const len=basisY.length();
    if(len<1e-4)basisY.set(0,1,0);else basisY.multiplyScalar(1/len);
    if(m)basisX.setFromMatrixColumn(m,0).normalize();else basisX.set(1,0,0);
    basisX.addScaledVector(basisY,-basisX.dot(basisY));
    // Across the body (pelvis): take the forward axis instead.
    if(basisX.lengthSq()<.05){
      if(m)basisX.setFromMatrixColumn(m,2).normalize();else basisX.set(0,0,1);
      basisX.addScaledVector(basisY,-basisX.dot(basisY));
    }
    basisX.normalize();
    basisZ.crossVectors(basisX,basisY);
    const sx=2*r*wide,sy=len/2+r*.55,sz=2*r*deep;
    this.matrix.set(
      basisX.x*sx,basisY.x*sy,basisZ.x*sz,(pa.x+pb.x)/2,
      basisX.y*sx,basisY.y*sy,basisZ.y*sz,(pa.y+pb.y)/2,
      basisX.z*sx,basisY.z*sy,basisZ.z*sz,(pa.z+pb.z)/2,
      0,0,0,1);
    this.pills.setMatrixAt(this.pillCount,this.matrix);
    this.pills.setColorAt(this.pillCount++,this.color.setHex(color));
  }

  private drawRider(m:Member,speed:number,coast:boolean){
    const mtb=m.kind==='mtb';
    const down=m.down>0?Math.min(1,(4.5-m.down)/.35,m.down/.9):0;
    // Stopped: one foot down and the bike leans onto it.
    const stopped=speed<.3&&!down;
    const roll=down?m.downSide*1.38*down:stopped?.13:m.roll;
    this.euler.set(0,m.yaw,-roll,'YXZ');
    this.quaternion.setFromEuler(this.euler);
    // Lying down, the bike pivots on its tyres' contact line.
    this.bikeMatrix.compose(tmpA.set(m.x,m.y+(down?.03:0),m.z),this.quaternion,tmpB.set(1,1,1));
    this.bikeParts(this.bikeMatrix,m.frame,m.crank,m.spin,mtb);
    const s=m.scale,M=this.bikeMatrix;
    const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
    // Pedals: right pedal forward at crank 0, turning forward-down.
    const a=m.crank*Math.PI*2;
    const pedal=(side:number)=>{
      const p=side>0?a:a+Math.PI;
      return v(side*.11,bike.bb.y-bike.crank*Math.sin(p),bike.bb.z+bike.crank*Math.cos(p));
    };
    const hip=v(0,bike.saddle.y+.07,bike.saddle.z+.02);
    const upright=mtb?.12:0;
    const chest=v(0,1.36+upright+(s-1)*.3,mtb?.07:.15);
    const thigh=.45*s,shin=.45*s,upper=.29*s,fore=.28*s;
    const grip=(side:number)=>v(side*(mtb?.25:.21),bike.bar.y+.01,bike.bar.z+.04);
    for(const side of [-1,1]){
      const hipJoint=v(side*.09,hip.y,hip.z);
      let foot=pedal(side);
      if(stopped&&side<0)foot=v(-.34,.06,bike.bb.z+.06);
      const ankle=v(foot.x,foot.y+.075,foot.z-.035);
      const knee=solveTwoBone(hipJoint,ankle,thigh,shin,v(side*.12,.2,1),v(0,0,0));
      this.pill(M,hipJoint,knee,.068*s,m.shorts);
      this.pill(M,knee,ankle,.05*s,side<0&&down?m.skin:m.skin);
      this.pill(M,ankle,v(ankle.x,ankle.y-.035,ankle.z+.15),.04,m.shoe);
      // Crank arm.
      this.pill(M,v(side*.08,bike.bb.y,bike.bb.z),v(foot.x,foot.y,foot.z),.016,darkPart);
    }
    // Pelvis, torso, head and helmet.
    this.pill(M,v(-.1,hip.y,hip.z),v(.1,hip.y,hip.z),.09*s,m.shorts);
    this.pill(M,v(0,hip.y+.05,hip.z+.01),chest,.15*s,m.jersey,1.25,.85);
    const neck=v(0,chest.y+.07,chest.z+.05),head=v(0,chest.y+.2,chest.z+.12);
    this.pill(M,neck,head,.045,m.skin);
    this.pill(M,v(0,head.y-.06,head.z+.01),v(0,head.y+.05,head.z),.1,m.skin,.95,1.05);
    this.pill(M,v(0,head.y+.02,head.z-.02),v(0,head.y+.09,head.z+.01),.125,m.helmet,1,1.18);
    for(const side of [-1,1]){
      const shoulder=v(side*.19*s,chest.y-.02,chest.z-.02);
      const hand=grip(side);
      const elbow=solveTwoBone(shoulder,hand,upper,fore,v(side*.6,-1,-.2),v(0,0,0));
      this.pill(M,shoulder,elbow,.052*s,m.jersey);
      this.pill(M,elbow,hand,.042*s,m.skin);
    }
    void coast;
  }

  private drawJogger(m:Member,speed:number){
    const s=m.scale,run=Math.min(1,speed/2.8);
    const phase=m.phase*Math.PI*2;
    // The street people's running step (src/entities/pedestrianMotion.ts): planted feet stay put,
    // the swinging heel comes up behind, and the body is lowest over the supporting foot.
    const stance=pedestrianStance(speed),fly=Math.min(1,Math.max(0,(speed-1.9)/1.3));
    const mid=Math.abs(Math.cos(phase-Math.PI*stance));
    const bob=((mid+(1-2*mid)*fly)*.025-.012-.045*fly)*run;
    this.euler.set(.1*run,m.yaw,0,'YXZ');
    this.quaternion.setFromEuler(this.euler);
    this.bikeMatrix.compose(tmpA.set(m.x,m.y+bob*s,m.z),this.quaternion,tmpB.set(1,1,1));
    const M=this.bikeMatrix;
    const v=(x:number,y:number,z:number)=>new T.Vector3(x,y,z);
    const hipY=.93*s;
    const reach=Math.max(.05,stance*pedestrianCycle(speed)/2);
    const legSwing=[0,0];
    for(const side of [-1,1]){
      const step=pedestrianStep(phase,run,bob,side,speed);
      legSwing[side<0?0:1]=step.ankleZ/reach;
      const k=s*.93/step.hipHeight;
      const hip=v(side*.09,hipY,0);
      const knee=v(side*.09,step.kneeY*k,step.kneeZ*k);
      const ankle=v(side*.09,step.ankleY*k,step.ankleZ*k);
      this.pill(M,hip,knee,.072*s,m.shorts);
      this.pill(M,knee,ankle,.052*s,m.skin);
      this.pill(M,ankle,v(ankle.x,ankle.y-.04-Math.sin(step.pitch)*.16,ankle.z+Math.cos(step.pitch)*.16),.045,m.shoe);
    }
    const chest=v(0,1.4*s,.03);
    this.pill(M,v(-.1,hipY,0),v(.1,hipY,0),.095*s,m.shorts);
    this.pill(M,v(0,hipY+.06,0),chest,.155*s,m.jersey,1.2,.8);
    const head=v(0,chest.y+.21,chest.z+.03);
    this.pill(M,v(0,chest.y+.06,chest.z),head,.045,m.skin);
    this.pill(M,v(0,head.y-.06,head.z),v(0,head.y+.05,head.z),.1,m.skin,.95,1.05);
    // Hair or a running cap.
    this.pill(M,v(0,head.y+.02,head.z-.03),v(0,head.y+.07,head.z-.01),.105,m.helmet,1,1.1);
    for(const side of [-1,1]){
      // Each arm swings against the leg on its own side.
      const swing=-.5*legSwing[side<0?0:1]*run;
      const shoulder=v(side*.19*s,chest.y-.03,chest.z-.02);
      const elbow=v(side*.22*s,shoulder.y-Math.cos(swing)*.27*s,shoulder.z+Math.sin(swing)*.27*s);
      const lift=swing+1.35;
      const hand=v(side*.15*s,elbow.y-Math.cos(lift)*.25*s,elbow.z+Math.sin(lift)*.25*s);
      this.pill(M,shoulder,elbow,.05*s,m.jersey);
      this.pill(M,elbow,hand,.04*s,m.skin);
    }
  }

  private finish(){
    for(const [mesh,count] of [[this.pills,this.pillCount],[this.frames,this.frameCount],[this.wheels,this.wheelCount]] as const){
      mesh.count=count;mesh.visible=count>0;
      if(!count)continue;
      mesh.instanceMatrix.clearUpdateRanges();mesh.instanceMatrix.addUpdateRange(0,count*16);mesh.instanceMatrix.needsUpdate=true;
      const c=mesh.instanceColor!;c.clearUpdateRanges();c.addUpdateRange(0,count*3);c.needsUpdate=true;
    }
  }

  get triangles(){
    const tri=(mesh:T.InstancedMesh)=>((mesh.geometry.index?.count??mesh.geometry.getAttribute('position').count)/3)*mesh.count;
    return tri(this.pills)+tri(this.frames)+tri(this.wheels);
  }

  hide(){
    this.pillCount=this.frameCount=this.wheelCount=0;
    this.finish();
    streetBeacon.freewheel=streetBeacon.rider=Infinity;
  }

  dispose(){
    this.hide();
    for(const mesh of [this.pills,this.frames,this.wheels]){
      mesh.removeFromParent();mesh.geometry.dispose();(mesh.material as T.Material).dispose();mesh.dispose();
    }
  }
}
