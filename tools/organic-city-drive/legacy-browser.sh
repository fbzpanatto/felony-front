#!/usr/bin/env bash
set -euo pipefail

before=$(realpath "${1:?before Angular build browser directory required}")
after=$(realpath "${2:?after Angular build browser directory required}")
output=$(realpath -m "${3:?output directory required}")
root=$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)
before_port=${FG_LEGACY_BEFORE_PORT:-4327}
after_port=${FG_LEGACY_AFTER_PORT:-4328}
debug_port=${FG_LEGACY_DEBUG_PORT:-9527}
angle=${FG_WEBGL_ANGLE:-swiftshader}
profile=$(mktemp -d /tmp/fg-legacy-drive.XXXXXX)
mkdir -p "$output"
pids=()
trap 'kill "${pids[@]}" 2>/dev/null || true' EXIT

python3 -m http.server "$before_port" --bind 127.0.0.1 --directory "$before" >"$output/before-server.log" 2>&1 &
pids+=("$!")
python3 -m http.server "$after_port" --bind 127.0.0.1 --directory "$after" >"$output/after-server.log" 2>&1 &
pids+=("$!")
extra=()
if [[ "$angle" == swiftshader ]]; then extra+=(--enable-unsafe-swiftshader); fi
"${CHROME_BIN:-google-chrome}" --headless=new --enable-gpu --use-angle="$angle" --ignore-gpu-blocklist --disable-background-networking \
  --no-first-run --no-default-browser-check --window-size=1440,900 --user-data-dir="$profile" \
  --remote-debugging-address=127.0.0.1 --remote-debugging-port="$debug_port" "${extra[@]}" about:blank >"$output/chrome.log" 2>&1 &
pids+=("$!")
export FG_DEBUG="http://127.0.0.1:$debug_port"
for ((attempt=0; attempt<30; attempt++)); do
  if curl -fsS "$FG_DEBUG/json/list" >/dev/null 2>&1; then break; fi
  sleep 1
done

before_url="http://127.0.0.1:$before_port/"
after_url="http://127.0.0.1:$after_port/"
node "$root/tools/organic-city-drive/legacy-control.mjs" "$before_url" "$after_url" "$output/matched-player.json"
FG_SITE="$after_url" node "$root/docs/organic-city/05-orthogonal-traffic/browser/replay.mjs" "$output/orthogonal"
