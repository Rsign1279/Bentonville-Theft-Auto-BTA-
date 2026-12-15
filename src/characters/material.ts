// The character surface: MeshStandardMaterial (so scene lights, the cascade
// shadows, fog and the sky probe all apply as they do to the world) with the
// baked region tints and per-region roughness patched in. One material per rig
// (its tints are per person); every rig shares the same program.
//
// Round three adds a portrait-light pass on top of the physical lighting:
// - skin: a soft fill from the key light that ignores shadows (bounce light),
//   wrap diffuse, a warm band at the terminator and a faint rim, so a face in
//   shade keeps its features instead of going black;
// - eyes (the fixed region): a lid shadow over the top of the eyeball and a
//   small catchlight placed between the viewer and the key light;
// - roughness varies with the baked micro-normal (pores, weave).
import * as T from 'three';
import {regionOrder} from './appearance';

const programKey='bta-character-v2';

export type CharacterMaterial=T.MeshStandardMaterial&{
  readonly regionTint:{value:T.Color[]};
  setTints(srgb:readonly number[]):void;
};

/** Portrait-light strengths (exported for tests and the face-light review). */
export const portrait=Object.freeze({
  /** Share of the key light that skin always receives, shadowed or not. */
  skinFill:.6,
  /** How much the shadowed, NdotL-shaped key light on skin is reduced to make room for the fill. */
  skinDirectCut:.3,
  /** Wrap of the fill around the terminator (0 = plain Lambert, 1 = fully flat). */
  skinWrap:.72,
  /** Warm red-orange added where the key light grazes the skin. */
  terminator:[.16,.055,.02] as readonly [number,number,number],
  /** Rim strength (share of key light) at grazing view angles. */
  rim:.16,
  /** Catchlight radiance and lid shadow depth on the eyes. */
  catchlight:2.4,
  lidShadow:.5,
});

const vertexDeclarations='#include <common>\nattribute float _region;\nvarying float vRegion;';
const vertexAssign='#include <begin_vertex>\nvRegion = _region;';
const albedo=`
  int characterRegion = int( vRegion + 0.5 );
  #ifdef USE_MAP
    vec4 characterTexel = texture2D( map, vMapUv );
    bool characterHair = characterRegion == 4;
    float characterTintWeight = characterHair ? 1.0 : clamp( 2.0 * characterTexel.a - 1.0, 0.0, 1.0 );
    diffuseColor.rgb *= characterTexel.rgb * mix( vec3( 1.0 ), 2.0 * regionTint[ characterRegion ], characterTintWeight );
    diffuseColor.a *= characterHair ? characterTexel.a : 1.0;
  #endif`;
const garmentFinish=`
  if ( characterRegion == 1 || characterRegion == 2 || characterRegion == 6 ) {
    // Rest coordinates follow the skinned garment, even when its atlas UVs
    // jump at a seam. Broad creases stay visible as the fine weave filters out.
    vec3 cloth = characterGarmentRest;
    float fold = sin(cloth.x*26.0 + sin(cloth.y*8.0 + cloth.z*12.0)*1.3)
      * sin(cloth.y*13.0 - cloth.z*10.0);
    float garmentHem = smoothstep(0.0,.31, abs(cloth.x)) * smoothstep(.16,.31,abs(cloth.z));
    float weave = sin(cloth.x*300.0 + cloth.y*90.0) * sin(cloth.y*270.0 - cloth.z*150.0);
    float weaveVisibility = 1.0 - smoothstep(.002,.011,length(fwidth(cloth)));
    diffuseColor.rgb *= .96 + .075*fold - .06*garmentHem + .032*weave*weaveVisibility;
    // Coarse fabric patterns stay legible after the weave has filtered out.
    // Seed the fabric by the garment tint so it stays on the same person
    // when a renderer slot changes. Keep most tops solid and give trousers
    // their own faded wear rather than projecting shirt paint on the legs.
    float textile = fract(dot(regionTint[characterRegion], vec3(1.91,5.17,13.71)) * 7.0);
    float yardage = 1.0 - smoothstep(.014,.04,length(fwidth(cloth)));
    if (characterRegion == 2) {
      float kneeFade = exp(-pow((cloth.y-.55)/.19,2.0)) * smoothstep(.03,.13,cloth.z);
      float denim = sin((cloth.y+cloth.x*1.24)*116.0) * yardage;
      diffuseColor.rgb *= 1.0 + .14 * kneeFade + .021 * denim;
    } else if (textile > .78) {
      float bandY = smoothstep(.60,.84,cos(cloth.y*79.0));
      float bandX = smoothstep(.61,.86,cos((cloth.x+cloth.z*.30)*63.0));
      float checks = bandX*.42 + bandY*.58 + bandX*bandY*.46;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.64 + .082,
        yardage * (textile>.89 ? checks*.64 : bandY*.44));
    }
  }
`;
// Micro-normal roughness: pores and weave scatter more than the smooth surface between them.
const roughnessChunk=`
  float roughnessFactor = regionRough[ characterRegion ];
  #ifdef USE_NORMALMAP
    vec3 characterMicro = texture2D( normalMap, vNormalMapUv ).xyz * 2.0 - 1.0;
    roughnessFactor = clamp( roughnessFactor * ( 1.0 + 2.2 * ( 1.0 - clamp( characterMicro.z, 0.0, 1.0 ) ) ), 0.05, 1.0 );
  #endif`;
const geometryNormal='#include <normal_fragment_begin>\nvec3 characterGeometryNormal = normal;';
const portraitLight=`#include <lights_fragment_end>
  #if NUM_DIR_LIGHTS > 0
  {
    vec3 characterKey = directionalLights[ 0 ].color;
    vec3 characterKeyDir = directionalLights[ 0 ].direction;
    vec3 characterUp = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
    vec3 characterView = normalize( vViewPosition );
    if ( characterRegion == 0 ) {
      float ndl = dot( normal, characterKeyDir );
      float wrapped = clamp( ( ndl + characterPortrait.z ) / ( 1.0 + characterPortrait.z ), 0.0, 1.0 );
      float sky = 0.5 + 0.5 * dot( normal, characterUp );
      vec3 skin = BRDF_Lambert( material.diffuseColor );
      reflectedLight.directDiffuse *= 1.0 - characterPortrait.y;
      float fill = characterPortrait.x * ( 0.62 + 0.38 * wrapped ) * ( 0.85 + 0.15 * sky );
      float band = smoothstep( -0.25, 0.1, ndl ) * ( 1.0 - smoothstep( 0.1, 0.55, ndl ) );
      float rim = pow( clamp( 1.0 - dot( normal, characterView ), 0.0, 1.0 ), 3.0 ) * ( 0.4 + 0.6 * sky );
      reflectedLight.indirectDiffuse += characterKey * skin * ( fill + band * characterTerminator + characterPortrait.w * rim );
    } else if ( characterRegion == 5 ) {
      float lid = 1.0 - characterEye.y * smoothstep( 0.05, 0.5, dot( characterGeometryNormal, characterUp ) );
      reflectedLight.directDiffuse *= lid;
      reflectedLight.indirectDiffuse *= lid;
      reflectedLight.directSpecular *= lid;
      reflectedLight.indirectSpecular *= lid;
      vec3 key = normalize( vec3( characterKeyDir.xy, max( characterKeyDir.z, 0.35 ) ) );
      vec3 glint = normalize( characterView + 0.3 * key + 0.18 * characterUp );
      float spot = smoothstep( 0.93, 0.975, dot( characterGeometryNormal, glint ) );
      float keyLevel = clamp( dot( characterKey, vec3( 0.2126, 0.7152, 0.0722 ) ), 0.15, 1.5 );
      totalEmissiveRadiance += spot * characterEye.x * keyLevel * vec3( 1.0, 0.98, 0.95 );
    }
  }
  #endif`;

export function regionRoughness(table:Readonly<Record<string,number>>){
  return regionOrder.map(r=>table[r]??.8);
}

/** A fresh character material. Create it before the mesh enters the scene so cascade patches chain onto it. */
export function createCharacterMaterial(roughness:readonly number[],replicaFinish=false):CharacterMaterial{
  const material=new T.MeshStandardMaterial({
    color:0xffffff,roughness:.8,metalness:0,side:T.DoubleSide,alphaTest:.5,
  }) as CharacterMaterial;
  material.name='Skinned character';
  const regionTint={value:regionOrder.map(()=>new T.Color(1,1,1))};
  const regionRough={value:[...roughness]};
  const p=portrait;
  const characterPortrait={value:new T.Vector4(p.skinFill,p.skinDirectCut,p.skinWrap,p.rim)};
  const characterTerminator={value:new T.Vector3(...p.terminator)};
  const characterEye={value:new T.Vector2(p.catchlight,p.lidShadow)};
  Object.defineProperty(material,'regionTint',{value:regionTint});
  material.setTints=(srgb)=>{for(let i=0;i<regionTint.value.length;i++)regionTint.value[i].setHex(srgb[i]??0xffffff,T.SRGBColorSpace)};
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{regionTint,regionRough,characterPortrait,characterTerminator,characterEye});
    const garmentVarying=replicaFinish?'\nvarying vec3 characterGarmentRest;':'';
    shader.vertexShader=shader.vertexShader.replace('#include <common>',vertexDeclarations+garmentVarying)
      .replace('#include <begin_vertex>',vertexAssign+(replicaFinish?'\ncharacterGarmentRest = position;':''));
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 regionTint[7];\nuniform float regionRough[7];\nuniform vec4 characterPortrait;\nuniform vec3 characterTerminator;\nuniform vec2 characterEye;\nvarying float vRegion;'+garmentVarying)
      .replace('#include <map_fragment>',albedo+(replicaFinish?garmentFinish:''))
      .replace('#include <roughnessmap_fragment>',roughnessChunk)
      .replace('#include <normal_fragment_begin>',geometryNormal)
      .replace('#include <lights_fragment_end>',portraitLight);
  };
  material.customProgramCacheKey=()=>replicaFinish?programKey+'-replica-textile-v11':programKey;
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
