#!/usr/bin/env bash
set -uo pipefail
cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.."

checks=(
  'node tools/street-authority/test-contract.cjs'
  'node --test tools/street-police/check-network.test.cjs'
  'node tools/street-police/campos.cjs --release --world'
  'node tools/places/campos-town/check-world.cjs'
  'node tools/places/surfaces/check.cjs'
  'node tools/street-police/campos.cjs --release'
)

logs=$(mktemp -d)
pids=()
trap 'kill "${pids[@]}" 2>/dev/null; rm -rf -- "$logs"' EXIT
trap 'exit 130' INT TERM

for i in "${!checks[@]}"; do
  ${checks[i]} > "$logs/$i" 2>&1 &
  pids+=($!)
done

failed=0
for i in "${!checks[@]}"; do
  wait "${pids[i]}"
  code=$?
  printf '\n> %s\n' "${checks[i]}"
  cat "$logs/$i"
  ((code == 0)) || { failed=1; printf 'FALHOU (%d): %s\n' "$code" "${checks[i]}" >&2; }
done
exit "$failed"
