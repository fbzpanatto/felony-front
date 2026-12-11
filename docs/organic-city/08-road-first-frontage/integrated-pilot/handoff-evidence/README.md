# District handoff evidence

The [fresh-session execution log](/home/fbzpanatto/Documents/Repositorios/second-brain/1-projects/felony-grid/architecture/blockchain-plan/15-execution-log.md#fresh-session-handoff) is the authority for approval and sequencing. The [district feasibility memo](../district-feasibility.md) is the exact coordinator proposal. The independent result below supersedes its one-way perimeter-edge suggestion. No district implementation was started.

- [Directed lane result](directed-lane-review.jsonl) and [review probe](directed-lane-review.ts) by `/root/district_strategy_review` exercise the actual lane and connector functions. The closed two-way perimeter has two isolated lane cycles. Making a perimeter edge one-way leaves broken connections. An internal one-way link between two T junctions reaches all 13 lanes. The probe enumerates logical allowed connectors and has no turning, surface, pedestrian or actor simulation.
- [Source vehicle bounds](vehicle-bounds.json) and [probe](vehicle-bounds.ts) use the game's collision-radius and wheelbase inputs from `CONFIG`, alongside existing profile widths. The idealized steering radii and straight margins are planning evidence. They leave actual vehicle sweeps, articulated parts, driving controls and junction clearance open.
- [Independent curb result](independent-curb-review.json) and [probe](independent-curb-review.ts) by `/root/integrated_feasibility_review` belong to the approved compatibility resolver and curb correction. They cover 224,560 points with zero height or projection failures. [Exact pure package](../source.sha256).
- [Legacy renderer capture](historical-legacy-renderer.jpg), [smoke composition](historical-legacy-renderer.ts), [positive inventory](historical-positive-inventory.json), [negative inventory](historical-negative-inventory.json) and [overlaps](historical-protected-overlaps.json) preserve the retired socket investigation. The smoke tests the existing runtime drawing path in an isolated browser composition. It does not mount Organic geometry. The inventories and lot-envelope comparisons are historical context, not new district inputs or production collision evidence.
- [City Lab successor capture](city-lab-successor-capture.json) records the fresh coordinator replay. Independent reviewer `/root/city_lab_retry` archived diagnostics for [unknown model](city-lab-rejected-source.log), [wrong bundle](city-lab-rejected-bundle.log) and [mixed pair](city-lab-rejected-cross-pair.log). These are deliberate negative checks. The existing preset and CLI are still the entry. [Compatibility evidence](../../../city-lab/compatibility/README.md).
- [Latest occupied provenance](occupied-final-provenance.json) records the current combined source replay. All 16 Intel PNGs and replay fields matched the archived parcel-finish run. Replacing the archived bundle SHA with the recorded successor bundle SHA reproduces the entire replay byte-for-byte. [Occupied controls](../../occupied-preview/parcel-finish/README.md).

The three small TypeScript probes were copied without edits from the review scratch locations. Their imports point at this workspace's absolute game path. They can be run with the same installed esbuild and Node dependencies. The artifact [source manifest](source.sha256) excludes this index and historical source manifests are unchanged.

```sh
evidence=docs/organic-city/08-road-first-frontage/integrated-pilot/handoff-evidence
sha256sum -c "$evidence/source.sha256"
repro=$(mktemp -d)
for probe in directed-lane-review vehicle-bounds independent-curb-review; do
  node_modules/.bin/esbuild "$evidence/$probe.ts" --bundle --platform=node --format=esm \
    --tsconfig=tsconfig.json --outfile="$repro/$probe.mjs"
  node "$repro/$probe.mjs" > "$repro/$probe.output"
done
cmp "$evidence/directed-lane-review.jsonl" "$repro/directed-lane-review.output"
cmp "$evidence/vehicle-bounds.json" "$repro/vehicle-bounds.output"
cmp "$evidence/independent-curb-review.json" "$repro/independent-curb-review.output"
```
