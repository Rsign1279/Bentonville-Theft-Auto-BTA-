// Pass 33: trim the Auto Low tile (tiles/0_-1.glb) by removing one hidden sidewall ring (a third of the triangles) from each
// low-poly parked-vehicle tyre and street-furniture wheel. These wheels are 30-40 m from the walk route and the removed ring is
// the inner cap; the tread and outer sidewall remain. No geometry is added and no draw call changes.
// usage: node tools/p33-lowtile-wheels.mjs <tiles dir> <tileId>   (run once, after tools/p31-lowtile-trim.sh)
import { createHash } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { NodeIO, VertexLayout } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer';
const [dir, tile] = process.argv.slice(2);
await Promise.all([MeshoptDecoder.ready, MeshoptEncoder.ready]);
const io = new NodeIO().setVertexLayout(VertexLayout.SEPARATE).registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.decoder': MeshoptDecoder, 'meshopt.encoder': MeshoptEncoder });
const path = resolve(dir, `${tile}.glb`), doc = await io.read(path);
let removed = 0, wheels = 0;
const remaps = new Map(); // glTF node index -> Int32Array(old face -> new face or -1), for primitive[0] (what parked-actors.json addresses)
const allNodes = doc.getRoot().listNodes();
// Wheels are connected components of 36 triangles (parked-vehicle tyres, "markings") or 24 triangles (street-furniture wheels);
// the last third of each component's triangles is the inner cap ring and is dropped.
for (const nd of doc.getRoot().listNodes()) {
  const m = nd.getMesh(), group = nd.getExtras().group; if (!m || (group !== 'markings' && group !== 'streetscape')) continue;
  for (const p of m.listPrimitives()) {
    if (p.getMaterial()?.getName() !== 'Tire rubber') continue;
    const idx = p.getIndices(), src = idx.getArray(), n = p.getAttribute('POSITION').getCount(), par = Array.from({ length: n }, (_, i) => i);
    const find = a => { while (par[a] !== a) { par[a] = par[par[a]]; a = par[a]; } return a; };
    for (let i = 0; i < src.length; i += 3) { par[find(src[i + 1])] = find(src[i]); par[find(src[i + 2])] = find(src[i]); }
    const comp = new Map();
    for (let i = 0; i < src.length; i += 3) { const r = find(src[i]); (comp.get(r) ?? comp.set(r, []).get(r)).push(i); }
    const drop = new Set();
    for (const tris of comp.values()) {
      if (tris.length !== 36 && tris.length !== 24) continue;
      const ring = tris.length / 3; for (const t of tris.slice(tris.length - ring)) drop.add(t); wheels++; removed += ring;
    }
    if (!drop.size) continue;
    const out = new Uint32Array(src.length - drop.size * 3), map = new Int32Array(src.length / 3); let o = 0;
    for (let i = 0; i < src.length; i += 3) { if (drop.has(i)) { map[i / 3] = -1; continue; } map[i / 3] = o / 3; out.set(src.subarray(i, i + 3), o); o += 3; }
    if (m.listPrimitives()[0] === p) remaps.set(allNodes.indexOf(nd), map);
    idx.setArray(out);
  }
}
console.log(`${tile}: wheels ${wheels}, triangles removed ${removed}`);
if (!removed) process.exit(0);
const payload = await io.writeBinary(doc); await writeFile(path, payload);
const sha = createHash('sha256').update(payload).digest('hex');
const manifestPath = resolve(dir, '..', 'manifest.json'), text = await readFile(manifestPath, 'utf8');
const start = text.indexOf(`{"id":"${tile}",`); let depth = 0, end = start;
for (let i = start; i < text.length; i++) { if (text[i] === '{') depth++; else if (text[i] === '}' && --depth === 0) { end = i + 1; break; } }
const entry = JSON.parse(text.slice(start, end));
entry.bytes.near = payload.byteLength; entry.sha256.near = sha; entry.nearTriangles -= removed;
await writeFile(manifestPath, text.slice(0, start) + JSON.stringify(entry) + text.slice(end));
// Parked-car proxies are hidden by (node, face number); renumber those references for the compacted index buffers.
const parkedPath = resolve(dir, '..', 'parked-actors.json'), parked = JSON.parse(await readFile(parkedPath, 'utf8'));
let remapped = 0, dropped = 0;
for (const car of parked.cars) for (const sl of car.slices) {
  if (sl.tile !== tile) continue;
  for (const [node, faces] of Object.entries(sl.meshes)) {
    const map = remaps.get(Number(node)); if (!map) continue;
    const next = faces.filter(f => map[f] >= 0).map(f => map[f]); dropped += faces.length - next.length; remapped += next.length; sl.meshes[node] = next;
  }
}
await writeFile(parkedPath, JSON.stringify(parked));
console.log(`parked-actors.json: ${remapped} face references renumbered, ${dropped} dropped (removed cap triangles)`);
console.log('bytes', payload.byteLength, 'sha256', sha, 'manifest updated');
