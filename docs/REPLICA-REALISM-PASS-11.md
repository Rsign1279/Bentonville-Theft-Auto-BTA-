# Replica realism pass 11

Main at `77d5497` is the comparison baseline. The public game uses the verified Bentonville replica by default, and `?map=original` selects the original city. [Archive and credits](REPLICA-DATA-SOURCES.md) · [Replica parity](REPLICA-PARITY.md)

## World detail

- Planar surveyed façades receive fitted, spatially batched architectural skins at rich settings. Recessed bays, jambs, spandrels, coping, and building-specific finishes add depth and distinguish building types. Home fronts also gain masonry relief, deeper sills and fitted downspouts. The original survey and gameplay collision mesh still determine footprints and access.
- Native oaks, maples, dogwoods, cedars and pines use separate crown and branch forms. The mid-distance batches depict fuller, irregular crowns, and the near scene adds low ferns and shrubs at surveyed tree bases.
- Café terraces, produce stalls, cycle shelters, planter groups and garden screens fill surveyed walks and frontages. Parking placement follows mapped aisles. Rich settings display detailed car bodies farther into the street and use view-dependent cabin shading. Additional visitors follow checked dry sidewalk routes in ordinary clothes.
- Lane wear follows actual road geometry. Asphalt has distinct trafficked and weathered bands, sidewalks have joints at slab scale, and existing photographic aggregate, concrete and grass have stronger relief. Flight views gain aerial striping, runway and taxiway marks, terminal glazing and a continuous XNA landscape.
- Auto Low packs compatible flat street surfaces while preserving the source geometry referenced by parking edits, per-source visibility, and the open camera framing. [Frame-time report](REPLICA-REALISM-PASS-11-PERFORMANCE.md)

## Capture setup

The 12 standard cameras use Ultra at a 1280 × 720 viewport with an internal resolution of 896 × 503 on Chromium SwiftShader. The baseline fresh captures use a production bundle built from the same runtime, public assets, entry point and build configuration as `77d5497`. The matched pairs hold camera position, aim, hour and settled tile coverage constant. [Gallery](../gallery/realism-pass-11/)

```sh
VERCEL=1 npm run build
npm run preview
CHROMIUM_PATH=/usr/bin/chromium VERIFY_RENDERER=swiftshader \
  GALLERY_REQUIRE_ORTHO_DETAIL=1 OUTPUT_DIR=gallery/realism-pass-11 \
  REPLICA_URL=http://127.0.0.1:4173 node tools/capture-replica-realism.mjs
```

For the baseline, use the Main build URL with `GALLERY_PASS=before` and `BASELINE_URL`. Use an exclusive Chromium session for frame-time comparisons. [Browser verification setup](BROWSER-VERIFIERS.md)
