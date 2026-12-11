# Stage 0 validation and proposed acceptance

Branch `pilot`, HEAD `9984c39e4c4c67117b6029422680622ae030c7f5`, with existing local changes. The adjacent backend is `feat/escape-takedown` at `f73cb2ed7a70b6aa39824529f5560818902c7804`, also dirty. Node v22.23.4, installed Angular 18.2.14 and Three.js 0.185.1. This package documents legacy behavior. No change to the product or backend belongs to the audit.

## Source identity

The plan lives outside Git at `/home/fbzpanatto/Documents/Repositorios/second-brain/1-projects/felony-grid/architecture/blockchain-plan`. Its initial ledger had no approval. No v4 acceptance was found in the game worktree, branch names or matching commit messages. No original `chunk-slicing-experiment.md` surfaced in the searched game, project notes or adjacent pilot tree. Other pedestrian and audio plans have unrelated gates.

The game diff changed during discovery. HEAD alone cannot identify these results. The compressed SHA-256 manifests cover the listed files from the game source, three tsconfigs, Angular/Karma config, npm manifests and existing tracked/non-ignored performance and police sim tools, and the adjacent backend source, tests and npm manifests. They identify file contents, not a backup, the entire public asset tree or installed dependencies. From each respective repository, verify the corresponding manifest with `gzip -dc ABSOLUTE_MANIFEST_PATH | sha256sum --quiet --check`. A later check detected changes to Cardex, collectible models and semi liveries, including deletion of sticker-art.ts. The adjacent backend manifest still verified at that check. The source manifest and the browser bundle have separate capture boundaries. Also check for newly added inputs. Re-pin sources and client bundles before promoting any stage.

## Existing test results

Run each `tools/perf/test-*-cells.cjs` with Node. Suffixes and observations are listed below. A stale test or defective test harness cannot establish a gameplay defect. Failures were present before any city changes.

| Fixture | Result on the observed working tree |
|---|---|
| road | Six passed; external k9 kit comparison skipped; golden fingerprint 52788329 available. |
| grid-nav / wrongway | Eight / three passed. These characterize the existing map and lane convention. |
| collide | Five of ten failed, including the axis-normal expectation and road membership. Triage courtyard/driveway and rounded collision behavior against the actual player path. |
| lights / markers | Failed before gameplay assertions with `Invalid URL` / `spawn block not found in game-loop.service.ts`. |
| ped / police | Two of five / three of four failed. Missing mock methods include `resetSeat`, `seatNear`, and `chooseDir`. |
| traffic | Five of eighteen failed. Several anchors look for logic in traffic.service.ts that is now in helpers. Other cases exercise conflict claims and red-light waiting. |
| test-route-field.cjs | Three failures, F1 (1280 vs 1120), F2 (dead route) and F5 (two slices). Reused fields may intentionally offer a nearby goal while rebuilding. Inspect actual pursuit before changing route search. |
| police-sim S8 / T5 | `npm run sim:police -- --scenario S8 --seed 1` produced 3,000 simulated frames, 14 route nodes and seven turns. Six wall events and 23 wrong-arm events are baseline counters, not a zero-error acceptance. T5 with the same arguments stopped at `this.input is not a function` in the simulator's collision wiring. It does not prove blocked-route recovery. |

An isolated, in-memory [T5 fixture diagnostic](blocked-route-diagnostic.cjs) supplies the missing neutral input and forwards the simulator’s missing witness query to its real police perception instance. From the game root run `node docs/organic-city/blocked-route-diagnostic.cjs --scenario T5 --seed 1`. With the existing scripted player, two stopped obstacles were placed across 2,400 ticks. The fixture counted 5.80 seconds blocked while yielding, 12 contacts, one wrong-arm event and zero wall events. This records behavior under the repaired fixture only. Check actual blocked-lane pursuit and recovery in the integrated game. [Simulation output](blocked-route-diagnostic.log)

Executed all 672 specs via `npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots` on host Chrome Headless 158 after the sandbox rejected Karma's local bind. 654 passed, 18 failed. The unit build preceded later working-tree drift. [Karma failure details](karma-failures.log) preserve failing assertions and locations. Existing failures require triage before using this suite as a parity gate.

The supplementary [legacy trace](legacy-trace.ts) calls the production signal, lane, successor, collision and service-location functions. It samples a junction for 60 simulated seconds at 20 Hz under alternating demand. It captures movements and successor nodes, each signal transition, red/all-red holding decisions, four collision probes and two service destinations. It tests logical observations; actual vehicles, rendered lights, mission completion and police recovery require their own integrated traces. From the game root:

```sh
node_modules/.bin/esbuild docs/organic-city/legacy-trace.ts --bundle --platform=node --format=esm --outfile=/tmp/fg-organic-trace.mjs
node /tmp/fg-organic-trace.mjs > /tmp/fg-organic-trace.json
cmp docs/organic-city/legacy-trace.json /tmp/fg-organic-trace.json
```

## Visual references and available renderer

The coordinator inspected reference images 01–13. In 01 and 03, paired crosswalk stripes, lane paint, signal poles and an angled overhead camera keep the intersection readable alongside the HUD. Image 02 uses a rotated street map with the vehicle arrow and separate POI icons. Image 13 marks gray darkening along a pole and cantilever. The exact location, camera, run and pipeline state are unavailable from the pixels. Record a reference match only when these controls can be reproduced.

The captured intersection and drive show the same angled camera, zebra crossings, visible signal heads, façades, vehicles and HUD instruments as 01/03. The circular minimap retains the heading and service icons shown in 02. The expanded map shows radial destination markers; its presence does not prove a legal route to each destination. Scene position, camera zoom, framing, dynamic traffic and the performance overlay differ from the supplied examples. These are qualitative comparisons.

Images 04–09 show asymmetric riverbank routes, grade separation, varying frontage and junction angles. Preserve connectivity and levels when clipping these shapes. Image 10 illustrates profiles; the actual `CONFIG.ROAD_W` is 27.6 m before sidewalks, already wider than the illustrative 16–22 m total arterial corridor. Preserve the measured geometry in parity. Image 11 shows roads and a river crossing dashed cells, so activation must work when the owner cell is outside the view. Image 12 shows the same bend at different reuse levels. Component matches alone say nothing about exact whole-chunk identity. These local references must stay out of game assets.

`graphics/scene-rig.ts:15` constructs WebGLRenderer. WebGPU needs a separately scoped feasibility decision. `graphics.service.ts:333` calls `PostProcessingService.render`. Depending on actual settings it renders directly or through scene, optional SSR, bloom, speed blur, output, grade and SMAA passes (`post-processing.service.ts:153,199,242,284`). The sun uses PCF soft shadows, controlled invalidation, bias and normal bias (`scene-rig.ts:19,49`, `graphics/shadow-cache.ts:28`). Signal heads also own additive sprites, and threat-indicator HUD elements have CSS drop shadows. The game canvas rule sets layout. No active SSAO pass was identified here. None of these observations isolates the gray pole artifact. Compare identical raw canvas and compositor crops, baseline between toggles, caster vs receiver, camera/sun movement and actual executed passes before assigning a cause.

## Proposed pilot and budgets, pending independent agreement

- Keep the existing build as the default. Select an isolated run configuration at new-game entry, retain legacy mode for rollback at the next run. During a run, a package miss must produce the same pinned recipe. Never replace the active world with legacy geometry.
- Use a non-economic fixture origin (0,0). Proposed future 128-bit debug seed `00000000000000000000000046474734`; a versioned generator, hash, road schema and immutable manifest digest must be supplied by the implemented descriptor. No A1 world exists yet. Geography, POIs and authoritative server validations must share the same contracts before organic gameplay activation. The server remains authoritative for durable player data and run-linked outcomes. Keep guest play ephemeral.
- Validate the old road profile, signal timings, service targets, left-hand lane centers and coordinates with the same legacy traces. A controlled deterministic input replay must also compare actual collision, recovery, signals, turn execution, spawns, restart and progression. Test travel across negative/positive cell seams and revisit after eviction. Require exact logical IDs/connectivity, no missing colliders and no stale jobs. Numeric rendering tolerances need calibration on both realizations before package work.
- Pre-register identical A1/B and B/C runs. Suggested starting protocol: five paired trials with balanced order as closely as possible, fixed browser/GPU, resolution/DPR, camera, time, seed, actors and replay. Include 30 s warm-up, 60 s stationary and a fixed high-speed out-and-back route. Label cold HTTP, warm HTTP and already-resident separately. Attribute entry frames from first request through two frames after readiness; keep all missed deadlines and waits. Report absolute p50/p95/p99, worst frame, count over 50 ms, spread by trial, and entry vs steady state separately. Also log pool/heap/resources, bytes and CPU/GPU/proxy semantics. Measure resident-memory plateau on repeated routes and a sparse 125×125-cell traverse.
- Proposed decision rule: first measure A1/A1 paired noise with the same input and browser. Require both entry p95 and p99 improvements beyond that measured repeatability band across the paired trials. Reject newly missed readiness deadlines, changed quality/workload or a stationary/startup regression beyond the paired noise band. Freeze numeric time, memory and transfer budgets against measured A1 before looking at B. If variability, compatibility or GPU support prevents a decision, leave packaging disabled. Historical 0.83 ms city / 13.75 ms rendering figures come from module 02; neither is an independently measured GPU duration.
