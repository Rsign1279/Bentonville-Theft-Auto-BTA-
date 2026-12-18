import { Group, Mesh, MeshStandardMaterial } from 'three';

type CopperDetail = {value:number};
const campusCopper = new WeakMap<Group,CopperDetail>();
const wearMaterials = new WeakSet<MeshStandardMaterial>();
const copperNames = new Set(['crystal · weathered copper','crystal · copper standing seam']);

export function finishReplicaCrystalCopper(material:MeshStandardMaterial, detail: CopperDetail){
  if (wearMaterials.has(material)) return;
  wearMaterials.add(material);
  material.customProgramCacheKey=()=> 'replica-crystal-copper-weathering-v2';
  material.onBeforeCompile=shader=>{
    shader.uniforms.replicaCopperDetail=detail;
    const position='varying vec3 replicaCopperPosition;';
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\n'+position)
      .replace('#include <begin_vertex>',`#include <begin_vertex>
        replicaCopperPosition=(modelMatrix*vec4(position,1.)).xyz;`);
    shader.fragmentShader=shader.fragmentShader
      .replace('#include <common>',`#include <common>
        ${position}
        uniform float replicaCopperDetail;
        float crystalCopperAge(vec2 cell) {
          vec3 p=fract(cell.xyx*vec3(.1031,.1030,.0973));
          p+=dot(p,p.yzx+33.33);
          return fract((p.x+p.y)*p.z);
        }`)
      .replace('#include <map_fragment>',`#include <map_fragment>
        if(replicaCopperDetail > .5) {
        vec2 panel=vec2(replicaCopperPosition.x*.91+replicaCopperPosition.z*.16,
          replicaCopperPosition.z*.49-replicaCopperPosition.y*.67);
        vec2 cell=floor(panel), weatherCell=floor(panel*.19);
        vec2 f=smoothstep(vec2(0.),vec2(1.),fract(panel*.19));
        float age=mix(mix(crystalCopperAge(weatherCell),crystalCopperAge(weatherCell+vec2(1.,0.)),f.x),
          mix(crystalCopperAge(weatherCell+vec2(0.,1.)),crystalCopperAge(weatherCell+1.),f.x),f.y);
        float mottling=.5+.5*sin(panel.x*.46+sin(panel.y*.38)*.84);
        float rain=smoothstep(.19,.82,age*.58+mottling*.42);
        float slopeWear=.88+.12*sin(replicaCopperPosition.y*.45+panel.y*.21);
        float clarity=1.-smoothstep(.22,1.22,max(length(dFdx(panel)),length(dFdy(panel))));
        float streak=mix(.5,crystalCopperAge(vec2(cell.x, floor(panel.y/3.))),clarity);
        vec3 bronze=vec3(.34,.185,.098);
        vec3 patina=vec3(.105,.19,.165);
        float seam=(1.-smoothstep(.04,.12+max(length(dFdx(panel)),length(dFdy(panel)))*.5,abs(fract(panel.x)-.5)-.38))*clarity;
        vec3 covering=mix(bronze,patina,rain)*slopeWear*(.90+.21*streak)*(1.+.42*seam);
        diffuseColor.rgb=mix(diffuseColor.rgb,covering,.63);
        }`);
  };
}

/** Keep authored copper patches independent of opaque batches across quality changes. */
export function prepareReplicaCopperWeathering(scene: Group, detailed:boolean) {
  const existing=campusCopper.get(scene);
  if(existing) {
    existing.value=detailed ? 1 : 0;
    return existing;
  }
  const detail={value:detailed ? 1 : 0};
  let found=false;
  scene.traverse(node=>{
    if(!(node instanceof Mesh) || !(node.material instanceof MeshStandardMaterial) ||
      node.userData.group!=='campus' || !copperNames.has(node.material.name.toLowerCase())) return;
    node.userData.replicaCrystalCopper=true;
    finishReplicaCrystalCopper(node.material,detail);
    found=true;
  });
  if(found) {
    campusCopper.set(scene,detail);
    return detail;
  }
}

export function setReplicaCopperWeathering(scene:Group,detailed:boolean) {
  const detail=campusCopper.get(scene);
  if(detail) detail.value=detailed ? 1 : 0;
}
