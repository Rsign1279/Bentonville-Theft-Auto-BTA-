import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFile} from 'node:fs/promises';

const root = new URL('../public/replica/v1/', import.meta.url);
const hash = bytes => createHash('sha256').update(bytes).digest('hex');
const manifestBytes = await readFile(new URL('manifest.json', root));
assert.equal(hash(manifestBytes), '735e6bb681c5ce8be1b06758c94b93841ae9603ec4bfab30207645b9f3745565');
const manifest = JSON.parse(manifestBytes);
assert.equal(manifest.schema, 'bentonville-stream/1');
assert.equal(manifest.id, 'bta6-1c53c2cf925054341eb0');
assert.equal(manifest.tiles.length, 155);
assert.equal(manifest.spawns.length, 8);
assert.equal(manifest.rooms, 61_087);

const counts = {roads: 15_067, lanes: 31_353, sidewalks: 16_782, controls: 527, water: 18_402, doors: 19_367};
assert.deepEqual(manifest.counts, counts);
const observed = Object.fromEntries(Object.keys(counts).map(layer => [layer, new Set()]));
const tileIds = new Set();
const surveyShells = new Map();
const replaceable = new Set(['buildings','infill','skyline']);
let colliders = 0;
let size = manifestBytes.byteLength;
let rooms = 0;

function readModel(bytes, file) {
  assert.equal(bytes.toString('ascii', 0, 4), 'glTF', `Bad GLB header in ${file}`);
  assert.equal(bytes.readUInt32LE(4), 2, `Unsupported GLB version in ${file}`);
  assert.equal(bytes.readUInt32LE(8), bytes.byteLength, `Bad GLB length in ${file}`);
  assert.equal(bytes.toString('ascii', 16, 20), 'JSON', `Missing GLB JSON chunk in ${file}`);
  const model = JSON.parse(bytes.toString('utf8', 20, 20 + bytes.readUInt32LE(12)));
  for (const asset of [...(model.images ?? []), ...(model.buffers ?? [])]) {
    assert.equal(asset.uri, undefined, `External asset reference in ${file}`);
  }
  return model;
}

for (const tile of manifest.tiles) {
  const {id} = tile;
  assert.match(id, /^-?\d+_-?\d+$/);
  assert.equal(id, `${tile.i}_${tile.j}`);
  assert.ok(!tileIds.has(id), `Repeated tile ${id}`);
  tileIds.add(id);
  const paths = {near: `tiles/${id}.glb`, far: `tiles/${id}.far.glb`, collision: `tiles/${id}.col`, data: `navigation/${id}.json`};
  for (const [kind, file] of Object.entries(paths)) {
    assert.equal(tile[kind], file);
    const bytes = await readFile(new URL(file, root));
    assert.equal(bytes.byteLength, tile.bytes[kind], `Wrong byte length for ${file}`);
    assert.equal(hash(bytes), tile.sha256[kind], `Wrong SHA-256 for ${file}`);
    size += bytes.byteLength;
    if (kind === 'data') {
      const data = JSON.parse(bytes);
      assert.equal(data.id, id);
      for (const [layer, ids] of Object.entries(observed)) {
        for (const entry of data[layer]) {
          if (layer === 'doors' && !ids.has(entry.id)) rooms += entry.rooms.length;
          ids.add(entry.id);
        }
      }
    } else if (kind === 'collision') {
      const vertices = bytes.readUInt32LE(0);
      const triangles = bytes.readUInt32LE(4);
      assert.equal(bytes.byteLength, 8 + 12 * (vertices + triangles), `Malformed collision file ${file}`);
      let first = 0;
      for (const [start, count] of Object.values(tile.ranges).sort((a, b) => a[0] - b[0])) {
        assert.equal(first, start, `Collision range gap in ${file}`);
        assert.ok(Number.isInteger(count) && count > 0, `Invalid collision range in ${file}`);
        first += count;
        colliders++;
      }
      assert.equal(first, triangles, `Incomplete collision ranges in ${file}`);
    } else {
      const model = readModel(bytes,file);
      const eligible=new Map();
      for(const node of model.scenes[model.scene??0].nodes){
        const source=model.nodes[node];
        if(!replaceable.has(source.extras?.group))continue;
        const primitives=model.meshes[source.mesh]?.primitives;
        const indices=primitives?.length===1?primitives[0].indices:undefined;
        eligible.set(node,indices===undefined?undefined:model.accessors[indices].count/3);
      }
      surveyShells.set(`${id}:${kind}`,eligible);
    }
  }
}

assert.equal(rooms, manifest.rooms);
assert.equal(colliders, 632);
assert.deepEqual(Object.fromEntries(Object.entries(observed).map(([layer, ids]) => [layer, ids.size])), counts);
for (const doc of ['BTA6.md', 'CREDITS.md', 'SOURCES.md']) {
  const bytes = await readFile(new URL(doc, root));
  assert.ok(bytes.toString().includes('OpenStreetMap'), `Missing map attribution in ${doc}`);
  size += bytes.byteLength;
}

console.log(`PASS ${manifest.id} · 155 tiles · 310 GLBs · ${colliders} collision groups · ${counts.doors} doors · ${rooms} room entries · ${size} bytes`);

for(const [layer,versionKey,meshGroup] of [
  ['architecture','architectureVersion','replica_architecture'],
  ['parcels','parcelVersion','replica_parcels'],
]){
  const index=JSON.parse(await readFile(new URL(`${layer}/index.json`,root),'utf8'));
  assert.equal(index.version,1);
  const counts={near:0,far:0};
  let layerBytes=0;
  for(const [tile,receipts] of Object.entries(index.tiles)){
    assert.ok(tileIds.has(tile),`${layer} references an unknown tile ${tile}`);
    for(const [lod,receipt] of Object.entries(receipts)){
      assert.ok(lod==='near'||lod==='far',`${layer} has an unknown LOD ${lod}`);
      const file=`${layer}/${tile}${lod==='far'?'.far':''}.glb`;
      const bytes=await readFile(new URL(file,root));
      assert.equal(bytes.byteLength,receipt.bytes,`Wrong byte length for ${file}`);
      assert.equal(hash(bytes),receipt.sha256,`Wrong SHA-256 for ${file}`);
      const model=readModel(bytes,file);
      const scene=model.scenes[model.scene??0];
      assert.equal(scene.extras[versionKey],1);
      assert.ok(model.meshes.length>0,`Empty ${file}`);
      assert.ok(model.nodes.filter(node=>node.mesh!==undefined).every(node=>node.extras?.group===meshGroup));
      if(layer==='architecture'){
        const ids=scene.extras.sourceNodes;
        const eligible=surveyShells.get(`${tile}:${lod}`);
        assert.ok(ids.length>0&&new Set(ids).size===ids.length&&ids.every(id=>eligible.has(id)),
          `Bad replacement scope for ${file}`);
        for(const [id,ordinals] of Object.entries(scene.extras.sourceCuts??{})){
          const available=eligible.get(Number(id));
          assert.ok(/^(?:0|[1-9]\d*)$/.test(id)&&ids.includes(Number(id))&&Number.isInteger(available)&&
            Array.isArray(ordinals)&&ordinals.length>0&&ordinals.length<available&&
            ordinals.every((face,at)=>Number.isSafeInteger(face)&&face>=0&&face<available&&(at===0||ordinals[at-1]<face)),
          `Bad authored facade selection for ${file}`);
        }
      }
      counts[lod]++;
      layerBytes+=bytes.byteLength;
    }
  }
  assert.ok(counts.near>0&&counts.far>0,`${layer} must supply both LOD levels`);
  console.log(`PASS ${layer} · ${counts.near} near and ${counts.far} far GLBs · ${layerBytes} bytes`);
}
