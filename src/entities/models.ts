import * as T from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {mergeGeometries,mergeVertices} from 'three/addons/utils/BufferGeometryUtils.js';
import {boxFacing,orientBox} from '../core/facingBox';
type Shape='box'|'cloth'|'shell'|'round'|'wheel'|'roadWheel'|'ring'|'lamp'|'coachwork'|'glass'|'sleeve';
type ActorDetailFrame = Readonly<{eye:T.Vector3;range:number;nearbyActors:number;compact?:boolean;regional?:boolean;night?:number}>;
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

// A small original sky probe with a wooded horizon gives curved paint panels
// and glass readable highlights without rendering a second view of the town.
function makeRoadReflection() {
  const width=128,height=64,pixels=new Uint8Array(width*height*4);
  for(let y=0;y<height;y++){
    const elevation=Math.PI*(y+.5)/height-Math.PI/2;
    for(let x=0;x<width;x++){
      const bearing=Math.PI*2*(x+.5)/width;
      const trees=.015+Math.sin(bearing*5+.5)*.025+Math.cos(bearing*14)*.013+Math.sin(bearing*31)*.012;
      const horizon=Math.min(1,Math.max(0,(elevation-trees)*11));
      const canopy=Math.min(1,Math.max(0,(elevation+.28)*4))*(.9+.1*Math.cos(bearing*9));
      const zenith=Math.max(0,Math.sin(elevation));
      const cloud=Math.max(0,Math.cos(bearing*3-elevation*6)*.5+.23)*Math.sin(zenith*Math.PI);
      const index=(y*width+x)*4;
      pixels[index]=(50+9*canopy)*(1-horizon)+(188-80*zenith+65*cloud)*horizon;
      pixels[index]=(55+23*canopy)*(1-horizon)+(204-45*zenith+44*cloud)*horizon;
      pixels[index]=(51+10*canopy)*(1-horizon)+(214-6*zenith+26*cloud)*horizon;
      pixels[index+3]=255;
    }
  }
  const texture=new T.DataTexture(pixels,width,height);
  texture.colorSpace=T.SRGBColorSpace;
  texture.mapping=T.EquirectangularReflectionMapping;
  texture.magFilter=T.LinearFilter;
  texture.minFilter=T.LinearFilter;
  texture.needsUpdate=true;
  return texture;
}

function roadGlass(envMap:T.Texture){
  const material=actorMaterial(new T.MeshStandardMaterial({
    envMap,color:0xffffff,roughness:.23,metalness:0,emissive:0x25313b,
  }));
  const compile=material.onBeforeCompile;
  material.onBeforeCompile=(shader,renderer)=>{
    compile.call(material,shader,renderer);
    // A dark cabin shows through the neutral coating. Keep the dusk and sky
    // lighting in the reflected brightness without coloring the whole pane.
    shader.fragmentShader=shader.fragmentShader.replace('#include <opaque_fragment>',`
      float paneLight = dot(outgoingLight, vec3(.2126, .7152, .0722));
      outgoingLight = paneLight * mix(vec3(.85, .97, 1.08), vec3(1.0), smoothstep(.16, .70, paneLight));
      #include <opaque_fragment>
    `);
  };
  return material;
}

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
  const facing=boxFacing(matrix,x,y,z);
  if(facing)orientBox(matrix,0,facing);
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
  private readonly standardBatches:PartBatch[];
  private drawBatches:PartBatch[];
  private regionalBatches?:PartBatch[];
  private regionalEnabled=false;
  private boxEye?:T.Vector3;
  private actorDetail?:ActorDetailFrame;
  private detailedNeighbors=0;
  private local=new T.Object3D();private root=new T.Object3D();private mx=new T.Matrix4();private color=new T.Color();
  private direction=new T.Vector3();
  private coachMaterial?:T.MeshPhysicalMaterial;
  private glassMaterial?:T.MeshStandardMaterial;
  constructor(private readonly scene:T.Scene,private readonly software=false){
    const wheelSides=software?7:12;
    const wheel=new T.CylinderGeometry(1,1,1,wheelSides);wheel.rotateZ(Math.PI/2);
    const boxes=boxBatch(paint,3200);
    const bodies=batch(carShell(software),software?paint:enamel,600);
    this.batches={
      box:boxes,
      cloth:batch(software?new T.BoxGeometry():new RoundedBoxGeometry(1,1,1,1,.19),paint,48),
      // All 24 town vehicles plus the exhibition slot and driver cockpit.
      shell:bodies,
      round:batch(new T.SphereGeometry(1,software?6:8,software?4:6),paint,500),
      wheel:batch(wheel,paint,400),
      roadWheel:batch(roadWheel(wheelSides),rubberAndAlloy,128),
      // Two rim and two tire instances per bike, including up to 31 remote bikes.
      ring:batch(new T.TorusGeometry(1,.13,software?3:5,software?10:20),paint,160),
      lamp:boxBatch(glow,600),
      coachwork:bodies,
      glass:boxes,
      sleeve:boxes,
    };
    this.standardBatches=this.drawBatches=[...new Set(Object.values(this.batches))];
    for(const {mesh} of this.drawBatches)scene.add(mesh);
  }
  private prepareRegionalBatches(){
    const envMap=makeRoadReflection();
    this.coachMaterial=actorMaterial(new T.MeshPhysicalMaterial({
      envMap,color:0xffffff,roughness:.32,metalness:.37,clearcoat:.8,clearcoatRoughness:.21,
    }));
    this.glassMaterial=roadGlass(envMap);
    this.batches.coachwork=batch(carShell(false),this.coachMaterial,240);
    this.batches.glass=boxBatch(this.glassMaterial,92);
    this.batches.sleeve=batch(new T.CylinderGeometry(.53,.38,1,6),paint,128);
    return [this.batches.coachwork,this.batches.glass,this.batches.sleeve];
  }
  private setRegionalActors(enabled:boolean){
    if(enabled===this.regionalEnabled)return;
    this.regionalEnabled=enabled;
    if(enabled){
      const extras=this.regionalBatches??=this.prepareRegionalBatches();
      this.drawBatches=this.standardBatches.concat(extras);
      for(const {mesh} of extras)this.scene.add(mesh);
    }else{
      this.drawBatches=this.standardBatches;
      for(const {mesh} of this.regionalBatches??[])this.scene.remove(mesh);
    }
  }
  /** An eye can be supplied when this frame has no secondary actor view. */
  begin(boxEye?:T.Vector3,actorDetail?:ActorDetailFrame){
    this.boxEye=boxEye;
    this.actorDetail=actorDetail;
    this.setRegionalActors(!this.software&&actorDetail?.regional===true&&!actorDetail.compact);
    this.detailedNeighbors=0;
    for(const {mesh} of this.drawBatches)mesh.geometry.instanceCount=0;
    const start=boxEye?boxIndexCount:0,count=boxEye?facingBoxIndexCount:boxIndexCount;
    this.batches.box.mesh.geometry.setDrawRange(start,count);
    this.batches.lamp.mesh.geometry.setDrawRange(start,count);
    if(this.regionalEnabled&&this.coachMaterial&&this.glassMaterial){
      this.batches.glass.mesh.geometry.setDrawRange(start,count);
      const night=actorDetail?.night??0;
      this.coachMaterial.envMapIntensity=1.04-.86*night;
      this.glassMaterial.envMapIntensity=1.13-.93*night;
      this.glassMaterial.emissiveIntensity=.32-.21*night;
    }
  }
  get regionalActors(){return this.regionalEnabled;}
  get roadNight(){return this.regionalEnabled?this.actorDetail?.night??0:undefined;}
  hasActorDetail(x:number,y:number,z:number,range:number){
    if(!this.regionalEnabled||!this.actorDetail)return false;
    const {eye}=this.actorDetail,dx=x-eye.x,dy=y-eye.y,dz=z-eye.z;
    return dx*dx+dy*dy+dz*dz<=range*range;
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
    if(this.boxEye&&(type==='box'||type==='lamp'||type==='glass'))faceBoxTowardsEye(elements,this.boxEye);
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
