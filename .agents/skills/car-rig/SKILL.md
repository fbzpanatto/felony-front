---
name: car-rig
description: >-
  Create, revise and review Felony Grid vehicle rigs. Use for art direction, sports liveries, materials, wheel fit, glass, spoilers, procedural geometry and integration with the GLB installation and Tripo view skills.
---

# Car rig

Read [ARTE](../arte/SKILL.md) for the in-game Anime finish and use the [Porto Norte benchmark](../../../docs/vehicle-production/visual-standard.md#pilot-reference-car-benchmark) for procedural proportions and visual detail. Start with the vehicle’s registered rig in `stylized/registry.ts`. Keep its construction method unless the user requests a conversion.

For new GLB vehicles, prepare [Tripo views](../vistas-tripo/SKILL.md) and follow [the installation and texture standard](../instalar-glb/SKILL.md#mandatory-car-texture-standard). This also applies to GLB vans, buses and motorcycles. The procedural construction sections below apply only to geometry generated in code.

## Vehicle art direction

- Use **Lancia Delta, Escort, Bavarian, Kaido, Nissan 350Z and Flower Esprit** as the sports livery references. Compare the closest installed examples at driving distance and from both sides. Use the target car’s own wheel centers, beltline, panel breaks and rear arches to place original graphics. Keep the main color blocks readable in traffic. Check that stripes meet across doors and bumpers and that any lettering reads correctly on both sides.
- Keep manufacturer badges, real sponsor names, external model names and copied logos off the paint. Use original markings when the design calls for them. Preserve existing fleet identities during unrelated repairs.
- Match Bavarian and Kaido for body sheen, smoked glass and wheel finish. Use neutral metallic rims and lips by default. **Add colored rim lips only when explicitly requested by the user**, even if a reference has them. Keep existing approved details on revisions. A contrasting hood or custom glass tint belongs to the individual design.
- Choose one fixed finish (Bavarian) or four selectable paints (Sedan Urbano). A multicolor graphic can be one fixed finish. Ship 1024 × 1024 maps and share the atlas across selectable colors. Verify that switching paint keeps draw calls and triangle counts unchanged.
- Review the rear deck under the wing, both window seals at the doors and the bumper returns at the arches. Follow the [surface repair checks](../instalar-glb/SKILL.md#surface-repair-checks) for defects.

For each repaintable GLB install or revision, apply a contrasting workshop color to the loaded car, inspect seams and lamp, glass and decal edges from the front, rear and side, then restore the factory finish. Trace residual pigment to the albedo and mask before changing coverage. Use the [GLB repaint acceptance check](../instalar-glb/SKILL.md#repaint-acceptance-for-new-and-revised-cars) for the full procedure.

## Production records

Before continuing vehicle work on a vehicle that has a record, read [Vehicle production](../../../docs/vehicle-production/README.md), the [handoff protocol](../../../docs/vehicle-production/handoff.md) and that record. A new vehicle, or one without a record, needs none unless the user asks for staged review; build it in one pass and show the renders.

When a record exists:
- Update the vehicle record, tracker status and evidence at a stage boundary or handoff.
- Never advance a stage without explicit human approval tied to the reviewed revision. Never infer human approval from silence, passing tests or agent judgment.
- Preserve approved decisions and rejected approaches across sessions.
- Stop when the current authorized stage is complete.

This directory is authoritative. Claude entry points are relative symbolic links to these files. Edit only this source and run `node tools/vehicle-production/validate.cjs` after changing it.

## Procedural construction

For procedural rigs, use the pilot rally hatch in `.phase-notes/pilot-src/reference-car.js` as the construction example. Adapt its surface functions to the vehicle dimensions in `stylized/<type>/`.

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


## Interior for the driver view (key 5)

Each car has its own interior in `src/app/services/vehicles/cockpit/<type>.ts`, listed in `cockpit/cabins.ts`. Use `cockpit/bavarian.ts` (parts) and `cockpit/bavarian-art.ts` (pictures) as the example, and `cabin-kit.ts`, `cabin-paint.ts`, `dials.ts`, `instruments.ts`, `windscreen.ts` and `mirror.ts` for shared parts. A type that is not listed keeps the hood view on key 5. `graphics/cockpit-camera.ts` mounts the cabin on the car the player drives and gives the car back on every way out.

- Measure the inside of the body first by casting rays against the loaded GLB: windscreen base and top, side glass, belt, pillars, roof and rear glass. Imported bodies can be closed by a flat deck at belt height. `openDeck` clears its depth without changing the shared geometry.
- Take the dash layout and seat shape from the real car. Take everything else from the game. The first Bavarian interior was accurate and got rejected as generic: smooth single-color surfaces, stock dials and an FM radio could belong to any 3D car. Decide the car's story before modeling. The Bavarian is a stripped street racer, so it has bare doors, a cage, switches and a pull strap.
- Paint each large surface by hand on the car's sheet (`painted`, `strokes`, `CabinBin.paint`) with seams, bolts, scuffs and labels. A plain color is only for small trim and dark padding.
- Carry the outside paint and graphics onto the doors, pillars, roof skin and seat stripe. `dress(color)` repaints them, and the flank seen in the door mirror, for every workshop color. Check a dark, a light and a red car.
- Use the HUD's language on the instruments: Russo One slanted lettering, lime arc and gear plate, white needle, red limit, the mountain mark on the hub. Labels are in Portuguese.
- Add something that moves with the driving, such as shift lights, ribbons that swing with the push of the car or hills that turn in the mirrors.
- Mirrors are pictures (`mirror`): a panorama that scrolls with the heading, the road, up to two real cars that follow, and a fixed frame with the rear window, the cage, the wing or the car's flank. The panorama has to match the sky outside. `graphics/cabin-surroundings.ts` picks hills or towers from the painted sky and the place, and a place without buildings counts as hills. Keep the frame clear of the height where cars appear, or it hides the light bar of a patrol. A real reflection needs another scene pass and the batch culler only follows the main camera. Seat the door mirror on the housing's own face, found by rays, and tilt it to match.
- Keep the road open. Seat the eye far enough forward for the roof edge to leave the view, hide the cage legs against the pillars and put no bar across the windscreen. Compare how much sky and road each part covers before adding it.
- Show each reading once. While the dash is in view (`dashInView`), the on-screen speedometer hides everything except its alerts, and hands speed unit, nitro and bodywork to the dash through `dashReadings`. A new instrument on the screen needs a place on the dash too.
- Let the car react. `windscreen.ts` cracks the glass in stages as the bodywork drops, first away from the driver's line to the road, and clears it after a repair. The cabin rattles after a blow while the eye stays still, and reduced motion turns that off.
- Read the names on the screen, not in the picture. The driver sees only the near half of the glovebox, and the wheel rim covers the left edge of the center stack.
- Measure what the wheel rim hides from the eye. Dials, shift lights and paddles have to fit inside the opening it leaves. Glare on the windscreen ends above the horizon, and nothing painted crosses the road.
- The bench is brighter than the game. Judge color in the game: `cabinMaterial` adds bounced daylight, without which red, silver and lime turn navy in the shade.
- Attach the cabin to `chassisPivot`. A new child of `car.body` rebuilds the shadow proxy. Hide the glass with `layers`, since `visible` changes the proxy too. Keep `castShadow` off.
- Draw order is car, opened deck, cabin, world (`SHELL_ORDER`, `CABIN_ORDER`), so the world skips the pixels the cabin covers. Set `renderOrder` on meshes only: the order of a `Group` outranks every mesh outside it, and the deck then hides the floor and seats.
- `cabinMaterial` lets the sun and the lamps outside (`cabinLamps`) in through the glass only, past the roof, the belt line, the pillars and the mirror, so the patches slide as the car turns. Its pillar, belt and mirror positions are the Bavarian's: make them arguments when the second car gets an interior. Give it the car's own roof plate. Dark suede barely shows sunlight, so check with the sun off, normal and very strong. It is a Lambert material on purpose: the PBR one cost about 2 ms more per frame at 720p on an integrated GPU and looked less painted. Add the nearest parts to the bin first.
- Check the front view, both side glances and a look down, by day, at night and at low sun. Then drive in the open world and in a challenge, switch through keys 1 to 5, leave the car and return.
- Compare the frame cost with the hood view on the same spot by timing repeated `post.render` calls that end in `readPixels`. Frame intervals are capped by the display and hide the difference.

## What to skip unless the user asks

- Reference research beyond one quick lookup of the real car's length, wheelbase and tire size (see **Which source decides**).
- The eight-view blueprint, IoU, `prep-refs.py` ([blueprint](references/blueprint.md)).
- New LOD implementations and migrations. Always verify existing near and distant rendering after a GLB revision.
- LOD and migrations ([migration](references/migration.md)).
- The long close-range polish list ([finish details](references/finish-details.md)); use it when the user asks for detail work or reports one of those defects.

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
| Shape and lamp layout | User references and the target vehicle’s proportions |
| Paint and graphics | User brief and the [sports livery references](#vehicle-art-direction) |
| Finish and material response | Bavarian and Kaido for GLBs, pilot materials for procedural surfaces |

Axle positions: `spare = 1 - wheelbase / real length`, `front share = front overhang / (front + rear overhang)`, `FRONT_AXLE = 0.5 - spare * front share`, `REAR_AXLE = 0.5 - spare * (1 - front share)`. Mirror every `CONFIG.VEHICLES` change in `felony-backend/src/seed/catalog.data.ts`.

## Finish floor

Use these construction details for procedural vehicles. For GLBs, inspect the same visible transitions with the installed materials and lamp overlays.
- **Character lines are geometry.** A crease is a step or bevel in a surface function, not a drawn black line. Shut lines are real grooves about 4 mm wide in low-contrast graphite, closed around each panel; from the iso camera they must vanish, never read as black lines.
- **Bumpers are volumes** that wrap the corner and stand proud of the end face; the lamp face sits a few centimeters behind them.
- **Lamps sit in openings** with walls, a floor and glass set behind the face. A lens laid on the face reads as glued on.
- **Glass follows the body.** Sampled on the surface, with frame and backing; never a flat raked pane over a curved cab.
- **Arches frame the wheel**: concentric, even gap, tire outer face inside the body width.
- **Nothing floats, nothing is open** from a low angle.
- **No real brands** on cars: no emblems, model names or badge shapes. Fleet liveries already in the game (van brands) stay. Change two or three visible details from the real car (wheel face, lamp graphic, grille pattern) and say which.
- **Model-specific shapes.** Adapt the lamps, grille, spokes and bumpers to the vehicle while reusing the shared wheel kit, materials and caches.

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

For GLBs, use the [loaded rig checks](../instalar-glb/SKILL.md#9-check) and inspect the car in Organic City. Confirm the GLB has loaded before judging the body or counting calls. Check the fixed design in traffic, the garage and CarDex. Test all four paints on selectable models.

For procedural rigs, use the following previews.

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
