// Round seven, package D: before/after contact sheet of the street props.
// Renders exactly the triangles the game's Kit receives (box props with no
// pack loaded, then the Sculta pack's LOD0 and LOD1) with a small offline
// z-buffer rasterizer (flat Lambert, one sun, orthographic three-quarter
// view), so before and after are drawn the same way. No browser or GPU.
//
//   node tools/props/sheet.mjs [out.png]
//   (default /mnt/project-files/bta-redesign/round7/D/props-before-after.png)
import {readFileSync, mkdirSync} from 'node:fs'
import {dirname} from 'node:path'
import {fileURLToPath} from 'node:url'
import {build} from 'esbuild'
import sharp from 'sharp'

const root = fileURLToPath(new URL('../..', import.meta.url))
const out = process.argv[2] ?? '/mnt/project-files/bta-redesign/round7/D/props-before-after.png'
const {outputFiles: [bundle]} = await build({
  stdin: {
    contents: `export {Kit} from './src/places/kit'
      export * as props from './src/places/props'
      export {parsePropPack, setPropPack, lodRange} from './src/places/glbProps'`,
    resolveDir: root,
  },
  bundle: true, platform: 'node', format: 'esm', write: false,
})
const m = await import('data:text/javascript;base64,' + Buffer.from(bundle.contents).toString('base64'))
const bytes = readFileSync(`${root}public/props/props.glb`)
const pack = await m.parsePropPack(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength))

const P = m.props
const items = [
  ['bench', k => P.bench(k, 0, 0, 0, 0)],
  ['picnic table', k => P.picnicTable(k, 0, 0, 0, 0)],
  ['bike rack', k => P.bikeRack(k, 0, 0, 0, Math.PI / 2)],
  ['bollard', k => P.bollard(k, 0, 0, 0)],
  ['planter', k => P.planter(k, 0, 0, 0)],
  ['light pole (7 m)', k => P.lightPole(k, 0, 0, 0, 7)],
  ['boulder a (r 1)', k => P.boulder(k, 0, 0, 0, 1, 0)],
  ['boulder b (r 1)', k => P.boulder(k, 0, 0, 0, 1, 1)],
  ['litter bin', k => P.litterBin(k, 0, 0, 0)],
  ['mailbox', k => P.mailbox(k, 0, 0, 0, 0)],
  ['hydrant', k => P.hydrant(k, 0, 0, 0)],
  ['bus shelter', k => P.busShelter(k, 0, 0, 0, 0)],
  ['trail sign frame', k => P.signBoard(k, 0, 0, 0, 0)],
  ['wayfinding post', k => P.signPost(k, 0, 0, 0, 0)],
]

/** Triangles (positions, colour per triangle) written into a kit by draw; lod picks a pack LOD. */
function capture(draw, lod) {
  m.setPropPack(lod === undefined ? undefined : pack)
  const kit = new m.Kit(3)
  draw(kit)
  m.setPropPack(undefined)
  const tris = []
  for (const s of Object.values(kit.streams)) {
    // With the pack, each prop holds LOD0 then LOD1 per bucket: keep one.
    const n = s.p.length / 9
    let ranges = [[0, n]]
    if (lod !== undefined && n) {
      // Box parts never land in these streams when the pack is present (props.ts returns early),
      // so a stream holds only this prop: its first half by triangle count of LOD0, rest LOD1.
      const name = Object.entries(kit.streams).find(([, x]) => x === s)[0]
      const lods = currentLods.map(l => (l.parts[name]?.p.length ?? 0) / 9)
      ranges = lod === 0 ? [[0, lods[0]]] : [[lods[0], lods[0] + lods[1]]]
    }
    for (const [a, b] of ranges) for (let t = a; t < b; t++) {
      const o = t * 9
      tris.push({p: Array.from(s.p.slice(o, o + 9)), n: Array.from(s.n.slice(o, o + 3)), c: Array.from(s.c.slice(o, o + 3))})
    }
  }
  return tris
}
let currentLods

// Three-quarter view from the prop's front-right, looking slightly down.
const az = Math.PI * .23, el = .5
const fwd = [-Math.sin(az) * Math.cos(el), -Math.sin(el), -Math.cos(az) * Math.cos(el)]
const right = [Math.cos(az), 0, -Math.sin(az)]
const up = [fwd[1] * right[2] - fwd[2] * right[1], fwd[2] * right[0] - fwd[0] * right[2], fwd[0] * right[1] - fwd[1] * right[0]].map(x => -x)
const sun = (() => {const v = [.45, .8, .55], l = Math.hypot(...v); return v.map(x => x / l)})()
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const toSrgb = x => {x = Math.max(0, Math.min(1, x)); return Math.round(255 * (x <= .0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - .055))}

function rasterize(tris, size, frame) {
  const S = 2, W = size * S, img = new Uint8ClampedArray(W * W * 3).fill(255), depth = new Float32Array(W * W).fill(Infinity)
  const {cx, cy, scale} = frame
  const proj = p => [(dot(p, right) - cx) * scale * S + W / 2, W / 2 - (dot(p, up) - cy) * scale * S, dot(p, fwd)]
  for (const t of tris) {
    const a = proj(t.p.slice(0, 3)), b = proj(t.p.slice(3, 6)), c = proj(t.p.slice(6, 9))
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])
    if (Math.abs(area) < 1e-9) continue
    let n = t.n; if (dot(n, fwd) > 0) n = n.map(x => -x)
    const light = .38 + .62 * Math.max(0, dot(n, sun)) + .1 * Math.max(0, -dot(n, fwd))
    const col = t.c.map(x => toSrgb(x * light))
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])))
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(W - 1, Math.ceil(Math.max(a[1], b[1], c[1])))
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + .5, py = y + .5
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area
      const w2 = 1 - w0 - w1
      if (w0 < 0 || w1 < 0 || w2 < 0) continue
      const z = w0 * a[2] + w1 * b[2] + w2 * c[2], i = y * W + x
      if (z >= depth[i]) continue
      depth[i] = z; img.set(col, i * 3)
    }
  }
  return sharp(Buffer.from(img.buffer), {raw: {width: W, height: W, channels: 3}}).resize(size, size).png().toBuffer()
}

function frameOf(sets) {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
  for (const tris of sets) for (const t of tris) for (let k = 0; k < 9; k += 3) {
    const p = t.p.slice(k, k + 3), x = dot(p, right), y = dot(p, up)
    minX = Math.min(minX, x); maxX = Math.max(maxX, x); minY = Math.min(minY, y); maxY = Math.max(maxY, y)
  }
  return {cx: (minX + maxX) / 2, cy: (minY + maxY) / 2, span: Math.max(maxX - minX, maxY - minY) * 1.12}
}

const cell = 230, label = 30, cols = 2
const tiles = []
for (const [name, draw] of items) {
  const before = capture(draw)
  const key = {['bench']: 'bench', 'picnic table': 'picnic', 'bike rack': 'bikerack', bollard: 'bollard', planter: 'planter',
    'light pole (7 m)': 'lightpole', 'boulder a (r 1)': 'boulder_a', 'boulder b (r 1)': 'boulder_b', 'litter bin': 'bin',
    mailbox: 'mailbox', hydrant: 'hydrant', 'bus shelter': 'shelter', 'trail sign frame': 'signboard', 'wayfinding post': 'signpost'}[name]
  currentLods = pack.props.get(key)
  const lod0 = capture(draw, 0), lod1 = capture(draw, 1)
  const f = frameOf([before, lod0, lod1]), scale = cell / f.span
  const frame = {cx: f.cx, cy: f.cy, scale}
  const images = await Promise.all([before, lod0, lod1].map(t => rasterize(t, cell, frame)))
  const counts = [before.length, lod0.length, lod1.length]
  tiles.push({name, images, counts})
}
const tileW = cell * 3 + 20, tileH = cell + label * 2
const rows = Math.ceil(tiles.length / cols), header = 70
const W = cols * tileW + 20, H = header + rows * tileH + 10
const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;')
const comps = []
let svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}"><style>text{font-family:DejaVu Sans,Arial,sans-serif;fill:#222}</style>` +
  `<text x="14" y="30" font-size="22" font-weight="bold">Round 7 street props: before (box kit) / after (Sculta LOD0, LOD1 beyond ${m.lodRange} m)</text>` +
  `<text x="14" y="56" font-size="14">Same offline rasterizer for every panel (flat Lambert, one sun); triangles as appended to the place buckets. Draws per place unchanged.</text>`
tiles.forEach((t, i) => {
  const x = 10 + (i % cols) * tileW, y = header + Math.floor(i / cols) * tileH
  svg += `<text x="${x + 4}" y="${y + 21}" font-size="17" font-weight="bold">${esc(t.name)}</text>`
  ;['before: boxes', 'after: LOD0', 'after: LOD1'].forEach((cap, j) => {
    svg += `<text x="${x + j * cell + 6}" y="${y + label + cell + 21}" font-size="13">${cap} (${t.counts[j]} tris)</text>`
    svg += `<rect x="${x + j * cell}" y="${y + label}" width="${cell}" height="${cell}" fill="none" stroke="#ccc"/>`
    comps.push({input: t.images[j], left: x + j * cell, top: y + label})
  })
})
svg += '</svg>'
mkdirSync(dirname(out), {recursive: true})
await sharp({create: {width: W, height: H, channels: 3, background: '#ffffff'}})
  .composite([...comps, {input: Buffer.from(svg), left: 0, top: 0}]).png().toFile(out)
console.log(`wrote ${out}`)
