# Measurement and acceptance

## Freeze a fair comparison

- Record the revision, relevant working changes, untracked dependencies and build configuration. Make A from the actual working tree and B from the same snapshot plus one candidate. Check file and hunk differences before attributing a result. Test a combined patch separately. Never replace concurrent edits with an older copy.
- Check for other chats editing the same paths, live reloads, deploys, builds, Karma, Chrome, Puppeteer and GPU work. Coordinate when authorized. Use separate output directories, ports and fresh browser profiles. Separate ports prevent file conflicts but still share CPU and GPU. Avoid overlapping timing runs. Never stop another session without permission. Record any overlapping interval and repeat affected runs when free.
- Confirm the same map pack, route, seed, camera, style, time, weather if applicable, traffic, quality, DPR, CSS size, physical buffer, browser flags, refresh rate and power mode. Prevent auto-quality drift in the harness: a fresh browser profile starts in automatic quality (`services/game/auto-quality.ts`), so fix the level with `window.__nh.setQualityLevel('low' | 'medium' | 'high')` before sampling. Include the build mode. Never compare a development build against production.
- Compare one focused reproduction and one repeatable drive. Separate cold start, cold teleport, warm driving, fixed-camera scenes and isolated CPU tests. Keep cache state, warm-up and sampled frame counts comparable. Run A/B/B/A and reverse the order when small differences, warm-up or p99 outliers could change the verdict. Keep raw per-run samples outside the repository.

## Verify the GPU and the probe

Use `?perf` and verify `window.perf.enabled`. Check `src/app/models/perf-probe.ts`, `src/app/services/graphics/graphics-telemetry.ts` and the README performance section for the current hooks. Inspect any launcher for hardcoded software rendering, viewport overrides or a legacy world. Confirm actual scene startup before measuring.

- Record the unmasked WebGL renderer via `WEBGL_debug_renderer_info` and `UNMASKED_RENDERER_WEBGL` where available, plus the backend and browser version. A generic renderer string or a launch flag alone cannot identify the GPU.
- On the Linux laptop, try ANGLE GL with `__NV_PRIME_RENDER_OFFLOAD=1 __GLX_VENDOR_LIBRARY_NAME=nvidia` for the GTX. For Intel, try ANGLE Vulkan with the installed Intel Mesa ICD selected via `VK_DRIVER_FILES`. Check the installed driver path first. Launch separately and verify both strings.
- If only SwiftShader is available, report triangles, draw calls and buffer dimensions for that run. Separate functional test results. Leave hardware timings unverified. Never extrapolate from one GPU to another.
- Call `perf.reset()` immediately before each sample. Inspect `perf.report()` and capture `perf.dump()` where available. Verify the probe's sampling scope. Use raw frame intervals when the requested percentiles are absent. Keep screenshots, readback, logging and shader inspection outside timed frames.

## Exercise the target scenes

Discover active modes and routes before testing. Use these examples as a starting point and resolve landmarks from the active map. Verify the actual player position, supporting road and loaded tiles after every jump.

| Place or mode | Reproduction |
| --- | --- |
| Campos do Jordão | Dense center, avenues, forest edge, houses and bridges. Check Rua João Rodrigues da Silva and Avenida José de Oliveira Damas. |
| Serra, SP-123 | Grade changes, forest, hairpins, retaining walls, summit and tile boundaries. Drive both ways. |
| SP-070 and connected highways | Toll plaza, exits, medians, overpasses and high-speed tile transitions. Verify that road support and visible pavement arrive together. |
| São Paulo | Keep a stable dense-block control near MASP. Discover newly playable districts and boundary tiles in the active pack and `places/sao-paulo/sao-paulo-stream.ts`. Drive from an established area into the new area and back. Check portals, tunnels, stacked roads and viaducts above and below each crossing. |
| Race circuits | Start at `challenges/circuit/circuit.service.ts` and the loaded circuit pack. At Interlagos, test the start grid, pits, stands, long straights, kerbs, bridges and the finish-line crossing. Compare the first lap, repeated laps, tyre trails, spray when active, restart and exit. Inspect shadows, culling, markings and material warmup. |
| Drift | Follow `challenges/challenge.service.ts` and `challenges/mountain/mountain-tracks.ts`. Discover available directions and tracks, including SP-123, Mount Haruna and Serra do Rio do Rastro where enabled. Reproduce the first slide, sustained sliding, hairpins, marks, smoke if active, ghost playback and retries. Check the HUD, camera transitions and horizon. |
| Rally | Identify rally entries from the registry. Where Fafe is active, check gravel effects, wind, spectators, jumps, landing and repeated restarts. Separate shared mountain rendering from rally-specific work. |
| New modes and places | Trace the active loader and frame handler. Select cold entry, a representative busy scene, the mode's distinctive effect, a boundary or transition, repeated use and exit. Record unsupported scenarios as gaps. |

Paths in this table are relative to `src/app/services/`. Enter each mode through its normal flow. A free-roam teleport to the same coordinates skips challenge setup. Check loading, preview, first controllable frame, sustained play, restart and return to free roam. Compare live scene roots, GPU resources, program variants and pending jobs after warm retries. Verify that the camera, sky, fog, lights, shadows, post effects and hidden actors are restored. Preserve intentional shared caches. Avoid changing scoring, physics or submitting records to reproduce a scene.

Where supported, include slow pans, stop and resume, maximum normal speed, a large teleport or respawn, a floating-origin transition and a return trip. Check day and night. Add dawn or dusk for effects, headlights and shadow changes. Verify gameplay with moving actors before generalizing a paused camera test.

## Collect comparable evidence

- Compute average FPS as total sampled frames divided by sampled seconds. Report frame p95 and p99 in milliseconds from actual frame intervals. State the aggregation method and sample size. Keep worst stalls and cold readiness separate. Small samples make tail estimates unstable.
- Capture `gfx.cull`, `gfx.draw`, `gfx.batchUpload`, `city.prepararChunk`, `city.buildChunk`, `city.disposeChunk`, `shadow.static` and `shadow.dynamic` where active. Map equivalent place-specific spans to their actual names. Missing instrumentation means unknown. Never substitute zero.
- To rank what weighs on the card, wrap `renderer.renderBufferDirect` in a test script and give each draw its own timer query, grouped by material and mesh name. It names the culprit in one run, where hiding groups one by one drowns in noise.
- Look for work that never reaches the screen: a shader layer another layer paints over (the old clouds under the anime sky), instances behind the camera, and layout reads such as `clientWidth` in the frame loop, which force the browser to lay the page out again.
- Include longest individual generator step, time to usable destination, pending jobs, mounted tiles, updates, allocated bytes and upload ranges as relevant. Distinguish requested uploads from submitted bytes, candidates from drawn geometry and CPU spans from GPU time. Check `renderer.info` reset boundaries across scene, shadow and post passes. Use nonblocking GPU timers only when supported and discard disjoint results.
- Try a candidate at run time first: toggle it on a paused page, draw, read the pixels, restore it and read them again. The restored frame must match the first one. Draw several frames before the first reading, because the mirrors of key 5 refresh in turns. One page then covers many places, hours, styles, qualities and tracks without a new build.
- For pure optimizations, freeze the same camera, scene, selected LODs, simulation, sky, animation and grain seed. Check repeated A/A frames for determinism. Compare same-GPU final RGBA buffers byte for byte outside timed frames. Report changed pixel count, maximum delta, dimensions and views. Compare attribute and index hashes when geometry must stay identical. Visual inspection alone cannot establish exact equality.
- For intentional defect fixes, document the expected changed area and compare unaffected regions. Inspect consecutive frames for popping, edge flicker and motion artifacts. Include screenshots of the same location and hour. Name residual artifacts. Never claim that sampled images establish equality everywhere.

## Decide and report

For a read-only audit, use the [audit report format](audit.md#ranked-report) and stop before implementation. Apply the following steps only to an authorized implementation.

1. Add focused regression tests for the failing transition and ownership or cancellation paths. Use the repository's [test and verification commands](../../../../AGENTS.md), including focused Jasmine/Karma specs, the verification build and applicable place checks. Run against the integrated source or a matched isolated copy. Identify unrelated failures by repeating on the baseline with the same seed.
2. Accept verified redundant-work savings even when capped FPS barely moves, provided visual output and latency are protected. Do not accept a repeatable loss of FPS, higher p99, later visible tiles or visual degradation on either GPU. Apply any stricter user gate. Honor explicit exceptions only for the item approved.
3. When results conflict, repeat in reverse order. Separate proven savings from uncertain timings. Leave an unverified candidate isolated if the request requires proven neutrality. If rejected, remove only your own change and preserve independent work. Report what got worse. An unavailable GPU or overlapping load leaves that comparison inconclusive.
4. List files per FG, tests, before/after results per GPU, retained and discarded candidates, reasons, regressions and limits. Label results **MEASURED** or **INFERRED**. Mark untested cases explicitly. Use the smallest useful table and keep verbose logs out of chat.

## Original owner playtest questions

Keep settled decisions unless the user changes them. Ask only questions that still require the owner's eye or preference.

1. Intel resolution at low FPS is settled. Keep the integrated cap and current quality multipliers.
2. Ultrawide sizing is settled. Limit total pixel count and preserve aspect ratio.
3. Do shadows shimmer during slow driving beside tall buildings or across slopes and bridges?
4. Do distant crowns keep their volume and outlines at the widest zoom?
5. Does daylight bloom still read correctly on cars and shop windows?
6. Which roundabout, lane or island shows flicker, gaps or overlaps, and from which direction?
7. At a rebase, does the entire scene jump, only shadows, or individual objects?
