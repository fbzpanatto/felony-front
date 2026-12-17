---
name: car-rig
description: >-
  Create, refactor, or visually polish procedural Three.js vehicle rigs for Felony Grid: trucks, buses, ambulances and vans (passenger cars are Tripo GLBs, see instalar-glb). The construction reference is the Porto Norte pilot reference car (`.phase-notes/pilot-src/reference-car.js`): a body section table, surface functions (`crown`, `flank`, `sideOffset`) sampled into welded face grids with analytic flank normals, fascias joined to the flanks, recessed lamps, its own wheels, flat-shaded double-sided materials. No GLB. Use for new heavy vehicles or vans, rebuilding an old rig to the pilot look, and fixes to existing procedural rigs.
---

# Car rig — built like the pilot reference car

The Porto Norte pilot is the art direction of the game ([Art direction](../../../docs/art-direction.md)); the pilot reference car (a 90s rally hatch) is the construction model. Source: `.phase-notes/pilot-src/reference-car.js` (pilot module `createEscort`); its game port was deleted on 2026-11-23 when the escort type moved to a GLB (recover `stylized/escort/pilot-geometry.ts` from git history if needed; it ran at scale 1.28). When an older rule in this skill, in `references/` or in a memory disagrees with how the reference car is built or looks, follow the reference car and fix the rule.

Scope (user, 2026-11-23): passenger cars and the motorcycle are Tripo GLBs installed with [instalar-glb](../instalar-glb/SKILL.md). Trucks, buses, the ambulance and vans stay procedural, because liveries are code on a procedural body and need a texture bake on a GLB. Inside this scope: no GLB skins, no Tripo meshes, no GLB section overlays. The game has only the isometric camera (third-person and hood views were removed, user 2026-11-23); judge vehicles from it, driving and on foot.

For each repaintable GLB install or revision, apply a contrasting workshop color to the loaded car, inspect seams and lamp, glass and decal edges from the front, rear and side, then restore the factory finish. Trace residual pigment to the albedo and mask before changing coverage. Use the [GLB repaint acceptance check](../instalar-glb/SKILL.md#repaint-acceptance-for-new-and-revised-cars) for the full procedure.

## Production records

Before continuing vehicle work on a vehicle that has a record, read [Vehicle production](../../../docs/vehicle-production/README.md), the [handoff protocol](../../../docs/vehicle-production/handoff.md) and that record. A new vehicle, or one without a record, needs none unless the user asks for staged review; build it in one pass and show the renders.

When a record exists:
- Update the vehicle record, tracker status and evidence at a stage boundary or handoff.
- Never advance a stage without explicit human approval tied to the reviewed revision. Never infer human approval from silence, passing tests or agent judgment.
- Preserve approved decisions and rejected approaches across sessions.
- Stop when the current authorized stage is complete.

This directory is authoritative. Claude entry points are relative symbolic links to these files. Edit only this source and run `node tools/vehicle-production/validate.cjs` after changing it.

## The construction model

Read `reference-car.js` before building; reuse its functions in the new rig's own module (`stylized/<type>/`), adapted to the vehicle's dimensions.

| Reference car piece | What it does | Copy for a new car |
|---|---|---|
| `bodySection(z)` + `sectionZ` | Table of stations along the length: half width, roof/deck height, sill height. | Write the car's own table from its side and top profile. This is most of its identity. |
| `crown(u, z)` | Top surface across the width: rounded quarters and a bevel near the edge. | Same function, the car's own bevel. |
| `flank(z, y)` | Side surface: lower tuck, shoulder, wheel flare (`exp(-d^4)` around each axle), sill skirt, blend into the nose and tail returns. | Keep the terms; tune their sizes to the car. |
| `sideOffset(x, z)` | Plan taper of the ends. | Same. |
| `archEdge`, `sideRow` | Arch outline and fixed level fractions per station, so rows follow the arch without rippling. | Same level list idea; stations dense around each arch. |
| `grid`, `face`, `paintShell` | Faces sampled from the surface functions; vertices welded by position, analytic `flankNormal` kept on the flanks, flat shading elsewhere. | Same. Never `computeVertexNormals` on the welded paint shell. |
| `makeCabin`, `windowPanel` | Glass and pillars sampled on the same surface, apertures as panels with frames. | Same. |
| `makeFascia`, `joinFascia`, `recess` | Nose and tail fascias stitched to the flank edges; lamps and grille set into recesses with walls. | Same. |
| `makeWing` | Spoiler or roof parts as their own small surfaces. | Only if the car has one. |
| `tireGeo`, `makeWheel`, `deformTread` | Tire, rim, brake disc, tread that flattens under load. | The car's own rim design; keep the tire build. |
| Materials | `paintProps` (roughness 0.29, metalness 0.11), `part(color, roughness, metalness)` for trim, lamps, glass and rubber; all `flatShading: true`, `DoubleSide`. | Same values; colours from the car. |

In the game the rig module builds the template once and clones it per vehicle, collects wheel pivots before re-parenting them, keeps lamp and blinker overlays, and registers in `stylized/registry.ts` like `ESCORT_PILOT_MODULE`.

Order of work:
1. **Section table and profiles.** Stations, half widths, roof and sill heights. Nothing else yet.
2. **Paint shell.** Crown, flank, ends; render `flat`, `photo34`, `rear`, `third`; fix the silhouette here.
3. **Arches and wheels.** Arch outline, stations around it, tuck and steering clearance.
4. **Cabin, fascias, lamps, details.**
5. **Test and render** (see **Verify**).

Existing rigs built another way (bus/van/truck lofts, `cruiser`, `compact89`, `passenger/`, `loft/`, `facet/`, GLB skins) are old constructions. Rebuild a car to the Escort construction when the user asks for that car; do not start new work from them.

### Body volume — no shoebox

A car body is never a set of flat sheets. The hood, the doors and the flanks have real curvature and real creases, built as small terms in the surface functions. They add volume without changing the silhouette or the proportions: the end profiles and `halfWidth` envelope stay the identity, and every volume term is a few centimeters. Adding rows, columns and faces for this is expected; spend them where the surface bends and keep flat areas coarse, then report the measured triangle count.

- **Hood.** At least a crown across the width plus a deliberate design: a raised centre panel or power bulge bounded by two beveled creases that converge toward the cowl, and a shallow channel or fender ridge outside each crease (build it as a term in `crown`, as the Escort's bevel is). The lift fades to zero at the nose roll and the cowl. Give the grid a column on each side of every crease (about 2 cm apart) so the bevel stays sharp, and a few columns across the crown.
- **Door section.** Below the belt the flank is convex, not vertical: `halfWidth` peaks at a character line a little under the belt, turns in a few centimeters above it toward the belt (shoulder) and tucks in more toward the sill (rocker). Put the character line as a real step or bevel (1–2 cm over 2–3 cm of height), with a shell row on each side of it so it reads as a crisp crease, plus optionally a second, softer lower crease.
- **Length-wise volume.** `halfWidth(y)` alone makes every station identical, so the flank reads as an extrusion. A fender swell `halfWidth(y, z)` needs its own flank columns at regular z stations through the fender; sampled only on the arch outline points the grid is skewed and the fenders wrinkle (cruiser, 2026-11-17, removed). Until a rig has those stations, get the fender volume from a proud painted arch lip and the door section.
- **Trunk and roof.** The trunk lid and roof carry a crown across the width as well; the trunk lid may end in a small lip or ducktail.
- **Ends follow the real fall lines.** Read the nose and tail off the side and top references, never as vertical walls. Above the bumper the nose face leans back and the hood rolls down onto it, so the lamps sit on a sloped face; below, the bumper is its own volume standing proud. In plan the nose and tail taper: give the end corners a radius close to their depth (a quarter or more of the half width on a sporty car). At the tail the trunk lid ends in a lip that overhangs a recessed tail panel (a profile step that briefly moves back as y rises), the lamps sit on that panel, and the rear fenders swell into hips wider than the doors.
- **Sill.** A side skirt is a proud band along the sill between the arches, not a painted stripe; it gives the flank a base and a shadow line.
- **Lower loft rows at fixed heights.** Once the door section curves, never interpolate the lower loft rows from each arch column's floor to the split (the van's `lerp(floor, split, t)`): every column samples the curve at a different height and the fenders ripple. Use one set of row heights for the whole ring and clamp each arch column to its floor (`Math.max(floor, y)`); the collapsed triangles are dropped by `PartBin.build`.
- **Parts on a leaning face.** Build lamp, grille and plate parts around the origin facing +z, tilt them by the face lean and seat them at `endZ(x, y)` (`faceMount`/`onFace` in `cruiser/ends.ts`); a box at a fixed z sinks into a leaning nose.
- **Skins over a creased surface reuse the shell's rows and columns** (the PMESP hood in `cruiser/police.ts` takes `shellRowHeights` and `endSectionX`); an even grid of its own cuts through the creases. Texture decals that cannot share the grid are bent onto the surface (`cruiserFlankDecal`, `cruiserHoodDecal`) and keep a few millimeters of lift.
- **Parts follow the volume.** Seams, handles, mirrors, glass and lamps take their x from the same functions; livery decals either sit on a band kept flat on purpose or are sampled on the surface like `flankPatch`.
- Check it in `around` views and with silver paint: highlights must bend across the hood creases and break along the door character line. A body that shades as one flat tone per side is still a shoebox.


## What to skip unless the user asks

- Reference research beyond one quick lookup of the real car's length, wheelbase and tire size (see **Which source decides**).
- The eight-view blueprint, IoU, `prep-refs.py` ([blueprint](references/blueprint.md)).
- Stage records and evidence folders for a vehicle without a record.
- LOD and migrations ([migration](references/migration.md)).
- The long close-range polish list ([finish details](references/finish-details.md)); use it when the user asks for detail work or reports one of those defects.
- GLB skins and Tripo meshes are not used at all ([GLB skin](references/glb-skin.md) is history only).

## Input

- A name alone ("um carro como o Escort", "um Gol quadrado") is a complete request: pick a recognizable version, say which, and build.
- User photos decide the look. Read from them the end profiles, the belt and roof heights, the lamp layout and the paint layout; nothing more is needed to start.
- In pt-BR, "setas" are turn signals and "faróis" may mean any lamp, rear included.
- For an existing vehicle, the current code and the user's screenshots define the target; keep its dimensions, wheel slots, lights, livery, cache and registry.

### Which source decides

| Decision | Source |
|---|---|
| Existing vehicle dimensions, collision, wheel slots | `CONFIG.VEHICLES`, the rig and its spec |
| New real car: wheelbase, tire size | Published data for that version, scaled to the game length |
| Shape, lamps, paint | User photos, then common photos of the car |
| Finish and material response | The pilot reference car (`reference-car.js` materials), then [Art direction](../../../docs/art-direction.md) |

Axle positions: `spare = 1 - wheelbase / real length`, `front share = front overhang / (front + rear overhang)`, `FRONT_AXLE = 0.5 - spare * front share`, `REAR_AXLE = 0.5 - spare * (1 - front share)`. Mirror every `CONFIG.VEHICLES` change in `felony-backend/src/seed/catalog.data.ts`.

## Finish floor

Short list, applied to every vehicle:
- **Character lines are geometry.** A crease is a step or bevel in a surface function, not a drawn black line. Shut lines are real grooves about 4 mm wide in low-contrast graphite, closed around each panel; from the iso camera they must vanish, never read as black lines.
- **Bumpers are volumes** that wrap the corner and stand proud of the end face; the lamp face sits a few centimeters behind them.
- **Lamps sit in openings** with walls, a floor and glass set behind the face. A lens laid on the face reads as glued on.
- **Glass follows the body.** Sampled on the surface, with frame and backing; never a flat raked pane over a curved cab.
- **Arches frame the wheel**: concentric, even gap, tire outer face inside the body width.
- **Nothing floats, nothing is open** from a low angle.
- **No real brands** on cars: no emblems, model names or badge shapes. Fleet liveries already in the game (van brands) stay. Change two or three visible details from the real car (wheel face, lamp graphic, grille pattern) and say which.
- **Every car is its own.** Do not reuse another rig's lamps, grilles, wheels or bumpers; heavy vehicles reuse the bus wheel.

## Technical traps

- For civilian vehicles taken by police, test both a distant parked cruiser and a cruiser taken by the player. Trace selection in `FootPursuit` and ownership in `StreetPolice`. Verify that the civilian car resumes pursuit with its own performance and visible flashing roof lights. Calling `attachCivilianSiren` directly in a factory test does not exercise the handoff. Keep the player vehicle out of traffic during the transfer.
- Keep a shared painted ground contact tagged `isBlob` on each vehicle root. Keep the occupied vehicle’s dynamic shadow across quality tiers. Pass the player through gameplay and challenge renders. Supply traffic and police to `graphics/traffic-shadows.ts` during gameplay, including on foot. Exclude the player from pooled hulls.
- Let `graphics/shadow-cache.ts` attach the proxy from `vehicles/shadow-proxy.ts` lazily. Hide the contact during projection and restore it on exit or vehicle swap. Keep proxy meshes hidden outside the shadow pass. Preserve the body and wheel caster sources for proxy creation.
- Check `shadow-cache.spec.ts` and `shadow-proxy.spec.ts` when changing vehicle roots or ownership. Check for duplicate contact and stale silhouettes. Reuse composed depth while the player, wheels, proxies, traffic, police and static projection are unchanged. Moving vehicles should reuse the cached city depth. Compare the painted body in sunlight and under a building or tree with the same camera and lighting.
- In `graphics/shadow-cache.ts`, compare world matrices after transforms update. Invalidate on a new vehicle, proxy completion, motion, sun or static-map changes. Speed alone misses suspension, steering, teleportation and swaps. With the city and all casters stationary, verify that depth copies stop after warm-up and that the first movement updates its shadow immediately. Test exit, re-entry and quality transitions in WebGL.

- Rings with collapsed points (cabin of zero height, wheel-well columns away from the arch) make degenerate triangles; run `dropDegenerate` before `toCreasedNormals`, or the normals spec finds zero-length normals.
- `THREE.MathUtils.smoothstep(x, a, b)` returns 0 when `a > b`; use ascending bounds and invert the result for falling ramps.
- A horizontal-section loft needs a row at every height where an end bends: nose roll, hood, cowl, windscreen roll, rear drop, roof shoulder. A hood between two coarse rows turns into one flat facet.
- Every ring of a loft has the same point count, or the loft tears.
- At the seam between an end and the flank, give the end's edge column the flank's normal, or a shading line runs down the corner.
- A closed ring that includes a hidden floor shares its corner vertex with the visible side and shades it dark. Add a 1 mm step at that corner.
- Rounding a corner shrinks the flat end face. Refit everything placed on it (lamps, grille, screen frame, mirror arms), and take side parts' ends from the flank edge function.
- A bumper with a proud face moves the nose to the length limit. Keep the thickest stack inside `len / 2`. Roof parts count toward the height envelope. A push bar needs the nose face set back (`FRONT_EDGE` in `cruiser/dims.ts`), and a light bar needs the roof ratio lowered so the bar top stays at the spec height.
- Moving an axle moves the arch: recheck seams and livery near it. Measure the tuck per axle.
- Geometry is built once and cached (`AssetCache`); never rebuild on reset or dispose cached geometry. `PartBin.add` deindexes; check normals after it, and never call `computeVertexNormals` on the merged result.
- The registry keeps the last module listed for a type; check which one is live before editing.
- `DoubleSide` hides an inward-wound shell: it shades fine, but trims lifted along the vertex normal (window frames, shut lines) sink under the paint. Check that the triangles face outward before lifting anything.
- Pick glass apertures per grid cell (station range × row band above the belt), not by centroid and normal tests: then the aperture edges follow straight grid lines and a frame ribbon on the boundary edges stays clean instead of stair-stepped.

### Effects on graded roads

- Use the shared exhaust path in game/nitro-exhaust.ts after the vehicle mesh follows the road. Keep flame jets attached to the exhaust anchors. For free particles, account for the horizontal render origin and the particle floor exactly once. Check alignment from behind while accelerating uphill and downhill.
- Test nitro at low frame rates. The exhaust jet must be visible on its first rendered frame even when the frame delta exceeds the hold time. Evaluate the active pulse before reducing its timer. Verify the jet detaches after boost ends. Smoke alone does not establish that the flame rendered. See `graphics/nitro-flame.spec.ts`.
- In Organic City, compare the same car on level pavement, the SP-123 and Campos after teleporting. Check each tire mark against the road slope and smoke against the wheel contact. Verify that the dynamic shadow follows the occupied car at altitude through quality changes and that the contact returns on exit. Preserve the current particle and shadow budgets. See [elevated roads](../lugar-real/SKILL.md#effects-on-elevated-roads).

## Verify

```bash
npm run car:preview -- <type> --views flat,photo34,rear,third,thirdNear,around1,around3,around5,around7
```

Then the car in the city, under the game sky, next to real buildings:

```bash
npm run car:preview -- <type> --context on --views city,street
```

Images land in `tools/car-preview/out/`; open each one. In the context render the car must not read glossier, more saturated or busier than the facades behind it. Render once in silver or light paint too: dark paint hides dents. Zoom on lamps and arches with `--views cam --cam az_el_dist_fov_targetY_targetX_targetZ`. Bench renders are previews; the user judges the vehicle in the game.

Then the spec and the build:

```bash
npx ng test --watch=false --browsers=ChromeHeadless --include='**/stylized-<type>-car.spec.ts'
```

```bash
npm run verify
```

If Chrome is not found, set `CHROME_BIN=/usr/bin/google-chrome`. Large vehicles keep their spec `TRIANGLE_CAP` (van 30,000, truck 35,000); give a new vehicle a cap in the same range and report the measured count.

When other uncommitted work breaks the build, render and test in a scratch clone of `HEAD` with only this vehicle's files copied in and `node_modules` linked.

Report briefly: what was built, which views were looked at, triangle count, what is still weak. Propose commits; the user runs them.
