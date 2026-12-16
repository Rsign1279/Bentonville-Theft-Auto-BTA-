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
  setRestSpace(transform:T.Matrix4):void;
  setStreetCut(cut:number,height:number):void;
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
const streetApparel=`
  vec2 garment = vec2(cloth.x, cloth.y / characterStreetCut.y);
  float side = abs(garment.x);
  float front = smoothstep(.06,.15,cloth.z);
  float edge = clamp(footprint*.66,.002,.017);
  // Keep major garment cuts legible even when the original atlas has reached a distant mip.
  if (characterStreetCut.x == 2.0 && characterRegion == 1) {
    float hem = 1.0-smoothstep(.54-edge,.55+edge,garment.y);
    float pocket = max(side-.125,abs(garment.y-.605)-.039);
    float pouch = (1.0-smoothstep(-edge,edge,pocket)) * front;
    float mouth = max(side-.11,abs(garment.y-.632)-.006);
    float piping = (1.0-smoothstep(-edge,edge,mouth))*front;
    float binding = (1.0-smoothstep(.003-edge,.011+edge,abs(garment.y-.562))) * front;
    diffuseColor.rgb = diffuseColor.rgb*(1.0-.25*hem-.14*pouch) + .043*piping + .027*binding;
  } else if (characterStreetCut.x == 3.0 && characterRegion == 6) {
    float horizon = .747-.18*side;
    float yoke = smoothstep(horizon-edge,horizon+edge,garment.y);
    // A woven shoulder facing, a pressed welt, and a restrained zipper on closed jackets.
    float welt = abs(garment.y-.643+side*.20)-.004;
    float pockets = (1.0-smoothstep(-edge,edge,max(welt,abs(side-.122)-.041))) * front;
    float placket = (1.0-smoothstep(.012-edge,.017+edge,side)) * front;
    placket *= smoothstep(.552,.61,garment.y)*(1.0-smoothstep(.792,.84,garment.y));
    float seam = (1.0-smoothstep(.003-edge,.008+edge,abs(side-.019))) * placket;
    float cuff = (1.0-smoothstep(.013-edge,.022+edge,abs(side-.545))) * (1.0-yoke);
    diffuseColor.rgb = diffuseColor.rgb*(1.0-.26*yoke-.16*placket-.24*pockets-.12*cuff)
      +vec3(.035,.032,.027)*(yoke+seam);
  } else if (characterStreetCut.x == 4.0 && characterRegion == 1) {
    float binding = 1.0-smoothstep(.012-edge,.015+edge,abs(garment.y-.55));
    float pleatX = cloth.x == 0.0 ? 1e-6 : cloth.x;
    float pleat = cos(atan(cloth.z-.023,pleatX)*9.0 + cloth.y*3.0);
    float drape = 1.0-smoothstep(.43,.57,garment.y);
    diffuseColor.rgb *= 1.0-.27*binding + .105*pleat*drape;
  } else if (characterStreetCut.x == 1.0 && characterRegion == 1) {
    // Canvas pockets on some tees and contrasting stripes on some polos.
    float pocketEdge = max(abs(garment.x-.091)-.045,abs(garment.y-.748)-.041);
    float stripe = 1.0-smoothstep(.017-edge,.020+edge,abs(garment.y-.751));
    if (textile < .47) diffuseColor.rgb *= 1.0-.18*front*(1.0-smoothstep(-edge,edge,pocketEdge));
    else if (textile > .73) diffuseColor.rgb = diffuseColor.rgb*(1.0-.23*stripe)+.032*stripe;
  }
`;
const garmentFinish=`
  vec3 cloth = characterGarmentRest;
  float footprint = length(fwidth(cloth));
  if ( characterRegion == 1 || characterRegion == 2 || characterRegion == 6 ) {
    // Rest positions are measured in metres and follow the garment through joints and atlas cuts.
    // Soft fold highlights survive farther away than the fine weave.
    float tension = sin(cloth.y*23.0 + cloth.z*10.0 + sin(cloth.x*17.0)*.95);
    float fold = tension * (.40 + .60 * sin(cloth.y*11.0 - cloth.x*18.0) * sin(cloth.y*11.0 - cloth.x*18.0));
    float weave = sin(cloth.x*420.0 + cloth.y*117.0) * sin(cloth.y*420.0 - cloth.z*140.0);
    float weaveVisibility = 1.0 - smoothstep(.001,.007,footprint);
    diffuseColor.rgb *= 1.0 + .095*fold + .030*weave*weaveVisibility;
    float textile = fract(dot(regionTint[characterRegion], vec3(1.91,5.17,13.71)) * 7.0);
    float yardage = 1.0 - smoothstep(.008,.027,footprint);
    if (characterRegion == 2) {
      float knee = (cloth.y-.55)/.19;
      float kneeFade = exp(-knee*knee) * smoothstep(.02,.13,cloth.z);
      float denim = sin((cloth.y+cloth.x*1.24)*116.0) * yardage;
      diffuseColor.rgb *= 1.0 + .20 * kneeFade + .027 * denim;
      diffuseColor.rgb += vec3(.012,.014,.016)*kneeFade;
    } else if (textile > .72) {
      vec2 checked = cos(vec2(cloth.x + .28*cloth.z, cloth.y)*100.0);
      vec2 bands = smoothstep(vec2(.06), vec2(.69), checked);
      float checks = dot(bands, vec2(.31,.42)) + bands.x*bands.y*.23;
      diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb*.69 + .054,
        yardage * (textile>.84 ? checks*.61 : bands.y*.39));
    }
    if (characterStreetCut.x > 0.0) {
      ${streetApparel}
    }
  } else if (characterRegion == 3) {
    // Slightly lighter rubber edges over the darker tread, with a narrow shadow at the welt.
    float sole = smoothstep(.007,.014,cloth.y)*(1.0-smoothstep(.026,.039,cloth.y));
    float tread = 1.0-smoothstep(.015,.025,cloth.y);
    diffuseColor.rgb = diffuseColor.rgb * (1.0-.19*tread) + vec3(.068,.061,.052)*sole;
  } else if (characterRegion == 4) {
    // Retain the CC0 atlas' alpha-cutout and add low-contrast broad strands above it.
    float strand = sin(cloth.x*196.0 + cloth.z*115.0 + sin(cloth.y*35.0)*1.1);
    diffuseColor.rgb *= 1.0 + .13*strand*(1.0-smoothstep(.002,.012,footprint));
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
  const characterRestScale={value:new T.Vector3(1,1,1)};
  const characterRestOffset={value:new T.Vector3()};
  const characterStreetCut={value:new T.Vector2(0,1)};
  const p=portrait;
  const characterPortrait={value:new T.Vector4(p.skinFill,p.skinDirectCut,p.skinWrap,p.rim)};
  const characterTerminator={value:new T.Vector3(...p.terminator)};
  const characterEye={value:new T.Vector2(p.catchlight,p.lidShadow)};
  Object.defineProperty(material,'regionTint',{value:regionTint});
  material.setTints=(srgb)=>{for(let i=0;i<regionTint.value.length;i++)regionTint.value[i].setHex(srgb[i]??0xffffff,T.SRGBColorSpace)};
  material.setRestSpace=transform=>{
    const m=transform.elements;
    characterRestScale.value.set(m[0],m[5],m[10]);
    characterRestOffset.value.setFromMatrixPosition(transform);
  };
  material.setStreetCut=(cut,height)=>{characterStreetCut.value.set(cut,height)};
  material.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,{regionTint,regionRough,characterPortrait,characterTerminator,characterEye});
    const garmentVarying=replicaFinish?'\nvarying vec3 characterGarmentRest;':'';
    const garmentUniforms=replicaFinish?'\nuniform vec3 characterRestScale, characterRestOffset;':'';
    if(replicaFinish)Object.assign(shader.uniforms,{characterRestScale,characterRestOffset,characterStreetCut});
    shader.vertexShader=shader.vertexShader.replace('#include <common>',vertexDeclarations+garmentVarying+garmentUniforms)
      .replace('#include <begin_vertex>',vertexAssign+(replicaFinish?'\ncharacterGarmentRest = position * characterRestScale + characterRestOffset;':''));
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nuniform vec3 regionTint[7];\nuniform float regionRough[7];\nuniform vec4 characterPortrait;\nuniform vec3 characterTerminator;\nuniform vec2 characterEye;\nvarying float vRegion;'+garmentVarying+(replicaFinish?'\nuniform vec2 characterStreetCut;':''))
      .replace('#include <map_fragment>',albedo+(replicaFinish?garmentFinish:''))
      .replace('#include <roughnessmap_fragment>',roughnessChunk)
      .replace('#include <normal_fragment_begin>',geometryNormal)
      .replace('#include <lights_fragment_end>',portraitLight);
  };
  material.customProgramCacheKey=()=>replicaFinish?programKey+'-replica-street-apparel':programKey;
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
