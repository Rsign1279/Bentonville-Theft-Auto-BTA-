// Round three, Package B: lit windows that read as rooms. The upper-storey sashes of
// the Square storefronts ('City / face sashLit') and the house windows ('City / box
// window') glow as one flat colour per pane, which a Medium+ night turns into blank
// white cards. While this module is loaded their materials get the same room shader
// as the block facades (warm lamp rooms, blinds, curtains, shelving, a screen glow,
// unlit rooms by hour); dropping to Low restores the original materials untouched.
import type * as T from 'three';
import {facadeWindows,windowGlowChunk} from '../world/blockFacades';

type Patched={material:T.Material;onBeforeCompile:T.Material['onBeforeCompile'];cacheKey:T.Material['customProgramCacheKey']};

/** Mesh names of the batches whose lit panes get rooms, with the emission scale for each. */
const targets:Record<string,{key:string;gain:number}>={
  'City / face sashLit':{key:'sash',gain:.78},
  'City / box window':{key:'window',gain:.72},
};

export function roomWindows(){
  const patched=new Map<T.Material,Patched>();
  function patch(material:T.Material,key:string,gain:number){
    if(patched.has(material))return;
    const original=material.onBeforeCompile,cacheKey=material.customProgramCacheKey;
    patched.set(material,{material,onBeforeCompile:original,cacheKey});
    material.onBeforeCompile=(shader,renderer)=>{
      original.call(material,shader,renderer);
      shader.uniforms.facadeLit=facadeWindows.lit;
      shader.uniforms.facadeTime=facadeWindows.time;
      shader.vertexShader=shader.vertexShader
        .replace('#include <common>','#include <common>\nvarying vec3 vRoomBay;\nvarying vec2 vRoomPane;')
        .replace('#include <worldpos_vertex>',`#include <worldpos_vertex>
          vRoomPane=uv;
          #ifdef USE_INSTANCING
            vRoomBay=(modelMatrix*instanceMatrix*vec4(transformed,1.)).xyz;
          #else
            vRoomBay=(modelMatrix*vec4(transformed,1.)).xyz;
          #endif`);
      shader.fragmentShader=shader.fragmentShader
        .replace('#include <common>','#include <common>\nvarying vec3 vRoomBay;\nvarying vec2 vRoomPane;\n'+windowGlowChunk)
        .replace('totalEmissiveRadiance *= diffuseColor.rgb;',
          `totalEmissiveRadiance *= facadeRoom(vRoomBay,vRoomPane)*(.55+.45*diffuseColor.rgb)*${gain.toFixed(3)};`);
    };
    material.customProgramCacheKey=()=>`${cacheKey.call(material)}|bta-rooms-${key}`;
    material.needsUpdate=true;
  }
  return {
    /** Finds the window batches in the scene (they appear as the city streams in) and patches them once. */
    apply(scene:T.Scene){
      for(const child of scene.children)scan(child);
      function scan(object:T.Object3D){
        const target=targets[object.name];
        if(target){
          const material=(object as T.Mesh).material as T.Material|T.Material[];
          for(const m of Array.isArray(material)?material:[material])patch(m,target.key,target.gain);
        }
        for(const child of object.children)scan(child);
      }
      return patched.size;
    },
    restore(){
      for(const p of patched.values()){
        p.material.onBeforeCompile=p.onBeforeCompile;
        p.material.customProgramCacheKey=p.cacheKey;
        p.material.needsUpdate=true;
      }
      patched.clear();
    },
    get count(){return patched.size},
  };
}
