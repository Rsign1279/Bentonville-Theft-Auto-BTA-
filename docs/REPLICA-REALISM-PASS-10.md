# Bentonville replica realism, pass 10

The baseline is Main at `e97f550`. Work continued from the three handoff commits ending at `c1aae43`. The public game runs the Astra replica when the verified archive loads. The original world remains available at `?map=original`. [Replica hosting](REPLICA-HOSTING.md) · [166-row gameplay parity audit](REPLICA-PARITY.md)

## Spawn placement

Replica walking starts test the camera boom, space around the lens and a sample of the view through the actual collision world. The placement search uses standable ground and rejects walls, water and closed mission barriers. The camera check also applies to respawns and mission and activity placement. Continuing an outdoor walking save keeps a usable pose. If the view is blocked, the search tries a new heading first, limits its search to six metres and keeps the walker on the saved deck when available.

The browser verifier exercises the default campaign opening, the archive's walking and driving spawns, both respawns, mission and activity placements, save reload, and actual host and invite-join entry. Online verification uses a local Worker. [Spawn verifier](../tools/verify-replica-spawn.mjs)

## Matched art review

The gallery retains the standard 12 camera positions, targets, initial hours and Ultra settings. The 1280 × 720 captures use Chromium SwiftShader at 896 × 503 internally. Both builds serve the same verified terrain and archive. A reviewer scored geometry, materials, landscape, lighting and scene activity out of 20 each, with independently shuffled image labels for each view.

The handoff's first art round scored 59.6/100 against 59.5/100 on Main. Visible Square rooftop equipment accounted for the increase. The second round focused on the larger empty lots, repetitive building fronts and generic close-range silhouettes. [Matched gallery](../gallery/realism-pass-10/)

## Build and verify

```sh
VERCEL=1 npm run build
npm run preview
export VERIFY_URL=http://127.0.0.1:4173 VERIFY_RENDERER=swiftshader
node tools/verify-replica-spawn.mjs
node tools/verify-replica-parity-browser.mjs
node tools/verify-replica-coop.mjs
```

The browser scripts use the checked-in archive and temporary local online state. [Verifier setup](BROWSER-VERIFIERS.md)
