import { Vector3 } from 'three';

// Only these measured public elevations retire their original charts. The
// close Main Street shops and the surveyed entrance elevations stay registered
// to their existing fit-outs. Matching the kit also verifies the survey key.
export function squareCorridorStyle(kit, { x, z }, normal) {
  if (kit?.corridor === 'shops' && x > 502 && x < 553 && z > -918 && z < -916 && normal.z < -.98) return 'shops';
  if (kit?.corridor === 'arcade' && x > 572 && x < 619 && z > -1004 && z < -1002 && normal.z > .98) return 'arcade';
  if (kit?.corridor === 'studio' && x > 553 && x < 554 && z > -1031 && z < -1003 && normal.x > .98) return 'studio';
  if (kit?.corridor === 'offices' && z > -1005 && z < -1003 && normal.z > .98) return 'offices';
}

const paints = [0x48615a, 0x735849, 0x4d6570, 0x5a6352];
const displays = [0xa77f57, 0x76918d, 0xb69364, 0x986a56];
const sideStreetSashes = [
  { margin: .18, glass: 0x394c50, masonry: .91 },
  { margin: .22, glass: 0x646e67, masonry: 1.11, shade: { bottom: .48, left: true } },
  { margin: .16, glass: 0x555758, masonry: 1.03 },
  { margin: .20, glass: 0x716d60, masonry: .98, shade: { bottom: .34, left: false } },
];

/** Retain the survey chart edge and cap. Shape the apertures, their inner
 * surfaces and the furnishings inside the existing collision plane. */
export function emitSquareCorridorWall(batch, wall, plan, site, style) {
  const { center, tangent, normal, l, r, low, top, left, right } = wall;
  const museumSideStreet = style === 'shops' && !batch.far;
  const along = center.dot(tangent);
  const point = (u, y, d = 0) => new Vector3(center.x + tangent.x * u + normal.x * d, y,
    center.z + tangent.z * u + normal.z * d);
  // Wrap complete brick courses across the chart seam without enlarging the atlas.
  const brickOffset = museumSideStreet ? along - Math.round(along / 1.936) * 1.936 : 0;
  const texture = (u, y, kind) => kind === 'brick' ? [(u + brickOffset) / 1.936, y / .624] : [u * .8, y * .8];
  const polygon = (corners, material, color, depth = 0, shade = 1) => {
    batch.emit(corners.map(([x, y]) => point(x, y, depth)), material, color, shade,
      corners.map(([x, y]) => texture(x, y, material)), normal);
  };
  const flat = (a, b, y, cap, material, color, depth = 0, shade = 1) => {
    if (b - a < .025 || cap - y < .025) return;
    polygon([[a, y], [b, y], [b, cap], [a, cap]], material, color, depth, shade);
  };
  const wallFinish = (a, b, y, cap, shade = 1) => flat(a, b, y, cap, plan.material, plan.bodyColor, 0, shade);
  const jamb = (vertices, color, shade) => batch.emit(vertices, 'flat', color, shade);
  for (const [x, y, lowEdge] of [[left[0].y, right[0].y, true], [left[1].y, right[1].y, false]]) {
    const join = lowEdge ? low : top;
    if (Math.abs(x - join) + Math.abs(y - join) < .022) continue;
    const corners = lowEdge ? [[l, x], [r, y], [r, join], [l, join]] : [[l, join], [r, join], [r, y], [l, x]];
    if (Math.abs(x - join) < .011) corners.pop();
    else if (Math.abs(y - join) < .011) corners.splice(2, 1);
    polygon(corners, plan.material, plan.bodyColor, 0, .96);
  }

  const [ex, ey, ez] = site.door;
  const [nx, nz] = site.normal;
  const doorRun = (ex - center.x) * tangent.x + (ez - center.z) * tangent.z;
  const doorOnWall = nx * normal.x + nz * normal.z > .7 &&
    Math.abs((ex - center.x) * normal.x + (ez - center.z) * normal.z) < 1.4;
  const stone = style === 'arcade' || style === 'offices';
  const publicShops = style !== 'offices';
  const ground = Math.min(top - .30, site.base + (stone ? 3.85 : 3.90));
  const band = style === 'arcade' ? .41 : style === 'shops' ? .34 : .22;
  const cornice = top - Math.min(.42, (top - low) * .09);
  flat(l, r, cornice, cornice + .087, 'flat', plan.frames, -.045, .66);
  flat(l, r, cornice + .087, top, 'flat', plan.trim, 0, stone ? 1.11 : .93);
  jamb([point(l, cornice + .087, -.045), point(r, cornice + .087, -.045),
    point(r, cornice + .087), point(l, cornice + .087)], plan.trim, .85);
  const station = Math.round((Math.abs(normal.x) > .6 ? center.z : center.x) / 4);
  const trim = paints[((station % 4) + 4) % 4];

  function opening(a, b, floor, cap, first, index, count) {
    const width = b - a;
    const height = cap - floor;
    const inset = first ? .39 : .24;
    const bay = Math.floor((along + (a + b) * .5) / 3.2);
    const row = Math.round(floor / plan.floor);
    const bayFinish = sideStreetSashes[Math.abs(bay + 3 * row) % sideStreetSashes.length];
    const upperMargin = museumSideStreet ? bayFinish.margin : style === 'shops' ? .23 : .17;
    const margin = width * (first ? .13 : upperMargin);
    const bias = first || count < 2 ? 0 : (index === 0 ? -.06 : .06) * width;
    const x0 = a + margin + bias, x1 = b - margin + bias;
    const y0 = floor + height * (first ? .14 : .23);
    const y1 = floor + height * (first ? .86 : .80);
    const doorHalf = site.width * .5 + .25;
    if (height < 1.65 || width < 1.16 || (doorOnWall && y0 < ey + 2.63 && y1 > ey - .10 &&
        a < doorRun + doorHalf && b > doorRun - doorHalf)) {
      wallFinish(a, b, floor, cap);
      return;
    }
    const arch = style === 'arcade' && first ? Math.min(.50, (x1 - x0) * .27) : 0;
    const crown = arch ? [[x0, y1 - arch], [x0 + arch * .40, y1 - arch * .29],
      [x0 + arch, y1], [x1 - arch, y1], [x1 - arch * .40, y1 - arch * .29], [x1, y1 - arch]] : [[x0, y1], [x1, y1]];
    const shoulder = y1 - arch;
    const lip = Math.min(museumSideStreet ? .18 : .15, (y0 - floor) * .67);
    if (museumSideStreet && !first) {
      // Separate stone sills and lintels read at the grazing street angle.
      // Keep all of each sash within the measured wall, including its returns.
      const end = Math.min(.20, x0 - a, b - x1);
      const header = Math.min(.18, cap - y1);
      const masonryTone = bayFinish.masonry;
      wallFinish(a, b, floor, y0 - lip, masonryTone);
      wallFinish(a, x0 - end, y0 - lip, y0, masonryTone);
      wallFinish(x1 + end, b, y0 - lip, y0, masonryTone);
      flat(x0 - end, x1 + end, y0 - lip, y0, 'flat', 0xa69476, 0, 1.07);
      wallFinish(a, x0, y0, y1, masonryTone * 1.06);
      wallFinish(x1, b, y0, y1, masonryTone * .94);
      wallFinish(a, x0 - end, y1, y1 + header, masonryTone);
      wallFinish(x1 + end, b, y1, y1 + header, masonryTone);
      flat(x0 - end, x1 + end, y1, y1 + header, 'flat', 0xaa9476, 0, 1.05);
      wallFinish(a, b, y1 + header, cap, masonryTone);
    } else {
      wallFinish(a, b, floor, y0 - lip, .93);
      flat(a, b, y0 - lip, y0, 'flat', plan.trim, 0, first ? .94 : 1.06);
      wallFinish(a, x0, y0, y1, 1.04);
      wallFinish(x1, b, y0, y1, .91);
      wallFinish(a, b, y1, cap, 1.04);
    }
    const shape = [[x0, y0], [x1, y0], ...crown.slice().reverse()];
    if (arch) {
      for (let edge = 1; edge < crown.length; edge++) {
        const [u, v] = crown[edge - 1], [s, t] = crown[edge];
        if (v === y1 && t === y1) continue;
        const fill = [[u, v], [s, t], [s, y1], [u, y1]];
        if (v === y1) fill.pop();
        else if (t === y1) fill.splice(2, 1);
        polygon(fill, 'flat', plan.trim, -.020, .91);
      }
    }
    if (batch.far) {
      polygon(shape, 'far-glass', plan.glassTone, 0, first ? .95 : .82);
      batch.glazed++;
      return;
    }

    jamb([point(x0, y0), point(x0, y0, -inset), point(x0, shoulder, -inset), point(x0, shoulder)], plan.trim, .85);
    jamb([point(x1, y0, -inset), point(x1, y0), point(x1, shoulder), point(x1, shoulder, -inset)], plan.trim, .64);
    jamb([point(x0, y0), point(x1, y0), point(x1, y0, -inset), point(x0, y0, -inset)], plan.trim, 1.04);
    for (let edge = 1; edge < crown.length; edge++) {
      const [u, v] = crown[edge - 1], [s, t] = crown[edge];
      jamb([point(u, v, -inset), point(s, t, -inset), point(s, t), point(u, v)], plan.trim, .69);
    }
    const rail = y0 + (shoulder - y0) * (first ? .71 : .58);
    if (first) {
      polygon(shape, 'flat', trim, -inset, .74);
      const line = x1 - x0;
      const shelf = y0 + (shoulder - y0) * .26;
      const shelfLeft = x0 + line * .10, shelfRight = x1 - line * .10;
      flat(shelfLeft, shelfRight, shelf - .059, shelf, 'flat', 0xb79869, -.21, 1.11);
      jamb([point(shelfLeft, shelf, -.21), point(shelfRight, shelf, -.21),
        point(shelfRight, shelf, -inset), point(shelfLeft, shelf, -inset)], 0x9b7e5b, 1.15);
      for (let item = 0; item < 3; item++) {
        const x = x0 + line * (.19 + .23 * item);
        const tint = displays[(item + index + Math.abs(station)) % displays.length];
        const end = x + line * (.10 + item * .02), lid = shelf + .23 + .12 * item;
        flat(x, end, shelf, lid, 'flat', tint, -.23, 1.18);
        jamb([point(x, lid, -.23), point(end, lid, -.23), point(end, lid, -.33), point(x, lid, -.33)], tint, 1.24);
      }
      polygon(shape, 'display-glass', plan.glassTone, -.14, .87);
    } else if (museumSideStreet) {
      polygon(shape, 'glass', bayFinish.glass, -inset);
      // A partially drawn shade gives a different view into neighboring rooms.
      const shade = bayFinish.shade;
      if (shade) {
        const edge = (x0 + x1) * .5;
        const shadeBottom = y0 + (y1 - y0) * shade.bottom;
        flat(shade.left ? x0 : edge, shade.left ? edge : x1, shadeBottom, y1 - .07, 'flat', 0x827664, -inset + .012, .92);
      }
    } else polygon(shape, 'glass', plan.glassTone, -inset, .88 + index % 2 * .13);
    const frame = first ? trim : plan.frames;
    const frameDepth = first ? -.085 : museumSideStreet ? -.137 : -.196;
    const sash = museumSideStreet ? .047 : .033;
    if (museumSideStreet) {
      const rim = first ? .080 : .074;
      const timber = first ? trim : 0x695e4f;
      flat(x0, x0 + rim, y0, shoulder, 'flat', timber, frameDepth, 1.02);
      flat(x1 - rim, x1, y0, shoulder, 'flat', timber, frameDepth, .82);
      flat(x0 + rim, x1 - rim, y0, y0 + rim, 'flat', timber, frameDepth, 1.12);
      flat(x0 + rim, x1 - rim, shoulder - rim, shoulder, 'flat', timber, frameDepth, .83);
    }
    flat(x0, x1, rail - sash, rail + sash, 'flat', frame, frameDepth, 1.09);
    const mullions = first && style === 'shops' ? [.34, .67] : [.50];
    for (const at of mullions) {
      const x = x0 + (x1 - x0) * at;
      const mullion = museumSideStreet ? sash : .034;
      flat(x - mullion, x + mullion, y0, shoulder, 'flat', frame, frameDepth);
    }
    batch.glazed++;
  }

  const upperStart = Math.min(cornice, ground + band);
  const groundBays = publicShops && style !== 'arcade' && r - l > 5.6 ? 2 : 1;
  for (let i = 0; i < groundBays; i++) {
    const step = (r - l) / groundBays;
    opening(l + step * i, l + step * (i + 1), low, ground, publicShops, i, groundBays);
  }
  const collar = Math.min(upperStart, ground + .10);
  flat(l, r, ground, collar, 'flat', plan.frames, -.037, .70);
  flat(l, r, collar, upperStart, 'flat', plan.trim, 0, 1.05);
  const storeys = Math.max(1, Math.round((cornice - upperStart) / plan.floor));
  const pairedUpper = style === 'shops' && station % 3 !== 0;
  const upperPitch = style === 'arcade' ? 2.70 : pairedUpper ? 3.65 : 2.92;
  const upperBays = Math.max(1, Math.round((r - l) / upperPitch));
  for (let level = 0; level < storeys; level++) {
    const rise = (cornice - upperStart) / storeys, floor = upperStart + rise * level;
    const step = (r - l) / upperBays;
    for (let i = 0; i < upperBays; i++) opening(l + step * i, l + step * (i + 1), floor, floor + rise, false, i, upperBays);
  }
}
