# Image and scene

Use paths relative to `src/app/services/`. Confirm that each code path runs in the target scene and style. A historical finding can already be fixed. In that case verify the existing behavior and leave it intact.

## FG-09 — Remove redundant bloom and post-processing work

**Inspect** `post-processing.service.ts` and `graphics/post-shaders.ts`. Trace enabled passes per style, including bypasses, intermediate formats, bloom extraction, blur levels, compositing, anime shading, speed blur, output, grading and anti-aliasing. Measure actual target dimensions and GPU cost separately from CPU submission.

**Do** preserve HDR highlights, NaN and infinity guards before bloom, and the anime material and distance tags in alpha. Add bloom to RGB only where required. Preserve sun transitions, glow intensity and effect order. Check which path performs tone mapping and output conversion. Apply each exactly once. Keep disabled effects dormant. Never switch off daylight bloom just because it looks subtle.

**Verify** compare bright paint, glass, storefronts, tunnel exits, headlights, night signs, grain and silhouettes. Test black frames, invalid inputs, resize and style changes. Keep SMAA at the scene buffer size for the approved 1080p setup. Renderer MSAA does not resolve an offscreen composer target. Treat composer MSAA and FXAA as isolated comparisons only. Do not stack methods or sacrifice edge detail.

## FG-10 — Preserve static work across floating-origin shifts

**Inspect** `graphics/render-origin.ts`, `graphics.service.ts`, `graphics/chunk-view-cull.ts` and `graphics/shadow-cache.ts`. Time each invalidation. Separate a coordinate-only rebase from real camera motion, a teleport and a changed tile.

**Do** translate valid cached bounds by the actual origin delta when mathematically equivalent. Refresh changed roots and dependent world matrices, light targets, instance bounds, culling planes and shadow projections together. Keep gameplay positions in world space. Never apply the offset twice or retain a cache whose inputs changed.

**Verify** cross a boundary in both directions, return to the same landmark and force a long jump. Compare screen positions, occlusion, ray hits, shadow placement, selected objects and uploads against a full rebuild. Identify which layer jumps.

## FG-11 — Stabilize shadows and diagnose bridge projections

**Inspect** `graphics/scene-rig.ts` (`SunShadowFollow`), `graphics/shadow-cache.ts`, `graphics/sun-trial.ts` and `places/real-road/road-border.ts`. Trace the actual sun direction, receiver height, map resolution, frustum, bias, normal bias, cache invalidations and caster lists. Separate motion with a fixed sun from deliberate time-of-day rotation.

**Do** project a fixed landmark through the shadow matrix. When the camera moves under fixed light, keep XY movement aligned to whole shadow texels. Account for height changes and rebase. Keep the phase correction separate from the coverage decision so it cannot trigger redundant static updates. Preserve the existing sun direction, frustum hold, dynamic player shadows, traffic proxies and static canopy pass.

For a detached strip on a bank, trace from the receiver toward the sun. Identify the actual obstructing triangles and their winding. Compare the approach road, retaining wall, terrain and bridge deck. Check `bankBase` and the local terrain sampler. Keep clearance beneath true bridges. Avoid global double-sided asphalt, deeper walls on every bridge or global bias changes to hide a local defect.

**Verify** inspect the two Campos bridge views in the validation guide, both approaches, low sun, noon and afternoon. Check for morning light leaking beside the abutments. Measure fractional texel error and update count on flat ground, slopes and return trips. Test all supported map sizes, roof acne, detached shadows, frustum edges and rebase. Use `graphics/scene-rig.spec.ts`, `graphics/shadow-cache.spec.ts` and `places/real-road/guard-beam.spec.ts`.

## FG-12 — Prepare the shaders that gameplay actually uses

**Goal** prevent a first-use hitch when a vehicle or material appears. Determine whether the delay comes from rig construction, texture upload, shader compilation, program initialization or the first draw.

**Trace** the active loading path from `vehicle-factory.service.ts` (`prewarmAllAsync`) through `graphics.service.ts` to `PostProcessingService.precompile` in `post-processing.service.ts`. Check `graphics/traffic-texture-prewarm.ts` separately. For circuits or challenges, trace their stage and vehicle loaders separately. Verify whether they share this prewarm path. Compare the scene actually used for the first lap or slide, including its fog, lighting and effects. Follow the live callers if names change.

1. Start a cold session. Record program identities and cache keys before warmup, after loading, after the first real draw and at first appearance of each relevant material. Match newly created variants to visible objects and frame stalls. Check both daytime and nighttime. Repeat warm to separate cache misses from recurring cost.
2. Compare the warmup root with the real drive scene. Check light and shadow configuration, fog setting, camera, skinning, instancing, character style, material defines, tone mapping, output color space and active render target. The same material can produce distinct programs.
3. Verify that `compileAsync` receives the warmup group as the object, the intended camera and the lit drive scene as its third argument. Match the actual offscreen composer target or direct output. If the code already does this, locate the remaining mismatch before changing anything.
4. Restore the previous render target immediately after starting compilation, including synchronous failures. Do not leave a temporary target active while awaiting compilation. Preserve loading cancellation, existing rig caches and texture prewarm. Check deferred uniform and attribute lookups on new programs. Yield during expensive loading work.
5. Warm only proven missing variants. Avoid creating every light, material and vehicle combination. If the stall comes from construction or uploads, address that specific source within scope. Do not attribute a hitch to shaders from a program count alone.

6. Test with truly cold caches: a new browser profile and the driver shader cache turned off. A warm cache hides most of the stall. Log each frame that links a program, the main-thread time of the shader calls and the material that asked for it. Reach every place by driving or streaming as well as by the test teleport, because each follows a different path.
7. Look for a program that comes back. A place that unloads its last tile frees the program with it, so the next visit builds it again. A program built by `precompile` keeps one extra user and is never freed.
8. Streamed parts wait in `shadersReady` (`graphics/tile-shaders.ts`) until their shaders are built, then join the scene. Pass `rush` whenever a caller drains the steps at once or loops on `scheduler.yield`: timers never run there, so waiting would hang the game.
9. Prepare the object in its final state. A material swapped on the first view, instance colors added on the first use, or a sample geometry without the real attributes all select a different program, and the prepared one is wasted.

**Verify** exercise `spec/post-processing.spec.ts`, relevant vehicle warmup specs and `graphics/traffic-texture-prewarm.spec.ts`. Check target restoration on failure and success, first spawn, repeat spawn, style changes and first night encounter. Compare cold loading time, first-use frame time, late programs, uploads and memory. Reject a change that merely moves the stall into an unacceptable loading delay. Use FG-16 for light-count transitions.

## FG-13 — Preserve vegetation detail while reducing overdraw and uploads

**Inspect** `places/campos-town/forest-*`, `lod-foliage.ts`, `lod-batch.ts`, `lod-transition.ts`, `places/real-road/road-landscape.ts` and the active highway assets. Separate tree placement, instance selection, uploads, canopy shadows, fragments and sorting.

**Do** reuse shared assets and stable instance ordering. Skip unchanged buffers. Preserve species, seeds, transforms, density, trunks, canopy volume, grass, outlines and contact shadows. Check alpha-test coverage across mipmaps. Avoid blended foliage sorting and unapproved impostors. Hold representation at screen edges to prevent flicker. Never remove a procedural fallback without explicit scope and proof that no map, loader or test needs it.

**Split** wide instanced sets by area. The video card runs the vertex shader for every instance it is handed, even behind the camera, and rejecting them in that shader saves nothing. Give each stretch its own mesh and hide it by range and side planes on the CPU (`farForest`). To tell shapes from pixels, time the same draw once with a one-pixel scissor.

**Fade** dense grass by rank. Sort the tufts of a block by a random rank, let the shader shrink the high ranks with distance and send only the count that can still show. Nothing pops, the buffers never change and the CPU only sets a count per block (`mountFieldGrass`). Drop the extra blades of far tufts with the draw range.

**Verify** pan across dense stands and tile edges, approach and retreat through LOD transitions and inspect wide zoom, slopes and stationary frames. Compare alpha coverage, silhouette, shadows, draw counts, uploads and overdraw. Reject disappearing leaves or changes in species and shape.

## FG-14 — Bound unloading and avoid repeated scans

**Inspect** active place streams and `city/streaming.ts`. Time removal, lookup, repeated list shifts, ownership cleanup, event release and garbage collection separately. Include multiple simultaneous departures.

**Do** use existing owner keys or a single stable compaction pass where repeated scans dominate. Reuse scratch storage. Preserve surviving order and identity, duplicate semantics, shared references and the existing unload budget. Keep interface, implementation and test dependencies together.

**Verify** unload one tile, adjacent tiles, a cancelled job and a large set after a cut. Reload the same area. Compare survivor lists, world hashes, visible streets, live resources, retained memory and disposal spikes. Check repeated requests and empty lists.

## FG-15 — Reduce building fragmentation and unchanged instance writes

**Inspect** `places/campos-town/town-houses.ts`, `building-shadows.ts`, town batches and shared building geometry. Inventory triangles per model, material groups, draw calls, facade passes, slot writes, buffer versions and actual uploads. Separate construction cost from per-frame work.

**Do** reuse stable slot assignments and cached assets. Update count and visibility even when instance data stays unchanged. Write matrix and color only when their effective contents change. Mark only dirty attributes and retain pending changes while hidden. Preserve per-building variation, facade detail, trims, roof normals, atlas rectangles and shadow proxies. Compare merging and batching against lost culling precision.

**Verify** a stationary camera stops redundant updates. Test entry, exit, reorder, hide and reveal, LOD change, same-slot content changes, rebase and remount. Compare visible identities, transforms, colors, shadows and pixel output. Count avoided work even at the FPS ceiling.

## FG-16 — Avoid first-use stalls from changing dynamic lights

**Inspect** `graphics/station-lights.ts`, headlights, sirens, searchlights and reflections. Track visible light types and counts, shader keys, first-use CPU cost and night transitions separately.

**Do** prewarm only a reproducible missing lighting variant through FG-12. Reuse light resources and avoid repeated uniform writes where valid. Preserve intensity, reach, visibility, reflection, animation and gameplay triggers. Do not keep every light running to avoid a compile.

**Verify** compare the first and repeated night approach, leaving range, dawn, entering a tunnel and overlapping lights. Check for late programs, sudden illumination, stale reflections and extra steady GPU cost.

## FG-17 — Diagnose depth fighting at the actual surface

**Inspect** `places/real-road/road-mesh.ts`, `places/campos-town/town-pavement.ts`, `town-deck.ts`, road paint, decals, glazing, trims, roofs and facade lights. Reproduce the affected angle in motion. Inspect effective framebuffer depth, near and far planes, world coordinates, coplanar duplicates, winding, depth test and depth write.

**Do** remove duplicate ownership or reconcile surface heights first. Keep one contact profile across tile borders. Use local polygon offset only for a proven decal conflict. Avoid global logarithmic depth, broad offsets, disabled depth testing or render-order changes that mask an overlap.

**Verify** pan slowly and at speed, cross tile seams and rebases, and inspect oblique slopes, night, paint, sidewalks, signage and building edges. Confirm that markings never bleed through kerbs or stacked roads.

## FG-18 — Maintain continuous boulevards, roundabouts and junctions

**Inspect** `places/campos-town/town-avenues.ts`, `town-junctions.ts`, `town-corners.ts`, `town-fork.ts`, pavement and active road builders. Trace road ownership, lane direction, paint endpoints, island boundaries, medians, sidewalk profiles and neighboring tiles.

**Do** share seam points, tangents and elevation samples. Compare projected chord error before changing curve segmentation. Preserve tight curves and transitions. Eliminate duplicate faces and competing paint only when surface coverage remains complete. Keep lane graphs, collision and support unchanged.

**Verify** drive every approach and exit, including one-way roads, tight turns and layer crossings. Inspect holes, double stripes, island overlaps, abrupt width changes, height jumps and ground exposure. Check places and street contracts when applicable.

## FG-19 — Remove only unused intermediate buffers

**Inspect** `post-processing.service.ts`, `graphics/ground-light.ts` and every active screen-space reader. Trace each target's producer, consumers, dimensions, format, attachments, sample count, swaps, resize and disposal for anime, natural and pixel styles.

**Do** distinguish a sampled depth texture from the depth buffer required for depth testing. Preserve scene depth and anime tags wherever read, even when SSR is inactive. Keep unnecessary depth attachments off bloom intermediates. Reuse targets when format and size are unchanged. Remove only an attachment proven unused across supported paths.

**Verify** test initial render, resize, toggles, target swaps, style transitions, ground lighting, outlines, occlusion and depth effects. Check framebuffer completeness and stale reads. Separate estimated byte savings from measured GPU memory and frame time.

## FG-20 — Preserve lighting balance, color and PBR response

**Inspect** `graphics/scene-rig.ts`, `graphics/anime-light.ts`, sky updates, environment maps and material consumers. Trace hemisphere, directional, moon, local and reflected light contributions. Check exposure, tone mapping, linear data maps, sRGB color inputs and output conversion.

**Do** remove redundant updates or inactive work only when shader variants and visible response stay correct. Keep the approved day and night balance, sky, anime palette, reflections, roughness and metal response. A light at intensity 0 or a `scene.environment` at `environmentIntensity` 0 is still computed for every pixel of every standard material. Remove the light or the texture instead of zeroing it.

Before removing a light, search the shaders for `directLight`. After Three's light loop it holds the last directional light, so a custom cabin or glass shader can change even when the removed light was black. Replace what it read with a constant and compare key 5 inside the car. An environmental reflection experiment needs explicit visual scope. Cache any approved filtered environment and keep atlas UVs identical.

**Verify** toggle the light and the environment at run time on the same page before editing, one at a time and together. Then compare vehicles, glass, painted metal, roof tiles, vegetation, asphalt and tunnel transitions across day, dusk and night. Check color clipping, dark crush, banding, highlight shape, shader changes and per-frame cost. Preserve the approved image on both GPUs.
