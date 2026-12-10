// LOD generation with meshoptimizer. Importance is expressed by scaling positions of important vertices
// (face, hands) before simplification, so their geometric error counts more; the original vertices are kept.
import { MeshoptSimplifier } from 'meshoptimizer';

export async function ready() { await MeshoptSimplifier.ready; }

/**
 * mesh: { pos, nrm, uv, index, importance (Float32Array per vertex, >= 1) }
 * returns Uint32Array index buffer with <= targetTris triangles (best effort).
 */
export function simplifyMesh(mesh, targetTris, opts = {}) {
  const n = mesh.pos.length / 3;
  const cur = mesh.index.length / 3;
  if (cur <= targetTris) return mesh.index;
  const P = new Float32Array(n * 3);
  let cx = 0, cy = 0, cz = 0;
  for (let i = 0; i < n; i++) { cx += mesh.pos[i * 3]; cy += mesh.pos[i * 3 + 1]; cz += mesh.pos[i * 3 + 2]; }
  cx /= n; cy /= n; cz /= n;
  // Importance as a local scale about a per-vertex anchor would tear; instead scale the whole position
  // vector of important vertices about their own anchor point (opts.anchor) so neighbourhoods stay coherent.
  for (let i = 0; i < n; i++) {
    const s = mesh.importance ? mesh.importance[i] : 1;
    const a = mesh.anchor ? mesh.anchor.subarray(i * 3, i * 3 + 3) : [cx, cy, cz];
    for (let k = 0; k < 3; k++) P[i * 3 + k] = a[k] + (mesh.pos[i * 3 + k] - a[k]) * s;
  }
  const A = new Float32Array(n * 6);
  for (let i = 0; i < n; i++) {
    A[i * 6] = mesh.nrm[i * 3]; A[i * 6 + 1] = mesh.nrm[i * 3 + 1]; A[i * 6 + 2] = mesh.nrm[i * 3 + 2];
    A[i * 6 + 3] = mesh.uv[i * 2]; A[i * 6 + 4] = mesh.uv[i * 2 + 1];
    A[i * 6 + 5] = mesh.region ? mesh.region[i] : 0;
  }
  const w = opts.weights ?? [0.4, 0.4, 0.4, 1.5, 1.5, 4];
  const flags = opts.flags ?? [];
  let [best] = MeshoptSimplifier.simplifyWithAttributes(mesh.index, P, 3, A, 6, w, mesh.lock ?? null, targetTris * 3, 1, flags);
  if (best.length / 3 > targetTris) console.warn(`[simplify] ${cur} -> ${targetTris}: seams not kept (permissive pass)`);
  if (best.length / 3 > targetTris) {
    [best] = MeshoptSimplifier.simplifyWithAttributes(mesh.index, P, 3, A, 6, w, mesh.lock ?? null, targetTris * 3, 1, [...flags, 'Permissive']);
  }
  if (best.length / 3 > targetTris) console.warn(`[simplify] ${cur} -> ${targetTris}: sloppy fallback`);
  if (best.length / 3 > targetTris) [best] = MeshoptSimplifier.simplifySloppy(best, P, 3, null, targetTris * 3, 1);
  return best;
}
