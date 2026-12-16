import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, DataTexture, Group,
  InstancedMesh, LinearFilter, LinearMipmapLinearFilter, Matrix4, Mesh, MeshPhysicalMaterial,
  MeshStandardMaterial, PlaneGeometry, Quaternion, RepeatWrapping, RGBAFormat, SRGBColorSpace,
  Vector3,
} from 'three';
import { registerReplicaCrystalGrounds } from './replicaCrystalGrounds';
import { setReplicaCopperWeathering } from './replicaCrystalCopper';

const lowerWall = 2.715;
const upperWall = 21.444;
const windowFloors = [10.532, 13.962, 17.392];
const worldUp = new Vector3(0, 1, 0);
const campusArt = new WeakMap<Group, (detailed: boolean) => void>();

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

function styleGardenGlazing(material: MeshPhysicalMaterial) {
  material.customProgramCacheKey = () => 'museum-garden-glazing-and-interior-p15';
  material.onBeforeCompile = shader => {
    const varyings = 'varying vec3 museumPanePoint; varying vec2 museumPaneUv;';
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\n ${varyings}`)
      .replace('#include <project_vertex>', `
        vec4 panePoint = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          panePoint = instanceMatrix * panePoint;
        #endif
        museumPanePoint = (modelMatrix * panePoint).xyz;
        museumPaneUv = uv;
        #include <project_vertex>`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\n ${varyings}`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        vec3 paneNormal = normalize(cross(dFdx(museumPanePoint), dFdy(museumPanePoint)));
        vec3 eye = normalize(cameraPosition - museumPanePoint);
        vec3 reflectedView = reflect(-eye, paneNormal);
        float sweep = pow(1.0-clamp(abs(dot(eye,paneNormal)),0.0,1.0),2.8);
        float forestHeight = (.042 * sin(reflectedView.z * 28. + reflectedView.x * 8.)
          + .047 * sin(reflectedView.z * 9. - reflectedView.x * 14.));
        float sky = smoothstep(.02 + forestHeight, .24 + forestHeight, reflectedView.y);
        vec3 reflection = mix(vec3(.069,.140,.168),vec3(.227,.343,.480),sky);
        float sheet = .92 + .08 * sin(museumPanePoint.z * .71 + museumPanePoint.y * 2.21);
        float paneMargin = min(min(museumPaneUv.x,1.0-museumPaneUv.x),min(museumPaneUv.y,1.0-museumPaneUv.y));
        float glazingGasket = 1.0-smoothstep(.017,.044+fwidth(paneMargin),paneMargin);
        diffuseColor.rgb = mix(diffuseColor.rgb,reflection*sheet,.39+sweep*.41);
        diffuseColor.a *= .83+.16*sweep;`)
      .replace('#include <opaque_fragment>',`
        outgoingLight=mix(outgoingLight,reflection*sheet,.34+sweep*.25)*(1.0-.48*glazingGasket);
        #include <opaque_fragment>`);
  };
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
  const standardGlass = panes.material;
  const richGlass = standardGlass.clone();
  styleGardenGlazing(richGlass);
  // Keep the alternate handle reachable for ordinary scene material cleanup.
  const shelf = new Mesh(new BufferGeometry(), [standardGlass, richGlass]);
  shelf.name = 'Resident museum glazing finishes';
  shelf.visible = false;
  const showGlazing = (detailed: boolean) => {
    panes.material = detailed ? richGlass : standardGlass;
  };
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
  group.add(mesh, frames, panes, shelf);
  return {group, showGlazing};
}

/** Upgrade an archived site while preserving its collision and mapped water. */
export function prepareReplicaCrystalExteriors(scene: Group, detailed: boolean) {
  scene.updateMatrixWorld(true);
  if (!trimArchive(scene)) return;
  const {group:art,showGlazing} = windowWall(), accents = new Group();
  const showGrounds = registerReplicaCrystalGrounds(scene, accents);
  art.applyMatrix4(scene.matrixWorld.clone().invert());
  art.add(accents);
  scene.add(art);
  const showDetail = (enabled:boolean) => {
    showGrounds(enabled);
    showGlazing(enabled);
  };
  showDetail(detailed);
  campusArt.set(scene, showDetail);
}

export function setReplicaCrystalDetail(scene: Group, detailed: boolean) {
  campusArt.get(scene)?.(detailed);
  setReplicaCopperWeathering(scene,detailed);
}
