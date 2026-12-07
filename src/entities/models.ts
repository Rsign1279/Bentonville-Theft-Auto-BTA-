import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
type Shape='box'|'cloth'|'shell'|'round'|'wheel'|'roadWheel'|'ring'|'lamp';
type ActorDetailFrame = Readonly<{eye: T.Vector3; range: number; nearbyActors: number; compact?: boolean}>;
type UpdateSpan={first:number;end:number};
type PartBatch={
  mesh:T.Mesh<T.InstancedBufferGeometry>;
  transforms:T.InstancedInterleavedBuffer;
  colors:T.InstancedBufferAttribute;
  tints:Uint32Array;
  transformChanges:UpdateSpan;
  colorChanges:UpdateSpan;
};

// Actor matrices are affine. Reconstruct the homogeneous row in the existing
// Three.js instancing path instead of streaming four constants per part.
function actorMaterial<M extends T.Material>(material:M){
  material.onBeforeCompile=shader=>{
    shader.vertexShader=`
      attribute vec4 actorTransform0;
      attribute vec4 actorTransform1;
      attribute vec4 actorTransform2;
      attribute vec3 instanceColor;
      mat4 actorMatrix() {
        return mat4(
          vec4(actorTransform0.xyz, 0.0),
          vec4(actorTransform0.w, actorTransform1.xy, 0.0),
          vec4(actorTransform1.zw, actorTransform2.x, 0.0),
          vec4(actorTransform2.yzw, 1.0)
        );
      }
      #define instanceMatrix actorMatrix()
      #define USE_INSTANCING
      #define USE_INSTANCING_COLOR
    `+shader.vertexShader;
    shader.fragmentShader='#ifndef USE_COLOR\n#define USE_COLOR\n#endif\n'+shader.fragmentShader;
  };
  return material;
}
const paint=actorMaterial(new T.MeshLambertMaterial({color:0xffffff}));
const enamel=actorMaterial(new T.MeshPhongMaterial({color:0xffffff,specular:0x3f4851,shininess:31}));
const glow=actorMaterial(new T.MeshBasicMaterial({color:0xffffff}));
const rubberAndAlloy=actorMaterial(new T.MeshLambertMaterial({vertexColors:true}));
const DOWN=new T.Vector3(0,-1,0);
const axes=[0,1,2,4,5,6,8,9,10];
const transformStride=12;
const boxIndexCount=36;
const facingBoxIndexCount=18;

function batch(source:T.BufferGeometry,material:T.Material,capacity:number):PartBatch{
  const geometry=new T.InstancedBufferGeometry();
  geometry.setIndex(source.getIndex());
  for(const [name,attribute] of Object.entries(source.attributes))geometry.setAttribute(name,attribute);
  for(const group of source.groups)geometry.addGroup(group.start,group.count,group.materialIndex);
  geometry.setDrawRange(source.drawRange.start,source.drawRange.count);
  geometry.instanceCount=0;
  source.dispose();
  const transforms=new T.InstancedInterleavedBuffer(new Float32Array(capacity*transformStride),transformStride).setUsage(T.DynamicDrawUsage);
  transforms.onUpload(()=>transforms.clearUpdateRanges());
  for(let column=0;column<3;column++){
    geometry.setAttribute(`actorTransform${column}`,new T.InterleavedBufferAttribute(transforms,4,column*4));
  }
  const colors=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  colors.onUpload(()=>colors.clearUpdateRanges());
  geometry.setAttribute('instanceColor',colors);
  const mesh=new T.Mesh(geometry,material);
  mesh.frustumCulled=mesh.visible=false;
  return {mesh,transforms,colors,tints:new Uint32Array(capacity).fill(0xffffffff),
    transformChanges:{first:0,end:0},colorChanges:{first:0,end:0}};
}

function boxBatch(material:T.Material,capacity:number){
  const source=new T.BoxGeometry();
  const indices=Array.from(source.index!.array);
  // BoxGeometry orders the faces +X, -X, +Y, -Y, +Z, -Z.
  source.setIndex([...indices,...indices.slice(0,6),...indices.slice(12,18),...indices.slice(24,30)]);
  source.setDrawRange(0,boxIndexCount);
  return batch(source,material,capacity);
}

function faceBoxTowardsEye(matrix:number[],eye:T.Vector3){
  const x=eye.x-matrix[12],y=eye.y-matrix[13],z=eye.z-matrix[14];
  const sx=matrix[0]*x+matrix[1]*y+matrix[2]*z<0?-1:1;
  const sy=matrix[4]*x+matrix[5]*y+matrix[6]*z<0?-1:1;
  const sz=matrix[8]*x+matrix[9]*y+matrix[10]*z<0?-1:1;
  if(sx===1&&sy===1&&sz===1)return;
  // Map the positive faces to the viewer's octant. An odd number of flips
  // needs an axis exchange to keep the original outward winding.
  const exchange=sx*sy*sz<0;
  for(let i=0;i<3;i++){
    const columnX=matrix[i]*sx,columnY=matrix[i+4]*sy;
    matrix[i]=exchange?columnY:columnX;
    matrix[i+4]=exchange?columnX:columnY;
    matrix[i+8]*=sz;
  }
}

function changed(span:UpdateSpan,index:number){
  if(!span.end)span.first=index;
  span.end=index+1;
}

function flush(attribute:T.InstancedInterleavedBuffer|T.InstancedBufferAttribute,span:UpdateSpan,stride:number){
  if(!span.end)return;
  const start=span.first*stride,stop=span.end*stride,pending=attribute.updateRanges[0];
  // Preserve updates from frames skipped before a GPU upload.
  if(pending){
    const nextStart=Math.min(pending.start,start);
    pending.count=Math.max(pending.start+pending.count,stop)-nextStart;
    pending.start=nextStart;
  }else attribute.addUpdateRange(start,stop-start);
  attribute.needsUpdate=true;
  span.end=0;
}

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
  private readonly batches:Record<Shape,PartBatch>;
  private readonly drawBatches:PartBatch[];
  private boxEye?:T.Vector3;
  private actorDetail?:ActorDetailFrame;
  private detailedNeighbors=0;
  private local=new T.Object3D();private root=new T.Object3D();private mx=new T.Matrix4();private color=new T.Color();
  private direction=new T.Vector3();
  constructor(scene:T.Scene,software=false){
    const wheelSides=software?7:12;
    const wheel=new T.CylinderGeometry(1,1,1,wheelSides);wheel.rotateZ(Math.PI/2);
    this.batches={
      box:boxBatch(paint,3200),
      cloth:batch(software?new T.BoxGeometry():new RoundedBoxGeometry(1,1,1,1,.19),paint,48),
      // All 24 town vehicles plus the exhibition slot and driver cockpit.
      shell:batch(carShell(software),software?paint:enamel,600),
      round:batch(new T.SphereGeometry(1,software?6:8,software?4:6),paint,500),
      wheel:batch(wheel,paint,400),
      roadWheel:batch(roadWheel(wheelSides),rubberAndAlloy,128),
      // Two rim and two tire instances per bike, including up to 31 remote bikes.
      ring:batch(new T.TorusGeometry(1,.13,software?3:5,software?10:20),paint,160),
      lamp:boxBatch(glow,600),
    };
    this.drawBatches=Object.values(this.batches);
    for(const {mesh} of this.drawBatches)scene.add(mesh);
  }
  /** An eye can be supplied when this frame has no secondary actor view. */
  begin(boxEye?:T.Vector3,actorDetail?:ActorDetailFrame){
    this.boxEye=boxEye;
    this.actorDetail=actorDetail;
    this.detailedNeighbors=0;
    for(const {mesh} of this.drawBatches)mesh.geometry.instanceCount=0;
    const start=boxEye?boxIndexCount:0,count=boxEye?facingBoxIndexCount:boxIndexCount;
    this.batches.box.mesh.geometry.setDrawRange(start,count);
    this.batches.lamp.mesh.geometry.setDrawRange(start,count);
  }
  claimFaceDetail(x:number,y:number,z:number,local=false){
    const detail=this.actorDetail;
    if(!detail||(!local&&this.detailedNeighbors>=detail.nearbyActors))return false;
    const dx=x-detail.eye.x,dy=y-detail.eye.y,dz=z-detail.eye.z;
    if(dx*dx+dy*dy+dz*dz>detail.range*detail.range)return false;
    // Preserve the regular head/body parts and leave room for the local actor drawn last.
    if(this.remaining('box')<(local?32:66)||this.remaining('round')<(local?36:50))return false;
    if(!local)this.detailedNeighbors++;
    return true;
  }
  get compactFaceDetail(){return this.actorDetail?.compact===true;}
  remaining(shape:Shape){
    const batch=this.batches[shape];
    return Math.max(0,batch.transforms.count-batch.mesh.geometry.instanceCount);
  }
  at(x:number,y:number,z:number,yaw:number,lean=0,pitch=0,scaleY=1,scaleXZ=1){
    this.root.position.set(x,y,z);
    this.root.rotation.set(pitch,yaw,lean,'YXZ');
    this.root.scale.set(scaleXZ,scaleY,scaleXZ);
    this.root.updateMatrix();
  }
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
    const b=this.batches[type],i=b.mesh.geometry.instanceCount++;
    if(i>=b.transforms.count)throw new Error('Entity batch capacity exceeded: '+type);
    this.local.updateMatrix();
    this.mx.multiplyMatrices(this.root.matrix,this.local.matrix);
    const elements=this.mx.elements,data=b.transforms.array,offset=i*transformStride;
    if(this.boxEye&&(type==='box'||type==='lamp'))faceBoxTowardsEye(elements,this.boxEye);
    const x=Math.fround(elements[12]),y=Math.fround(elements[13]),z=Math.fround(elements[14]);
    let differs=data[offset+9]!==x||data[offset+10]!==y||data[offset+11]!==z;
    for(let a=0;a<axes.length&&!differs;a++)differs=data[offset+a]!==Math.fround(elements[axes[a]]);
    if(differs){
      for(let a=0;a<axes.length;a++)data[offset+a]=elements[axes[a]];
      data[offset+9]=x;data[offset+10]=y;data[offset+11]=z;
      changed(b.transformChanges,i);
    }
    if(b.tints[i]===tint)return;
    b.tints[i]=tint;
    this.color.setHex(tint);
    b.colors.setXYZ(i,this.color.r,this.color.g,this.color.b);
    changed(b.colorChanges,i);
  }
  finish(){
    for(const {mesh,transforms,colors,transformChanges,colorChanges} of this.drawBatches){
      mesh.visible=mesh.geometry.instanceCount>0;
      if(!mesh.visible)continue;
      flush(transforms,transformChanges,transformStride);
      flush(colors,colorChanges,3);
    }
  }
}
