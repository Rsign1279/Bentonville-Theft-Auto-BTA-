# Bentonville replica realism, pass 6

Main at `2afd035` is the reference for this rendering pass. Both builds use the same local Bentonville archive and terrain detail. [Archive and attribution](REPLICA-PACKAGE.md) · [Pass 5 comparison](REPLICA-REALISM-PASS-5.md)

| Renderer change | Where it appears |
| --- | --- |
| A shared linear HDR atmosphere integrates molecular and aerosol scattering for the sky, distant haze and the environment reflection map. Roughness-filtered sky radiance reaches paint and glass. | Replica High and Ultra |
| Volumetric clouds receive direction-dependent sun, self-shadowing and sky fill. Leaf cards transmit filtered light without changing their geometry or canopy coverage. | Replica High and Ultra |
| Short rays through scene depth reinforce direct sun shadows around wheels, kerbs and wall joints. The final composite preserves distant road and roof detail. | Replica High and Ultra |
| The nearby street supplies a box-projected probe for glass and paint in addition to the atmospheric reflection. The 64-pixel software cube renders at most one face per frame, and swaps only after all six faces are ready. | Hardware High and Ultra, plus software Ultra |
| The existing half-resolution, depth-based ground-truth ambient occlusion pass runs on software Ultra with eight samples. High software uses the existing contact filter instead of a second post-processing render target. | Replica High and Ultra |

Auto Low keeps the compact outdoor renderer. The replica remains an explicit map selection and requires local staging while public GIS redistribution permission is outstanding. [Public release status](REPLICA-PUBLIC-RELEASE.md)

## Reproduce the comparison

Serve both production builds with the same verified local archive and optional terrain sidecar. The gallery uses the fixed camera positions, clock settings and Ultra preset from Pass 5, on Chromium SwiftShader at a 1280 × 720 viewport and 896 × 503 internal resolution.

```sh
export CHROMIUM_PATH=/usr/bin/chromium
export BASELINE_URL=http://127.0.0.1:4620
export REPLICA_URL=http://127.0.0.1:4623
export OUTPUT_DIR=artifacts/replica-realism-pass-6
GALLERY_PASS=before GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
GALLERY_PASS=after GALLERY_REQUIRE_ORTHO_DETAIL=1 node tools/capture-replica-realism.mjs
```
