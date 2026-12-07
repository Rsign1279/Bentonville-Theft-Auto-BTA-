import {campusBlocks} from './campuses'
import {communityInteriorPlan} from './communityInteriorPlan'
import type {InteriorDetail} from './interiorDetails'
import type {Room} from './interiors'
import {schoolInteriorPlan} from './schoolInteriorPlans'
import {shopInteriorPlan} from './shopInteriorPlans'
import {specialInteriorPlan} from './specialInteriorPlans'

export type InteriorSign = {
  label: string; x: number; y: number; z: number; w: number; h: number
  yaw?: number; ink?: string
}
export type InteriorSolid = readonly [minX: number, maxX: number, minZ: number, maxZ: number]
export type InteriorPerson = {
  x: number; z: number; yaw?: number
  action: 'read' | 'desk' | 'chat' | 'work' | 'stretch' | 'walk'
  to?: readonly [number, number]
}
export type InteriorPlan = {
  parts: readonly InteriorDetail[]
  signs?: readonly InteriorSign[]
  solids?: readonly InteriorSolid[]
  people: readonly InteriorPerson[]
}

const plans = new Map<Room, InteriorPlan>()

export function interiorPlanFor(room: Room): InteriorPlan {
  const existing = plans.get(room)
  if (existing) return existing
  const plan = room === 'commons' ? communityInteriorPlan() :
    room === 'tigerGym' || room === 'wolverineGym' ? schoolInteriorPlan(room) :
    room === 'shop' || room === 'diner' || room === 'roadhouse' || room === 'home' ||
    room === 'outfitter' || room === 'pool' || room === 'gym' ? shopInteriorPlan(room) : specialInteriorPlan(room)
  plans.set(room, plan)
  return plan
}

// A handful of original obstacles also protect activities loaded from older saves.
const legacySolids: Partial<Record<Room, readonly InteriorSolid[]>> = {
  shop: [[-8, -5.28, -5.45, 5.45], [5.28, 8, -5.45, 5.45], [-3.2, 3.2, -6.7, -4.25]],
  garage: [[-6.95, -1.65, -7.8, -5.25], [2.1, 7.3, -5.2, 3.6]],
  museum: [[-9.9, -5.7, .4, 2.6], [5.7, 9.9, .4, 2.6]],
  pool: [[-4.85, -1.75, .47, 2.33], [1.75, 4.85, .47, 2.33]],
}
const solids = new Map<Room, readonly InteriorSolid[]>()

export function interiorSolids(room: Room): readonly InteriorSolid[] {
  const existing = solids.get(room)
  if (existing) return existing
  const combined = [...(legacySolids[room] ?? []), ...(campusBlocks[room] ?? []), ...(interiorPlanFor(room).solids ?? [])]
  solids.set(room, combined)
  return combined
}
