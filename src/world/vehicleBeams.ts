import {
  AddEquation, AdditiveBlending, BufferAttribute, BufferGeometry, CustomBlending, DynamicDrawUsage, Mesh,
  OneFactor, OneMinusDstColorFactor, ShaderMaterial, SrcAlphaFactor, type Scene,
} from 'three';

/**
 * Medium+ look for the beam (round three, Package B). Without a style the beam keeps
 * its original additive look. With one it is screen-blended (it cannot push a pale
 * surface past white) with soft edges, so it no longer reads as a white card.
 */
export type VehicleBeamStyle = {
  /** Peak light in the hot spot (screen-blended, 0..1). */
  gain: number;
};
let beamStyle: VehicleBeamStyle | null = null;
export function setVehicleBeamStyle(style: VehicleBeamStyle | null) { beamStyle = style ? {...style} : null; }

type VehicleBeamPose = { x: number; y: number; z: number; yaw: number; kind: string };
type LightClip = (x: number, y: number, z: number, endX: number, endY: number, endZ: number) => number;
const columns = 5, rows = 9, reach = 34;

/** One ground-conforming draw for the active vehicle. It adds no scene lights or shadow maps. */
export class VehicleBeams {
  private readonly surface = new BufferAttribute(new Float32Array(rows * columns * 3), 3).setUsage(DynamicDrawUsage);
  private readonly uniforms = { strength: { value: 0 }, wetRoad: { value: 0 }, beamMode: { value: 0 } };
  private styled: VehicleBeamStyle | null = null;
  private readonly mesh: Mesh<BufferGeometry, ShaderMaterial>;
  private readonly lengths = new Float32Array(3);
  private bakedX = Infinity;
  private bakedY = 0;
  private bakedZ = Infinity;
  private bakedYaw = 0;
  private kind = '';

  constructor(scene: Scene, excludedLayer: number,
    private readonly floor: (x: number, z: number, ceiling: number) => number,
    private readonly clip: LightClip) {
    const geometry = new BufferGeometry();
    const uv = new Float32Array(rows * columns * 2), indices: number[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < columns; col++) {
        const i = row * columns + col;
        uv[i * 2] = col / (columns - 1) * 2 - 1;
        uv[i * 2 + 1] = row / (rows - 1);
        if (row < rows - 1 && col < columns - 1) indices.push(i, i + columns, i + 1, i + 1, i + columns, i + columns + 1);
      }
    }
    geometry.setAttribute('position', this.surface);
    geometry.setAttribute('uv', new BufferAttribute(uv, 2));
    geometry.setIndex(indices);
    const material = new ShaderMaterial({
      name: 'Vehicle headlight spill', uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        varying vec2 beam;
        varying float distanceAhead;
        void main() {
          beam = uv;
          distanceAhead = position.z;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float strength, wetRoad, beamMode;
        varying vec2 beam;
        varying float distanceAhead;
        void main() {
          if (beamMode > .5) {
            // Two overlapping low-beam lobes with a soft hot spot, no hard sides,
            // fading out well before the clipped end so a blocked beam has no edge.
            float across = abs(beam.x);
            float side = (across - .28) / .30, middle = beam.x / .42;
            float lobe = exp(-side * side) * .8 + exp(-middle * middle) * .45;
            float sides = 1.0 - smoothstep(.55, 1.0, across);
            float near = smoothstep(2.2, 7.5, distanceAhead);
            float far = 1.0 - smoothstep(9.0, 30.0, distanceAhead);
            float end = 1.0 - smoothstep(.45, .98, beam.y);
            float spot = (distanceAhead - 10.0) / 6.0;
            float hot = 1.0 + .6 * exp(-spot * spot);
            float light = strength * lobe * sides * near * far * end * hot * (1.0 + wetRoad * .25);
            gl_FragColor = vec4(vec3(1.0, .90, .76) * light, 1.0);
            return;
          }
          float across = abs(beam.x);
          float lobes = 1.0 - smoothstep(.06, .68, abs(across - .32));
          float spread = lobes * (1.0 - smoothstep(.70, 1.0, across));
          float range = smoothstep(2.4, 6.3, distanceAhead) * (1.0 - smoothstep(16.0, 36.0, distanceAhead));
          float cutoff = 1.0 - smoothstep(.78, 1.0, beam.y);
          float reflectance = 1.0 + wetRoad * .30 * spread;
          gl_FragColor = vec4(vec3(1.0, .87, .69), strength * spread * range * cutoff * reflectance);
          #include <colorspace_fragment>
        }`,
      transparent: true, blending: AdditiveBlending, depthWrite: false, toneMapped: false,
      polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1,
    });
    this.mesh = new Mesh(geometry, material);
    this.mesh.name = 'Active car light on the roadway';
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
    this.mesh.layers.set(excludedLayer);
    scene.add(this.mesh);
  }

  update(pose: VehicleBeamPose | undefined, night: number, wet: number) {
    this.mesh.visible = !!pose && night > .38;
    if (!pose || !this.mesh.visible) {
      this.kind = '';
      return;
    }
    if (beamStyle !== this.styled) {
      this.styled = beamStyle;
      const material = this.mesh.material;
      material.blending = beamStyle ? CustomBlending : AdditiveBlending;
      material.blendEquation = AddEquation;
      material.blendSrc = beamStyle ? OneMinusDstColorFactor : SrcAlphaFactor;
      material.blendDst = OneFactor;
      this.uniforms.beamMode.value = beamStyle ? 1 : 0;
    }
    this.uniforms.strength.value = Math.min(1, (night - .38) / .50) * (beamStyle ? beamStyle.gain : .46);
    this.uniforms.wetRoad.value = wet;
    const dx = pose.x - this.bakedX, dz = pose.z - this.bakedZ;
    if (pose.kind !== this.kind || dx * dx + dz * dz > .64 || Math.abs(pose.y - this.bakedY) > .10 ||
      Math.cos(pose.yaw - this.bakedYaw) < .9989) this.bake(pose);
    this.mesh.position.set(pose.x, pose.y, pose.z);
    this.mesh.rotation.y = pose.yaw;
  }

  private bake({ x, y, z, yaw, kind }: VehicleBeamPose) {
    const sin = Math.sin(yaw), cos = Math.cos(yaw);
    const bumper = kind === 'Bike' ? 1 : 2.1;
    const startX = x + sin * bumper, startZ = z + cos * bumper;
    for (let i = 0; i < this.lengths.length; i++) {
      const side = i - 1;
      const endX = x + sin * reach + cos * side * 6, endZ = z + cos * reach - sin * side * 6;
      const clear = Math.max(0, Math.min(1, this.clip(startX, y + .66, startZ, endX, y + .48, endZ)));
      this.lengths[i] = bumper + (reach - bumper) * clear;
    }
    for (let col = 0; col < columns; col++) {
      const lane = col / (columns - 1) * 2, left = Math.floor(lane), fraction = lane - left;
      const end = this.lengths[left] * (1 - fraction) + this.lengths[Math.min(2, left + 1)] * fraction;
      for (let row = 0; row < rows; row++) {
        const along = row / (rows - 1), ahead = bumper + (end - bumper) * along;
        const across = (lane - 1) * (.95 + ahead * .152);
        const sx = x + ahead * sin + across * cos, sz = z + ahead * cos - across * sin;
        const ground = this.floor(sx, sz, y + .55 + ahead * .065);
        this.surface.setXYZ(row * columns + col, across, ground - y + .065, ahead);
      }
    }
    this.surface.needsUpdate = true;
    this.bakedX = x;
    this.bakedY = y;
    this.bakedZ = z;
    this.bakedYaw = yaw;
    this.kind = kind;
  }
}
