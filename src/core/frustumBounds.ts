import type { Box3, Plane } from 'three';

export function boxOutsidePlane({ min, max }: Box3, { normal: { x, y, z }, constant }: Plane) {
  return x * (x >= 0 ? max.x : min.x) + y * (y >= 0 ? max.y : min.y) +
    z * (z >= 0 ? max.z : min.z) + constant < 0;
}

/** Return -1 outside, otherwise the planes any child still needs to test. */
export function boxClipMask(box: Box3, planes: readonly Plane[]) {
  const { min, max } = box;
  let mask = 0;
  for (let i = 0; i < planes.length; i++) {
    const plane = planes[i];
    if (boxOutsidePlane(box, plane)) return -1;
    const { normal: { x, y, z }, constant } = plane;
    if (x * (x >= 0 ? min.x : max.x) + y * (y >= 0 ? min.y : max.y) +
        z * (z >= 0 ? min.z : max.z) + constant < 0) mask |= 1 << i;
  }
  return mask;
}
