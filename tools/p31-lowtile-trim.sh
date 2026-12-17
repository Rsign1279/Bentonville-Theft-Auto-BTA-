#!/bin/bash
# Pass 31: regenerate the Auto Low tile (tiles/0_-1.glb) with the trimmed detail set. Needs the pre-detail tile and manifest
# from Pass 28 (git b590cf8). Default (untrimmed) arguments reproduce the Pass 29/30 tile byte-for-byte.
set -e
cd "$(dirname "$0")/.."
T=${TMP_TILE:-/tmp/p31tile}; mkdir -p $T/tiles
git show b590cf8:public/replica/v1/tiles/0_-1.glb > $T/tiles/0_-1.glb
git show b590cf8:public/replica/v1/manifest.json > $T/manifest.json
P31_NO_DENTILS=1 P31_NO_SILLBAND=1 P31_NO_MULLION=1 P31_NO_JAMBS=1 P31_NO_MIDPIL=1 P31_ZMIN=${P32_ZMIN:--1060} P29_WEST_X=545 \
  node tools/p29-lowtile-detail.mjs $T/tiles 0_-1 1 -935 1 1
cp $T/tiles/0_-1.glb public/replica/v1/tiles/0_-1.glb
cp $T/manifest.json public/replica/v1/manifest.json
