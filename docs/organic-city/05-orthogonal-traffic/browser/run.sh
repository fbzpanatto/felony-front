#!/usr/bin/env bash
set -eu
fg_browser_build=$1
shift
fg_http_port=${FG_HTTP_PORT:-4317}
fg_cdp_port=${FG_CDP_PORT:-9517}
fg_trial_dir=$(mktemp -d /tmp/fg-05-intel.XXXXXX)
python3 -m http.server "$fg_http_port" --bind 127.0.0.1 --directory "$fg_browser_build" >"$fg_trial_dir/server.log" 2>&1 &
fg_http_pid=$!
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json google-chrome --headless=new --enable-gpu --use-angle=vulkan --ignore-gpu-blocklist --no-first-run --no-default-browser-check --disable-background-networking --window-size=1440,900 --user-data-dir="$fg_trial_dir/chrome" --remote-debugging-address=127.0.0.1 --remote-debugging-port="$fg_cdp_port" about:blank >"$fg_trial_dir/chrome.log" 2>&1 &
fg_chrome_pid=$!
trap 'kill "$fg_chrome_pid" "$fg_http_pid" 2>/dev/null || true' EXIT
for fg_attempt in $(seq 1 25); do
  if curl -fsS "http://127.0.0.1:$fg_cdp_port/json/list" > /dev/null 2>&1; then break; fi
  sleep 1
done
printf '%s\n' "$fg_trial_dir"
if FG_SITE="http://127.0.0.1:$fg_http_port/" FG_DEBUG="http://127.0.0.1:$fg_cdp_port" node "$(dirname "${BASH_SOURCE[0]}")/replay.mjs" "$fg_trial_dir/replay" "$@" >"$fg_trial_dir/replay.log" 2>&1; then
  tail -n 16 "$fg_trial_dir/replay.log"
else
  tail -n 26 "$fg_trial_dir/replay.log"
  exit 1
fi
