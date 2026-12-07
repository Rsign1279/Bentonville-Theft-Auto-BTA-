import type {InteriorDetail} from './interiorDetails'
import {interiorPlanFor} from './interiorPlan'
import type {Room} from './interiors'

const commercialRooms: ReadonlySet<Room> = new Set([
  'shop', 'garage', 'museum', 'diner', 'roadhouse', 'gym', 'pool', 'home', 'outfitter',
])

export function mainInteriorDetails(room: Room): readonly InteriorDetail[] {
  return commercialRooms.has(room) ? interiorPlanFor(room).parts : []
}
