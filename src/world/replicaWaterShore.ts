import { Box3, DataTexture, LinearFilter, Mesh, RedFormat, UnsignedByteType, Vector3, Vector4 } from 'three';

/** Distance from the archived outline, encoded over the first 18 metres of water. */
export function replicaWaterShore(source: Mesh, bounds: Box3) {
  const position = source.geometry.getAttribute('position');
  const index = source.geometry.getIndex();
  const width = bounds.max.x - bounds.min.x, height = bounds.max.z - bounds.min.z;
  if (width < .1 || height < .1 || position.count < 3) return;
  // Fit sub-metre cells on the Crystal basins without oversampling small ponds.
  const size = Math.max(80, Math.min(192, Math.ceil(Math.max(width, height) / .55)));
  const padding = Math.max(width, height) / (size - 4);
  const originX = bounds.min.x - padding, originZ = bounds.min.z - padding;
  const stepX = (width + 2 * padding) / size, stepZ = (height + 2 * padding) / size;
  const inside = new Uint8Array(size * size);
  const points = Array.from({length: position.count}, (_, i) => {
    const point = new Vector3().fromBufferAttribute(position, i).applyMatrix4(source.matrixWorld);
    return { x: (point.x - originX) / stepX - .5, z: (point.z - originZ) / stepZ - .5 };
  });
  const edge = (a: { x: number; z: number }, b: { x: number; z: number }, x: number, z: number) =>
    (b.x - a.x) * (z - a.z) - (b.z - a.z) * (x - a.x);
  for (let i = 0, count = index?.count ?? position.count; i + 2 < count; i += 3) {
    const a = points[index?.getX(i) ?? i], b = points[index?.getX(i + 1) ?? i + 1];
    const c = points[index?.getX(i + 2) ?? i + 2];
    const winding = Math.sign(edge(a, b, c.x, c.z));
    if (!winding) continue;
    const left = Math.max(0, Math.ceil(Math.min(a.x, b.x, c.x)));
    const right = Math.min(size - 1, Math.floor(Math.max(a.x, b.x, c.x)));
    const top = Math.max(0, Math.ceil(Math.min(a.z, b.z, c.z)));
    const bottom = Math.min(size - 1, Math.floor(Math.max(a.z, b.z, c.z)));
    for (let z = top; z <= bottom; z++) for (let x = left; x <= right; x++) {
      if (edge(a, b, x, z) * winding >= 0 && edge(b, c, x, z) * winding >= 0 && edge(c, a, x, z) * winding >= 0) {
        inside[z * size + x] = 1;
      }
    }
  }
  const distance = Float32Array.from(inside, value => value ? Infinity : 0);
  // Project the water boundary between raster cell centres. Leaving the centre
  // spacing in the result biases narrow banks by a full metre in wide basins.
  const diagonal = Math.hypot(stepX, stepZ);
  for (const direction of [1, -1]) for (let i = 0; i < distance.length; i++) {
    const cell = direction === 1 ? i : distance.length - 1 - i;
    if (!inside[cell]) continue;
    const x = cell % size, z = Math.floor(cell / size);
    const prevX = x - direction, prevZ = z - direction;
    if (prevX >= 0 && prevX < size) distance[cell] = Math.min(distance[cell], distance[z * size + prevX] + stepX);
    if (prevZ >= 0 && prevZ < size) {
      distance[cell] = Math.min(distance[cell], distance[prevZ * size + x] + stepZ);
      if (x > 0) distance[cell] = Math.min(distance[cell], distance[prevZ * size + x - 1] + diagonal);
      if (x < size - 1) distance[cell] = Math.min(distance[cell], distance[prevZ * size + x + 1] + diagonal);
    }
  }
  const halfCell = Math.min(stepX, stepZ) * .5;
  const map = new DataTexture(Uint8Array.from(distance, value => Math.round(Math.min(Math.max(0, value - halfCell) / 18, 1) * 255)),
    size, size, RedFormat, UnsignedByteType);
  map.name = 'Replica shoreline distance';
  map.minFilter = map.magFilter = LinearFilter;
  map.needsUpdate = true;
  return { map, transform: new Vector4(originX, originZ, 1 / (stepX * size), 1 / (stepZ * size)) };
}
