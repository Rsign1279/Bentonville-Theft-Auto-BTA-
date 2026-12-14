// Parked cars (Medium and up): the glb bodies at LOD1 with simple baked wheels,
// one instanced mesh per body kind, seeded paint, a soft footprint shadow
// under each, and a box solid for every drawn car near the player.
import * as T from 'three';
import type {SolidHandle,WorldContext} from '../core/realismHooks';
import {bodyStyles} from '../entities/vehicleShells';
import {parseKind,mergeBaked,Style,type BodyKind,type KindGeometry,type ManifestKind} from '../vehicles/assets';
import {BodySet} from '../vehicles/bodies';
import {createCarMaterial} from '../vehicles/paint';
import {bodyWeights,parkedPaints,pickParked,PointGrid,weighted} from './pick';
import {hash,parkedSlots,type ParkedSlot} from './sites';

/** Instance capacity per kind (the largest parked cap of any preset). */
const capacity=20;
/** Drawn cars within this range of the player also get a solid. */
const solidRange=70;
/**
 * On foot, solid changes for cars at least this far from the player are paced (see
 * farInterval). Each runtime solid added or removed on foot re-steps the town-wide Rapier
 * query world (remasterVehiclePhysics refreshScene, about 3 ms in Node for its 36,600
 * colliders), and turning the view swaps far cars in and out of the parked cap, which
 * used to cost one step per swap, several per frame. A car this far away is out of reach
 * on foot, and a swap that turns back before its turn costs nothing. Nearer changes, and
 * every change while driving (the vehicle physics then folds them into one sync per
 * step), still apply at once.
 */
const urgentRange=24;
/** On foot, at most one far solid change per this many updates (half a second at 60 fps). */
const farInterval=30;

type Kind={geometry:KindGeometry;set:BodySet;width:number;length:number;roof:number;rack:boolean};
type Placed={kind:string;paint:number;yaw:number;bike:boolean};

/** A plain tyre and spoked rim (162 triangles), style-coded like the glb wheel, axle along x, outer face toward +x. */
function simpleWheel(radius:number,width:number){
  const segments=12;
  const p:number[]=[],n:number[]=[],c:number[]=[],index:number[]=[];
  const vertex=(x:number,y:number,z:number,nx:number,ny:number,nz:number,style:number,ao:number)=>{
    p.push(x,y,z);n.push(nx,ny,nz);c.push(style/255,0,ao,1);return p.length/3-1;
  };
  const half=width/2,rim=radius*.68;
  // Tread band.
  const tread:number[]=[];
  for(let i=0;i<=segments;i++){
    const a=i/segments*Math.PI*2,cy=Math.cos(a),sz=Math.sin(a);
    tread.push(vertex(-half,cy*radius,sz*radius,0,cy,sz,Style.rubber,.8),vertex(half,cy*radius,sz*radius,0,cy,sz,Style.rubber,.8));
  }
  for(let i=0;i<segments;i++){const a=tread[i*2],b=tread[i*2+1],d=tread[i*2+2],e=tread[i*2+3];index.push(a,d,b,b,d,e)}
  // Outer sidewall ring and inner (back) wall, then the rim disc, slightly dished.
  for(const side of [1,-1]){
    const ring:number[]=[];
    for(let i=0;i<=segments;i++){
      const a=i/segments*Math.PI*2,cy=Math.cos(a),sz=Math.sin(a);
      ring.push(vertex(side*half,cy*radius,sz*radius,side,0,0,Style.rubber,.7),vertex(side*half*.9,cy*rim,sz*rim,side,0,0,Style.rubber,.6));
    }
    for(let i=0;i<segments;i++){
      const a=ring[i*2],b=ring[i*2+1],d=ring[i*2+2],e=ring[i*2+3];
      if(side>0)index.push(a,b,d,b,e,d);else index.push(a,d,b,b,d,e);
    }
    if(side<0){
      const back=vertex(-half*.6,0,0,-1,0,0,Style.underbody,1),disc:number[]=[];
      for(let i=0;i<=segments;i++){const a=i/segments*Math.PI*2;disc.push(vertex(-half*.9,Math.cos(a)*rim,Math.sin(a)*rim,-1,0,0,Style.underbody,.85))}
      for(let i=0;i<segments;i++)index.push(back,disc[i+1],disc[i]);
      continue;
    }
    // Outer face: a bright rim lip, a dark recess (brake shadow) and five spokes to a centre cap.
    const lip=rim*.86,x0=half*.9,x1=half*.62;
    const outer:number[]=[],inner:number[]=[],recess:number[]=[];
    for(let i=0;i<=segments;i++){
      const a=i/segments*Math.PI*2,cy=Math.cos(a),sz=Math.sin(a);
      outer.push(vertex(x0,cy*rim,sz*rim,1,0,0,Style.rim,.9));
      inner.push(vertex(x0,cy*lip,sz*lip,.6,-cy*.8,-sz*.8,Style.rim,.75));
      recess.push(vertex(x1,cy*lip,sz*lip,1,0,0,Style.underbody,.35));
    }
    for(let i=0;i<segments;i++){
      index.push(outer[i],outer[i+1],inner[i],inner[i],outer[i+1],inner[i+1]);
      index.push(inner[i],inner[i+1],recess[i],recess[i],inner[i+1],recess[i+1]);
    }
    const hub=vertex(x1,0,0,1,0,0,Style.underbody,.3);
    for(let i=0;i<segments;i++)index.push(hub,recess[i],recess[i+1]);
    // Spokes: thin wedges from a cap at the centre out to the lip, standing proud of the recess.
    const spokeX=half*.84;
    for(let k=0;k<5;k++){
      const a=k/5*Math.PI*2+.3,w=.16;
      const p=[[a-w*.55,rim*.2],[a+w*.55,rim*.2],[a+w*.32,lip*.98],[a-w*.32,lip*.98]].map(([b,r])=>
        vertex(spokeX,Math.cos(b)*r,Math.sin(b)*r,1,0,0,Style.rim,.95));
      index.push(p[0],p[1],p[2],p[0],p[2],p[3]);
    }
    const capRing:number[]=[];
    const cap=vertex(half*.88,0,0,1,0,0,Style.chrome,1);
    for(let i=0;i<=8;i++){const a=i/8*Math.PI*2;capRing.push(vertex(spokeX,Math.cos(a)*rim*.24,Math.sin(a)*rim*.24,1,0,0,Style.rim,.95))}
    for(let i=0;i<8;i++)index.push(cap,capRing[i],capRing[i+1]);
  }
  // Wind every triangle to face its vertex normals (the body material lights back faces flipped).
  for(let t=0;t<index.length;t+=3){
    const a=index[t]*3,b=index[t+1]*3,c=index[t+2]*3;
    const ux=p[b]-p[a],uy=p[b+1]-p[a+1],uz=p[b+2]-p[a+2],vx=p[c]-p[a],vy=p[c+1]-p[a+1],vz=p[c+2]-p[a+2];
    const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;
    if(fx*(n[a]+n[b]+n[c])+fy*(n[a+1]+n[b+1]+n[c+1])+fz*(n[a+2]+n[b+2]+n[c+2])<0){const k=index[t+1];index[t+1]=index[t+2];index[t+2]=k}
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(p,3));
  g.setAttribute('normal',new T.Float32BufferAttribute(n,3));
  g.setAttribute('carStyle',new T.Float32BufferAttribute(c,4));
  g.setIndex(index);
  return g;
}

/** A soft car-shaped footprint: darker under the sills and at the four tyres. */
function footprintTexture(){
  const canvas=document.createElement('canvas');
  canvas.width=64;canvas.height=128;
  const g=canvas.getContext('2d')!;
  for(let i=0;i<14;i++){
    const inset=i*2.1;
    g.fillStyle=`rgba(0,0,0,${.05+i*.012})`;
    g.beginPath();
    g.roundRect(inset+2,inset+2,60-inset*2,124-inset*2,Math.max(2,18-i));
    g.fill();
  }
  const tyre=g.createRadialGradient(0,0,1,0,0,12);
  tyre.addColorStop(0,'rgba(0,0,0,.42)');tyre.addColorStop(1,'rgba(0,0,0,0)');
  g.fillStyle=tyre;
  for(const [x,y] of [[14,28],[50,28],[14,100],[50,100]]){g.save();g.translate(x,y);g.fillRect(-12,-12,24,24);g.restore()}
  const texture=new T.CanvasTexture(canvas);
  texture.colorSpace=T.SRGBColorSpace;
  return texture;
}

export class ParkedCars {
  private readonly kinds=new Map<string,Kind>();
  private weights:Record<string,number>={};
  /** Loaded body kinds in manifest order (not load-completion order), so seeded picks match on every run. */
  private order:string[]=[];
  private readonly material=createCarMaterial('body');
  private readonly shadows:T.InstancedMesh;
  private readonly grid=new PointGrid(parkedSlots,64);
  private readonly placed=new Map<ParkedSlot,Placed>();
  private readonly drawn=new Set<ParkedSlot>();
  private readonly pick:ParkedSlot[]=[];
  private readonly solids=new Map<ParkedSlot,SolidHandle>();
  private readonly abort=new AbortController();
  private readonly matrix=new T.Matrix4();
  private readonly quaternion=new T.Quaternion();
  private readonly position=new T.Vector3();
  private readonly scale=new T.Vector3(1,1,1);
  private readonly up=new T.Vector3(0,1,0);
  private readonly paint=new T.Color();
  private readonly paint2=new T.Color();
  private readonly frustum=new T.Frustum();
  private readonly projection=new T.Matrix4();
  /** Bounds of a parked car (half its 4.6 m length) with room for its shadow at the frame edge. */
  private readonly sphere=new T.Sphere(new T.Vector3(),3.4);
  private cap=0;range=0;shadowCast=false;
  private disposed=false;
  loading=true;failed=false;bytes=0;
  /** Cars drawn this frame (in view); kept counts the selected set, in view or not. */
  count=0;solidCount=0;triangles=0;
  /** Updates left before the next far solid change on foot. */
  private farWait=0;
  get kept(){return this.drawn.size}
  /** Roof-rack bikes this frame: x,y,z,yaw,seed (drawn by the rider batch). */
  readonly bikes:number[]=[];

  constructor(private readonly context:WorldContext){
    const material=new T.MeshBasicMaterial({map:footprintTexture(),transparent:true,depthWrite:false,
      polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,color:0xffffff});
    this.shadows=new T.InstancedMesh(new T.PlaneGeometry().rotateX(-Math.PI/2),material,capacity);
    this.shadows.name='Parked car footprints';
    this.shadows.count=0;this.shadows.frustumCulled=false;this.shadows.visible=false;
    this.shadows.instanceMatrix.setUsage(T.DynamicDrawUsage);
    // The game's contact-shadow layer: the main view draws it, reflection passes skip it.
    this.shadows.layers.set(1);
    context.scene.add(this.shadows);
    void this.load();
  }

  private async fetchBuffer(file:string){
    const response=await fetch(this.context.baseUrl+'vehicles/'+file,{signal:this.abort.signal});
    if(!response.ok)throw new Error(`vehicles/${file}: HTTP ${response.status}`);
    const buffer=await response.arrayBuffer();
    this.bytes+=buffer.byteLength;
    return buffer;
  }

  private async load(){
    try{
      const response=await fetch(this.context.baseUrl+'vehicles/manifest.json',{signal:this.abort.signal});
      if(!response.ok)throw new Error(`vehicles/manifest.json: HTTP ${response.status}`);
      const manifest=JSON.parse(await response.text()) as {wheel:{radius:number;width?:number};kinds:Record<string,ManifestKind>};
      // Every civilian body the manifest lists (a pickup joins the mix when it lands).
      const names=Object.keys(manifest.kinds).filter(k=>k!=='Patrol'&&!/bus|bike/i.test(k));
      this.weights=bodyWeights(names);
      const wheel=simpleWheel(manifest.wheel.radius??.36,manifest.wheel.width??.235);
      await Promise.all(names.filter(k=>this.weights[k]>0).map(async name=>{
        const entry=manifest.kinds[name];
        const belt=(bodyStyles as Record<string,{belt:number}|undefined>)[name]?.belt??1;
        const geometry=await parseKind(await this.fetchBuffer(entry.file),name as BodyKind,entry,belt);
        if(this.disposed)return;
        geometry.lod0.body.dispose();geometry.lod0.glass.dispose();
        // Parked wheels never turn: bake four plain wheels into the body.
        const wheels=entry.wheels.map(w=>{
          const g=wheel.clone();
          if(w.position[0]<0)g.rotateY(Math.PI);
          g.translate(w.position[0],w.position[1],w.position[2]);
          return g;
        });
        const body=mergeBaked([geometry.lod1.body,...wheels]);
        geometry.lod1.body.dispose();for(const g of wheels)g.dispose();
        geometry.lod1.body=body;
        const set=new BodySet(body,null,{body:this.material,glass:this.material},capacity,`Parked ${name}`);
        set.body.castShadow=this.shadowCast;
        this.context.scene.add(set.body);
        const b=entry.bounds;
        this.kinds.set(name,{geometry,set,width:b.max[0]-b.min[0],length:b.max[2]-b.min[2],roof:b.max[1],
          rack:/wagon|pickup/i.test(name)});
      }));
      wheel.dispose();
      this.order=names.filter(k=>this.kinds.has(k));
      if(!this.kinds.size)throw new Error('no parked body loaded');
    }catch(error){
      if(!this.disposed){this.failed=true;console.warn('Parked cars unavailable',error)}
    }finally{this.loading=false}
  }

  setBudget(cap:number,range:number,castShadows:boolean){
    this.cap=Math.min(capacity,cap);this.range=range;this.shadowCast=castShadows;
    for(const kind of this.kinds.values())kind.set.body.castShadow=castShadows;
    if(cap<=0)this.hide();
  }

  private placement(slot:ParkedSlot):Placed|undefined{
    let placed=this.placed.get(slot);
    if(placed)return placed;
    const names=this.order;
    if(!names.length)return undefined;
    const kind=weighted(names,k=>this.weights[k]??0,hash(slot.seed*31+7));
    const paint=weighted(parkedPaints,p=>p.weight,hash(slot.seed*17+11)).hex;
    // A wagon or pickup in three carries a bike on the roof (it is that kind of town).
    placed={kind,paint,yaw:slot.yaw,bike:this.kinds.get(kind)!.rack&&hash(slot.seed*41+3)<.34};
    this.placed.set(slot,placed);
    return placed;
  }

  /**
   * Picks the cars to keep (the cap nearest, view first) and writes only those inside
   * the camera frustum into the batches: a kept car behind the camera costs nothing to
   * draw but stays selected (and solid near the player) so turning round never pops it.
   */
  update(eye:Readonly<{x:number;z:number}>,view:Readonly<{x:number;z:number}>|null,player:Readonly<{x:number;z:number;vehicle?:string|null}>,shown:boolean,camera?:T.Camera){
    this.bikes.length=0;
    for(const kind of this.kinds.values())kind.set.count=0;
    this.count=0;this.triangles=0;
    if(!shown||!this.kinds.size||this.cap<=0){this.finish(false);this.syncSolids(player,false);return}
    pickParked(this.grid,eye,view,this.cap,this.range,18,this.drawn,this.pick);
    this.drawn.clear();
    if(camera){
      camera.updateMatrixWorld();
      this.frustum.setFromProjectionMatrix(this.projection.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
    }
    let shadow=0;
    for(const slot of this.pick){
      const placed=this.placement(slot);
      if(!placed)continue;
      const kind=this.kinds.get(placed.kind)!;
      if(kind.set.count>=kind.set.capacity)continue;
      const y=this.context.ground(slot.x,slot.z);
      this.drawn.add(slot);
      this.sphere.center.set(slot.x,y+.8,slot.z);
      if(camera&&!this.frustum.intersectsSphere(this.sphere))continue;
      this.quaternion.setFromAxisAngle(this.up,placed.yaw);
      this.position.set(slot.x,y,slot.z);
      this.matrix.compose(this.position,this.quaternion,this.scale);
      this.paint.setHex(placed.paint);
      this.paint2.copy(this.paint).multiplyScalar(.55);
      const door=kind.geometry.door;
      kind.set.write(this.matrix,0,0,door.hingeX,door.hingeZ,this.paint,this.paint2);
      this.triangles+=(kind.geometry.lod1.body.index?.count??0)/3;
      this.scale.set(kind.width+.7,1,kind.length+.8);
      this.matrix.compose(this.position.set(slot.x,y+.02,slot.z),this.quaternion,this.scale);
      this.scale.set(1,1,1);
      this.shadows.setMatrixAt(shadow++,this.matrix);
      if(placed.bike)this.bikes.push(slot.x,y+kind.roof+.08,slot.z,placed.yaw,slot.seed);
      this.count++;
    }
    this.shadows.count=shadow;
    this.finish(true);
    this.syncSolids(player,true);
  }

  private finish(shown:boolean){
    for(const kind of this.kinds.values())kind.set.finish(shown);
    this.shadows.visible=shown&&this.shadows.count>0;
    if(this.shadows.count){
      this.shadows.instanceMatrix.clearUpdateRanges();
      this.shadows.instanceMatrix.addUpdateRange(0,this.shadows.count*16);
      this.shadows.instanceMatrix.needsUpdate=true;
    }
  }

  /**
   * Every drawn (kept) car within solidRange of the player is solid. On foot, from
   * urgentRange out, a car the cap drops keeps its solid until it is past solidRange+8
   * (the car is still parked there, only not drawn, and the player cannot reach it), and
   * the remaining far changes go one at a time, nearest first, farInterval apart. Nearer
   * than urgentRange, and while driving, it is exact every frame.
   */
  private syncSolids(player:Readonly<{x:number;z:number;vehicle?:string|null}>,shown:boolean){
    const spread=shown&&!player.vehicle;
    if(this.farWait>0)this.farWait--;
    let pendingSlot:ParkedSlot|undefined,pendingDistance=Infinity,pendingAdd=false;
    for(const [slot,handle] of this.solids){
      const distance=Math.hypot(slot.x-player.x,slot.z-player.z);
      if(shown&&this.drawn.has(slot)&&distance<solidRange+8)continue;
      // On foot, a car still parked out of reach keeps its solid when the cap drops it.
      if(spread&&distance>=urgentRange&&distance<solidRange+8)continue;
      if(spread&&distance>=urgentRange){
        if(distance<pendingDistance){pendingSlot=slot;pendingDistance=distance;pendingAdd=false}
        continue;
      }
      handle.remove();this.solids.delete(slot);
    }
    if(shown)for(const slot of this.drawn){
      if(this.solids.has(slot))continue;
      const distance=Math.hypot(slot.x-player.x,slot.z-player.z);
      if(distance>solidRange)continue;
      if(spread&&distance>=urgentRange){
        if(distance<pendingDistance){pendingSlot=slot;pendingDistance=distance;pendingAdd=true}
        continue;
      }
      this.addSolid(slot);
    }
    if(pendingSlot&&this.farWait<=0){
      this.farWait=farInterval;
      if(pendingAdd)this.addSolid(pendingSlot);
      else{this.solids.get(pendingSlot)!.remove();this.solids.delete(pendingSlot)}
    }
    this.solidCount=this.solids.size;
  }

  private addSolid(slot:ParkedSlot){
    const kind=this.kinds.get(this.placed.get(slot)!.kind)!;
    this.solids.set(slot,this.context.addSolid({x:slot.x,z:slot.z,w:kind.width-.06,d:kind.length-.1,h:Math.min(1.55,kind.roof),
      yaw:slot.yaw}));
  }

  hide(){
    for(const kind of this.kinds.values()){kind.set.count=0;kind.set.finish(false)}
    this.shadows.count=0;this.shadows.visible=false;
    for(const handle of this.solids.values())handle.remove();
    this.solids.clear();this.drawn.clear();this.bikes.length=0;
    this.count=this.solidCount=this.triangles=0;
  }

  dispose(){
    if(this.disposed)return;
    this.disposed=true;
    this.abort.abort();
    this.hide();
    for(const kind of this.kinds.values())kind.set.dispose();
    this.kinds.clear();
    this.material.dispose();
    this.shadows.removeFromParent();this.shadows.geometry.dispose();
    const m=this.shadows.material as T.MeshBasicMaterial;m.map?.dispose();m.dispose();
    this.shadows.dispose();
  }
}
