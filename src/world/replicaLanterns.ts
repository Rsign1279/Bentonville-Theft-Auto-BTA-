import { Box3, BufferAttribute, BufferGeometry, Color, Group, InstancedMesh, LatheGeometry, Matrix4,
  Mesh, MeshStandardMaterial, Vector2, Vector3 } from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

function lensGeometry() {
  const bell = (profile: [number, number][], tint: number) => {
    const part = new LatheGeometry(profile.map(([r,y]) => new Vector2(r,y)), 11);
    const colors = new Float32Array(part.getAttribute('position').count * 3);
    const color = new Color(tint);
    for (let i = 0; i < colors.length; i += 3) color.toArray(colors,i);
    part.setAttribute('color', new BufferAttribute(colors,3));
    return part;
  };
  const parts = [
    bell([[0,-.50],[.29,-.50],[.32,-.31],[.39,-.23]], 0x44352b),
    bell([[.38,-.23],[.39,-.13],[.42,.16],[.40,.23]], 0xe1b574),
    bell([[.47,.22],[.50,.32],[.38,.40],[.16,.47],[0,.50]], 0x544639),
  ];
  const fixture = mergeGeometries(parts)!;
  for (const part of parts) part.dispose();
  return fixture;
}

function smallLensIslands(geometry: BufferGeometry) {
  const position = geometry.getAttribute('position'), index = geometry.index;
  const count = index?.count ?? position.count;
  const parents = Int32Array.from({length: position.count}, (_, i) => i);
  const find = (index: number) => {
    while (parents[index] !== index) {
      parents[index] = parents[parents[index]];
      index = parents[index];
    }
    return index;
  };
  const join = (a: number,b: number) => { parents[find(a)] = find(b); };
  const vertex = (i: number) => index ? index.getX(i) : i;
  // Authored lamps split vertices at texture seams. Weld only within this
  // named material to recover separately modeled, already placed fixtures.
  const seam = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${Math.round(position.getX(i)*1000)},${Math.round(position.getY(i)*1000)},${Math.round(position.getZ(i)*1000)}`;
    const same = seam.get(key);
    if (same === undefined) seam.set(key,i);
    else join(i,same);
  }
  for (let i = 0; i + 2 < count; i += 3) {
    join(vertex(i),vertex(i+1));
    join(vertex(i),vertex(i+2));
  }
  const point = new Vector3(), bounds = new Map<number, Box3>();
  for (let i = 0; i < position.count; i++) {
    const key = find(i), box = bounds.get(key) ?? new Box3();
    box.expandByPoint(point.fromBufferAttribute(position,i));
    bounds.set(key,box);
  }
  const chosen = new Map([...bounds].filter(([, box]) => {
    const {x,y,z} = box.getSize(point);
    return x > .10 && x < .48 && z > .10 && z < .48 && y > .105 && y < .48 && Math.max(x,z) < Math.min(x,z)*1.65;
  }).slice(0,96));
  const retained: number[] = [];
  if (chosen.size) for (let i = 0; i + 2 < count; i += 3) {
    const v = vertex(i);
    if (!chosen.has(find(v))) retained.push(v,vertex(i+1),vertex(i+2));
  }
  return { lenses: [...chosen.values()], retained };
}

/** Refinish only the small existing Crystal Bridge lantern heads. Large fixtures, poles and colliders stay in place. */
export function refineCrystalLanterns(scene: Group) {
  const sources: Mesh[] = [];
  scene.updateMatrixWorld(true);
  scene.traverse(node => {
    if (node instanceof Mesh && node.material instanceof MeshStandardMaterial &&
      node.userData.group === 'campus' && /^crystal · Path lanterns$/i.test(node.material.name)) sources.push(node);
  });
  const inverse = scene.matrixWorld.clone().invert();
  const local = new Matrix4(), matrix = new Matrix4(), center = new Vector3(), size = new Vector3();
  for (const source of sources) {
    const {lenses, retained} = smallLensIslands(source.geometry);
    if (!lenses.length) continue;
    const original = source.geometry;
    source.geometry = original.clone();
    source.geometry.setIndex(retained);
    const material = new MeshStandardMaterial({ vertexColors: true, roughness:.53, metalness: .14 });
    material.name = 'Bronze and warm opal lantern';
    const fixtures = new InstancedMesh(lensGeometry(), material, lenses.length);
    fixtures.name = 'Replica refined Crystal Bridges path lights';
    fixtures.receiveShadow = true;
    local.multiplyMatrices(inverse, source.matrixWorld);
    for (const [i, box] of lenses.entries()) {
      box.getCenter(center);
      box.getSize(size);
      matrix.makeScale(size.x,size.y,size.z).setPosition(center).premultiply(local);
      fixtures.setMatrixAt(i,matrix);
    }
    fixtures.instanceMatrix.needsUpdate = true;
    scene.add(fixtures);
    let stillUsed = false;
    scene.traverse(node => { if (node instanceof Mesh && node.geometry === original) stillUsed = true; });
    if (!stillUsed) original.dispose();
  }
}
