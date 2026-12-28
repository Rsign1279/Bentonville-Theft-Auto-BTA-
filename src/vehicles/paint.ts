// Materials for the glb vehicles. Every surface of a car shares one physical
// material; the per-vertex style id (COLOR_0.r) picks albedo, roughness,
// metalness, clear coat and lamp emission in the shader, so a whole car is one
// draw. Paint colours, door angle and lamp state arrive per instance.
//
// All three materials go through skyReflective() (and the sun glint), so they
// read scene.environment: the sky probe today, and the local reflection probe
// once that package switches it in.
import * as T from 'three';
import {skyReflective} from '../core/skyEnvironment';
import {sunLobe} from '../entities/models';
import {Lamp} from './lamps';
import {cabinGlassFragment,cabinGlassVertex,cabinGlassVertexHeader} from './cabinGlass';
import type {VehicleBodiesContext} from '../core/realismHooks';

export type CarMaterialKind='body'|'glass'|'wheel';

const bit=(name:keyof typeof Lamp)=>`${Lamp[name].toFixed(1)}`;

const vertexHead=/* glsl */`
attribute vec4 carStyle;
varying vec4 vCarStyle;
varying vec3 vCarLocal;
#ifdef CAR_DOOR
attribute vec4 carState;
#endif
#ifdef CAR_PAINT
attribute vec3 carPaint;
attribute vec3 carPaint2;
varying vec3 vCarPaint;
varying vec3 vCarPaint2;
varying float vCarMask;
#endif
#ifdef CAR_WHEEL
attribute float wheelSpin;
#endif
`;

const vertexNormal=/* glsl */`
#include <beginnormal_vertex>
vCarStyle = carStyle;
#ifdef CAR_DOOR
  // Driver door: rotate about the vertical hinge axis; + swings out toward -x.
  float carDoor = carState.x * step(0.5, carStyle.y);
  float carDoorC = cos(carDoor), carDoorS = sin(carDoor);
  objectNormal = vec3(objectNormal.x * carDoorC + objectNormal.z * carDoorS, objectNormal.y,
    -objectNormal.x * carDoorS + objectNormal.z * carDoorC);
#endif
#ifdef CAR_WHEEL
  // Spin about the axle; the caliper (style 19) stays put.
  float carStyleId = floor(carStyle.x * 255.0 + 0.5);
  float carSpin = wheelSpin * (1.0 - step(18.5, carStyleId) * step(carStyleId, 19.5));
  float carSpinC = cos(carSpin), carSpinS = sin(carSpin);
  objectNormal.yz = vec2(objectNormal.y * carSpinC - objectNormal.z * carSpinS,
    objectNormal.y * carSpinS + objectNormal.z * carSpinC);
#endif
#ifdef CAR_PAINT
  vCarPaint = carPaint;
  vCarPaint2 = carPaint2;
  vCarMask = carState.y;
#endif
`;

const vertexPosition=/* glsl */`
#include <begin_vertex>
vCarLocal = transformed;
#ifdef CAR_DOOR
  vec2 carHinge = transformed.xz - carState.zw;
  transformed.xz = carState.zw + vec2(carHinge.x * carDoorC + carHinge.y * carDoorS,
    -carHinge.x * carDoorS + carHinge.y * carDoorC);
#endif
#ifdef CAR_PAINT
  // Trim part (style 27) only on instances with the trim bit: else collapse it.
  if (abs(carStyle.x * 255.0 - 27.0) < 0.5 && mod(floor(carState.y / ${bit('trim')} + 0.001), 2.0) < 0.5) transformed = vec3(0.0);
#endif
#ifdef CAR_WHEEL
  transformed.yz = vec2(transformed.y * carSpinC - transformed.z * carSpinS,
    transformed.y * carSpinS + transformed.z * carSpinC);
#endif
`;

const fragmentHead=/* glsl */`
varying vec4 vCarStyle;
varying vec3 vCarLocal;
#ifdef CAR_PAINT
varying vec3 vCarPaint;
varying vec3 vCarPaint2;
varying float vCarMask;
float carLamp(float lampBit) { return mod(floor(vCarMask / lampBit + 0.001), 2.0); }
#endif
// Hexagonal grille mesh: 0 inside a cell, 1 on the web between cells.
float carHoneycomb(vec2 p) {
  const vec2 r = vec2(1.0, 1.7320508);
  vec2 a = mod(p, r) - 0.5 * r;
  vec2 b = mod(p - 0.5 * r, r) - 0.5 * r;
  vec2 g = dot(a, a) < dot(b, b) ? a : b;
  vec2 q = abs(g);
  float d = max(dot(q, vec2(0.5, 0.8660254)), q.x);
  float w = max(fwidth(d), 1e-4) * 1.2;
  return smoothstep(0.40 - w, 0.40 + w, d);
}
`;

// Fills carAlbedo, carRough, carMetal, carCoat, carSpec, carEmit, carAlpha, carAO.
const surface=/* glsl */`
int carS = int(vCarStyle.x * 255.0 + 0.5);
float carAO = vCarStyle.z;
vec3 carAlbedo = vec3(0.04);
float carRough = 0.6, carMetal = 0.0, carCoat = 0.0, carSpec = 1.0, carAlpha = 1.0;
vec3 carEmit = vec3(0.0);
#ifdef CAR_PAINT
  float carNightLit = carLamp(${bit('tail')});
  // Road grime on the lower body.
  float carGrime = smoothstep(0.58, 0.16, vCarLocal.y);
#else
  float carNightLit = 0.0;
  float carGrime = 0.0;
#endif
if (carS <= 1) {
#ifdef CAR_PAINT
  carAlbedo = carS == 0 ? vCarPaint : vCarPaint2;
#endif
  carRough = 0.34; carMetal = 0.4; carCoat = 1.0;
  carAlbedo = mix(carAlbedo, vec3(0.085, 0.072, 0.058), carGrime * 0.32);
  carRough = mix(carRough, 0.8, carGrime * 0.45);
  carCoat *= 1.0 - carGrime * 0.4;
} else if (carS == 2) {
  carAlbedo = vec3(0.028); carRough = 0.74;
  carAlbedo = mix(carAlbedo, vec3(0.06, 0.052, 0.045), carGrime * 0.4);
} else if (carS == 3) {
  carAlbedo = vec3(0.010); carRough = 0.14; carCoat = 0.9;
} else if (carS == 4) {
  carAlbedo = vec3(0.92); carMetal = 1.0; carRough = 0.08;
} else if (carS == 5) {
  // Opaque glazing (LOD1 merges the glass into the body).
  carAlbedo = vec3(0.010, 0.013, 0.015); carRough = 0.04; carCoat = 1.0;
#ifdef CAR_GLASS
  // Tinted: the cabin shows through, darker than the sky it reflects.
  carAlpha = 0.7;
#endif
} else if (carS == 6) {
  carAlbedo = vec3(0.80); carRough = 0.12; carMetal = 0.5;
#ifdef CAR_PAINT
  carEmit = vec3(1.0, 0.95, 0.86) * (carLamp(${bit('head')}) * 5.5 + carLamp(${bit('drl')}) * 0.4);
#endif
} else if (carS == 7) {
  carAlbedo = vec3(0.80); carMetal = 1.0; carRough = 0.16;
} else if (carS == 8) {
#ifdef CAR_GLASS
  carAlbedo = vec3(0.5); carRough = 0.02; carAlpha = 0.08;
#else
  discard;
#endif
} else if (carS == 9 || carS == 25) {
  // Tail lamps. On red paint a bright red lamp vanishes, so the lamp turns
  // to deep smoked ruby there and keeps a faint glow to read as a lamp.
  float redness = 0.0;
#ifdef CAR_PAINT
  redness = clamp((vCarPaint.r - max(vCarPaint.g, vCarPaint.b)) / max(vCarPaint.r, 1e-3) * 1.6 - 0.35, 0.0, 1.0);
#endif
  carAlbedo = mix(vec3(0.36, 0.012, 0.010), vec3(0.075, 0.004, 0.005), redness);
  carRough = 0.1; carCoat = 1.0;
  vec3 red = vec3(1.0, 0.035, 0.02);
  carEmit = red * (0.10 + 0.22 * redness);
#ifdef CAR_PAINT
  carEmit += red * (carNightLit * 1.6 + carLamp(${bit('brake')}) * 6.0);
#endif
} else if (carS == 10) {
  carAlbedo = vec3(0.55, 0.24, 0.02); carRough = 0.12; carCoat = 1.0;
#ifdef CAR_PAINT
  float left = step(0.0, vCarLocal.x);
  carEmit = vec3(1.0, 0.42, 0.04) * 5.0 *
    (left * carLamp(${bit('indicatorLeft')}) + (1.0 - left) * carLamp(${bit('indicatorRight')}));
#endif
} else if (carS == 11) {
  carAlbedo = vec3(0.70); carRough = 0.1; carCoat = 1.0;
#ifdef CAR_PAINT
  carEmit = vec3(1.0, 0.97, 0.92) * carLamp(${bit('reverse')}) * 4.0;
#endif
} else if (carS == 12) {
  carAlbedo = vec3(0.030, 0.029, 0.028); carRough = 0.86; carSpec = 0.5;
} else if (carS == 13) {
  carAlbedo = vec3(0.032); carRough = 0.78;
} else if (carS == 14) {
  carAlbedo = vec3(0.016); carRough = 0.95; carSpec = 0.3;
} else if (carS == 15) {
  float web = carHoneycomb(vCarLocal.xy / 0.024);
  carAlbedo = mix(vec3(0.004), vec3(0.045), web);
  carRough = mix(0.95, 0.32, web); carCoat = 0.6 * web; carSpec = mix(0.2, 1.0, web);
  carAO *= mix(0.35, 1.0, web);
} else if (carS == 16) {
  carAlbedo = vec3(0.72, 0.72, 0.68); carRough = 0.5;
} else if (carS == 17) {
  carAlbedo = vec3(0.58, 0.59, 0.6); carMetal = 1.0; carRough = 0.3;
} else if (carS == 18) {
  carAlbedo = vec3(0.30, 0.29, 0.28); carMetal = 1.0; carRough = 0.55;
} else if (carS == 19) {
  carAlbedo = vec3(0.34, 0.035, 0.03); carRough = 0.4; carCoat = 0.6;
} else if (carS == 20) {
  carAlbedo = vec3(0.30, 0.02, 0.02); carRough = 0.15; carCoat = 1.0;
#ifdef CAR_PAINT
  carEmit = vec3(1.0, 0.04, 0.03) * (0.15 + carLamp(${bit('beaconRed')}) * 9.0);
#endif
} else if (carS == 21) {
  carAlbedo = vec3(0.02, 0.05, 0.36); carRough = 0.15; carCoat = 1.0;
#ifdef CAR_PAINT
  carEmit = vec3(0.05, 0.18, 1.0) * (0.15 + carLamp(${bit('beaconBlue')}) * 9.0);
#endif
} else if (carS == 22) {
  carAlbedo = vec3(0.003); carRough = 1.0; carSpec = 0.0; carAO *= 0.4;
} else if (carS == 23) {
  carAlbedo = vec3(0.85); carMetal = 1.0; carRough = 0.03;
} else if (carS == 24) {
  carAlbedo = vec3(0.022); carRough = 0.45;
} else if (carS == 27) {
  // Tailgate pad: dark padded canvas.
  carAlbedo = vec3(0.030, 0.038, 0.052); carRough = 0.92; carSpec = 0.4;
} else {
  carAlbedo = vec3(0.11, 0.10, 0.09); carRough = 0.9;
}
diffuseColor.rgb = carAlbedo * mix(1.0, carAO, 0.3);
`;

const ambientOcclusion=/* glsl */`
{
  float ambientOcclusion = mix(1.0, carAO, 0.92);
  reflectedLight.indirectDiffuse *= ambientOcclusion;
  reflectedLight.directDiffuse *= mix(1.0, carAO, 0.45);
  #if defined( USE_CLEARCOAT )
    clearcoatSpecularIndirect *= ambientOcclusion;
  #endif
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float carDotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( carDotNV, ambientOcclusion, material.roughness );
  #endif
}
`;

function must(source:string,find:string){
  if(!source.includes(find))throw new Error(`vehicle shader: three chunk ${find} missing`);
}

const softwareReflection=/* glsl */`
  #ifndef USE_ENVMAP
  float carGlass = 1.0 - step(.5, abs(float(carS) - 5.0));
  float carEnamel = 1.0 - step(1.5, float(carS));
  float carChrome = max(1.0 - step(.5, abs(float(carS) - 4.0)), 1.0 - step(.5, abs(float(carS) - 23.0)));
  vec3 carReflected = inverseTransformDirection(reflect(-geometryViewDir, normal), viewMatrix);
  float skyAngle = sqrt(max(0.0, carReflected.y));
  vec3 reflectedSky = mix(carSkyHorizon, carSkyZenith, skyAngle * .92);
  float carFacingSun = max(0.0, dot(carReflected, carSkySun));
  float carGlint = pow(carFacingSun, mix(91.0, 7.5, carRough)) * (1.0 - carSkyNight);
  reflectedSky += vec3(1.0, .82, .55) * carGlint * .64;
  // Road and tree tones meet the sky at a broken, roughness-filtered horizon.
  float crownHeight = .015 + .045 * sin(carReflected.x * 20.0 + carReflected.z * 8.0)
    + .021 * cos(carReflected.z * 33.0);
  float horizonWidth = .026 + carRough * .16;
  float skyCoverage = smoothstep(crownHeight - horizonWidth, crownHeight + horizonWidth, carReflected.y);
  vec3 roadBounce = carSkyGround * mix(vec3(.17,.17,.16),vec3(.135,.20,.124),smoothstep(-.50,.0,carReflected.y));
  vec3 reflectedLocal = mix(roadBounce, reflectedSky, skyCoverage);
  float edge = pow(1.0 - saturate(dot(geometryViewDir, normal)), 5.0);
  vec3 finishTint = mix(vec3(1.0), mix(carAlbedo, vec3(.83), .57), carEnamel);
  float finish = dot(vec3(carGlass, carEnamel, carChrome), vec3(.65,.43,.74));
  reflectedLight.indirectSpecular += reflectedLocal * finishTint * finish *
    mix(.33,1.0,edge) * (1.0 - .45*carRough) * mix(1.0,.42,carSkyNight);
  #endif
`;

/*
 * Paint that has lived outdoors: metallic flake under the lacquer, fine wash
 * swirls and short scratches in the clearcoat, and road scuffing low down. All
 * of it is in car-local metres and fades out before it can shimmer.
 */
const paintWear=/* glsl */`
  if (carS <= 1) {
    vec3 carAt = vCarLocal;
    float carFoot = max(length(dFdx(carAt)), length(dFdy(carAt)));
    float flakeNear = 1.0 - smoothstep(.004, .014, carFoot);
    float scratchNear = 1.0 - smoothstep(.006, .026, carFoot);
    vec3 flakeCell = floor(carAt / .006);
    float flake = fract(sin(dot(flakeCell, vec3(127.1, 311.7, 74.7))) * 43758.5453) - .5;
    material.diffuseColor *= 1.0 + flake * .13 * flakeNear;
    material.roughness = clamp(material.roughness + flake * .15 * flakeNear, .06, 1.0);
    // Two crossing families of hairlines, broken into short strokes.
    float swirlA = abs(fract(dot(carAt, vec3(61.0, 47.0, 23.0)) + sin(carAt.z * 9.0 + carAt.y * 13.0) * 1.7) - .5);
    float swirlB = abs(fract(dot(carAt, vec3(-29.0, 71.0, 41.0)) + sin(carAt.x * 11.0 - carAt.z * 7.0) * 2.1) - .5);
    float broken = smoothstep(.1, .8, sin(carAt.x * 17.0 + carAt.y * 5.0) * sin(carAt.z * 13.0 - carAt.y * 19.0));
    float scratch = max(1.0 - smoothstep(.0, .09, swirlA), 1.0 - smoothstep(.0, .07, swirlB)) * broken * scratchNear;
    float scuff = smoothstep(.75, .25, carAt.y) * (.5 + .5 * sin(carAt.z * 7.0) * sin(carAt.z * 2.3 + carAt.x * 5.0));
    #ifdef USE_CLEARCOAT
      material.clearcoatRoughness = clamp(material.clearcoatRoughness + scratch * .2 + scuff * .09
        + max(flake, 0.0) * .02 * flakeNear, .0, 1.0);
    #endif
    material.diffuseColor += vec3(.022) * scratch;
  }
`;

function patch(material:T.MeshPhysicalMaterial,kind:CarMaterialKind,light?:VehicleBodiesContext['softwareLighting'],cabin=false){
  const defines:Record<string,string>={CAR_SURFACE:''};
  if(kind==='body')Object.assign(defines,{CAR_DOOR:'',CAR_PAINT:''});
  if(kind==='glass')Object.assign(defines,{CAR_DOOR:'',CAR_GLASS:''});
  if(kind==='wheel')defines.CAR_WHEEL='';
  const target=material as unknown as {defines?:Record<string,string>};
  target.defines={...target.defines,...defines};
  material.onBeforeCompile=shader=>{
    for(const chunk of ['#include <beginnormal_vertex>','#include <begin_vertex>'])must(shader.vertexShader,chunk);
    shader.vertexShader=vertexHead+(cabin?cabinGlassVertexHeader:'')+shader.vertexShader
      .replace('#include <beginnormal_vertex>',vertexNormal)
      .replace('#include <begin_vertex>',vertexPosition+(cabin?cabinGlassVertex:''));
    const fragment=shader.fragmentShader;
    for(const chunk of ['#include <color_fragment>','#include <roughnessmap_fragment>','#include <metalnessmap_fragment>',
      '#include <emissivemap_fragment>','#include <lights_physical_fragment>','#include <aomap_fragment>'])must(fragment,chunk);
    let out=fragmentHead+(cabin?cabinGlassFragment:'')+fragment
      .replace('#include <color_fragment>','#include <color_fragment>\n'+surface)
      .replace('#include <roughnessmap_fragment>','#include <roughnessmap_fragment>\nroughnessFactor = carRough;')
      .replace('#include <metalnessmap_fragment>','#include <metalnessmap_fragment>\nmetalnessFactor = carMetal;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance += carEmit;')
      .replace('#include <lights_physical_fragment>',`#include <lights_physical_fragment>
        #ifdef USE_CLEARCOAT
          material.clearcoat *= carCoat;
        #endif
        material.specularColor *= carSpec;
        material.specularF90 *= carSpec;
        ${kind==='body'&&!light?paintWear:''}`)
      .replace('#include <aomap_fragment>',(light?softwareReflection:'')+ambientOcclusion);
    if(cabin){
      const mix='vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
      must(out,mix);
      out=out.replace(mix,`${mix}
        if (carS == 5) {
          vec3 seat = mix(vec3(.071,.078,.085),vec3(.24,.174,.122),fract(dot(vCarPaint,vec3(2.8,6.5,1.3))*5.0));
          float facing = saturate(dot(normal, geometryViewDir));
          float transmission = .83 * smoothstep(.06,.78,facing);
          outgoingLight += cabinThroughGlass(seat) * transmission;
        }
      `);
    }
    if(light){
      shader.uniforms.carSkyHorizon={get value(){return light.horizon();}};
      shader.uniforms.carSkyZenith={get value(){return light.zenith();}};
      shader.uniforms.carSkyGround={value:light.ground};
      shader.uniforms.carSkySun={value:light.sun};
      shader.uniforms.carSkyNight={get value(){return light.night();}};
      out='uniform vec3 carSkyHorizon, carSkyZenith, carSkyGround, carSkySun;\nuniform float carSkyNight;\n'+out;
    }
    if(kind==='glass'){
      // Premultiplied output: the tint covers the interior by alpha, while
      // the reflection stays at full strength (blending is One, 1-SrcAlpha).
      const mix='vec3 outgoingLight = totalDiffuse + totalSpecular + totalEmissiveRadiance;';
      must(out,mix);must(out,'#include <opaque_fragment>');
      out=out.replace(mix,`
        float carFresnel = pow(1.0 - saturate(dot(normal, geometryViewDir)), 5.0);
        diffuseColor.a = mix(carAlpha, 1.0, carFresnel * 0.85);
        vec3 outgoingLight = totalDiffuse * diffuseColor.a + totalSpecular + totalEmissiveRadiance;`);
    }
    shader.fragmentShader=out;
  };
  material.customProgramCacheKey=()=>`bta-vehicle-${kind}-v2${light?'-directional-sky':''}${cabin?'-cabin':''}`;
}

/** The three shared materials. Created before their meshes join the scene, so the cascade patch chains onto them. */
export function createCarMaterial(kind:CarMaterialKind,light?:VehicleBodiesContext['softwareLighting'],replica=false){
  const material=new T.MeshPhysicalMaterial({
    color:0xffffff,roughness:.5,metalness:0,clearcoat:1,clearcoatRoughness:.035,
  });
  material.name=`Vehicle ${kind}`;
  // The shipped greenhouse (roof skin, pillars, window frames) is wound and lit
  // facing the cabin. Drawing both sides (three flips the normal on back
  // faces) shows it lit from outside.
  material.side=T.DoubleSide;
  if(kind==='glass'){
    // One pass for both sides: the panes are thin and never write depth.
    material.forceSinglePass=true;
    material.transparent=true;
    material.depthWrite=false;
    material.blending=T.CustomBlending;
    material.blendSrc=T.OneFactor;
    material.blendDst=T.OneMinusSrcAlphaFactor;
    material.blendSrcAlpha=T.OneFactor;
    material.blendDstAlpha=T.OneMinusSrcAlphaFactor;
  }
  patch(material,kind,light,replica&&kind==='body');
  return skyReflective(sunLobe(material,kind==='glass'?14:9));
}
