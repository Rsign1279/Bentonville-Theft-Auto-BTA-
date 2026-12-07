/** The narrow seam between the game and the online module. game.ts implements GameBridge and
 * only ever holds an OnlineRuntime (or null), so single-player code never touches networking. */
import type {Models} from '../entities/models'
import type {PartnerBoardView, PartnerTarget} from '../systems/coop'
import type {PlanningActor, PlanningResult} from '../systems/regionalPlanning'
import type {AnimName} from './protocol'
import type * as T from 'three'

export type LocalPose = {x: number; y: number; z: number; yaw: number; vehicle: string; anim: AnimName; lead: string}
export type CoopContext = {board: PartnerBoardView; target: PartnerTarget; actor: PlanningActor; result(r: PlanningResult | null): void}

export interface GameBridge {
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
  teleport(x: number, z: number): void
  toast(text: string): void
  releasePointer(): void
  ground(x: number, z: number): number
  coop(): CoopContext
}

export interface OnlineRuntime {
  /** Shows the online panel (optionally prefilled with a share code). */
  open(code?: string): void
  /** Fixed-step update from the game loop. */
  tick(dt: number): void
  /** Adds remote players to the existing actor batches. */
  draw(models: Models, camera: T.Camera, visible: (x: number, z: number) => boolean): void
  /** Remote players for the minimap. */
  dots(): {x: number; z: number}[]
  readonly connected: boolean
}
