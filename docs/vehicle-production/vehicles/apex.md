# apex

Evidence rules: [handoff](../handoff.md#preserve-visual-evidence).

## Current handoff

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
