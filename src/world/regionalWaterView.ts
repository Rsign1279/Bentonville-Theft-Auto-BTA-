import * as T from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { clamp } from '../core/time'
import { lakeBottom, lakeWave, northLake, northLakeLaunch, type RegionalWater } from '../systems/regionalWater'

const TAU = Math.PI * 2
const radials = 64
const visibleRadius = 570
const marineRange = 59
const launchZ = northLakeLaunch.z
const launchX = northLakeLaunch.x
const waterline = northLake.surface

export function northLakeVisible(x: number, z: number) {
  return (x - northLake.x) ** 2 + (z - northLake.z) ** 2 < visibleRadius ** 2
}

export function lakeTerrainGeometry() {
  const hole = new T.Path()
  const centerY = -northLake.z
  for (let i = 0; i < radials; i++) {
    const a = TAU * i / radials
    const x = northLake.x + Math.cos(a) * northLake.radiusX
    const y = centerY - Math.sin(a) * northLake.radiusZ
    if (i === 0) hole.moveTo(x, y)
    else hole.lineTo(x, y)
  }
  hole.closePath()
  // Split the lake ground into four panels for depth precision while keeping the
  // complete shoreline within the indexed terrain budget.
  const edge = 4700, span = edge
  const tiles: T.ShapeGeometry[] = []
  for (let y = -edge; y < edge; y += span) for (let x = -edge; x < edge; x += span) {
    const shape = new T.Shape()
    shape.moveTo(x, y)
    shape.lineTo(x + span, y)
    shape.lineTo(x + span, y + span)
    shape.lineTo(x, y + span)
    shape.closePath()
    if (northLake.x >= x && northLake.x < x + span && centerY >= y && centerY < y + span) shape.holes.push(hole)
    tiles.push(new T.ShapeGeometry(shape))
  }
  const geometry = mergeGeometries(tiles)!
  for (const tile of tiles) tile.dispose()
  return geometry
}

function lakeDisc(floor: boolean, rings: number) {
  const positions = [0, floor ? lakeBottom(northLake.x, northLake.z) : waterline, 0]
  const indices: number[] = []
  const count = floor ? rings + 1 : rings
  for (let ring = 1; ring <= count; ring++) {
    // The sandy rim dips under the surrounding terrain so there is no sky seam.
    const rim = ring > rings
    const radius = rim ? 1.008 : ring / rings
    for (let i = 0; i < radials; i++) {
      const angle = TAU * i / radials
      const x = radius * northLake.radiusX * Math.cos(angle)
      const z = radius * northLake.radiusZ * Math.sin(angle)
      positions.push(x, floor ? rim ? -.16 : lakeBottom(x + northLake.x, z + northLake.z) : waterline, z)
      const start = 1 + (ring - 1) * radials
      const current = start + i
      const next = start + (i + 1) % radials
      if (ring === 1) indices.push(0, next, current)
      else indices.push(current, next - radials, next, current, current - radials, next - radials)
    }
  }
  const geometry = new T.BufferGeometry()
  geometry.setAttribute('position', new T.Float32BufferAttribute(positions, 3))
  geometry.setIndex(indices)
  geometry.computeBoundingSphere()
  if (!floor && geometry.boundingSphere) geometry.boundingSphere.radius += .12
  return geometry
}

const lakeCoords = `
  varying vec3 world;
  varying vec2 lake;
  uniform float time;
  uniform float daylight;
  uniform float wet;
  uniform float detail;
  const vec2 waveA = vec2(.29,.19);
  const vec2 waveB = vec2(-.22,.48);
  float edgeWave() { return clamp((1.0-length(lake))*16.0,0.0,1.0); }
  float phaseA() { return dot(world.xz,waveA)+time*1.55; }
  float phaseB() { return dot(world.xz,waveB)-time*1.25; }`

const softwareBed = `
        float edge=smoothstep(.79,1.0,radius);
        vec3 mud=mix(vec3(.072,.117,.095),vec3(.39,.327,.201),edge);
        float sunlight=.12;
        if (cameraPosition.y<.19) {
          float wave=.5+.5*sin(dot(world.xz,vec2(.78,.51))+time*2.1);
          float wave2=wave*wave;
          sunlight=wave2*wave2;
        }
        float light=.19+daylight*(.57+.25*edge+.25*sunlight)*mix(.92,.65,wet);
        gl_FragColor=vec4(mud*light*(.9+.2*bedMottle),1.0);`

const softwareSurface = `
        float depth=1.0-smoothstep(.79,1.0,radius);
        vec3 incoming=normalize(cameraPosition-world);
        float ripple=cos(phaseA());
        float waveEdge=clamp((1.0-radius)*16.0,0.0,1.0);
        float incidence=abs(incoming.y-.083*waveEdge*ripple*dot(waveA,incoming.xz));
        float g=1.0-min(incidence,1.0);
        float g2=g*g;
        float grazing=g2*g2*g;
        vec3 reflection=mix(vec3(.026,.068,.113),vec3(.32,.47,.55),daylight);
        vec3 turquoise=mix(vec3(.09,.28,.21),vec3(.016,.086,.104),depth);
        vec3 color=mix(turquoise*(.2+.81*daylight),reflection,grazing*.77);
        float glint=clamp((dot(incoming,vec3(.719,.446,-.533))+.006*ripple-.91)*11.11,0.0,1.0);
        color+=glint*glint*glint*daylight*(1.0-.65*wet)*vec3(.49,.38,.20);
        float foam=smoothstep(.978,.999,radius)*(.62+.38*ripple);
        color=mix(color,vec3(.39,.51,.41)*(.26+.74*daylight),foam*.45);
        float alpha=clamp(mix(.13,.88,depth)+grazing*.48+foam*.15,0.0,.99);
        if (cameraPosition.y<.19) {
          color=mix(vec3(.021,.09,.113),reflection,(1.0-grazing)*.7)*(.27+.73*daylight);
          alpha=mix(.91,.27,1.0-grazing);
        }
        gl_FragColor=vec4(color,alpha);`

function lakeMaterial(floor: boolean, software = false) {
  const lowBed = software && floor
  const bedVarying = lowBed ? 'varying float bedMottle;' : ''
  return new T.ShaderMaterial({
    uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {
      time: { value: 0 }, daylight: { value: 1 }, wet: { value: 0 }, detail: { value: 1 },
    }]),
    fog: true,
    side: floor ? T.FrontSide : T.DoubleSide,
    transparent: !floor,
    depthWrite: floor,
    forceSinglePass: !floor,
    vertexShader: `
      ${lakeCoords}
      ${bedVarying}
      #include <fog_pars_vertex>
      void main() {
        vec3 local=position;
        lake=position.xz/vec2(${northLake.radiusX.toFixed(1)},${northLake.radiusZ.toFixed(1)});
        world=(modelMatrix*vec4(position,1.0)).xyz;
        ${lowBed ? 'bedMottle=.5+.5*sin(world.x*.29+world.z*.35);' : ''}
        ${floor ? '' : 'local.y+=edgeWave()*(.062*sin(phaseA())+.035*sin(phaseB()));'}
        vec4 mvPosition=modelViewMatrix*vec4(local,1.0);
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `
      ${lakeCoords}
      ${bedVarying}
      #include <fog_pars_fragment>
      void main() {
        float radius=length(lake);
        ${software ? floor ? softwareBed : softwareSurface : floor ? `
        float edge=smoothstep(.79,1.0,radius);
        float grain=.5+.5*cos(world.x*9.42+world.z*3.7)*sin(world.x*6.2-world.z*10.53);
        float rock=.5+.5*sin(world.x*.67+world.z*1.23)*sin(world.z*.78);
        vec3 mud=mix(vec3(.072,.117,.095),vec3(.39,.327,.201),edge);
        float sunlight=pow(max(0.0,.5+.5*sin(phaseA()*2.7+sin(phaseB()*3.2))*sin(phaseB()*2.84)),7.0);
        float light=.19+daylight*(.57+.25*edge+.25*sunlight)*mix(.92,.65,wet);
        vec3 color=mud*light*(.87+.26*rock+.11*grain*detail);
        gl_FragColor=vec4(color,1.0);
        ` : `
        float depth=1.0-smoothstep(.79,1.0,radius);
        vec2 slope=edgeWave()*(.062*waveA*cos(phaseA())+.035*waveB*cos(phaseB()));
        if(detail>.5) {
          slope+=vec2(.009,.012)*sin(dot(world.xz,vec2(1.8,-1.37))-time*2.15)*(.45+wet*.85);
        }
        vec3 normal=normalize(vec3(-slope.x,1.0,-slope.y));
        vec3 incoming=normalize(cameraPosition-world);
        float grazing=pow(1.0-abs(dot(normal,incoming)),5.0);
        vec3 reflection=mix(vec3(.026,.068,.113),vec3(.32,.47,.55),daylight);
        vec3 turquoise=mix(vec3(.09,.28,.21),vec3(.016,.086,.104),depth);
        vec3 color=mix(turquoise*(.2+.81*daylight),reflection,grazing*.77);
        float glint=pow(max(0.0,dot(reflect(-normalize(vec3(-.58,.36,.43)),normal),incoming)),40.0);
        color+=glint*daylight*(1.0-.65*wet)*vec3(.49,.38,.20);
        float foam=smoothstep(.978,.999,radius)*(.62+.38*cos(phaseA()*3.8+phaseB()));
        color=mix(color,vec3(.39,.51,.41)*(.26+.74*daylight),foam*.45);
        float alpha=clamp(mix(.13,.88,depth)+grazing*.48+foam*.15,0.0,.99);
        if (cameraPosition.y<.19) {
          color=mix(vec3(.021,.09,.113),reflection,(1.0-grazing)*.7)*(.27+.73*daylight);
          alpha=mix(.91,.27,1.0-grazing);
        }
        gl_FragColor=vec4(color,alpha);
        `}
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`,
  })
}

interface Board { x: number; y: number; z: number; w: number; h: number; d: number; tint: number }

function joinBoards(boards: Board[]) {
  const shapes = boards.map(({x, y, z, w, h, d, tint}) => {
    const geometry = new T.BoxGeometry(w, h, d).translate(x, y, z)
    const color = new T.Color(tint)
    const values = new Float32Array(geometry.attributes.position.count * 3)
    for (let i = 0; i < values.length; i += 3) color.toArray(values, i)
    geometry.setAttribute('color', new T.BufferAttribute(values, 3))
    return geometry
  })
  const mesh = mergeGeometries(shapes)!
  shapes.forEach(geometry => geometry.dispose())
  return mesh
}

function launchDock() {
  const boards: Board[] = []
  for (let i = 0; i < 40; i++) {
    boards.push({ x: 0, y: .195 + .0035 * i, z: -.2 - i * .389, w: 2.57, h: .15, d: .377,
      tint: [0x8e674a, 0x7a573e, 0xa67855, 0x977051, 0x92735f][i % 5] })
  }
  for (const x of [-1.19, 1.19]) {
    for (const z of [-2.3, -6.1, -9.9, -14]) {
      boards.push({ x, y: -.47, z, w: .21, h: 2.38, d: .21, tint: 0x643e27 })
      boards.push({ x, y: .727, z, w: .26, h: .08, d: .26, tint: 0x886749 })
      boards.push({ x, y: .611, z, w: .225, h: .105, d: .225, tint: 0xe8b35d })
    }
  }
  const geometry = joinBoards(boards)
  return new T.Mesh(geometry, new T.MeshLambertMaterial({ vertexColors: true }))
}

function kayakGeometry() {
  const geometry = new T.SphereGeometry(1, 16, 9)
  const colors = new Float32Array(geometry.attributes.position.count * 3)
  const hull = new T.Color(0xbd5626), deck = new T.Color(0xf09b37), trim = new T.Color(0xf2c266)
  const vertex = geometry.attributes.position
  for (let i = 0; i < vertex.count; i++) {
    const x = vertex.getX(i), y = vertex.getY(i), z = vertex.getZ(i)
    vertex.setXYZ(i, x * .53 * (1 - .52 * Math.abs(z)), y * (y > 0 ? .10 : .19), z * 1.95)
    const color = Math.abs(y) < .24 ? trim : y > 0 ? deck : hull
    color.toArray(colors, i * 3)
  }
  geometry.setAttribute('color', new T.BufferAttribute(colors, 3))
  geometry.computeVertexNormals()
  return geometry
}

function plantGeometry() {
  const vertices: number[] = []
  for (let blade = 0; blade < 7; blade++) {
    const a = blade * 2.4
    const x = Math.sin(a), z = Math.cos(a)
    const h = .65 + (blade % 3) * .23
    vertices.push(0, 0, 0, x * .14 + z * .10, h * .57, z * .14 - x * .10,
      x * .38, h, z * .38, 0, 0, 0, x * .14 - z * .10, h * .51, z * .14 + x * .10, x * .38, h, z * .38)
  }
  const plant = new T.BufferGeometry()
  plant.setAttribute('position', new T.Float32BufferAttribute(vertices, 3))
  plant.computeVertexNormals()
  return plant
}

function fishGeometry() {
  const body = new T.SphereGeometry(1, 6, 4).scale(.085, .11, .31)
  const fin = new T.BufferGeometry()
  fin.setAttribute('position', new T.Float32BufferAttribute([
    0, 0, -.23, 0, .14, -.49, 0, -.14, -.49,
    0, .08, -.09, 0, .19, -.21, 0, .065, -.24,
  ], 3))
  fin.setAttribute('uv', new T.BufferAttribute(new Float32Array(12), 2))
  fin.computeVertexNormals()
  const unindexed = body.toNonIndexed()
  const geometry = mergeGeometries([unindexed, fin])!
  body.dispose(); unindexed.dispose(); fin.dispose()
  return geometry
}

function shaftsGeometry() {
  return new T.PlaneGeometry(1, 1)
}

function shaftsMaterial() {
  return new T.ShaderMaterial({
    uniforms: { light: { value: 1 } },
    transparent: true, depthWrite: false, side: T.DoubleSide, forceSinglePass: true,
    blending: T.AdditiveBlending,
    vertexShader: `
      varying vec2 beam;
      void main() {
        beam=uv;
        gl_Position=projectionMatrix*modelViewMatrix*instanceMatrix*vec4(position,1.0);
      }
    `,
    fragmentShader: `
      varying vec2 beam;
      uniform float light;
      void main() {
        float core=pow(max(0.0,1.0-abs(beam.x-.5)*2.0),5.0);
        float falloff=1.0-smoothstep(.23,1.0,1.0-beam.y);
        gl_FragColor=vec4(vec3(.34,.65,.61),core*falloff*light*.12);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  })
}

export class RegionalWaterView {
  readonly root = new T.Group()
  private readonly bedGeometry = [lakeDisc(true, 18), lakeDisc(true, 9)]
  private readonly waveGeometry = [lakeDisc(false, 12), lakeDisc(false, 6)]
  private readonly bedMaterial = [lakeMaterial(true), lakeMaterial(true, true)]
  private readonly waveMaterial = [lakeMaterial(false), lakeMaterial(false, true)]
  private readonly floor = new T.Mesh(this.bedGeometry[0], this.bedMaterial[0])
  private readonly surface = new T.Mesh(this.waveGeometry[0], this.waveMaterial[0])
  private readonly dock = launchDock()
  private readonly swimmer = new T.InstancedMesh(new T.IcosahedronGeometry(1, 1),
    new T.MeshLambertMaterial(), 12)
  private readonly kayak = new T.Mesh(kayakGeometry(), new T.MeshLambertMaterial({ vertexColors: true }))
  private readonly fish = new T.InstancedMesh(fishGeometry(), new T.MeshLambertMaterial({side: T.DoubleSide}), 21)
  private readonly plants = new T.InstancedMesh(plantGeometry(), new T.MeshLambertMaterial({side: T.DoubleSide}), 36)
  private readonly shafts = new T.InstancedMesh(shaftsGeometry(), shaftsMaterial(), 7)
  private readonly poseMatrix = new T.Object3D()
  private readonly aim = new T.Vector3()
  private readonly eye = new T.Vector3()
  private readonly desiredEye = new T.Vector3()
  private readonly fog = new T.Fog(0x315b60, 1.4, 45)
  private readonly deepDay = new T.Color(0x285960)
  private readonly deepNight = new T.Color(0x15232d)
  private readonly palette = [0x203b53, 0x27718a, 0x293e46, 0xe89750, 0xc58d66, 0xf0b526, 0x493f34].map(tint => new T.Color(tint))

  constructor(private readonly scene: T.Scene) {
    this.root.name = 'Lake Bentonville North / recreation'
    this.root.visible = false
    this.surface.position.set(northLake.x, 0, northLake.z)
    this.floor.position.copy(this.surface.position)
    this.surface.renderOrder = 10
    this.dock.position.set(launchX, 0, launchZ)
    this.swimmer.frustumCulled = this.fish.frustumCulled = this.shafts.frustumCulled = false
    for (let i = 0; i < this.plants.count; i++) {
      const x = launchX + Math.sin(i * 2.399) * (7 + i * 2.1)
      const z = launchZ - 13 - i * 1.48 - Math.cos(i * 1.9) * 5.6
      const scale = .71 + i % 5 * .19
      this.matrix(this.plants, i, x, lakeBottom(x, z) - .035, z, scale, scale, scale, 0, i * .6, 0)
      const color = new T.Color(i % 3 === 0 ? 0x65723a : i % 3 === 1 ? 0x285239 : 0x55714a)
      this.plants.setColorAt(i, color)
    }
    for (let i = 0; i < this.fish.count; i++) {
      this.fish.setColorAt(i, new T.Color(i % 3 === 0 ? 0xac9562 : i % 3 === 1 ? 0x939f79 : 0x6d887b))
    }
    this.root.add(this.floor, this.surface, this.dock, this.swimmer, this.kayak, this.fish, this.plants, this.shafts)
    this.scene.add(this.root)
  }

  private matrix(mesh: T.InstancedMesh, index: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    rx = 0, ry = 0, rz = 0) {
    const pose = this.poseMatrix
    pose.position.set(x, y, z)
    pose.rotation.set(rx, ry, rz)
    pose.scale.set(sx, sy, sz)
    pose.updateMatrix()
    mesh.setMatrixAt(index, pose.matrix)
  }

  private body(index: number, tint: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
    pitch = 0, yaw = 0, roll = 0) {
    this.matrix(this.swimmer, index, x, y, z, sx, sy, sz, pitch, yaw, roll)
    this.swimmer.setColorAt(index, this.palette[tint])
  }

  camera(camera: T.PerspectiveCamera, water: RegionalWater, time: number, alpha: number, yaw: number, pitch: number,
    snap: boolean, dt: number) {
    const pose = water.sample(alpha)
    const wave = lakeWave(pose.x, pose.z, time)
    const beneath = water.mode === 'scuba' && pose.y < waterline - .38
    const craft = water.mode === 'kayak'
    const back = beneath ? .19 : craft ? 4.8 : 3.4
    const sin = Math.sin(yaw), cos = Math.cos(yaw)
    const floor = lakeBottom(pose.x, pose.z)
    const eyeY = beneath ? Math.min(waterline - .19, Math.max(floor + .29, pose.y + .23)) :
      waterline + wave + (craft ? 1.95 : 1.48) + Math.max(-.31, pitch * back * .71)
    this.desiredEye.set(pose.x - sin * back, eyeY, pose.z - cos * back)
    if (snap || (this.eye.y < waterline - .08) !== beneath) this.eye.copy(this.desiredEye)
    else this.eye.lerp(this.desiredEye, -Math.expm1(-17 * dt))
    camera.position.copy(this.eye)
    const aimDistance = beneath ? 3.9 : 1.85
    this.aim.set(pose.x + sin * aimDistance, beneath ? this.eye.y - pitch * 3.8 : waterline + .58 - pitch * 1.3, pose.z + cos * aimDistance)
    camera.up.set(0, 1, 0)
    camera.lookAt(this.aim)
  }

  update(camera: T.Camera, water: RegionalWater, time: number, alpha: number, night: number, wet: number, outdoor: boolean, software: boolean) {
    const position = camera.position
    this.root.visible = outdoor && northLakeVisible(position.x, position.z)
    if (!this.root.visible) return
    const brightness = 1 - night * .81
    const marine = Math.hypot(position.x - launchX, position.z - (launchZ - 37)) < marineRange
    const underwater = water.mode === 'scuba' && position.y < waterline - .08
    const nearShore = Math.hypot(position.x - launchX, position.z - launchZ) < 145
    const lod = software ? 1 : 0
    this.floor.geometry = this.bedGeometry[lod]
    this.surface.geometry = this.waveGeometry[lod]
    this.floor.material = this.bedMaterial[lod]
    this.surface.material = this.waveMaterial[lod]
    this.dock.visible = nearShore
    this.fish.visible = this.plants.visible = marine && (underwater || !software)
    this.shafts.visible = underwater && !software && brightness > .33 && wet < .86
    if (underwater) this.fog.color.copy(this.deepNight).lerp(this.deepDay, brightness * (1 - wet * .43))
    for (const mesh of [this.floor, this.surface]) {
      const uniforms = mesh.material.uniforms
      uniforms.time.value = time
      uniforms.daylight.value = brightness
      uniforms.wet.value = wet
      uniforms.detail.value = software ? 0 : 1
    }

    if (this.fish.visible) {
      this.fish.count = software ? 9 : 21
      for (let i = 0; i < this.fish.count; i++) {
        const school = i % 3
        const a = time * (.25 + school * .09) + i * .23
        const x = launchX + [0, -11.2, 13.7][school] + Math.cos(a) * (2.6 + school * 1.28)
        const z = launchZ - [23, 35, 44][school] + Math.sin(a) * (2 + school * 1.15)
        const y = Math.max(lakeBottom(x, z) + .43, waterline - .68 - school * .74 + Math.sin(a * 1.7 + i) * .22)
        const scale = .7 + i % 7 * .072
        this.matrix(this.fish, i, x, y, z, scale, scale, scale,
          0, Math.atan2(-Math.sin(a), Math.cos(a)) + Math.sin(a * 9) * .11, 0)
      }
      this.fish.instanceMatrix.needsUpdate = true
    }

    if (this.shafts.visible) {
      this.shafts.material.uniforms.light.value = brightness * (1 - wet * .81)
      for (let i = 0; i < this.shafts.count; i++) {
        const x = position.x + Math.sin(i * 2.4) * (3 + i * 2)
        const z = position.z + Math.cos(i * 2.4) * (4 + i * 1.73)
        const ceiling = Math.min(8, Math.max(.7, waterline - lakeBottom(x, z)))
        this.matrix(this.shafts, i, x, waterline - ceiling * .51, z, 3.2 + i * .34, ceiling, 1,
          .15, Math.atan2(position.x - x, position.z - z), .17 + Math.sin(time * .4 + i) * .09)
      }
      this.shafts.instanceMatrix.needsUpdate = true
    }

    const pose = water.sample(alpha)
    const craft = water.mode === 'kayak'
    this.kayak.visible = craft
    this.swimmer.visible = !!water.mode && !underwater
    if (!water.mode) return
    const wave = lakeWave(pose.x, pose.z, time)
    const baseY = pose.y + wave
    this.kayak.position.set(pose.x, baseY + .12, pose.z)
    this.kayak.rotation.set(wave * .38, pose.yaw, pose.roll + wave * .62, 'YXZ')
    if (!this.swimmer.visible) return

    const sin = Math.sin(pose.yaw), cos = Math.cos(pose.yaw)
    const stroke = Math.sin(pose.stroke)
    const effort = clamp(pose.speed / (craft ? 3.2 : 1.6), 0, 1)
    const fit = (index: number, tint: number, x: number, y: number, z: number, sx: number, sy: number, sz: number,
      tilt = 0, roll = 0) => {
      this.body(index, tint, pose.x + x * cos + z * sin, baseY + y, pose.z - x * sin + z * cos, sx, sy, sz, tilt, pose.yaw, roll)
    }
    if (craft) {
      fit(0, 0, 0, .44, -.12, .27, .35, .19, .1)
      fit(1, 3, 0, .54, -.075, .276, .26, .16, .1)
      fit(2, 4, 0, .89, -.055, .145, .175, .145)
      fit(3, 1, 0, 1.00, -.086, .158, .09, .159)
      for (const direction of [-1, 1]) {
        const index = direction === -1 ? 4 : 7
        fit(index, 0, direction * .31, .57 + direction * stroke * .08, .172, .102, .103, .25, .2)
        fit(index + 1, 4, direction * .52, .57 + direction * stroke * .15, .40, .083, .09, .093)
        fit(index + 2, 5, direction * .94, .57 + direction * stroke * .28, .40, .23, .034, .12, 0, .3 * stroke)
      }
      fit(10, 6, 0, .57, .40, .98, .025, .024, 0, stroke * .32)
      this.swimmer.count = 11
    } else {
      fit(0, 0, 0, -.16, .07, .25, .18, .40)
      fit(1, 1, 0, -.075, .14, .25, .14, .31)
      fit(2, 4, 0, .103, .43, .145, .165, .137)
      fit(3, 2, 0, .187, .405, .15, .072, .143)
      for (const direction of [-1, 1]) {
        const index = direction === -1 ? 4 : 8
        const reach = direction * stroke * effort
        const wing = .23 + .08 * (1 - effort)
        fit(index, 0, direction * wing, -.035 + Math.max(0, reach) * .17, .21 + reach * .35, .10, .092, .28,
          reach * -.53, direction * .20)
        fit(index + 1, 4, direction * (wing + .10), -.035 + Math.max(0, reach) * .20, .36 + reach * .50, .075, .058, .11)
        fit(index + 2, 0, direction * .108, -.17 + reach * .064, -.46, .091, .075, .28, reach * .25)
        fit(index + 3, 2, direction * .11, -.19 + reach * .097, -.71, .102, .061, water.mode === 'scuba' ? .25 : .14, reach * .27)
      }
      this.swimmer.count = 12
    }
    this.swimmer.instanceMatrix.needsUpdate = true
    if (this.swimmer.instanceColor) this.swimmer.instanceColor.needsUpdate = true
  }

  render(camera: T.Camera, draw: () => void) {
    if (!this.root.visible || camera.position.y >= waterline - .08) {
      draw()
      return
    }
    const originalFog = this.scene.fog
    this.scene.fog = this.fog
    try { draw() } finally { this.scene.fog = originalFog }
  }
}
