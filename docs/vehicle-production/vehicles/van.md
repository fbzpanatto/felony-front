# van

## Current handoff

2026-12-21 — Awaiting review. Traffic vans use the existing fictional fleet emblems on the doors and brand names on the rear quarter panels. No slogans. The four workshop paints remain solid. See local evidence `2026-12-21-fleet/capture.json` for the dirty revision, bench comparison and Organic City pool cycle. Preview with `npm run car:preview -- van --livery 0 --views rear34,side,rear`, using indices 0 through 6. Review the fleet visuals alongside the pending GLB changes below. No stage change.

2026-12-21 — Awaiting review. The front indicators follow their lens edges below the grille. The rear indicators retain their original footprints. Local evidence `2026-12-21-indicators` covers left and right signals separately.

2026-12-21 — Awaiting review. The front emission mask now follows the round headlights. The grille, lens geometry and rear lighting are unchanged. Local evidence `2026-12-21-surfaces` includes paired bench views and source hashes.

On 2026-12-20 the user requested an arch adjustment on the installed GLB. The revised openings keep the flat upper edges and give the front tire clearance near the bumper. The wheel slots, glass and paint options remain unchanged. This edit awaits human review. The earlier procedural approvals remain scoped to their original revisions. Local evidence `2026-12-20-wheel-arches` includes the bench comparison, steering views, Organic City drive and source hashes.

## Earlier procedural handoff

- Updated 2026-11-15. Base `533ac24` with dirty van paths (`stylized-van-car.ts`, `stylized/van/{surface,shell,sides,ends,bumper,front-lamps,glazing,draw,constants,materials}.ts`, `factory/decals.ts`); scoped fingerprint `2d752670cac54b4a`.
- Exact reference model/version: from round 2, the proportions follow a current large panel van, 2018+ generation, L2H2 body, without brand marks (user request). This is the existing fictional panel van. The `ambulance` uses the same rig (`variant: 'ambulance'`). The refinement keeps its identity, dimensions, wheel slots, lights and livery placement.
- Current stage and approval status: Stages 1 and 2 are approved on round 2 (user, 2026-11-15, "Aprovar 1–2"). The Stage 2 hood revision and Stage 3, round 2, are approved (user, 2026-11-15, "Aprovar"). Stage 4 is not started.
- Completed work and observed result, round 1, [2026-11-15-shell-loft](../evidence/van/2026-11-15-shell-loft/capture.md):
  - The shell is now a closed cross-section loft built like the truck cab and the bus (`stylized/van/surface.ts`, `addShell` in `stylized/van/shell.ts`). It replaces the extruded flat side profile.
  - The roof has a rounded shoulder on both sides, the rear roof edge keeps its drop, and the windscreen rolls into the roof.
  - The nose edge rolls into the hood, and the hood keeps its slight crown up to the cowl.
  - The front corners are rounded 0.12 × 0.16 m and the rear corners 0.06 m. The sill tucks in slightly.
  - The wheel arch openings are part of the loft, with a closed return surface and a notched floor.
  - The van now uses the approved bus wheel (`getWheelGeometry` from `stylized/bus/materials.ts`). Its own steel wheel is removed.
  - Refits to the new edges:
    - The side glass front edge now runs parallel to the windscreen rake, 6 cm behind the A pillar.
    - The front door seam stops at the A pillar and above the wheel arch. Before, it ran over the windscreen and through the wheel.
    - The side molding stops at the A pillar. Before, it floated past the body over the hood.
    - The mirrors moved behind the pillar.
    - The headlamps moved 4 cm inward, inside the flat front face, and the grille now sits below the nose roll.
    - The hood shut line moved onto the nose face.
    - The windscreen top sits below the roof roll.
    - The rear hinges and door seams moved inside the flat rear face. The ambulance roof cap fits the roof shoulder.
- Round 2, [2026-11-15-modern-front](../evidence/van/2026-11-15-modern-front/capture.md), after the user's feedback:
  - The proportions follow the reference van's side view. The windscreen base rises from 0.47 to 0.53 of the height. The windscreen top drops from the roof to 0.77 of the height, and a rounded roof cap rises from it. The rake is 1.04 m back per metre up.
  - The hood is 0.95 m long, sloped and slightly crowned, from the nose edge to the windscreen base.
  - The side glass top drops to 0.765 of the height, level with the windscreen top. The cab glass is 1.05 m long at the belt, and its front edge follows the rake. The sliding door now has a top seam.
  - New `stylized/van/bumper.ts`: each bumper is a lofted volume with a valance, a lower lip that turns under, a face that stands 4 cm proud and a rounded top. It wraps the corner and runs back along the flank to the arch, with closed ends. It replaces the flat chamfered box and the flat side panels.
  - The plate, intake, fog lamps, tow hook and rear reflectors are recessed 2.5 cm into the bumper face, which keeps them inside the length envelope.
  - The lines the user flagged were removed or shortened. The hood side seams are gone. The side molding ends at the front door seam. The rear seam of the cab door stops at the belt instead of running beside the window rubber.
- Stage 3, round 1, [2026-11-15-stage3-front-door](../evidence/van/2026-11-15-stage3-front-door/capture.md). The approved shell is unchanged.
  - New `stylized/van/front-lamps.ts` with the van's own lamp design. Each headlamp is a wide angular housing with a dark bezel and two projector lenses of different sizes in chrome cups. A J-shaped daytime running light runs along the bottom and up the outer edge, and a thin amber indicator runs along the top. The lit overlays follow the lenses, the light guide and the indicator.
  - The grille is a tapered opening with a dark surround, fine horizontal mesh and three thick bars; the middle bar is chrome. It replaces the stacked boxes.
  - The bumper parts are thin layers on the lofted face. The plate sits in a dark pocket with a frame, two slatted intakes flank it, and the round fog lamps have a dark ring. The rear plate, plate lamp and reflectors follow the same rule. The rear bumper is 4 cm taller, so the plate fits its face.
  - The front door shut line is one continuous outline. It follows the window frame and the A-pillar rake, then runs over the front arch at a constant 12 cm gap down to the sill. It replaces the two vertical seams. The side molding stops at that line.
  - The hood shut line moved down onto the flat nose face, clear of the grille and lamps.
- Stage 3, round 2, [2026-11-15-stage3-glazing-hood](../evidence/van/2026-11-15-stage3-glazing-hood/capture.md), after the user's feedback:
  - New `stylized/van/glazing.ts`. The windscreen is now a surface sampled on the cab front, so it wraps into the A-pillar corners. It has rounded corners, a rubber frame and a dark backing behind the glass. The wiper is a slim arm instead of a flat bar. The cowl vent is a thin band lying on the hood.
  - The cab side window has rounded corners and a framed slab of real depth. The glass sits almost flush, 7 mm off the flank instead of 22 mm.
  - Side lines: the sliding door is one rounded shut line, like the front door. Removed are the black band over the window, the full-length molding, the loose horizontal and vertical slider seams, and the spot-mirror box on the door. The door handles now touch the flank.
  - Hood surface, which reopens Stage 2 for the hood only. The hood now has a raised centre panel, 4 cm high, with sharp creases. The creases converge in plan from the inner edge of the lamps toward the cowl. The panel has a soft crown, a shallow channel outside each crease and a swell over each fender. The livery hood decal is lifted by the panel height (`HOOD_DECAL_LIFT`).
- Pending issues and human review required:
  - Livery decision (user, 2026-11-15, "Manter as marcas"): keep the real-brand van liveries unchanged.
  - Still open, not changed: the nose face stays vertical, as approved in Stage 1. The wheel slots stay symmetric at ±1.813 m. `sideRibbon` and the lamp helpers repeat code from `stylized/truck/`; moving them into `stylized/kit.ts` would touch the truck. The livery shows a real brand, "mercado livre", which conflicts with the no-real-brands rule. None of these were changed in this round.
- Next authorized action: none. Stage 4 (in-game validation and production integration) needs explicit user authorization before work starts.

## Approval history

| Stage | Status | Human decision, date and source | Reviewed revision and evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Approved | 2026-11-15, chat: round 1 changes requested ("o parabrisa frontal está muito grande mesmo, pegue um modelo de van atual na internet e replique." and "há linhas estranhas, parachoque não tem volume."); round 2 approved ("Aprovar 1–2") | Round 1: fingerprint `b33ff80dc5448ef8`, [2026-11-15-shell-loft](../evidence/van/2026-11-15-shell-loft/capture.md). Round 2 approved: base `533ac24`, fingerprint `6972489a070d297f`, [2026-11-15-modern-front](../evidence/van/2026-11-15-modern-front/capture.md) |
| 2. Surface geometry and topology | Approved | 2026-11-15, chat: same decisions as Stage 1 ("Aprovar 1–2"); hood reopened after "cade o desenho do capo? vincos? curvaturas? volume?" and re-approved ("Aprovar") | Base `533ac24`, fingerprint `6972489a070d297f`; [2026-11-15-modern-front](../evidence/van/2026-11-15-modern-front/capture.md). Hood revision approved: fingerprint `2d752670cac54b4a`, [2026-11-15-stage3-glazing-hood](../evidence/van/2026-11-15-stage3-glazing-hood/capture.md) |
| 3. Components, details, and materials | Approved | 2026-11-15, chat: Stage 3 authorized ("Autorizar estágio 3"); round 1 changes requested ("vidros laterais e parabrisas retos e feios. linhas estranhas nas portas e por toda a lateral."); round 2 approved ("Aprovar") | Round 1: fingerprint `7ee6733c8a9be5bf`, [2026-11-15-stage3-front-door](../evidence/van/2026-11-15-stage3-front-door/capture.md). Round 2 approved: base `533ac24`, fingerprint `2d752670cac54b4a`, [2026-11-15-stage3-glazing-hood](../evidence/van/2026-11-15-stage3-glazing-hood/capture.md) |
| 4. In-game validation and production integration | Pending | — | — |

- Approved decisions and their scope: Stages 1 and 2 on round 2, on bench evidence only. This covers the loft shell, the current-van proportions (windscreen, hood and roof cap), the bus wheel, the lofted bumpers and the line clean-up. User request, 2026-11-15, in chat: "aplique a nova técnica de car-rig agora em no veículo do tipo van no jogo." Stage 3 round 2 and the hood revision approved on 2026-11-15 ("Aprovar"), fingerprint `2d752670cac54b4a`, bench evidence only. This covers the lamps, grille, bumper parts, both door shut lines, glazing on the body surface, the side clean-up and the hood panel with creases. The real-brand liveries stay by user decision.
- Rejected approaches, who rejected them, and why (user, 2026-11-15, Stage 3 round 1):
  - A flat raked windscreen pane, square side glass with flat rubber, the full-length molding and the loose door seams were rejected as flat, ugly and odd lines.
  - A smooth hood without a centre panel or creases was rejected for lacking design, curvature and volume.
- Rejected approaches, who rejected them, and why (user, 2026-11-15, Stages 1–2 round 1):
  - A windscreen that runs from a low cowl up to the roof was rejected as too large.
  - The hood side seams, the molding that ran onto the fender and the seam that rose beside the window were rejected as odd lines.
  - A flat chamfered bumper box with flat side panels was rejected because it had no volume.

## Reference sources and implementation

- Reference: published dimensions of a current large panel van, L2H2 ([CarExpert specs](https://www.carexpert.com.au/mercedes-benz/sprinter/2024/specs), [Vanreviewer](https://vanreviewer.co.uk/?p=2827)): length 5,932 mm, wheelbase 3,665 mm, overhangs 1,021 mm front and 1,246 mm rear. The windscreen and hood heights are estimates from general knowledge of its side view. No reference photos are stored. The finish benchmark is the approved truck cab loft ([truck record](truck.md)) and the procedural bus (`stylized/bus/surface.ts`, `stylized/bus/shell.ts`, `stylized/bus/materials.ts`).
- Files created and modified:
  - Created `stylized/van/surface.ts`, in round 2 `stylized/van/bumper.ts`, and in Stage 3 `stylized/van/front-lamps.ts`. Stage 3 also added `sideRibbon` to `stylized/van/draw.ts` and `frontDoorOutline` to `stylized/van/sides.ts`.
  - Modified `stylized/van/shell.ts`: the loft shell replaces `shellProfile`, `slabProfile` and the extruded slabs.
  - Modified `stylized/van/sides.ts`: cab layout from the A pillar, seams clipped at the pillar and the arches, molding end.
  - Modified `stylized/van/ends.ts`: lamp X, grille height, hood seams, windscreen top, mirrors, rear seams and hinges, ambulance roof cap.
  - Modified `stylized/van/constants.ts`: `CAB_PILLAR_W` replaces `CAB_PILLAR_OFFSET` and `CAB_GLASS_RAKE`; `SHELL_LIP` and `SHELL_LIFT` removed.
  - Modified `stylized/van/materials.ts`: own wheel geometry removed.
  - Modified `stylized-van-car.ts`: bus wheel import; slots passed to `addSideDetails`.
- Geometry architecture:
  - Horizontal plan sections at every height where the nose, hood, windscreen, rear roof or roof shoulder bends (`shellRowHeights`).
  - Lofted with `loftClosedSections`. The lower loft carries the arch outlines up to just above the arch crown. The normals at its joint with the upper loft are averaged.
  - The flank normals are analytic, and the top row faces up.
  - The arches, liners, livery panels, box geometry of the lamps and bumpers, the decals and the ambulance kit are otherwise unchanged.

## Validation and evidence

- Triangle count, whole rig through `getStylizedRigModule(type).build` in a Node bundle (esbuild, scratch probe):

  | Revision | van triangles | ambulance triangles | Meshes |
  | --- | --- | --- | --- |
  | Before (`533ac24`) | 18,220 | 18,558 | 12 |
  | Round 1 | 21,270 | 19,930 | 12 |
  | Round 2 | 21,954 | 20,614 | 12 |
  | Stage 3, round 1 | 23,486 | 22,158 | 12 |
  | Stage 3, round 2 | 25,874 | 24,582 | 12 |

  The spec cap is 30,000.
- Tests: `stylized-van-car.spec.ts` passed in a run with the bus, truck and normals specs. That run had 4 failures in other rigs: the truck window-backing test (truck work in progress in another session), and charger69, tofu86 and shogun in `stylized-normals.spec.ts`, which were already failing. `npm run verify` passed.
- Round 2: `stylized-van-car.spec.ts` passed 14 of 14 after the bumper parts were recessed into the face; before that, the plate stood 2.5 cm past the length envelope. In the normals spec, only charger69, tofu86 and shogun failed, as before. `npx tsc --noEmit -p tsconfig.app.json` and `npm run verify` passed.
- Stage 3, round 1: `stylized-van-car.spec.ts` and `stylized-normals.spec.ts` ran 45 tests with 3 failures, the earlier charger69, tofu86 and shogun normals failures. `npx tsc --noEmit -p tsconfig.app.json` and `npm run verify` passed.
- Stage 3, round 2: the same specs ran 45 tests with the same 3 failures (charger69, tofu86 and shogun normals). `npx tsc --noEmit --noUnusedLocals` showed no van errors, and `npm run verify` passed.
- Known visual defects: the nose face is vertical.
- Captures: [2026-11-15-shell-loft](../evidence/van/2026-11-15-shell-loft/capture.md) (changes requested) and [2026-11-15-modern-front](../evidence/van/2026-11-15-modern-front/capture.md) (approved for Stages 1 and 2) and [2026-11-15-stage3-front-door](../evidence/van/2026-11-15-stage3-front-door/capture.md) (Stage 3 round 1, changes requested) and [2026-11-15-stage3-glazing-hood](../evidence/van/2026-11-15-stage3-glazing-hood/capture.md) (Stage 3 round 2 and the Stage 2 hood, approved).
- Reproduction metadata: see the capture notes.
