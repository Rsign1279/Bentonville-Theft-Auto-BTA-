import {readFile, writeFile} from 'node:fs/promises'

// Derive a compact, display-only map from the pinned ODbL-attributed navigation.
// No imagery or 3D assets are loaded when a player opens the overview.
const root = new URL('../public/replica/v1/', import.meta.url)
const manifest = JSON.parse(await readFile(new URL('manifest.json', root), 'utf8'))
const roads = new Map(), trails = new Map()

for (const tile of manifest.tiles) {
  const data = JSON.parse(await readFile(new URL(tile.data, root), 'utf8'))
  for (const road of data.roads) roads.set(road.id, road)
  for (const walk of data.sidewalks) if (walk.kind === 'trail') trails.set(walk.id, walk)
}

const bytes = Buffer.alloc(4 + (roads.size + trails.size) * 9)
bytes.write('BAT1')
let offset = 4
for (const road of [...roads.values(), ...trails.values()]) {
  const kind = road.kind === 'trail' ? 1 : /^(motorway|trunk|primary_link)/.test(road.kind) ? 2 : 0
  bytes.writeUInt8(kind, offset++)
  for (const coordinate of [...road.a, ...road.b]) {
    bytes.writeInt16LE(Math.round(coordinate), offset)
    offset += 2
  }
}
await writeFile(new URL('atlas-roads.bin', root), bytes)
console.log(`Wrote ${roads.size} roads and ${trails.size} trails (${bytes.length} bytes)`)
