import * as T from 'three'
import {squareSceneryMargin} from './squareDetails'

const centerZ = 2
const waterHeight = .628

/** One animated disc and one shared line buffer for the square fountain. */
export class SquareFountainWater {
  private readonly water: T.Mesh<T.CircleGeometry, T.ShaderMaterial | T.MeshLambertMaterial>
  private readonly streams: T.LineSegments<T.BufferGeometry, T.LineBasicMaterial>

  constructor(scene: T.Scene, software: boolean) {
    const geometry = new T.CircleGeometry(3.54, 40).rotateX(-Math.PI / 2)
    const material = software ? new T.MeshLambertMaterial({color: 0x426b70}) : new T.ShaderMaterial({
      uniforms: T.UniformsUtils.merge([T.UniformsLib.fog, {time: {value: 0}, light: {value: 1}}]),
      fog: true,
      vertexShader: `
        varying vec2 basin;
        #include <fog_pars_vertex>
        void main() {
          basin = position.xz;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        uniform float time;
        uniform float light;
        varying vec2 basin;
        #include <fog_pars_fragment>
        void main() {
          float r = length(basin);
          float ripples = (sin(r * 13.2 - time * 3.8) + .58 * sin(dot(basin,vec2(6.9,4.1)) + time * 1.2)) * .27 + .50;
          float rim = smoothstep(3.04,3.53,r);
          float spray = 1.0 - smoothstep(.12,.54,abs(r - 1.7));
          vec3 depth = mix(vec3(.028,.091,.102), vec3(.067,.151,.143), rim);
          float foam = smoothstep(.79,1.0,ripples) * (.08 + .27 * spray + .13 * rim);
          gl_FragColor = vec4((depth * (.83 + ripples * .26) + foam * vec3(.39,.52,.55)) * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    this.water = new T.Mesh(geometry, material)
    this.water.name = 'Bentonville Square / fountain ripples'
    this.water.position.set(0, waterHeight, centerZ)
    const arcs = software ? 10 : 12, segments = software ? 5 : 9
    const points = new Float32Array(arcs * segments * 6)
    const colors = new Float32Array(points.length)
    const tints = new T.Color(0xd3e9e3)
    let offset = 0
    for (let i = 0; i < arcs; i++) {
      const yaw = i / arcs * Math.PI * 2
      const sin = Math.sin(yaw), cos = Math.cos(yaw)
      const span = i % 2 ? 1.6 : 1.92
      const arch = i % 2 ? 2.90 : 3.80
      for (let j = 0; j < segments; j++) {
        for (const at of [j / segments, (j + 1) / segments]) {
          const radius = 3.41 - span * at
          const tint = .60 + .30 * 4 * at * (1 - at)
          colors[offset] = tints.r * tint
          colors[offset + 1] = tints.g * tint
          colors[offset + 2] = tints.b * tint
          points[offset++] = radius * sin
          points[offset++] = waterHeight + .08 * (1 - at) + arch * at * (1 - at)
          points[offset++] = centerZ + radius * cos
        }
      }
    }
    const lines = new T.BufferGeometry()
    lines.setAttribute('position', new T.BufferAttribute(points, 3))
    lines.setAttribute('color', new T.BufferAttribute(colors, 3))
    this.streams = new T.LineSegments(lines, new T.LineBasicMaterial({vertexColors: true, transparent: true, opacity: .61, depthWrite: false}))
    this.streams.name = 'Bentonville Square / fountain jets'
    scene.add(this.water, this.streams)
  }

  update(x: number, z: number, reach: number, night: number, time: number) {
    const distance = x * x + (z - centerZ) ** 2
    this.water.visible = reach > 3 && distance < (reach + squareSceneryMargin) ** 2
    this.streams.visible = reach > 3 && distance < Math.min(reach, 96) ** 2
    if (this.streams.visible) this.streams.material.opacity = .64 - night * .23
    if (this.water.visible && this.water.material instanceof T.ShaderMaterial) {
      this.water.material.uniforms.time.value = time
      this.water.material.uniforms.light.value = 1 - night * .56
    }
  }
}
