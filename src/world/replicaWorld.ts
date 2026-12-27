import { Frustum, Group, Matrix4, type Camera, type Color, type Scene, type Vector3 } from 'three';
import type { BentonvilleStream, Spawn, Tile } from './BentonvilleStream';
import { SolidWorld } from './solidWorld';
import { WorldMotion } from './worldMotion';
import { clusterReplicaFoliage, updateReplicaFoliage, setReplicaFoliageDetail } from './replicaFoliage';
import { batchReplicaScenery, ReplicaFlatDraws } from './replicaSceneryBatches';
import { ReplicaSoftwareScenery } from './replicaSoftwareScenery';
import {finishReplicaStonework} from './replicaStoneFinish';
import {prepareReplicaSoftwareMaterials,setReplicaSoftwareLight} from './replicaSoftwareMaterials';
import {aerialReach,type AerialView} from './replicaAerial';
import {ReplicaGroundMaterials} from './replicaGroundMaterials';
import {enhanceReplicaBuildings,enhanceReplicaCrystalCampus,setReplicaFacadeNight,showReplicaRoofDetail,setReplicaBuildingDetail,setReplicaFarBuildingDetail} from './replicaBuildingArt';
import {prepareReplicaShadows,prepareReplicaLights,setReplicaNightLighting,updateReplicaLights,ReplicaLampPools} from './replicaLighting';
import {prepareReplicaMappedProps} from './replicaMappedProps';
import {ReplicaResidentialPaving} from './replicaResidentialPaving';
import {ReplicaMappedParking} from './replicaMappedParking';
import {refineCrystalLanterns} from './replicaLanterns';
import {prepareReplicaCrystalExteriors,setReplicaCrystalDetail} from './replicaCrystalExteriors';
import {ReplicaWaterOptics} from './replicaWaterOptics';
import {applyReplicaParkedFinishes} from './replicaVehicleAppearance';
import type { City, TreeSite } from './city';
import type { RemasterPhysicsOptions, RemasterVehiclePhysics } from '../entities/remasterVehiclePhysics';
import type { MapRoad } from '../ui/replicaMapView';

const focusStride = 48;
const lookAheadSeconds = 1.1;
const maximumLookAhead = 128;
type Bounds = { minX: number; maxX: number; minZ: number; maxZ: number };
type Focus = { x: number; z: number; running: boolean; aerial?:AerialView };
type GroundPatch = Bounds & { height: number };
const includes = (bounds: Bounds, x: number, z: number, margin = 0) =>
  x >= bounds.minX + margin && x <= bounds.maxX - margin && z >= bounds.minZ + margin && z <= bounds.maxZ - margin;

/** Gives the existing game loop a city surface backed by one streamed query world. */
export class ReplicaWorld {
  readonly obstacles: City['obstacles'] = [];
  readonly physicsObstacles: City['physicsObstacles'] = [];
  readonly impactExamples: City['impactExamples'] = [];
  readonly solidWorld = new SolidWorld();
  readonly waterOptics = new ReplicaWaterOptics();
  readonly root = new Group();
  stream: BentonvilleStream | null = null;
  spawn: Spawn | null = null;
  bounds: Bounds | null = null;
  private knownTiles: ReadonlyMap<string, Tile> = new Map();
  private tileColumn=Infinity;
  private tileRow=Infinity;
  private lastTileKey='';
  private residentialPaving?: ReplicaResidentialPaving;
  private mappedParking?: ReplicaMappedParking;
  private readonly groundPatches: GroundPatch[] = [];
  private readonly forest = new WeakMap<Group, ReturnType<typeof clusterReplicaFoliage>>();
  private readonly forestFrustum = new Frustum();
  private readonly forestClip = new Matrix4();
  private readonly scenery: ReplicaSoftwareScenery | null;
  private readonly flatDraws = new ReplicaFlatDraws();
  private readonly groundMaterials: ReplicaGroundMaterials;
  private readonly lampPools: ReplicaLampPools;
  private modelVersion = -1;
  private shadowsEnabled = false;
  private models: Group[] = [];
  private sceneryModels: Group[] = [];
  private focus: Focus | null = null;
  private failures = 0;
  private retryAfter = 0;
  private scene: Scene;
  private disposed = false;

  constructor(scene: Scene, software = false, private detailedSoftware = false, lampLayer = 0, private fastSoftware = software && !detailedSoftware) {
    this.scene = scene;
    this.scenery = software ? new ReplicaSoftwareScenery() : null;
    this.groundMaterials = new ReplicaGroundMaterials(software&&!detailedSoftware);
    this.lampPools = new ReplicaLampPools(scene,(x,z)=>this.groundAt(x,z),lampLayer);
    this.root.name = 'Streamed Bentonville replica';
    this.root.matrixAutoUpdate = false;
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
    const solids = new WorldMotion(physics.queryWorld);
    const stream = await BentonvilleStream.open(manifestUrl, {
      root: this.root, world: physics.queryWorld, near: this.scenery ? 175 : 220, far: this.scenery ? 340 : 720, margin: 45, concurrency: 2,
      bakedArtwork:this.detailedSoftware,
      onCollidersChanged: () => physics.refreshStreamedScene(),
      prepareModel: (scene, lod, data, tileId, roofSurvey) => {
        prepareReplicaShadows(scene,lod,!!this.scenery,true);
        if(lod==='near'&&this.detailedSoftware)refineCrystalLanterns(scene);
        if(lod==='near'&&tileId==='0_-2')prepareReplicaCrystalExteriors(scene,!this.scenery||this.detailedSoftware);
        this.groundMaterials.prepare(scene,lod,data,tileId);
        this.waterOptics.prepare(scene,lod);
        this.forest.set(scene,clusterReplicaFoliage(scene,{natural:true,software:!!this.scenery,
          detailed:this.detailedSoftware,far:lod==='far',contactShadows:this.detailedSoftware,streetEdges:data,modeledClose:true,openGround:(x,y,z)=>solids.canStand(x,y,z)}));
        if (lod === 'near'){
          applyReplicaParkedFinishes(scene);
          prepareReplicaMappedProps(scene,lod,!this.scenery||this.detailedSoftware);
          enhanceReplicaCrystalCampus(scene,lod,!!this.scenery,this.detailedSoftware);
          batchReplicaScenery(scene);
          // Hardware only: software tiers keep their plain, packable stone.
          if (!this.scenery) finishReplicaStonework(scene);
        }
        const roof=enhanceReplicaBuildings(scene,lod,!!this.scenery,this.detailedSoftware,data?.doors,roofSurvey);
        prepareReplicaLights(scene,lod);
        if (lod === 'near') {
          this.scenery?.prepare(scene, this.fastSoftware);
          if (this.fastSoftware) this.flatDraws.prepare(scene);
          else if (!this.scenery) this.flatDraws.prepareParking(scene);
        } else if (this.fastSoftware) {
          this.scenery?.prepareViewport(scene, true);
        }
        if (this.fastSoftware) prepareReplicaSoftwareMaterials(scene,lod);
        // Tile transforms are fixed. Wind, lights, parking and LOD animate
        // through uniforms, instance buffers and visibility, not node poses.
        scene.updateMatrixWorld(true);
        scene.traverse(node => { node.matrixAutoUpdate = false; });
        return roof;
      },
    });
    if (this.disposed) { stream.dispose(); throw Error('Replica closed during start-up'); }
    this.stream = stream;
    stream.setParkedArtworkEnabled(this.detailedSoftware);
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
      this.residentialPaving = new ReplicaResidentialPaving((x,z,ceiling)=>this.groundAt(x,z,ceiling),
        (x,y,z)=>collision.canStand(x,y,z),(x,z)=>!!stream.waterAt(x,z));
      this.mappedParking = new ReplicaMappedParking((x,z)=>this.groundAt(x,z),
        (x,y,z)=>collision.canStand(x,y,z),(x,z)=>!!stream.waterAt(x,z),stream.manifest);
      this.root.add(this.residentialPaving.root,this.mappedParking.root);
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
    const column=Math.floor((x-left)/size),row=Math.floor((z-top)/size);
    if (column!==this.tileColumn||row!==this.tileRow) {
      this.tileColumn=column;
      this.tileRow=row;
      this.lastTileKey=`${column}_${row}`;
    }
    return this.lastTileKey;
  }

  private insideTile(x: number, z: number, key = this.tileKey(x, z)) {
    const b = this.knownTiles.get(key)?.bounds;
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
    const key = this.tileKey(x, z);
    return (this.insideTile(x, z, key) && this.stream?.tiles.get(key)?.lod === 'near') ||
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
  viewReach(height:number,x:number,z:number,airborne:boolean){
    const originalApron=this.groundPatches.some(patch=>includes(patch,x,z,-180));
    const clearance=height-(originalApron?this.groundPatches[0]?.height??35:this.spawn?.y??40);
    return airborne||originalApron||clearance>55?aerialReach(clearance,!!this.scenery):0;
  }

  follow(x: number, z: number, vx = 0, vz = 0, airborne = false, aerial?:AerialView) {
    const bounds = this.bounds;
    const canFocus = (x: number, z: number) => (airborne||aerial) && bounds ? includes(bounds, x, z, -128) : this.contains(x, z);
    if (!this.stream || !canFocus(x, z) || performance.now() < this.retryAfter) return;
    const horizon = Math.min(lookAheadSeconds, maximumLookAhead / Math.max(1, Math.hypot(vx, vz)));
    let frontX = x + vx * horizon, frontZ = z + vz * horizon;
    if (!canFocus(frontX, frontZ)) { frontX = x; frontZ = z; }
    const prior=this.focus?.aerial;
    const stableView=(!aerial&&!prior)||(aerial&&prior&&aerial.radius===prior.radius&&
      aerial.forwardX*prior.forwardX+aerial.forwardZ*prior.forwardZ>.91);
    if (this.focus && stableView && !this.stream.retryDue && !this.stream.artworkRefresh && (this.focus.running || this.failures === 0) &&
      Math.hypot(frontX - this.focus.x, frontZ - this.focus.z) < (aerial?74:focusStride)) return;
    // Require the aircraft's actual tile, even when projection points ahead of it.
    const required=this.insideTile(x,z)?this.tileKey(x,z):'';
    void this.request(frontX,frontZ,required,aerial);
  }

  /** A mission, save or interior may only place the player after this resolves. */
  async warm(x: number, z: number): Promise<boolean> {
    if (!this.stream || !this.contains(x, z)) return false;
    // The destination can have valid local collision even if a distant visual tile failed.
    return await this.request(x, z, this.insideTile(x,z) ? this.tileKey(x,z) : '') || this.collisionReady(x, z);
  }

  private request(x: number, z: number, requiredTile?: string, aerial?:AerialView): Promise<boolean> {
    const stream = this.stream;
    if (!stream) return Promise.resolve(false);
    const focus: Focus = { x, z, running: true,aerial };
    this.focus = focus;
    return stream.update(x, z, requiredTile,aerial).then(loaded => {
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
  setGroundOverview(load:()=>Promise<MapRoad[]>,detailManifest?:URL){
    this.groundMaterials.setOverview(load,Array.from(this.stream?.tiles.values()??[],({scene})=>scene),detailManifest);
  }
  get pendingGroundArt(){return this.groundMaterials.pendingOrthoDetail;}
  get attachedGroundDetail(){return this.groundMaterials.attachedOrthoDetail;}
  softwareQuality(low: boolean, detailed: boolean) {
    const fast=!!this.scenery&&low;
    const lightChanged=this.fastSoftware!==fast,detailChanged=this.detailedSoftware!==detailed;
    this.fastSoftware=fast;
    this.detailedSoftware=detailed;
    this.stream?.setBakedArtwork(detailed);
    this.stream?.setParkedArtworkEnabled(detailed);
    if(detailChanged)this.groundMaterials.setSoftwareProfile(!!this.scenery&&!detailed,
      Array.from(this.stream?.tiles.values()??[],({scene})=>scene));
    for(const {scene,lod} of this.stream?.tiles.values()??[]){
      if(lod==='near'&&detailChanged)setReplicaBuildingDetail(scene,detailed);
      if(lod==='near'&&detailChanged)setReplicaCrystalDetail(scene,!this.scenery||detailed);
      if(lod==='far'&&detailChanged)setReplicaFarBuildingDetail(scene,detailed);
      if(lightChanged&&fast){
        this.scenery?.prepareViewport(scene,lod==='far');
        if(lod==='near') this.flatDraws.prepare(scene);
      }
      if(lightChanged)prepareReplicaSoftwareMaterials(scene,lod,fast);
      if(lod==='near'&&detailChanged)showReplicaRoofDetail(scene,detailed);
      if(detailChanged)setReplicaFoliageDetail(this.forest.get(scene),detailed);
    }
  }
  // Water and local probe cameras still see the full archive. Restrict
  // only the main hardware pass, then restore the original layer masks.
  cameraParking(view: Frustum, active: boolean) {
    if (!this.stream || !this.root.visible || this.scenery) return;
    for (const tile of this.stream.tiles.values()) {
      if (tile.lod === 'near') this.flatDraws.cameraParking(tile.scene, view, active);
    }
  }

  shadows(enabled: boolean) { this.shadowsEnabled=enabled; }
  update(x: number, z: number, reach: number, _night: number, _wet: number, _time: number,
    camera?: Camera, _groundLight?: Color, _signalTime?: number, tier: 0 | 1 | 2 | 3 = 2, airReach = 0,
    sun?: Vector3, groundVehicleMounted = false) {
    this.root.visible = reach > 1;
    if (camera&&this.stream) this.lampPools.update(camera,this.stream,_night,_wet,this.root.visible);
    if (!this.root.visible || !this.stream) return;
    if (camera) {
      camera.updateMatrixWorld();
      this.forestClip.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
      this.forestFrustum.setFromProjectionMatrix(this.forestClip);
    }
    this.stream.updateParkedArtworkView(x,camera?.position.y??0,z,camera?this.forestFrustum:undefined);
    this.residentialPaving?.update(x,z,this.stream.tiles,this.stream.tileVersion,tier>=2&&!airReach);
    this.mappedParking?.update(x,z,this.stream.tiles,this.stream.tileVersion,tier>=2);
    this.groundMaterials.update(tier,_wet);
    if(this.fastSoftware)setReplicaSoftwareLight(_groundLight,_night,sun);
    setReplicaFacadeNight(_night);
    setReplicaNightLighting(_night);
    if (camera && this.scenery) {
      if (this.modelVersion !== this.stream.tileVersion) {
        this.modelVersion = this.stream.tileVersion;
        this.models = [...this.stream.tiles.values()].filter(tile=>tile.lod==='near').map(tile => tile.scene);
        this.sceneryModels = Array.from(this.stream.tiles.values(), tile => tile.scene);
      }
      const compact = this.fastSoftware && !airReach && !this.shadowsEnabled;
      this.scenery.update(camera, this.sceneryModels, reach, compact, !!airReach&&tier>=2);
      // Keep the archive instance buffer stable in chase views. Repacking
      // parked trim there caused long SwiftShader stalls during drives.
      this.flatDraws.update(this.models, this.forestFrustum, compact, groundVehicleMounted);
    }
    for (const {scene,lod} of this.stream.tiles.values()) {
      updateReplicaLights(scene);
      const trees = this.forest.get(scene);
      if (!trees?.length) continue;
      const padding=this.scenery?55:260;
      const streetForestReach=(lod==='far'&&airReach?airReach:reach)+padding;
      // An aerial view can see deep inside a loaded near tile. Keep its
      // existing low-cost distant crowns visible beyond the street radius.
      const forestReach=airReach&&tier>=2
        ? Math.max(streetForestReach,Math.min(airReach,570))
        : streetForestReach;
      updateReplicaFoliage(trees,x,camera?.position.y??0,z,tier,
        camera?this.forestFrustum:undefined,forestReach,_time);
    }
  }

  dispose() {
    if (this.disposed) return;
    this.disposed = true;
    this.focus = null;
    this.stream?.dispose();
    this.stream = null;
    this.models = [];
    this.sceneryModels = [];
    this.groundMaterials.dispose();
    this.waterOptics.dispose();
    this.residentialPaving?.dispose();
    this.mappedParking?.dispose();
    this.lampPools.dispose();
    this.root.removeFromParent();
  }
}
