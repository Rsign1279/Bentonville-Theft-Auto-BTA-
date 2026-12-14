import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFile, writeFile} from 'node:fs/promises';
import {resolve} from 'node:path';

const source = process.argv[2];
if (!source) throw Error('Pass the pinned Bentonville-3d checkout path');
const root = new URL('../public/replica/v1/', import.meta.url);
const manifest = JSON.parse(await readFile(new URL('manifest.json', root)));
assert.equal(manifest.id, 'bta6-1c53c2cf925054341eb0');
const census = JSON.parse(await readFile(resolve(source, 'reports/streetscape.json'))).vehicles_local_e_n_deg_paint;
assert.equal(census.length, 182);

const paint = {
  w: ['Reflector white', 0xeeeddf], s: ['Vehicle silver', 0xa8adaa], d: ['Vehicle graphite', 0x3b3f42],
  b: ['Vehicle blue', 0x335988], r: ['Vehicle cranberry', 0x902f32],
};
const trim = ['Reflector white', 'Sign red', 'Tire rubber', 'Vehicle glazing'];
const enamel = {
  2:['Charcoal enamel',0x1e2630],3:['Ivory enamel',0xefeee1],4:['Silver enamel',0x8f9aa6],
  5:['Red enamel',0x752f25],6:['Blue enamel',0x335789],
};
const markingTrim=['Vehicle glazing','Tire rubber','Wheel hub'];
const materials = new Set([...trim,...markingTrim,...[...Object.values(paint),...Object.values(enamel)].map(([name]) => name)]);

// The ADOP centres are literal source records. Inspect the assignment without running the upstream GIS pipeline.
const parkedRanks=JSON.parse(execFileSync('python3',['-c',`
import ast, json, sys
with open(sys.argv[1], encoding='utf-8') as file:
    source = ast.parse(file.read())
for assignment in source.body:
    if isinstance(assignment, ast.Assign) and any(isinstance(name, ast.Name) and name.id == 'PARK' for name in assignment.targets):
        print(json.dumps(ast.literal_eval(assignment.value)))
        break
`, resolve(source,'scripts/markings.py')], {encoding:'utf8'}));
const {excluded_vehicle_centers:excluded}=JSON.parse(await readFile(resolve(source,'reports/markings.json')));
const adop=parkedRanks.flatMap(([angle,length,width,points])=>points.filter(([x,north])=>
  !excluded.some(([a,b])=>a===x&&b===north)).map(([x,north,finish])=>[x,north,angle,length/2+.015,width/2+.12,finish]));
assert.equal(adop.length,51);

function actor(id,group,x,north,angle,halfLength,halfWidth,[material,color]){
  const direction = angle * Math.PI / 180;
  return {id, x, z: -north, yaw: Math.PI / 2 - direction, dx: Math.cos(direction), dz: -Math.sin(direction),
    group, halfLength, halfWidth, material, color, y: Infinity, slices: new Map(), counts: new Map(), details: 0};
}
const cars = [
  ...census.map(([x,north,angle,finish],id)=>actor(id,'streetscape',x,north,angle,2.22,.94,paint[finish])),
  ...adop.map(([x,north,angle,halfLength,halfWidth,finish],id)=>actor(census.length+id,'markings',x,north,angle,halfLength,halfWidth,enamel[finish])),
];

const vertexKey = point => point.join(',');
const faceKey = points => points.map(vertexKey).sort().join(';');
const align = (position, index) => [position[index * 3], position[index * 3 + 1], position[index * 3 + 2]];

function gltf(bytes) {
  const length = bytes.readUInt32LE(12);
  const document = JSON.parse(bytes.toString('utf8', 20, 20 + length));
  const dataOffset = 28 + length;
  const values = accessorIndex => {
    const {bufferView, byteOffset = 0, componentType, count, type} = document.accessors[accessorIndex];
    const view = document.bufferViews[bufferView];
    assert.equal(view.buffer, 0);
    const width = type === 'VEC3' ? 3 : 1;
    const offset = bytes.byteOffset + dataOffset + (view.byteOffset ?? 0) + byteOffset;
    if (componentType === 5126) return new Float32Array(bytes.buffer, offset, count * width);
    if (componentType === 5123) return new Uint16Array(bytes.buffer, offset, count * width);
    assert.equal(componentType, 5125);
    return new Uint32Array(bytes.buffer, offset, count * width);
  };
  return {document, values};
}

function fixtureIndex(bytes, [first, count]) {
  const vertexCount = bytes.readUInt32LE(0);
  const position = new Float32Array(bytes.buffer, bytes.byteOffset + 8, vertexCount * 3);
  const indices = new Uint32Array(bytes.buffer, bytes.byteOffset + 8 + 12 * (vertexCount + first), count * 3);
  const result = new Map();
  for (let i = 0; i < count; i++) {
    const key = faceKey([align(position, indices[3 * i]), align(position, indices[3 * i + 1]), align(position, indices[3 * i + 2])]);
    result.set(key, result.has(key) ? -1 : i);
  }
  return result;
}

function slice(car, id) {
  if (!car.slices.has(id)) car.slices.set(id, {tile: id, faces: [], meshes: {}, instances: []});
  return car.slices.get(id);
}

function includesFace(row, vertices) {
  return vertices.every(([x, , z]) => {
    x -= row.x;
    z -= row.z;
    return Math.abs(x * row.dx + z * row.dz) <= row.halfLength && Math.abs(z * row.dx - x * row.dz) <= row.halfWidth;
  });
}

for (const tile of manifest.tiles) {
  const [minX, , minZ, maxX, , maxZ] = tile.bounds;
  const nearby = cars.filter(car => car.x >= minX - 3 && car.x <= maxX + 3 && car.z >= minZ - 3 && car.z <= maxZ + 3);
  if (!nearby.length || !tile.ranges.fixtures) continue;
  const {document, values} = gltf(await readFile(new URL(tile.near, root)));
  const collision = fixtureIndex(await readFile(new URL(tile.collision, root)), tile.ranges.fixtures);
  const used = new Set();
  for (const [index, node] of document.nodes.entries()) {
    const group = node.extras?.group;
    if (group === 'parked') {
      const positions = values(node.extensions.EXT_mesh_gpu_instancing.attributes.TRANSLATION);
      for (let i = 0; i < positions.length / 3; i++) {
        const [x, y, z] = align(positions, i);
        const car = nearby.find(v => v.group==='streetscape'&&Math.hypot(v.x - x, v.z - z) < .015);
        if (!car) continue;
        car.details++;
        car.y = y;
        slice(car, tile.id).instances.push([index, i]);
      }
      continue;
    }
    if (group !== 'streetscape'&&group!=='markings') continue;
    const {attributes, indices, material} = document.meshes[node.mesh].primitives[0];
    const name = document.materials[material].name;
    if (!materials.has(name)) continue;
    const position = values(attributes.POSITION), faces = values(indices);
    const allowed=group==='markings'?markingTrim:trim;
    for (let j = 0; j < faces.length / 3; j++) {
      const triangle = [align(position, faces[3 * j]), align(position, faces[3 * j + 1]), align(position, faces[3 * j + 2])];
      const owners = nearby.filter(car => car.group===group&&(allowed.includes(name)||name===car.material)&&includesFace(car,triangle));
      if (!owners.length) continue;
      assert.equal(owners.length, 1, `Parked envelopes overlap at ${tile.id}:${index}:${j}`);
      const car = owners[0], part = slice(car, tile.id);
      const indexInCollider = collision.get(faceKey(triangle));
      if(group==='markings'&&(name==='Tire rubber'||name==='Wheel hub')){
        assert.equal(indexInCollider,undefined,`Unexpected collision on visual trim ${tile.id}:${index}:${j}`);
        if(name==='Tire rubber')car.y=Math.min(car.y,...triangle.map(point=>point[1]));
      }else{
        assert.ok(indexInCollider>=0&&!used.has(indexInCollider),`Ambiguous fixture triangle at ${tile.id}:${index}:${j}`);
        used.add(indexInCollider);
        part.faces.push(indexInCollider);
      }
      (part.meshes[index] ??= []).push(j);
      car.counts.set(name, (car.counts.get(name) ?? 0) + 1);
    }
  }
}

const records = cars.map(({id, x, y, z, yaw, color, group, details, material, counts, slices}) => {
  if(group==='streetscape'){
    const expected = new Map([['Sign red', 24], ['Tire rubber', 102], ['Vehicle glazing', 16], ['Reflector white', 24]]);
    expected.set(material, (expected.get(material) ?? 0) + 70);
    assert.deepEqual(counts, expected, `Car ${id} must match the complete sedan geometry`);
    assert.equal(details,1);
  }else{
    const hubs=counts.get('Wheel hub');
    assert.ok(hubs>=40&&hubs<=80,`Unexpected wheel surface estimate for car ${id}`);
    assert.deepEqual(counts,new Map([[material,28],['Vehicle glazing',32],['Tire rubber',144],['Wheel hub',hubs]]));
    assert.equal(details,0);
  }
  assert.ok(Number.isFinite(y));
  return {id, x, y, z, yaw, color, slices: [...slices.values()]};
});
await writeFile(new URL('parked-actors.json', root), JSON.stringify({release: manifest.id, cars: records}));
console.log(`Verified ${records.length} parked cars against the exact visual meshes, fixtures and trim instances`);
