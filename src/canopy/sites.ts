// Round three, Package A: every object this package places on the ground,
// for tools/r3-keepout.test.mjs. Keep this module free of three.js imports so the
// test can bundle it; the package's own code builds its placements from it.
import type {KeepoutSite} from '../world/r3Sites'
import {standTrees,streetTrees} from './standSites'
import {farScenery} from './scenerySites'

export const sites:readonly KeepoutSite[]=[
  // Forest-stand trees: the 40 nearest the player carry a solid trunk (h * .048).
  ...[...streetTrees,...standTrees].map(t=>({x:t.x,z:t.z,radius:+(t.trunk*.6).toFixed(3),solid:true,label:`${t.forest} ${t.species}`,
    ...(t.forest==='mainStreet'?{zone:'grate' as const}:{})})),
  // Visual-only scenery beyond the drivable plane (hills, farm, bluffs outside it).
  ...farScenery.map(s=>({x:s.x,z:s.z,radius:s.radius,solid:false,label:s.label})),
];
