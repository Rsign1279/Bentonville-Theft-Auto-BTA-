import type {InteriorDetail} from './interiorDetails'
import type {InteriorPlan, InteriorSolid} from './interiorPlan'

type SpecialRoom = 'garage' | 'museum' | 'lobby' | 'library' | 'amazeum' | 'thaden' | 'station' | 'precinct'
const iron = 0x394649, steel = 0x7d8f93, oak = 0xa57b54, walnut = 0x65503e
const cream = 0xf2dfbf, linen = 0xc8ba9c, spruce = 0x496864
const ink = '#e6c69a'

function counter(parts: InteriorDetail[], x: number, z: number, w: number, body: number, top: number): InteriorSolid {
  parts.push(['box', x, .54, z, w, 1.08, 1.18, body],
    ['box', x, .108, z + .598, w - .10, .16, .075, iron],
    ['bevel', x, 1.115, z, w + .17, .112, 1.30, top],
    ['box', x, .94, z + .603, w - .14, .046, .085, top],
    ['box', x - w * .23, 1.306, z - .05, .53, .27, .13, iron, .06, -.15],
    ['box', x + w * .24, 1.193, z + .13, .42, .027, .28, cream, -.12]);
  for (let i = 0; i < 4; i++) {
    parts.push(['box', x + (i - 1.5) * w / 4, .565, z + .605, w / 4 - .09, .66, .058, body + 0x0c0a08]);
  }
  return [x - w / 2 - .21, x + w / 2 + .21, z - .78, z + .78];
}

function table(parts: InteriorDetail[], x: number, z: number, w: number, d: number, top: number) {
  parts.push(['box', x, .79, z, w, .09, d, top]);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) {
    parts.push(['box', x + sx * (w / 2 - .18), .374, z + sz * (d / 2 - .17), .09, .748, .09, iron]);
  }
}

function bench(parts: InteriorDetail[], x: number, z: number, w: number, fabric: number, yaw = 0) {
  const cos = Math.cos(yaw), sin = Math.sin(yaw)
  const back = (u: number) => [x - sin * u, z - cos * u] as const;
  const [bx, bz] = back(.29);
  parts.push(['box', x, .24, z, w - .17, .46, .58, walnut, yaw],
    ['bevel', x, .51, z, w, .13, .73, fabric, yaw],
    ['box', bx, .79, bz, w - .09, .45, .15, fabric, yaw]);
}

function wallFrame(parts: InteriorDetail[], x: number, y: number, z: number, w: number, h: number, yaw: number, frame: number, mat: number) {
  parts.push(['box', x, y, z, w, h, .085, frame, yaw],
    ['box', x + Math.sin(yaw) * .052, y, z + Math.cos(yaw) * .052, w - .13, h - .13, .025, mat, yaw]);
}

function garage(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', 4.7, .085, -.8, 4.22, .15, 7.8, 0x44575b],
    ['box', 4.7, .179, -.8, 3.82, .03, 7.62, 0x697b7b],
    ['box', 4.7, 2.29, -9.81, 6.55, 4.13, .15, 0x4d646b],
    ['box', 4.7, 4.34, -9.71, 6.67, .18, .13, steel],
    ['box', -4.1, 2.67, -9.8, 7.31, 2.43, .16, 0x666b59],
    ['box', -7.85, .92, -5.86, 1.33, 1.83, 1.78, 0x697676],
    ['box', -8.87, .92, -1.68, 1.26, 1.81, 3.84, 0x4d6461],
    ['box', -8.81, 1.868, -1.68, 1.47, .12, 3.86, oak],
    ['box', 9.845, 2.06, -.46, .15, 4.11, .21, 0x567c81],
    ['box', 9.845, 2.06, -2.48, .15, 4.11, .21, 0x567c81],
    ['box', 9.845, 4.057, -1.47, .17, .14, 2.19, steel],
  ];
  counter(parts, -4.3, -6.52, 4.3, 0x386569, oak);
  for (let i = 0; i < 8; i++) {
    parts.push(['box', 4.7, .48 + .485 * i, -9.714, 6.39, .071, .05, steel],
      ['box', -7.85, .28 + .202 * i, -4.949, .81, .043, .07, steel],
      ['box', -7.12 + i * .83, 2.55 + i % 3 * .22, -9.68, .064, .36 + i % 4 * .085, .068, 0xa7b0a8]);
  }
  for (const x of [2.69, 6.71]) {
    parts.push(['box', x, .199, -.8, .09, .014, 7.56, 0xe9bc69]);
    for (let i = 0; i < 6; i++) parts.push(['box', x, .203, -3.48 + i * 1.1, .55, .012, .06, 0x3a484b]);
  }
  // Static service vehicle inside the existing display bay.
  parts.push(['bevel', 4.7, .92, -.9, 2.26, .62, 4.68, 0xb36745],
    ['bevel', 4.7, 1.55, -1.10, 1.86, .51, 2.38, 0x496572],
    ['bevel', 4.7, 1.807, -1.10, 1.9, .145, 2.32, 0x9c5338],
    ['box', 4.7, 1.17, 1.31, 2.05, .12, .18, 0xb97653],
    ['box', 4.7, .756, 1.467, 2.26, .12, .16, steel],
    ['box', 4.7, .741, -3.22, 2.26, .13, .17, steel],
    ['box', 4.7, .961, 1.445, .92, .17, .08, iron]);
  for (const side of [-1, 1]) {
    for (const z of [-2.32, .63]) {
      parts.push(['cylinder', 4.7 + side * 1.12, .59, z, .82, .36, .82, 0x252d30, 0, 0, Math.PI / 2],
        ['cylinder', 4.7 + side * 1.32, .59, z, .49, .049, .49, steel, 0, 0, Math.PI / 2]);
    }
    parts.push(['box', 4.7 + side * .776, 1.016, 1.466, .46, .19, .087, cream],
      ['box', 4.7 + side * .771, 1.016, -3.24, .43, .137, .081, 0x9b4b36],
      ['box', 4.7 + side * .955, 1.55, -1.14, .033, .44, .13, 0x424f54]);
  }
  return {parts,
    solids: [[-9.7, -7.99, -3.83, .45], [-8.73, -7.03, -6.98, -4.75]],
    signs: [{label: 'Vehicle service', x: 4.7, y: 4.48, z: -9.61, w: 3.4, h: .48, ink},
      {label: 'Parts & tools', x: -4.2, y: 4.09, z: -9.69, w: 2.9, h: .42, ink}],
    people: [{x: -4.6, z: -8.07, action: 'work', yaw: 0}, {x: 7.99, z: 5.16, action: 'chat', yaw: -1.2}]};
}

function museum(): InteriorPlan {
  const parts: InteriorDetail[] = [];
  for (const x of [-9.58, 9.58]) {
    for (const z of [-5.43, 10.08]) {
      parts.push(['box', x, .105, z, 1.46, .21, 1.67, 0x7c7060],
        ['bevel', x, .67, z, 1.362, .98, 1.43, 0xb3a790],
        ['box', x, 1.185, z, 1.42, .10, 1.48, 0xe6dbbd],
        ['box', x, 1.242, z, .72, .024, .70, 0x6e675d]);
    }
  }
  for (const [x, z, body] of [[-9.58, -5.43, 0x776c51], [9.58, 10.08, 0x6f867e]] as const) {
    parts.push(['cylinder', x, 1.38, z, .39, .25, .38, 0x988969],
      ['round', x, 1.64, z, .53, .48, .45, body],
      ['round', x + .068, 1.932, z, .32, .32, .35, body]);
  }
  for (const [x, z] of [[9.58, -5.43], [-9.58, 10.08]] as const) {
    parts.push(['box', x, 1.43, z, .23, .38, .61, 0xa16d4f, -.24, 0, .32],
      ['box', x + .1, 1.72, z, .18, .44, .43, 0xbb8c63, .28, 0, -.48]);
  }
  for (const side of [-1, 1]) {
    const x = side * 11.78;
    wallFrame(parts, x, 2.34, 12.75, 2.41, 1.38, -side * Math.PI / 2, walnut, 0xac9a80);
    parts.push(['box', side * 9.72, 5.88, -2.6, .08, .08, 22.4, 0x665e4b]);
  }
  return {parts,
    solids: [[-10.4, -8.74, -6.35, -4.53], [8.74, 10.4, -6.35, -4.53],
      [-10.4, -8.74, 9.17, 10.99], [8.74, 10.4, 9.17, 10.99]],
    signs: [{label: 'Ozark ceramics', x: -11.702, y: 2.31, z: 12.75, w: 2.18, h: .52, yaw: Math.PI / 2, ink},
      {label: 'Works in wood', x: 11.702, y: 2.31, z: 12.75, w: 2.18, h: .52, yaw: -Math.PI / 2, ink}],
    people: [{x: -9.08, z: 8.36, yaw: -.27, action: 'work'}]};
}

function lobby(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', 0, .022, 1.15, 7.2, .038, 7.75, 0x617d81],
    ['box', 0, .044, 1.15, 6.69, .019, 7.24, 0x7a9798],
    ['box', 0, 2.60, -8.82, 8.2, 2.31, .19, 0xa09b84],
    ['box', 7.81, .52, -5.83, 1.38, 1.03, 2.7, walnut],
    ['box', 7.81, 1.09, -5.83, 1.49, .12, 2.82, oak],
  ];
  const desk = counter(parts, 0, -6.84, 5.62, 0x937958, linen);
  for (const side of [-1, 1]) bench(parts, side * 7, 1.38, 3.94, 0xb88f66, side * -Math.PI / 2);
  for (let i = 0; i < 6; i++) {
    const z = -7.4 + i * 2.74;
    parts.push(['box', -9.891, 2.41, z, .072, 3.12, 2.56, 0x93b4b6],
      ['box', -9.842, 1.71, z, .047, .75, 2.53, 0x70999b],
      ['box', -9.814, 1.39, z, .045, .12, 2.52, 0xccbc94],
      ['box', -9.783, 2.46, z - 1.31, .16, 3.31, .09, 0x5d776f],
      ['box', -9.758, 1.04, z, .19, .11, 2.64, 0x625d4c]);
  }
  for (let i = 0; i < 5; i++) {
    parts.push(['box', 0, 2.3 + i * .29, -8.696, 7.82, .045, .05, 0x6d796c]);
  }
  wallFrame(parts, 9.867, 2.19, 3.83, 2.51, 1.46, -Math.PI / 2, walnut, 0xb1ac8e);
  return {parts, solids: [desk, [-7.49, -6.51, -.74, 3.54], [6.51, 7.49, -.74, 3.54], [7.01, 8.62, -7.35, -4.30]],
    signs: [{label: 'Gallery maps', x: 0, y: 2.71, z: -8.621, w: 4, h: .78, ink},
      {label: 'Gallery 02 · The Waterline', x: 9.784, y: 2.37, z: 3.83, w: 2.19, h: .42, yaw: -Math.PI / 2, ink}],
    people: [{x: -.92, z: -7.92, yaw: 0, action: 'desk'}, {x: 6.88, z: 2.68, yaw: -Math.PI / 2, action: 'read'}]};
}

function library(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', -9.08, .017, -8.2, 7.5, .031, 6.6, 0xa08764],
    ['box', 9.46, .018, -8.89, 8.86, .033, 7.7, 0x6996a3],
    ['box', 9.46, .038, -8.89, 8.15, .013, 6.98, 0x94b8b8],
  ];
  const books = [0xb46e55, 0x537b80, 0x9a925b, 0x776983, 0xc29763];
  const desk = counter(parts, 0, 7.75, 5.6, 0x577369, oak);
  for (let i = 0; i < 4; i++) {
    const z = -11.75 + i * 3.48;
    parts.push(['box', -14.60, 1.62, z, .25, 3.18, 3.4, walnut],
      ['box', -14.22, 3.17, z, .77, .15, 3.43, oak]);
    for (const side of [-1, 1]) parts.push(['box', -14.23, 1.63, z + side * 1.66, .69, 3.2, .094, oak]);
    for (let s = 0; s < 4; s++) {
      const y = .28 + s * .73;
      parts.push(['box', -14.15, y, z, .81, .068, 3.33, oak]);
      for (let b = 0; b < 5; b++) {
        const height = .34 + (i + s * 2 + b) % 4 * .052;
        parts.push(['box', -13.94, y + height / 2 + .041, z - 1.23 + b * .55, .43, height, .36, books[(i + s + b) % books.length]]);
      }
    }
  }
  bench(parts, -11.69, -8.12, 2.29, 0x95624c, Math.PI / 2);
  bench(parts, -9.71, -11.8, 2.26, 0x95624c);
  for (const [x, z, color] of [[11.2, -10.87, 0xc07551], [12.11, -7.75, 0xbb995e], [7.10, -11.05, 0x73717d]] as const) {
    parts.push(['round', x, .31, z, 1.17, .62, 1.14, color]);
  }
  const chairs: InteriorSolid[] = []
  for (const x of [-6.42, 6.42]) {
    for (const z of [.85, 4.36]) {
      table(parts, x, z, 3.04, 1.35, oak);
      parts.push(['box', x - .66, .873, z, .61, .071, .43, books[x > 0 ? 1 : 0], -.12],
        ['box', x - .66, .907, z + .024, .55, .02, .36, cream, -.12],
        ['cylinder', x + .82, .877, z - .09, .21, .159, .21, 0x788462]);
      for (const side of [-1, 1]) {
        const seat = z + side * 1.07
        parts.push(['box', x, .45, seat, .52, .1, .51, 0x5d7c74],
          ['box', x, .22, seat, .42, .44, .40, walnut],
          ['box', x, .76, seat + side * .21, .52, .57, .07, 0x5d7c74])
        chairs.push([x - .3, x + .3, seat - .28, seat + .28])
      }
    }
  }
  for (let i = 0; i < 3; i++) {
    const z = -12.3 + 2.55 * i;
    parts.push(['box', 14.17, .56, z, .94, 1.11, 2.4, books[i + 1]],
      ['box', 14.15, 1.07, z, 1.04, .15, 2.42, oak]);
  }
  return {parts, solids: [desk, [-15, -13.61, -13.6, 1.05], [-12.23, -11.16, -9.43, -6.82], [-10.98, -8.45, -12.3, -11.32],
    [13.53, 14.89, -13.64, -5.9], [-8.08, -4.79, .04, 1.66], [4.79, 8.08, .04, 1.66],
    [-8.08, -4.79, 3.54, 5.17], [4.79, 8.08, 3.54, 5.17], [10.59, 11.81, -11.49, -10.26],
    [11.51, 12.72, -8.36, -7.14], [6.49, 7.70, -11.66, -10.43], ...chairs],
    signs: [{label: 'Reading room', x: -8.85, y: 2.58, z: -14.86, w: 4.01, h: .71, ink},
      {label: 'Story time', x: 9.42, y: 2.57, z: -14.86, w: 3.92, h: .71, ink}],
    people: [{x: -9.71, z: -11.63, yaw: 0, action: 'read'}, {x: .85, z: 6.73, yaw: 0, action: 'desk'},
      {x: 7.10, z: -10.93, yaw: .58, action: 'read'}]};
}

function amazeum(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['bevel', -9, .46, -7.6, 6.94, .92, 4.70, 0x456c7b],
    ['box', -9, .939, -7.6, 6.48, .06, 4.21, 0x69adbb],
    ['box', -9, .985, -9.76, 6.84, .15, .16, 0xa2bdad],
    ['box', -9, .985, -5.43, 6.84, .15, .16, 0xa2bdad],
    ['box', 9, .018, -8.36, 7.06, .035, 6.64, 0xa28b61],
    ['box', 9, 1.66, -8.60, 6.1, .155, 5.6, 0x8c704e],
    ['box', 9, 3.21, -8.6, 6.1, .16, 5.6, 0x9c7a53],
    ['bevel', 9, 4.25, -8.59, 7.02, .39, 6.31, 0x718a5f],
  ];
  const desk = counter(parts, 0, 7.75, 5.59, 0x547777, 0xc6a475);
  for (const x of [-12.37, -5.63]) parts.push(['box', x, .985, -7.59, .17, .15, 4.48, 0xa2bdad]);
  for (let i = 0; i < 4; i++) {
    const x = -11.35 + i * 1.57, color = [0xd7ad59, 0xb76e51, 0x778d5e, 0x587c9b][i];
    parts.push(['box', x, 1.114, -7.49, .138, .285, 3.56, color],
      ['cylinder', x, 1.364, -5.67, .224, .23, .224, color]);
  }
  for (const x of [6.01, 11.99]) for (const z of [-11.39, -5.8]) {
    parts.push(['box', x, 2.14, z, .31, 4.26, .31, 0x856747]);
  }
  for (let j = 0; j < 6; j++) {
    parts.push(['box', 6.42 + j * 1.03, 2.3, -5.793, .042, 3.34, .046, linen],
      ['box', 9, .76 + j * .56, -5.798, 5.84, .049, .051, linen]);
  }
  for (const x of [-7.08, 7.08]) {
    table(parts, x, 5.69, 3.91, 1.73, oak);
    for (let i = 0; i < 3; i++) parts.push(['box', x - .91 + i * .89, .969, 5.6, .59, .24 + i % 2 * .13, .65, [0x557887, 0xbf795a, 0xb5a66b][i]]);
  }
  wallFrame(parts, 0, 2.41, -15.84, 5.51, 2.61, 0, 0x705b47, 0x89a39e);
  for (let i = 0; i < 3; i++) {
    const x = -1.52 + i * 1.51, y = 2.2 + i % 2 * .34;
    const color = [0xce9b5d, 0x597a82, 0x8c9d6b][i];
    parts.push(['cylinder', x, y, -15.755, 1.03, .091, 1.03, color, 0, Math.PI / 2]);
    for (let t = 0; t < 6; t++) {
      const a = t * Math.PI / 3;
      parts.push(['box', x + Math.sin(a) * .52, y + Math.cos(a) * .52, -15.754, .175, .24, .096, color, 0, 0, -a]);
    }
  }
  return {parts, solids: [desk, [-9.2, -4.96, 4.65, 6.71], [4.96, 9.2, 4.65, 6.71]],
    signs: [{label: 'Water table', x: -9, y: 2.12, z: -15.83, w: 3.95, h: .69, ink},
      {label: 'Motion wall', x: 0, y: 4.24, z: -15.83, w: 4.41, h: .73, ink},
      {label: 'Canopy climb', x: 9, y: 4.90, z: -5.79, w: 3.37, h: .56, ink}],
    people: [{x: -10.8, z: -5.01, yaw: Math.PI, action: 'work'}, {x: 6.81, z: 4.47, yaw: .15, action: 'work'},
      {x: .77, z: 6.79, yaw: 0, action: 'desk'}]};
}

function thaden(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', 8, .775, -6.61, 1.74, 1.55, 1.45, 0x42596b],
    ['bevel', 8, 1.76, -6.48, 1.51, .87, .34, iron, 0, -.10],
    ['box', 8, 1.777, -6.286, 1.31, .70, .029, 0x7fa5b2, 0, -.10],
    ['box', 8, 1.52, -6.262, 1.28, .17, .029, 0x718c79, 0, -.10],
    ['box', 8, 1.192, -5.86, 1.39, .08, .31, steel],
    ['cylinder', 8, 1.303, -5.82, .11, .22, .11, iron],
    ['box', 8, 1.447, -5.813, .23, .095, .17, iron],
    ['box', -9.03, 1.12, 4.3, 1.56, .14, 1.74, walnut],
    ['box', -9.03, .52, 4.3, 1.37, 1.04, 1.57, 0x6e807e],
    ['cylinder', -9.03, 1.39, 4.3, .14, .53, .14, steel],
    ['bevel', -9.03, 1.696, 4.3, .24, .25, 1.36, 0xe7d7b5, .58],
    ['box', -9.03, 1.736, 4.18, 1.89, .085, .39, 0xbc7761, .58],
    ['box', -8.74, 1.754, 4.81, .68, .06, .22, 0xbc7761, .58],
  ];
  const desk = counter(parts, 0, 5.75, 5.6, 0x57747d, walnut);
  for (let i = 0; i < 6; i++) {
    const x = -10.48 + 4.19 * i;
    parts.push(['box', x, 2.43, -11.888, 3.98, 2.91, .10, 0x92b3ba],
      ['box', x, 1.49, -11.821, 3.9, .89, .042, 0x778b75],
      ['box', x, 1.19, -11.79, 3.84, .28, .038, 0x636f75],
      ['box', x + 2.062, 2.44, -11.764, .129, 2.96, .129, 0x526463],
      ['box', x, .989, -11.714, 4.03, .087, .185, 0x66736a]);
  }
  for (const x of [-8, -3, 2.5]) for (const z of [-7.95, -2.76]) {
    parts.push(['cylinder', x, .777, z, 1.3, .10, 1.3, 0xbea47d],
      ['cylinder', x, .394, z, .174, .755, .174, iron],
      ['cylinder', x, .08, z, .67, .11, .67, 0x667778]);
    for (const s of [-1, 1]) {
      parts.push(['box', x + s * .984, .217, z, .41, .434, .45, 0x936358],
        ['bevel', x + s * .984, .472, z, .52, .08, .56, 0xa76a5d],
        ['box', x + s * 1.20, .74, z, .08, .51, .50, 0x936358]);
    }
  }
  wallFrame(parts, 12.82, 2.7, .7, 3.48, 1.57, -Math.PI / 2, 0x496575, 0xa4aba4);
  return {parts, solids: [desk, [7.02, 8.98, -7.49, -5.65], [-9.95, -8.11, 3.30, 5.29],
    [-9.32, -6.68, -8.68, -7.24], [-4.32, -1.68, -8.68, -7.24], [1.18, 3.82, -8.68, -7.24],
    [-9.32, -6.68, -3.49, -2.05], [-4.32, -1.68, -3.49, -2.05], [1.18, 3.82, -3.49, -2.05]],
    signs: [{label: 'Flight simulator', x: 8, y: 2.44, z: -6.58, w: 2.23, h: .47, ink},
      {label: 'Runway 18 / 36', x: 12.727, y: 2.77, z: .70, w: 3.13, h: .55, yaw: -Math.PI / 2, ink}],
    people: [{x: .86, z: 4.74, yaw: 0, action: 'desk'}, {x: -8.984, z: -7.95, yaw: Math.PI / 2, action: 'read'}]};
}

function station(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', 0, .017, 6.93, 3.54, .031, 1.98, 0x677d73],
    ['box', -5.51, .71, -3.22, 1.64, 1.41, 2.42, 0x67766d],
    ['box', -5.51, 1.461, -3.22, 1.71, .12, 2.49, oak],
    ['box', 5.69, .507, -3.21, 1.51, 1.01, 1.79, 0x69766e],
    ['box', 5.69, 1.044, -3.21, 1.59, .11, 1.89, oak],
  ];
  const desk = counter(parts, 0, -6.84, 5.52, 0x667c71, oak);
  bench(parts, -5.19, 2.89, 2.55, 0x697e85);
  bench(parts, 5.19, 2.89, 2.55, 0x697e85);
  wallFrame(parts, 5.48, 2.47, -8.39, 2.43, 2.17, 0, walnut, 0xbeaf90);
  for (let i = 0; i < 4; i++) {
    parts.push(['box', 5.48, 1.72 + i * .153, -8.328, .77 + i % 2 * .43, .052, .027, 0x7a8d79],
      ['box', -5.51, .42 + i * .252, -1.992, 1.09, .109, .044, 0x83928b]);
  }
  return {parts, solids: [desk, [-6.57, -3.82, 2.4, 3.34], [3.82, 6.57, 2.4, 3.34], [-6.48, -4.55, -4.61, -1.83],
    [4.79, 6.57, -4.27, -2.17]],
    signs: [{label: 'Neighborhood help', x: 5.48, y: 3.05, z: -8.309, w: 2.11, h: .48, ink},
      {label: 'Community notice board', x: -5.52, y: 2.14, z: -8.391, w: 2.81, h: .58, ink}],
    people: [{x: -.83, z: -7.97, yaw: 0, action: 'desk'}, {x: 5.03, z: 3.62, yaw: -1.52, action: 'read'}]};
}

function precinct(): InteriorPlan {
  const parts: InteriorDetail[] = [
    ['box', 0, .016, 6.41, 3.56, .029, 1.8, 0x68808d],
    ['box', 0, 1.753, -6.28, 5.67, 1.16, .092, 0x9dafb3],
    ['box', 0, 2.317, -6.219, 5.69, .082, .082, steel],
    ['box', 0, 1.347, -6.219, 5.69, .071, .081, steel],
    ['box', 0, 1.68, -6.214, 1.84, .48, .10, 0x5f7b87],
    ['box', 6.06, .518, 3.79, 1.54, 1.02, 1.9, 0x647482],
    ['box', 6.06, 1.064, 3.79, 1.64, .115, 2.03, 0xb8b39a],
    ['box', 5.46, 1.1, -6.31, 2.31, 2.2, 1.69, 0x6c7e86],
  ];
  const desk = counter(parts, 0, -6.24, 5.63, 0x4e667a, linen);
  for (const x of [-2.79, 2.79]) parts.push(['box', x, 1.813, -6.212, .061, 1.16, .088, steel]);
  bench(parts, -4.56, 3.6, 3.66, 0x566d85);
  wallFrame(parts, -7.39, 2.04, .03, 2.51, 1.72, Math.PI / 2, 0x63727e, 0xd1c5a8);
  for (let i = 0; i < 3; i++) {
    parts.push(['box', 5.46, .465 + i * .68, -5.435, 2.09, .55, .075, 0x809197],
      ['box', 5.46, .54 + i * .68, -5.382, .58, .063, .104, iron],
      ['box', 5.254, .48, 3.15 + i * .63, .079, .35, .54, 0x566b80]);
  }
  return {parts, solids: [desk, [-6.54, -2.56, 3.15, 4.05], [5.15, 6.98, 2.67, 4.91], [4.13, 6.78, -7.3, -5.28]],
    signs: [{label: 'Lost & found', x: 5.46, y: 2.67, z: -7.89, w: 2.69, h: .54, ink},
      {label: 'Neighborhood notices', x: -7.303, y: 2.21, z: .03, w: 2.13, h: .56, yaw: Math.PI / 2, ink}],
    people: [{x: -.75, z: -7.28, yaw: 0, action: 'desk'}, {x: -5.08, z: 4.57, yaw: -2.7, action: 'read'}]};
}

const plans = {garage, museum, lobby, library, amazeum, thaden, station, precinct};

export function specialInteriorPlan(room: SpecialRoom): InteriorPlan {
  return plans[room]();
}
