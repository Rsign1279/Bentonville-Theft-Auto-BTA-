import { readFile } from 'node:fs/promises';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions([EXTMeshoptCompression]).registerDependencies({ 'meshopt.decoder': MeshoptDecoder });
for (const f of process.argv.slice(2)) {
  const doc = await io.read(f);
  const prim = doc.getRoot().listMeshes()[0].listPrimitives()[0];
  const c = prim.getAttribute('COLOR_0'), n = c.getCount();
  const h = new Map(), v = [0, 0, 0, 0];
  for (let i = 0; i < n; i++) { c.getElement(i, v); const k = v.slice(0, 3).map(x => Math.round(x * 255 / 8) * 8).join(','); h.set(k, (h.get(k) || 0) + 1); }
  console.log(f, c.getComponentType(), c.getNormalized(), n, [...h.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([k, n]) => `${k}:${n}`).join(' '));
}
