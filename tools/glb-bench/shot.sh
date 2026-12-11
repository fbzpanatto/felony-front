#!/usr/bin/env bash
# GLB car bench through the game's rig path. Usage: tools/glb-bench/shot.sh <name> [query, e.g. "type=esprit&view=sheet"]
set -euo pipefail
ROOT=$(cd "$(dirname "$0")/../.." && pwd)
OUT="$ROOT/tools/glb-bench/out"
mkdir -p "$OUT"
"$ROOT/node_modules/.bin/esbuild" "$ROOT/tools/glb-bench/bench.ts" --bundle --format=iife --log-level=error --outfile="$OUT/bench.js"
printf '<base href="/public/"><body style="margin:0"><script src="/tools/glb-bench/out/bench.js"></script>' > "$OUT/bench.html"
PORT=${PORT:-8767}
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$ROOT" >/dev/null 2>&1 &
SERVER=$!
trap 'kill $SERVER' EXIT
sleep 1
QUERY=${2:-view=sheet}
W=$(sed -n 's/.*\(^\|&\)w=\([0-9]*\).*/\2/p' <<<"$QUERY"); W=${W:-1800}
H=$(sed -n 's/.*\(^\|&\)h=\([0-9]*\).*/\2/p' <<<"$QUERY"); H=${H:-1200}
"${CHROME_BIN:-google-chrome}" --headless=new --no-sandbox --use-gl=angle --use-angle=swiftshader --enable-unsafe-swiftshader \
  --window-size="$W,$H" --virtual-time-budget=90000 --screenshot="$OUT/$1.png" \
  "http://127.0.0.1:$PORT/tools/glb-bench/out/bench.html?$QUERY" >/dev/null 2>&1
echo "$OUT/$1.png"
