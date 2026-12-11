// Round three, Package C: every object this package places on the ground,
// for tools/r3-keepout.test.mjs. Keep this module free of three.js imports so the
// test can bundle it; the package's own code builds its placements from layout.ts.
import type {KeepoutSite} from '../world/r3Sites';
import {placements} from './layout';

export const sites:readonly KeepoutSite[]=placements().map(p=>({
  x:p.x,z:p.z,radius:p.shape==='cylinder'?Math.max(p.w,p.d)/2:Math.hypot(p.w,p.d)/2,solid:p.solid,label:`${p.place} ${p.label}`,
}));
