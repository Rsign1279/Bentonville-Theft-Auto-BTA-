// Instanced glb car bodies: per kind and level one opaque mesh (LOD0 also one
// transparent glass mesh), and per level one wheel mesh shared by all kinds.
import * as T from 'three';
import type {KindGeometry,WheelGeometry} from './assets';

/** Instance capacity per kind and level: the largest budget of any preset. */
export const kindCapacity=[5,20] as const;
export const wheelCapacity=[kindCapacity[0]*4,kindCapacity[1]*4] as const;

function instanced(geometry:T.BufferGeometry,material:T.Material,capacity:number,name:string){
  const mesh=new T.InstancedMesh(geometry,material,capacity);
  mesh.name=name;
  mesh.count=0;
  mesh.frustumCulled=false;
  mesh.visible=false;
  mesh.matrixAutoUpdate=false;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  return mesh;
}
function attribute(geometry:T.BufferGeometry[],name:string,capacity:number,size:number){
  const a=new T.InstancedBufferAttribute(new Float32Array(capacity*size),size);
  a.setUsage(T.DynamicDrawUsage);
  for(const g of geometry)g.setAttribute(name,a);
  return a;
}

export class BodySet {
  readonly body:T.InstancedMesh;
  readonly glass:T.InstancedMesh|null;
  readonly state:T.InstancedBufferAttribute;
  readonly paint:T.InstancedBufferAttribute;
  readonly paint2:T.InstancedBufferAttribute;
  count=0;
  constructor(body:T.BufferGeometry,glass:T.BufferGeometry|null,materials:{body:T.Material;glass:T.Material},
    readonly capacity:number,name:string){
    this.body=instanced(body,materials.body,capacity,name);
    this.glass=glass?instanced(glass,materials.glass,capacity,name+' glass'):null;
    if(this.glass)this.glass.renderOrder=1;
    const all=glass?[body,glass]:[body];
    this.state=attribute(all,'carState',capacity,4);
    this.paint=attribute([body],'carPaint',capacity,3);
    this.paint2=attribute([body],'carPaint2',capacity,3);
  }
  get meshes(){return this.glass?[this.body,this.glass]:[this.body]}
  write(matrix:T.Matrix4,door:number,mask:number,hingeX:number,hingeZ:number,paint:T.Color,paint2:T.Color){
    const i=this.count++;
    this.body.setMatrixAt(i,matrix);
    this.glass?.setMatrixAt(i,matrix);
    this.state.setXYZW(i,door,mask,hingeX,hingeZ);
    this.paint.setXYZ(i,paint.r,paint.g,paint.b);
    this.paint2.setXYZ(i,paint2.r,paint2.g,paint2.b);
  }
  finish(shown:boolean){
    for(const mesh of this.meshes){
      mesh.count=this.count;
      mesh.visible=shown&&this.count>0;
    }
    if(!this.count)return;
    for(const mesh of this.meshes){
      mesh.instanceMatrix.clearUpdateRanges();
      mesh.instanceMatrix.addUpdateRange(0,this.count*16);
      mesh.instanceMatrix.needsUpdate=true;
    }
    for(const [a,size] of [[this.state,4],[this.paint,3],[this.paint2,3]] as const){
      a.clearUpdateRanges();a.addUpdateRange(0,this.count*size);a.needsUpdate=true;
    }
  }
  setShown(shown:boolean){for(const mesh of this.meshes)mesh.visible=shown&&this.count>0}
  dispose(){for(const mesh of this.meshes){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose()}}
}

export class WheelSet {
  readonly mesh:T.InstancedMesh;
  readonly spin:T.InstancedBufferAttribute;
  count=0;
  constructor(geometry:T.BufferGeometry,material:T.Material,readonly capacity:number,name:string){
    this.mesh=instanced(geometry,material,capacity,name);
    this.spin=attribute([geometry],'wheelSpin',capacity,1);
  }
  write(matrix:T.Matrix4,spin:number){
    if(this.count>=this.capacity)return;
    const i=this.count++;
    this.mesh.setMatrixAt(i,matrix);
    this.spin.setX(i,spin);
  }
  finish(shown:boolean){
    this.mesh.count=this.count;
    this.mesh.visible=shown&&this.count>0;
    if(!this.count)return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0,this.count*16);
    this.mesh.instanceMatrix.needsUpdate=true;
    this.spin.clearUpdateRanges();this.spin.addUpdateRange(0,this.count);this.spin.needsUpdate=true;
  }
  setShown(shown:boolean){this.mesh.visible=shown&&this.count>0}
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.dispose()}
}

export type KindSets={geometry:KindGeometry;lods:[BodySet,BodySet]};
export function kindSets(geometry:KindGeometry,materials:{body:T.Material;glass:T.Material}):KindSets{
  return {geometry,lods:[
    new BodySet(geometry.lod0.body,geometry.lod0.glass,materials,kindCapacity[0],`Glb ${geometry.kind} LOD0`),
    new BodySet(geometry.lod1.body,null,materials,kindCapacity[1],`Glb ${geometry.kind} LOD1`),
  ]};
}
export function wheelSets(geometry:WheelGeometry,material:T.Material):[WheelSet,WheelSet]{
  return [new WheelSet(geometry.lod0,material,wheelCapacity[0],'Glb wheels LOD0'),
    new WheelSet(geometry.lod1,material,wheelCapacity[1],'Glb wheels LOD1')];
}
