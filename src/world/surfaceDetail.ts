/**
 * Procedural PBR detail shared by the replica's masonry, stone and paving
 * shaders: colour, roughness and height in metres, with no texture memory.
 */

/** 3D value noise and a screen-space bump from a height in metres. */
export const detailFunctions = /* glsl */`
float detailHash(vec3 p) {
  p = fract(p * .1031);
  p += dot(p, p.zyx + 31.32);
  return fract((p.x + p.y) * p.z);
}
float detailNoise(vec3 p) {
  vec3 i = floor(p), f = fract(p);
  f = f * f * (3. - 2. * f);
  return mix(
    mix(mix(detailHash(i), detailHash(i + vec3(1,0,0)), f.x),
      mix(detailHash(i + vec3(0,1,0)), detailHash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(detailHash(i + vec3(0,0,1)), detailHash(i + vec3(1,0,1)), f.x),
      mix(detailHash(i + vec3(0,1,1)), detailHash(i + vec3(1,1,1)), f.x), f.y), f.z);
}
vec3 detailBump(vec3 surfaceNormal, vec3 viewPosition, float height) {
  vec3 across = dFdx(viewPosition), up = dFdy(viewPosition);
  vec3 r1 = cross(up, surfaceNormal), r2 = cross(surfaceNormal, across);
  float area = dot(across, r1);
  vec3 slope = sign(area) * (dFdx(height) * r1 + dFdy(height) * r2);
  return normalize(abs(area) * surfaceNormal - slope);
}
`
