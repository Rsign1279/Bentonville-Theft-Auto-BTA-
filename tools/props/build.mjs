// Round seven, package D: build public/props/props.glb from the Sculta sources
// in tools/props/src/*.sc.
//
// Sculta (npm sculta-3d, GPL-3.0-or-later) is used OFFLINE as a build tool
// only: this script shells out to a pinned `npx -y sculta-3d@0.4.6`. It is
// never a dependency in package.json, never imported by src/ and never part
// of the game build. Our .sc sources and the exported GLB are original work
// (CC0); output of a GPL tool is not GPL.
//
//   node tools/props/build.mjs            build the pack
//   node tools/props/build.mjs --render   also write Sculta's own PNG previews (LOD0 and LOD1)
//                                         to $PROPS_OUT (default /mnt/project-files/bta-redesign/round7/D/sculta)
//
// Per .sc file (one prop each; the file name is the prop name):
//   parts named l0_* are LOD0, l1_* LOD1, _* are helpers (not exported).
//   material name prefix s_ = sheen bucket, g_ = lit glow, otherwise matte.
// Output: one node + mesh + single primitive per prop LOD, named <prop>_lod0 /
// <prop>_lod1, with POSITION, NORMAL, COLOR_0 (rgb = linear base colour from
// the Sculta material, a = bucket code: 1 matte, 2/3 sheen, 0 lit) and no
// material or texture. Welded, quantized and meshopt-compressed.
import {execFileSync} from 'node:child_process'
import {mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
import {Document, NodeIO} from '@gltf-transform/core'
import {ALL_EXTENSIONS} from '@gltf-transform/extensions'
import {meshopt, quantize, reorder, weld} from '@gltf-transform/functions'
import {MeshoptDecoder, MeshoptEncoder} from 'meshoptimizer'

export const SCULTA = 'sculta-3d@0.4.6'
export const CAPS = {lod0: 600, lod1: 150, bytes: 150 * 1024}
export const BUCKET_CODE = {matte: 1, sheen: 2 / 3, lit: 0}

const here = fileURLToPath(new URL('./', import.meta.url))
const srcDir = join(here, 'src')
const outFile = fileURLToPath(new URL('../../public/props/props.glb', import.meta.url))

function sculta(args) {
  return execFileSync('npx', ['-y', SCULTA, ...args], {encoding: 'utf8', maxBuffer: 64 << 20})
}

const bucketOf = name => name.startsWith('g_') ? 'lit' : name.startsWith('s_') ? 'sheen' : 'matte'

/** Reads one Sculta GLB into flat per-LOD arrays (positions, normals, rgba, indices). */
async function readParts(io, file) {
  const doc = await io.read(file)
  const lods = [{p: [], n: [], c: [], i: [], parts: []}, {p: [], n: [], c: [], i: [], parts: []}]
  for (const node of doc.getRoot().listNodes()) {
    const mesh = node.getMesh(), name = node.getName()
    if (!mesh) continue
    const m = /^l([01])_/.exec(name)
    if (!m) throw new Error(`${file}: part ${name} is not l0_* or l1_*`)
    const lod = lods[+m[1]], matrix = node.getWorldMatrix()
    lod.parts.push(name)
    for (const prim of mesh.listPrimitives()) {
      const mat = prim.getMaterial(), matName = mat?.getName() ?? ''
      const base = mat?.getBaseColorFactor() ?? [1, 1, 1, 1]
      const code = BUCKET_CODE[bucketOf(matName)]
      const pos = prim.getAttribute('POSITION'), nrm = prim.getAttribute('NORMAL'), idx = prim.getIndices()
      if (!nrm) throw new Error(`${file}: ${name} has no normals`)
      const offset = lod.p.length / 3, v = [0, 0, 0], w = [0, 0, 0]
      for (let k = 0; k < pos.getCount(); k++) {
        pos.getElement(k, v); nrm.getElement(k, w)
        const x = v[0], y = v[1], z = v[2], e = matrix
        lod.p.push(e[0] * x + e[4] * y + e[8] * z + e[12], e[1] * x + e[5] * y + e[9] * z + e[13], e[2] * x + e[6] * y + e[10] * z + e[14])
        const nx = e[0] * w[0] + e[4] * w[1] + e[8] * w[2], ny = e[1] * w[0] + e[5] * w[1] + e[9] * w[2], nz = e[2] * w[0] + e[6] * w[1] + e[10] * w[2]
        const len = Math.hypot(nx, ny, nz) || 1
        lod.n.push(nx / len, ny / len, nz / len)
        lod.c.push(base[0], base[1], base[2], code)
      }
      const count = idx ? idx.getCount() : pos.getCount()
      for (let k = 0; k < count; k++) lod.i.push(offset + (idx ? idx.getScalar(k) : k))
    }
  }
  return lods
}

function bbox(p) {
  const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity]
  for (let k = 0; k < p.length; k += 3) for (let a = 0; a < 3; a++) {min[a] = Math.min(min[a], p[k + a]); max[a] = Math.max(max[a], p[k + a])}
  return {min: min.map(x => +x.toFixed(4)), max: max.map(x => +x.toFixed(4))}
}

export async function buildPack({render = false, renderDir} = {}) {
  await MeshoptEncoder.ready; await MeshoptDecoder.ready
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
    .registerDependencies({'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder})
  const work = mkdtempSync(join(tmpdir(), 'props-'))
  const sources = readdirSync(srcDir).filter(f => f.endsWith('.sc')).sort()
  const pack = new Document(), buffer = pack.createBuffer()
  const scene = pack.createScene('props')
  const report = {}
  try {
    for (const source of sources) {
      const prop = source.replace(/\.sc$/, ''), glb = join(work, `${prop}.glb`), file = join(srcDir, source)
      // --strict: every part must be watertight and manifold.
      const observe = JSON.parse(sculta(['eval', '--scene', '--strict', '--json', '--out', glb, file]))
      if (!observe.ok) throw new Error(`${source}: ${observe.error ?? observe.text}`)
      const lods = await readParts(io, glb)
      report[prop] = {}
      for (const [level, lod] of lods.entries()) {
        if (!lod.i.length) throw new Error(`${source}: no l${level}_* parts`)
        const name = `${prop}_lod${level}`, tris = lod.i.length / 3
        const cap = level ? CAPS.lod1 : CAPS.lod0
        if (tris > cap) throw new Error(`${name}: ${tris} triangles over the ${cap} cap`)
        const vertexCount = lod.p.length / 3
        const prim = pack.createPrimitive()
          .setAttribute('POSITION', pack.createAccessor().setType('VEC3').setArray(new Float32Array(lod.p)).setBuffer(buffer))
          .setAttribute('NORMAL', pack.createAccessor().setType('VEC3').setArray(new Float32Array(lod.n)).setBuffer(buffer))
          .setAttribute('COLOR_0', pack.createAccessor().setType('VEC4').setArray(new Float32Array(lod.c)).setBuffer(buffer))
          .setIndices(pack.createAccessor().setType('SCALAR')
            .setArray(vertexCount > 65535 ? new Uint32Array(lod.i) : new Uint16Array(lod.i)).setBuffer(buffer))
        const box = bbox(lod.p)
        const mesh = pack.createMesh(name).addPrimitive(prim)
        const node = pack.createNode(name).setMesh(mesh).setExtras({tris, parts: lod.parts, ...box})
        scene.addChild(node)
        report[prop][`lod${level}`] = {tris, ...box}
        if (render && renderDir) {
          // Sculta's own studio preview of this LOD alone (the other LOD's parts deleted).
          const other = lods[1 - level].parts
          const temp = join(work, `${name}.sc`)
          writeFileSync(temp, readFileSync(file, 'utf8') + '\n' + other.map(p => `del("${p}")`).join('\n') + '\n')
          sculta(['render', '--scene', '--view', 'iso', '--size', '480', '--out', join(renderDir, `${name}.png`), temp])
        }
      }
    }
    pack.getRoot().setDefaultScene(scene)
    pack.getRoot().getAsset().generator = `tools/props/build.mjs (Sculta ${SCULTA} as offline build tool, GPL-3.0-or-later; props CC0)`
    pack.getRoot().getAsset().extras = {
      license: 'CC0-1.0 (public/props/LICENSES.md)',
      axes: '+y up, +z = the prop front (the kit frame), metres; origin on the ground at the prop centre',
      color0: 'rgb = linear base colour; a = bucket code (1 matte, 0.667 sheen, 0 lit glow)',
      nodes: '<prop>_lod0 and <prop>_lod1, one primitive each; quantized meshes carry a node transform, bake matrixWorld',
    }
    await pack.transform(
      weld(),
      reorder({encoder: MeshoptEncoder, target: 'size'}),
      quantize({quantizePosition: 14, quantizeNormal: 10, quantizeColor: 8, quantizationVolume: 'mesh'}),
      meshopt({encoder: MeshoptEncoder, level: 'high'}),
    )
    mkdirSync(join(outFile, '..'), {recursive: true})
    await io.write(outFile, pack)
  } finally {
    rmSync(work, {recursive: true, force: true})
  }
  const bytes = statSync(outFile).size
  if (bytes > CAPS.bytes) throw new Error(`props.glb is ${bytes} bytes, over the ${CAPS.bytes} cap`)
  return {bytes, report}
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const render = process.argv.includes('--render')
  const renderDir = process.env.PROPS_OUT ?? '/mnt/project-files/bta-redesign/round7/D/sculta'
  if (render) mkdirSync(renderDir, {recursive: true})
  const {bytes, report} = await buildPack({render, renderDir})
  for (const [prop, r] of Object.entries(report))
    console.log(`${prop.padEnd(10)} lod0 ${String(r.lod0.tris).padStart(4)} tris  lod1 ${String(r.lod1.tris).padStart(4)} tris`)
  console.log(`public/props/props.glb ${(bytes / 1024).toFixed(1)} KB (cap ${CAPS.bytes / 1024} KB)`)
}
