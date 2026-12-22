# Original rendering audit brief

Use this operational version of the original prompt for a full Felony Grid audit. The original wording is archived under “Original prompt” in the optional second-brain note named in [SKILL.md](../SKILL.md). Use the current project constraints and collect fresh evidence.

## Assignment

Audit the browser game for measurable performance and visual-quality improvements. Read CLAUDE.md and AGENTS.md first. Follow their Three.js rules. **Audit only.** Do not edit source, write tests, refactor, commit or change gameplay, traffic, police or physics. Return one ranked report in chat. Implementation requires a separate request.

Verify the Angular and Three.js versions in the current checkout. Use `rg` and targeted reads for files over roughly 500 lines. Trace the active scene and camera before assigning costs. Keep the isometric reference where supported. Verify the active sky and fog configuration in each mode. Preserve all approved detail.

## Repeat the audit as the game grows

- For a full audit, inventory the current playable modes and rendering paths. For a focused review, trace the requested change and the shared paths it affects. Revisit coverage after new places, tracks, challenges, vehicle packs, cameras, effects or renderer upgrades.
- Start at `src/app/services/game-loop.service.ts`. Follow the selected frame handler through loading, scene setup, camera, rendering and teardown. Check mode selectors, track registries, runtime asset loaders and place streams. Confirm which features are playable. A directory on disk alone does not establish runtime use.
- Compare with the last reviewed revision when known, including working changes. Otherwise establish coverage from the current game. For each new path, pick a repeatable scene that stresses its distinctive work and an unchanged control scene. Use the [scene checklist](validation.md#exercise-the-target-scenes) as a starting point. Add newly discovered scenarios to the current audit even when absent from the examples.
- Cross-check categories against applicable modes. Test shared changes in materially different consumers. Report mode, track or district, camera and coverage gaps. Keep each route separate so a fast circuit cannot hide a city regression. Compare like-for-like runs within the same revision. Never treat old timings as the current baseline.
- Keep FG identifiers stable. Route new symptoms to the relevant procedure or describe a new finding separately. A new map alone does not require another FG identifier.

## Where to start

- Under `src/app/services/`, inspect `graphics.service.ts`, `graphics/scene-rig.ts`, `graphics/shadow-cache.ts`, `graphics/graphics-telemetry.ts`, `graphics/render-scale.ts` and `post-processing.service.ts`.
- Follow `city/batch-cull.ts` into the active culling, batching and streaming paths. Check `QUALITY_PRESETS` in `src/app/models/`. Trace vehicle rig prewarm from `vehicle-factory.service.ts`.
- Verify which place stream is active. Check `StreetCityChunkSource` in `city/organic-street-chunks.ts` only if relevant. Include Campos, the serra, highways, São Paulo and the distinct rendering paths used by circuits and challenges.
- Test prior explanations independently. Compare CPU traversal with GPU fill and post cost. Separate unload scans and cold rig construction from shader compilation. Time uninterrupted preparation steps between yields. Verify the actual WebGL renderer even on Wayland.

## Coverage checklist

The twelve categories define what to inspect. The FG identifiers route to procedures in [Visibility and streaming](world.md) and [Image and scene](rendering.md). Category numbers and FG identifiers are independent. For example, category 12 covers anti-aliasing. FG-12 covers shader prewarm under category 2.

| Category | What to inspect | Procedures |
| --- | --- | --- |
| 1. FPS | CPU traversal in `updateMatrixWorld` and `projectObject`, draw calls, triangles, culling, LOD, instancing and batching | FG-01, FG-05, FG-06, FG-07, FG-08, FG-15 |
| 2. Stutter and hitches | Streaming, cold builds, unload scans, texture and batch uploads, shader compilation, first draws and GC spikes | FG-04, FG-05, FG-07, FG-12, FG-14, FG-16 |
| 3. Glitches and flicker | Popping, LOD swaps, culling errors, floating-origin jumps, foliage edges and shadow swimming | FG-01, FG-05, FG-08, FG-10, FG-11, FG-13 |
| 4. Z-fighting | Road and sidewalk contacts, paint, decals, medians, roundabouts, facade trims, coplanar faces, polygon offset, depth precision, near/far planes and logarithmic depth | FG-17, FG-18, FG-19 |
| 5. Shadows | Map size, cascades if present, isometric frustum fit, bias, normal bias, acne, detached shadows, cache, proxy hulls and actual casters | FG-06, FG-10, FG-11 |
| 6. Buildings and geometry | Triangles per building, merged and separate meshes, `BatchedMesh`, normals, UVs and atlas consistency | FG-07, FG-08, FG-15 |
| 7. Trees and greenery | Instancing, alpha test versus blending, overdraw, LOD, impostors, canopy volume and sorting flicker | FG-08, FG-11, FG-13 |
| 8. Boulevards and roundabouts | Geometry density, curve segments, overlapping markings, shared seams and junction gaps | FG-17, FG-18 |
| 9. Lighting | Light count, hemisphere and directional balance, environment maps, tone mapping, exposure and color space | FG-12, FG-16, FG-20 |
| 10. Resolution | CSS canvas size, DPR, renderer ratio, preset and hardware caps, drawing buffer, composer and each target. Explain every size difference under the 1080p ceiling | FG-02, FG-03, FG-19 |
| 11. Post-processing | Active passes by style, bloom cost and NaN guard, target formats, redundant work and order relative to tone mapping | FG-03, FG-09, FG-19, FG-20 |
| 12. Anti-aliasing | Renderer versus composer MSAA, FXAA and SMAA, interaction with post-processing, physical resolution, edge quality and cost at 1080p | FG-02, FG-03, FG-09, FG-19 |

## Ranked report

Follow the [measurement protocol](validation.md). Use the existing `?perf` probe with `perf.reset()`, graphics telemetry, submitted geometry counts or a headless run. Name the actual GPU for each run. Distinguish a measured symptom from an inferred cause or predicted gain.

Rank by impact relative to effort, independent of FG order. Keep existing IDs stable. Allow new findings outside the historical list. Use the following fields for each finding.

- ID, category from the table, severity (high, medium or low) and **MEASURED** or **INFERRED**.
- Current file and line, then the symptom and root cause in one to three lines.
- Smallest local fix, expected gain in frame time, FPS, draw calls, triangles or visual quality, and how to measure it. State which evidence is available.
- Regression risk, working behavior to preserve and the check that would catch a failure.

Identify categories with no confirmed issue or missing coverage. Do not invent findings to fill the list. End with the five best supported quick wins if available, the recommended AA and post-processing setup for 1080p, and open owner playtest questions. Keep implementation and benchmark history out of the skill.
