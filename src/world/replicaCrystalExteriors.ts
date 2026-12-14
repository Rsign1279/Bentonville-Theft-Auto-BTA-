import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, DoubleSide, Group, IcosahedronGeometry,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, RGBAFormat, SRGBColorSpace,
  Vector3,
} from 'three';
import { isReplicaWaterSurface } from './replicaWaterOptics';

const lowerWall = 2.715;
const upperWall = 21.444;
const windowFloors = [10.532, 13.962, 17.392];
const worldUp = new Vector3(0, 1, 0);
const campusArt = new WeakMap<Group, Group>();

// Endpoints of the three surveyed brick wall runs facing the museum gardens.
const brickRuns = [
  [1074.37, -2118, 1074.835, -2125.92, 3],
  [1074.835, -2125.92, 1079.49, -2161.875, 12],
  [1079.49, -2161.875, 1084.152, -2182.509, 7],
].map(([x0, z0, x1, z1, bays]) => {
  const origin = new Vector3(x0, 0, z0);
  const along = new Vector3(x1 - x0, 0, z1 - z0);
  const length = along.length();
  along.divideScalar(length);
  const normal = new Vector3(along.z, 0, -along.x);
  return {origin, along, normal, length, bays, rotation: new Quaternion().setFromAxisAngle(worldUp, Math.atan2(normal.x, normal.z))};
});

function grain(x: number, y: number) {
  let n = Math.imul(x, 0x4e51d31b) ^ Math.imul(y, 0x6cd211ef);
  n = Math.imul(n ^ (n >>> 16), 0x45d9f3b);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967295;
}

function texture(width: number, height: number, color: boolean, texel: (x: number, y: number, out: Uint8Array, at: number) => void) {
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const at = 4 * (y * width + x);
    texel(x, y, data, at);
    data[at + 3] = 255;
  }
  const map = new DataTexture(data, width, height, RGBAFormat);
  if (color) map.colorSpace = SRGBColorSpace;
  map.wrapS = map.wrapT = RepeatWrapping;
  map.generateMipmaps = true;
  map.minFilter = LinearMipmapLinearFilter;
  map.magFilter = LinearFilter;
  map.anisotropy = 4;
  map.needsUpdate = true;
  return map;
}

function brickMaterial() {
  const width = 512, height = 256, course = 16, brick = 64;
  function face(x: number, y: number) {
    const row = Math.floor(y / course);
    const shifted = (x + (row % 2) * (brick / 2)) % width;
    const edge = Math.min(y % course, course - 1 - y % course,
      shifted % brick, brick - 1 - shifted % brick);
    return { bevel: Math.min(1, edge * .49), tint: grain(Math.floor(shifted / brick), row) - .5 };
  }
  const map = texture(width, height, true, (x, y, out, at) => {
    const {bevel, tint} = face(x, y);
    const dust = (grain(x, y) - .5) * 12;
    out[at] = 161 + (10 + tint * 38) * bevel + dust;
    out[at + 1] = 147 + (-42 + tint * 29) * bevel + dust;
    out[at + 2] = 127 + (-49 + tint * 23) * bevel + dust;
  });
  const bumpMap = texture(width, height, false, (x, y, out, at) => {
    const value = 85 + face(x, y).bevel * 145 + grain(x, y) * 15;
    out[at] = out[at + 1] = out[at + 2] = value;
  });
  return new MeshStandardMaterial({name:'Museum fired-clay masonry', map, bumpMap, bumpScale:.021, roughness:.89});
}

function grassMaterial() {
  const size = 256;
  const map = texture(size, size, true, (x, y, out, at) => {
    // Offset blades and small soil flecks filter down to a fine sward.
    const blade = grain(x + Math.floor(y / 7), Math.floor(y / 3));
    const drift = Math.sin(x * .196 + Math.sin(y * .122) * .8);
    const field = (grain(x, y) - .5) * 13 + (blade - .5) * 49 + drift * 6;
    out[at] = 110 + field;
    out[at + 1] = 138 + field;
    out[at + 2] = 72 + field * .81;
  });
  const material = new MeshStandardMaterial({
    name:'Museum garden fescue', map, roughness:.97, emissive:0x465b34, emissiveIntensity:.24,
  });
  material.customProgramCacheKey = () => 'replica-museum-sward';
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'varying vec2 swardPoint;\n' + shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\n swardPoint = (modelMatrix * vec4(position, 1.)).xz;');
    shader.fragmentShader = 'varying vec2 swardPoint;\n' + shader.fragmentShader.replace('#include <map_fragment>', [
      'vec2 lawn = mat2(.954,.30,-.30,.954) * swardPoint;',
      'vec3 blades = texture2D(map, lawn / 1.82).rgb;',
      'float pitch = max(length(dFdx(lawn)), length(dFdy(lawn)));',
      'float rows = cos(lawn.x * 1.13 + sin(lawn.y * .20) * .20);',
      'float moisture = sin(lawn.x * .49 + lawn.y * .37) * cos(lawn.y * .61);',
      'diffuseColor.rgb *= mix(blades, vec3(.156,.253,.071), smoothstep(.026,.15,pitch))',
      '  * (1. + rows * .132 + moisture * .083);',
    ].join('\n'));
  };
  return material;
}

function onRun(point: Vector3, run: typeof brickRuns[number], tolerance: number) {
  const dx = point.x - run.origin.x, dz = point.z - run.origin.z;
  const along = dx * run.along.x + dz * run.along.z;
  return along >= -.035 && along <= run.length + .035 &&
    Math.abs(dx * run.normal.x + dz * run.normal.z) < tolerance;
}

function trimArchive(scene: Group) {
  const sources: {mesh:Mesh; kept:number[]}[] = [];
  const wallFaces = brickRuns.map(() => 0);
  const a = new Vector3(), b = new Vector3(), c = new Vector3(), middle = new Vector3();
  scene.traverse(object => {
    if (!(object instanceof Mesh) || Array.isArray(object.material)) return;
    const wall = object.userData.group === 'new_shells' && object.material.name === 'Running bond brick';
    const sash = object.userData.group === 'frontages' &&
      (object.material.name === 'Window glass' || object.material.name === 'Painted joinery');
    const index = object.geometry.getIndex(), positions = object.geometry.getAttribute('position');
    if ((!wall && !sash) || !index || !positions || object.geometry.groups.length) return;
    const kept: number[] = [];
    for (let i = 0; i + 2 < index.count; i += 3) {
      const ia = index.getX(i), ib = index.getX(i + 1), ic = index.getX(i + 2);
      a.fromBufferAttribute(positions, ia).applyMatrix4(object.matrixWorld);
      b.fromBufferAttribute(positions, ib).applyMatrix4(object.matrixWorld);
      c.fromBufferAttribute(positions, ic).applyMatrix4(object.matrixWorld);
      middle.copy(a).add(b).add(c).divideScalar(3);
      const run = brickRuns.findIndex(strip => onRun(middle, strip, wall ? .026 : .34));
      const matchingWall = run >= 0 && wall &&
        Math.abs(Math.min(a.y, b.y, c.y) - lowerWall) < .035 &&
        Math.abs(Math.max(a.y, b.y, c.y) - upperWall) < .035 &&
        [a, b, c].every(point => onRun(point, brickRuns[run], .035));
      if (matchingWall) wallFaces[run]++;
      else if (!(run >= 0 && sash && middle.y > 10.2 && middle.y < 19.45)) kept.push(ia, ib, ic);
    }
    if (kept.length !== index.count) sources.push({mesh:object, kept});
  });
  // Guard the replacement against archive revisions with different wall topology.
  if (!wallFaces.every(count => count === 2)) return false;
  const old = new Set<BufferGeometry>();
  for (const {mesh, kept} of sources) {
    old.add(mesh.geometry);
    mesh.geometry = mesh.geometry.clone().setIndex(kept);
  }
  scene.traverse(object => { if (object instanceof Mesh) old.delete(object.geometry); });
  for (const geometry of old) geometry.dispose();
  return true;
}

function windowWall() {
  const group = new Group();
  group.name = 'Museum recessed garden façade';
  const positions: number[] = [], normals: number[] = [], uv: number[] = [], indices: number[] = [];
  const windows = brickRuns.reduce((total, run) => total + run.bays, 0) * windowFloors.length;
  const frames = new InstancedMesh(new BoxGeometry(), new MeshStandardMaterial({roughness:.55,metalness:.16}), windows * 11);
  const panes = new InstancedMesh(new PlaneGeometry(), new MeshPhysicalMaterial({
    name:'Museum reflective insulating glass', color:0x48687c, transparent:true, opacity:.81, depthWrite:false,
    roughness:.19, metalness:.34, clearcoat:.22, clearcoatRoughness:.15, envMapIntensity:.48,
  }), windows);
  frames.name = 'Museum masonry reveals and interior trim';
  panes.name = 'Museum recessed exterior glazing';
  const mat = new Matrix4(), point = new Vector3(), size = new Vector3(), color = new Color();
  let pane = 0, trim = 0;
  for (const {origin, along, normal, length, bays, rotation} of brickRuns) {
    const pitch = length / bays;
    const aperture = pitch - .58;
    const set = (mesh: InstancedMesh, i: number, x: number, y: number, depth: number, w: number, h: number, d: number) => {
      point.copy(origin).addScaledVector(along, x).addScaledVector(normal, depth);
      point.y = y;
      mesh.setMatrixAt(i, mat.compose(point, rotation, size.set(w, h, d)));
    };
    const block = (x: number, y: number, depth: number, w: number, h: number, d: number, rgb: number) => {
      set(frames, trim, x, y, depth, w, h, d);
      frames.setColorAt(trim++, color.setHex(rgb));
    };
    const wall = (from: number, to: number, bottom: number, top: number) => {
      const at = positions.length / 3;
      for (const [x, y] of [[from, bottom], [to, bottom], [to, top], [from, top]]) {
        point.copy(origin).addScaledVector(along, x);
        positions.push(point.x, y, point.z);
        normals.push(normal.x, 0, normal.z);
        uv.push(x / 1.96, y / 1.12);
      }
      indices.push(at, at + 2, at + 1, at, at + 3, at + 2);
    };
    let previous = lowerWall;
    for (const bottom of windowFloors) {
      const top = bottom + 1.72, y = (top + bottom) * .5;
      wall(0, length, previous, bottom);
      let from = 0;
      for (let i = 0; i < bays; i++) {
        const x = pitch * (i + .5), half = aperture * .5;
        wall(from, x - half, bottom, top);
        from = x + half;
        // Cut-out brick, lined recess, mullions, inset glass and a built gallery display.
        for (const side of [-1, 1]) {
          block(x + side * (half - .052), y, -.14, .105, 1.72, .32, 0xa59884);
          block(x + side * aperture * .168, y, -.125, .058, 1.63, .12, 0x4a4e49);
        }
        block(x, top - .040, -.14, aperture, .09, .31, 0xc4ae93);
        block(x, bottom + .049, -.092, aperture + .16, .132, .48, 0xcbbba2);
        block(x, y + .41, -.126, aperture - .10, .058, .12, 0x545852);
        block(x, y, -.79, aperture + .06, 1.81, .14, (i + pane) % 3 ? 0x655047 : 0x76674f);
        block(x, bottom + .33, -.60, aperture * .74, .091, .25, 0x967d58);
        block(x + aperture * .24, y + .02, -.71, .32, 1.50, .16, 0x7c6250);
        block(x - aperture * .22, y + .06, -.60, .33, .53, .035, 0xab9c76);
        set(panes, pane++, x, y, -.19, aperture - .13, 1.61, 1);
      }
      wall(from, length, bottom, top);
      previous = top;
    }
    wall(0, length, previous, upperWall);
  }
  const mesh = new Mesh(new BufferGeometry(), brickMaterial());
  mesh.geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  mesh.geometry.setAttribute('normal', new BufferAttribute(new Float32Array(normals), 3));
  mesh.geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uv), 2));
  mesh.geometry.setIndex(indices);
  mesh.receiveShadow = frames.receiveShadow = true;
  frames.computeBoundingSphere();
  panes.computeBoundingSphere();
  group.add(mesh, frames, panes);
  return group;
}

function bankDetail(source: Mesh) {
  const positions = source.geometry.getAttribute('position'), index = source.geometry.getIndex();
  const point = (i: number) => new Vector3().fromBufferAttribute(positions, i).applyMatrix4(source.matrixWorld);
  const edges = new Map<string, { a:Vector3; b:Vector3; count:number }>();
  const key = (v: Vector3) => Math.round(v.x * 40) + ':' + Math.round(v.z * 40);
  for (let i = 0, count = index?.count ?? positions.count; i + 2 < count; i += 3) {
    const corners = [0, 1, 2].map(offset => point(index?.getX(i + offset) ?? i + offset));
    for (let j = 0; j < 3; j++) {
      const a = corners[j], b = corners[(j + 1) % 3];
      const id = [key(a), key(b)].sort().join('|');
      const previous = edges.get(id);
      if (previous) previous.count++;
      else edges.set(id, {a, b, count:1});
    }
  }
  const stones = new InstancedMesh(new IcosahedronGeometry(1, 0), new MeshStandardMaterial({
    color:0xffffff, roughness:.90, flatShading:true,
  }), 124);
  stones.name = 'Limestone and river gravel at the museum waterline';
  const reedGeometry = new BufferGeometry();
  reedGeometry.setAttribute('position', new BufferAttribute(new Float32Array([
    -.018, 0, 0, .031, .39, .046, .16, .67, .071, .022, 0, .02,
    -.008, .0, -.028, -.070, .29, -.015, -.195, .56, .011, .023, 0, .010,
  ]), 3));
  reedGeometry.setIndex([0,1,3,1,2,3,4,6,5,4,7,6]);
  reedGeometry.computeVertexNormals();
  const reeds = new InstancedMesh(reedGeometry, new MeshStandardMaterial({roughness:.95, side:DoubleSide}), 126);
  reeds.name = 'Short sedge pockets at the museum waterline';
  const mat = new Matrix4(), place = new Vector3(), scale = new Vector3(), rotation = new Quaternion(), tint = new Color();
  let count = 0, reedCount = 0;
  for (const {a, b, count:seen} of edges.values()) {
    if (seen !== 1) continue;
    const segments = Math.floor(a.distanceTo(b) / .98);
    for (let i = 0; i < segments && count < stones.count; i++) {
      place.lerpVectors(a, b, (i + .5) / segments);
      if (place.x < 1033 || place.x > 1077 || place.z < -2184 || place.z > -2111 || place.y > 7.8) continue;
      const seed = grain(Math.floor(place.x * 7), Math.floor(place.z * 11));
      if (seed < .2) continue;
      const radius = .15 + seed * .34;
      place.y += .05;
      rotation.setFromAxisAngle(worldUp, seed * Math.PI * 2);
      stones.setMatrixAt(count, mat.compose(place, rotation, scale.set(radius * 1.38, radius * .62, radius)));
      stones.setColorAt(count++, tint.setHex(seed > .55 ? 0x988c74 : 0x6b6355).multiplyScalar(.82 + .24 * seed));
      if (seed > .66 && reedCount + 4 <= reeds.count) {
        for (let tuft = 0; tuft < 4; tuft++) {
          const turn = seed * Math.PI * 2 + tuft * 2.4;
          const start = new Vector3(place.x + Math.sin(turn) * .18, place.y - .08, place.z + Math.cos(turn) * .18);
          rotation.setFromAxisAngle(worldUp, turn);
          scale.set(.68 + seed * .29, .65 + tuft * .18, .8);
          reeds.setMatrixAt(reedCount, mat.compose(start, rotation, scale));
          reeds.setColorAt(reedCount++, tint.setHex(tuft % 2 ? 0x607244 : 0x83965c));
        }
      }
    }
  }
  stones.count = count;
  stones.receiveShadow = true;
  if (count) stones.computeBoundingSphere();
  reeds.count = reedCount;
  reeds.receiveShadow = true;
  if (reedCount) reeds.computeBoundingSphere();
  const group = new Group();
  group.add(stones, reeds);
  return group;
}

/** Upgrade an archived site while preserving its collision and mapped water. */
export function prepareReplicaCrystalExteriors(scene: Group, detailed: boolean) {
  scene.updateMatrixWorld(true);
  if (!trimArchive(scene)) return;
  const art = windowWall(), accents = new Group();
  const old = new Set<MeshStandardMaterial>();
  let lawn: MeshStandardMaterial | undefined;
  scene.traverse(object => {
    if (!(object instanceof Mesh)) return;
    if (object.userData.group === 'campus' && object.material instanceof MeshStandardMaterial &&
        object.material.name === 'crystal · Planted embankment') {
      old.add(object.material);
      object.material = lawn ??= grassMaterial();
    }
    if (isReplicaWaterSurface(object) && object.material.name === 'Water tone 6') accents.add(bankDetail(object));
  });
  scene.traverse(object => { if (object instanceof Mesh && object.material instanceof MeshStandardMaterial) old.delete(object.material); });
  for (const material of old) material.dispose();
  art.applyMatrix4(scene.matrixWorld.clone().invert());
  accents.visible = detailed;
  art.add(accents);
  scene.add(art);
  campusArt.set(scene, accents);
}

export function setReplicaCrystalDetail(scene: Group, detailed: boolean) {
  const accents = campusArt.get(scene);
  if (accents) accents.visible = detailed;
}
