import * as T from 'three'

const centerZ = 2
const rimHeight = .632

/** One animated disc and one shared line buffer for the square fountain. */
export class SquareFountainWater {
  private readonly water: T.Mesh<T.CircleGeometry, T.ShaderMaterial | T.MeshLambertMaterial>
  private readonly streams: T.LineSegments

  constructor(scene: T.Scene, software: boolean) {
    const geometry = new T.CircleGeometry(3.54, 40).rotateX(-Math.PI / 2)
    const material = software ? new T.MeshLambertMaterial({color: 0x56868a}) : new T.ShaderMaterial({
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
          float ripples = (sin(r * 16.0 - time * 4.5) + .65 * sin(dot(basin,vec2(7.4,4.7)) + time * 1.2)) * .29 + .52;
          float rim = smoothstep(3.16,3.52,r);
          vec3 depth = mix(vec3(.035,.147,.144), vec3(.104,.225,.203), rim);
          float foam = smoothstep(.79,1.0,ripples) * (.24 + .36 * rim);
          gl_FragColor = vec4((depth * (.83 + ripples * .20) + foam * vec3(.43,.57,.58)) * light, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    this.water = new T.Mesh(geometry, material)
    this.water.name = 'Bentonville Square / fountain ripples'
    this.water.position.set(0, rimHeight, centerZ)
    const arcs = 14, segments = software ? 6 : 10
    const points = new Float32Array(arcs * segments * 6)
    let offset = 0
    for (let i = 0; i < arcs; i++) {
      const yaw = i / arcs * Math.PI * 2
      const sin = Math.sin(yaw), cos = Math.cos(yaw)
      for (let j = 0; j < segments; j++) {
        for (const at of [j / segments, (j + 1) / segments]) {
          const radius = 3.43 - 2.0 * at
          points[offset++] = radius * sin
          points[offset++] = rimHeight + .06 * (1 - at) + 4.55 * at * (1 - at)
          points[offset++] = centerZ + radius * cos
        }
      }
    }
    const lines = new T.BufferGeometry()
    lines.setAttribute('position', new T.BufferAttribute(points, 3))
    this.streams = new T.LineSegments(lines, new T.LineBasicMaterial({color: 0xd3e9e3, transparent: true, opacity: .7, depthWrite: false}))
    this.streams.name = 'Bentonville Square / fountain jets'
    scene.add(this.water, this.streams)
  }

  update(x: number, z: number, reach: number, night: number, time: number) {
    const visible = reach > 3 && x * x + (z - centerZ) ** 2 < Math.min(reach, 110) ** 2
    this.water.visible = this.streams.visible = visible
    if (visible && this.water.material instanceof T.ShaderMaterial) {
      this.water.material.uniforms.time.value = time
      this.water.material.uniforms.light.value = 1 - night * .56
    }
  }
}
