import type {LeadAppearance} from '../../entities/leadAppearance'
import type {RemasterVehiclePhysics} from '../../entities/remasterVehiclePhysics'
import type {Vehicle} from '../../entities/vehicle'
import type {RoadGraph} from '../../world/roadGraph'
import type {DetourMap} from './places'
import type {DetourActor} from './types'
import type {DetourRecordingPlayer} from './voices'

export type GroundPose = {x: number; z: number; yaw: number}
export type StoryPose = GroundPose & {health?: number; inVan?: boolean}

export interface DetourGame {
  readonly map?: DetourMap
  readonly graph: RoadGraph
  readonly physics: RemasterVehiclePhysics
  readonly car: Vehicle
  readonly software: boolean
  readonly verify: boolean
  readonly presentation: boolean
  readonly recordedVoice?: DetourRecordingPlayer
  /** Start loading the recorded clip for a cue that is likely to play next. */
  readonly prefetchVoice?: (id: string) => void
  storyVoiceEnabled(): boolean
  actor(): DetourActor
  ground(x: number, z: number): number
  move(x: number, z: number, toX: number, toZ: number, radius: number): {x: number; z: number}
  moveSupportingActor?(kind: 'tail' | 'escort', from: Readonly<GroundPose>, to: Readonly<GroundPose>): GroundPose
  place(pose: StoryPose): void
  appearance(look: LeadAppearance | null): void
  spawnVehicle(kind: 'van' | 'loaner', pose: StoryPose, damage: number): void
  clearVehicle(): void
  clearRoadClosures(exit: (x: number, z: number, yaw?: number) => StoryPose | null): void
  sendStoryAct(action: 'arrive' | 'talk' | 'choose' | 'ready', step: number, choice?: number): boolean
  hour(hour: number): void
  toast(text: string): void
  ring(): void
  pay(amount: number): void
  save(): void
  modal(open: boolean, lock?: boolean): void
  waypoint(x: number, z: number, name: string): void
  companionShadow(x: number, y: number, z: number, yaw: number): void
  drawCount(): number
  verifyDrive(x: number, z: number, yaw: number, speed: number): void
}
