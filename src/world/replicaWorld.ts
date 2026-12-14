import { Frustum, Group, Matrix4, type Camera, type Color, type Scene } from 'three';
import type { BentonvilleStream, Spawn, Tile } from './BentonvilleStream';
import { SolidWorld } from './solidWorld';
import { WorldMotion } from './worldMotion';
import { clusterReplicaFoliage, updateReplicaFoliage } from './replicaFoliage';
import { batchReplicaScenery } from './replicaSceneryBatches';
import { ReplicaSoftwareScenery } from './replicaSoftwareScenery';
import type { City, TreeSite } from './city';
import type { RemasterPhysicsOptions, RemasterVehiclePhysics } from '../entities/remasterVehiclePhysics';

const focusStride = 48;
const lookAheadSeconds = 1.1;
const maximumLookAhead = 128;
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type Focus = { x: number; z: number; running: boolean };
type GroundPatch = Bounds & { height: number };
const includes = (bounds: Bounds, x: number, z: number, margin = 0) =>
  x >= bounds.minX + margin && x <= bounds.maxX - margin && z >= bounds.minZ + margin && z <= bounds.maxZ - margin;

/** Gives the existing game loop a city surface backed by one streamed query world. */
export class ReplicaWorld {
  readonly obstacles: City['obstacles'] = [];
  readonly physicsObstacles: City['physicsObstacles'] = [];
  readonly impactExamples: City['impactExamples'] = [];
  readonly solidWorld = new SolidWorld();
  readonly root = new Group();
  stream: BentonvilleStream | null = null;
  spawn: Spawn | null = null;
  bounds: Bounds | null = null;
  private knownTiles: ReadonlyMap<string, Tile> = new Map();
  private readonly groundPatches: GroundPatch[] = [];
  private readonly forest = new WeakMap<Group, ReturnType<typeof clusterReplicaFoliage>>();
  private readonly forestFrustum = new Frustum();
  private readonly forestClip = new Matrix4();
  private readonly scenery: ReplicaSoftwareScenery | null;
  private focus: Focus | null = null;
  private failures = 0;
  private retryAfter = 0;
  private scene: Scene;
  private disposed = false;

  constructor(scene: Scene, software = false) {
    this.scene = scene;
    this.scenery = software ? new ReplicaSoftwareScenery() : null;
    this.root.name = 'Streamed Bentonville replica';
  }

  /** Add an original, independently modeled apron before the physics world starts. */
  addGroundPatch(bounds: Bounds, height: number, thickness = 6) {
    const { minX, maxX, minZ, maxZ } = bounds;
    if (this.stream || ![minX, maxX, minZ, maxZ, height, thickness].every(Number.isFinite) ||
        minX >= maxX || minZ >= maxZ || thickness <= 0) {
      throw Error('Invalid replica ground patch');
    }
    this.groundPatches.push({ ...bounds, height });
    this.solidWorld.boxAt((minX + maxX) / 2, height - thickness / 2, (minZ + maxZ) / 2,
      maxX - minX, thickness, maxZ - minZ, 0, true);
  }

  physicsOptions(): Pick<RemasterPhysicsOptions, 'streamedScene'> {
    return { streamedScene: {
      supportsGround: collider => this.stream?.supportsGround(collider) === true,
      groundAt: (x, z, ceiling) => this.groundAt(x, z, ceiling),
      collisionReady: (x, z) => this.collisionReady(x, z),
      bounds: () => this.bounds,
    } };
  }

  async open(physics: RemasterVehiclePhysics, manifestUrl: URL): Promise<Spawn> {
    if (this.disposed || this.stream) throw Error('Replica world is already open or disposed');
    const { BentonvilleStream } = await import('./BentonvilleStream');
    const stream = await BentonvilleStream.open(manifestUrl, {
      root: this.root, world: physics.queryWorld, near: this.scenery ? 175 : 220, far: this.scenery ? 340 : 720, margin: 45, concurrency: 2,
      onCollidersChanged: () => physics.refreshStreamedScene(),
      prepareModel: (scene, lod) => {
        if (lod === 'near') {
          batchReplicaScenery(scene);
          this.forest.set(scene, clusterReplicaFoliage(scene));
          this.scenery?.prepare(scene);
        }
      },
    });
    if (this.disposed) { stream.dispose(); throw Error('Replica closed during start-up'); }
    this.stream = stream;
    this.knownTiles = new Map(stream.manifest.tiles.map(tile => [tile.id, tile]));
    this.bounds = stream.manifest.tiles.reduce<Bounds>((bounds, { bounds: tile }) => ({
      minX: Math.min(bounds.minX, tile[0]), maxX: Math.max(bounds.maxX, tile[3]),
      minZ: Math.min(bounds.minZ, tile[2]), maxZ: Math.max(bounds.maxZ, tile[5]),
    }), { minX: Infinity, maxX: -Infinity, minZ: Infinity, maxZ: -Infinity });
    for (const patch of this.groundPatches) {
      this.bounds.minX = Math.min(this.bounds.minX, patch.minX);
      this.bounds.maxX = Math.max(this.bounds.maxX, patch.maxX);
      this.bounds.minZ = Math.min(this.bounds.minZ, patch.minZ);
      this.bounds.maxZ = Math.max(this.bounds.maxZ, patch.maxZ);
    }
    this.scene.add(this.root);
    try {
      const collision = new WorldMotion(physics.queryWorld);
      const ordered = stream.manifest.spawns.filter(spawn => spawn.kind === 'walk')
        .sort((a, b) => Number(b.id === 'square') - Number(a.id === 'square'));
      for (const spawn of ordered) {
        const [x, z] = spawn.at;
        if (!await this.warm(x, z)) continue;
        const ground = this.groundAt(x, z, spawn.y + .7);
        if (ground === undefined || !collision.canStand(x, ground, z)) continue;
        this.spawn = { ...spawn, y: ground };
        return this.spawn;
      }
      throw Error('No replica walking start has clear ground');
    } catch (error) {
      this.dispose();
      throw error;
    }
  }

  private tileKey(x: number, z: number) {
    const manifest = this.stream?.manifest;
    if (!manifest || !Number.isFinite(x + z)) return '';
    const [left, top] = manifest.origin, size = manifest.size;
    return `${Math.floor((x - left) / size)}_${Math.floor((z - top) / size)}`;
  }

  private insideTile(x: number, z: number) {
    const b = this.knownTiles.get(this.tileKey(x, z))?.bounds;
    return !!b && x >= b[0] && x <= b[3] && z >= b[2] && z <= b[5];
  }

  containsArchive(x: number, z: number, padding = 0) {
    if (!this.insideTile(x, z)) return false;
    if (padding <= 0) return true;
    return this.insideTile(x - padding, z - padding) &&
      this.insideTile(x + padding, z - padding) &&
      this.insideTile(x - padding, z + padding) &&
      this.insideTile(x + padding, z + padding);
  }

  contains(x: number, z: number, padding = 0) {
    return this.containsArchive(x, z, padding) || this.groundPatches.some(patch => includes(patch, x, z, padding));
  }

  collisionReady(x: number, z: number) {
    return (this.insideTile(x, z) && this.stream?.tiles.get(this.tileKey(x, z))?.lod === 'near') ||
      this.groundPatches.some(patch => includes(patch, x, z));
  }

  groundAt(x: number, z: number, ceiling = Infinity) {
    let ground: number | undefined;
    if (this.stream?.tiles.get(this.tileKey(x, z))?.lod === 'near') {
      ground = this.stream.groundAt(x, z, Number.isFinite(ceiling) ? ceiling : 200);
    }
    for (const patch of this.groundPatches) {
      if (patch.height <= ceiling && (ground === undefined || patch.height > ground) && includes(patch, x, z)) ground = patch.height;
    }
    return ground;
  }

  hasGroundAt(x: number, z: number, ceiling?: number) { return this.groundAt(x, z, ceiling) !== undefined; }
  walkableHeight(x: number, z: number, ceiling?: number) { return this.groundAt(x, z, ceiling) ?? this.spawn?.y ?? 0; }

  /** Call in the host's fixed tick. Ahead-of-vehicle focus keeps the destination resident. */
  follow(x: number, z: number, vx = 0, vz = 0, airborne = false) {
    const bounds = this.bounds;
    const canFocus = (x: number, z: number) => airborne && bounds ? includes(bounds, x, z, -128) : this.contains(x, z);
    if (!this.stream || !canFocus(x, z) || performance.now() < this.retryAfter) return;
    const horizon = Math.min(lookAheadSeconds, maximumLookAhead / Math.max(1, Math.hypot(vx, vz)));
    let frontX = x + vx * horizon, frontZ = z + vz * horizon;
    if (!canFocus(frontX, frontZ)) { frontX = x; frontZ = z; }
    if (this.focus && (this.focus.running || this.failures === 0) &&
      Math.hypot(frontX - this.focus.x, frontZ - this.focus.z) < focusStride) return;
    void this.request(frontX, frontZ);
  }

  /** A mission, save or interior may only place the player after this resolves. */
  async warm(x: number, z: number): Promise<boolean> {
    if (!this.stream || !this.contains(x, z)) return false;
    // The destination can have valid local collision even if a distant visual tile failed.
    return await this.request(x, z, this.insideTile(x,z) ? this.tileKey(x,z) : '') || this.collisionReady(x, z);
  }

  private request(x: number, z: number, requiredTile?: string): Promise<boolean> {
    const stream = this.stream;
    if (!stream) return Promise.resolve(false);
    const focus: Focus = { x, z, running: true };
    this.focus = focus;
    return stream.update(x, z, requiredTile).then(loaded => {
      if (loaded && this.focus === focus) { this.failures = 0; this.retryAfter = 0; }
      return loaded && this.collisionReady(x, z);
    }).catch(error => {
      if (this.focus === focus) {
        this.failures++;
        this.retryAfter = performance.now() + Math.min(12_000, 750 * 2 ** Math.min(4, this.failures - 1));
        console.warn('Could not stream replica tiles. Retaining loaded scenery.', error);
      }
      return false;
    }).finally(() => { focus.running = false; });
  }

  // The same city lifecycle is used by the legacy renderer. Replica GLBs own their materials.
  treeSites(): readonly TreeSite[] { return []; }
  forShadowPool(_visit: Parameters<City['forShadowPool']>[0]) {}
  surfaceQuality(_enabled: boolean) {}
  shadows(_enabled: boolean) {}
  update(x: number, z: number, reach: number, _night: number, _wet: number, _time: number,
    camera?: Camera, _groundLight?: Color, _signalTime?: number, tier: 0 | 1 | 2 | 3 = 2) {
    this.root.visible = reach > 1;
    if (!this.root.visible || !this.stream) return;
    if (camera && this.scenery) {
      const models = [...this.stream.tiles.values()].map(tile => tile.scene);
      this.scenery.update(camera, models, reach);
    }
    if (camera) {
      camera.updateMatrixWorld();
      this.forestClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.forestFrustum.setFromProjectionMatrix(this.forestClip);
    }
    for (const {scene} of this.stream.tiles.values()) {
      const trees = this.forest.get(scene);
      if (trees?.length) updateReplicaFoliage(trees, x, camera?.position.y ?? 0, z, tier,
        camera ? this.forestFrustum : undefined, reach + (this.scenery ? 55 : 260));
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.focus = null;
    this.stream?.dispose();
    this.stream = null;
    this.root.removeFromParent();
  }
}
