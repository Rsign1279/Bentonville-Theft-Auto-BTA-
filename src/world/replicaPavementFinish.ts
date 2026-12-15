import {DataTexture,LinearFilter,LinearMipmapLinearFilter,RGBAFormat,Vector4} from 'three';
import type {Road} from './BentonvilleStream';

function roadFinishSeed(id:number){
  const shuffled=Math.imul(id^(id>>>16),0x7feb352d);
  return ((shuffled^(shuffled>>>15))>>>0)/4294967295;
}

const unit=(v:number)=>Math.min(1,Math.max(0,v));

/** Bakes traffic wear in surveyed lane directions. The mesh still supplies the pavement edges. */
export function bakeReplicaTrafficFinish(roads:readonly Road[],size=512){
  if(!roads.length)return;
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity;
  for(const {a,b,width} of roads){
    left=Math.min(left,a[0]-width,b[0]-width);
    right=Math.max(right,a[0]+width,b[0]+width);
    top=Math.min(top,a[1]-width,b[1]-width);
    bottom=Math.max(bottom,a[1]+width,b[1]+width);
  }
  const scale=Math.max(right-left,bottom-top)/size;
  if(!Number.isFinite(scale)||scale<.015)return;
  const values=new Uint8Array(size*size*4);
  for(const road of roads){
    const {a,b,width}=road,dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    if(length<.5||width<1)continue;
    const tx=dx/length,tz=dz/length,half=width*.5;
    const seed=roadFinishSeed(road.way);
    const numberOfLanes=Math.max(1,Math.round(width/3.35));
    const laneWidth=width/numberOfLanes;
    const boundX=(value:number)=>Math.max(0,Math.min(size-1,Math.floor((value-left)/scale)));
    const boundZ=(value:number)=>Math.max(0,Math.min(size-1,Math.floor((value-top)/scale)));
    const xMin=boundX(Math.min(a[0],b[0])-half),xMax=boundX(Math.max(a[0],b[0])+half);
    const zMin=boundZ(Math.min(a[1],b[1])-half),zMax=boundZ(Math.max(a[1],b[1])+half);
    for(let iz=zMin;iz<=zMax;iz++)for(let ix=xMin;ix<=xMax;ix++){
      const px=left+(ix+.5)*scale-a[0],pz=top+(iz+.5)*scale-a[1];
      const along=px*tx+pz*tz,across=px*tz-pz*tx;
      if(along<0||along>length||Math.abs(across)>half)continue;
      const edge=half-Math.abs(across);
      const presence=unit(edge/Math.max(1,scale));
      const lane=(across+half)/laneWidth;
      const centre=Math.abs(lane-Math.floor(lane)-.5);
      const phase=(left+ix*scale)*tx+(top+iz*scale)*tz;
      const tire=1-unit(Math.abs(centre-.22)/.22);
      const edgeGrit=(1-unit(edge/1.32))*.68;
      const age=.31+.33*seed+.19*Math.sin(phase*.081+seed*19)+.10*Math.sin(phase*.238);
      const index=(iz*size+ix)*4;
      if(presence*255<values[index+3])continue;
      values[index]=Math.round(255*unit(tire*(.48+seed*.48)+.09));
      values[index+1]=Math.round(255*unit(age));
      values[index+2]=Math.round(255*edgeGrit);
      values[index+3]=Math.round(255*presence);
    }
  }
  const texture=new DataTexture(values,size,size,RGBAFormat);
  texture.name='Replica surveyed lane wear';
  texture.minFilter=LinearMipmapLinearFilter;
  texture.magFilter=LinearFilter;
  texture.generateMipmaps=true;
  texture.needsUpdate=true;
  return {texture,projection:new Vector4(left,top,1/(size*scale),1/(size*scale))};
}

export const replicaTrafficWear=`
  vec2 trafficUV=(replicaGroundPoint-replicaTrafficProjection.xy)*replicaTrafficProjection.zw;
  if (replicaGroundTier>=2.0 && replicaGroundDepth<194.0 && all(greaterThanEqual(trafficUV,vec2(0.0))) &&
      all(lessThanEqual(trafficUV,vec2(1.0)))) {
    vec4 trafficFinish=texture2D(replicaTrafficFinish,trafficUV);
    float tyreWear=trafficFinish.r;
    float pavementAge=trafficFinish.g;
    float shoulderGrit=trafficFinish.b;
    float coverage=trafficFinish.a*(1.0-smoothstep(131.0,194.0,replicaGroundDepth));
    vec3 lanePatina=mix(vec3(.74,.77,.80),vec3(1.36,1.27,1.13),pavementAge);
    lanePatina *= 1.06-.28*tyreWear;
    lanePatina += vec3(.32,.25,.13)*shoulderGrit;
    diffuseColor.rgb *= mix(vec3(1.0),lanePatina,coverage);
  }`;
