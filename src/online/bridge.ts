/** The narrow seam between the game and the online module. game.ts implements GameBridge and
 * only ever holds an OnlineRuntime (or null), so single-player code never touches networking. */
import type {Models} from '../entities/models'
import type {LeadAppearance} from '../entities/leadAppearance'
import type {PartnerBoardView, PartnerTarget} from '../systems/coop'
import type {PlanningActor, PlanningResult} from '../systems/regionalPlanning'
import type {DetourStoryId} from '../systems/detour/storyCatalog'
import type {AnimName, StoryAct, StoryLead, StoryPose, StorySnapshot, StorySnapshotBody} from './protocol'
import type {OnlineMapId} from './mapIdentity'
import type {AmbientSource} from './ambient'
import type {TheftTarget} from './theft'
export type {TheftSource, TheftTarget} from './theft'
import type * as T from 'three'

export type LocalPose = {x: number; y: number; z: number; yaw: number; vehicle: string; anim: AnimName; lead: string;
  room?: {door: number; index: number}}
export type CoopContext = {board: PartnerBoardView; target: PartnerTarget; actor: PlanningActor; result(r: PlanningResult | null): void}

export interface OnlineStoryBridge {
  available?(): boolean
  start(id: DetourStoryId, recover?: StorySnapshot): void | Promise<void>
  snapshot(): StorySnapshotBody | null
  mirror(snapshot: StorySnapshot, lead: StoryLead): void | Promise<void>
  peer(lead: StoryLead | null, pose?: StoryPose): void
  act(lead: StoryLead, act: StoryAct, pose: StoryPose | null): void
  close(): void
}

export interface GameBridge {
  /** Omit for the legacy map. Replica lobbies require this exact manifest revision. */
  map?(): OnlineMapId | undefined
  pose(): LocalPose
  world(): {hour: number; regional: boolean}
  setWorld(hour: number, regional: boolean): void
  /** True while the player is in the open world (not in menus). */
  playing(): boolean
  /** True once a session (new or continued) has started. */
  started(): boolean
  /** Starts or continues the single-player session so the player can enter the shared world. */
  play(): void
  /** Returns to the game from the online panel. */
  resume(): void
  teleport(x: number, z: number): void | Promise<void>
  toast(text: string): void
  releasePointer(): void
  ground(x: number, z: number): number
  theft?: {
    /** Remove the authoritative source on every peer except the winning player. */
    removed(target: TheftTarget): void
    cleared?(): void
  }
  coop(): CoopContext
  /** Applies a local online preset, or restores the current offline or story look. */
  avatar?(look: LeadAppearance | null): void
  cosmetics?(color: number | null, decal: number): void
  story?: OnlineStoryBridge
  /** Shared ambient world. `source` lists this client's nearby traffic, police and pedestrians (host
   * only). `suppress(true)` stops this client's own ambient traffic and pedestrians while the
   * host's puppets stand in for them; `suppress(false)` restores normal local behaviour. */
  ambient?: {source: AmbientSource; suppress(on: boolean): void}
}

export interface OnlineRuntime {
  /** Shows the online panel (optionally prefilled with a share code). */
  open(code?: string): void
  /** Fixed-step update from the game loop. */
  tick(dt: number): void
  /** Adds remote players to the existing actor batches. */
  draw(models: Models, camera: T.Camera, visible: (x: number, z: number, y?: number) => boolean): void
  /** Remote players for the minimap. */
  dots(): {x: number; z: number}[]
  /** Guest-only action. The transport attaches the current story, mission, and server-recorded pose. */
  storyAction(action: 'arrive' | 'talk' | 'choose' | 'ready', step: number, choice?: number): boolean
  nearbyTheft(x: number, z: number, range: number, accept?: (target: TheftTarget) => boolean): TheftTarget | null
  claimTheft(target: TheftTarget): Promise<boolean>
  restoreTheftSources(): void
  /** True while the runtime owns a lobby session, including during reconnect. */
  readonly inLobbySession: boolean
  readonly connected: boolean
}
