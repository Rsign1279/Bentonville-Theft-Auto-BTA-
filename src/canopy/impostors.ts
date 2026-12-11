// Round three, Package A: far trees as one instanced draw of billboards. The
// atlas is baked at start-up from the game's own card-tree models (one cell
// per form and variant, side view, albedo with the crown's self-shading), so a
// tree keeps its silhouette and colour when it hands over from cards. The
// billboard turns to the camera about its trunk and leans back for views from
// above; its normal is a rounded crown normal for sun and shade.
import * as T from 'three'
import {buildCardModel, type CanopyTree} from './cardModels'
import {crossedCards, leafVertex} from './cardBatch'
import {FAR_FOG} from './scenery'
import {ATLAS_COLUMNS, ATLAS_ROWS, ATLAS_MEAN, canopyForms} from './leafAtlas'

/** Where a baked tree sits in its cell, for a 10 m tall model of the form's typical crown. */
type CellFrame = {width: number; height: number; below: number; spread: number}
export const IMPOSTOR_CELLS = ATLAS_COLUMNS * ATLAS_ROWS
const BAKE_HEIGHT = 10
const bakeSpread: Record<string, number> = {oak: 4.2, maple: 3.4, pine: 2.6, dogwood: 4.4}

export class ImpostorAtlas {
  readonly target: T.WebGLRenderTarget
  readonly frames: CellFrame[] = []
  constructor(readonly cell: number) {
    this.target = new T.WebGLRenderTarget(cell * ATLAS_COLUMNS, cell * 2 * ATLAS_ROWS, {
      type: T.UnsignedByteType, colorSpace: T.SRGBColorSpace, generateMipmaps: true,
      minFilter: T.LinearMipmapLinearFilter, magFilter: T.LinearFilter, depthBuffer: true, anisotropy: 4,
    })
    this.target.texture.name = 'Canopy impostor atlas'
  }
  /** Renders every form and variant into its cell (each cell is cell x 2*cell, tall). */
  bake(renderer: T.WebGLRenderer, leafAtlas: T.Texture, bark: T.Texture) {
    const scene = new T.Scene()
    const time = {value: 0}
    const leafVertexShader = leafVertex(time)
    const leaf = new T.ShaderMaterial({
      uniforms: {map: {value: leafAtlas}},
      vertexShader: `
        #include <common>
        varying vec2 vMapUv;
        varying vec3 vTint;
        #include <uv_pars_vertex>
        void main() {
          vec3 transformed = position;
          vTint = instanceColor;
          #include <uv_vertex>
          #include <project_vertex>
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying vec2 vMapUv;
        varying vec3 vTint;
        void main() {
          vec4 texel = texture2D(map, vMapUv);
          if (texel.a < .4) discard;
          gl_FragColor = vec4(texel.rgb * vTint, 1.0);
        }`,
      side: T.DoubleSide,
    })
    // Reuse the in-game cell slicing (and its no-op sway at time 0).
    leaf.onBeforeCompile = leafVertexShader
    leaf.customProgramCacheKey = () => 'canopy-impostor-bake-leaf'
    const wood = new T.ShaderMaterial({
      uniforms: {map: {value: bark}},
      vertexShader: `
        varying vec2 vUv;
        varying vec3 vTint;
        void main() {
          vUv = uv * vec2(2.0, 4.0);
          vTint = instanceColor;
          gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: `
        uniform sampler2D map;
        varying vec2 vUv;
        varying vec3 vTint;
        void main() { gl_FragColor = vec4(texture2D(map, vUv).rgb * vTint * .8, 1.0); }`,
    })
    const camera = new T.OrthographicCamera(-1, 1, 1, -1, -100, 100)
    camera.position.set(0, 0, 50)
    camera.lookAt(0, 0, 0)
    const previousTarget = renderer.getRenderTarget()
    const previousColor = renderer.getClearColor(new T.Color()), previousAlpha = renderer.getClearAlpha()
    const previousAutoClear = renderer.autoClear
    renderer.autoClear = false
    const clear = ATLAS_MEAN.clone().multiplyScalar(.6)
    canopyForms.forEach((form, column) => {
      for (let row = 0; row < ATLAS_ROWS; row++) {
        const tree: CanopyTree = {x: 0, y: 0, z: 0, height: BAKE_HEIGHT, spread: bakeSpread[form] * (row && form === 'pine' ? .8 : 1),
          form, variant: row as 0 | 1, tint: new T.Color(1, 1, 1), bark: form === 'pine' ? 0x6b5444 : 0x6f5d4c, seed: .31 + column * .17 + row * .29}
        const model = buildCardModel(tree)
        const geometry = crossedCards()
        const cells = new Float32Array(model.leaves.length), crowns = new Float32Array(model.leaves.length * 3)
        const leaves = new T.InstancedMesh(geometry, leaf, model.leaves.length)
        model.leaves.forEach((card, i) => {
          leaves.setMatrixAt(i, card.matrix)
          leaves.setColorAt(i, card.color)
          cells[i] = card.cell
        })
        geometry.setAttribute('aCell', new T.InstancedBufferAttribute(cells, 1))
        geometry.setAttribute('aCrown', new T.InstancedBufferAttribute(crowns, 3))
        const trunks = new T.InstancedMesh(new T.CylinderGeometry(.6, 1, 1, 7, 1, true), wood, model.wood.length)
        model.wood.forEach((part, i) => {
          trunks.setMatrixAt(i, part.matrix)
          trunks.setColorAt(i, part.color)
        })
        for (const mesh of [leaves, trunks]) mesh.frustumCulled = false
        scene.add(leaves, trunks)
        // Frame: the widest leaf reach either side, the ground just below the trunk foot.
        let half = 0, top = 0
        const p = new T.Vector3(), s = new T.Vector3(), q = new T.Quaternion()
        for (const card of model.leaves) {
          card.matrix.decompose(p, q, s)
          half = Math.max(half, Math.hypot(p.x, p.z) + s.x * .55)
          top = Math.max(top, p.y + s.y * .55)
        }
        const below = .35, height = top + below, width = half * 2
        // The cell is twice as tall as wide: fit the taller of height and width/2.
        const span = Math.max(height, width * 2)
        camera.left = -span / 4; camera.right = span / 4
        camera.bottom = -below; camera.top = span - below
        camera.updateProjectionMatrix()
        this.frames[row * ATLAS_COLUMNS + column] = {width: span / 2, height: span, below, spread: tree.spread}
        const x = column * this.cell, y = (ATLAS_ROWS - 1 - row) * this.cell * 2
        this.target.viewport.set(x, y, this.cell, this.cell * 2)
        this.target.scissor.set(x, y, this.cell, this.cell * 2)
        this.target.scissorTest = true
        renderer.setRenderTarget(this.target)
        renderer.setClearColor(clear, 0)
        renderer.clear(true, true, false)
        renderer.render(scene, camera)
        scene.remove(leaves, trunks)
        leaves.dispose(); trunks.dispose()
        geometry.dispose(); trunks.geometry.dispose()
      }
    })
    this.target.scissorTest = false
    this.target.viewport.set(0, 0, this.target.width, this.target.height)
    renderer.setRenderTarget(previousTarget)
    renderer.setClearColor(previousColor, previousAlpha)
    renderer.autoClear = previousAutoClear
    leaf.dispose(); wood.dispose()
  }
  dispose() { this.target.dispose() }
}

export type ImpostorSite = {x: number; y: number; z: number; height: number; spread: number; cell: number; flip: boolean; tint: T.Color}

export class ImpostorBatch {
  readonly mesh: T.InstancedMesh
  private readonly cells: T.InstancedBufferAttribute
  private cap: number
  constructor(private readonly scene: T.Scene, private readonly atlas: ImpostorAtlas, cap = 2048, private readonly far = false) {
    this.cap = cap
    const geometry = new T.PlaneGeometry(1, 1).translate(0, .5, 0)
    this.cells = new T.InstancedBufferAttribute(new Float32Array(cap), 1).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('aCell', this.cells)
    const material = new T.MeshLambertMaterial({map: atlas.target.texture, alphaTest: .45, side: T.DoubleSide})
    material.onBeforeCompile = shader => {
      shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
        attribute float aCell;
        vec3 impostorRight; vec3 impostorUp; vec3 impostorFacing;
        void impostorFrame(vec3 base) {
          vec3 toCamera = cameraPosition - base;
          vec3 flatDir = normalize(vec3(toCamera.x, 0.0, toCamera.z) + vec3(1e-4, 0.0, 0.0));
          impostorFacing = normalize(toCamera);
          impostorRight = normalize(cross(vec3(0.0, 1.0, 0.0), flatDir));
          // Lean back toward a camera above the tree (aerial views keep a full crown).
          impostorUp = normalize(mix(vec3(0.0, 1.0, 0.0), cross(impostorFacing, impostorRight), .55));
        }`).replace('#include <uv_vertex>', `#include <uv_vertex>
        float impostorCell = mod(aCell, ${ATLAS_COLUMNS * ATLAS_ROWS}.);
        float impostorFlip = aCell >= ${ATLAS_COLUMNS * ATLAS_ROWS}. ? -1.0 : 1.0;
        vec2 impostorUv = vec2(impostorFlip > 0.0 ? uv.x : 1.0 - uv.x, uv.y);
        vMapUv = (impostorUv * vec2(.992, .996) + vec2(.004, .002) + vec2(mod(impostorCell, ${ATLAS_COLUMNS}.), ${ATLAS_ROWS - 1}. - floor(impostorCell / ${ATLAS_COLUMNS}.))) / vec2(${ATLAS_COLUMNS}., ${ATLAS_ROWS}.);`)
        .replace('#include <defaultnormal_vertex>', `
        vec3 impostorBase = instanceMatrix[3].xyz;
        impostorFrame(impostorBase);
        // A rounded crown normal: out at the sides, up at the top, toward the viewer in the middle.
        vec3 impostorNormal = normalize(impostorRight * (uv.x * 2.0 - 1.0) * .8 + vec3(0.0, 1.0, 0.0) * (uv.y * 1.1 - .2) + impostorFacing * .75);
        vec3 transformedNormal = normalize((viewMatrix * vec4(impostorNormal, 0.0)).xyz);`)
        .replace('#include <project_vertex>', `
        vec2 impostorSize = vec2(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz));
        vec3 impostorWorld = impostorBase + impostorRight * position.x * impostorSize.x + impostorUp * position.y * impostorSize.y;
        vec4 mvPosition = viewMatrix * vec4(impostorWorld, 1.0);
        gl_Position = projectionMatrix * mvPosition;`)
        .replace('#include <worldpos_vertex>', `#if defined(USE_ENVMAP) || defined(DISTANCE) || defined(USE_SHADOWMAP) || defined(USE_TRANSMISSION) || NUM_SPOT_LIGHT_COORDS > 0
        vec4 worldPosition = vec4(impostorWorld, 1.0);
        #endif`)
      shader.fragmentShader = shader.fragmentShader.replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        reflectedLight.indirectDiffuse *= 1.25;
        // Sun scattered through the crown, matching the card trees it hands over from.
        #if NUM_DIR_LIGHTS > 0
        reflectedLight.indirectDiffuse += diffuseColor.rgb * directionalLights[0].color * .1;
        #endif`)
      if (far) shader.fragmentShader = shader.fragmentShader.replace('#include <fog_fragment>', FAR_FOG)
    }
    material.customProgramCacheKey = () => far ? 'canopy-impostor-far-v2' : 'canopy-impostor-v2'
    this.mesh = new T.InstancedMesh(geometry, material, cap)
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.mesh.instanceColor = new T.InstancedBufferAttribute(new Float32Array(cap * 3), 3).setUsage(T.DynamicDrawUsage)
    this.mesh.name = 'Canopy impostors'
    this.mesh.count = 0
    this.mesh.frustumCulled = false
    this.mesh.visible = false
    this.mesh.renderOrder = 7100
    scene.add(this.mesh)
  }
  private readonly matrix = new T.Matrix4()
  fill(sites: readonly ImpostorSite[]) {
    if (sites.length > this.cap) {
      // Grow: a new mesh with room for the larger forest view.
      const next = new ImpostorBatch(this.scene, this.atlas, 2 ** Math.ceil(Math.log2(sites.length * 1.1)), this.far)
      this.dispose()
      Object.assign(this, {mesh: next.mesh, cells: next.cells, cap: next.cap})
    }
    let n = 0
    for (const site of sites) {
      const frame = this.atlas.frames[site.cell]
      if (!frame) continue
      const k = site.height / BAKE_HEIGHT
      const width = frame.width * k * Math.min(1.5, Math.max(.65, site.spread / (frame.spread * k)))
      this.matrix.makeScale(width, frame.height * k, 1).setPosition(site.x, site.y - frame.below * k, site.z)
      this.mesh.setMatrixAt(n, this.matrix)
      this.mesh.setColorAt(n, site.tint)
      this.cells.setX(n++, site.cell + (site.flip ? IMPOSTOR_CELLS : 0))
    }
    this.mesh.count = n
    this.mesh.visible = n > 0
    this.mesh.instanceMatrix.clearUpdateRanges()
    this.mesh.instanceMatrix.addUpdateRange(0, n * 16)
    this.mesh.instanceMatrix.needsUpdate = true
    this.mesh.instanceColor!.clearUpdateRanges()
    this.mesh.instanceColor!.addUpdateRange(0, n * 3)
    this.mesh.instanceColor!.needsUpdate = true
    this.cells.clearUpdateRanges()
    this.cells.addUpdateRange(0, n)
    this.cells.needsUpdate = true
    return n
  }
  dispose() {
    this.mesh.removeFromParent()
    this.mesh.geometry.dispose()
    ;(this.mesh.material as T.Material).dispose()
    this.mesh.dispose()
  }
}
