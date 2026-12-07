import type {InteriorDetail} from './interiorDetails'
import {interiorPlanFor} from './interiorPlan'
import type {Room} from './interiors'

const civicRooms: ReadonlySet<Room> = new Set([
  'station', 'lobby', 'precinct', 'commons', 'tigerGym', 'wolverineGym', 'library', 'amazeum', 'thaden',
])

export function civicInteriorDetails(room: Room): readonly InteriorDetail[] {
  return civicRooms.has(room) ? interiorPlanFor(room).parts : []
}
