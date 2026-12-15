// Shared glass treatment for opaque curb and road LODs. A handful of cabin
// volumes gives each pane parallax without inserting transparent objects
// that must be sorted per vehicle. The near moving car still draws its model's
// actual cabin and transparent panes.
export const cabinGlassVertexHeader=/* glsl */`
varying vec3 vCabinEye;
varying vec3 vCabinPane;
`;

export const cabinGlassVertex=/* glsl */`
mat4 cabinModelView = modelViewMatrix;
#ifdef USE_INSTANCING
  cabinModelView = cabinModelView * instanceMatrix;
#endif
// Rigid car transform with optional independent width, height and length
// scales. The inverse is the transpose of the normalised basis and a divide
// by each axis scale. This also handles surveyed cars pitched on a slope.
vec3 cabinOrigin = -cabinModelView[3].xyz;
vec3 cabinAxisX = cabinModelView[0].xyz;
vec3 cabinAxisY = cabinModelView[1].xyz;
vec3 cabinAxisZ = cabinModelView[2].xyz;
vec3 cabinScales = vec3(dot(cabinAxisX,cabinAxisX),dot(cabinAxisY,cabinAxisY),dot(cabinAxisZ,cabinAxisZ));
vCabinEye = vec3(dot(cabinOrigin,cabinAxisX),dot(cabinOrigin,cabinAxisY),dot(cabinOrigin,cabinAxisZ)) / max(cabinScales,vec3(.0001));
vCabinPane = transformed;
`;

export const cabinGlassFragment=/* glsl */`
varying vec3 vCabinEye;
varying vec3 vCabinPane;

float cabinBoxHit(vec3 pane, vec3 inverseRay, vec3 lo, vec3 hi) {
  vec3 a = (lo - pane) * inverseRay, b = (hi - pane) * inverseRay;
  vec3 first = min(a,b), last = max(a,b);
  float d = max(max(first.x, first.y), max(first.z, 0.018));
  return d <= min(min(last.x,last.y),last.z) ? d : 8.0;
}

vec3 cabinThroughGlass(vec3 upholstery) {
  // A positive distance travels *into* the vehicle beyond the real pane.
  vec3 pane = vCabinPane;
  vec3 ray = normalize(pane - vCabinEye);
  vec3 inverseRay = mix(vec3(-1.0),vec3(1.0),step(vec3(0.0),ray)) / max(abs(ray),vec3(.00012));
  float best = cabinBoxHit(pane,inverseRay,vec3(-.66,.59,-1.18),vec3(.66,.72,.97));
  vec3 interior = upholstery * .39;
  // Front dashboard and front-facing wheel cowl, rear parcel shelf, and
  // two rows of fabric backrests. Shared widths place lumbar gaps between
  // the seat pairs instead of painting one opaque rectangle on each pane.
  float d = cabinBoxHit(pane,inverseRay,vec3(-.69,.73,.60),vec3(.69,.93,1.03));
  if (d < best) { best = d; interior = vec3(.023,.027,.029); }
  d = cabinBoxHit(pane,inverseRay,vec3(-.66,.76,-1.28),vec3(.66,.90,-.88));
  if (d < best) { best = d; interior = upholstery * .72; }
  for (int side = 0; side < 2; side++) {
    float center = (float(side) - .5)*.66;
    d = cabinBoxHit(pane,inverseRay,vec3(center-.19,.70,-.20),vec3(center+.19,1.095,-.015));
    if (d < best) { best = d; interior = upholstery * 1.26; }
    d = cabinBoxHit(pane,inverseRay,vec3(center-.101,1.075,-.24),vec3(center+.101,1.235,-.065));
    if (d < best) { best = d; interior = upholstery * .87; }
    d = cabinBoxHit(pane,inverseRay,vec3(center-.19,.73,-.91),vec3(center+.19,1.105,-.77));
    if (d < best) { best = d; interior = upholstery * 1.15; }
  }
  // Light from the opposite pane is broader and cooler than either seat.
  float otherSide = cabinBoxHit(pane,inverseRay,vec3(-.75,.97,-1.26),vec3(.75,1.37,1.14));
  if (best > 4.0 && otherSide < 4.0) interior = vec3(.086,.109,.116);
  float luminance = exp(-best * .18);
  return mix(interior * vec3(.66,.78,.81) * luminance,vec3(.016,.028,.034),.33);
}
`;
