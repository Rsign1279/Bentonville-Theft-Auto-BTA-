export type StreetJobCategory = 'retrieval' | 'bike' | 'getaway' | 'pursuit' | 'collectibles' | 'race' | 'odd-job'
export type StreetJobPoint = { readonly x: number; readonly z: number; readonly name: string }
type RideRequirement = 'foot' | 'bike' | 'motor' | 'assignment'

type Checkpoint = {
  readonly kind: 'arrive' | 'interact' | 'collect' | 'claim'
  readonly point: StreetJobPoint
  readonly objective: string
  readonly prompt?: string
  readonly ride?: RideRequirement
  readonly radius: number
  readonly wanted?: number
}
type Escape = { readonly kind: 'escape'; readonly objective: string }
export type StreetJobStage = Checkpoint | Escape

export type StreetJobAssignment = {
  readonly point: StreetJobPoint
  readonly kind: 'Courier' | 'Wagon'
  readonly yaw: number
  readonly value: number
}

type JobDefinition = {
  readonly id: string
  readonly name: string
  readonly category: StreetJobCategory
  readonly description: string
  readonly payout: number
  readonly stages: readonly [Checkpoint, ...StreetJobStage[]]
  readonly assignment?: StreetJobAssignment
  readonly timeLimit?: number
}

const point = (x: number, z: number, name: string): StreetJobPoint => ({ x, z, name })
const arrive = (at: StreetJobPoint, objective: string, ride: RideRequirement, radius = 11): Checkpoint => ({
  kind: 'arrive', point: at, objective, ride, radius,
})
const interact = (at: StreetJobPoint, objective: string, prompt: string, ride: RideRequirement, wanted?: number): Checkpoint => ({
  kind: 'interact', point: at, objective, prompt, ride, radius: ride === 'foot' ? 3.2 : 9, wanted,
})
const collect = (at: StreetJobPoint, item: string): Checkpoint => ({
  kind: 'collect', point: at, objective: `Find ${item}`, prompt: `Collect ${item}`, ride: 'foot', radius: 3.2,
})
const claim = (at: StreetJobPoint, model: string): Checkpoint => ({
  kind: 'claim', point: at, objective: `Take the tagged ${model}`, ride: 'assignment', radius: 17,
})
const minimumEscapeDistance = 75
const escape: Escape = { kind: 'escape', objective: `Lose the patrol at least ${minimumEscapeDistance} m from the start` }

const courier = point(-211.8, 194, 'Juniper Dispatch Pickup')
const wagon = point(261.2, 287, 'Spoke Street Pickup')

/** Pickup and handoff points belong to fictional street jobs, away from landmark property. */
export const streetJobs = [
  {
    id: 'juniper-courier', name: 'Juniper Dispatch', category: 'retrieval', payout: 160,
    description: 'Take the marked Courier and deliver it to the curbside drop.',
    assignment: { point: courier, kind: 'Courier', yaw: Math.PI, value: 1250 },
    stages: [claim(courier, 'Courier'), arrive(point(-116, 291, 'Juniper Dispatch Drop'), 'Deliver the tagged Courier', 'assignment')],
  },
  {
    id: 'spoke-wagon', name: 'Spoke Street Swap', category: 'retrieval', payout: 225,
    description: 'Use the marked Wagon for the Tansy handoff.',
    assignment: { point: wagon, kind: 'Wagon', yaw: Math.PI, value: 2180 },
    stages: [claim(wagon, 'Wagon'), arrive(point(372, 326, 'Tansy Handoff'), 'Deliver the tagged Wagon', 'assignment')],
  },
  {
    id: 'sparrow-parts', name: 'Sparrow Parts Run', category: 'bike', payout: 100,
    description: 'Ride a bike or scooter through three stops on a parts route.',
    stages: [
      arrive(point(175, 304, 'Sparrow Pickup'), 'Bring a bike or scooter to the pickup', 'bike'),
      arrive(point(206, 388, 'Sparrow Corner'), 'Ride through the corner checkpoint', 'bike'),
      arrive(point(319, 388, 'Sparrow Parts Drop'), 'Finish the parts run on two wheels', 'bike'),
    ],
  },
  {
    id: 'quick-turn', name: 'Quick Turn Pickup', category: 'getaway', payout: 210,
    description: 'Stage a getaway with a motor vehicle, hit both stops, and lose the patrol.',
    stages: [
      interact(point(-356, -187, 'Quick Turn Dispatch'), 'Bring a car to the dispatch point', 'Start getaway', 'motor', 1),
      arrive(point(-412, -229, 'Quick Turn Corner'), 'Reach the first getaway checkpoint', 'motor'),
      arrive(point(-460, -116, 'Quick Turn Drop'), 'Reach the second getaway checkpoint', 'motor'),
      escape,
    ],
  },
  {
    id: 'blue-light-break', name: 'Blue Light Break', category: 'pursuit', payout: 175,
    description: 'Start with two wanted stars, get clear of the dispatch block, and escape patrol sight.',
    stages: [
      interact(point(-466, -196, 'Blue Light Dispatch'), 'Reach the challenge marker on foot', 'Start pursuit challenge', 'foot', 2),
      escape,
    ],
  },
  {
    id: 'tin-trail', name: 'Tin Trail Tokens', category: 'collectibles', payout: 85,
    description: 'Find three original street tokens on foot. Your collection is saved at each stop.',
    stages: [
      collect(point(782, 208, 'Wren Token'), 'the wren token'),
      collect(point(755, 247, 'Leaf Token'), 'the leaf token'),
      collect(point(668, 246, 'Cloud Token'), 'the cloud token'),
    ],
  },
  {
    id: 'bramble-sprint', name: 'Bramble Street Sprint', category: 'race', payout: 135, timeLimit: 48,
    description: 'Pass all three checkpoints in 48 seconds after you start the clock.',
    stages: [
      interact(point(174, 682, 'Bramble Start'), 'Bring a car to the sprint start', 'Start timed sprint', 'motor'),
      arrive(point(260, 682, 'Bramble Checkpoint One'), 'Drive through checkpoint one', 'motor'),
      arrive(point(373, 682, 'Bramble Checkpoint Two'), 'Drive through checkpoint two', 'motor'),
      arrive(point(586, 682, 'Bramble Finish'), 'Cross the finish before time runs out', 'motor'),
    ],
  },
  {
    id: 'pocket-press', name: 'Pocket Press Drop', category: 'odd-job', payout: 65,
    description: 'Carry a package of prints between two fictional curbside work crews.',
    stages: [
      interact(point(-715, 594, 'Pocket Press Pickup'), 'Meet the print crew at the curb', 'Collect the print package', 'foot'),
      interact(point(-704, 649, 'Pocket Press Receiver'), 'Bring the package to the receiver', 'Hand over the package', 'foot'),
    ],
  },
  {
    id: 'kestrel-supply', name: 'Kestrel Supply Walk', category: 'odd-job', payout: 55,
    description: 'Pick up paper supplies and bring them to the sidewalk crew.',
    stages: [
      interact(point(-221, 353, 'Kestrel Pickup'), 'Find the supply package', 'Collect paper supplies', 'foot'),
      interact(point(-222, 418, 'Kestrel Receiver'), 'Bring the supplies to the sidewalk crew', 'Deliver paper supplies', 'foot'),
    ],
  },
] as const satisfies readonly JobDefinition[]

export type StreetJobId = typeof streetJobs[number]['id']
export type StreetJob = JobDefinition & { readonly id: StreetJobId }
const twoWheelKinds = new Set(['Bike', 'Scooter'])
const motorKinds = new Set(['Courier', 'Wagon', 'Sprint', 'GT', 'Patrol', 'Pickup', 'Bus'])

export interface StreetJobActor {
  x: number
  z: number
  vehicleKind?: string
  jobVehicle?: boolean
  stars: number
  escaped?: boolean
  interact?: boolean
  checkpointAllowed?: boolean
}

type Progress = { id: StreetJobId; stage: number; timeLeft: number | null; seenPursuit: boolean; escaped: boolean }
export type StreetJobsSave = { version: 1; completed: StreetJobId[]; active: Progress | null }
export type StreetJobChange = { job: StreetJobId; payout: number; checkpoint: true; wanted?: number; failed?: true }
export type StreetJobRow = {
  id: StreetJobId
  name: string
  category: StreetJobCategory
  description: string
  payout: number
  value?: number
  location: StreetJobPoint
  status: 'available' | 'active' | 'completed'
  progress: string
}
export type StreetJobRun = {
  id: StreetJobId
  name: string
  category: StreetJobCategory
  stage: StreetJobStage
  stageIndex: number
  objective: string
  target: StreetJobPoint | null
  assignment?: StreetJobAssignment
  timeLeft: number | null
}
export type StreetJobsView = { rows: StreetJobRow[]; active: StreetJobRun | null }

function record(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
}

function needsEscape(job: StreetJob) {
  return job.category === 'pursuit' || job.category === 'getaway'
}

function matchesRide(actor: StreetJobActor, requirement?: RideRequirement) {
  const kind = actor.vehicleKind || ''
  switch (requirement) {
    case 'foot': return !kind
    case 'bike': return twoWheelKinds.has(kind)
    case 'motor': return motorKinds.has(kind)
    case 'assignment': return !!kind && actor.jobVehicle === true
    default: return true
  }
}

function atCheckpoint(actor: StreetJobActor, stage: Checkpoint) {
  return actor.checkpointAllowed !== false &&
    (actor.x - stage.point.x) ** 2 + (actor.z - stage.point.z) ** 2 <= stage.radius ** 2 && matchesRide(actor, stage.ride)
}

function newRun(id: StreetJobId): Progress {
  return { id, stage: 0, timeLeft: null, seenPursuit: false, escaped: false }
}

export class StreetJobs {
  private readonly completed = new Set<StreetJobId>()
  private readonly jobsById: ReadonlyMap<string, StreetJob>
  private progress: Progress | null = null

  constructor(private readonly catalog: readonly StreetJob[] = streetJobs) {
    this.jobsById = new Map(catalog.map(job => [job.id, job]))
  }

  definition(id: string) { return this.jobsById.get(id) }

  get active(): StreetJobRun | null {
    const state = this.progress
    if (!state) return null
    const job = this.jobsById.get(state.id)!
    const stage = job.stages[state.stage]
    const timeLeft = state.timeLeft === null ? null : Math.ceil(state.timeLeft)
    return {
      id: job.id, name: job.name, category: job.category, stage, stageIndex: state.stage,
      objective: timeLeft === null ? stage.objective : `${stage.objective} · ${timeLeft}s`,
      target: stage.kind === 'escape' ? null : stage.point, assignment: job.assignment, timeLeft,
    }
  }

  view(): StreetJobsView {
    const active = this.active
    const rows = this.catalog.map((job): StreetJobRow => {
      const status = this.completed.has(job.id) ? 'completed' : active?.id === job.id ? 'active' : 'available'
      return {
        id: job.id, name: job.name, category: job.category, description: job.description,
        payout: job.payout, value: job.assignment?.value, status, location: job.stages[0].point,
        progress: status === 'completed' ? 'Complete' : status === 'active' ? `${active!.stageIndex} / ${job.stages.length} checkpoints` : '',
      }
    })
    return { rows, active }
  }

  start(id: string) {
    const job = this.jobsById.get(id)
    if (!job || this.progress || this.completed.has(job.id)) return false
    this.progress = newRun(job.id)
    return true
  }

  cancel() {
    if (!this.progress) return false
    this.progress = null
    return true
  }

  interrupt(): StreetJobChange | null {
    const state = this.progress
    if (!state?.stage) return null
    const job = this.jobsById.get(state.id)!
    return needsEscape(job) || job.timeLimit ? this.fail(job.id) : null
  }

  approach(actor: StreetJobActor) {
    const state = this.progress
    const stage = state && this.jobsById.get(state.id)!.stages[state.stage]
    if (!stage || (stage.kind !== 'interact' && stage.kind !== 'collect') || !atCheckpoint(actor, stage)) return ''
    return stage.prompt ?? ''
  }

  update(dt: number, actor: StreetJobActor): StreetJobChange | null {
    const state = this.progress
    if (!state || !Number.isFinite(actor.x) || !Number.isFinite(actor.z)) return null
    const job = this.jobsById.get(state.id)!
    const stage = job.stages[state.stage]
    if (state.timeLeft !== null && Number.isFinite(dt) && dt > 0) {
      state.timeLeft -= dt
      if (state.timeLeft <= 0) return this.fail(job.id)
    }
    let escapeCheckpoint: StreetJobChange | null = null
    if (state.stage > 0 && needsEscape(job) && !state.escaped) {
      if (actor.stars > 0) state.seenPursuit = true
      if (state.seenPursuit && actor.stars === 0) {
        const start = job.stages[0].point
        if (!actor.escaped || Math.hypot(actor.x - start.x, actor.z - start.z) < minimumEscapeDistance) return this.fail(job.id)
        state.escaped = true
        escapeCheckpoint = { job: job.id, payout: 0, checkpoint: true }
      }
    }
    if (stage.kind === 'escape') {
      return state.escaped && actor.stars === 0 && actor.checkpointAllowed !== false ? this.advance(job) : escapeCheckpoint
    }
    if (!atCheckpoint(actor, stage)) return escapeCheckpoint
    if ((stage.kind === 'interact' || stage.kind === 'collect') && actor.interact !== true) return escapeCheckpoint
    if (stage.kind === 'claim' && job.assignment?.kind !== actor.vehicleKind) return null
    return this.advance(job, stage.wanted)
  }

  save(): StreetJobsSave {
    return { version: 1, completed: [...this.completed], active: this.progress && { ...this.progress } }
  }

  load(raw: unknown) {
    this.completed.clear()
    this.progress = null
    const data = record(raw)
    if (data?.version !== 1) return
    if (Array.isArray(data.completed)) {
      for (const job of this.catalog) if (data.completed.includes(job.id)) this.completed.add(job.id)
    }
    const saved = record(data.active)
    const job = typeof saved?.id === 'string' && this.jobsById.get(saved.id)
    if (!saved || !job || this.completed.has(job.id)) return
    const stage = saved.stage
    if (typeof stage !== 'number' || !Number.isInteger(stage) || stage < 0 || stage >= job.stages.length) return
    const started = stage > 0
    let timeLeft: number | null = null
    if (started && job.timeLimit) {
      if (typeof saved.timeLeft !== 'number' || !Number.isFinite(saved.timeLeft) || saved.timeLeft <= 0) return
      timeLeft = Math.min(job.timeLimit, saved.timeLeft)
    }
    const seenPursuit = started && needsEscape(job) && saved.seenPursuit === true
    this.progress = { id: job.id, stage, timeLeft, seenPursuit, escaped: seenPursuit && saved.escaped === true }
  }

  private advance(job: StreetJob, wanted?: number): StreetJobChange {
    const state = this.progress!
    state.stage++
    if (state.stage === job.stages.length) {
      this.completed.add(job.id)
      this.progress = null
      return { job: job.id, payout: job.payout, checkpoint: true }
    }
    if (state.stage === 1 && job.timeLimit) state.timeLeft = job.timeLimit
    return { job: job.id, payout: 0, checkpoint: true, ...(wanted ? { wanted } : {}) }
  }

  private fail(id: StreetJobId): StreetJobChange {
    this.progress = null
    return { job: id, payout: 0, checkpoint: true, failed: true }
  }
}
