---
name: unificar-ruas
description: Diagnose and unify rendered pavement and vehicle contact in Felony Drift (Felony Grid). Use for UNIFICAR-RUAS, unified-road-surfaces CP01–CP11, road scans, missing support, bumps at seams, wrong bridge levels and neon or skid marks clipping into asphalt. Route general FPS work to OTIMIZAR and street layout to urbanismo.
---

# UNIFICAR-RUAS

When changing visible pavement or ground effects, follow [ARTE](../arte/SKILL.md) for the Anime finish.

Keep vehicle contact, rendered pavement and ground effects on the same reachable surface across maps. Preserve driving feel and deterministic server replay.

## Choose the request

- A bare invocation or status question reads the current plan and reports the next action. Explain a named checkpoint without running it.
- For a symptom or audit, reproduce and measure first. Keep the investigation read-only unless the user requested a fix. For a scoped fix, change the responsible layer, add a regression check and rerun affected consumers. Leave unrelated milestones alone.
- For an explicit start or continuation, follow the checkpoint protocol below. A request to scan all roads includes every active mode, direction, level and load boundary. State any gaps.
- For a new map, reuse the same contact rules. Use lugar-real for real geographic data and urbanismo for layout. Use OTIMIZAR for graphics performance, especially FG-17 and FG-18 when depth or junctions are involved.

Read [AGENTS.md](../../../AGENTS.md) and [CLAUDE.md](../../../CLAUDE.md). Before work inspect local changes in both repositories, including untracked dependencies. Identify the active map, mode, renderer and camera at runtime. A seed alone cannot identify the host. Preserve parallel work.

| Need | Guide |
| --- | --- |
| Find the owner of a mismatch, migrate a map or effect | [Surface contract and diagnosis](references/contact.md) |
| Steps or folds where streets overlap or change level | [One height at a point](references/contact.md#one-height-at-a-point) |
| Select CP01–CP11 and determine completion | [Checkpoint guide](references/checkpoints.md) |
| Run probes, compare performance or verify parity | [Verification](references/verification.md) |

## Resume one checkpoint

1. From the frontend root read `../second-brain/1-projects/felony-grid/features/unified-road-surfaces.md`, its project rules and latest handoff. Use that note as the sole progress record. Follow its required skills and scope. If missing, locate the note before resuming. Never infer progress from this guide.
2. Reconcile the cursor, first unchecked item and current code. Preserve partial work. Revalidate changed inputs. If complete, report completion unless a new task was requested.
3. Execute only the selected checkpoint. Verify its exit conditions. Record the date, outcome, changed paths, evidence, gaps and next action in the note. For partial or blocked work keep the same ID. Close only this backlog item after final acceptance.
4. Report concise results in pt-BR and stop. No background continuation. Git operations and publication require separate explicit authorization in the current request.
