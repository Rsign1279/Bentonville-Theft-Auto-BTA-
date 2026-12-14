#!/bin/sh
# Builds the basisu encoder (Basis Universal, Apache-2.0) from source at the pinned tag
# into ~/.cache/basisu (or $1). Build tool only: it is never a dependency of the game.
# Needs git, cmake and a C++ compiler; no network access after the clone.
set -eu
TAG=v1_60
COMMIT=323239a6a5ffa57d6570cfc403be99156e33a8b0
DIR=${1:-$HOME/.cache/basisu}
mkdir -p "$DIR"
if [ ! -d "$DIR/src/.git" ]; then
  git clone --depth 1 --branch "$TAG" https://github.com/BinomialLLC/basis_universal "$DIR/src"
fi
test "$(git -C "$DIR/src" rev-parse HEAD)" = "$COMMIT" || { echo "basisu checkout is not $TAG ($COMMIT)" >&2; exit 1; }
cmake -S "$DIR/src" -B "$DIR/src/build" -DCMAKE_BUILD_TYPE=Release >/dev/null
cmake --build "$DIR/src/build" --target basisu -j "$(nproc 2>/dev/null || echo 2)" >/dev/null
echo "$DIR/src/bin/basisu"
