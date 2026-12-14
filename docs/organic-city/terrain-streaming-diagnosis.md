# Organic City terrain streaming diagnosis

**Status** — Investigation only. No runtime changes or performance gains are claimed.

## Finding

At high speed, the camera can reveal the end of the rendered road before the next chunk becomes visible. The car can keep moving because its current chunk is already available. This happened even on a run that started at the normal spawn. The missing pavement appeared as a continuous area of sky and then filled in when the next chunk became visible.

**Prioritize the next visible road chunk and its blocking dependencies within the existing work queue.** Measure that change separately from any change to the prefetch area.

## Driving evidence

The stress tests used Organic City with seed `deadbeefdeadbeefdeadbeefdeadbeef`, low quality, Chrome software WebGL, traffic and police disabled, and an injected initial velocity. Speeds below are observed peaks. The probe sampled the road ahead and both sides inside the camera view, then checked recorded frames for missing pavement.

| Route | Start condition | Peak | Frames with unavailable cells ahead | Current chunk missing or movement held |
| --- | --- | ---: | ---: | ---: |
| Riverside avenue, westbound, daylight | Normal spawn | 192 km/h | 4 of 65 | 0 |
| Industrial road, northbound, daylight | Direct placement near (-176, -380), followed by departure while nearby chunks were loading | 187 km/h | 31 of 48 | 0 |
| Western avenue, eastbound, night | Direct placement near (-474, -226) | 147 km/h | 0 of 48 | 0 |

On the riverside run, chunk `-3,-2` was missing ahead at frame 52 near 164 km/h and visible by frame 56. On the industrial run, the road ended abruptly at frame 84 and continued through the same boundary at frame 86. The next gap appeared farther north.

Counts cover moving frames only. The probe sampled a corridor, so it could miss gaps elsewhere on screen. A prior throttle-and-nitro run reached 133 km/h without a visible gap. These observations establish a reproduction case. They do not establish a speed threshold, a hardware FPS result or a single root cause. Route, direction, speed and initial loading state varied together.

## Where priority is lost

| Stage | Observed behavior | Consequence |
| --- | --- | --- |
| [Worker scheduling](../../src/app/services/city/street-tile-stream.ts#L145) | The scheduler ranks tiles by distance ring and heading. It extends the search forward and considers worker cache affinity. | Direction already influences generation. Increasing worker count is unnecessary for testing the scheduling hypothesis. |
| [Tile activation](../../src/app/services/city/street-stream-world.ts#L206) | Among delivered tiles, the main thread selects the nearest tile center. The existing forward readiness check affects the time allowance. | A nearby tile behind the vehicle can activate before a tile required ahead. |
| [Cell eligibility](../../src/app/services/city/organic-street-chunks.ts#L567) | Listing a cell requires neighboring tile data within the overhang margin. | The destination tile can be active while the road cell is still absent from the source. A chunk queue cannot prioritize an unlisted cell. |
| [Chunk selection](../../src/app/services/city/streaming.ts#L246) | Direction depends on displacement exceeding one meter per axis per update. Only positive X and Z shift the selection window. | Negative travel retains a centered window. The same speed can also yield different direction signals at different frame rates. |
| [Chunk assembly](../../src/app/services/city/streaming.ts#L315) | The queue is sorted by Manhattan distance on every update with multiple entries, even during work on an existing chunk. Preparation and assembly run on separate frames. | Equally distant chunks compete without regard to travel direction. Repeated sorting can consume CPU without changing the next selection. |

All observed forward gaps were toward decreasing X or Z. This is consistent with the asymmetric window. It does not prove that the window caused the gaps. The traces did not record every candidate's queue rank or dependency state.

## Teleportation is a separate test

The two diagnostic urban jumps bypassed the normal spawn wait. In both cases the destination tile was active at the first frame. The industrial cell appeared in the source at frame 43 and became visible at frame 58. The western cell appeared at frame 48 and became visible at frame 61. The delay therefore included both source readiness and scene assembly.

The [developer teleport](../../src/app/services/game-loop.service.ts#L133) rejected those street coordinates. The test harness then placed the vehicle directly. The supported 50 km and 100 km shortcuts displayed grass immediately through [open ground](../../src/app/services/city/open-ground.ts). Keep these cases separate when assessing the menu. For future urban jumps, evaluate the existing [spawn readiness check](../../src/app/services/game-loop.service.ts#L475) before adding any new loading mechanism.

## Proposed changes in order of evaluation

1. **Avoid redundant sorting.** Recompute order only when membership, player cell or stable travel direction changes. Skip obsolete entries without spending the only start opportunity for that frame. Preserve the current preparation and assembly work when it remains needed.
2. **Prioritize visible pavement.** Keep the current cell first. Within the existing selection, prefer the next cell along the travel path and any missing owners that block it. Use proximity for lateral coverage and retain a bounded wait for other visible cells. Reuse the existing movement heading, including reverse travel. Fall back to proximity when stationary.
3. **Test symmetric prefetch separately.** Shift the existing window by the signed direction on both axes without enlarging it. Preserve the visible ring. Check turns, reversing and repeated boundary crossings for extra eviction and rebuild work.
4. **Adjust activation only when source readiness is the bottleneck.** Prefer delivered tiles needed by the current and next road cells. Keep nearest-first ordering as the fallback. Preserve worker affinity, in-flight jobs and neighbor requirements.

## Performance and regression criteria

Keep the existing [view radius and chunk start limit](../../src/app/models/constants.ts#L76), worker cap, 4 ms cooperative chunk budget and [normal and urgent activation budgets](../../src/app/services/city/street-stream-world.ts#L20). Sorting occurs before the chunk deadline is set. Unchanged budgets alone cannot demonstrate unchanged CPU cost.

- Replay the same routes in both directions at matched speeds, with warm and cold approaches. Include stops, sharp turns, reverse driving and a normal run with traffic.
- Record the first frame each target cell is needed, listed, queued, mounted and visible. Compare missing pavement frames, movement holds, late side coverage and canceled builds.
- Compare CPU time per frame for queue management, activation and assembly, including p95 and p99. Track worker jobs, evictions, memory, draw calls and GPU frame time on the same hardware.
- Accept a change only if gaps decrease without shifting them to adjacent streets, increasing holds, or increasing measured cost beyond repeat-run variation. Keep each scheduling change independently reversible.
