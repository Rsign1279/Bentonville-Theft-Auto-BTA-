import { Color, Group, Mesh, MeshStandardMaterial, Vector3, type Camera, type Scene } from 'three';
import type { BentonvilleStream } from './BentonvilleStream';
import { addRoadLights, installRoadLights, setRoadLightStyle, type LateRoadLight } from './roadLights';

type LOD = 'near' | 'far';

const shadowCasters = new Set(['buildings', 'new_shells', 'infill', 'landmarks', 'campus', 'bcc', 'clarendon', 'clarendon_trim', 'replica_architecture']);
const ceilingAndGlass = /\b(?:glass|glazing|windows?|lit panes?)\b/i;
const luminaire = /\b(?:lamps?|warm light|lanterns?|luminaires?|diffuser)\b|^bcc · bcc light$/i;
const outdoorHead = /^(?:Lamp glass|Diffuser|crystal · Path lanterns|west · lamp|bcc · BCC light)$/i;
const unlitGlass = /\b(?:vehicle|car|truck|parking|headlamps?|headlights?|dark glass|pond glazing)\b/i;
const fixtureKinds = new WeakMap<MeshStandardMaterial, number>();
type Fixture = {material: MeshStandardMaterial; strength: number; base: number};
const fixtures = new WeakMap<Group, {sources: Fixture[]; glow: number}>();
const lampHeads = new WeakMap<Group, Vector3[]>();
const paneColor = new Color('#ffcb89');
const lampColor = new Color('#ffe4be');
export const replicaNightLighting = { value: 0 };

/** Match dedicated archive materials only. The procedural façade pass owns its apertures. */
export function replicaFixtureBaseGlow(material: MeshStandardMaterial) {
  return /^crystal · gallery (?:glass|skylight)/i.test(material.name) ? .46 : 0;
}

export function replicaFixtureKind(material: MeshStandardMaterial): number {
  const cached = fixtureKinds.get(material);
  if (cached !== undefined) return cached;
  const name = material.name.replaceAll('_', ' ');
  const kind = unlitGlass.test(name) ? 0 : luminaire.test(name) ? 2 : ceilingAndGlass.test(name) ? 1 : 0;
  fixtureKinds.set(material, kind);
  return kind;
}

/** Record native lamp heads before batching, then distinguish receivers from casters. */
export function prepareReplicaShadows(scene: Group, lod: LOD, software: boolean, allowSoftwareSun = false) {
  if (lod !== 'near') return;
  collectLampHeads(scene);
  if (software && !allowSoftwareSun) return;
  scene.traverse(node => {
    if (!(node instanceof Mesh)) return;
    const group = node.userData.group as string;
    if (group === 'water' || group === 'markings' || group === 'parked' || group === 'woodland') return;
    const visibleSurface = (Array.isArray(node.material) ? node.material : [node.material]).filter(
      material => material instanceof MeshStandardMaterial && !material.transparent);
    if (!visibleSurface.length) return;
    node.receiveShadow = true;
    node.castShadow = shadowCasters.has(group) && visibleSurface.some(material => replicaFixtureKind(material) === 0);
  });
}

function collectLampHeads(scene: Group) {
  const sampledHeads = new Map<string, Vector3>();
  const point = new Vector3();
  scene.traverse(node => {
    if (!(node instanceof Mesh) || node.userData.group === 'parked') return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (outdoorHead.test(material.name)) {
        node.updateWorldMatrix(true, false);
        const positions = node.geometry.getAttribute('position');
        for (let i = 0; i < (positions?.count ?? 0); i++) {
          point.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
          const key = `${Math.round(point.x / 2.6)}:${Math.round(point.z / 2.6)}`;
          const stored = sampledHeads.get(key);
          if (!stored) sampledHeads.set(key, point.clone());
          else if (point.y > stored.y) stored.copy(point);
        }
      }
    }
  });
  if (sampledHeads.size) lampHeads.set(scene, [...sampledHeads.values()]);
}

/** Unbatched lamps and textured glazing keep their existing reflectance. */
export function prepareReplicaLights(scene: Group, lod: LOD) {
  if (lod !== 'near') return;
  const seen = new Set<MeshStandardMaterial>();
  const sources: Fixture[] = [];
  scene.traverse(node => {
    if (!(node instanceof Mesh) || node.userData.group === 'parked') return;
    for (const material of Array.isArray(node.material) ? node.material : [node.material]) {
      if (!(material instanceof MeshStandardMaterial) || seen.has(material)) continue;
      seen.add(material);
      const fixture = replicaFixtureKind(material);
      if (!fixture) continue;
      material.emissive.copy(fixture === 2 ? lampColor : paneColor);
      // A small, stable variation prevents an entire separate building
      // material from illuminating in exactly the same way.
      const corner = node.geometry.getAttribute('position');
      const hash = corner?.count ? Math.abs(Math.floor(corner.getX(0) * 11 + corner.getZ(0) * 17)) : 0;
      const bias = .72 + (hash % 17) * .016;
      sources.push({material, strength: fixture === 2 ? 1.7 : .53 * bias, base:replicaFixtureBaseGlow(material)*.44});
    }
  });
  if (sources.length) fixtures.set(scene, {sources, glow: NaN});
  updateReplicaLights(scene);
}

export function setReplicaNightLighting(night: number) {
  // A few lamps come on around sunset. The final light level transitions
  // over the rest of twilight and never requires rebuilding tile materials.
  const dusk = Math.min(1, Math.max(0, (night - .14) / .69));
  replicaNightLighting.value = dusk * dusk * (3 - 2 * dusk);
}

export function updateReplicaLights(scene: Group) {
  const tile = fixtures.get(scene), glow = replicaNightLighting.value;
  if (!tile || tile.glow === glow) return;
  tile.glow = glow;
  for (const {material, strength, base} of tile.sources) {
    material.emissiveIntensity = base + strength * glow;
  }
}

/** Project the nearest original fixture heads as one optional nighttime batch. */
export class ReplicaLampPools {
  private draw: ReturnType<typeof installRoadLights>;
  private remove?: () => void;
  private revision = -1;
  private readonly focus = new Vector3(Infinity, 0, 0);

  constructor(private readonly scene: Scene, private readonly groundAt: (x: number, z: number) => number | undefined,
    private readonly reflectionExcludedLayer?: number) {}

  update(camera: Camera, stream: Pick<BentonvilleStream, 'tiles' | 'tileVersion'>, night: number, wet: number, outdoor: boolean) {
    const {x, y, z} = camera.position;
    const ground = night >= .14 && outdoor ? this.groundAt(x, z) : undefined;
    if (ground === undefined || y - ground > 45) {
      this.draw?.(camera, night, wet, false);
      return;
    }
    const draw = this.draw ??= installRoadLights(this.scene, this.groundAt, this.reflectionExcludedLayer, true);
    if (!draw) return;
    if (this.revision !== stream.tileVersion || (this.focus.x - x) ** 2 + (this.focus.z - z) ** 2 > 30 ** 2) {
      this.refresh(stream, x, z);
    }
    draw(camera, night, wet, true);
  }

  private refresh(stream: Pick<BentonvilleStream, 'tiles' | 'tileVersion'>, x: number, z: number) {
    this.revision = stream.tileVersion;
    this.focus.set(x, 0, z);
    const candidates: {head: Vector3; distance: number}[] = [];
    for (const tile of stream.tiles.values()) {
      const heads = lampHeads.get(tile.scene);
      if (!heads) continue;
      for (const head of heads) {
        const distance = (head.x - x) ** 2 + (head.z - z) ** 2;
        if (distance < 151 ** 2) candidates.push({head, distance});
      }
    }
    candidates.sort((a, b) => a.distance - b.distance);
    const lamps: LateRoadLight[] = [];
    for (const {head} of candidates) {
      if (lamps.some(lamp => (head.x - lamp.x) ** 2 + (head.z - lamp.z) ** 2 < 2.25)) continue;
      const floor = this.groundAt(head.x, head.z);
      const height = floor === undefined ? 0 : head.y - floor;
      if (height < .8 || height > 14) continue;
      lamps.push({x: head.x, z: head.z, height, color: 0xffd8a4, fallbackGround: floor});
      if (lamps.length === 24) break;
    }
    this.remove?.();
    this.remove = addRoadLights(this.scene, lamps);
    setRoadLightStyle(this.scene, {extraPools: 0, range: 116, gain: 1.75});
  }

  dispose() {
    this.remove?.();
    this.draw?.dispose();
    this.draw = undefined;
  }
}
