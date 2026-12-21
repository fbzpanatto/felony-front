# ronin

## Current handoff

2026-12-21 — Awaiting review. The headlights, tail lamps, indicators and reversing lights now follow the painted lens boundaries through dedicated UV masks. Local evidence `2026-12-21-surfaces` includes paired bench views and source hashes.

On 2026-12-20 the user requested a wheel fit and proportion pass on the installed GLB. The revised model aligns the body and wheels with the catalog, closes gaps in the arch edges and adds inner wheel well panels. The existing finish and lamp layout remain in place.

Awaiting human review of the installed model. Local evidence `2026-12-20-wheel-arches` includes both profiles, steering, the source fingerprint and the Organic City drive. The vehicle tests and verification build passed.

The game and `npm run car:preview -- ronin` use the [installed GLB](../../../public/assets/cars/ronin/model.glb) through the [vehicle registry](../../../src/app/services/vehicles/stylized/registry.ts). The procedural A80 prototype was retired at the user's request on 2026-12-16. No prototype review is pending.

## Archived prototype handoff (2026-11-17)

- Updated 2026-11-17 on base `e0c9fd0` (dirty, unrelated paths exist). The user asked for a ronin built only with Three.js, the same way as the bus, then chose the untextured Tripo mesh `2000_cru.glb` as the form reference.
- Live rig: `glbRigModule(ronin-demo, RONIN_GLB)`, the user's textured Tripo GLB installed the same day (`public/assets/cars/ronin/model.glb`, front-left wheel rebuilt, tires split). Unchanged by this work.
- New bench prototype `RONIN_A80_RIG` (`stylized-ronin-a80-car.ts`, `stylized/ronin-a80/`): closed cross-section loft along the length through `loftClosedSections`, the bus helper. Sections come from monotone curves fitted to the mesh (`curves.ts`: centre top, underside, waist, crown) and a fixed section recipe (`surface.ts`: flank with rocker ledge between the arches, shoulder roll, leaning side glass, top surface, fillet at the junction). Arches are cut into the sections; the ends roll on quarter ellipses onto a flat end face, starting on the loft's own slope. The wing is one rounded section swept along an inverted U. Glass and its backing are patches conformed to the same surface functions.
- Checks: `stylized-ronin-a80-car.spec.ts` (envelope, triangle cap 16,500, finite positions and unit normals, body clear of the tires) and the other ronin specs pass, 20/20. Bench renders only; not seen in the game.
- Stage 2 changes: shoulder fixed at 0.74 m along the cabin (it had followed the roof), smoothed waist curve, side columns at fixed heights through the shoulder roll, crown transitions spread over the cowl and the deck, stations walked with a local step (denser at the A pillar base, header, C pillar, deck and arches), arches cut into an unchanged flank with a rolled lip, wheel-well liners widened, end faces with rounded corners, loft normals taken from the surface (section normal tilted by the section's motion along z) instead of triangle averages. Body 7,924 triangles, total 15,548.
- Next action: user review of Stage 2. Stage 3 is not authorized.
- Note: the car-rig skill was rewritten on 2026-11-17 by another session to stack horizontal sections from sill to roof. This rig lofts cross-sections along the length with the same helper; the user has not decided whether to keep that.

## Approval history

| Stage | Status | Human decision, date and source | Reviewed revision and evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Approved | Approved 2026-11-17 by the user in chat: "Aprovar e seguir Stage 2" (approval of Stage 1 and authorization of Stage 2). History: 2026-11-16 A80 surface prototype: work authorized ("Sim, Stage 1"), never approved, removed. 2026-11-17 new work authorized by the user in chat: "tente construir usando apenas o threejs o ronin mk4, assim como fizemos com o ônibus"; reference switched to the cru mesh on the user's suggestion. Not an approval. | Base `e0c9fd0`, rig fingerprint `c4d992749af46333`; [captures](../evidence/ronin/2026-11-17-a80-stage1/capture.md) |
| 2. Surface geometry and topology | Awaiting review | Work authorized 2026-11-17 by the user in chat: "Aprovar e seguir Stage 2". Not an approval. | Base `e0c9fd0`, rig fingerprint `bd705785a7dd0495`; [captures](../evidence/ronin/2026-11-17-a80-stage2/capture.md) |
| 3. Components, details, and materials | Pending | — | — |
| 4. In-game validation and production integration | Pending | — | — |

- Approved decisions and their scope: Stage 1 silhouette and proportions of `RONIN_A80_RIG` at rig fingerprint `c4d992749af46333` (closed cross-section loft fitted to the cru mesh, ellipse end caps, inverted-U wing).
- Rejected approaches: none recorded.

## Reference sources and implementation

- References (local, not stored): `Desktop/Models/ronin-mk4-tripo/` holds the user's seven view renders (`01-frente.png` to `07-tres-quartos-traseira.png`), the textured `2000_triangle.glb` and the untextured `2000_cru.glb`. The cru mesh is the form reference; the textured one differs from it by about 1 cm median, 4 cm p95 in game scale.
- New: `stylized-ronin-a80-car.ts`, `stylized-ronin-a80-car.spec.ts`, `stylized/ronin-a80/{curves,surface,body,glass}.ts`. Modified: `ronin-a80` selector in `tools/car-preview/preview.ts`. Reuses the ronin-demo wheel and passenger materials.

## Validation and evidence

- Verification: `npx ng test --watch=false --browsers=ChromeHeadless --include='src/app/services/vehicles/stylized-ronin*.spec.ts'` passed 20/20; `npx tsc -p tsconfig.app.json --noEmit` clean. Bench captures in [2026-11-17-a80-stage1](../evidence/ronin/2026-11-17-a80-stage1/capture.md).
- Matches the cru mesh: side silhouette (hood line, windscreen rake, roof peak, fastback, deck height), plan taper, rounded box tail, inverted-U wing, arch positions.
- Known gaps after Stage 2: the nose front plate shows faint diagonal lines toward its corners; the tail's lower corners pinch slightly; a soft hip line runs along the rear quarter; at full lock the tire's inner trailing edge passes the hidden inner well wall. Stage 1 gaps still open: the nose front face reads as a plain rounded plate; the hood is a gentle dome, while the cru shows fender crowns above the lamps; a soft shoulder line runs the full length; flat placeholder lamp discs sit partly inside the body; no fog or intake openings; the rear lamp panel is not recessed.
