# Streaming Bentonville in BTA 6ix

This package contains a city, a TypeScript loader and a standalone compatibility check. The instructions below describe a future integration into [Bentonville Getaway 6ix](https://github.com/Rsign1279/Bentonville-Theft-Auto-BTA-/tree/f5ea15f5471a4faabc9a3e6733a838747935595c). That project was inspected read-only. The loader runs independently. The BTA campaign, vehicles, online service and saves have yet to be exercised on this map.

## Try the package without changing BTA

Extract the complete archive. Start in the folder containing `manifest.json`. Install Node.js 24 with npm and Python 3. A WebGL 2 browser on a desktop GPU is recommended. The first install downloads the pinned dependencies. Later tests run locally.

```sh
npm ci --prefix loader
npm test --prefix loader
npm run build --prefix loader
python3 -m http.server 8765 --bind 127.0.0.1
```

Open the [stream check](http://127.0.0.1:8765/loader/dist/index.html). Select **central**, **twining** and **interstate** for road starts. **square**, **museum**, **center**, **lake** and **memorial** are walking starts. The page shows the loaded near and far tiles, Rapier collider count and load time. Switching between distant points forces eviction. Stop the server with Ctrl+C. Keep the files on one origin and use HTTP locally or HTTPS on a host. Opening the HTML directly from disk prevents normal fetches.

The demo draws a fixed view at each selected spawn. It has no game loop or BTA assets. Node checks the graph references, hashes, collision ranges, portal queries, water heights, ground clearance, cancellation, retry and cleanup. Node substitutes blank image handles. The browser loads and decodes the actual embedded imagery. The demo build bundles Three and Rapier, so Vite may report a large JavaScript chunk.

## Data contract

Read `manifest.json` first. It is the complete runtime index. `tiles.json` is the earlier mesh inventory used by the exporter. Paths are relative to the manifest. Keep its `id` with saves, cached tiles and online sessions. The ID changes when content changes. Reject unknown schemas.

| Record | Meaning |
| --- | --- |
| Coordinates | One unit is a metre. Position is [east, up, south] in a right-handed frame. Horizontal points use [x,z]. For EPSG 26915 use easting 391000 + x, northing 4025000 − z and elevation 350 + y. Yaw in radians points along +Z at zero and toward +X at π/2. |
| Tile | The 1,024 m grid starts at [168,−344]. Compute i and j by flooring the origin-relative x and z divided by the tile size. The ID is i_j. Bounds are [minX,minY,minZ,maxX,maxY,maxZ] and can overlap for complete buildings and other geometry. |
| Visuals | Each tile has self-contained near and far GLBs in world coordinates. Keep the root transform at identity. Use Three's GLTFLoader with EXT_mesh_gpu_instancing support. Far tiles contain terrain and simplified scenery. Only near tiles load collision and navigation. |
| Collision | Little-endian u32 vertex count, u32 triangle count, packed xyz float32 triples, then unsigned 32-bit triangle index triples. Each range is [first triangle, count]. The loader builds a fixed Rapier trimesh for each present group. Terrain and roads support ground queries. Buildings, fixtures and trees are obstacles. |
| Integrity | The manifest supplies byte lengths and SHA-256 digests per tile file. The loader checks lengths and checks digests where Web Crypto is available. Use a versioned directory per build and publish its manifest last. |
| Navigation | One JSON document per tile contains roads, lanes, sidewalks, controls, doors and water. Repeat features at seams. Deduplicate by layer and numeric ID. Keep reference counts until all owning tiles are gone. Use readData(tile) to prefetch routes without GLBs. |
| Spawns | at is [x,z], y is the top ground surface and yaw is the facing angle. segment indexes lanes for driving or sidewalks for walking. Add the correct character or chassis offset. Test the actual shape against current traffic and local geometry before releasing control. |
| Roads | A record runs from a to b. Permit reverse travel only when oneWay is false. Shared XZ endpoints define nodes to centimetre precision. Crossing lines alone create no junction. way refers to an OSM way. kind is the mapped road class. width is metres and limit is a game speed cap in m/s. |
| Lanes | Each lane has a directed start and end, a parent road ID, a reverse flag, a zero-based lateral index and candidate next IDs. Index increases to the right. Use next at junctions because lateral offsets can separate adjacent endpoints. Curves between endpoints, signal phases and turn restrictions require game-side validation. |
| Sidewalks and controls | Walk both directions between equal endpoint keys. Retain kind to distinguish trails, sidewalks and crossings. Controls have a position, type and horizontal direction. A zero vector indicates unknown orientation. |
| Doors | point is the threshold XYZ, normal is the outward unit XZ vector and width is in metres. entry is the first room's floor position. Each rooms row gives [template,x,y,z,yaw]. The building ID matches the replica directory. key identifies its source record. Named sites also appear in landmarks. |
| Water | Each volume is a triangular prism. Its upper face uses three XYZ vertices and its lower face is depth metres below. The loader interpolates the surface at XZ. Pass the active building ID for indoor water. The Community Center pool belongs to 17339. |

The lane offsets follow right-hand traffic. Through-lane counts use mapped or city counts where available, constrained by modeled width. Missing counts default to one lane per permitted direction. Narrow streets can share the centerline. Estimated widths, branches, disconnected paths, missing bridges, obstacles and roads clipped at the city boundary limit routing. The separate West High site has no connecting public road graph. Water depths are illustrative fixed values per class. Indoor layouts and door positions are inferred. This archive exports room entry poses and template names. Furnished room scenes remain in the replica project and BTA retains its own interior system.

## Integrate behind a map selection flag

1. **Record a baseline and keep a rollback route.** On a future BTA integration branch, capture the current build, screenshots, CPU/GPU results, representative saves, a nine-mission playthrough and a two-client session. Introduce a startup map selection in `src/game.ts`. Keep the existing city as the default until both modes pass the checks below. New map code should provide geometry, ground queries, routes and interaction anchors. Keep the existing player, input, camera, time, audio, mission and online owners alive through tile swaps.

2. **Stage the files.** Copy `manifest.json`, `tiles/`, `navigation/`, `CREDITS.md`, `SOURCES.md` and this guide into a versioned directory such as `public/replica/v1/`. Copy only `loader/BentonvilleStream.ts` into `src/world/`. Use BTA's existing Three 0.180.0, @types/three 0.180.0, Rapier compat 0.19.3, TypeScript 5.9.3 and Vite 7.3.8. Serve GLBs as model/gltf-binary, collision as application/octet-stream and JSON as application/json. Disable HTML fallback for missing assets. Preserve attribution in visible credits and review redistribution terms before deployment.

3. **Load an initial neighborhood.** Use a dedicated group with no scaling or translation. Boot once after Rapier initialization. The following module demonstrates the first load against an existing static query world. It assumes the game is paused through placement. For a live dynamic world, let its fixed-step owner advance physics.

```ts
import * as THREE from 'three'
import type RAPIER from '@dimforge/rapier3d-compat'
import {BentonvilleStream} from './world/BentonvilleStream'

export async function startReplica(scene: THREE.Scene, queryWorld: RAPIER.World) {
  const root = new THREE.Group()
  const base = new URL(import.meta.env.BASE_URL, document.baseURI)
  const url = new URL('replica/v1/manifest.json', base)
  const stream = await BentonvilleStream.open(url, {
    root, world: queryWorld, near: 220, far: 720, margin: 45, concurrency: 2
  })
  try {
    scene.add(root)
    const spawn = stream.manifest.spawns.find(s => s.id === 'square')!
    const [x, z] = spawn.at
    if (!await stream.update(x, z)) throw Error('Superseded spawn')
    queryWorld.step()
    const y = stream.groundAt(x, z)
    if (y === undefined) throw Error('Missing ground')
    return {stream, root, spawn, y}
  } catch (error) {
    stream.dispose()
    root.removeFromParent()
    throw error
  }
}
```

4. **Stream during movement.** Replace the selected mode's procedural City scenery in `src/world/city.ts` and avoid drawing the old ground, grafted streets, duplicate buildings, fixtures or trees. Retain BTA's lighting and quality presets. Call `stream.update(x,z)` on movement, with the focus ahead of the vehicle while driving. Distances are to tile bounds. The margin reduces repeated switching at boundaries. Limit outstanding requests by keeping the default two workers. Await loading before fast travel or respawn. A canceled load resolves false. A failed replacement keeps the old LOD for that tile. Hold movement at missing support, retry with backoff, and return to the previous safe area on repeated failure. Refresh the static query world's broad phase after changes. Dispose the stream before freeing that world and remove its group on map exit.

5. **Keep BTA's walking and driving models.** Adapt `src/entities/remasterVehiclePhysics.ts` using its `queryWorld` for the static colliders. Set `includeFlatGround` false and skip original-map solids in this mode. Include `stream.supportsGround(collider)` in the existing driveable-surface predicate, both for scene queries and when `syncDrivingArea` copies nearby shapes into the chassis world. Retire copies of unloaded source handles. Sample `stream.groundAt(x,z,ceiling)` for mount, placement and traffic height, with a local ceiling below any overhead deck. Keep the existing 60 Hz suspension, wheel, bike and control code. Adapt the on-foot obstacle grid, character sweeps, walkable height, camera obstruction and visibility queries to the same loaded geometry. Keep player rigs, lead changes, cosmetics and vehicle ownership independent of tile lifetime.

6. **Route traffic and pedestrians.** Replace the original map arrays behind `src/world/mapData.ts` and `src/world/roadGraph.ts` in replica mode. Build adjacency by endpoint and explicit lane links. The current graph assumes forward/reverse pairs. Handle missing reverse lanes, closures and dead ends explicitly in nearest, next and closure queries. Avoid adding a second lateral offset to lane poses. Ease turns only after testing the swept vehicle path. Update `src/systems/traffic.ts` and `peds.ts` to defer spawns and stop at unloaded edges until neighbors arrive. Keep persistent actor IDs across chunk boundaries. Exercise intersections, a one-way road, an overpass, a crosswalk and a long interstate trip.

7. **Connect interior and water transitions.** Continue using BTA's F action. Feed `stream.nearbyDoor([x,y,z])` the actor's feet for prompts. For an optional automatic walking transition use `stream.crossedDoor(previousFeet,nextFeet)`, which tests an inward crossing at the exported trigger offset. The standard offset is 0.8 m. Building 8574 uses 1.05 m to clear its projecting entrance. Both functions only return data. Check the active mode, venue eligibility and headroom. Store the outdoor return point, load the destination room and its collision scene, then place the actor via its entry pose. The exterior mesh stays closed. Exit at a clear tested point along the outward normal. Restore the camera and controls when the exterior is ready. Connect `src/systems/waterBodies.ts` and regional water to `stream.waterAt(x,z,buildingId)`. Omit buildingId outdoors. Compare feet or body height against bed and surface. Give dry decks priority and transition to the game's swimming controller before diving through the outdoor terrain. Water volumes are triggers and require a separate swim/bed collision policy.

8. **Rebind HUD and missions by named anchors.** BTA's earlier play map has different roads and proportions. Audit map constants, `WORLD_WEST`, `WORLD_EDGE`, `campusAt`, district bounds, camera starts, recovery points, vehicle parking, shops, gates, race routes, Detour checkpoints, scene blocking and transit stops. Create a table from existing gameplay IDs to tested door IDs, spawn IDs or graph positions. Start with the Square spawn, Walmart Museum 1, Bentonville High 10, Crystal Bridges 16, Community Center 17339 and West High 17412. Keep fictional businesses and activities separate from real sites. Recalculate waypoint projection, radar scale and field-map bounds from the new map. Retain the player HUD, phone, vehicle readings, objective state and existing mission IDs. Replay every mission, side job and race after remapping.

9. **Preserve game state and protections.** Leave BTA's blaster, police, wanted-level and other gameplay systems under their current owners. Tile eviction should never clear or recreate these states. Connect existing patrol navigation and recovery destinations to the validated road graph. Preserve all family-friendly location rules and protected school, civic and interior areas. Check behavior during a tile change, lead change, vehicle transition, interior visit, pause and reload. Keep existing save slots intact. Store the replica map ID and revision separately, migrate by anchor, and fall back to a verified spawn on ambiguous or blocked positions.

10. **Version online sessions and release gradually.** Extend the `src/online/bridge.ts` handshake and matching server validation with the same map ID, revision and coordinate bounds. Keep server authority, actor IDs and deterministic mission state. Refuse mismatched maps before spawning. Stream each client's visible region locally and retain remote state outside that region. Check two clients in different tiles, shared interiors, reconnection, late join, partner missions, progression and returning to solo. Keep the previous build available until network and save migration tests pass.

## Release checks for that future branch

Run BTA's existing `npm run typecheck`, `npm run build`, `npm run verify`, `npm run verify:contracts`, `npm run verify:gpu`, `npm run bench`, `npm run test:online` and local online verification scripts using the BTA README setup. Retain original-map assertions and add a second set for the replica. Compare frame times, memory, collider counts and tile failures on identical hardware. Test throttled and interrupted downloads, repeated teleports, out-of-map requests, roof and bridge clearance, doorway return and a full old-save round trip. Roll back the map selector if any progression, protected venue, save or multiplayer check fails.

## Rebuild from the replica source

In a prepared checkout with LFS files, the replica's Python environment and sandbox dependencies, run the following after the Pass 6 room and shell registry is ready. The optional GIS refresh `.venv/bin/python scripts/bta6.py --extract` rebuilds `reports/bta6_ways.json` from the same road and city centerline cache used by `scripts/paving.py`. The tracked snapshot supports a normal build.

```sh
npm ci --prefix streaming
.venv/bin/python scripts/tiles6.py
.venv/bin/python scripts/bta6.py
npm test --prefix streaming
.venv/bin/python scripts/check_bta6.py
```

The last command uses Playwright and Chromium for an eight-spawn WebGL check. Set CHROMIUM to an executable path if needed. Output files are in `.tmp/p6/export/` and local browser captures are under `.tmp/p6/bta6-probe/`.

Road, pedestrian, control and mapped water data derive from © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). City of Bentonville GIS (#COBGIS) data inform lane and width estimates. See CREDITS.md and SOURCES.md for imagery, building, canopy and elevation sources and use terms.
