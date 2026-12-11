# truck

## Shared tractor and box truck cab

The articulated tractor uses the [imported cab and chassis](../../../public/assets/cars/semi/model.glb). The rigid truck uses the same cab on its box chassis. Both use smoked glass, a fleet paint mask and procedural steel wheels. The panel below the windshield follows the fleet color.

The December 9 studio captures show the [uncoupled tractor](../evidence/truck/2026-12-09-imported-cab/tractor.jpg), [box truck](../evidence/truck/2026-12-09-imported-cab/box-truck.jpg) and [windshield detail](../evidence/truck/2026-12-09-imported-cab/windshield.jpg). Both vehicles spawned in Organic City, with rolling wheels and the trailer coupled to the tractor. Visual approval is pending.

## Box livery and wheel LOD revision

- 2026-12-09. Stage 4 performance revision awaiting review. The user authorized the box livery simplification, triangle reduction, wheel LOD and Organic City comparison in chat. The approval history below records the earlier revision.
- The box strip draws the brand logo, wordmark and slogan at 512 × 153. The Cardex uses the original campaign artwork. The truck shares the articulated truck's two wheel profiles and switches to the distant profile at 42 m, returning to the near profile below 36 m. The decal geometry is shared across brands.
- Builds used dirty working trees based on `56b9d81`. Production main bundle hashes were `df60473a33ee8f5d36f49953458dc6b9ba715c297310251b6504a83011a27154` before and `0cec3d2263b4a6498258381dce4c0e053b4495b02366e96f6e0d146b2ec5c502` after.
- Organic City capture used Chrome Headless with ANGLE Vulkan on a GTX 1650, 1280 × 713, medium quality, the default isometric on-foot camera and fixed daylight around 08:23. A stationary yellow truck with livery ID 0 was placed on `t0_0/marginal:6`, at 14.0 m and 50.5 m from the player. Ambient traffic remained active with 8–14 moving vehicles. Captures use the full viewport.
- Visible triangles in the truck mesh, including its wheels, went from 26,168 to 23,672 near and 19,568 far. Three samples of 180 frame intervals per distance and build averaged 59.78 to 59.02 FPS near and 60.00 to 59.89 FPS far. The scene ran close to the 60 FPS ceiling observed in this setup.
- The distant capture used a 1600 × 913 viewport, 1.25× zoom multiplier and a 0.26 rad camera rotation to keep the same truck in view. The HUD was hidden for the screenshots after recording frame intervals. Two samples of 180 intervals per build averaged 50.47 to 47.58 FPS. The 95th percentile frame interval was 33.4 ms in both builds. Ambient traffic and the two timing windows varied, so the data do not isolate an FPS gain from the truck.
- Evidence and SHA-256 checksums
  - [Before, near](../evidence/truck/2026-12-09-box-livery-wheel-lod/before-near.jpg) `65a2da4cd00237431b5735ee04c342e92691ac02656662da3d50db28543cd7c4`
  - [After, near](../evidence/truck/2026-12-09-box-livery-wheel-lod/after-near.jpg) `1dcbffbb58305c70ed8e9d82afeed275435b33ee7a5b62018776d918f5c6bc2f`
  - [Before, far](../evidence/truck/2026-12-09-box-livery-wheel-lod/before-far.jpg) `b777c9e1cd7a0e318baedf4a82a5c83a858e1516991f6c938d098b466721bd17`
  - [After, far](../evidence/truck/2026-12-09-box-livery-wheel-lod/after-far.jpg) `ab3746d29d5cae9f90ddf8b6a6077740412a124b724877d13c8c8c6e1c397fbe`
- `npm run build`, `npm run verify` and 31 focused Chrome tests passed. The production record validator stopped at the pre-existing missing `docs/art-direction.md` link in `visual-standard.md`.

## Album livery

- 2026-11-27, working tree based on `9984c39`. The box truck and trailer use a full-width slogan strip, with the original logo and brand name above it and the album illustration beside them. The original SVG remains the source of the illustration. Long slogans can wrap to two lines.
- [Ivecó from both sides at maximum game zoom](../evidence/truck/2026-11-27-album-livery-legibility/iveco-iso.jpg), SHA-256 `3c2c41d4da29860de79a3b2c5c6db02d9328041fcc750c609078e45fd57a188d`. Chromium vehicle bench, 1100 × 600 orthographic captures cropped without rescaling, game daylight and fog, half-height 8.1, camera offsets `[42, 50, 42]` and `[-42, 50, -42]`, target `[0, 1.3, -3]`. The build and Chrome livery specs passed.
- 2026-11-26, working tree based on `9984c39`. The box truck and detachable trailer use the same SVG artwork as the album. The original cab stripe remains on the doors, and the cargo panel fits the full artwork without distortion. The approved rig geometry and stage history still apply.
- [Ivecó comparison](../evidence/truck/2026-11-26-album-livery/iveco.jpg), SHA-256 `c3675831d3dc6569f8a2c462aff90b5e1bb33bdfd806750d6af71da65ef6a5ff`. Captured in Chromium with `npm run car:preview -- truck --livery 54 --views side,around7,city --context on` and the same views for `semi --livery 91`.
- `npm run verify` and the Chrome livery specs passed. The production-record validator reported a pre-existing inventory mismatch for `.gitignore`.

## Original production handoff

- Updated 2026-11-15. Base `533ac24` with dirty truck paths (`stylized-truck-car.ts`, `stylized/truck/{cab,constants,draw,surface,materials,front-lamps}.ts`); scoped fingerprint `f2715fb3e8798bc9` (adds `box.ts` and `windscreen.ts`).
- Exact reference model/version: none. This is the existing fictional cab-over box truck. The refinement keeps its identity, dimensions, wheel slots, lights and livery.
- Current stage and approval status: Stages 1 and 2 are approved on round 2 (user, 2026-11-15). The front modernization pass is approved (user, 2026-11-15, "Aprovar frente"). It was authorized before Stage 3, approved at fingerprint `ef2c70d1002b51f0`, and leaves the approved shell untouched. Stage 3 was authorized on 2026-11-15 ("pode começar."); Stage 3 is approved (user, 2026-11-15, "Aprovar estágio 3") at fingerprint `f2715fb3e8798bc9`. Stage 4 was authorized on 2026-11-15 ("Começar estágio 4"). Stage 4 is approved (user, 2026-11-15, "Aprovar estágio 4") at fingerprint `f2715fb3e8798bc9`. All four stages are approved.
- Completed work and observed result:
  - Round 1, [2026-11-15-cab-loft](../evidence/truck/2026-11-15-cab-loft/capture.md):
    - The cab shell is now a closed cross-section loft built like the procedural bus (`stylized/truck/surface.ts`). It replaces the extruded flat profile and the stepped corner bands.
    - The roof edge has a rounded shoulder, the sill tucks in slightly and the rear corners are softened.
    - The wheel arch openings are part of the loft, with a closed return surface and a notched floor.
    - The roof deflector is a loft with rounded shoulders and a curved ramp to the box. It replaces the flat wedge.
    - The front bumper wraps around the cab corners.
  - Round 2, [2026-11-15-cab-door-wheel](../evidence/truck/2026-11-15-cab-door-wheel/capture.md):
    - The truck now uses the approved bus wheel geometry (`getWheelGeometry` from `stylized/bus/materials.ts`). Its own light hand-hole rim is removed.
    - The front cab corners are wider and deeper, now 0.18 × 0.22 m. The bumper corner, the lamp cluster, the grille and the windscreen were refitted to the narrower flat face.
    - The side glass is one rounded opening. Its front edge runs parallel to the windscreen rake, with a vent pane, and it has a rubber frame of real thickness.
    - The door is a rounded shut line that runs over the wheel arch at a constant gap and down ahead of it. It replaces the square seam boxes. The handle is now on the door, near its rear edge.
  - Front modernization, [2026-11-15-front-modern](../evidence/truck/2026-11-15-front-modern/capture.md). New module `stylized/truck/front-lamps.ts`:
    - Slim angular headlamps sit in a chrome bezel with a dark housing. Each has two projector lenses in cups, an L-shaped LED daytime running light along the top and outer edge, and a thin amber indicator along the bottom.
    - A tall trapezoid gloss-black grille has seven slim slats, one of them a chrome accent bar, and a chrome surround.
    - Slim rectangular fog lamps replace the round ones.
    - The lit overlays follow the new lens, light-guide and indicator outlines.
    - The 1990s rectangular lamp stack and the chrome-framed slatted grille were removed, along with their constants.
  - Stage 3 rear and mirrors, [2026-11-15-stage3-rear-mirrors](../evidence/truck/2026-11-15-stage3-rear-mirrors/capture.md):
    - The tail lamps are a chamfered housing with a dark reflector panel. Each holds separate lens blocks with gaps between them: three amber ribs, two red blocks for tail and brake, and a white reverse lamp.
    - The tail, brake, reverse and rear indicator overlays follow those blocks (`tailLensQuads`).
    - The box rear has an aluminium portal frame: corner posts above the lamps and a header over the doors, in a darker tone than the box. The hinges sit on the posts with matching straps on the leaves. Before, the lowest hinge overlapped the tail lamp.
    - The rear underride bar carries red and white reflective tape.
    - The mirrors have rounded heads with a framed glass and a separate wide-angle head below. Two round tube arms replace the square bars.
  - Stage 3 windscreen, [2026-11-15-stage3-windscreen](../evidence/truck/2026-11-15-stage3-windscreen/capture.md). New module `stylized/truck/windscreen.ts`:
    - The windscreen is one piece. It follows the cab surface and wraps about 63 degrees into each rounded front corner.
    - A black frit band with rounded corners frames the glass. The center divider and the square raked frame were removed.
    - The glass and its backing are matching rectangular grids on the surface; black frit caps round the visible corners.
    - The mirror arms now start on the A pillar behind the glass wrap. The wipers sit closer to the glass.
  - Stage 4 in-game validation, [2026-11-15-stage4-ingame](../evidence/truck/2026-11-15-stage4-ingame/capture.md). No code change; the game ran offline on the development server:
    - The truck spawned in normal traffic. It drove through the normal jacking flow and rendered with the approved Stage 3 geometry, the box livery and its paint.
    - Isometric, chase and on-foot views were checked at 10:30, and on-foot front and rear views at 21:30. At night the projector lamps and daytime running light glow, the headlamp beam lights the road, and the tail lamps and reflective tape show.
    - The bus went through the same procedure under the same renderer state for the fleet comparison. The truck reads with the same finish: dark glass, the shared dark wheels, black trim and comparable detail density at the same screen size.
    - Not observed in game: turn signals, reverse lamp, steering lock while driving, and frame time. Shadows were off in the headless session. Wheel sweep at full steer, envelope, caching and lamp overlay contracts are covered by `stylized-truck-car.spec.ts`.
- Pending issues and human review required: none. Known gaps accepted with the approval: turn signals, reverse lamp, live steering and frame time were not observed in game. Nothing has been checked in the game yet; that belongs to Stage 4.
- Next authorized action: none. The work is uncommitted; commits stay with the user. Box side trim, chassis, side guards and fuel tank details were left as they were and were not part of the approval.

## Approval history

| Stage | Status | Human decision, date and source | Reviewed revision and evidence |
| --- | --- | --- | --- |
| 1. Silhouette and proportions | Approved | 2026-11-15, chat: round 1 changes requested ("rodas com pneu não estão corretos, veja o onibus. a cabine e porta estão muito quadrados, estranhos."); round 2 approved ("Aprovar 1–2") | Base `533ac24`, scoped fingerprint `9e13d90d652aab71`; [2026-11-15-cab-door-wheel](../evidence/truck/2026-11-15-cab-door-wheel/capture.md) |
| 2. Surface geometry and topology | Approved | 2026-11-15, chat: same decisions as Stage 1 ("Aprovar 1–2") | Base `533ac24`, scoped fingerprint `9e13d90d652aab71`; [2026-11-15-cab-door-wheel](../evidence/truck/2026-11-15-cab-door-wheel/capture.md) |
| 3. Components, details, and materials | Approved | 2026-11-15, chat: authorized ("pode começar."); windscreen changes requested on the first pass ("o parabrisa frontal está muito veículo anos 90, muito quadrado"); approved after the windscreen revision ("Aprovar estágio 3") | Base `533ac24`, scoped fingerprint `f2715fb3e8798bc9`; [2026-11-15-stage3-rear-mirrors](../evidence/truck/2026-11-15-stage3-rear-mirrors/capture.md), [2026-11-15-stage3-windscreen](../evidence/truck/2026-11-15-stage3-windscreen/capture.md) |
| 4. In-game validation and production integration | Approved | 2026-11-15, chat: authorized ("Começar estágio 4"); approved ("Aprovar estágio 4") | Base `533ac24`, scoped fingerprint `f2715fb3e8798bc9`; [2026-11-15-stage4-ingame](../evidence/truck/2026-11-15-stage4-ingame/capture.md) |

- Approved decisions and their scope: Stages 1 and 2 on round 2 (bench evidence only): the cab loft, the deflector, the wrapped bumper, the shared bus wheel, the rounded raked side glass and the door over the arch. Stage 3 approved on 2026-11-15 ("Aprovar estágio 3"), fingerprint `f2715fb3e8798bc9`: block tail lamps with matching overlays, rear portal frame, reflective tape, rounded mirrors on A-pillar arms, and the one-piece wraparound windscreen with frit. Front modernization approved on 2026-11-15 ("Aprovar frente"), fingerprint `ef2c70d1002b51f0`, [2026-11-15-front-modern](../evidence/truck/2026-11-15-front-modern/capture.md): projector headlamps, L-shaped daytime running light, strip indicator, trapezoid grille and slim fog lamps. The 1990s lamp stack was rejected by the user ("o conjunto ótico parece dos anos 90"). The user's request on 2026-11-15 in chat: "utilize a skill car-rig para aprimorar a construção procedural do caminhão no jogo, igual fizemos com o ônibus".
- Rejected approaches, who rejected them, and why (user, 2026-11-15):
  - The truck's own light hand-hole rim was rejected; the user said to look at the bus wheel.
  - The flat two-pane raked windscreen with square corners and a center divider was rejected as "muito veículo anos 90, muito quadrado".
  - The square door and side glass made of straight seam boxes, and the tight front corners, were rejected as "muito quadrados, estranhos".

## Reference sources and implementation

- Reference photos: none. The benchmark is the current procedural bus (`stylized/bus/surface.ts`, `stylized/bus/shell.ts`, `stylized/bus/materials.ts`).
- Files created and modified:
  - Created `stylized/truck/surface.ts`, `stylized/truck/front-lamps.ts` and `stylized/truck/windscreen.ts`.
  - Modified `stylized/truck/cab.ts`: shell, deflector, bumper, mirror arm, side glass, frame and door shut line.
  - Modified `stylized/truck/constants.ts`: lamp, grille, windscreen and window positions; dead constants removed.
  - Modified `stylized/truck/draw.ts`: unused helpers removed.
  - Modified `stylized/truck/materials.ts`: own wheel geometry and wheel palette removed; `rearFrame` and `tape` colors added.
  - Modified `stylized/truck/box.ts`: tail lamps, rear portal frame, hinges and reflective tape.
  - Modified `stylized-truck-car.ts`: bus wheel import, slots passed to `addCabWindows`, `addCornerSteps` dropped, head and front blinker overlays from `front-lamps.ts`.
- Geometry architecture:
  - The cab loft uses `loftClosedSections` with explicit flank normals and an up-facing top row. Its lower rows run from the arch outline to a 1.40 m split, as on the bus.
  - The side glass, frame and door are drawn from a single layout (`cabSideLayout`).
  - The bus module owns the shared wheel geometry and disposes it. The truck no longer disposes a wheel geometry.
  - The box body, chassis, rear doors, arches and livery modules are unchanged.

## Validation and evidence

- Triangle count, whole rig through `getStylizedRigModule('truck').build` in a Node bundle:

  | Revision | Triangles | Draw calls |
  | --- | --- | --- |
  | Before this work | 22,026 | 14 |
  | Round 1 | 22,908 | 14 |
  | Round 2 | 19,394 | 14 |
  | Front modernization | 18,982 | 14 |
  | Stage 3 rear and mirrors | 19,718 | 14 |
  | Stage 3 windscreen | 25,256 | 14 |

  For comparison, the bus measures 38,528 triangles and 14 draw calls by the same method. Scene frame time was not measured.

  Round 2 includes 8,880 wheel triangles across six wheels. The spec cap is 35,000.
- Round 2 tests: `stylized-truck-car.spec.ts` and `stylized-bus-car.spec.ts` passed together, 40 of 40, and `npm run verify` passed.
- `stylized-normals.spec.ts`: the truck passed. charger69, shogun and tofu86 failed the NaN/zero-length check; their files were not touched in this work.
- Known visual defects: none seen on the bench. The wheel, door over the arch, glass corners, bumper corner and deflector side were checked at close range.
- Captures: [2026-11-15-cab-loft](../evidence/truck/2026-11-15-cab-loft/capture.md) (changes requested) and [2026-11-15-cab-door-wheel](../evidence/truck/2026-11-15-cab-door-wheel/capture.md) (approved for Stages 1 and 2).
- Reproduction metadata: see the capture notes.
