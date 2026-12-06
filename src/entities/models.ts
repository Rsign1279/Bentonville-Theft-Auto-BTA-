import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
type Shape='box'|'cloth'|'shell'|'round'|'wheel'|'roadWheel'|'ring'|'lamp';
type ColorChanges={tints:Uint32Array;first:number;end:number};
const paint=new T.MeshLambertMaterial({color:0xffffff});
const enamel=new T.MeshPhongMaterial({color:0xffffff,specular:0x3f4851,shininess:31});
const glow=new T.MeshBasicMaterial({color:0xffffff});
const rubberAndAlloy=new T.MeshLambertMaterial({vertexColors:true});
const DOWN=new T.Vector3(0,-1,0);

function carShell(software:boolean){
  const shape=new T.Shape();
  shape.moveTo(-.33,-.445);
  shape.lineTo(.33,-.445);
  shape.lineTo(.445,-.35);
  shape.lineTo(.445,.35);
  shape.lineTo(.33,.445);
  shape.lineTo(-.33,.445);
  shape.lineTo(-.445,.35);
  shape.lineTo(-.445,-.35);
  shape.closePath();
  const depth=software?1:.84;
  const geometry=new T.ExtrudeGeometry(shape,{depth,steps:1,bevelEnabled:!software,bevelSize:.055,bevelThickness:.08,bevelSegments:1,curveSegments:1});
  if(software)geometry.scale(1/.89,1/.89,1);
  geometry.translate(0,0,-depth/2).rotateX(-Math.PI/2);
  // The car paint is untextured. Share coplanar shell vertices across triangles
  // without changing hard normals, silhouette or triangle order.
  geometry.deleteAttribute('uv');
  const indexed=mergeVertices(geometry,1e-8);
  geometry.dispose();
  return indexed;
}

function roadWheel(radial:number){
  const parts:T.BufferGeometry[]=[];
  const paintPart=(geometry:T.BufferGeometry,tint:number)=>{
    const color=new T.Color(tint);
    const colors=new Float32Array(geometry.getAttribute('position').count*3);
    for(let i=0;i<colors.length;i+=3)color.toArray(colors,i);
    geometry.setAttribute('color',new T.BufferAttribute(colors,3));
    parts.push(geometry);
  };
  const tire=0x202527,rimRadius=.675,hubRadius=.558;
  // The sidewalls and hub share boundaries. The buried caps of the old
  // stacked cylinders would never contribute to the road wheel silhouette.
  paintPart(new T.CylinderGeometry(1,1,1,radial,1,true).rotateZ(Math.PI/2),tire);
  paintPart(new T.CircleGeometry(1,radial).rotateY(-Math.PI/2).translate(-.5,0,0),tire);
  const sidewall=new T.RingGeometry(rimRadius,1,radial).rotateZ(Math.PI).rotateY(Math.PI/2);
  const sidewallPositions=sidewall.getAttribute('position');
  for(let i=0;i<sidewallPositions.count;i++)sidewallPositions.setX(i,i<=radial?.60:.5);
  sidewall.computeVertexNormals();
  paintPart(sidewall,tire);
  paintPart(new T.RingGeometry(hubRadius,rimRadius,radial).rotateZ(Math.PI).rotateY(Math.PI/2).translate(.60,0,0),0xb9c0bf);
  paintPart(new T.CircleGeometry(hubRadius,radial).rotateZ(Math.PI).rotateY(Math.PI/2).translate(.60,0,0),0x30373a);
  const geometry=mergeGeometries(parts);
  for(const part of parts)part.dispose();
  return geometry;
}

export class Models {
  private batches:Record<Shape,T.InstancedMesh>;
  private counts:Record<Shape,number>={box:0,cloth:0,shell:0,round:0,wheel:0,roadWheel:0,ring:0,lamp:0};
  private readonly colorChanges={} as Record<Shape,ColorChanges>;
  private local=new T.Object3D();private root=new T.Object3D();private mx=new T.Matrix4();private color=new T.Color();
  private direction=new T.Vector3();
  constructor(scene:T.Scene,software=false){
    const wheelSides=software?7:12;
    const wheel=new T.CylinderGeometry(1,1,1,wheelSides);wheel.rotateZ(Math.PI/2);
    this.batches={
      box:new T.InstancedMesh(new T.BoxGeometry(),paint,2400),
      cloth:new T.InstancedMesh(software?new T.BoxGeometry():new RoundedBoxGeometry(1,1,1,1,.19),paint,48),
      // All 24 town vehicles plus the exhibition slot and driver cockpit.
      shell:new T.InstancedMesh(carShell(software),software?paint:enamel,600),
      round:new T.InstancedMesh(new T.SphereGeometry(1,software?6:8,software?4:6),paint,500),
      wheel:new T.InstancedMesh(wheel,paint,400),
      roadWheel:new T.InstancedMesh(roadWheel(wheelSides),rubberAndAlloy,128),
      ring:new T.InstancedMesh(new T.TorusGeometry(1,.13,software?3:5,software?10:20),paint,100),
      lamp:new T.InstancedMesh(new T.BoxGeometry(),glow,600),
    };
    for(const type of Object.keys(this.batches) as Shape[]){
      const batch=this.batches[type],capacity=batch.count;
      batch.count=0;
      batch.frustumCulled=false;
      batch.instanceMatrix.setUsage(T.DynamicDrawUsage);
      const colors=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
      colors.onUpload(()=>colors.clearUpdateRanges());
      batch.instanceColor=colors;
      this.colorChanges[type]={tints:new Uint32Array(capacity).fill(0xffffffff),first:0,end:0};
      scene.add(batch);
    }
  }
  begin(){this.counts.box=this.counts.cloth=this.counts.shell=this.counts.round=this.counts.wheel=this.counts.roadWheel=this.counts.ring=this.counts.lamp=0}
  at(x:number,y:number,z:number,yaw:number,lean=0,pitch=0){this.root.position.set(x,y,z);this.root.rotation.set(pitch,yaw,lean,'YXZ');this.root.updateMatrix()}
  part(type:Shape,x:number,y:number,z:number,w:number,h:number,d:number,tint:number,rx=0,ry=0,rz=0){
    this.local.position.set(x,y,z);this.local.scale.set(w,h,d);this.local.rotation.set(rx,ry,rz,'YXZ');
    this.place(type,tint);
  }
  segment(type:Shape,x:number,y:number,z:number,endX:number,endY:number,endZ:number,width:number,depth:number,tint:number){
    const direction=this.direction.set(endX-x,endY-y,endZ-z);
    const length=direction.length();
    if(length===0)return;
    this.local.position.set((x+endX)/2,(y+endY)/2,(z+endZ)/2);
    this.local.scale.set(width,length+.018,depth);
    this.local.quaternion.setFromUnitVectors(DOWN,direction.multiplyScalar(1/length));
    this.place(type,tint);
  }
  private place(type:Shape,tint:number) {
    const i=this.counts[type]++,b=this.batches[type];if(i>=b.instanceMatrix.count)throw new Error('Entity batch capacity exceeded: '+type);
    this.local.updateMatrix();
    this.mx.multiplyMatrices(this.root.matrix,this.local.matrix);b.setMatrixAt(i,this.mx);
    const colors=this.colorChanges[type];
    if(colors.tints[i]===tint)return;
    colors.tints[i]=tint;
    if(!colors.end)colors.first=i;
    colors.end=i+1;
    b.setColorAt(i,this.color.setHex(tint));
  }
  finish(){this.flush('box');this.flush('cloth');this.flush('shell');this.flush('round');this.flush('wheel');this.flush('roadWheel');this.flush('ring');this.flush('lamp')}
  private flush(type:Shape){const b=this.batches[type],n=this.counts[type];b.count=n;if(!n)return;
    b.instanceMatrix.clearUpdateRanges();b.instanceMatrix.addUpdateRange(0,n*16);b.instanceMatrix.needsUpdate=true;
    const {first,end}=this.colorChanges[type],attribute=b.instanceColor!;
    if(!end)return;
    const start=first*3,stop=end*3,pending=attribute.updateRanges[0];
    // A render skipped before presentation still has dirty colors to upload.
    if(pending){
      const nextStart=Math.min(pending.start,start);
      pending.count=Math.max(pending.start+pending.count,stop)-nextStart;
      pending.start=nextStart;
    }else attribute.addUpdateRange(start,stop-start);
    attribute.needsUpdate=true;
    this.colorChanges[type].end=0;
  }
}
