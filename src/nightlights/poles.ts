// Round three, Package B: street-light pole meshes (original designs, built in code).
// Two instanced meshes (mast-arm cobra heads, cast-iron globe posts) and one
// instanced batch of soft lamp halos. Local frame: pole foot at the origin, the
// mast arm reaching along +z toward the carriageway.
import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {armReach, lampHeight} from './sites';

const GALVANISED=new T.Color(0x9aa0a1),FOOTING=new T.Color(0x8d8a83),HOUSING=new T.Color(0x6e7377);
const IRON=new T.Color(0x1d2324),LENS=new T.Color(0xfff1d6),GLOBE=new T.Color(0xfff4dc);

/** Paints a primitive with a flat colour and a glow weight (1 = luminous lens). */
function part(geometry:T.BufferGeometry,color:T.Color,glow=0){
  const g=geometry.index?geometry:geometry;
  const count=g.attributes.position.count;
  const colors=new Float32Array(count*3),glows=new Float32Array(count).fill(glow);
  for(let i=0;i<count;i++)color.toArray(colors,i*3);
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  g.setAttribute('glow',new T.BufferAttribute(glows,1));
  g.deleteAttribute('uv');
  return g;
}
const cylinder=(top:number,bottom:number,height:number,segments:number,y:number,color:T.Color,open=false,glow=0)=>
  part(new T.CylinderGeometry(top,bottom,height,segments,1,open).translate(0,y+height/2,0),color,glow);

/** A 9.4 m galvanised pole, rising mast arm and cobra-head luminaire with a flat lens. About 150 triangles. */
export function cobraGeometry(){
  const h=lampHeight.cobra,reach=armReach.cobra;
  const arm=new T.QuadraticBezierCurve3(new T.Vector3(0,h-.75,0),new T.Vector3(0,h+.05,.25),new T.Vector3(0,h+.02,reach-.42));
  const housing=new T.SphereGeometry(1,8,3,0,Math.PI*2,0,Math.PI/2).scale(.24,.15,.5)
    .rotateX(-.06).translate(0,h-.02,reach-.06);
  const lens=new T.CircleGeometry(1,8).rotateX(Math.PI/2).scale(.19,1,.4).translate(0,h-.035,reach-.04);
  const parts=[
    cylinder(.26,.3,.32,6,0,FOOTING),
    cylinder(.075,.125,h-.35,6,.32,GALVANISED,true),
    cylinder(.06,.075,.18,6,h-.05,GALVANISED),
    part(new T.TubeGeometry(arm,5,.045,4,false),GALVANISED),
    part(housing,HOUSING),
    part(lens,LENS,1),
  ];
  const geometry=mergeGeometries(parts)!;
  for(const p of parts)p.dispose();
  return geometry;
}

/** The downtown cast-iron post with a glass globe (the city.ts lamp, in one mesh). About 170 triangles. */
export function postGeometry(){
  const h=lampHeight.post;
  const globe=new T.SphereGeometry(1,8,6).scale(.285,.33,.285).translate(0,h+.17,0);
  const parts=[
    cylinder(.3,.33,.4,8,0,IRON),
    cylinder(.09,.21,1.05,6,.26,IRON,true),
    cylinder(.07,.07,h-1.45,6,1.2,IRON,true),
    cylinder(.245,.2,.13,8,h-.2,IRON),
    part(globe,GLOBE,1),
    part(new T.ConeGeometry(.35,.26,8,1,true).translate(0,h+.6,0),IRON),
    cylinder(.02,.035,.27,4,h+.7,IRON),
  ];
  const geometry=mergeGeometries(parts)!;
  for(const p of parts)p.dispose();
  return geometry;
}

/** Vertex-coloured metal with an emissive lens weighted by the `glow` attribute. */
export function poleMaterial(glowColor:number){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.52,metalness:.55,emissive:glowColor,emissiveIntensity:0});
  material.name='Street light pole and lens';
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader
      .replace('#include <common>','#include <common>\nattribute float glow;\nvarying float lensGlow;')
      .replace('#include <begin_vertex>','#include <begin_vertex>\nlensGlow=glow;');
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>','#include <common>\nvarying float lensGlow;')
      .replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance*=lensGlow;');
  };
  material.customProgramCacheKey=()=>'bta-nightlights-pole';
  return material;
}

const haloVertex=/* glsl */`
  attribute vec4 halo;      // xyz head position, w size (metres)
  attribute vec3 haloTint;
  uniform float minPixels, pixelScale;
  varying vec2 corner;
  varying vec3 tint;
  void main() {
    corner = position.xy;
    tint = haloTint;
    vec4 eye = viewMatrix * vec4(halo.xyz, 1.0);
    // Pull the card toward the eye so the lamp head does not cut it.
    eye.xyz += normalize(-eye.xyz) * .45;
    float depth = max(-eye.z, .1);
    float size = max(halo.w, minPixels * depth / pixelScale);
    eye.xy += position.xy * size;
    gl_Position = projectionMatrix * eye;
  }`;
const haloFragment=/* glsl */`
  uniform float strength;
  varying vec2 corner;
  varying vec3 tint;
  void main() {
    float r2 = dot(corner, corner);
    if (r2 > 1.0) discard;
    float core = exp(-r2 * 14.0);
    float bloom = exp(-r2 * 3.2) * .22;
    gl_FragColor = vec4(tint * (core + bloom) * strength, 1.0);
  }`;

/** Camera-facing additive glows at lamp heads, in one instanced draw. */
export function haloMesh(capacity:number){
  const geometry=new T.InstancedBufferGeometry();
  geometry.setAttribute('position',new T.BufferAttribute(new Float32Array([-1,-1,0,1,-1,0,1,1,0,-1,1,0]),3));
  geometry.setIndex([0,1,2,0,2,3]);
  const halo=new T.InstancedBufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage);
  const tint=new T.InstancedBufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage);
  geometry.setAttribute('halo',halo);
  geometry.setAttribute('haloTint',tint);
  geometry.instanceCount=0;
  const uniforms={strength:{value:0},minPixels:{value:2.6},pixelScale:{value:600}};
  const material=new T.ShaderMaterial({name:'Street lamp halo',uniforms,vertexShader:haloVertex,fragmentShader:haloFragment,
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,toneMapped:false});
  const mesh=new T.Mesh(geometry,material);
  mesh.name='Street lamp halos';
  mesh.frustumCulled=false;
  mesh.renderOrder=20;
  return {mesh,halo,tint,uniforms};
}
