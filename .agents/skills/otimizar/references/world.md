# Visibility and streaming

Use paths relative to `src/app/services/` unless stated otherwise. Follow each call from the active world. Check existing guards and specs before proposing a patch. Use the verification steps even when the requested fix already exists.

## FG-01 — Finish rolling culling after movement

**Inspect** `city/batch-cull.ts`, especially `BatchCuller.tick`. Record which slot rebuilt, which margin it used and whether the view, scale, origin or shadow frustum changed.

**Do** give every slot a stationary update after the last moving or forced wide-margin frame. Account for the decrement on the first stationary frame. Preserve `SLOTS + 1` or equivalent coverage, the normal margin formula and immediate small-margin cuts from FG-05. Avoid continuous rebuilds when settled.

Culling does not remove a large surface that is in view but buried under another. Look for ground, water or terrain planes that Three draws early because of a low material id and that later draws cover completely. Give such a plane a late `renderOrder`, below the relief and the sky, so the depth test rejects it. Do not sort the whole scene front to back instead: that made roads slower, because it breaks the grouping by material.

**Verify** force a move, stop on each slot, then compare the final visible lists with a fresh full update. Test zoom and shadow-only casters. Check upload requests and submitted geometry after settling in `city/batch-cull.spec.ts`.

## FG-02 — Enforce the render pixel budget

**Inspect** `graphics.service.ts`, `graphics/render-scale.ts`, `QUALITY_PRESETS` in `src/app/models/constants.ts`, CSS canvas size and the actual drawing buffer. Trace startup, resize, DPR changes and quality switches.

**Do** compute the requested ratio using the existing preset multiplier and hardware cap. Keep the integrated Intel cap of 0.75 and its existing exceptions. Limit that ratio from above by the square root of the pixel budget divided by the CSS pixel count. Use 1920×1080 as the total pixel ceiling. Preserve aspect ratio. Never raise a smaller buffer or silently reduce the current image to gain FPS.

**Verify** check a Full HD DPR 1 viewport, high and fractional DPR, ultrawide and portrait. Compare both physical dimensions and their product. Check for CSS stretching, double scaling and unintended changes after switching presets. Continue with FG-03.

## FG-03 — Match post-processing to the physical buffer

**Inspect** `post-processing.service.ts` initialization, resize and per-style paths. Trace the actual renderer and composer pixel ratios, read and write targets, depth attachments, SMAA and bloom internals.

**Do** apply the ratio once. Let the composer size attached full-resolution passes, including SMAA and SSR if present. Never overwrite them with CSS dimensions. Preserve the intentional half-buffer input to bloom and its internal downsampling. Match the renderer's integer rounding and the pass's own target rounding.

**Verify** compare physical sizes after startup, odd dimensions, resize and style changes. Test `spec/post-processing.spec.ts` with a non-unit ratio. Inspect AA edges and ensure a resize does not allocate unchanged targets repeatedly.

## FG-04 — Bound each uninterrupted preparation step

**Inspect** `places/campos-town/town-stream.ts`, `places/sp070/sp070-stream.ts`, `places/sao-paulo/sao-paulo-stream.ts`, the SP-123 builders under `places/real-road/` and `city/street-pacer.ts`. Follow `city/streaming.ts` and legacy city builders only when active. The outer time check cannot interrupt a running generator.

**Do** time each `next()` before editing. Separate materialization, ground, tunnel carving, deck clearance, road surfaces, lots, medians, vegetation, conversion and mounting. Identify steps exceeding the 4 ms budget. Remove repeated work before placing internal yields in those steps. Propagate suspension through parent generators. Preserve deterministic order, caches, geometry, ownership and cancellation.

For São Paulo tunnels, consult the [terrain carving workflow](../../lugar-real/references/tunnel-streaming.md). Reuse signed distances within a source geometry, share midpoint results, keep precise intermediates and preserve surface roads. Publish buffers together. Check explicit destination scheduling separately from frame-driven streaming.

A time budget only works when each generator step is much shorter than it. Wrap every `update` that pumps a job and compare its real time with the budget, for traffic lanes and pursuit graphs as well as visible tiles. When a step is too long, cut the work first and add `yield` points second, or the job takes longer to be ready. A job that now obeys its budget is ready later than one that overran it: measure the time until it is ready in the game and raise the budget until it matches. The lane and pavement code in `places/campos-town/` is shared with the server, so hash the finished graph of both towns before and after. The hashes must match.

**Verify** compare longest step, total CPU work, destination latency and time spent waiting between yields. Check cancellation and resume, cold and warm tile entry, a fast drive, a teleport and a return trip. Compare geometry hashes and frozen frames. Reject a change that leaves the ground late or exposes partial tiles.

## FG-05 — Separate camera cuts from normal movement

**Inspect** drift calculation, origin shifts, view and shadow planes and forced updates in `city/batch-cull.ts`. Trace the destination of teleports, respawns and rebases.

**Do** rebuild immediately with the destination frustum and base margin on a true cut. Keep regular driving prediction unchanged. Restore the rolling margin when motion resumes. Preserve off-camera objects required by the shadow frustum. Avoid misclassifying a diagonal movement at the drift limit.

**Verify** compare visibility against a full rebuild at the destination. Cover stationary arrival, immediate acceleration, a threshold crossing, an origin change and camera switches. Track peak upload volume, late objects and FG-01 settling.

## FG-06 — Skip redundant world-matrix traversal

**Inspect** `graphics/chunk-view-cull.ts`, `graphics.service.ts` and tile mount sites. Profile `updateMatrixWorld` and `projectObject` separately. Invisible descendants may still receive matrix updates. Distinguish fixed tile roots from objects that move or become dynamic.

**Do** reuse the existing static mount and refresh paths. Allow updates on creation, actual transform changes, forced refresh and rebase. Preserve automatic updates for moving descendants, newly attached children and breakables. Never freeze the entire scene. Require a demonstrated traversal saving before retaining a new skip.

**Verify** compare world matrices with a full traversal after mounting, hiding, revealing, reparenting, breaking an object and rebasing. Test raycasts, occlusion, shadow casters, bounds and moving actors. Reject any stale matrix or lost hit.

## FG-07 — Split batch assembly safely

**Inspect** `city/chunk-mesh.ts` and the current place's assembly loops. Time collection, material grouping, geometry packing, instance writes, bounds and final upload separately. Check existing suspension points first.

**Do** split only blocking loops by bounded entry count or elapsed time. Keep work private until coherent. Commit a completed batch once. Track owned geometry, batches and temporary buffers separately from shared caches. Close the generator on cancellation and release only owned resources, exactly once.

**Verify** cancel before, during and after each new yield. Confirm no partial group is visible, another chunk still renders shared resources and a retry reproduces the same order, indices, normals, UVs, transforms and colors. Check cold construction time and the worst frame.

## FG-08 — Evaluate LOD from the actual isometric projection

**Inspect** `city/building-lod.ts`, `city/batch-cull.ts` and active `places/campos-town/lod-*`, house and forest selectors. Measure projected size with the active camera, zoom, projection matrix and physical buffer. Orthographic size does not shrink with camera depth.

**Do** identify unreachable levels, redundant selection work and synchronized switches. Reuse existing representations and perspective behavior. Preserve hysteresis, stable instance identity and outline continuity. Try a per-family change only if it preserves approved detail. Prefer removing redundant work to simplifying visible geometry.

**Verify** approach each threshold in both directions. Test stationary frames, small zoom oscillations, fast driving, wide zoom, rebasing and transitions across tiles. Compare silhouettes, texture detail, shadows and frame spikes. Reject visible swaps or lost pixels.
