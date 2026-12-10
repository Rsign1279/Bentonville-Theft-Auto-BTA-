// Round three, Package A: one instanced batch of leaf cards and one of
// branches for every card tree and shrub in view (two draws plus their shadow
// passes). The leaf shader takes the crown direction of each card as its
// normal, keeps the old soft sway and adds light through thin leaves.
import * as T from 'three'
import type {CardModel, LeafCard} from './cardModels'
import {ATLAS_COLUMNS, ATLAS_ROWS} from './leafAtlas'

/** Two crossed quads; local +Y is the spray's "up" (its twig tip in the atlas). */
export function crossedCards() {
  const geometry = new T.BufferGeometry()
  const position: number[] = [], normal: number[] = [], uv: number[] = [], index: number[] = []
  for (let c = 0; c < 2; c++) {
    const yaw = c ? Math.PI / 2 + .17 : .085
    const rx = Math.cos(yaw), rz = Math.sin(yaw), nx = -Math.sin(yaw), nz = Math.cos(yaw)
    const first = position.length / 3
    for (const [u, v] of [[-1, 1], [-1, -1], [1, -1], [1, 1]]) {
      position.push(rx * u * .5, v * .5, rz * u * .5)
      normal.push(nx, 0, nz)
      uv.push((u + 1) * .5, (v + 1) * .5)
    }
    index.push(first, first + 1, first + 2, first, first + 2, first + 3)
  }
  geometry.setAttribute('position', new T.Float32BufferAttribute(position, 3))
  geometry.setAttribute('normal', new T.Float32BufferAttribute(normal, 3))
  geometry.setAttribute('uv', new T.Float32BufferAttribute(uv, 2))
  geometry.setIndex(index)
  return geometry
}

const swayGlsl = `
  float canopySwayPhase = canopyWorld.x * .12 + canopyWorld.z * .087;
  float canopySwayAmount = .05 * sin(canopyTime * 1.37 + canopySwayPhase) + .018 * sin(canopyTime * 2.91 - canopySwayPhase * .8);
  canopyWorld += vec3(canopySwayAmount * .9, canopySwayAmount * .2, canopySwayAmount * .5) * clamp(canopyWorld.y * .08, 0.0, 1.0);`

/** Atlas cell slicing and sway, shared by the paint and the shadow depth materials. */
export function leafVertex(time: {value: number}) {
  return (shader: T.WebGLProgramParametersWithUniforms) => {
    shader.uniforms.canopyTime = time
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute float aCell;
      attribute vec3 aCrown;
      uniform float canopyTime;
      varying vec3 vCanopyCrown;`).replace('#include <uv_vertex>', `#include <uv_vertex>
      vMapUv = (uv * .976 + .012 + vec2(mod(aCell, ${ATLAS_COLUMNS}.), floor(aCell / ${ATLAS_COLUMNS}.))) / vec2(${ATLAS_COLUMNS}., ${ATLAS_ROWS}.);`)
      .replace('#include <project_vertex>', `
      vec3 canopyWorld = (instanceMatrix * vec4(transformed, 1.0)).xyz;
      ${swayGlsl}
      vec4 mvPosition = modelViewMatrix * vec4(canopyWorld, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      vCanopyCrown = normalize((viewMatrix * vec4(aCrown, 0.0)).xyz);`)
      .replace('#include <worldpos_vertex>', `#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
      vec4 worldPosition = modelMatrix * vec4(canopyWorld, 1.0);
      #endif`)
  }
}

/** Lambert leaves lit as one crown: crown normal, wrap and light through the leaves. */
export function leafMaterial(atlas: T.Texture, time: {value: number}, key: string) {
  const paint = new T.MeshLambertMaterial({map: atlas, alphaTest: .4, side: T.DoubleSide})
  const vertex = leafVertex(time)
  paint.onBeforeCompile = shader => {
    vertex(shader)
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vCanopyCrown;`).replace('#include <normal_fragment_begin>', `
      {
        // Cards right at the lens or seen edge-on up close smear into giant
        // streaks: dither them out (a crown overhead stays, its nearest sprays go).
        float canopyDistance = length(vViewPosition);
        float canopyEdge = abs(dot(normalize(vNormal), normalize(vViewPosition)));
        float canopyKeep = smoothstep(2.0, 2.7, canopyDistance) *
          mix(smoothstep(.15, .24, canopyEdge), 1.0, smoothstep(6.0, 9.0, canopyDistance));
        if (canopyKeep < fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453)) discard;
      }
      #include <normal_fragment_begin>
      normal = normalize(mix(normal, vCanopyCrown, .8));`)
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
      // Bounce light inside the crown keeps the shaded side green, not black.
      reflectedLight.indirectDiffuse *= 1.25;
      #if NUM_DIR_LIGHTS > 0
      {
        float through = pow(clamp(dot(normalize(vViewPosition), -directionalLights[0].direction), 0.0, 1.0), 4.0);
        float wrap = clamp(dot(normal, directionalLights[0].direction) * .5 + .5, 0.0, 1.0);
        reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * (vec3(.55, .75, .22) * through * .16 + wrap * .07);
        // Sun scattered through the crown, and skylight through the leaves for
        // views from underneath: the canopy overhead reads green, not black.
        vec3 upView = normalize((viewMatrix * vec4(0.0, 1.0, 0.0, 0.0)).xyz);
        float lookUp = smoothstep(.05, .75, dot(normalize(-vViewPosition), upView));
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * (.07 + vec3(.20, .26, .10) * lookUp);
      }
      #endif`)
  }
  paint.customProgramCacheKey = () => key + '-v4'
  return paint
}

export class CardBatch {
  readonly leaves: T.InstancedMesh
  readonly wood: T.InstancedMesh
  private readonly cells: T.InstancedBufferAttribute
  private readonly crowns: T.InstancedBufferAttribute
  readonly time = {value: 0}
  constructor(scene: T.Scene, atlas: T.Texture, bark: T.Texture, readonly leafCap: number, readonly woodCap: number) {
    const geometry = crossedCards()
    this.cells = new T.InstancedBufferAttribute(new Float32Array(leafCap), 1).setUsage(T.DynamicDrawUsage)
    this.crowns = new T.InstancedBufferAttribute(new Float32Array(leafCap * 3), 3).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('aCell', this.cells)
    geometry.setAttribute('aCrown', this.crowns)
    const paint = leafMaterial(atlas, this.time, 'canopy-leaf-cards')
    const depth = new T.MeshDepthMaterial({map: atlas, alphaTest: .4, side: T.DoubleSide, depthPacking: T.RGBADepthPacking})
    depth.onBeforeCompile = leafVertex(this.time)
    depth.customProgramCacheKey = () => 'canopy-leaf-depth'
    this.leaves = new T.InstancedMesh(geometry, paint, leafCap)
    this.leaves.customDepthMaterial = depth
    this.leaves.name = 'Canopy leaf cards'
    // Masked foliage draws after opaque city geometry so walls reject its pixels early.
    this.leaves.renderOrder = 7200
    const woodGeometry = new T.CylinderGeometry(.6, 1, 1, 7, 1, true)
    const woodMaterial = new T.MeshLambertMaterial({map: bark})
    woodMaterial.onBeforeCompile = shader => {
      // Bark wraps around the limb and repeats along it at about its girth.
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        vMapUv = vec2(uv.x * 2.0, uv.y * length(instanceMatrix[1].xyz) / max(.15, length(instanceMatrix[0].xyz) * 6.0));`)
      // Shaded trunks under a closed crown stay grey-brown, not black.
      // The bark map is a mid-dark grey-brown (about .16 linear): scale it so the
      // instance colour is the trunk's real tone.
      shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
        diffuseColor.rgb *= 2.6;`).replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 1.4;`)
    }
    woodMaterial.customProgramCacheKey = () => 'canopy-bark-v2'
    this.wood = new T.InstancedMesh(woodGeometry, woodMaterial, woodCap)
    this.wood.name = 'Canopy branches'
    for (const mesh of [this.leaves, this.wood]) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
      mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(mesh.count * 3), 3).setUsage(T.DynamicDrawUsage)
      mesh.count = 0
      mesh.visible = false
      mesh.frustumCulled = false
      mesh.castShadow = true
      mesh.receiveShadow = true
      scene.add(mesh)
    }
  }
  /** Writes the given tree models and shrub cards; returns the leaf and wood counts. */
  fill(models: readonly CardModel[], shrubs: readonly (readonly LeafCard[])[]) {
    let leaf = 0, wood = 0
    const addLeaf = (card: LeafCard) => {
      if (leaf >= this.leafCap) return
      this.leaves.setMatrixAt(leaf, card.matrix)
      this.leaves.setColorAt(leaf, card.color)
      this.cells.setX(leaf, card.cell)
      this.crowns.setXYZ(leaf++, card.crown.x, card.crown.y, card.crown.z)
    }
    for (const model of models) {
      for (const part of model.wood) {
        if (wood >= this.woodCap) break
        this.wood.setMatrixAt(wood, part.matrix)
        this.wood.setColorAt(wood++, part.color)
      }
      model.leaves.forEach(addLeaf)
    }
    for (const shrub of shrubs) shrub.forEach(addLeaf)
    this.leaves.count = leaf
    this.wood.count = wood
    for (const mesh of [this.leaves, this.wood]) {
      mesh.visible = mesh.count > 0
      mesh.instanceMatrix.clearUpdateRanges()
      mesh.instanceMatrix.addUpdateRange(0, mesh.count * 16)
      mesh.instanceMatrix.needsUpdate = true
      mesh.instanceColor!.clearUpdateRanges()
      mesh.instanceColor!.addUpdateRange(0, mesh.count * 3)
      mesh.instanceColor!.needsUpdate = true
    }
    for (const attribute of [this.cells, this.crowns]) {
      attribute.clearUpdateRanges()
      attribute.addUpdateRange(0, leaf * attribute.itemSize)
      attribute.needsUpdate = true
    }
    return {leaves: leaf, wood}
  }
  hide() { this.leaves.visible = this.wood.visible = false }
  dispose() {
    for (const mesh of [this.leaves, this.wood]) {
      mesh.removeFromParent()
      mesh.geometry.dispose()
      ;(mesh.material as T.Material).dispose()
      mesh.dispose()
    }
    this.leaves.customDepthMaterial?.dispose()
  }
}
