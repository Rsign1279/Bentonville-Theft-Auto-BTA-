import {
  Color, CylinderGeometry, DoubleSide, DynamicDrawUsage, type Frustum, type Group, InstancedBufferAttribute,
  InstancedMesh, Matrix4, Mesh, MeshBasicMaterial, MeshDepthMaterial, MeshLambertMaterial, MeshStandardMaterial,
  type Plane, PlaneGeometry, Quaternion,
  RGBADepthPacking, Sphere, SphereGeometry, Texture, Vector3, type WebGLProgramParametersWithUniforms,
  BufferGeometry, Float32BufferAttribute,
} from 'three';
import { treeAlphaCut, replicaOpenTreeAtlas, replicaTreeAtlas, replicaTreeBarkNormal, treeAtlasColumns, treeAtlasRows } from './replicaTreeAtlas';
import { treeRandom, treeSpecies, woodlandScaffolds, woodlandSpecimens } from './replicaTreeCrown';
import type { Navigation } from './BentonvilleStream';

import {clearPlantings,pavementClearance,thicket,type Planting,type StreetEdges} from './replicaUndergrowth';
export type NaturalFoliageOptions = { natural: true; software?: boolean; detailed?: boolean; far?: boolean; contactShadows?: boolean; streetEdges?: StreetEdges; modeledClose?: boolean; openGround?: (x:number,y:number,z:number)=>boolean };
export type CampusShrub = {
  x: number; y: number; z: number;
  width: number; height: number; depth: number; color: number;
};
type Plant = { transform: Matrix4; x: number; y: number; z: number; species: number; seed: number; detail: number;
  height: number; compactBounds: Sphere; compactVisible: boolean; viewDistanceSquared: number; grove?: boolean };
type Cell = { plants: Plant[]; bounds: Sphere; richBounds: Sphere; accepted: boolean;
  compactEdge: boolean; compactHidden: boolean; plantRadius: number;
  lowBand?:0|1; appliedLowBand?:0|1 };
const tau = Math.PI * 2;
const localPos = new Vector3(), localScale = new Vector3(), worldPos = new Vector3();
const localRotation = new Quaternion(), tileRelative = new Matrix4(), copyMatrix = new Matrix4();
const vertical = new Vector3(0, 1, 0), normal = new Vector3(), spread = new Vector3();
const tint = new Color();
const closePerTile = 6;
const closeRange = 62;
const closeHoldRange = 67;
const foregroundRange = 10;
const foregroundLimit = 28;
const closeTemplates = {close:new Map<number, BufferGeometry>(),foreground:new Map<number, BufferGeometry>()};
const compactNearRadii = [24,39,54,72], detailedNearRadii = [35,56,75,98];
const compactMiddleRadii = [74,108,151,213], detailedMiddleRadii = [90,129,162,198];
const compactNearLimits = [7,10,14,18], detailedNearLimits = [12,17,23,29];
const closestPlantFirst=(a:Plant,b:Plant)=>a.viewDistanceSquared-b.viewDistanceSquared;

class WoodlandPool extends InstancedMesh {
  readonly slotPlants: (Plant | undefined)[] = [];
  dirtyStart = Infinity;
  dirtyEnd = 0;
}

function dynamicWoodlandAttribute(attribute: InstancedBufferAttribute) {
  attribute.setUsage(DynamicDrawUsage);
  // The renderer clears ranges after a partial upload, but not after filling
  // the whole GPU buffer for the first time.
  attribute.onUpload(() => attribute.clearUpdateRanges());
  return attribute;
}

function queueWoodlandRange(attribute: InstancedBufferAttribute, first: number, end: number) {
  const start = first * attribute.itemSize;
  const finish = end * attribute.itemSize;
  const pending = attribute.updateRanges[0];
  if (pending) {
    const previousEnd = pending.start + pending.count;
    pending.start = Math.min(pending.start, start);
    pending.count = Math.max(previousEnd, finish) - pending.start;
  } else attribute.addUpdateRange(start, finish - start);
  attribute.needsUpdate = true;
}

class TreeGeometry {
  readonly positions: number[] = [];
  readonly normals: number[] = [];
  readonly uvs: number[] = [];
  readonly wind: number[] = [];
  readonly sheets: number[] = [];
  readonly indices: number[] = [];
  readonly colors?: number[];

  constructor(modeled = false) {
    if (modeled) this.colors = [];
  }

  vertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, u: number, v: number, weight: number, sheet: number, color?: Color) {
    this.positions.push(x, y, z);
    this.normals.push(nx, ny, nz);
    this.uvs.push(u, v);
    this.wind.push(weight);
    this.sheets.push(sheet);
    this.colors?.push(color?.r ?? 1, color?.g ?? 1, color?.b ?? 1);
  }

  leafSprig(origin: Vector3, forward: Vector3, length: number, width: number, curl: number, tint: Color, species: number) {
    const side = new Vector3().crossVectors(vertical, forward).normalize();
    const face = new Vector3().crossVectors(forward, side).normalize();
    const fan = curl < 0 ? -1 : 1;
    const primary = forward.clone().addScaledVector(side, fan * .19).addScaledVector(face, .24 + curl * .48).normalize();
    const secondary = forward.clone().addScaledVector(side, -fan * .89).addScaledVector(face, -.38 + curl * .51).normalize();
    const terminal = forward.clone().addScaledVector(side, fan * .75).addScaledVector(face, -.29 - curl * .41).normalize();
    const joint = origin.clone().addScaledVector(forward, length * .21);
    this.leaf(origin, primary, length * .78, width * .66, curl, tint, species);
    this.leaf(joint, secondary, length * .67, width * .64, curl * -.81, tint.clone().multiplyScalar(.88), species);
    this.leaf(joint, terminal, length * .65, width * .63, curl * 1.16, tint.clone().multiplyScalar(.96), species);
  }

  leaf(origin: Vector3, forward: Vector3, length: number, width: number, curl: number, tint: Color, species: number) {
    const side = new Vector3().crossVectors(vertical, forward).normalize();
    const face = new Vector3().crossVectors(forward, side).normalize();
    // Two faces meet along the raised central rib. Three staggered blades
    // fit into the same six triangles as the original broad fan.
    const shoulder = species === 2 ? .47 : species === 1 ? .35 : .41;
    const edge = [
      [0, 0, 0],
      [shoulder, 1, -.23],
      [1, .02, curl * .29 + .21],
      [shoulder + .10, -.86, -.29],
    ];
    const start = this.positions.length / 3;
    for (let i = 0; i < edge.length; i++) {
      const [along, across, bend] = edge[i];
      const p = origin.clone().addScaledVector(forward, along * length)
        .addScaledVector(side, across * width).addScaledVector(face, bend * width);
      const n = face.clone().addScaledVector(side, across * .26).addScaledVector(forward, (along - .53) * -.24).normalize();
      const tone = tint.clone().multiplyScalar(i === 0 ? .82 : i === 2 ? 1.07 : .96);
      this.vertex(p.x, p.y, p.z, n.x, n.y, n.z, 0, 0, .76 + along * .21, 4, tone);
    }
    this.indices.push(start, start + 3, start + 2, start, start + 2, start + 1);
  }

  spray(x: number, y: number, z: number, width: number, height: number, azimuth: number, pitch: number,
    species: number, weight: number, folded: boolean, bakedUv = true, fullTree = false, terminal = false, sheet = fullTree ? 2 : 1) {
    const ax = Math.cos(azimuth), az = Math.sin(azimuth), sin = Math.sin(pitch), cos = Math.cos(pitch);
    const sideX = -az * sin, sideZ = ax * sin;
    const columns = folded ? [-.5, 0, .5] : [-.5, .5];
    const twigPacket = sheet === 3;
    const twist = twigPacket ? Math.sin(azimuth * 1.7 + x * 9.4 - z * 5.8) : 0;
    const start = this.positions.length / 3;
    for (const u of columns) {
      for (const v of [-.5, .5]) {
        // A terminal packet cups across its seam and coils out of the
        // branchlet's plane. Its two silhouettes still share the same mesh.
        const tipCurl = twigPacket && terminal ? twist * u * v * width * .52 : 0;
        const bend = folded ? (.5 - Math.abs(u)) * (terminal ? .48 : .21) * Math.min(height, width)
          + tipCurl : twigPacket ? u * v * (.28 + twist * .32) * width : 0;
        const tx = .067 + (.5 + (twigPacket && twist < 0 ? -u : u)) * .866;
        const ty = .067 + (.5 + v) * .866;
        const cross = u * width * (terminal ? .93 + v * .23 : 1);
        const incline = v * height + (terminal ? u * width * .13 : 0);
        normal.set(-az * .36 + ax * .46 * u, .81 + v * .15, ax * .36 + az * .46 * u);
        if (twigPacket) {
          // The packet's lights follow the curved bough rather than the
          // triangle facing the observer. Individual leaves supply the local
          // variation in the twig atlas.
          normal.set(x * .89 + ax * u * .21, .43 + (y - .64) * 1.68 + v * .16, z * .89 + az * u * .21);
        } else if (terminal) normal.addScaledVector(spread.set(x, y - .43, z), .52);
        normal.normalize();
        this.vertex(x + ax * cross + sideX * incline - az * bend,
          y + cos * incline - sin * bend, z + az * cross + sideZ * incline + ax * bend,
          normal.x, normal.y, normal.z, bakedUv ? (species + tx) / treeAtlasColumns : tx,
          bakedUv ? ty / treeAtlasRows : ty, weight, sheet);
      }
    }
    for (let i = 0; i < columns.length - 1; i++) {
      const a = start + i * 2;
      this.indices.push(a, a + 2, a + 1, a + 2, a + 3, a + 1);
    }
  }

  branch(from: Vector3, to: Vector3, baseWidth: number, tipWidth: number, sides: number) {
    const length = spread.subVectors(to, from).length();
    if (length <= .001) return;
    const cylinder = new CylinderGeometry(tipWidth, baseWidth, length, sides, 1, true);
    localRotation.setFromUnitVectors(vertical, spread.multiplyScalar(1 / length));
    localPos.copy(from).lerp(to, .5);
    const start = this.positions.length / 3, positions = cylinder.getAttribute('position');
    const normals = cylinder.getAttribute('normal'), uv = cylinder.getAttribute('uv');
    for (let i = 0; i < positions.count; i++) {
      worldPos.fromBufferAttribute(positions, i).applyQuaternion(localRotation).add(localPos);
      normal.fromBufferAttribute(normals, i).applyQuaternion(localRotation);
      this.vertex(worldPos.x, worldPos.y, worldPos.z, normal.x, normal.y, normal.z,
        (.06 + uv.getX(i) * .89) / treeAtlasColumns, (3.06 + uv.getY(i) * .89) / treeAtlasRows, 0, 0);
    }
    const index = cylinder.getIndex()!;
    for (let i = 0; i < index.count; i++) this.indices.push(start + index.getX(i));
    cylinder.dispose();
  }

  trunk(spine: readonly Vector3[], radii: readonly number[], phase: number) {
    const sides = 7, peak = spine[spine.length - 1].y;
    const start = this.positions.length / 3;
    for (const [ring, center] of spine.entries()) {
      spread.copy(spine[Math.min(spine.length - 1, ring + 1)]).sub(spine[Math.max(0, ring - 1)]).normalize();
      localRotation.setFromUnitVectors(vertical, spread);
      for (let i = 0; i <= sides; i++) {
        const angle = i * tau / sides;
        // The ridges wind around the bole as it rises, like old oak grain.
        const grain = phase + ring * .8;
        const fluting = .1 * Math.cos(3 * angle + grain) + .06 * Math.sin(2 * angle - grain);
        const radius = radii[ring] * (1 + fluting * (ring === 0 ? 2.1 : 1));
        normal.set(Math.sin(angle), .075, Math.cos(angle)).applyQuaternion(localRotation).normalize();
        worldPos.set(Math.sin(angle) * radius, 0, Math.cos(angle) * radius).applyQuaternion(localRotation).add(center);
        this.vertex(worldPos.x, worldPos.y, worldPos.z, normal.x, normal.y, normal.z,
          (.06 + i / sides * .89) / treeAtlasColumns, (3.06 + Math.max(0, center.y) / peak * .89) / treeAtlasRows, 0, 0);
      }
    }
    for (let row = 0; row < spine.length - 1; row++) for (let side = 0; side < sides; side++) {
      const a = start + row * (sides + 1) + side, b = a + sides + 1;
      this.indices.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }

  build() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new Float32BufferAttribute(this.positions, 3));
    geometry.setAttribute('normal', new Float32BufferAttribute(this.normals, 3));
    geometry.setAttribute('uv', new Float32BufferAttribute(this.uvs, 2));
    geometry.setAttribute('treeFlex', new Float32BufferAttribute(this.wind, 1));
    geometry.setAttribute('treeSheet', new Float32BufferAttribute(this.sheets, 1));
    if (this.colors) geometry.setAttribute('color', new Float32BufferAttribute(this.colors, 3));
    geometry.setIndex(this.indices);
    return geometry;
  }
}

export function woodlandDetailedGeometry(species: number, software: boolean) {
  if (!software) return fullWoodlandGeometry(species);
  const {form, crown, leanX, leanZ} = woodlandSpecimens[species];
  const rng = treeRandom(94883 + species * 293), geometry = new TreeGeometry();
  const root = new Vector3(0, -.025, 0);
  const fork = new Vector3(leanX * .54, form.base, leanZ * .6);
  const leader = new Vector3(leanX, form.height, leanZ);
  geometry.branch(root, fork, form.trunk, form.trunk * .49, 5);
  geometry.branch(fork, leader, form.trunk * .5, .011, 4);
  const amount=3;
  for (let i = 0; i < crown.length; i += 2) {
    const bough = crown[i], {x,y,z,azimuth} = bough;
    const radius = Math.hypot(x, z);
    const collar = new Vector3(leanX * .6, bough.collar, leanZ * .59);
    const elbow = new Vector3(x * .56, bough.collar + (y - bough.collar) * .82, z * .58);
    if (radius > .16 && i % 4 === 0) {
      const thickness = (1 - y * .64) * form.trunk * .51;
      geometry.branch(collar, elbow, thickness, thickness * .57, 3);
    }
    for (let j = 0; j < amount; j++) {
      const angle = azimuth + j * 2.39996323 + (rng() - .5) * .69;
      const distance = bough.spread * (amount - j) / amount * (.53 + rng() * .47);
      const size = bough.spread * (1.26 + rng() * .94);
      // Leave a dark interior between the larger exterior leaf packets.
      // Alternate their slope so the same bough has several real planes.
      geometry.spray(x + Math.cos(angle) * distance, y + (rng() - .53) * bough.depth * 1.45,
        z + Math.sin(angle) * distance, size, size * (species === 3 ? .67 : .81), angle,
        (j % 2 ? 1 : -1) * (.28 + rng() * 1.12), species, 1, false);
    }
  }
  return geometry.build();
}

const liveLeafTones = [0x628747, 0x648d45, 0x779352, 0x4d7958, 0x547a55];

function appendLeafTuft(geometry: TreeGeometry, origin: Vector3, direction: Vector3, length: number, width: number,
  color: Color, species: number, rng: () => number) {
  const side = new Vector3().crossVectors(vertical,direction).normalize();
  const up = new Vector3().crossVectors(direction,side);
  const tip = origin.clone().addScaledVector(direction,length*.65);
  geometry.branch(origin,tip,.0022,.0009,3);
  for (let leaf=0;leaf<5;leaf++) {
    const turn = ((leaf%2)*2-1)*(.16+.39*rng());
    const height = (rng()-.5)*.20;
    const heading = direction.clone().addScaledVector(side,turn).addScaledVector(up,height).normalize();
    const start = origin.clone().addScaledVector(direction,length*(.03+.14*leaf))
      .addScaledVector(side,width*turn).addScaledVector(up,width*(rng()-.5)*.48);
    const tint = color.clone().multiplyScalar(.76+.26*rng());
    geometry.leafSprig(start,heading,length*(.43+.11*rng()),width*(.50+.10*rng()),(rng()-.55)*.78,tint,species);
  }
}

function appendModeledTwigs(geometry: TreeGeometry, elbow:Vector3, tip:Vector3, radius:number, depth:number,
  azimuth:number, species:number, rng:()=>number, fine?:()=>number) {
  const evergreen = species >= 3;
  const color = new Color(liveLeafTones[species]);
  // Each shoot has a crooked wood spine with its own pairs of leaves. Some
  // project into the tree and leave gaps between the outermost sprays.
  for (let shoot=0;shoot<3;shoot++) {
    const angle = azimuth + (shoot-1)*1.61 + (rng()-.5)*.77;
    const start = elbow.clone().lerp(tip, .51 + .24*rng());
    const bend = tip.clone().add(new Vector3(Math.cos(angle)*radius*.34, (rng()-.50)*depth*1.2,
      Math.sin(angle)*radius*.34));
    const end = tip.clone().add(new Vector3(Math.cos(angle)*radius*(.72+.45*rng()),
      (rng()-.48)*depth*2.6, Math.sin(angle)*radius*(.72+.45*rng())));
    geometry.branch(start,bend,.0075,.0045,3);
    geometry.branch(bend,end,.0045,.0018,3);
    const heading = Math.atan2(end.z-start.z,end.x-start.x);
    const drift = (rng()-.5)*.58;
    const pairs = evergreen ? 6 : 7;
    for (let pair=0;pair<pairs;pair++) {
      const progress = (pair + .8)/(pairs + 1);
      const base = progress < .53 ? start.clone().lerp(bend,progress/.53)
        : bend.clone().lerp(end,(progress-.53)/.47);
      for (const side of [-1,1]) {
        const theta = heading + side*(.64+rng()*1.35);
        const stalk = base.clone().add(new Vector3(Math.cos(theta)*.019,(rng()-.39)*depth*.25,Math.sin(theta)*.019));
        const direction = new Vector3(Math.cos(theta),(rng()-.57)*1.18+drift,Math.sin(theta)).normalize();
        const length = radius*(evergreen?.27+.29*rng():.36+.30*rng())*(1-.29*progress);
        const width = length*(evergreen ? .19+.17*rng() : species===2 ? .39+.19*rng() : .32+.18*rng());
        const shade = .76 + rng()*.39 + .18*progress;
        const leafColor = color.clone().multiplyScalar(shade);
        leafColor.g *= .94 + rng()*.15;
        const curl = (rng()-.55)*.71;
        if(fine) appendLeafTuft(geometry,stalk,direction,length,width,leafColor,species,fine);
        else geometry.leafSprig(stalk,direction,length,width,curl,leafColor,species);
      }
    }
  }
}

function fillInnerCrown(geometry: TreeGeometry, tip: Vector3, radius: number, depth: number, azimuth: number,
  species: number, rng: () => number, fine?: () => number) {
  // Tight, curved leaf packets sit among the interior forks. The smaller
  // modeled branches and leaves continue past these packets on every side.
  const aspect = species >= 3 ? .87 : species === 2 ? 1.05 : .96;
  const width = species === 0 ? 1.82 : 1.69;
  for (let packet=0; packet<4; packet++) {
    const angle = azimuth + packet*2.39996323 + (rng()-.5)*.61;
    const offset = radius * (.18 + .54*rng());
    const size = radius * (width + .39*rng());
    const height = tip.y + depth * ((packet%3-1)*.80 + (rng()-.43)*.67);
    const pitch = (packet%2===0?1:-1) * (.43+(.79*rng()));
    const x = tip.x*.94+Math.cos(angle)*offset, z = tip.z*.94+Math.sin(angle)*offset;
    const flex = .55+.24*rng();
    if (!fine) {
      // Two compact twisted packets leave depth between their leaf edges,
      // using the same four triangles as the broad folded card.
      for (const side of [-1,1]) {
        const facing = angle + side * .44;
        const offset = side * size * .16;
        geometry.spray(x + Math.cos(angle) * offset, height + side * depth * .21, z + Math.sin(angle) * offset,
          size * .83, size * aspect * .83, facing, pitch + side * .34, species, flex, false, true, false, false, 3);
      }
      continue;
    }
    for (let spray=0;spray<4;spray++) {
      const facing = angle + spray*tau/4 + (fine()-.5)*.63;
      const split = size * (.22 + .15*fine());
      geometry.spray(x+Math.cos(facing)*split,height+depth*(fine()-.45),z+Math.sin(facing)*split,
        size*.65,size*aspect*.65,facing,pitch+(fine()-.5)*1.04,species,flex,true,true,false,false,3);
    }
  }
}

export function woodlandCloseGeometry(species: number, foreground = false) {
  return fullWoodlandGeometry(species,true,foreground);
}

function fullWoodlandGeometry(species: number, modeled = false, foreground = false) {
  const {form,crown,leanX,leanZ}=woodlandScaffolds[species], rng=treeRandom(94883+species*293);
  const roots=treeRandom(33739+593*species);
  const inner=modeled?treeRandom(153237+257*species):null;
  const fine=foreground?treeRandom(181829+463*species):undefined;
  const geometry=new TreeGeometry(modeled);
  const evergreen=species>=3, dogwood=species===2;
  const ground=new Vector3(0,-.025,0), lower=new Vector3(-leanX*.26,.17,-leanZ*.22);
  const fork=new Vector3(leanX*.19,dogwood?.28:.39,leanZ*.22);
  const upper=new Vector3(leanX*.64,evergreen?.72:.66,leanZ*.67);
  const leader=new Vector3(leanX,form.height,leanZ);
  geometry.trunk([ground,lower,fork,upper,leader], [form.trunk*1.55,form.trunk*.80,form.trunk*.66,form.trunk*.41,.013], species*1.19);
  for(let i=0;i<4;i++){
    const angle=i*tau/4+roots()*.49;
    const flare=new Vector3(Math.cos(angle)*form.trunk*2.45,.004,Math.sin(angle)*form.trunk*2.45);
    geometry.branch(new Vector3(0,.075,0),flare,form.trunk*.56,.012,3);
  }
  for(let i=0;i<crown.length;i++){
    const {x,y,z,azimuth,collar,spread,depth}=crown[i];
    const root=new Vector3(leanX*collar*.55,collar,leanZ*collar*.55);
    const elbow=new Vector3(x*.51,collar+(y-collar)*(evergreen?.43:.76),z*.51);
    const tip=new Vector3(x,y,z);
    const length=Math.hypot(x,z), oldBranch=i<5&&!evergreen;
    const thickness=form.trunk*(1-y*.57)*(oldBranch?.85:.48);
    if(length>.24&&(modeled||i<5||i%2===1)){
      geometry.branch(root,elbow,thickness,thickness*.51,oldBranch?6:4);
      geometry.branch(elbow,tip,thickness*.54,.006,3);
      if(oldBranch){
        const side=azimuth+(i%2===0?.83:-.83);
        const offshoot=new Vector3(x*.69+Math.cos(side)*spread*.89,y+depth*.74,z*.69+Math.sin(side)*spread*.89);
        geometry.branch(elbow,offshoot,thickness*.47,.004,3);
      }
    }
    if (inner) {
      fillInnerCrown(geometry,tip,spread,depth,azimuth,species,inner,fine);
      appendModeledTwigs(geometry,elbow,tip,spread,depth,azimuth,species,rng,fine);
      continue;
    }
    // Smaller leafy branchlets occupy offset layers around the bough. No
    // large polygon wraps a lobe or crosses from one branchlet to another.
    const angle=azimuth+(rng()-.5)*.70;
    const clearance=Math.max(0,.67-y);
    const center=new Vector3(x*(1-.30*clearance),y+.21*clearance,z*(1-.30*clearance));
    const widthBase=dogwood||species===0?1.47:1.40;
    const aspect=dogwood?1.03:evergreen?.84:1.00;
    for(let j=0;j<6;j++){
      const facing=angle+j*2.39996323+(rng()-.5)*.46;
      const distance=spread*(.22+.77*rng());
      const width=spread*(widthBase+rng()*.69);
      const height=width*aspect;
      const cy=center.y+depth*((j%3-1)*.67+(rng()-.5)*.64);
      const tilt=(j%2?1:-1)*((j%3===0?.36:.96)+rng()*.53);
      geometry.spray(center.x+Math.cos(facing)*distance,cy,center.z+Math.sin(facing)*distance,
        width,height,facing,tilt,species,.51+rng()*.46,false,true,false,false,3);
    }
    const size=spread*(.63+rng()*.28);
    geometry.spray(center.x+Math.cos(angle)*spread*.92,center.y+depth*.33,center.z+Math.sin(angle)*spread*.92,
      size,size*(evergreen?.79:dogwood?.88:1.00),angle+(rng()-.50)*.92,(i%2?1:-1)*(.49+rng()*.73),
      species,.91,true,true,false,!dogwood);
  }
  return geometry.build();
}

function treeCards(planes: number, width = 1.89) {
  const geometry = new TreeGeometry();
  for (let i = 0; i < planes; i++) {
    geometry.spray(0, .51, 0, width, 1.14, tau * i / (2 * planes), 0, 0, 1, false, false, true);
  }
  return geometry.build();
}

export function woodlandMiddleGeometry(rich = false) {
  const tree = new TreeGeometry();
  tree.branch(new Vector3(0, -.025, 0), new Vector3(.035, .89, -.027), .091, .022, 5);
  if (rich) {
    const rng=treeRandom(105911),crown=woodlandScaffolds[0].crown;
    for (const [i,bough] of crown.entries()) {
      const {x,y,z,azimuth,spread,depth,collar} = bough;
      if(i<3){
        const shoulder=new Vector3(x*.37,collar+(y-collar)*.55,z*.37);
        const elbow=new Vector3(x*.76,y-depth*.19,z*.79);
        // The thick shoulder turns gradually before the thinner outer fork.
        // The separate packet above it can leave gaps without exposing a card edge.
        tree.branch(new Vector3(.016,collar,-.012),shoulder,.051-i*.005,.031,3);
        tree.branch(shoulder,elbow,.031,.008,3);
      }else if(i===9||i===13){
        tree.branch(new Vector3(.016,collar,-.012),new Vector3(x*.79,y,z*.79),.028,.006,3);
      }
      const angle=azimuth+(i%2?.79:-.72)+(rng()-.5)*.50;
      const slope=(i%3===0?-1:1)*(.66+rng()*.69);
      const lift=(rng()-.5)*depth*.41;
      tree.spray(x*.96,y+lift,z*.96,spread*(2.57+rng()*.39),spread*2.19,angle,slope,0,.94,true,false,false,true,3);
      if(i%3===0&&i<crown.length-1){
        tree.spray(x*.68,y+.02+lift,z*.72,spread*2.33,spread*1.91,angle+1.11,-slope*.72,0,.85,false,false,false,false,3);
      }
    }
    return tree.build();
  }
  const sprays = 9;
  for (let i = 0; i < sprays; i++) {
    const t = i / (sprays - 1), angle = i * 2.39996323;
    const radius = .65 * Math.sin(Math.PI * (.21 + t * .72));
    const size = .75 - t * .25;
    tree.spray(Math.cos(angle) * radius, .52 + t * .47, Math.sin(angle) * radius,
      size, size * .85, angle + .33, i % 2 ? -.94 : .55, 0, .96, true, false);
  }
  return tree.build();
}

// Pass 28 grove mask (GLSL expression): ridge-and-hollow noise from the world position; trees in a
// hollow thin out (soft clearings) once they are farther than ~130 m from the camera.
function groveKeep(foot:string,a:string,b:string){
  return `(1.0 - step(mix(.16,.92,smoothstep(-.55,-.02,
      sin(${foot}.x*.0131+1.3*sin(${foot}.z*.0089)) * sin(${foot}.z*.0157+1.1*sin(${foot}.x*.0107)))),
      ${a}*.6+${b}*.4) * smoothstep(90.0,190.0,length(cameraPosition-${foot})))`;
}

function plantShader(time: {value: number}, kind: 'detail' | 'crossed' | 'impostor', rich: boolean, hasNormal = false,
  spreadCrown = true, openAtlas?: Texture, streetPruning = false, modeled = false) {
  // Pass 28: the compact (software) crossed cards and distant billboards get rounder, broader
  // crowns, grove-scale clustering with soft clearings, and a darker lower crown. All of it is
  // computed from the instance position in the existing vertex/fragment programs.
  const compactCrown = kind !== 'detail';
  // Pass 29 variety and near-crown limits apply to the detailed (open leaf atlas) presets only: Auto Low runs the Pass 28 shader unchanged.
  const toneVariety = !!openAtlas;
  return (shader: WebGLProgramParametersWithUniforms) => {
    shader.uniforms.replicaWindTime = time;
    if (openAtlas) shader.uniforms.replicaOpenLeaves = {value:openAtlas};
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute float treeFlex;
      attribute float treeSheet;
      uniform float replicaWindTime;
      ${streetPruning ? 'attribute float plantHeadroom;' : ''}
      ${kind === 'detail' ? '' : 'attribute float plantSpecies;'}
      ${hasNormal ? 'varying float woodlandBark;' : ''}
      ${modeled ? 'varying float woodlandBlade;' : ''}
      ${openAtlas ? 'varying float woodlandLeaf; varying float woodlandHeight; varying float woodlandProximity;' : ''}
      ${compactCrown ? 'varying float compactShade;' : ''}
      ${toneVariety ? 'varying float compactVar;' : ''}
      ${compactCrown && !toneVariety ? 'varying float groveDark;' : ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
      ${compactCrown ? 'compactShade = mix(.5 + .5 * smoothstep(.02,.95,position.y), smoothstep(.02,.95,position.y), step(.1, fract(plantSpecies))) * step(.5,treeSheet);' : ''}
      ${compactCrown && !toneVariety ? `
      // Pass 36: woodland groves darken per grove (deep forest, olive and pine greens with interior shadow variation); yard trees keep their tone.
      #ifdef USE_INSTANCING
      float groveTone = .5 + .5 * sin(instanceMatrix[3].x * .0173 + 1.3) * sin(instanceMatrix[3].z * .0139 - .7);
      groveDark = mix(.90, mix(.62, .80, groveTone), step(.1, fract(plantSpecies)));
      #else
      groveDark = 1.0;
      #endif` : ''}
      ${toneVariety ? `
      #ifdef USE_INSTANCING
      compactVar = fract(dot(instanceMatrix[3].xz, vec2(.1347,.2711)) * 7.77 + .19);
      #else
      compactVar = .5;
      #endif` : ''}
      ${modeled ? 'woodlandBlade = step(3.5, treeSheet);' : ''}
      ${openAtlas ? 'woodlandLeaf = step(0.5, treeSheet); woodlandHeight = position.y; woodlandProximity = clamp(length(position.xz),0.0,1.0);' : ''}
      #ifdef USE_INSTANCING
        float treePhase = dot(instanceMatrix[3].xz, vec2(.054, .083));
        float treeWind = sin(replicaWindTime * 1.7 + treePhase) * .024
          + sin(replicaWindTime * 2.9 + treePhase * 1.6) * .012;
        transformed.xz += vec2(1.0,.5) * treeWind * treeFlex * clamp(position.y,0.0,1.0);
        ${kind === 'crossed' ? `
        // Pass 27: per-instance crown scale, lopsided lobes, lean and crown height from the
        // instance position alone (no new attribute, draw or per-frame JS).
        float crownA = fract(dot(instanceMatrix[3].xz, vec2(.3719,.2113)) * 7.31);
        float crownB = fract(dot(instanceMatrix[3].xz, vec2(.1137,.4871)) * 5.17 + .37);
        float crownC = fract(dot(instanceMatrix[3].zx, vec2(.2593,.1801)) * 9.13 + .71);
        float crownLeaf = step(.35, treeFlex);
        transformed.x *= mix(1.0, 1.0 + (crownB - .5) * .54 * sign(transformed.x + .0001), crownLeaf);
        transformed.xz *= mix(vec2(1.0), vec2(.86 + .28 * crownA, .86 + .28 * crownC), crownLeaf);
        transformed.x += (crownC - .5) * .34 * position.y * position.y * crownLeaf;
        transformed.y *= mix(1.0, .86 + .28 * crownB, smoothstep(.25,.9,position.y) * crownLeaf);
        ${compactCrown ? `
        vec3 compactFoot = (modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
        float compactGrove = step(.1, fract(plantSpecies));
        float compactKeep = mix(1.0, ${groveKeep('compactFoot','crownA','crownB')}, compactGrove);
        // Rounder, broader Ozark crown: wider and a little lower, wider towards mid height.
        float compactAspect = length(instanceMatrix[0].xyz) / max(.01, length(instanceMatrix[1].xyz));
        float compactWiden = clamp((.42 + .14 * crownA) / max(.05, compactAspect), 1.0, 2.5);
        ${toneVariety ? `// Pass 29: crowns close to the camera widen less, so foreground yard trees stop clumping into one dark mass.
        compactWiden = mix(1.0 + (compactWiden - 1.0) * .12, compactWiden, smoothstep(70.0, 260.0, length(cameraPosition - compactFoot)));` : ''}
        // Pass 30: residential/yard trees (sparse plantings) keep a narrow, crisp deciduous crown; only dense woodland groves get the broad Ozark profile.
        transformed.xz *= mix(1.0, mix(.94 + .1 * crownA, compactWiden * (.9 + .16 * sin(clamp(position.y,0.0,1.0) * 2.4 + .5)), compactGrove), crownLeaf);
        transformed.y *= mix(1.0, mix(.98 + .1 * crownC, .92 - .08 * crownC, compactGrove), crownLeaf);
        transformed *= compactKeep;
        ` : ''}
        ` : ''}
        ${rich && spreadCrown && kind !== 'impostor' ? `
          float radiusRatio = length(instanceMatrix[0].xyz) / max(0.01, length(instanceMatrix[1].xyz));
          vec2 pattern = fract(instanceMatrix[3].xz * vec2(.1931,.2753) + instanceMatrix[3].zx * vec2(.617,.1657));
          float crownWidth = 1.0 + .37 * (1.0 - smoothstep(.13, .33, radiusRatio));
          float foliage = step(.35, treeFlex);
          transformed.xz *= mix(vec2(1.0), crownWidth * (.94 + pattern * vec2(.25,.17)), foliage);
          transformed.xz += (pattern - .5) * .22 * position.y * position.y;
          // Each tree bunches its own leaf masses out and draws the gaps in, so
          // neighbours differ. It follows the vertex position, so LODs agree.
          float cluster = sin(atan(position.z, position.x + .00001) * 3.0 + position.y * 8.0 + treePhase * 3.1)
            * sin(position.y * 13.0 + treePhase * 1.7 + 1.3);
          transformed.xz *= 1.0 + .2 * cluster * foliage;
          transformed.y += .035 * cluster * foliage;
          ${streetPruning ? `
            if (plantHeadroom > 0.0) {
              float headroom = min(.61, plantHeadroom / length(instanceMatrix[1].xyz));
              float rootRadius = length(position.xz);
              float branchTip = smoothstep(.17,.34,rootRadius) * smoothstep(.22,.37,position.y);
              float crownTrim = max(foliage,branchTip*.79);
              float lowerCrown = 1.0 - smoothstep(headroom,headroom+.23,position.y);
              float lift = min(.22,max(0.,headroom-position.y)*.94);
              transformed.y += lift * crownTrim;
              float lowerSpread = clamp(plantHeadroom/2.9,0.,1.) * lowerCrown * crownTrim;
              float boughCurve = .16 + .07 * sin(dot(position.xz,vec2(7.2,4.9))+pattern.x*4.);
              transformed.xz *= 1.0 - lowerSpread * boughCurve;
              ${modeled ? `
                float raisedFork = smoothstep(3.0,4.15,plantHeadroom) * foliage *
                  (1.0-smoothstep(.43,.73,position.y));
                // The interior stays lifted. Allow the outer leaves to hang
                // across the verge once the bough is above mapped clearance.
                float outerCrown = smoothstep(.28,.79,rootRadius);
                transformed.y += .13 * raisedFork * (1.0 - .95 * outerCrown);
                float clearEave = smoothstep(headroom,headroom+.10,position.y) *
                  (1.0-smoothstep(.62,.84,position.y));
                float wideCrown = smoothstep(.29,.46,radiusRatio);
                float vergeCrown = smoothstep(3.0,4.15,plantHeadroom);
                transformed.xz *= 1.0 + .23 * clearEave * wideCrown * vergeCrown * outerCrown * foliage;
              ` : ''}
            }` : ''}
          ${kind === 'crossed' ? `
            // Slightly open and twist individual silhouettes while the trunk
            // and surveyed placement stay aligned between the distance bands.
            float maturity = fract(dot(pattern,vec2(31.47,79.27)));
            float upperCrown = smoothstep(.42,.97,position.y);
            vec2 radial = transformed.xz;
            float twist = (maturity - .5) * upperCrown * .40;
            transformed.xz += vec2(-radial.y,radial.x) * twist * foliage;
            transformed.y += (pattern.x - .50) * upperCrown * .11 * foliage;
            if (plantSpecies > 2.5) {
              bool cedar = plantSpecies < 3.5;
              float treeHeight = clamp(position.y,0.0,1.0);
              float needleTiers = cedar ? 1.17 - .54 * smoothstep(.40,1.08,position.y) : .92 - .12 * sin(treeHeight * 11.0);
              transformed.xz *= mix(1.0, needleTiers, foliage);
              transformed.y *= cedar ? .64 + .34 * treeHeight : 1.29 - .25 * treeHeight;
            } else if (plantSpecies > 1.5) {
              transformed.y *= .77 + .08 * smoothstep(.16,.77,position.y);
              transformed.xz *= mix(1.0, 1.04 - .16 * upperCrown, foliage);
            } else if (plantSpecies > .5) {
              transformed.xz *= mix(1.0,.92 - .09 * upperCrown,foliage);
            }` : ''}
        ` : ''}
      #endif`);
    if (kind !== 'detail') shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
      #ifdef USE_MAP
      if (treeSheet > 0.5) {
        float species = floor(plantSpecies + .05);
        float viewCell = species + 8.0;
        ${kind === 'impostor' ? `
          vec3 plantCentre = (modelMatrix * instanceMatrix * vec4(0.0,0.5,0.0,1.0)).xyz;
          vec3 plantSight = normalize(cameraPosition - plantCentre);
          ${rich ? `
            vec3 localSide = normalize(mat3(modelMatrix * instanceMatrix)[2]);
            vec3 localRight = normalize(mat3(modelMatrix * instanceMatrix)[0]);
            float sightSide = dot(plantSight, localSide);
            float sightRight = dot(plantSight, localRight);
            // Three side views span 120 degrees each.
            if (sightSide < abs(sightRight) * .58) {
              viewCell = sightRight > 0.0 ? 25.0 + species : (species < 2.0 ? 30.0 + species : 19.0 + species);
            }
          ` : ''}
          if (abs(plantSight.y) > .68) viewCell = species + 16.0;
        ` : `if (treeSheet < 1.5${rich ? ' || treeSheet > 2.5' : ''}) viewCell = species;`}
        #ifdef USE_INSTANCING
        // Pass 27: half of the instances mirror their baked crown so neighbours stop repeating.
        if (fract(dot(instanceMatrix[3].xz, vec2(.3719,.2113)) * 3.77 + .19) > .5) vMapUv.x = 1.0 - vMapUv.x;
        #endif
        vMapUv = (vMapUv + vec2(mod(viewCell, 8.0), floor(viewCell / 8.0))) / vec2(8.0, 4.0);
      }
      #endif`);
    if (toneVariety) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float compactVar;');
      if (!compactCrown) shader.fragmentShader = shader.fragmentShader.replace('#include <map_fragment>', `#include <map_fragment>
          // Pass 29: close-range detailed crowns get per-tree variety (lighter, yellower or cooler crowns) and a lift.
          diffuseColor.rgb *= mix(vec3(1.06,1.08,1.02), vec3(1.07,1.06,.96), smoothstep(.45,1.0,compactVar)) * (.98 + .14 * compactVar);
          diffuseColor.rgb *= vec3(.90,.97,.95);`);
    }
    if (compactCrown) {
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', `#include <common>\nvarying float compactShade;${toneVariety ? '' : '\nvarying float groveDark;'}`)
        .replace('#include <map_fragment>', `#include <map_fragment>
          ${toneVariety ? '' : 'diffuseColor.rgb *= groveDark * mix(vec3(1.0), vec3(.93,.98,.95), 1.0 - groveDark) * mix(.94, 1.0, compactShade);'}
          // Dark, cool lower crown and bright sunlit top give the canopy shadow depth.
          diffuseColor.rgb *= mix(${toneVariety ? '.72, 1.04' : '.76, 1.06'}, compactShade) * mix(${toneVariety ? 'vec3(.9,.98,.93)' : 'vec3(.88,.97,.92)'}, vec3(1.0), compactShade);
          ${toneVariety ? 'diffuseColor.rgb *= mix(vec3(1.03,1.06,1.02), vec3(1.06,1.05,.95), smoothstep(.5,1.0,compactVar)) * (.95 + .12 * compactVar);\n          diffuseColor.rgb *= vec3(.88,.96,.94);' : ''}`);
    }
    if (hasNormal) {
      shader.vertexShader = shader.vertexShader.replace('#include <uv_vertex>', `#include <uv_vertex>
        woodlandBark = 1.0 - step(0.5, treeSheet);
        #ifdef USE_NORMALMAP
        vNormalMapUv = (uv * vec2(8.0,4.0) - vec2(.06,3.06)) / .89;
        #endif`);
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float woodlandBark;')
        .replace('#include <normal_fragment_maps>', `vec3 leafNormal = normal;
          #include <normal_fragment_maps>
          normal = normalize(mix(leafNormal, normal, woodlandBark));`);
    }
    if (openAtlas) {
      const scattering = kind === 'detail' ? '.69' : kind === 'crossed' ? '.47' : '.27';
      shader.fragmentShader = shader.fragmentShader.replace('#include <common>',`#include <common>
        uniform sampler2D replicaOpenLeaves;
        varying float woodlandLeaf;
        varying float woodlandHeight;
        varying float woodlandProximity;
        ${modeled ? 'varying float woodlandBlade;' : ''}`)
        .replace('#include <map_fragment>', `${modeled ? 'if (woodlandBlade < 0.5) ' : ''}diffuseColor *= texture2D(replicaOpenLeaves, vMapUv);
          // Direct light reaches outer branches first. The inner forks stay
          // darker without turning every lower leaf into a black silhouette.
          float crownExposure = mix(.77, 1.11, smoothstep(.28,.98,woodlandHeight));
          ${kind === 'impostor' || !spreadCrown ? '' : 'crownExposure *= mix(.76, 1.11, smoothstep(.18, .86, woodlandProximity));'}
          diffuseColor.rgb *= mix(1.0, crownExposure, woodlandLeaf);`)
        .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>
          ${kind !== 'detail' ? '' : `
            // a packet of leaves scatters from both sides of its local crown
            // surface, even as the view crosses one of its skinned triangles
            #ifdef DOUBLE_SIDED
            normal *= mix(1.0, faceDirection, woodlandLeaf${modeled ? ' * (1.0 - woodlandBlade)' : ''});
            #endif
          `}`)
        .replace('#include <opaque_fragment>', `
          // Multiple scattering through thin leaves lifts shade using the
          // current sky light. Bark and the ground-facing shadow stay solid.
          outgoingLight += reflectedLight.indirectDiffuse * (woodlandLeaf * ${scattering});
          ${kind !== 'impostor' ? `
            #if NUM_DIR_LIGHTS > 0
            vec3 leafSun = directionalLights[0].direction;
            float back = max(0.0, -dot(normal, leafSun));
            float towardSun = max(0.0, dot(-geometryViewDir, leafSun));
            // Leaf tissue filters the direct beam. Limit the energy against
            // the diffuse field so foliage behind a wall does not glow.
            vec3 tissue = vec3(.76, 1.0, .48) * diffuseColor.rgb * directionalLights[0].color;
            vec3 transmitted = tissue * back * (.17 + .25 * towardSun * towardSun);
            vec3 limit = reflectedLight.indirectDiffuse * 1.35 + reflectedLight.directDiffuse * .38;
            outgoingLight += min(transmitted, limit) * woodlandLeaf;
            ${kind === 'detail' ? `
              // Some daylight scatters back through the small shaded leaves
              // from nearby foliage and the ground below the crown.
              float leafBounce = clamp(dot(directionalLights[0].color,vec3(.2126,.7152,.0722))*.21,0.0,.26);
              outgoingLight += diffuseColor.rgb * vec3(.87,1.,.71) * leafBounce * mix(.19,1.,woodlandLeaf);
            ` : ''}
            #endif
          ` : ''}
          #include <opaque_fragment>`);
    }
    if (kind === 'impostor') shader.vertexShader = shader.vertexShader.replace('#include <project_vertex>', `
      vec3 plantCentreWorld = (modelMatrix * instanceMatrix * vec4(0.0,0.5,0.0,1.0)).xyz;
      vec3 plantView = normalize(cameraPosition - plantCentreWorld + vec3(0.0001,0.0,0.0001));
      vec3 plantRight = normalize(cross(vec3(0.0,1.0,0.0),plantView));
      vec3 plantFootWorld = (modelMatrix * instanceMatrix * vec4(0.0,0.0,0.0,1.0)).xyz;
      float high = smoothstep(0.53,0.86,abs(plantView.y));
      vec3 plantUp = normalize(mix(vec3(0.0,1.0,0.0),cross(plantView,plantRight),high));
      vec2 scale = vec2(length(instanceMatrix[0].xyz), mix(length(instanceMatrix[1].xyz),length(instanceMatrix[2].xyz)*1.87,high));
      vec2 crownSize = vec2(1.0);
      ${rich && spreadCrown ? `
        float widthRatio = scale.x / max(.01,length(instanceMatrix[1].xyz));
        float crownWidening = .37 * (1.0 - smoothstep(.13,.33,widthRatio));
        crownSize += vec2(max(high,smoothstep(.29,.53,position.y)),high) * crownWidening;
        crownSize.x *= .94 + fract(dot(plantFootWorld.xz,vec2(.227,.164))) * .23;
      ` : ''}
      float cardA = fract(dot(plantFootWorld.xz, vec2(.3719,.2113)) * 7.31);
      float cardB = fract(dot(plantFootWorld.xz, vec2(.1137,.4871)) * 5.17 + .37);
      float cardC = fract(dot(plantFootWorld.zx, vec2(.2593,.1801)) * 9.13 + .71);
      crownSize.x *= .88 + .26 * cardA;
      crownSize.y *= .84 + .32 * cardB;
      ${compactCrown ? `
        float compactGrove = step(.1, fract(plantSpecies));
        float compactKeep = mix(1.0, ${groveKeep('plantFootWorld','cardA','cardB')}, compactGrove);
        float compactAspect = scale.x / max(.01, length(instanceMatrix[1].xyz));
        crownSize.x *= mix(1.0, clamp((.42 + .14 * cardC) / max(.05, compactAspect), 1.0, 2.5), compactGrove) * compactKeep;
        crownSize.y *= mix(1.0, .92 - .06 * cardA, compactGrove) * compactKeep;
      ` : ''}
      float cardX = transformed.x * (1.0 + (cardC - .5) * .5 * sign(transformed.x + .0001))
        + (cardA - .5) * .32 * max(transformed.y, 0.0) * max(transformed.y, 0.0);
      vec4 plantWorld = vec4(mix(plantFootWorld,plantCentreWorld,high) + plantRight * cardX * scale.x * crownSize.x
        + plantUp * (transformed.y - 0.51 * high) * scale.y * crownSize.y,1.0);
      vec4 mvPosition = viewMatrix * plantWorld;
      gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <worldpos_vertex>',`#if defined( USE_ENVMAP ) || defined ( DISTANCE ) || defined ( USE_SHADOWMAP ) || defined ( USE_TRANSMISSION ) || NUM_SPOT_LIGHT_COORDS > 0
      vec4 worldPosition = plantWorld;
      #endif`);
  };
}

function newPool(scene: Group, geometry: BufferGeometry, atlas: Texture, capacity: number,
  kind: 'detail' | 'crossed' | 'impostor', rich: boolean, time: {value: number}, bark: Texture | null = null, shadows = false, spreadCrown = true,
  streetPruning = false) {
  const modeled=geometry.hasAttribute('color');
  const openAtlas=rich ? replicaOpenTreeAtlas() : undefined;
  const opts = {map: atlas, side: DoubleSide, alphaTest: openAtlas ? treeAlphaCut : rich ? .37 : .43};
  const material = bark ? new MeshStandardMaterial({...opts, normalMap: bark, roughness: .92, vertexColors:modeled})
    : new MeshLambertMaterial({...opts, vertexColors:modeled});
  if(openAtlas)material.addEventListener('dispose',()=>openAtlas.dispose());
  const bind = plantShader(time, kind, rich, Boolean(bark), spreadCrown, openAtlas, streetPruning, modeled);
  material.onBeforeCompile = bind;
  const programKey = () => `replica-woodland-${kind}-${rich}-${Boolean(bark)}-${spreadCrown}-${Boolean(openAtlas)}${streetPruning?':walk-clearance':''}${modeled?':leaf-geometry':''}`;
  material.customProgramCacheKey = programKey;
  const mesh = new WoodlandPool(geometry, material, capacity);
  mesh.name = modeled ? 'Replica trees modeled crown' : `Replica trees ${kind}`;
  mesh.frustumCulled = false;
  mesh.visible = false;
  mesh.count = 0;
  dynamicWoodlandAttribute(mesh.instanceMatrix);
  mesh.instanceColor = dynamicWoodlandAttribute(new InstancedBufferAttribute(new Float32Array(capacity * 3), 3));
  mesh.renderOrder = 6;
  if (kind !== 'detail') geometry.setAttribute('plantSpecies', dynamicWoodlandAttribute(new InstancedBufferAttribute(new Float32Array(capacity), 1)));
  if (streetPruning) geometry.setAttribute('plantHeadroom',dynamicWoodlandAttribute(new InstancedBufferAttribute(new Float32Array(capacity),1)));
  if (shadows) {
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    const depth = new MeshDepthMaterial({...opts, depthPacking: RGBADepthPacking});
    depth.onBeforeCompile = plantShader(time, kind, rich, false, spreadCrown, openAtlas, streetPruning, modeled);
    depth.customProgramCacheKey = () => `${programKey()}-depth`;
    mesh.customDepthMaterial = depth;
    geometry.addEventListener('dispose', () => depth.dispose());
  }
  scene.add(mesh);
  return mesh;
}

function campusShrubBatch(scene: Group, atlas: Texture, sites: readonly CampusShrub[], rich: boolean, time: {value: number}) {
  if (!sites.length) return null;
  let mesh: InstancedMesh;
  if (rich) {
    const geometry = new TreeGeometry();
    for (let i = 0; i < 8; i++) {
      const angle = i * 2.39996323, t = i / 7;
      const radius = .51 - t * .23;
      geometry.spray(Math.cos(angle) * radius, .38 + t * .28, Math.sin(angle) * radius,
        .88 - t * .13, .70, angle + .41, i % 2 ? .88 : -.20, 0, .5, true, false);
    }
    const foliage = geometry.build(), position = foliage.getAttribute('position');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i), y = position.getY(i), z = position.getZ(i);
      const radius = Math.max(1, Math.hypot(x,z));
      position.setXYZ(i,x/radius,Math.min(1,Math.max(0,y)),z/radius);
    }
    mesh = newPool(scene, foliage, atlas, sites.length, 'crossed', true, time, null, false, false);
  } else {
    const geometry = new SphereGeometry(1, 6, 4).scale(1, .5, 1).translate(0,.5,0);
    mesh = new InstancedMesh(geometry, new MeshLambertMaterial(), sites.length);
    scene.add(mesh);
  }
  mesh.name = 'Crystal Bridges path shrubs';
  mesh.visible = true;
  mesh.count = sites.length;
  mesh.frustumCulled = true;
  const orientation = new Matrix4(), foliageTint = new Color(0xf1efdf);
  const species = mesh.geometry.getAttribute('plantSpecies') as InstancedBufferAttribute | undefined;
  for (let i = 0; i < sites.length; i++) {
    const {x,y,z,width,height,depth,color} = sites[i];
    orientation.makeRotationY(tau * ((i * .61803) % 1));
    copyMatrix.makeScale(width,height,depth).multiply(orientation).setPosition(x,y,z);
    mesh.setMatrixAt(i,copyMatrix);
    tint.setHex(color);
    if (rich) tint.lerp(foliageTint, .66);
    mesh.setColorAt(i,tint);
    species?.setX(i,14);
  }
  mesh.computeBoundingSphere();
  return mesh;
}

function newContactShadows(scene:Group){
  const material=new MeshBasicMaterial({color:0x121710,opacity:.49,transparent:true,depthWrite:false,
    polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1,toneMapped:false});
  material.onBeforeCompile=shader=>{
    shader.vertexShader=shader.vertexShader.replace('#include <common>','#include <common>\nvarying vec2 stampUV;')
      .replace('#include <uv_vertex>','#include <uv_vertex>\nstampUV = uv;');
    shader.fragmentShader=shader.fragmentShader.replace('#include <common>','#include <common>\nvarying vec2 stampUV;')
      .replace('#include <color_fragment>',`#include <color_fragment>
      vec2 shadowUV = stampUV * 2.0 - 1.0;
      float d = dot(shadowUV, shadowUV);
      float fray = sin(shadowUV.x * 19.0 + shadowUV.y * 12.0) * sin(shadowUV.y * 24.0 - shadowUV.x * 14.0);
      float roots = 1.0 - smoothstep(.005, .11, d);
      float canopy = (1.0 - smoothstep(.06, .94, d + fray * .17)) * (.59 + .32 * fray);
      diffuseColor.a *= min(1.0, roots * .74 + canopy * .51);`);
  };
  material.customProgramCacheKey=()=> 'replica-woodland-contact-shadows';
  const geometry=new PlaneGeometry(2,2).rotateX(-Math.PI/2);
  const batch=new InstancedMesh(geometry,material,24);
  batch.name='Replica woodland contact shadows';
  batch.frustumCulled=false;
  batch.visible=false;
  batch.count=0;
  dynamicWoodlandAttribute(batch.instanceMatrix);
  scene.add(batch);
  return batch;
}

const byName=(name:string)=>/maple/i.test(name)?1:/dogwood/i.test(name)?2:/cedar/i.test(name)?3:/pine/i.test(name)?4:0;
function logicalSpecies(name:string,seed:number,far:boolean){
  if(far||!/^forest/i.test(name)){
    const roll=seed%100;
    return roll<10?3:roll<19?4:roll<29?2:roll<56?1:0;
  }
  const measured=byName(name);
  // Vary inferred canopy stands while keeping the surveyed trunk transforms.
  const roll=seed%64;
  return measured!==0?measured:roll<6?3:roll<11?4:0;
}

const windowFar=256, windowNear=48;
const groveDensity=30;

function streetCanopyHeadroom({sidewalks,roads}:StreetEdges) {
  type Segment={x:number;z:number;dx:number;dz:number;lengthSquared:number;width:number;clearance:number;near:number;far:number};
  const size=24, cells=new Map<string,Segment[]>();
  const add=({a,b,width}:Navigation['sidewalks'][number]|Navigation['roads'][number], clearance:number, near:number, far:number)=>{
    const [x,z]=a, dx=b[0]-x, dz=b[1]-z;
    const lengthSquared=dx*dx+dz*dz;
    if(lengthSquared<.001)return;
    const halfWidth=width*.5, padding=halfWidth+far;
    const segment={x,z,dx,dz,lengthSquared,width:halfWidth,clearance,near,far};
    for(let ix=Math.floor((Math.min(x,b[0])-padding)/size);ix<=Math.floor((Math.max(x,b[0])+padding)/size);ix++){
      for(let iz=Math.floor((Math.min(z,b[1])-padding)/size);iz<=Math.floor((Math.max(z,b[1])+padding)/size);iz++){
        const key=`${ix}:${iz}`, cell=cells.get(key);
        if(cell)cell.push(segment);
        else cells.set(key,[segment]);
      }
    }
  };
  for(const walk of sidewalks)if(walk.kind==='sidewalk')add(walk,2.88,3.2,5.7);
  // Some residential blocks have mapped road surfaces but no surveyed walk.
  // Keep a lower, gradually thinning clearance across those street verges.
  for(const road of roads){
    if(road.kind!=='residential'&&road.kind!=='living_street')continue;
    // The mature street trees along Northwest J have lifted roadside boughs.
    // Let their trunks fork into a full crown above the verge.
    if(road.name==='Northwest J Street')add(road,4.25,9.6,13.4);
    else add(road,2.62,7.9,10.1);
  }
  if(!cells.size)return undefined;
  const known=new WeakMap<Plant,number>();
  return (plant:Plant)=>{
    const cached=known.get(plant);
    if(cached!==undefined)return cached;
    let height=0;
    const key=`${Math.floor(plant.x/size)}:${Math.floor(plant.z/size)}`;
    for(const segment of cells.get(key)??[]){
      const x=plant.x-segment.x, z=plant.z-segment.z;
      const t=Math.max(0,Math.min(1,(x*segment.dx+z*segment.dz)/segment.lengthSquared));
      const edge=Math.hypot(x-t*segment.dx,z-t*segment.dz)-segment.width;
      const weight=Math.max(0,Math.min(1,(segment.far-edge)/(segment.far-segment.near)));
      height=Math.max(height,segment.clearance*weight*weight*(3-2*weight));
    }
    known.set(plant,height);
    return height;
  };
}

export class ReplicaNaturalFoliage {
  private readonly time={value:0};
  private readonly cells: Cell[];
  private near: (WoodlandPool|null)[] = [];
  private close: (WoodlandPool|undefined)[] = [];
  private foreground: (WoodlandPool|undefined)[] = [];
  private middle: WoodlandPool|null = null;
  private distant!: WoodlandPool;
  private undergrowth: WoodlandPool|null = null;
  private contactShadows: InstancedMesh|null = null;
  private campusPlanting: InstancedMesh|null = null;
  private readonly rank: Plant[]=[];
  private readonly nearSet=new Set<Plant>();
  private readonly lastEye=new Vector3();
  private lastReach=-1;
  private lastTier=-1;
  private lastFrustum?: Frustum;
  private readonly lowFocus={x:0,y:0,z:0,reach:0,stable:false};
  private readonly far: boolean;
  private readonly actualSoftware: boolean;
  private atlas: Texture;
  private readonly bark: Texture|null;
  private readonly counts: readonly number[];
  private readonly total: number;
  private readonly streetEdges?: StreetEdges;
  private readonly modeledClose: boolean;
  private closeShadows = false;
  private streetHeadroom?: (plant:Plant)=>number;
  private offPavement?: ReturnType<typeof pavementClearance>;
  private readonly openGround?: NaturalFoliageOptions['openGround'];
  private readonly thickets=new WeakMap<Plant,Planting[]>();
  private software: boolean;
  private compactView?: Frustum;
  private readonly compactEdgePlanes:Plane[]=[];

  constructor(private readonly scene: Group, sources: readonly InstancedMesh[], options: NaturalFoliageOptions,
    private readonly campusShrubs: readonly CampusShrub[] = []) {
    this.far = !!options.far;
    this.actualSoftware = !!options.software;
    this.software = this.actualSoftware && !options.detailed;
    this.streetEdges=options.streetEdges;
    this.openGround=options.openGround;
    this.modeledClose = !!options.modeledClose && !this.far;
    this.atlas = replicaTreeAtlas(this.software ? 1 : 2);
    const inverse=scene.matrixWorld.clone().invert();
    const yawMatrix=new Matrix4();
    const buckets=new Map<string,Cell>(), bounding=new Vector3();
    const width=this.far?windowFar:windowNear;
    const counts=new Array<number>(treeSpecies.length).fill(0);
    const originalSources=new Set(sources);
    const originalGeometry=new Set(sources.map(source=>source.geometry));
    const originalMaterials=new Set(sources.flatMap(source=>[source.material].flat()));
    const originalMaps=new Set([...originalMaterials].flatMap(material=>Object.values(material).filter(value=>value instanceof Texture)));
    scene.traverse(node=>{
      if(!(node instanceof Mesh)||originalSources.has(node as InstancedMesh))return;
      originalGeometry.delete(node.geometry);
      for(const material of [node.material].flat()){
        originalMaterials.delete(material);
        for(const value of Object.values(material))if(value instanceof Texture)originalMaps.delete(value);
      }
    });
    let total=0;
    for(const source of sources){
      source.updateWorldMatrix(true,false);
      tileRelative.multiplyMatrices(inverse,source.matrixWorld);
      for(let i=0;i<source.count;i++){
        source.getMatrixAt(i,copyMatrix);
        const transform=new Matrix4().multiplyMatrices(tileRelative,copyMatrix);
        bounding.setFromMatrixPosition(transform).applyMatrix4(scene.matrixWorld);
        const {x,y,z}=bounding, key=`${Math.floor(x/width)}:${Math.floor(z/width)}`;
        const seed=(Math.imul(Math.round(x*5),734593)^Math.imul(Math.round(z*5),58337))>>>0;
        const species=logicalSpecies(source.name,seed,this.far);
        const cell=buckets.get(key)??{plants:[],bounds:new Sphere(),richBounds:new Sphere(),accepted:false,
          compactEdge:false,compactHidden:false,plantRadius:0};
        transform.multiply(yawMatrix.makeRotationY((seed%977)*tau/977));
        cell.plants.push({transform,x,y,z,species,seed,detail:-1,height:0,compactBounds:new Sphere(bounding.clone()),
          compactVisible:true,viewDistanceSquared:0});
        buckets.set(key,cell);
        counts[species]++;
        total++;
      }
      source.removeFromParent();
      source.dispose();
    }
    // Pass 30: woodland groves are dense stands; yard and street trees sit in sparse plantings. Count the trees in the 3 x 3
    // neighbouring 30 m cells (load time only) and mark sparse ones, so the shader can keep their crowns crisp.
    if(!this.far){
      const gridCells=new Map<string,number>(), gx=(x:number)=>Math.floor(x/30);
      for(const cell of buckets.values())for(const plant of cell.plants){
        const key=`${gx(plant.x)}:${gx(plant.z)}`;gridCells.set(key,(gridCells.get(key)??0)+1);
      }
      for(const cell of buckets.values())for(const plant of cell.plants){
        let near=0;const ix=gx(plant.x),iz=gx(plant.z);
        for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)near+=gridCells.get(`${ix+a}:${iz+b}`)??0;
        plant.grove=near>=groveDensity;
      }
    }
    for(const geometry of originalGeometry)geometry.dispose();
    for(const material of originalMaterials)material.dispose();
    for(const map of originalMaps){map.image?.close?.();map.dispose();}
    this.cells=[...buckets.values()];
    const worldScale=Math.max(1,scene.matrixWorld.getMaxScaleOnAxis());
    for(const cell of this.cells){
      const area=cell.bounds;
      for(const plant of cell.plants)area.center.add(worldPos.set(plant.x,plant.y,plant.z));
      area.center.divideScalar(cell.plants.length);
      cell.richBounds.center.copy(area.center);
      for(const plant of cell.plants){
        const distance=area.center.distanceTo(worldPos.set(plant.x,plant.y,plant.z));
        cell.plantRadius=Math.max(cell.plantRadius,distance+.001);
        localScale.setFromMatrixScale(plant.transform);
        plant.height=localScale.y*worldScale;
        area.radius=Math.max(area.radius,distance+Math.max(localScale.x,localScale.y,localScale.z)*1.2+2);
        // The distant billboard turns upward in flight, with a vertical axis
        // up to 1.87 times its depth scale. Include that tilt and the leaf sway.
        plant.compactBounds.radius=Math.max(localScale.x,localScale.y,localScale.z)*2.05*worldScale+2;
        const spread=Math.max(localScale.x,localScale.z)*1.55;
        cell.richBounds.radius=Math.max(cell.richBounds.radius,distance+Math.hypot(spread,localScale.y*1.10)+2);
      }
    }
    this.counts = counts;
    this.total = total;
    this.bark = !this.actualSoftware && !this.far && total > 0 ? replicaTreeBarkNormal() : null;
    this.setupPools(Boolean(options.contactShadows));
  }

  setDetailedSoftware(enabled: boolean) {
    const compact = !enabled;
    if (!this.actualSoftware || this.software === compact) return;
    this.software = compact;
    this.compactView=undefined;
    this.lastFrustum=undefined;
    this.lastTier=-1;
    this.lowFocus.stable=false;
    // Keep the base atlas matched to the tier: 1x on compact Low, 2x when detailed (open atlas is 2x too).
    const nextAtlas = replicaTreeAtlas(compact ? 1 : 2);
    this.atlas.dispose();
    this.atlas = nextAtlas;
    for (const pool of [this.distant, this.middle, ...this.near, ...this.close, ...this.foreground, this.undergrowth,
      this.contactShadows, this.campusPlanting]) {
      if (!pool) continue;
      pool.removeFromParent();
      pool.dispose();
      pool.geometry.dispose();
      for (const material of [pool.material].flat()) material.dispose();
    }
    this.close = [];
    this.foreground = [];
    for (const cell of this.cells) {
      cell.accepted = false;
      cell.appliedLowBand=undefined;
      for (const plant of cell.plants) plant.detail = -1;
    }
    this.setupPools(enabled);
  }

  private setupPools(contactShadows: boolean) {
    const {scene, atlas, bark, counts, total, time} = this;
    const rich = !this.software;
    if(rich&&!this.far&&this.streetEdges)this.streetHeadroom??=streetCanopyHeadroom(this.streetEdges);
    this.near = counts.map((count, species) => this.far || !count ? null : newPool(scene,
      woodlandDetailedGeometry(species, this.software), atlas, Math.min(count, rich ? 38 : 10),
      'detail', rich, time, bark, !this.actualSoftware || rich&&contactShadows,true,rich&&Boolean(this.streetHeadroom)));
    this.middle = this.far ? null : newPool(scene, rich ? woodlandMiddleGeometry(true) : treeCards(2),
      atlas, total, 'crossed', rich, time);
    this.distant = newPool(scene, treeCards(1, rich ? 2.13 : 1.89), atlas, total, 'impostor', rich, time);
    if(rich&&!this.far&&this.streetEdges)this.offPavement??=pavementClearance(this.streetEdges);
    this.undergrowth = this.far || !rich ? null : newPool(scene, treeCards(2),
      atlas, 96, 'crossed', rich, time, null, false, false);
    this.contactShadows = this.actualSoftware && !this.far && contactShadows ? newContactShadows(scene) : null;
    this.closeShadows = !this.actualSoftware || contactShadows;
    this.campusPlanting = campusShrubBatch(scene, atlas, this.campusShrubs, rich, time);
  }

  private prepareClose(species: number, band: 'close' | 'foreground') {
    const pools = this[band];
    if (pools[species]) return;
    const templates = closeTemplates[band];
    let geometry = templates.get(species);
    if (!geometry) {
      geometry = woodlandCloseGeometry(species,band==='foreground');
      templates.set(species,geometry);
    }
    const pool = newPool(this.scene,geometry.clone(),this.atlas,band==='foreground'?1:closePerTile,
      'detail',true,this.time,this.bark,this.closeShadows,true,Boolean(this.streetHeadroom));
    if(band==='foreground')pool.name='Replica trees foreground crown';
    pools[species] = pool;
  }

  update(x:number,y:number,z:number,tier:0|1|2|3,frustum:Frustum|undefined,reach:number,time:number) {
    this.time.value=time;
    // Wind runs in the shader. Only selection depends on the camera.
    const viewChangedAll=this.updateFrustum(frustum);
    if(!viewChangedAll&&tier===this.lastTier&&reach===this.lastReach&&
       this.lastEye.x===x&&this.lastEye.y===y&&this.lastEye.z===z)return;
    this.lastEye.set(x,y,z);
    this.lastTier=tier;
    this.lastReach=reach;
    const low=this.software&&tier===0;
    const viewChanged=this.software&&this.updateCompactView(frustum);
    const focus=this.lowFocus;
    if(low&&focus.stable&&!viewChanged&&x===focus.x&&y===focus.y&&z===focus.z&&reach===focus.reach)return;
    focus.stable=false;
    if(low){focus.x=x;focus.y=y;focus.z=z;focus.reach=reach;}
    const nearRadius=(this.software?compactNearRadii:detailedNearRadii)[tier];
    const midRadius=(this.software?compactMiddleRadii:detailedMiddleRadii)[tier];
    let changed=false,goNear=0;
    this.rank.length=0;
    for(const cell of this.cells){
      const bounds=this.software?cell.bounds:cell.richBounds;
      const {center,radius}=bounds;
      const dx=center.x-x,dy=center.y-y,dz=center.z-z;
      const distanceSquared=dx*dx+dy*dy+dz*dz;
      const limit=reach+radius+(cell.accepted?15:0);
      const edgePlanes=this.compactEdgePlanes;
      edgePlanes.length=0;
      let enabled=distanceSquared<limit*limit;
      if(enabled&&frustum){
        if(viewChanged){
          // Reuse the signed distances for both the cell and its edge plants.
          for(const plane of frustum.planes){
            const distance=plane.distanceToPoint(center);
            if(distance< -radius){enabled=false;break;}
            if(distance<radius)edgePlanes.push(plane);
          }
        }else enabled=frustum.intersectsSphere(bounds);
      }
      if(this.software&&(viewChanged||cell.accepted!==enabled)){
        if(!viewChanged&&enabled&&frustum){
          for(const plane of frustum.planes)if(plane.distanceToPoint(center)<radius)edgePlanes.push(plane);
        }
        const edge=enabled&&edgePlanes.length>0;
        let hidden=false;
        if(edge){
          for(const plant of cell.plants){
            const bounds=plant.compactBounds;
            let visible=true;
            for(const plane of edgePlanes){
              if(plane.distanceToPoint(bounds.center)<-bounds.radius){visible=false;break;}
            }
            changed ||= (!cell.compactEdge||plant.compactVisible)!==visible;
            plant.compactVisible=visible;
            hidden ||= !visible;
          }
        }else{
          changed ||= enabled&&cell.compactHidden;
        }
        cell.compactEdge=edge;
        cell.compactHidden=hidden;
      }
      changed ||= cell.accepted!==enabled;
      if(this.software&&!this.far&&cell.accepted&&!enabled){
        cell.appliedLowBand=undefined;
        for(const plant of cell.plants)plant.detail=-1;
      }
      cell.accepted=enabled;
      if(this.far||!enabled)continue;
      cell.lowBand=undefined;
      if(low){
        // These bounds enclose plant centres. Only skip the per-tree LOD
        // decisions if the whole cell clears both hysteresis thresholds.
        const radius=cell.plantRadius;
        if(distanceSquared>=(midRadius+11+radius)**2)cell.lowBand=0;
        else if(radius<midRadius&&distanceSquared<(midRadius-radius)**2&&
          distanceSquared>(nearRadius+6+radius)**2)cell.lowBand=1;
        if(cell.lowBand!==undefined)continue;
      }
      if(distanceSquared>(radius+nearRadius+10)**2)continue;
      for(const plant of cell.plants){
        const px=plant.x-x,py=plant.y-y,pz=plant.z-z, distance=px*px+py*py+pz*pz;
        if(distance<=(nearRadius+(plant.detail>=2?6:0))**2){
          plant.viewDistanceSquared=distance;
          this.rank.push(plant);
        }
      }
    }
    if(this.far){
      focus.stable=low&&!changed;
      if(changed){
        this.distant.count=0;
        for(const cell of this.cells)if(cell.accepted)for(const plant of cell.plants){
          if(!this.software||!cell.compactEdge||plant.compactVisible)this.stamp(this.distant,plant);
        }
        this.upload(this.distant);
      }
      return;
    }
    this.rank.sort(closestPlantFirst);
    const highest=(this.software?compactNearLimits:detailedNearLimits)[tier];
    const nearSet=this.nearSet;
    nearSet.clear();
    for(let i=0,n=Math.min(this.rank.length,highest);i<n;i++)nearSet.add(this.rank[i]);
    let closeSet: Set<Plant> | undefined;
    let foreground: Plant | undefined;
    if (this.modeledClose && !this.software && tier>=2) {
      closeSet = new Set();
      for (const plant of this.rank) {
        const distance=plant.viewDistanceSquared;
        if (closeSet.size === closePerTile || !nearSet.has(plant) || distance > closeHoldRange**2) break;
        if (Math.abs(plant.y-y)>14 || (distance>closeRange**2 && plant.detail<3)
          || (frustum&&!frustum.intersectsSphere(plant.compactBounds))) continue;
        closeSet.add(plant);
        const foregroundReach=Math.max(foregroundRange,Math.min(foregroundLimit,plant.height*2.28))+(plant.detail===4?2:0);
        if(!foreground&&distance<=foregroundReach**2){
          foreground=plant;
          this.prepareClose(plant.species,'foreground');
        }else this.prepareClose(plant.species,'close');
      }
    }
    for(const cell of this.cells){
      if(this.software&&!cell.accepted)continue;
      const band=low?cell.lowBand:undefined;
      if(band!==undefined){
        if(cell.appliedLowBand!==band){
          for(const plant of cell.plants){
            changed ||= plant.detail!==band;
            plant.detail=band;
          }
          cell.appliedLowBand=band;
        }
        continue;
      }
      cell.appliedLowBand=undefined;
      for(const plant of cell.plants){
        const distance=cell.accepted&&!this.far?(plant.x-x)**2+(plant.y-y)**2+(plant.z-z)**2:Infinity;
        const detail=!cell.accepted?-1:this.far?0:nearSet.has(plant)?(plant===foreground?4:closeSet?.has(plant)?3:2):
          distance<(midRadius+(plant.detail===1?11:0))**2?1:0;
        if(detail!==plant.detail){plant.detail=detail;changed=true;}
        if(detail>=2)goNear++;
      }
    }
    focus.stable=low&&!changed;
    if(!changed)return;
    const pools=[this.distant,this.middle,...this.near,this.undergrowth];
    if (this.close.length) pools.push(...this.close.filter(pool=>pool!==undefined));
    if (this.foreground.length) pools.push(...this.foreground.filter(pool=>pool!==undefined));
    for(const pool of pools)if(pool)pool.count=0;
    for(const cell of this.cells){
      if(!cell.accepted)continue;
      for(const plant of cell.plants){
        if(this.software&&cell.compactEdge&&!plant.compactVisible)continue;
        const batch=plant.detail===4?this.foreground[plant.species]:plant.detail===3?this.close[plant.species]:
          plant.detail===2?this.near[plant.species]:plant.detail===1?this.middle:this.distant;
        if(!batch||batch.count>=batch.instanceMatrix.count){
          this.stamp(this.middle??this.distant,plant);
        }else this.stamp(batch,plant);
      }
    }
    if(this.undergrowth&&goNear){
      const budget=tier>=2?96:16;
      for(const plant of this.rank){
        if(this.undergrowth.count>=budget)break;
        if(plant.detail<2||plant.seed%4===0)continue;
        let plantings=this.thickets.get(plant);
        if(!plantings){
          plantings=clearPlantings(thicket(plant.seed),plant.x,plant.y,plant.z,this.offPavement,this.openGround);
          this.thickets.set(plant,plantings);
        }
        for(const [index,{dx,dz,width,height,cell,yaw}] of plantings.entries()){
          // Below High only the leading shrub of each thicket is kept.
          if(this.undergrowth.count>=budget||(tier<2&&index>0))break;
          localPos.setFromMatrixPosition(plant.transform);
          localPos.x+=dx;
          localPos.z+=dz;
          copyMatrix.makeRotationY(yaw).scale(localScale.set(width,height,width)).setPosition(localPos);
          this.stamp(this.undergrowth,plant,copyMatrix,cell);
        }
      }
    }
    if(this.contactShadows){
      const pool=this.contactShadows;
      pool.count=0;
      for(const plant of this.rank){
        if(pool.count>=pool.instanceMatrix.count)break;
        localPos.setFromMatrixPosition(plant.transform);
        localScale.setFromMatrixScale(plant.transform);
        const radius=Math.max(.75,Math.min(4.2,Math.sqrt(localScale.x*localScale.z)*.72));
        localPos.y+=.045;
        copyMatrix.makeScale(radius,1,radius*.88).setPosition(localPos);
        pool.setMatrixAt(pool.count++,copyMatrix);
      }
      pool.visible=pool.count>0;
      if(pool.count)queueWoodlandRange(pool.instanceMatrix,0,pool.count);
    }
    for(const pool of pools)if(pool)this.upload(pool);
  }

  private updateFrustum(frustum:Frustum|undefined){
    const previous=this.lastFrustum;
    if(!frustum){this.lastFrustum=undefined;return previous!==undefined;}
    if(!previous){this.lastFrustum=frustum.clone();return true;}
    for(let index=0;index<frustum.planes.length;index++){
      const plane=frustum.planes[index],prior=previous.planes[index];
      if(prior.constant!==plane.constant||!prior.normal.equals(plane.normal)){
        previous.copy(frustum);
        return true;
      }
    }
    return false;
  }

  private updateCompactView(frustum:Frustum|undefined){
    const previous=this.compactView;
    if(!frustum){this.compactView=undefined;return previous!==undefined;}
    if(!previous){this.compactView=frustum.clone();return true;}
    for(const [index,plane] of frustum.planes.entries()){
      const prior=previous.planes[index];
      if(prior.constant!==plane.constant||!prior.normal.equals(plane.normal)){
        previous.copy(frustum);
        return true;
      }
    }
    return false;
  }

  private upload(pool:WoodlandPool){
    pool.visible=pool.count>0;
    const {dirtyStart,dirtyEnd}=pool;
    if(dirtyStart>=dirtyEnd)return;
    pool.dirtyStart=Infinity;
    pool.dirtyEnd=0;
    const profile=pool.geometry.getAttribute('plantSpecies') as InstancedBufferAttribute|undefined;
    const headroom=pool.geometry.getAttribute('plantHeadroom') as InstancedBufferAttribute|undefined;
    for(const attribute of [pool.instanceMatrix,pool.instanceColor,profile,headroom])
      if(attribute)queueWoodlandRange(attribute,dirtyStart,dirtyEnd);
  }

  private stamp(mesh:WoodlandPool,plant:Plant,transform=plant.transform,species=plant.species){
    const index=mesh.count++;
    if(transform===plant.transform&&species===plant.species){
      if(mesh.slotPlants[index]===plant)return;
      mesh.slotPlants[index]=plant;
    }else mesh.slotPlants[index]=undefined;
    mesh.dirtyStart=Math.min(mesh.dirtyStart,index);
    mesh.dirtyEnd=index+1;
    mesh.setMatrixAt(index,transform);
    const vigor=.78+.25*(plant.seed%997)/997;
    // Pass 27: a hue spread (yellow-green through blue-green) at the original brightness range, so canopies stop reading as one colour.
    const hue=((plant.seed*7919)%1013)/1013-.5;
    tint.setRGB(vigor*(.88+.12*(plant.seed%761)/761+.07*hue),vigor*(.96+.06*(plant.seed%479)/479+.02*hue),vigor*(.93-.07*hue));
    mesh.setColorAt(index,tint);
    const profiles = mesh.geometry.getAttribute('plantSpecies') as InstancedBufferAttribute|undefined;
    profiles?.setX(index,species+(plant.grove===false?0:.25));
    if(!this.software&&this.streetHeadroom){
      const headroom=mesh.geometry.getAttribute('plantHeadroom') as InstancedBufferAttribute|undefined;
      headroom?.setX(index,this.streetHeadroom(plant));
    }
  }
}
