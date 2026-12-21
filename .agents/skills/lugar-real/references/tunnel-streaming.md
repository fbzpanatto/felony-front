# FG-04 terrain streaming at São Paulo tunnels

Use this procedure when building terrain near a tunnel or under a deck stalls the browser. The goal is to remove repeated work while preserving every triangle, attribute and visible pixel. For another town or highway, profile its own tile builder first.

## Find the blocking step

In `src/app/services/places/sao-paulo/sao-paulo-stream.ts`, `SaoPauloStream.pump` can check its time budget only after the generator returns control. Time individual `next()` calls inside `prepare` and normal driving separately. Isolate terrain carving, buffer conversion and deck clearance. Count calls to `TownPack.clearance` during carving alone.

## Preserve the mesh while reducing work

- In `tunnel-cuttings.ts`, `carveTerrain` caches signed distances by original vertex index for one build. Compute each new midpoint distance once and pass it to the child triangles. A vertex index has meaning only within its source geometry.
- Keep the signed distance for subdivision. At a leaf, only the sign matters. Keep the triangle immediately if its centroid is outside the cut. Otherwise check ground street coverage so roads above the tunnel stay intact.
- `CutBuffer` stores intermediate values in fixed-size Float64 pages. This avoids large array growth and preserves midpoint precision. Copy pages into the final typed arrays in slices. Preserve winding, attribute order, item sizes, normalization and UVs. Follow Three.js index selection, including the reserved 16-bit restart index.
- Use the existing `pacer` from `services/city/street-pacer.ts` during input copies, subdivision, output copies and the vertex scan in `deck-ground.ts`. Delegate with `yield*` in the tile builder. Publish the new attributes and index together, then mount the group only after the build finishes. Cancelling a split must leave the source buffers intact.

## Check the cost of yielding

During explicit destination preparation, repeated zero-delay timers can add substantial waiting between short slices. `SaoPauloStream.prepare` uses `scheduler.yield()` when available and falls back to a timer. Test fallback latency separately. Normal driving uses the frame budget in `update`.

On the GTX 1650, splitting the work with timers alone increased the measured cold teleport from 9.69 s to 22.25 s. The scheduler experiment brought it down to 5.27 s. A shorter individual step can still delay the destination.

## Validate a candidate

1. Compare isolated builds with the same place pack, route, camera, time of day, style, preset and drawing buffer. Record the unmasked WebGL renderer and actual buffer dimensions. Exclude timing runs that overlap other builds, vehicle previews or browser benchmarks.
2. Use `?perf` and `perf.reset()` before each sample. Measure CPU work, longest step, destination readiness and steady FPS with p95 and p99 frame times separately. Record mounted tiles, pending jobs, draw calls and triangles. Repeat small differences in alternating order. Drive through the portal at speed to check for late terrain.
3. Compare index and attribute bytes after deck clearance, including tiles with no cuts. For pixel checks, freeze the same isometric scene, render twice to verify stability, swap only the terrain geometries and compare every RGBA pixel with `readPixels`. Perform readback outside timed frames.
4. Run the focused `tunnel-cuttings.spec.ts` tests, `node tools/places/sao-paulo/check-cuttings.cjs` and `npm run verify`. Check cancellation, street cover, page boundaries, wide indices and resumed deck scans. Keep side walls clear of ground streets.

## Measured example from 2026-12-20

The MASP test used a 1920×1080 viewport, medium anime style and an isometric camera near world coordinates (−4800.535, 3377.627). The Intel UHD buffer was 1440×810 and the GTX 1650 buffer was 1632×918. These are historical observations from the development build.

- Across seven tiles, clearance calls fell from 7,830,834 to 1,809,638. The final geometry hashes matched on all seven.
- On Intel UHD, carving tiles (−9, 12) and (−9, 13) took 1.88 s combined versus 5.51 s originally. The longest step across the entire destination preparation fell from 3,121.7 ms to 45.0 ms. Cold teleport time fell from 9.26 s to 4.64 s.
- The frozen MASP frame had zero changed pixels on each GPU. This covers the sampled view only. Other Chrome activity affected the paired FPS runs. The evidence supports less CPU work and shorter stalls. A sustained FPS gain remains unproven.
