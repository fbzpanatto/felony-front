# brio

## Current handoff

- Updated 2026-11-15 on base `79bb2a8` with uncommitted work. The scoped source is `src/app/services/vehicles/stylized/uno94/` and `stylized-uno94-prototype.spec.ts`; their hashes are in the [stage 1 notes](../evidence/brio/2026-11-15-stage1/capture.md).
- Reference: an unbranded Brazilian 1994 Uno Turbo-inspired three-door hatch. Production type `brio` (Brio 1.5). The rebuild is the bench prototype `uno94`. The game still uses `ARCADE_BRIO_RIG`.
- **Stage 1, silhouette and proportions: APPROVED 2026-11-15.** **Stage 2, surface geometry and topology: APPROVED 2026-11-15** ([captures](../evidence/brio/2026-11-15-stage2/capture.md)). **Stage 3, components, details and materials: APPROVED 2026-11-15** ([revision 1 captures](../evidence/brio/2026-11-15-stage3-rev1/capture.md); the first pass was rejected by the user). **Stage 4, in-game validation and production integration: awaiting review** ([revision 1 captures](../evidence/brio/2026-11-16-stage4-rev1/capture.md); the first pass was rejected by the user). The game now uses uno94 for `brio`.
- Completed: a procedural body and cabin volume in the compact89 surface-function technique, shaped from section overlays against the user's Tripo GLB. 6 of 6 focused tests pass at 12,430 triangles.
- Pending: human review of stage 4.
- Next authorized action: human review of stage 4. Production-ready status is not claimed until it is approved.

## Approval history

| Stage | Status | Human decision, date and source | Reviewed revision and evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Approved | 2026-11-15, user (project owner) in the Claude Code chat: "Aprovo a Stage 1", after reviewing the front34, rear34 and center section captures. Scope: silhouette and proportions only. Work was authorized earlier that day: "vamos então por esse caminho de reaproveitar o glb como um guia". | Base `79bb2a8` plus the uno94 files; [stage 1 captures](../evidence/brio/2026-11-15-stage1/capture.md) |
| 2. Surface geometry and topology | Approved | 2026-11-15, user (project owner) in the Claude Code chat: "Aprovo a Stage 2", after reviewing the nose before/after and the front and rear three-quarter captures. Scope: surface geometry and topology only. Work was authorized earlier that day: "Autorizo a Stage 2". | Base `79bb2a8` plus the uno94 files; [stage 2 captures](../evidence/brio/2026-11-15-stage2/capture.md) |
| 3. Components, details, and materials | Approved | 2026-11-15, user (project owner) in the Claude Code chat: "Aprovo a Stage 3", after reviewing the revision 1 nose, hood and tail captures. Scope: components, details and materials only, plus the small rear panel lean change made in revision 1. The first pass was rejected earlier the same day; work had been authorized with "Autorizo a Stage 3". | Base `79bb2a8` plus the uno94 files; [revision 1 captures](../evidence/brio/2026-11-15-stage3-rev1/capture.md) |
| 4. In-game validation and production integration | Awaiting review | Work authorized 2026-11-15 by the user (project owner) in the Claude Code chat: "Autorizo a Stage 4". Not an approval. | Base `79bb2a8` plus the brio registry change; [stage 4 captures](../evidence/brio/2026-11-16-stage4/capture.md) |

- Approved decisions and their scope:
  - Keep the `brio` spec: 3.90 × 1.76 × 1.48 m.
  - Keep the `brio` wheel slots: axles at 0.2989 and -0.3489 of the length, tire radius 0.301. The visual tire width became 0.20 on 2026-11-16 after the user's "pneu muito fino".
- Rejected approaches:
  - On 2026-11-16 the user rejected the first stage 4 look in the game: no volume or presence, ugly black lines, no real creases, an incomplete hood crease and hatch, and thin tires.
  - On 2026-11-15 the user rejected stage 3 lamps built as raised shells on the face, and a hood without creases.
  - On 2026-11-15 the user rejected the Tripo GLB used directly as the brio body skin: "ficou mto feio e destoante do jogo". It was reverted. Do not reapply raw GLB skins to brio.

## Reference sources and implementation

- Reference: the user's Tripo mesh and four generated views in `output/veiculos-glb/uno-sport-turbo/historico/uno-turbo-tripo-2026-11-15/`. They are local and not in Git; the GLB hash is in the capture notes.
- Use the GLB as a section guide only, as with compact89. Copy its section language; do not copy its proportions: its overhangs, larger arches and stronger greenhouse lean break the spec.
- No published Uno Turbo overhang data was gathered. The older `brio` wheel slots, from the 2026-11-01 rebuild, are kept.
- Files:
  - New: `stylized/uno94/{dims,surface,body,fenders,cabin,wheel,prototype}.ts` and `stylized-uno94-prototype.spec.ts`.
  - Modified: the `uno94` selector in `tools/car-preview/preview.ts`.
  - The previous brio rigs are unchanged.
- Architecture: the surface functions follow compact89 (`sideX`, `bodyTop`, `shoulderY`, `endReach`, `endOffset`), with Uno-specific profiles, a short-overhang arch region, bumper volumes carved outward from the ends, a vertical hatch panel under a raked rear glass, and a placeholder wheel.

## Validation and evidence

- Triangles: 12,430, counted by the focused spec over all rig meshes.
- Commands: the focused spec, 6 of 6, and `tsc -p tsconfig.spec.json` with no errors. `npm run verify` and the broad vehicle suite were not run.
- Known gaps for later stages:
  - No lamps, grille, separate bumpers, door seams or wheel design.
  - The glass lean is deliberately less than the GLB's.
  - Fleet comparison with the bus has not been done.
- Captures: [stage 1](../evidence/brio/2026-11-15-stage1/capture.md).
- 2026-11-15 stage 2 pass. Three surface defects were fixed: the shelf at the rear glass base, the flat nose with tight corners, and the soft bumper step. The focused spec passes 6 of 6 at 12,812 triangles. See the [stage 2 captures](../evidence/brio/2026-11-15-stage2/capture.md).
- 2026-11-15 stage 3 pass. Added lamps, grille, bumper pockets, plates, shut lines, mirrors, handle, fuel filler, spoiler, exhaust, wipers and seven-spoke wheels in `uno94/details.ts` and `wheel.ts`. The focused spec passes 6 of 6 at 23,184 triangles. The preview was rendered from a clean clone, because another session's van edit broke the working-tree bundle. See the [stage 3 captures](../evidence/brio/2026-11-15-stage3/capture.md).
- 2026-11-15 stage 3 revision 1, after the user's review of the first pass: "malha com falhas, falta vinco e desenhos capo, farol dianteiro parece algo apenas curvado e colado". Changes: a rolled hood front edge, two hood creases on a raised center panel, headlamp, indicator and tail clusters set into real openings in the face, and the hatch base without a shelf. The rear panel lean grew from 3 to 4.5 cm, a small stage 2 surface change made to remove the shelf. The focused spec passes 6 of 6 at 24,838 triangles. See the [revision 1 captures](../evidence/brio/2026-11-15-stage3-rev1/capture.md).
- 2026-11-16 stage 4 pass. The registry builds `brio` from `UNO94_RIG`; specs and wheel slots are unchanged. The car was played in the game from a clean-clone build, at the isometric and third-person cameras and driving to 86 km/h, and compared with the bus on the bench. The open difference is the glass tint. The old arcade and loft brio rigs are now unused and were not deleted. See the [stage 4 captures](../evidence/brio/2026-11-16-stage4/capture.md).
- 2026-11-16 stage 4 revision 1, after the user's in-game review. Changes: a lower-body step at the bumper line, slightly larger flares and mirrors, fewer and finer shut lines, the hood crease running full length with a beveled edge, a rear crease at the lamp tops, a full hatch outline, and 0.20 m tires. `factory/wheels.ts` reads the `brio` slots from `UNO94_SLOTS`. 7 of 7 and 3 of 3 focused tests pass at 23,960 triangles, and `npm run verify` passes. See the [revision 1 captures](../evidence/brio/2026-11-16-stage4-rev1/capture.md).
- 2026-11-16 review deferred. The user said "vamos passar por ora. depois termino de verificar". Stage 4 revision 1 stays awaiting review, and this is not an approval. Nothing is committed.
