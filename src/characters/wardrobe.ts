import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import type {AnchorPose} from '../core/realismHooks';

const colors=[0x8d6843,0x5f7667,0x62566b,0x8b5849,0x3c5270];
/** Street caps and beanies: strong flat colours that read against hair and sky. */
export const hatColors=[0x1f2a44,0xb23a30,0xd8d2c4,0x2e5a3a,0x222226,0xc49a3a];

function fabricGeometry(build:(
  piece:(w:number,h:number,d:number,radius:number,tone:number)=>RoundedBoxGeometry,
  cloth:(mesh:T.BufferGeometry,tone:number)=>T.BufferGeometry,
)=>void){
  const parts:T.BufferGeometry[]=[];
  const cloth=(mesh:T.BufferGeometry,tone:number)=>{
    const tint=new T.Color(tone);
    const data=new Float32Array(mesh.getAttribute('position').count*3);
    for(let index=0;index<data.length;index+=3){
      data[index]=tint.r;data[index+1]=tint.g;data[index+2]=tint.b;
    }
    mesh.setAttribute('color',new T.BufferAttribute(data,3));
    parts.push(mesh);
    return mesh;
  };
  build((w,h,d,radius,tone)=>{
    const mesh=new RoundedBoxGeometry(w,h,d,1,radius);
    cloth(mesh,tone);
    return mesh;
  },cloth);
  const geometry=mergeGeometries(parts)!;
  for(const part of parts)part.dispose();
  return geometry;
}

/** Sewn panels sag at their base and narrow into the top seams. */
function canvasVolume(width:number,height:number,depth:number,sag:number){
  const volume=new T.SphereGeometry(1,16,12);
  const positions=volume.getAttribute('position');
  const curve=(n:number,power:number)=>Math.sign(n)*Math.abs(n)**power;
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const fold=Math.sin(7*x+2*y)*Math.max(0,-y)*Math.abs(z);
    positions.setXYZ(i,curve(x,.69)*width*.5*(1-.16*y),
      curve(y,.58)*height*.5-sag*x*x,
      (curve(z,.59)*(1-.19*y)+.053*fold)*depth*.5);
  }
  // Non-indexed triangles can share the accessory batch with the webbing boxes.
  volume.computeVertexNormals();
  const result=volume.toNonIndexed();
  volume.dispose();
  return result;
}

/** Canvas pack with its zipped outer pocket, carry handle and shoulder webbing. */
function dayPackGeometry(){
  return fabricGeometry((piece,cloth)=>{
    cloth(canvasVolume(.274,.324,.171,.014),0xffffff).rotateX(.06).translate(0,-.099,-.182);
    cloth(canvasVolume(.218,.141,.069,.010),0xdfd9cc).translate(0,-.160,-.249);
    piece(.179,.009,.011,.004,0x777b79).rotateZ(-.043).translate(0,-.122,-.278);
    piece(.030,.007,.012,.003,0xe2e4df).translate(.065,-.116,-.285);
    piece(.076,.022,.026,.008,0xa9a39a).translate(0,.073,-.173);
    piece(.081,.035,.007,.003,0xdcd6c6).translate(.031,-.172,-.281);
    for(const side of [-1,1]){
      piece(.041,.034,.166,.010,0xd5d7d4).rotateX(-.17).translate(side*.089,.087,-.030);
      piece(.037,.234,.025,.009,0xb7bcb8).rotateX(-.12).rotateZ(side*.076).translate(side*.095,-.018,.120);
      piece(.033,.042,.018,.006,0x949d96).rotateZ(side*.076).translate(side*.089,-.052,.134);
    }
  });
}

/** A soft satchel rests against the hip, with sewn webbing across the back and front. */
function satchelGeometry(){
  return fabricGeometry((piece,cloth)=>{
    cloth(canvasVolume(.240,.191,.123,.017),0xffffff).rotateZ(-.09).translate(.192,-.365,.092);
    cloth(canvasVolume(.207,.091,.042,.012),0xd6d0c6).rotateZ(-.09).translate(.187,-.340,.146);
    piece(.174,.011,.009,.004,0x777c75).rotateZ(-.09).translate(.191,-.363,.163);
    piece(.028,.021,.011,.004,0xe9e2d2).rotateZ(-.09).translate(.239,-.367,.166);
    piece(.038,.035,.233,.011,0xc3c2b7).rotateZ(.12).translate(-.119,.052,.005);
    piece(.036,.447,.023,.008,0xc3c2b7).rotateZ(.62).translate(.020,-.129,.134);
    piece(.036,.435,.023,.008,0xc3c2b7).rotateZ(.65).translate(.020,-.128,-.138);
    piece(.046,.032,.028,.008,0x83857d).rotateZ(.62).translate(.052,-.180,.145);
  });
}

function leadHatGeometry(){
  const crown=new T.SphereGeometry(1,20,8,0,Math.PI*2,0,Math.PI*.5).scale(.113,.071,.116).translate(0,.150,-.009);
  const visor=new T.SphereGeometry(1,20,6).scale(.104,.006,.095).translate(0,.143,.081);
  const positions=visor.getAttribute('position');
  for(let i=0;i<positions.count;i++){
    const x=positions.getX(i),y=positions.getY(i),z=positions.getZ(i);
    const front=Math.max(0,(z-.04)/.136);
    // The peak wraps the temples and falls away toward its leading edge.
    positions.setY(i,y-.030*(x/.104)**2-.018*front*front);
  }
  visor.computeVertexNormals();
  const geometry=mergeGeometries([crown,visor])!;
  crown.dispose();visor.dispose();
  return geometry;
}

function leadCap(){
  const crown=new T.SphereGeometry(1,18,8,0,Math.PI*2,0,Math.PI*.5)
    .scale(.111,.081,.112).translate(0,.154,-.009);
  const visor=new T.SphereGeometry(1,18,6).scale(.105,.006,.09)
    .rotateX(.13).translate(0,.148,.066);
  const geometry=mergeGeometries([crown,visor])!;
  crown.dispose();
  visor.dispose();
  const mesh=new T.Mesh(geometry,new T.MeshStandardMaterial({roughness:.88}));
  mesh.name='Player canvas cap';
  mesh.visible=false;
  return mesh;
}

/** One bounded apparel batch follows the animated torso joints. */
export class ReplicaWardrobe {
  readonly mesh=new T.InstancedMesh(dayPackGeometry(),new T.MeshStandardMaterial({
    color:0xffffff,vertexColors:true,roughness:.88,metalness:.01,
  }),8);
  private readonly matrix=new T.Matrix4();
  private readonly position=new T.Vector3();
  private readonly scale=new T.Vector3();
  private readonly euler=new T.Euler(0,0,0,'YXZ');
  private readonly rotation=new T.Quaternion();
  private readonly tint=new T.Color();
  /** The player's and one other lead's caps (companion, remote or cinematic lead). */
  private readonly caps:ReturnType<typeof leadCap>[]=[];
  private capCount=0;
  private count=0;
  private satchels?:T.InstancedMesh;
  private satchelCount=0;
  /** Street hats ride the head joint: one more instanced draw, capped at eight. */
  readonly hats=new T.InstancedMesh(leadHatGeometry(),new T.MeshStandardMaterial({color:0xffffff,roughness:.88}),8);
  private hatCount=0;

  constructor(){
    this.hats.name='Replica street hats';
    this.hats.frustumCulled=false;
    this.hats.matrixAutoUpdate=false;
    this.hats.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.hats.count=0;
    this.mesh.add(this.hats);
    this.mesh.name='Replica canvas day packs';
    this.mesh.frustumCulled=false;
    this.mesh.receiveShadow=true;
    this.mesh.matrixAutoUpdate=false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.mesh.count=0;
  }

  begin(){this.hatCount=0;this.count=0;this.capCount=0;this.satchelCount=0;for(const cap of this.caps)cap.visible=false}

  add(anchor:AnchorPose,scale:number,seed:number,color=colors[seed%colors.length]){
    const index=this.count;
    if(index>=this.mesh.instanceMatrix.count)return;
    this.position.set(anchor.x,anchor.y,anchor.z);
    this.scale.setScalar(scale);
    this.rotation.setFromEuler(this.euler.set(anchor.pitch,anchor.yaw,anchor.roll));
    this.mesh.setMatrixAt(index,this.matrix.compose(this.position,this.rotation,this.scale));
    this.tint.setHex(color);
    this.mesh.setColorAt(index,this.tint);
    this.count++;
  }

  addSatchel(anchor:AnchorPose,scale:number,seed:number){
    if(this.satchelCount>=3)return;
    const mesh=this.satchels??=new T.InstancedMesh(satchelGeometry(),this.mesh.material,3);
    if(mesh.parent!==this.mesh){
      mesh.name='Replica crossbody satchels';
      mesh.frustumCulled=false;
      mesh.receiveShadow=true;
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      this.mesh.add(mesh);
    }
    this.position.set(anchor.x,anchor.y,anchor.z);
    this.scale.setScalar(scale);
    this.rotation.setFromEuler(this.euler.set(anchor.pitch,anchor.yaw,anchor.roll));
    mesh.setMatrixAt(this.satchelCount,this.matrix.compose(this.position,this.rotation,this.scale));
    mesh.setColorAt(this.satchelCount++,this.tint.setHex(colors[seed%colors.length]));
  }

  addHat(anchor:AnchorPose,scale:number,seed:number){
    const index=this.hatCount;
    if(index>=this.hats.instanceMatrix.count)return;
    this.position.set(anchor.x,anchor.y,anchor.z);
    this.scale.setScalar(scale);
    this.rotation.setFromEuler(this.euler.set(anchor.pitch,anchor.yaw,anchor.roll));
    this.hats.setMatrixAt(index,this.matrix.compose(this.position,this.rotation,this.scale));
    this.hats.setColorAt(index,this.tint.setHex(hatColors[seed%hatColors.length]));
    this.hatCount++;
  }

  addLeadCap(anchor:AnchorPose,scale:number,color:number){
    if(this.capCount>=2)return;
    let cap=this.caps[this.capCount];
    if(!cap){cap=leadCap();this.caps.push(cap);this.mesh.add(cap)}
    this.capCount++;
    cap.position.set(anchor.x,anchor.y,anchor.z);
    cap.rotation.set(anchor.pitch,anchor.yaw,anchor.roll,'YXZ');
    cap.scale.setScalar(scale);
    cap.material.color.setHex(color);
    cap.visible=true;
  }

  finish(){
    this.mesh.count=this.count;
    this.hats.count=this.hatCount;
    this.hats.visible=this.hatCount>0;
    if(this.hatCount){
      this.hats.instanceMatrix.needsUpdate=true;
      if(this.hats.instanceColor)this.hats.instanceColor.needsUpdate=true;
    }
    if(this.satchels){
      this.satchels.count=this.satchelCount;
      this.satchels.visible=this.satchelCount>0;
      if(this.satchelCount){
        this.satchels.instanceMatrix.needsUpdate=true;
        if(this.satchels.instanceColor)this.satchels.instanceColor.needsUpdate=true;
      }
    }
    this.mesh.visible=this.count>0||this.capCount>0||this.hatCount>0||this.satchelCount>0;
    if(!this.count)return;
    this.mesh.instanceMatrix.clearUpdateRanges();
    this.mesh.instanceMatrix.addUpdateRange(0,this.count*16);
    this.mesh.instanceMatrix.needsUpdate=true;
    if(this.mesh.instanceColor){
      this.mesh.instanceColor.clearUpdateRanges();
      this.mesh.instanceColor.addUpdateRange(0,this.count*3);
      this.mesh.instanceColor.needsUpdate=true;
    }
  }

  dispose(){
    for(const cap of this.caps){cap.geometry.dispose();cap.material.dispose()}
    if(this.satchels){
      this.satchels.removeFromParent();
      this.satchels.geometry.dispose();
      this.satchels.dispose();
    }
    this.hats.removeFromParent();this.hats.geometry.dispose();this.hats.material.dispose();this.hats.dispose();
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
