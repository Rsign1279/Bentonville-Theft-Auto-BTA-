// Round three, Package B: every object this package places on the ground,
// for tools/r3-keepout.test.mjs. Keep this module free of three.js imports so the
// test can bundle it; the package's own code may build its placements from it.
import type {KeepoutSite} from '../world/r3Sites';

export const sites:readonly KeepoutSite[]=[];
