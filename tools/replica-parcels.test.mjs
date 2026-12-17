import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { resolve, sep } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression } from '@gltf-transform/extensions';
import { MeshoptDecoder } from 'meshoptimizer';

const replica = new URL('../public/replica/v1/', import.meta.url);
const stagedDirectory = process.env.PARCEL_TEST_DIRECTORY;
const directory = stagedDirectory ? pathToFileURL(resolve(stagedDirectory) + sep) : new URL('parcels/', replica);
const manifest = JSON.parse(await readFile(new URL('manifest.json', replica), 'utf8'));
const index = JSON.parse(await readFile(new URL('index.json', directory), 'utf8'));
const tiles = new Map(manifest.tiles.map(tile => [tile.id, tile]));
const namedCoverage = ['1_0', '0_-1', '-1_-1', '-2_-1', '0_-2', '1_-2'];
const authoredAerialGround = new Set(['0_-1', '1_0', '-1_-1']);
const io = new NodeIO().registerExtensions([EXTMeshoptCompression])
  .registerDependencies({ 'meshopt.decoder': MeshoptDecoder });

function pathFor(tile, lod) {
  return `${tile}${lod === 'far' ? '.far' : ''}.glb`;
}

test('parcel receipts cover both LODs, match file hashes and have no stale files', async () => {
  assert.equal(index.version, 1);
  for (const tile of namedCoverage) {
    assert.ok(index.tiles[tile], `missing standard-camera tile ${tile}`);
  }
  const expected = ['index.json'];
  for (const [id, record] of Object.entries(index.tiles)) {
    assert.ok(tiles.has(id), `unknown tile ${id}`);
    assert.deepEqual(Object.keys(record).sort(), ['far', 'near']);
    for (const [lod, file] of Object.entries(record)) {
      const path = pathFor(id, lod);
      expected.push(path);
      const bytes = await readFile(new URL(path, directory));
      assert.equal(bytes.length, file.bytes, path);
      assert.equal(createHash('sha256').update(bytes).digest('hex'), file.sha256, path);
      assert.ok(bytes.length < 3_000_000, path);
    }
  }
  assert.deepEqual((await readdir(directory)).sort(), expected.sort());
});

test('baked parcels are one streamed draw per tile with matching world bounds and lighter far detail', async () => {
  await MeshoptDecoder.ready;
  const partCounts = new Map();
  for (const [id, lods] of Object.entries(index.tiles)) {
    const { i, j } = tiles.get(id);
    const [x, z] = [manifest.origin[0] + manifest.size * i, manifest.origin[1] + manifest.size * j];
    const triangles = {};
    for (const lod of Object.keys(lods)) {
      const label = `${id} ${lod}`;
      const doc = await io.readBinary(await readFile(new URL(pathFor(id, lod), directory)));
      const root = doc.getRoot();
      const [scene] = root.listScenes();
      assert.equal(scene.getExtras().parcelVersion, 1, label);
      assert.equal(root.listMeshes().length, 1, label);
      assert.equal(root.listTextures().length, lod === 'near' ? 1 : 0, label);
      const [node] = scene.listChildren();
      assert.deepEqual(node.getTranslation(), [0, 0, 0], label);
      assert.deepEqual(node.getScale(), [1, 1, 1], label);
      assert.equal(node.getExtras().group, 'replica_parcels', label);
      const mesh = node.getMesh();
      assert.equal(mesh.getExtras().group, 'replica_parcels', label);
      assert.equal(mesh.listPrimitives().length, 1, label);
      if (authoredAerialGround.has(id)) {
        assert.ok(mesh.getExtras().parts['mown lawn'] > 0, `${label} includes authored aerial ground`);
      }
      if (lod === 'near') partCounts.set(id, mesh.getExtras().parts);
      const [surface] = mesh.listPrimitives();
      const xyz = surface.getAttribute('POSITION').getArray();
      for (let at = 0; at < xyz.length; at += 3) {
        const [px, py, pz] = xyz.subarray(at, at + 3);
        assert.ok(Number.isFinite(py), label);
        assert.ok(px >= x - .1 && px <= x + manifest.size + .1, label);
        assert.ok(pz >= z - .1 && pz <= z + manifest.size + .1, label);
      }
      const indices = surface.getIndices().getArray();
      assert.ok(indices.every(index => index < xyz.length / 3), label);
      assert.ok(indices.length > 0 && indices.length % 3 === 0, label);
      triangles[lod] = indices.length / 3;
    }
    assert.ok(triangles.far <= triangles.near, id);
  }
  const market = partCounts.get('1_0');
  const homes = partCounts.get('-1_-1');
  const crystalCourt = partCounts.get('1_-2');
  assert.ok(market.asphalt > 0 && market.paint > 0 && market.garden > 0 && market.edge > 0);
  assert.ok(market.meadow > 100, 'The path-bounded Market meadow has both aerial and street treatments');
  assert.ok(homes.concrete > 0 && homes.gravel > 0 && homes.turf > 0);
  for (const id of ['-1_-1', '-2_-1']) {
    const neighborhood = partCounts.get(id);
    for (const kind of ['residential lawn', 'residential bed', 'residential court']) {
      assert.ok(neighborhood[kind] > 0, `${id} ${kind}`);
    }
  }
  assert.ok(crystalCourt.paint > 500 && crystalCourt.edge > 500 && crystalCourt.garden > 1_000,
    'The east museum approach includes the planted parking courts and graded verges');
});

function coverageAt(xyz, indices) {
  const cells = new Map();
  const cellSize = 16;
  for (let at = 0; at < indices.length; at += 3) {
    const offsets = [indices[at], indices[at + 1], indices[at + 2]].map(index => index * 3);
    const xs = offsets.map(index => xyz[index]), zs = offsets.map(index => xyz[index + 2]);
    for (let i = Math.floor(Math.min(...xs) / cellSize); i <= Math.floor(Math.max(...xs) / cellSize); i++) {
      for (let j = Math.floor(Math.min(...zs) / cellSize); j <= Math.floor(Math.max(...zs) / cellSize); j++) {
        const key = `${i}:${j}`;
        const records = cells.get(key) ?? [];
        records.push([xs, zs]);
        cells.set(key, records);
      }
    }
  }
  return ([x, z], includeTriangleEdges = false) => {
    const key = `${Math.floor(x / cellSize)}:${Math.floor(z / cellSize)}`;
    for (const [xs, zs] of cells.get(key) ?? []) {
      const side = (i, j) => (x - xs[i]) * (zs[j] - zs[i]) - (z - zs[i]) * (xs[j] - xs[i]);
      const edges = [side(0, 1), side(1, 2), side(2, 0)];
      const tolerance = includeTriangleEdges ? -.0001 : .0001;
      if (edges.every(value => value > tolerance) || edges.every(value => value < -tolerance)) return true;
    }
    return false;
  };
}

test('parcel geometry leaves sampled roadways, sidewalks, entrance approaches and spawn positions open', async () => {
  await MeshoptDecoder.ready;
  let samples = 0;
  for (const id of namedCoverage) {
    const tile = tiles.get(id);
    const doc = await io.readBinary(await readFile(new URL(pathFor(id, 'near'), directory)));
    const [mesh] = doc.getRoot().listMeshes();
    const [surface] = mesh.listPrimitives();
    const covered = coverageAt(surface.getAttribute('POSITION').getArray(), surface.getIndices().getArray());
    const nav = JSON.parse(await readFile(new URL(tile.data, replica), 'utf8'));
    for (const { a, b } of [...nav.roads, ...nav.sidewalks]) {
      for (const t of [.17, .48, .83]) {
        const point = [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
        assert.ok(!covered(point), `${id} parcel covers a road or sidewalk at ${point}`);
        samples++;
      }
    }
    for (const { point: [x, , z], normal: [nx, nz], key } of nav.doors) {
      for (const distance of [0, 1.5, 4.5]) {
        assert.ok(!covered([x + nx * distance, z + nz * distance]), `${id} parcel covers door ${key}`);
        samples++;
      }
    }
    for (const spawn of manifest.spawns) {
      assert.ok(!covered(spawn.at), `${id} parcel covers spawn ${spawn.id}`);
    }
  }
  assert.ok(samples > 2_000, 'Sample the shipped navigation, including the square, Market and neighborhoods');
});

test('both parcel LODs cover the new forecourts and keep SE J navigation open', async () => {
  await MeshoptDecoder.ready;
  // Sample the west deck, SE J service courts and the two graded parcels
  // north of 8th Street. The adjoining street and path stay open.
  const surfaces = [[1272, -122], [1431, 57], [1444, 101], [1468, 92],
    [1514, 56], [1537, 89], [1551, 91], [1608, 68], [1651, 67],
    [1547, -140], [1569, -93], [1560, -39], [1542, -151], [1567, -99], [1479, 97],
    [1467, 83], [1477, 91], [1480, 103], [1496, 94]];
  const nav = JSON.parse(await readFile(new URL(tiles.get('1_0').data, replica), 'utf8'));
  const reservedIds = new Set([1421461535, 1419028340]);
  const reservedWays = [...nav.roads, ...nav.sidewalks].filter(way => reservedIds.has(way.way));
  assert.deepEqual(new Set(reservedWays.map(way => way.way)), reservedIds);
  // OSM way 896775977 is not included in the archive navigation.
  const mappedDrive = [[1519.37, -57.12], [1521.18, -96.96], [1522.98, -136.81],
    [1562.72, -135.60], [1589.30, -134.70]];
  for (const lod of ['near', 'far']) {
    const doc = await io.readBinary(await readFile(new URL(pathFor('1_0', lod), directory)));
    const [mesh] = doc.getRoot().listMeshes();
    const [surface] = mesh.listPrimitives();
    const graded = mesh.getExtras().parts['scraped yard'];
    assert.ok(graded > 90 && graded <= (lod === 'near' ? 1_200 : 800), `${lod} graded yard triangle budget`);
    if (lod === 'near') assert.deepEqual(surface.getMaterial().getNormalTexture().getSize(), [64, 64]);
    const covered = coverageAt(surface.getAttribute('POSITION').getArray(), surface.getIndices().getArray());
    // A point on a terrain facet seam belongs to the parcel on either side.
    for (const point of surfaces) assert.ok(covered(point, true), `${lod} needs a parcel surface at ${point}`);
    for (const point of mappedDrive) assert.ok(!covered(point), `${lod} mapped driveway must remain open at ${point}`);
    for (const { a, b } of reservedWays) {
      const point = a.map((value, i) => (value + b[i]) / 2);
      assert.ok(!covered(point), `${lod} surveyed route must remain open at ${point}`);
    }
  }
});

test('South Main frontage reserves the authored sidewalk aprons and opposite curb', async () => {
  await MeshoptDecoder.ready;
  const points = [
    [555.54, -915.69], [555.80, -914.72], [556.45, -917.51],
    [569.01, -914.82], [568.56, -913.45], [568.17, -912.58],
    [555.73, -962.63], [554.94, -968.39], [554.87, -971.02], [554.75, -972.35], [554.85, -973.59],
  ];
  for (const lod of ['near', 'far']) {
    const receipt = index.tiles['0_-1'][lod];
    const bytes = await readFile(new URL(pathFor('0_-1', lod), directory));
    assert.equal(bytes.length, receipt.bytes, lod);
    assert.equal(createHash('sha256').update(bytes).digest('hex'), receipt.sha256, lod);
    const document = await io.readBinary(bytes);
    const [mesh] = document.getRoot().listMeshes();
    const [surface] = mesh.listPrimitives();
    const covered = coverageAt(surface.getAttribute('POSITION').getArray(), surface.getIndices().getArray());
    for (const point of points) assert.ok(!covered(point), `${lod} parcel covers South Main frontage at ${point}`);
  }
});

test('Northwest J frontage keeps the surveyed garden next to the authored sidewalk', async () => {
  await MeshoptDecoder.ready;
  const points = [
    [-813.04, -1182.05], [-812.38, -1182.08], [-812.04, -1183.13],
    [-814.19, -1184.55], [-813.78, -1185.65], [-811.50, -1183.42],
    [-797.48, -1240.14], [-796.95, -1239.38], [-796.27, -1238.74], [-792.10, -1247.71], [-796.15, -1237.03],
  ];
  for (const lod of ['near', 'far']) {
    const bytes = await readFile(new URL(pathFor('-1_-1', lod), directory));
    assert.equal(createHash('sha256').update(bytes).digest('hex'), index.tiles['-1_-1'][lod].sha256);
    const document = await io.readBinary(bytes);
    const [mesh] = document.getRoot().listMeshes();
    const [surface] = mesh.listPrimitives();
    const covered = coverageAt(surface.getAttribute('POSITION').getArray(), surface.getIndices().getArray());
    for (const point of points) assert.ok(!covered(point), `${lod} parcel covers the Northwest J garden at ${point}`);
  }
});

test('the Northwest J driveway keeps the shaded side lawn in both parcel LODs', async () => {
  await MeshoptDecoder.ready;
  const lawn = [[-793.1, -1225.1], [-791.1, -1225.1], [-789.1, -1225.1], [-787.1, -1225.1]];
  for (const lod of ['near', 'far']) {
    const doc = await io.readBinary(await readFile(new URL(pathFor('-1_-1', lod), directory)));
    const [surface] = doc.getRoot().listMeshes()[0].listPrimitives();
    const covered = coverageAt(surface.getAttribute('POSITION').getArray(), surface.getIndices().getArray());
    for (const point of lawn) assert.ok(!covered(point), `${lod} lifted parcel covers the driveway lawn at ${point}`);
  }
});
