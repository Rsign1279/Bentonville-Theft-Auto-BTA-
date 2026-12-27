import {Material, Mesh, MeshStandardMaterial, type Group, type WebGLProgramParametersWithUniforms} from 'three'
import {detailFunctions} from './surfaceDetail'

/*
 * The streamed tiles ship brick and limestone with their own maps. The Square's
 * fountain rim arrives as one flat colour, so it gets coursed stone here.
 */
const stoneFunctions = /* glsl */`
void replicaStone(vec3 world, vec3 face, vec3 viewPosition,
    inout vec3 albedo, inout float roughness, inout vec3 surfaceNormal) {
  float foot = max(length(dFdx(world)), length(dFdy(world)));
  float near = 1. - smoothstep(.04, .16, foot);
  if (near <= 0.) return;
  float grain = detailNoise(world * 37.);
  float patch_ = detailNoise(world * 1.7);
  vec2 size = vec2(.62, .24);
  // Courses follow each face's own horizontal axis.
  vec2 along = abs(face.y) > .7 ? world.xz : vec2(dot(world.xz, normalize(vec2(-face.z, face.x) + 1e-5)), world.y);
  vec2 course = along / size;
  course.x += .37 * mod(floor(course.y), 2.);
  vec2 edge = (.5 - abs(fract(course) - .5)) * size;
  float resolved = 1. - smoothstep(.25, .8, foot / size.y);
  float joint = (1. - smoothstep(.006, .006 + max(foot, .003), min(edge.x, edge.y))) * resolved;
  float unit = detailHash(vec3(floor(course), 7.));
  albedo *= 1. + ((unit - .5) * .16 * resolved + (grain - .5) * .16 + (patch_ - .5) * .16) * near;
  albedo = mix(albedo, albedo * .6, joint * near * .7);
  roughness = mix(roughness, mix(.72 + .22 * unit, .97, joint), near);
  surfaceNormal = detailBump(surfaceNormal, viewPosition, (-.006 * joint + (grain - .5) * .0016) * near);
}
`

function install(shader: WebGLProgramParametersWithUniforms) {
  const varying = 'varying vec3 vReplicaStoneWorld;'
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', `#include <common>\n${varying}`)
    .replace('#include <project_vertex>', `#include <project_vertex>
      vReplicaStoneWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`)
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', `#include <common>\n${varying}\n${detailFunctions}\n${stoneFunctions}`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      replicaStone(vReplicaStoneWorld, inverseTransformDirection(normal, viewMatrix),
        -vViewPosition, diffuseColor.rgb, roughnessFactor, normal);`)
}

/** Same mesh and draw. Left alone if already textured or patched. */
export function finishReplicaStonework(scene: Group) {
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return
    const material: unknown = node.material
    if (!(material instanceof MeshStandardMaterial) || material.name !== 'Fountain rim' || material.map ||
        material.onBeforeCompile !== Material.prototype.onBeforeCompile ||
        material.customProgramCacheKey !== Material.prototype.customProgramCacheKey) return
    material.customProgramCacheKey = () => 'replica-coursed-stone'
    material.onBeforeCompile = install
  })
}
