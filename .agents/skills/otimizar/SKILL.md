---
name: otimizar
description: Audit, measure, or optimize Felony Grid browser rendering and streaming. Use for OTIMIZAR, FG-01 through FG-20, FPS, travadas, frame pacing, GPU comparisons, flicker, shadows, or visual regressions across the open world, race circuits, drift, rally and new game modes. Preserve the approved anime image and existing detail. Skip unrelated gameplay, balance, backend and deployment work.
---

# OTIMIZAR

For visual comparisons, use [ARTE](../arte/SKILL.md) to identify the Anime details to preserve alongside the measured baseline.

Remove wasted work first. Preserve every visible detail, including distant silhouettes, outlines, lighting, vegetation, paint and reflections. Target at least 55 FPS, ideally 60, at a 1920×1080 viewport. Prioritize Intel UHD and protect the GTX 1650. Treat both GPUs independently.

## Choose the scope

1. Read [CLAUDE.md](../../../CLAUDE.md) and [AGENTS.md](../../../AGENTS.md) first. Check the current diff, including shared files and untracked dependencies. Search symbols with `rg` and read targeted portions of large files.
2. Identify the user's mode. A question needs an explanation. An audit is read-only. For implementation, change only the requested topic and test it before integrating. A bare invocation starts with a read-only diagnosis. Continue from the last confirmed decision when asked to resume. Never infer completion from an FG number or a historical note.
3. Confirm the active mode, world, renderer and style at runtime. For a recurring audit, inventory new or changed modes, tracks, places, assets and effects before selecting test scenes. Use Organic City only for requested legacy comparisons or shared paths proven active in the target scene. Use the isometric camera as the visual reference. Check the actual gameplay camera when a mode differs or a shared change affects other views.
4. Read [measurement and acceptance](references/validation.md) before benchmarks or changes. For a full audit, follow the [original audit brief and 12-category checklist](references/audit.md) across all 20 topics. For a focused request, use only the relevant categories and topics below. Keep the original IDs even if the implementation has moved.

| Guide | Topics |
| --- | --- |
| [Visibility and streaming](references/world.md) | FG-01 rolling culling, FG-02 resolution, FG-03 pass sizing, FG-04 preparation, FG-05 cuts, FG-06 matrices, FG-07 batch construction, FG-08 LOD |
| [Image and scene](references/rendering.md) | FG-09 bloom and AA, FG-10 rebase, FG-11 shadows and bridges, FG-12 prewarm, FG-13 vegetation, FG-14 unload, FG-15 buildings, FG-16 dynamic lighting, FG-17 depth, FG-18 junctions, FG-19 render targets, FG-20 environment and PBR |

For a specific ID, read just its heading through the next FG heading. Explain the objective and steps when asked what it does. For example, `FG-12` means checking the actual shader variants prepared for the first drive. Never assume the old defect still exists.

## Preserve the approved game

- Keep the smallest local change. No unrelated refactoring, deletion, physics, driving, traffic, police, economy or backend changes. Inspect their rendering consumers when needed. Preserve concurrent work and existing tests. Do not stage, commit, switch branches, push or deploy as part of this skill.
- Keep the current viewport policy, preset multipliers, Intel cap, art direction, mode-specific fog and sky settings, effect strengths and UI. Do not trade pixels for speed. Disabling a pass for diagnosis requires an isolated run. Restore it before comparing production behavior.
- Follow the project's triangle and segment limits. Never enable shadow casting on high-count instanced meshes. Preserve existing shadow proxies and dedicated static passes. Never recalculate merged normals after `mergeGeos`. Reuse geometry and materials across resets. Dispose only owned resources. Keep one UV layout across every PBR atlas channel. Accumulate animation phase with delta time.
- Measure the cause before editing. Profile CPU traversal, submissions, uploads, GPU work and memory separately. Avoid per-frame allocations, readbacks, synchronous GPU waits and permanent instrumentation. Keep data authority and persistence unchanged.
- Preserve successful optimizations across later work. An unchanged frame cap can hide fewer uploads or updates. Count the work saved. Never claim faster rendering from a counter alone.
- If the user asks to retain a new lesson, update the relevant reference with the reproduction, invariant, smallest verified fix, failure cases and required checks. Keep one canonical skill. Store procedures only. Never append benchmark results, tested values, historical baselines, completion status, machine-specific paths or raw logs.

## Sources and decisions

Use the current user request, live code, tests and fresh evidence. The original findings are hypotheses to recheck. The sibling notes under `../second-brain/1-projects/felony-grid/architecture/` are optional context. Consult `rendering-audit-2026-12-14.md` for the original scope and `rendering-performance-lessons.md` for later decisions. The pixel ceiling and preset caps supersede the original full-resolution proposal. This skill works without that checkout.

Reply in concise Brazilian Portuguese. Follow the reporting rules in the validation guide. Keep results in chat unless the user specifically requests a file.
