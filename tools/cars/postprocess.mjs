// Compress the raw car bodies written by build_cars.py --export (tools/cars/out/*.glb)
// into public/vehicles/: reorder for vertex-cache locality, quantize (KHR_mesh_quantization)
// and meshopt-compress (EXT_meshopt_compression), then write manifest.json with sizes.
//   node tools/cars/postprocess.mjs
import {NodeIO} from '@gltf-transform/core';
import {ALL_EXTENSIONS} from '@gltf-transform/extensions';
import {reorder, quantize, meshopt, prune} from '@gltf-transform/functions';
import {MeshoptEncoder, MeshoptDecoder} from 'meshoptimizer';
import {readFileSync, writeFileSync, readdirSync, mkdirSync, statSync} from 'node:fs';

const here = new URL('./', import.meta.url);
const rawDir = new URL('out/', here);
const outDir = new URL('../../public/vehicles/', here);
mkdirSync(outDir, {recursive: true});

// Per-file byte caps from the round-two plan.
export const CAPS = {car: 260 * 1024, wheel: 60 * 1024, bike: 40 * 1024};

await MeshoptEncoder.ready;
await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
  .registerDependencies({'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder});

const facts = JSON.parse(readFileSync(new URL('kinds.json', rawDir), 'utf8'));
const files = readdirSync(rawDir).filter(f => f.endsWith('.glb')).sort();
const sizes = {};
for (const file of files) {
  const doc = await io.read(new URL(file, rawDir).pathname);
  await doc.transform(
    prune(),
    reorder({encoder: MeshoptEncoder, target: 'size'}),
    // 14-bit positions (~0.3 mm over a car), 10-bit normals keep clear-coat highlights smooth,
    // COLOR_0 is already 8-bit (style id, door weight, AO) and stays exact.
    quantize({quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizationVolume: 'mesh'}),
    meshopt({encoder: MeshoptEncoder, level: 'high'}),
  );
  const target = new URL(file, outDir).pathname;
  await io.write(target, doc);
  const bytes = statSync(target).size;
  const cap = file === 'wheel.glb' ? CAPS.wheel : file === 'bike.glb' ? CAPS.bike : CAPS.car;
  sizes[file] = bytes;
  console.log(`${file.padEnd(12)} ${(bytes / 1024).toFixed(1).padStart(7)} KB (cap ${cap / 1024} KB)${bytes > cap ? '  OVER CAP' : ''}`);
  if (bytes > cap) process.exitCode = 1;
}

const STYLE = JSON.parse(readFileSync(new URL('styles.json', here), 'utf8'));
const kinds = {};
for (const [kind, info] of Object.entries(facts)) {
  if (kind.startsWith('_')) continue;
  const file = `${kind.toLowerCase()}.glb`;
  kinds[kind] = {file, bytes: sizes[file], ...info};
}
const manifest = {
  version: 1,
  license: 'CC0-1.0 (see LICENSES.md)',
  generator: 'tools/cars/build_cars.py + tools/cars/postprocess.mjs',
  axes: '+x = vehicle left (driver door is on -x), +y = up, +z = forward; metres; right-handed (glTF)',
  origin: 'ground plane (tyre contact, y=0) under the body centre; wheel centres at y=0.37 like the gameplay chassis',
  compression: 'KHR_mesh_quantization + EXT_meshopt_compression: load with GLTFLoader.setMeshoptDecoder; ' +
    'quantized meshes carry a node transform (scale/translation), so bake node.matrixWorld into the geometry before instancing',
  nodes: 'per car: body_lod0, glass_lod0, body_lod1, glass_lod1; wheel.glb: wheel_lod0, caliper_lod0, wheel_lod1, caliper_lod1',
  color0: {
    r: 'surface style id = round(R*255), see styles',
    g: 'driver-door weight: 1 on the driver door skin, its glass, frame, mirror and handle',
    b: 'baked ambient occlusion, 1 = open',
    a: 'reserved (1)',
  },
  door: 'rotate vertices with G>0.5 about the vertical axis through door.hinge by +openAngle radians (right-handed about +y); ' +
    'positive angles swing the door out toward -x, matching Vehicle.draw',
  wheel: {
    file: 'wheel.glb', bytes: sizes['wheel.glb'], radius: .36, width: .235,
    axis: 'axle along x, outer (styled) face toward +x, centre at the origin; spin about x; ' +
      'right-side wheels (flipped: true) are rotated 180 deg about y so the outer face points to -x; their spin sign flips',
    caliper: 'caliper_lodN stays fixed (does not spin) but steers with the wheel',
    tris: facts._wheel?.tris,
  },
  lodTriangleCaps: {lod0: 16000, lod1: 4500},
  ...(facts._bike ? {bike: {
    file: 'bike.glb', bytes: sizes['bike.glb'],
    use: 'round three: road and mountain bicycles for riders (not a gameplay kind). Frame nodes sit on the ground under the bottom ' +
      'bracket; place wheel_<trim> at wheels.rear / wheels.front and spin it about x; place crank at bottomBracket and spin it about x ' +
      '(the right pedal, on -x, points forward at crank 0). Seat, hand and bottom-bracket anchors are in bike space (+x left, +y up, +z forward).',
    ...facts._bike,
  }} : {}),
  styles: STYLE,
  kinds,
};
writeFileSync(new URL('manifest.json', outDir), JSON.stringify(manifest, null, 1) + '\n');
console.log(`wrote public/vehicles/manifest.json for ${Object.keys(kinds).join(', ')}`);
