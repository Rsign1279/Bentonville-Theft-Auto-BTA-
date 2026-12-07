import {regionalTrainingSite} from '../systems/regionalTraining'
import {campusList, lakeBellaVista} from './campuses'

export type TransitStop = { id: string; name: string; x: number; z: number }

export const transitName = 'Walton Link'

export const transitStops = [
  { id: 'walton-commons', name: 'Walton Commons', x: -371.2, z: 318 },
  { id: 'eighth-west', name: 'Eighth Street West', x: -279, z: 569.1 },
  { id: 'orchard-walk', name: 'Orchard Walk', x: -112, z: 470 },
  { id: 'maple-corner', name: 'Maple Corner', x: -172, z: 233 },
] as const satisfies readonly TransitStop[]

export const regionalLandmarks = [
  ...transitStops.map(stop => ({ x: stop.x, z: stop.z, name: `${stop.name} · Transit` })),
  { x: -416, z: -1314, name: 'Lake Wildlife Lookout' },
  { x: -997, z: 1035, name: 'Coler Woodland Lookout' },
  regionalTrainingSite,
  ...campusList.map(c => ({x: c.center.x, z: c.center.z, name: c.name})),
  {x: lakeBellaVista.center.x, z: lakeBellaVista.center.z, name: lakeBellaVista.name},
] as const
