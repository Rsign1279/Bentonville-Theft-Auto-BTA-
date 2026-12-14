import { streetJobs, type StreetJob, type StreetJobId, type StreetJobPoint, type StreetJobStage } from '../systems/streetJobs'

type Position = readonly [x: number, z: number]
type Route = { stages: readonly [Position, ...Position[]]; park?: { at: Position; yaw: number }; seconds?: number }

// Motor checkpoints use the exported lane centerlines and their explicit successor
// IDs. Foot checkpoints use public sidewalk segments outside protected sites.
const routes = {
  // SW 4th Street, 11658 → 11656 → 11654.
  'juniper-courier': { stages: [[371.48, -470.74], [422.55, -469.82]], park: { at: [371.48, -470.74], yaw: 1.521 } },
  // SE D Street, 25344 → 25346 → 25348 → 25350 → 25352 → 25354.
  'spoke-wagon': { stages: [[952, -477], [951.19, -340.49]], park: { at: [952, -477], yaw: -.04 } },
  // SE Henry Street, 29228 → 29282 → 29246.
  'sparrow-parts': { stages: [[1145.55, -698.99], [1080.34, -701.27], [1011.3, -703.68]] },
  // SW F Street, 11435 → 11437 → 11439 → 11441.
  'quick-turn': { stages: [[-159.47, -796.29], [-160.95, -714.26], [-165.35, -616.68]] },
  'blue-light-break': { stages: [[-228.94, -936.13]] }, // Sidewalk 4677, near the SW dispatch block.
  'tin-trail': { stages: [[1065.05, -612.06], [1123.64, -609.03], [1171.09, -606.43]] }, // Sidewalks 14092 and 14095.
  // South Main Street, 25572 → 25574 → 25576 → 25578 → 25580 → 25582 → 25584 → 25586.
  'bramble-sprint': { stages: [[556.03, -767.01], [554.91, -715.73], [553.86, -667.46], [551.01, -544.89]], seconds: 48 },
  'pocket-press': { stages: [[-125.99, -233.34], [-48.89, -229.45]] }, // Sidewalks 4366 and 4370.
  'kestrel-supply': { stages: [[669.8, -654.64], [673.92, -781.7]] }, // Sidewalk 12169.
} as const satisfies Record<StreetJobId, Route>

const relocate = (point: StreetJobPoint, [x, z]: Position): StreetJobPoint => ({ ...point, x, z })

/** The same jobs and save IDs as the legacy city, with a separate native map catalog. */
export const REPLICA_STREET_JOBS: readonly StreetJob[] = streetJobs.map((job: StreetJob) => {
  const route: Route = routes[job.id]
  const first = { ...job.stages[0], point: relocate(job.stages[0].point, route.stages[0]) }
  const rest: StreetJobStage[] = job.stages.slice(1).map((stage, i) => stage.kind === 'escape' ? stage :
    { ...stage, point: relocate(stage.point, route.stages[i + 1]) })
  const assignment = job.assignment && route.park ? { ...job.assignment,
    point: relocate(job.assignment.point, route.park.at), yaw: route.park.yaw } : undefined
  return { ...job, stages: [first, ...rest], assignment, timeLimit: route.seconds ?? job.timeLimit }
})
