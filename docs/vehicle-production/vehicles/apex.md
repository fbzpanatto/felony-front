# apex

Evidence rules: [handoff](../handoff.md#preserve-visual-evidence).

## Current handoff

2026-12-21 — Awaiting review. Separate UV masks cover the front indicators. The pop-up headlights and approved recessed rear panel are unchanged. Local evidence `2026-12-21-surfaces` includes paired bench views and source hashes.

On 2026-12-20 the user requested an arch and proportion adjustment. The installed GLB has narrower wheel openings, with axle positions and tire radius aligned to the catalog. The approved recessed tail panel and paint remain unchanged. Wheel fit awaits human review. Local evidence `2026-12-20-wheel-arches` includes the bench comparison, steering views, Organic City drive and source hashes.

## Previous tail panel handoff

- 2026-12-13 — Recessed tail panel integrated on the installed Apex GLB. The user approved the inset finish and authorized optimization and integration. The archived silhouette prototype is outside this change.
- Dirty base `f018acdd`. Local renders and source hashes in `docs/vehicle-production/evidence/apex/2026-12-13-integrated/SHA256SUMS`. Repeat the inset views below without the tails parameter. Left and right captures use the rear setup with lamps leftreverse and right respectively.
- The template refines edges near the panel once. The overlay reuses the shell positions, with lamp state read for each car. Angular verification and focused Karma tests for the panel and texture lamps passed. The handoff checker still reports the missing art direction link.
- Organic City default seed confirmed in PLAYING. Chrome 159 SwiftShader at 960x540. Stationary Apex spawned through the traffic factory at the player position. The render callback confirmed left indicator and brake off/on, with no console errors. Reverse and independent indicators checked in the bench.

## Accepted bench finish

- 2026-12-13 — Changes requested on the flat FD surround. Recessed panel study awaiting visual review. Bench only, no production changes or approvals.
- Dirty base `f018acdd`. Local captures and hashes in `docs/vehicle-production/evidence/apex/2026-12-13-inset/SHA256SUMS`. Repeat the FD rear and running light views with `tails=inset`. Detail view uses az 145, el 9, fov 29, d 3.3, tz -1.9, ty 0.76, lamps brake. Strict module typecheck passed. No in-game test. The bench subdivision needs optimization before production.

## Flat FD surround

- 2026-12-13 — Bench-only alternative inspired by [1999 FD lenses](https://www.rx7club.com/3rd-generation-specific-1993-2002-16/99-spec-tail-lights-486459/). Awaiting visual comparison with rings. No production changes or approvals.
- Dirty base `f018acdd`. Local captures and hashes in `docs/vehicle-production/evidence/apex/2026-12-13-fd/SHA256SUMS`. Repeat the rings setup below with `tails=fd` for rear, brake and running lights. Strict module typecheck passed. Same documentation link failure. No in-game test.

## Ring alternative

- 2026-12-13 — Awaiting review of the bench-only rear lamp study. The installed GLB and prior stage approvals are unchanged. Next action is visual review.
- Base `30d1d2e86fbf94cd88016c3c9664c75eed26519a`, dirty workspace. Local captures and source hashes in `docs/vehicle-production/evidence/apex/2026-12-13-rings/SHA256SUMS`. Fixed red livery. Strict TypeScript check passed for `tools/glb-bench/apex-tails.ts`. No in-game test. Handoff validation blocked by the missing `docs/art-direction.md` link in `visual-standard.md`.
- Reproduce with `bash tools/glb-bench/shot.sh apex-depois 'type=apex&view=rear&az=180&el=4&half=0.73&ty=0.76&w=960&h=480&tails=rings'`. Omit `tails` for baseline, add `lamps=brake` for braking. For running lights and combined indicators/reverse use az 160, el 9, half 1.12 and lamps night or blinkreverse. Three.js r185 WebGL, orthographic, default bench daylight and shadows, ACES exposure 1.02.

## Archived silhouette study

- Updated 2026-11-16, base `e0c9fd0` (apex files clean; other sessions have unrelated dirty paths).
- Reference model/version: user-supplied imagegen sheet `output/veiculos-glb/rotor93/historico/rx7-fd-tripo-2026-11-15/` (front, rear, left, right PNG, manifest hashes there; unbranded early RX-7 FD-inspired yellow coupe, generated imagery, not exact geometry). Published numbers used: 4,285 mm length, 2,425 mm wheelbase, 255/45R16, overhang split 863:934 from the left view; game envelope stays 4.58 × 2.06 × 1.32. Previously: not set. `apex` is an unbranded pop-up-headlamp GT coupe with a rear wing; no user photos recorded yet. Project type `apex`, rig `stylized-apex-car.ts` + `stylized/apex/`, already on the passenger kit (`passengerRigModule`).
- Current stage and approval: 1 — AWAITING REVIEW. 2026-11-23: `apex` runs on its Tripo GLB; the unregistered `stylized/apexfd/` prototype and the orphan `stylized/apex/*` parts were deleted as dead code (recover from git history). Production `apex` rig untouched; the new bare-body prototype is `stylized/apexfd/` (copy of the compact89 technique retuned: `dims`, `surface`, `body`, `fenders`, `cabin`, `wheel`, `prototype`), reachable only via `npm run car:preview -- apexfd` (one additive patch in `tools/car-preview/preview.ts`, which has other sessions' dirty edits).
- Completed work: baseline renders (`npm run car:preview -- apex --color 0xd32f2f --views third,thirdNear,photo34,rear,flat,around1,around5`, scratch `tools/car-preview/out/`, not versioned).
- Pending issues (diagnosis vs compact89 standard): flat body sides with a blobby hood/nose volume; hood scoops read as pasted slabs; headlamps and grille drawn on one nose plane (plate-like end); lamps not seated in openings; tail lamps stuck on a flat panel; wing is a thin blade on boxy supports; door handle and fuel cap are flat patches; thin dark skirt; wheels flat-faced.
- Next authorized action: human review of Stage 1 (`lensSide`, `front34`, `rear34` via `--views lensSide,front34,rear34,top --color 0xf2b705`). Stop there; Stage 2 not authorized. Known Stage 1 gaps: roof/greenhouse less bulbous than the sheet (sheet is ~12% taller than published 1.23 m, kept to the game height), no lamps/pop-ups/wing/rub strip (Stage 3), nose and tail faces still blunt, rear haunches not yet pronounced. Not seen in the game; wheels are the compact89 placeholder.

## Approval history

- 2026-12-13, user in chat, inset study `2026-12-13-inset` on dirty `f018acdd`. Approved rear finish only. Translated from Portuguese, “Now it looks much better. You can optimize it and apply it to the in-game Apex while keeping this finish.”

| Stage | Status | Human decision, date and source | Reviewed revision and evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Awaiting review | — | Base `e0c9fd0` + dirty `stylized/apexfd/*`; captures local in `tools/car-preview/out/apexfd-*.png`, not versioned yet |
| 2. Surface geometry and topology | Pending | — | — |
| 3. Components, details, and materials | Pending | — | — |
| 4. In-game validation and production integration | Pending | — | — |

- Approved decisions: none. User request 2026-11-16: "apply car-rig on apex to improve its construction and standardize with the game style".
- Rejected approaches: none.

## Reference sources and implementation

- Reference photos: none yet.
- Files: `stylized-apex-car.ts`, `stylized/apex/{body,cabin,dims,ends,fascia,materials,wheel}.ts` (all pre-existing, unmodified).
- Architecture: passenger kit slab pattern (older), to be moved toward the `compact89` surface-function technique.

## Validation and evidence

- Triangles, draw calls: not measured.
- Commands: preview render only (passed).
- Known visual defects: listed above.
