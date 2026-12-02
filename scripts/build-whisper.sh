#!/usr/bin/env bash
# Builds whisper-server from pinned whisper.cpp source into build/bin/whisper-server.
# From source rather than a downloaded binary, so what ships is what the tag says.
# Metal shaders are embedded and compiled at runtime, so Command Line Tools are enough.
set -euo pipefail

TAG="v1.9.6"
COMMIT="96ec4d9823e9d0211944172da35f9f29134af990"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/build/whisper.cpp"
OUT="$ROOT/build/bin"
PATCH="$ROOT/scripts/patches/whisper-server-token.patch"
STAMP="$OUT/.whisper-server.$COMMIT.$(shasum -a 256 "$PATCH" | cut -c1-16)"

if [[ -x "$OUT/whisper-server" && -f "$STAMP" ]]; then
  echo "[whisper] whisper-server $TAG is up to date"
  exit 0
fi

mkdir -p "$OUT"
if [[ ! -d "$SRC/.git" ]]; then
  git clone --quiet --depth 1 --branch "$TAG" https://github.com/ggml-org/whisper.cpp.git "$SRC"
fi
ACTUAL="$(git -C "$SRC" rev-parse HEAD)"
if [[ "$ACTUAL" != "$COMMIT" ]]; then
  echo "[whisper] expected $TAG at $COMMIT, got $ACTUAL; refusing to build" >&2
  exit 1
fi

# Start from exactly the pinned tree (only the out/ build folder may stay), then apply
# Lalia's one change to whisper.cpp: no CORS, and a per-launch token on every request.
git -C "$SRC" checkout --quiet -- .
git -C "$SRC" clean --quiet -fdx --exclude=out
git -C "$SRC" apply "$PATCH"

cmake -S "$SRC" -B "$SRC/out" \
  -DCMAKE_BUILD_TYPE=Release \
  -DCMAKE_OSX_DEPLOYMENT_TARGET=13.0 \
  -DBUILD_SHARED_LIBS=OFF \
  -DGGML_METAL=ON \
  -DGGML_METAL_EMBED_LIBRARY=ON \
  -DGGML_NATIVE=OFF \
  -DWHISPER_BUILD_SERVER=ON \
  -DWHISPER_BUILD_EXAMPLES=ON \
  -DWHISPER_BUILD_TESTS=OFF \
  -DWHISPER_SDL2=OFF \
  -DWHISPER_CURL=OFF >/dev/null
cmake --build "$SRC/out" --config Release --target whisper-server -j "$(sysctl -n hw.perflevel0.physicalcpu 2>/dev/null || echo 4)"

/bin/cp -f "$SRC/out/bin/whisper-server" "$OUT/whisper-server"
chmod 755 "$OUT/whisper-server"
/bin/rm -f "$OUT"/.whisper-server.*
touch "$STAMP"
echo "[whisper] built whisper-server $TAG"
