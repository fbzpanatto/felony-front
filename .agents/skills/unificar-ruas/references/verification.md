# Verification

Run from the frontend root. Select relevant checks for scoped work. For a full scan, compare the actual inventory with every probe's inputs, including circuits, rally, drift, open world and active previews. Add missing coverage or explicitly report the gap. Capture verbose output in separate logs and inspect exit codes and summaries.

## Surface probes

| Command | Evidence |
| --- | --- |
| `node tools/places/surfaces/check.cjs --self-test` | Independent oracle and negative controls |
| `node tools/places/surfaces/check.cjs --inventory` | Assets, routes, spans and finite procedural networks |
| `node tools/places/campos-town/check-world.cjs` | Terrain, roads, buildings and junction fixtures |
| `node tools/places/campos-town/check-world.cjs --scan-streets --edges` | Campos face centers, inset edges, missed hits and local steps |
| `node tools/places/surfaces/check.cjs --sweep` | Covered routes, endpoint pairs, structures and moving footprints |
| `node tools/street-river/deck-probe.cjs --preview` | Loaded procedural preview pavement and reload behavior |
| `PROBE_ALL=1 PROBE_WHERE=1 PROBE_SPANS=1 node tools/street-river/deck-probe.cjs deadbeefdeadbeefdeadbeefdeadbeef` | Historical CP01 seed for synthetic river diagnostics. Also check current shipped seed if different. |

São Paulo has its own probes, in `tools/places/sao-paulo`. Most take `SHARD=k/n` to run in parts.

| Command | Evidence |
| --- | --- |
| `scan-twist.cjs` | Step at every level change, and asphalt bent off its road's own height |
| `check-surface.cjs` | Wheel support across every lane of every level |
| `check-falls.cjs` | Edges where a car leaves the asphalt and nothing stops it before a drop |
| `check-walls.cjs` | Walls that push a car driving in the centre of a lane |
| `check-roads.cjs` | Every tile builds, with the total and the worst build time |

Use strict results for acceptance. The surface probe's `--baseline` suppresses failure status. Keep synthetic extensions separate from loaded pavement. Record eligible, tested, skipped and failed IDs, reasons, seed, bounds, worst coordinates and reproducible commands. Identify any shared assumptions between the oracle and runtime sampler.

Compare both edges, intersections, sharp bends, stacked decks and sector seams. Sweep uphill, downhill and sideways at 30, 60 and 100 km/h where applicable. Include load, eviction, reload and origin shifts. Measure residual height, grade change, vertical second difference and missing or wrong contacts separately. Revisit worst points in actual driving. A geometric derivative alone cannot establish perceived motion. Use the project's thresholds and require correct contact on loaded drivable fixtures.

- **Ask for heights as the mesh does**, with `near`. A probe without it reports steps that the game does not draw.
- **No single number proves a better road.** One rule removed every step at level changes and folded the avenues. The next removed the folds and opened edges. Read steps, bent asphalt, open edges and pictures together. Compare them place by place with the build before the change.
- **Time the build** with `check-roads.cjs` before and after any change to a height lookup.

## Prove that other maps did not move

Campos, São Paulo, the drift tracks, the rally and the circuit share the road files. Run `node tools/places/same-geometry.cjs OTHER_TREE`, then again with `campos` at the end. It builds the meshes and walls from this tree, builds them again with the files of `OTHER_TREE` on top, and compares the bytes. `OTHER_TREE` may hold only the changed files. Run it once more with a change that must show. A colour used only on sidewalks changed no track, because the tracks have no sidewalks, and "same" proved nothing.

## Performance and visual checks

Read the CP01 controls and latest handoff in the plan. Match device, renderer, resolution, quality, traffic, seed, camera, route and workload. Separate paused rendering, live driving and CPU sampling. Compare repeated cold and warm runs, query cost, build slices, frame p95/p99 and spikes, draw calls, triangles and memory after repeated unloading. Inspect extra subdivision and effects enabled versus disabled. Rebaseline if conditions changed and disclose limits.

Follow [OTIMIZAR measurement guidance](../../otimizar/references/validation.md) for GPU identification and [FG-17 and FG-18](../../otimizar/references/rendering.md) for depth and junctions. Verify hardware separately from SwiftShader. Record unavailable devices and missing manual checks.

## Integration and acceptance

Check current package scripts and generated worker destinations first. Preserve local artifacts. Compare matching client and backend versions, street payloads, replay inputs, scores, times and rejection cases. Investigate changed recordings before replacing any fixture. Keep authorities and thresholds intact.

Run focused specs during changes. For final acceptance run `npm run build`, `npm test -- --watch=false --browsers=ChromeHeadless`, `npm run test:street-contract`, `npm run test:drift`, `npm run test:street-release` and backend `npm test` from the sibling backend for the last command. Distinguish failed assertions, environment limitations and tests never run. Keep pending checks open.
