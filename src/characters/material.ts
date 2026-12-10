// The character surface: MeshStandardMaterial (so scene lights, the cascade
// shadows, fog and the sky probe all apply as they do to the world) with the
// baked region tints and per-region roughness patched in. One material per rig
// (its tints are per person); every rig shares the same program.
import * as T from 'three';
import {regionOrder} from './appearance';

const programKey='bta-character-v1';

export type CharacterMaterial=T.MeshStandardMaterial&{
  readonly regionTint:{value:T.Color[]};
  setTints(srgb:readonly number[]):void;
};

const vertexDeclarations='#include <common>\nattribute float _region;\nvarying float vRegion;';
const vertexAssign='#include <begin_vertex>\nvRegion = _region;';
const albedo=`
  #ifdef USE_MAP
    vec4 characterTexel = texture2D( map, vMapUv );
    int characterRegion = int( vRegion + 0.5 );
    bool characterHair = characterRegion == 4;
    float characterTintWeight = characterHair ? 1.0 : clamp( 2.0 * characterTexel.a - 1.0, 0.0, 1.0 );
    diffuseColor.rgb *= characterTexel.rgb * mix( vec3( 1.0 ), 2.0 * regionTint[ characterRegion ], characterTintWeight );
    diffuseColor.a *= characterHair ? characterTexel.a : 1.0;
  #endif`;

export function regionRoughness(table:Readonly<Record<string,number>>){
  return regionOrder.map(r=>table[r]??.8);
}

/** A fresh character material. Create it before the mesh enters the scene so cascade patches chain onto it. */
export function createCharacterMaterial(roughness:readonly number[]):CharacterMaterial{
  const material=new T.MeshStandardMaterial({
    color:0xffffff,roughness:.8,metalness:0,side:T.DoubleSide,alphaTest:.5,
  }) as CharacterMaterial;
  material.name='Skinned character';
  const regionTint={value:regionOrder.map(()=>new T.Color(1,1,1))};
  const regionRough={value:[...roughness]};
  Object.defineProperty(material,'regionTint',{value:regionTint});
  material.setTints=(srgb)=>{for(let i=0;i<regionTint.value.length;i++)regionTint.value[i].setHex(srgb[i]??0xffffff,T.SRGBColorSpace)};
  material.onBeforeCompile=shader=>{
    shader.uniforms.regionTint=regionTint;
    shader.uniforms.regionRough=regionRough;
    shader.vertexShader=shader.vertexShader.replace('#include <common>',vertexDeclarations).replace('#include <begin_vertex>',vertexAssign);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 regionTint[7];\nuniform float regionRough[7];\nvarying float vRegion;')
      .replace('#include <map_fragment>',albedo)
      .replace('#include <roughnessmap_fragment>','float roughnessFactor = regionRough[ int( vRegion + 0.5 ) ];');
  };
  material.customProgramCacheKey=()=>programKey;
  return material;
}

/** Shadow depth with the hair cards cut out like the colour pass (Ultra shadows). */
export function createCharacterDepthMaterial(atlas:T.Texture){
  const material=new T.MeshDepthMaterial({depthPacking:T.RGBADepthPacking,map:atlas,alphaTest:.5,side:T.DoubleSide});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>',vertexDeclarations).replace('#include <begin_vertex>',vertexAssign);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying float vRegion;')
      .replace('#include <map_fragment>',`
        #ifdef USE_MAP
          float characterAlpha = texture2D( map, vMapUv ).a;
          diffuseColor.a *= int( vRegion + 0.5 ) == 4 ? characterAlpha : 1.0;
        #endif`);
  };
  material.customProgramCacheKey=()=>programKey+'-depth';
  return material;
}
