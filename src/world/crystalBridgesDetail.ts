import * as T from 'three'
import {rand, routeDistance, tireRoadDistance} from './mapData'
import {bench, roofBox, tree, type Fabric} from './props'
import {sunState} from '../core/sunState'

type Point = [x: number, y: number, z: number]
type Quad = [Point, Point, Point, Point]
type UV = [u0: number, v0: number, u1: number, v1: number]
type Plan = {x: number; z: number; length: number; width: number; yaw: number}
type Collision = 'solid' | 'walkable'
type Finish = 'roof' | 'standing-seam' | 'glass' | 'roof-rib' | 'cross-glass' | 'omit'

const finishes = {roof: 1, 'standing-seam': 2, glass: 3, 'roof-rib': 4, 'cross-glass': 5, omit: 0} satisfies Record<Finish, number>

// Weathered copper: warm brown standing seam on the river pavilions, a duller
// bronze-brown with a hint of verdigris on the patinated bridge roofs.
const bronze = [0x8a5a3e, 0x7c5039, 0x966648, 0x83563f, 0x74503a]
const patina = [0x6c5a48, 0x75604b, 0x685846, 0x786650]
const concrete = [0xbab9b1, 0xcac7bb, 0xd2cfc5, 0xb5b5ae]
const glass = [0x728b90, 0x879c9c, 0x638188, 0x9caca7, 0x809697]
const slate = 0x4e5555
const mullion = 0x596461
const paving = 0xbdb6a4
const copperTile: UV = [.012, .02, .488, .98]
const stoneTile: UV = [.512, .02, .988, .98]
const clearTile: UV = [.713, .477, .714, .478]
const identity = new T.Matrix4()

export const crystalBridgePavilions = [
  {x: 329, z: -698, length: 143, width: 24, yaw: -.085, eave: 7.3, rise: 4.6, patinated: true},
  {x: 329, z: -753, length: 144, width: 28, yaw: .026, eave: 7.9, rise: 6.7, patinated: true},
  {x: 333, z: -808, length: 116, width: 24, yaw: -.065, eave: 7.55, rise: 5.65, patinated: false},
] as const

const flankGalleries = [
  {x: 251, z: -729, length: 60, width: 41, yaw: -Math.PI / 2, height: 10.3, bend: 13},
  {x: 248, z: -786, length: 54, width: 35, yaw: -Math.PI / 2, height: 8.1, bend: 9},
  {x: 404, z: -760, length: 106, width: 37, yaw: Math.PI / 2, height: 9.8, bend: 6},
  {x: 395, z: -824, length: 43, width: 34, yaw: Math.PI / 2, height: 9.25, bend: 5},
] as const

function place({x,z,yaw}: Plan, u: number, y: number, v: number): Point {
  const c = Math.cos(yaw), s = Math.sin(yaw)
  return [x + u*c + v*s, y, z - u*s + v*c]
}

function volume(f: Fabric, plan: Plan, u: number, y: number, v: number, w: number, h: number, d: number, color: number) {
  const [x, py, z] = place(plan, u, y, v)
  roofBox(f, x, py, z, w, h, d, color, 'paint', plan.yaw)
}

function post(f: Fabric, software: boolean, x: number, y: number, z: number, width: number, height: number, color: number) {
  if (software) f.box(x,y,z,width,height,width,color)
  else f.post(x,y,z,width,height,color)
}

/** A shared roof, façade and site mesh retains the museum's single architecture draw. */
class PavilionSurfaces {
  private readonly positions: number[] = []
  private readonly colors: number[] = []
  private readonly uvs: number[] = []
  private readonly light: number[] = []
  private readonly indices: number[] = []
  private readonly colliders: Record<Collision, number[]> = {solid: [], walkable: []}
  private readonly refined?: {indices: number[]; surfaces: number[]; corners: number[]}

  constructor(software: boolean) {
    if (!software) this.refined = {indices: [], surfaces: [], corners: []}
  }

  quad(points: Quad, color: number, [u0, v0, u1, v1]: UV, glow = 0, collision?: Collision, finish?: Finish, base = true) {
    const first = this.positions.length / 3
    const tint = new T.Color(color)
    for (const p of points) {
      this.positions.push(...p)
      this.colors.push(tint.r, tint.g, tint.b)
      this.light.push(glow)
    }
    this.uvs.push(u0, v0, u0, v1, u1, v1, u1, v0)
    const quad = [first, first+1, first+2, first, first+2, first+3]
    if (base) this.indices.push(...quad)
    if (this.refined) {
      const type = finish ? finishes[finish] : 0
      this.refined.surfaces.push(type, type, type, type)
      this.refined.corners.push(0, 0, 0, 1, 1, 1, 1, 0)
      if (finish !== 'omit') this.refined.indices.push(...quad)
    }
    if (collision) for (const i of quad) {
      this.colliders[collision].push(this.positions[i*3], this.positions[i*3+1], this.positions[i*3+2])
    }
  }

  detail(points: Quad, color: number, uv: UV) {
    if (this.refined) this.quad(points, color, uv, 0, undefined, undefined, false)
  }

  addTo(f: Fabric, software: boolean) {
    const geometry = new T.BufferGeometry()
    geometry.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3))
    geometry.setAttribute('color', new T.Float32BufferAttribute(this.colors, 3))
    geometry.setAttribute('uv', new T.Float32BufferAttribute(this.uvs, 2))
    geometry.setAttribute('pavilionGlow', new T.Float32BufferAttribute(this.light, 1))
    geometry.setIndex(this.indices)
    geometry.computeVertexNormals()
    geometry.computeBoundingSphere()

    for (const kind of ['solid', 'walkable'] as const) {
      const collider = new T.BufferGeometry()
      collider.setAttribute('position', new T.Float32BufferAttribute(this.colliders[kind], 3))
      f.solids?.terrainGeometry(collider, identity, kind === 'walkable')
      collider.dispose()
    }

    // Existing CC0 Charvex materials atlas. The submitted references inform
    // the geometry and palette alone.
    const map = new T.TextureLoader().load(`${import.meta.env.BASE_URL}world-detail/crystal-bridges-materials.webp`)
    map.colorSpace = T.SRGBColorSpace
    const night = {value: 0}
    const material = new T.MeshLambertMaterial({map, vertexColors: true, side: T.DoubleSide})
    material.onBeforeCompile = shader => {
      shader.uniforms.pavilionNight = night
      shader.uniforms.sunDirection = sunState.direction
      shader.uniforms.sunColor = sunState.color
      shader.vertexShader = 'attribute float pavilionGlow;\nvarying float vPavilionGlow;\n' + shader.vertexShader.replace(
        '#include <color_vertex>', '#include <color_vertex>\nvPavilionGlow = pavilionGlow;',
      )
      shader.fragmentShader = 'uniform float pavilionNight;\nuniform vec3 sunDirection, sunColor;\nvarying float vPavilionGlow;\n'
        + shader.fragmentShader.replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        vec3 eye = normalize(vViewPosition);
        vec3 reflected = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
        float fresnel = pow(1.0 - max(0.0, dot(normal, eye)), 4.0);
        float glint = pow(max(dot(reflected, sunDirection), 0.0), 210.0) * smoothstep(-0.02, 0.10, sunDirection.y);
        vec3 sunView = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
        vec3 halfDir = normalize(eye + sunView);
        float lobe = pow(max(dot(normal, halfDir), 0.0), 40.0) * smoothstep(-0.02, 0.10, sunDirection.y);
        totalEmissiveRadiance += sunColor * (glint * 34.0 * fresnel + lobe * 9.0);
        totalEmissiveRadiance += vec3(1.0, 0.56, 0.16) * pavilionNight * vPavilionGlow;`,
      )
    }
    const mesh = new T.Mesh(geometry, material)
    mesh.name = 'Crystal Bridges / roofs, pale stone, glass and paths'
    mesh.receiveShadow = true
    mesh.castShadow = !software
    const sky = f.mat.window as T.MeshLambertMaterial
    mesh.onBeforeRender = () => {night.value = sky.emissiveIntensity / .88}
    f.scene.add(mesh)

    let packed = this.refined
    let refined: ReturnType<typeof refinedPavilions> | undefined
    const setRefined = (enabled: boolean) => {
      if (enabled && !refined && packed) {
        refined = refinedPavilions(geometry, packed, map, night)
        packed = undefined
      }
      const view = enabled ? refined : undefined
      const nextGeometry = view?.geometry ?? geometry
      if (mesh.geometry === nextGeometry) return
      mesh.geometry = nextGeometry
      mesh.material = view?.material ?? material
    }
    return {mesh, setRefined}
  }
}

function refinedPavilions(base: T.BufferGeometry, packed: {indices: number[]; surfaces: number[]; corners: number[]},
  map: T.Texture, night: {value: number}) {
  const geometry = new T.BufferGeometry()
  for (const [name, attribute] of Object.entries(base.attributes)) {
    if (name !== 'normal') geometry.setAttribute(name, attribute)
  }
  geometry.setAttribute('pavilionFinish', new T.Float32BufferAttribute(packed.surfaces, 1))
  geometry.setAttribute('pavilionPanel', new T.Float32BufferAttribute(packed.corners, 2))
  geometry.setIndex(packed.indices)
  geometry.computeVertexNormals()
  geometry.boundingSphere = base.boundingSphere
  const material = new T.MeshLambertMaterial({map, vertexColors: true, side: T.DoubleSide})
  material.onBeforeCompile = shader => {
    shader.uniforms.pavilionNight = night
    shader.uniforms.sunDirection = sunState.direction
    shader.uniforms.sunColor = sunState.color
    shader.vertexShader = /* glsl */ `attribute float pavilionGlow;
    attribute float pavilionFinish;
    attribute vec2 pavilionPanel;
    varying float vPavilionGlow, vPavilionFinish;
    varying vec2 vPavilionPanel;
    ${shader.vertexShader.replace('#include <color_vertex>', `#include <color_vertex>
      vPavilionGlow = pavilionGlow;
      vPavilionFinish = pavilionFinish;
      vPavilionPanel = pavilionPanel;`)}`
    shader.fragmentShader = /* glsl */ `uniform float pavilionNight;
    uniform vec3 sunDirection, sunColor;
    varying float vPavilionGlow, vPavilionFinish;
    varying vec2 vPavilionPanel;

    float pavilionEdge(float distanceToEdge, float width, float pixels) {
      return 1.0 - smoothstep(max(0.0, width - pixels * .5), width + pixels * .5, distanceToEdge);
    }
    ${shader.fragmentShader.replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
      float finish = vPavilionFinish;
      bool roof = finish > .5 && finish < 2.5;
      bool glazing = (finish > 2.5 && finish < 3.5) || finish > 4.5;
      bool thinRib = finish > 3.5 && finish < 4.5;
      vec2 panel = finish > 4.5 ? vPavilionPanel.yx : vPavilionPanel;
      vec2 footprint = max(fwidth(panel), vec2(.0002));
      vec3 eye = normalize(vViewPosition);
      vec3 reflected = inverseTransformDirection(reflect(-eye, normal), viewMatrix);
      float fresnel = pow(1.0 - max(0.0, dot(normal, eye)), 4.0);
      float sky = smoothstep(-.09, .78, reflected.y);
      vec3 skyTint = mix(vec3(.26,.31,.34), vec3(.18,.31,.44), sky);
      skyTint *= mix(1.0, .35, pavilionNight);
      float glow = vPavilionGlow;

      if (roof) {
        // Raised seams run in one direction across all transverse sections.
        // Screen-space coverage keeps the slender strips intact at distance.
        float repeats = finish > 1.5 ? 2.0 : 3.0;
        float phase = fract(panel.x * repeats);
        float line = pavilionEdge(min(phase, 1.0 - phase), .023, footprint.x * repeats);
        float shadow = pavilionEdge(abs(phase - .060), .014, footprint.x * repeats);
        vec3 metal = mix(diffuseColor.rgb, vColor.rgb, finish > 1.5 ? .60 : .28);
        diffuseColor.rgb = metal * (1.0 - shadow * .18) + metal * line * .23;
        totalEmissiveRadiance += skyTint * (.11 + fresnel * .26 + line * .064);
      } else if (glazing) {
        // Recessed silhouettes sit behind the warm room color and cool glass.
        float vertical = pavilionEdge(abs(panel.x - .5), .014, footprint.x);
        float horizontal = pavilionEdge(abs(panel.y - .60), .018, footprint.y);
        float frame = max(vertical, horizontal);
        float shade = smoothstep(.06, .42, panel.y) * (1.0 - .60 * smoothstep(.79, 1.0, panel.y));
        float interior = .44 + .49 * shade;
        vec3 tint = mix(diffuseColor.rgb * interior, skyTint, .27 + fresnel * .38);
        diffuseColor.rgb = mix(tint, vec3(.07, .079, .077), frame * .87);
        float glint = pow(max(dot(reflected, sunDirection), 0.0), 210.0) * smoothstep(-0.02, 0.10, sunDirection.y);
        totalEmissiveRadiance += sunColor * glint * 34.0 * fresnel * (1.0 - frame);
        totalEmissiveRadiance += skyTint * (.12 + .26 * fresnel) * (1.0 - frame);
        glow *= (.55 + shade * .42) * (1.0 - frame * .90);
      } else if (thinRib) {
        diffuseColor.rgb *= .64;
        glow *= .68;
      }
      vec3 sunView = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
      vec3 halfDir = normalize(eye + sunView);
      float finishGlint = pow(max(dot(normal, halfDir), 0.0), 40.0) * smoothstep(-0.02, 0.10, sunDirection.y);
      totalEmissiveRadiance += sunColor * finishGlint * 9.0;
      totalEmissiveRadiance += vec3(1.0, .56, .16) * pavilionNight * glow;
    `)}`
  }
  return {geometry, material}
}

function bridge(f: Fabric, surfaces: PavilionSurfaces, plan: typeof crystalBridgePavilions[number], software: boolean) {
  const {length, width, rise, patinated} = plan
  const palette = patinated ? patina : bronze
  const columns = software ? 20 : 28
  const arches = software ? 7 : 12
  const galleryFloor = 3.15
  const edge = (t: number) => plan.eave + 1.65*t*t
  const depth = (t: number) => width * (.5 - .12*t*t)
  const roof = (t: number, s: number, lift = 0) => place(plan, t*length/2, edge(t) + rise*(1-.49*t*t)*(1-s*s) + lift, s*depth(t))
  const wall = (t: number, fraction: number, side: number, lift = 0) => {
    const inner = width*.373
    return place(plan, t*length/2, T.MathUtils.lerp(galleryFloor+.04, edge(t)-.19, fraction), side*(T.MathUtils.lerp(inner, depth(t), fraction)+lift))
  }

  for (let panel = 0; panel < columns; panel++) {
    const start = 2*panel/columns-1, end = 2*(panel+1)/columns-1
    const joint = start + .13/columns
    for (let arch = 0; arch < arches; arch++) {
      const left = 2*arch/arches-1, right = 2*(arch+1)/arches-1
      const tile: UV = [copperTile[0], .03 + .93*arch/arches, copperTile[2], .03 + .93*(arch+1)/arches]
      surfaces.quad([roof(start,left), roof(start,right), roof(end,right), roof(end,left)], palette[panel%palette.length], tile, 0, 'solid', 'roof')
      surfaces.quad([roof(start,left,.08), roof(start,right,.08), roof(joint,right,.08), roof(joint,left,.08)], 0x9caaa5, clearTile, .73, undefined, 'roof-rib')
    }
    for (const side of [-1, 1]) {
      surfaces.quad([wall(start,0,side), wall(start,1,side), wall(end,1,side), wall(end,0,side)], glass[panel%glass.length], clearTile, .64+(panel%4)*.11, 'solid', 'glass')
      surfaces.quad([wall(start,0,side,.025), wall(start,1,side,.025), wall(joint,1,side,.026), wall(joint,0,side,.025)], mullion, clearTile)
      surfaces.quad([wall(start,.10,side,.033), wall(start,.135,side,.033), wall(end,.135,side,.033), wall(end,.10,side,.033)], 0x515951, clearTile)
      surfaces.quad([wall(start,.83,side,.039), wall(start,.85,side,.039), wall(end,.85,side,.039), wall(end,.83,side,.039)], 0xa7a79b, clearTile)
      const fascia = (t: number, lift: number, outward: number) => place(plan, t*length/2, edge(t)+lift, side*(depth(t)+outward))
      surfaces.detail([fascia(start,-.18,.13), fascia(start,.045,.13), fascia(end,.045,.13), fascia(end,-.18,.13)], 0x77786e, clearTile)
      surfaces.detail([fascia(start,.045,.13), fascia(start,.068,0), fascia(end,.068,0), fascia(end,.045,.13)], 0xa6a59a, clearTile)
    }
  }
  volume(f, plan, 0, 2.83, 0, length+1, .65, width*.79, concrete[2])
  volume(f, plan, 0, 2.47, 0, length+1.1, .19, width*.80, 0x7e847f)
  for (const u of [-.36, -.22, -.08, .08, .22, .36]) {
    for (const side of [-1, 1]) volume(f, plan, u*length, .83, side*width*.255, 1.48, 3.14, 1.60, concrete[1])
  }
  for (const side of [-1, 1]) {
    const inner = side*(length/2-3.3), outer = side*(length/2+5.4)
    const half = width*.444, top = edge(.98)+.15
    const p = (x: number, y: number, z: number) => place(plan, x, y, z)
    const a = p(inner,-.55,-half), b = p(inner,-.55,half), c = p(inner+side*2.3,top,-half), d = p(inner+side*2.3,top,half)
    const e = p(outer,-.55,-half), g = p(outer,-.55,half), h = p(outer,top+.45,-half), j = p(outer,top+.45,half)
    for (const [points, color] of [
      [[a,c,d,b], concrete[0]], [[c,h,j,d], concrete[2]], [[a,e,h,c], concrete[1]],
      [[b,d,j,g], concrete[3]], [[e,g,j,h], concrete[1]],
    ] as [Quad, number][]) surfaces.quad(points, color, stoneTile, 0, 'solid')
    for (const v of [-half-.025, half+.025]) for (const y of [2.65, 4.85, 7.32]) {
      const start = inner+side*(y+.55)*2.3/(top+.55)
      volume(f, plan, (start+outer)/2, y, v, Math.abs(outer-start), .075, .095, concrete[3])
    }
  }
}

function sideGallery(surfaces: PavilionSurfaces, plan: typeof flankGalleries[number], software: boolean) {
  const panels = Math.round(plan.length/(software ? 4.8 : 3.05))
  const section = (t: number, q: number, y: number) => {
    const edge = plan.width*.48
    const v = T.MathUtils.lerp(-edge + plan.bend*t*t, edge - .26*plan.bend*t*t, q)
    return place(plan, t*plan.length/2, y, v)
  }
  const roof = (t: number, q: number) => section(t, q, plan.height + (1-t*t)*2.4*(1-1.31*(q-.56)**2))
  for (let i = 0; i < panels; i++) {
    const a = 2*i/panels-1, b = 2*(i+1)/panels-1, seam = a+.15/panels
    for (let j = 0; j < 4; j++) {
      const left = j/4, right = (j+1)/4
      const ridge = (t: number, q: number): Point => {
        const [x,y,z] = roof(t,q)
        return [x,y+.065,z]
      }
      surfaces.quad([roof(a,left),roof(a,right),roof(b,right),roof(b,left)], patina[(i+j%2)%patina.length], copperTile, 0, 'solid', 'standing-seam')
      surfaces.quad([ridge(a,left),ridge(a,right),ridge(seam,right),ridge(seam,left)], 0xb4b7ab, clearTile, 0, undefined, 'omit')
    }
    for (const side of [0, 1]) {
      const face = (y: number): Quad => [section(a,side,y), section(b,side,y), roof(b,side), roof(a,side)]
      surfaces.quad(face(-2.0), concrete[(i+side)%concrete.length], stoneTile, 0, 'solid')
      const roofTrim = (t: number, y: number) => section(t, side === 0 ? -.004 : 1.004, roof(t,side)[1] + y)
      surfaces.detail([roofTrim(a,-.28),roofTrim(b,-.28),roofTrim(b,.08),roofTrim(a,.08)], 0x777d76, clearTile)
      for (const y of [1.45, 4.05, 7.25]) {
        const offset = side === 0 ? -.006 : 1.006
        surfaces.quad([section(a,offset,y),section(b,offset,y),section(b,offset,y+.115),section(a,offset,y+.115)], 0x858983, clearTile)
      }
      if (side === 0 && i%5 !== 0) {
        const start = T.MathUtils.lerp(a,b,.09), end = T.MathUtils.lerp(a,b,.91), q = -.007
        const low = i%4===0 ? 5.05 : 2.55, high = i%4===0 ? 7.05 : 6.32
        surfaces.quad([section(start,q,low),section(end,q,low),section(end,q,high),section(start,q,high)], glass[(i+3)%glass.length], clearTile, .58+(i%3)*.10, undefined, 'cross-glass')
      }
    }
  }
  for (const end of [-1, 1]) {
    surfaces.quad([section(end,0,-2),section(end,1,-2),roof(end,1),roof(end,0)], concrete[0], stoneTile, 0, 'solid')
  }
}

function limestoneWing(f: Fabric, surfaces: PavilionSurfaces, plan: Plan, height: number, frontSide: number) {
  volume(f, plan, 0, (height-2.35)/2, 0, plan.length, height+2.35, plan.width, concrete[1])
  volume(f, plan, 0, height+.14, 0, plan.length+.19, .32, plan.width+.19, concrete[2])
  volume(f, plan, 0, height+.31, 0, plan.length-1.2, .105, plan.width-1.1, 0x8d928e)
  const span = plan.length/2, x = frontSide*(plan.width/2+.014)
  for (const y of [1.3, 3.75, 6.2, 8.65, 10.8]) if (y < height-.42) {
    surfaces.quad([place(plan,-span,y,x),place(plan,span,y,x),place(plan,span,y+.13,x),place(plan,-span,y+.13,x)], 0x8b8f8a, clearTile)
  }
  const bays = Math.round(plan.length/4.6)
  for (let i = 1; i < bays-1; i++) for (const y of [2.05, 5.45, 9.25]) if (y < height-2.2) {
    const width = plan.length/bays, start = (i-bays/2)*width, end = start+width*.68
    surfaces.quad([place(plan,start,y,x),place(plan,end,y,x),place(plan,end,y+2.35,x),place(plan,start,y+2.35,x)], glass[i%glass.length], clearTile, .58, undefined, 'cross-glass')
  }
  for (const x of [-plan.length*.31, plan.length*.16]) {
    volume(f, plan, x, height+.56, -.16*plan.width, 3.7, .46, 2.35, 0x999d95)
  }
}

function arrivalGallery(f: Fabric, surfaces: PavilionSurfaces) {
  // Main and lobby doors at 429/-651 and 398/-650.6 retain their thresholds.
  limestoneWing(f, surfaces, {x: 429, z: -671.25, length: 38, width: 32.1, yaw: 0}, 6.15, 1)
  const plan: Plan = {x: 429, z: -670, length: 38, width: 34, yaw: 0}
  const p = (u: number, y: number, inset = 0) => place(plan,u,y,17.05-1.75*(u/19)**2+inset)
  const bays = 10
  for (let i = 0; i < bays; i++) {
    const a = (i-5)*3.8, b = (i-4)*3.8
    surfaces.quad([p(a,1.04),p(b,1.04),p(b,5.67),p(a,5.67)], glass[i%glass.length], clearTile, .94, undefined, 'cross-glass')
    const front = (u: number, y: number) => p(u,y,.18)
    surfaces.quad([front(a,2.6),front(b,2.6),front(b,2.70),front(a,2.70)], mullion, clearTile)
    surfaces.quad([front(a,4.70),front(b,4.70),front(b,4.92),front(a,4.92)], concrete[2], stoneTile)
    if (i!==5) {
      const [x,,z] = p(a,0,.26)
      f.box(x,2.88,z,.47,5.57,.52,concrete[1])
    }
  }
  f.box(429,5.78,-652.80,11.9,.68,.35,concrete[2])
  f.plaque(429,5.78,-652.612,11.7,.46,0,'CRYSTAL BRIDGES','#d0ccbf','#2d4648',false)
  f.plaque(429,3.20,-652.78,4.5,.29,0,'GALLERY 02  /  THE WATERLINE','#536662','#eee3cf',false)
  limestoneWing(f, surfaces, {x: 427, z: -695, length: 33, width: 21, yaw: 0}, 9.85, -1)
  limestoneWing(f, surfaces, {x: 236, z: -815, length: 27, width: 42, yaw: .19}, 12.65, 1)
  limestoneWing(f, surfaces, {x: 277, z: -838, length: 46, width: 19, yaw: -.19}, 7.25, 1)
}

function ribbon(surfaces: PavilionSurfaces, points: readonly Point[], width: number, color: number, collision?: Collision) {
  const edges = points.map(([x,y,z], i) => {
    const a = points[Math.max(0,i-1)], b = points[Math.min(points.length-1,i+1)]
    const length = Math.hypot(b[0]-a[0],b[2]-a[2])
    const nx = (b[2]-a[2])*width/(2*length), nz = (a[0]-b[0])*width/(2*length)
    return [[x-nx,y,z-nz],[x+nx,y,z+nz]] as [Point,Point]
  })
  for (let i = 1; i < edges.length; i++) {
    const a = edges[i-1], b = edges[i]
    surfaces.quad([a[1],a[0],b[0],b[1]], color, stoneTile, 0, collision)
  }
  return edges
}

function terrace(surfaces: PavilionSurfaces, centerX: number, centerZ: number, rx: number, rz: number, height: number) {
  const steps = 20, incline = .41
  const ring = (i: number, reach: number, y: number): Point => {
    const a = i*Math.PI*2/steps
    return [centerX+Math.cos(a)*rx*reach,y,centerZ+Math.sin(a)*rz*reach]
  }
  for (let i = 0; i < steps; i++) {
    surfaces.quad([[centerX,height,centerZ],[centerX,height,centerZ],ring(i+1,1,height),ring(i,1,height)], paving, stoneTile, 0, 'walkable')
    surfaces.quad([ring(i,1+incline,-2.1),ring(i,1,height),ring(i+1,1,height),ring(i+1,1+incline,-2.1)], concrete[i%concrete.length], stoneTile, 0, 'solid')
    surfaces.quad([ring(i,1.028,height-.15),ring(i,1,height+.07),ring(i+1,1,height+.07),ring(i+1,1.028,height-.15)], concrete[2], stoneTile)
  }
}

function pathsAndCanopy(f: Fabric, surfaces: PavilionSurfaces, software: boolean) {
  const boardwalk: Point[] = [
    [232,.25,-662], [255,.38,-668], [277,.52,-676], [303,.76,-684], [319,.78,-682],
    [344,.60,-673], [367,.41,-664], [385,.22,-650], [398,.104,-646],
  ]
  const rails = ribbon(surfaces,boardwalk,3.7,0x9a7a56,'walkable')
  for (let i = 2; i < 7; i++) for (const [side, edge] of rails[i].entries()) {
    const [x,y,z] = edge
    const [nx,ny,nz] = rails[i+1][side]
    post(f,software,x,y+.52,z,.205,1.09,0x84543e)
    f.bar(x,y+1.07,z,nx,ny+1.07,nz,.085,0x84543e,'paint','box',.13)
    f.bar(x,y+.11,z,nx,ny+.11,nz,.18,0x654d40)
    f.bar(x,y+.22,z,nx,ny+.93,nz,.086,0x966247)
    const offsetX = .14 * (nx-x) / Math.hypot(nx-x,nz-z), offsetZ = .14 * (nz-z) / Math.hypot(nx-x,nz-z)
    surfaces.quad([
      [x-offsetX,y+.4,z-offsetZ], [x-offsetX,y+.54,z-offsetZ],
      [x+offsetX,y+.54,z+offsetZ], [x+offsetX,y+.4,z+offsetZ],
    ],0xd4bb85,clearTile,.36)
  }
  ribbon(surfaces, [[206,.11,-649],[229,.20,-658],[252,.31,-657],[278,.34,-665]],4.15,paving,'walkable')
  ribbon(surfaces, [[395,.36,-673],[388,.77,-696],[389,1.05,-721],[399,1.20,-750],[398,1.23,-790],[382,.94,-825]],4.45,paving,'walkable')
  ribbon(surfaces, [[189,.106,-675],[184,.18,-701],[180,.33,-754],[187,.34,-802],[215,.22,-836]],3.05,0xb4ad99,'walkable')
  terrace(surfaces, 282, -727, 14.7, 11.1, .73)
  terrace(surfaces, 375, -723, 16.7, 10.8, .85)
  terrace(surfaces, 362, -680, 17.8, 10.7, .63)

  // Ribbed fan canopy over the forecourt between the south pavilion and gallery.
  const center = [378, -688] as const, steps = 15
  const canopy = (i: number, radius: number, lift = 0): Point => {
    const a = .22+i*2.55/steps
    return [center[0]+Math.cos(a)*radius,5.10+1.32*Math.sin(radius*.18)+.038*radius+lift,center[1]-Math.sin(a)*radius]
  }
  for (let i = 0; i < steps; i++) {
    for (const radius of [4, 8, 12, 16]) {
      const r = radius+4
      surfaces.quad([canopy(i,radius),canopy(i,r),canopy(i+1,r),canopy(i+1,radius)], patina[i%patina.length], copperTile, 0, 'solid', 'roof')
      surfaces.quad([canopy(i,radius,.06),canopy(i,r,.06),canopy(i+.06,r,.06),canopy(i+.06,radius,.06)], concrete[2], clearTile, 0, undefined, 'roof-rib')
    }
    if (i%3===0) {
      const [x,y,z] = canopy(i,16)
      post(f,software,x,(y+.52)/2,z,.27,y-.53,concrete[1])
    }
  }
}

function arrivalCourt(f: Fabric, software: boolean) {
  const darkRoad = 0x6d706c
  const driveClearance = (x: number, z: number) => Math.min(tireRoadDistance(x,z), routeDistance(x,z) - 2.4)
  f.box(485,.036,-608.5,63,.13,22,darkRoad,'road')
  const curve: readonly [number, number][] = [[438,-635], [446,-630], [458,-630], [468,-635], [475,-640],
    [485,-639], [491,-632], [491,-623], [479,-617], [463,-616], [451,-618]]
  for (let i = 1; i < curve.length; i++) {
    const [x,z] = curve[i-1], [q,r] = curve[i], dx = q-x, dz = r-z
    const length = Math.hypot(dx,dz), yaw = Math.atan2(dx,dz)
    f.box((x+q)/2,.058,(z+r)/2,6.6,.09,length+.9,darkRoad,'road',yaw)
    const curbX = (x+q)/2+dz/length*3.55, curbZ = (z+r)/2-dx/length*3.55
    if (driveClearance(curbX,curbZ) > length/2 + .5) {
      f.box(curbX,.146,curbZ,.76,.08,length+.35,paving,'paving',yaw)
    }
  }
  f.box(469,.033,-628,22,.12,8,0x798a66,'turf')
  for (const x of [459, 470, 480]) {
    if (driveClearance(x,-627) > 1) tree(f,x,-627,5.2,1.94,0x597647,(x%19)/19,software ? .095 : 0)
  }
  for (const x of [454, 479, 505]) {
    post(f,software,x,2.26,-597,.17,4.5,slate)
    f.shape('ball',x,4.54,-597,.45,.17,.26,0xffdfa0,'lamp')
  }
  for (const [x,z] of [[449,-661],[464,-629],[475,-627]]) {
    if (driveClearance(x,z) > 1.3) bench(f,x,z,Math.PI*.5)
  }
  const paint = 0xe7e0cd
  for (const z of [-616, -601]) {
    for (let i = 0; i < 22; i++) f.box(457+i*2.6,.107,z,.10,.014,5.0,paint)
  }
  for (let i=0; i<6; i++) f.box(445+i*.56,.114,-632,.31,.013,3.25,paint)
  const colors = [0xeeeae0,0x57696c,0x817263,0x535857,0x934e3c]
  const random = rand(2759)
  const parked = [[0,-616],[3,-616],[7,-616],[11,-616],[16,-616],[2,-601],[5,-601],[12,-601],[17,-601],[19,-601]]
  for (const [i,z] of parked) {
    const x = 458.28+i*2.6
    // Keep solid vehicles outside the gallery's existing service and mission route.
    const color = colors[Math.floor(random()*colors.length)], height = .62+.17*random()
    if (driveClearance(x,z) < 3) continue
    f.box(x,.52,z,1.81,.62,4.29,color)
    f.box(x,1.0,z-.20,1.54,height,2.67,0x627175)
    f.box(x,1.32+(height-.62)*.5,z-.25,1.44,.085,1.81,color)
    f.box(x,.54,z+2.147,1.59,.11,.095,0xb5bab0)
    f.box(x,.51,z-2.172,1.62,.10,.09,0x864c3c)
  }
}

export function buildCrystalBridgesDetail(f: Fabric, software: boolean) {
  const surfaces = new PavilionSurfaces(software)
  for (const pavilion of crystalBridgePavilions) bridge(f,surfaces,pavilion,software)
  for (const gallery of flankGalleries) sideGallery(surfaces,gallery,software)
  arrivalGallery(f,surfaces)
  pathsAndCanopy(f,surfaces,software)
  arrivalCourt(f,software)
  const {mesh,setRefined} = surfaces.addTo(f,software)
  const obstacles = crystalBridgePavilions.map(({x,z,length,width,yaw}) => ({
    x, z, w: Math.abs(length*Math.cos(yaw))+Math.abs(width*Math.sin(yaw)), d: Math.abs(length*Math.sin(yaw))+Math.abs(width*Math.cos(yaw)),
  }))
  return {obstacles,mesh,setRefined}
}
