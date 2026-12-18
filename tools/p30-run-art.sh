#!/bin/bash
# Pass 30 baked-art pipeline, always from the Pass 29 state (12e832a): reproduces public/replica/v1/{parcels,architecture}.
set -e
cd "$(dirname "$0")/.."
MAIN=${MAIN_DIST:-/workspace/bta-p24-main/dist/replica/v1}
git checkout 12e832a -- public/replica/v1/parcels public/replica/v1/architecture
node tools/p30-parcel-anchor.mjs $MAIN/parcels public/replica/v1/parcels
node tools/p30-roof-restore.mjs $MAIN/architecture public/replica/v1/architecture
node tools/p30-square-facade.mjs public/replica/v1/architecture
