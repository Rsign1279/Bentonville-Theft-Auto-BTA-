# Replica package setup

The replica map uses Bentonville-3d commit `41f67bf0161a3237450b7c4dbdb34364d307ca04` and streaming release `bta6-1c53c2cf925054341eb0`. The assembled archive has SHA-256 `30fcae79b910c85c052a43457029d0ea4abbd2578882486a514bf24de00d4f11`. Staging requires Git LFS, Python 3.11 or newer, and about 432 MB of temporary free space. [Upstream integration guide](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/docs/BTA6.md)

Run from the BTA checkout root.

```sh
GIT_LFS_SKIP_SMUDGE=1 git clone https://github.com/Rsign1279/Bentonville-3d.git ../Bentonville-3d
GIT_LFS_SKIP_SMUDGE=1 git -C ../Bentonville-3d checkout --detach 41f67bf0161a3237450b7c4dbdb34364d307ca04
git -C ../Bentonville-3d lfs install --local
git -C ../Bentonville-3d lfs pull --include='streaming/distribution/*' --exclude=''
python3 tools/stage-replica-package.py ../Bentonville-3d
node tools/verify-replica-package.mjs
node tools/build-replica-atlas.mjs
node tools/build-replica-parked.mjs ../Bentonville-3d
```

Start Vite locally and browse to `/?map=replica`. `node tools/verify-replica-detour.mjs` checks story anchors against the actual terrain and navigation. `node tools/verify-replica-parked.mjs` checks takeover, eviction and restoration for both parked vehicle sources. With `VERIFY_URL` set to the local game URL, `node tools/verify-replica-parked-input.mjs` uses Chromium to record the in-game prompt, keyboard takeover, vehicle, cash and wanted level.

The staging tool checks all three LFS parts, the assembled ZIP, the manifest and individual runtime assets before it installs `public/replica/v1/`. The verifier checks 155 tiles, 310 embedded GLBs, 632 collision groups, eight spawn points, and the deduplicated navigation, water, doors and room entries. The geometry stays in the original world coordinates. Vite serves the local files directly and returns a 404 for missing replica assets, with binary MIME types for models and collision.

The optional parked car index compares the 182 streetscape sedan proxies and 51 downtown parking proxies against their exact near-model and fixture triangles, including instanced trim where present. The game can replace a verified parked prop with a drivable sedan when a player takes it. The index and atlas are generated beside the original files without changing the release hashes.

`public/replica/v1/` is ignored by Git and Vercel. The upstream rights ledger identifies OSM under ODbL 1.0, CDLA-licensed Microsoft footprints, CC BY 4.0 canopy data, public-domain U.S. federal elevation and imagery, and ADOP imagery with redistribution rights. It also identifies municipal GIS derivatives for which it found no open redistribution license. Keep the full attributions with local installs and resolve the city's terms before distributing the replica through BTA. [Credits](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/CREDITS.md) · [Source ledger](https://github.com/Rsign1279/Bentonville-3d/blob/41f67bf0161a3237450b7c4dbdb34364d307ca04/SOURCES.md)

## Local recreation

Walton Link uses four walk-up stops around the Square and the pinned archive's directed driving lanes. Boarding keeps the dry sidewalk checkpoint for saves. The Trail Club uses the Lake Bentonville shore for swimming, scuba and kayaking. Its glider and skydiving practice area sits on the original XNA game airfield. `node --test tools/replica-services.test.mjs` verifies the route, hull and sidewalk clearance, lake entry and practice launch. The two archive geometry checks run when the package is staged.

A fresh checkout can build and test the original map directly. Archive-dependent assertions run after staging, alongside the source checks that use synthetic data.
