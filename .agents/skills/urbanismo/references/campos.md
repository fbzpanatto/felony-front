# Campos do Jordão in Felony Grid

Paths start at the project root. Town runtime files below live in `src/app/services/places/campos-town/`. Generation and world checks live in `tools/places/campos-town/`. Confirm Organic City and load the relevant Campos sectors before playtesting.

## Width and turning clearance

- The minimum for an ordinary Campos through lane is **5.94 m per lane**, inherited from the narrow two-way SP-123 approach. This is a game design constraint. Follow `LANE_WIDTH` in `src/app/services/places/real-road/real-road.ts`, `TOWN_WIDTHS` in `town-pack.ts` and the summit reference in `check-rails.cjs`. Investigate any disagreement before changing the baseline. Preserve dedicated ramps, split carriageways and roundabouts.
- Check actual sections after smoothing, widening and corner cuts. Measure perpendicular to the local tangent and check the closest segment between samples. For two-way single-lane approaches, compare centerline to edge paint and separately to the physical wall. On multilane approaches measure individual lane boundaries. Exclude the edge inset and gutter. State whether distances use line centers or clear space between paint edges.
- Regression example — Rua João Tranchesi at Rua Antônio Alves Souza, node `2721141036` to `2377098373`, tile `t_6_-4`. The acute crossing needed clearer approaches while preserving four exits. The subsequent concern was the inside bend. Width met the minimum, so the second review kept the geometry and added `checkTranchesi` in `check-heavy.cjs`.
- The general turn sweep selects particular avenue junctions. Confirm the reported curve has its own coverage. Read truck and bus dimensions, steering and wheelbase ratios from `src/app/models/constants.ts` and `src/app/models/vehicle.ts`. Sweep both sides of the body and collision probes. Check steering feasibility, lane containment and barriers independently. A fixed arc establishes one possible trajectory. Verify live steering, trailer articulation when applicable and AI behavior separately.

## Source of truth and checks

- Change surveyed geometry through the offline source, including `street_cleanup.py` for local alignments. Preserve node identities and grades where possible. Regenerate using cached inputs and review changed tiles, seams and manifest. Keep the SP-123 portal as the only external access. For survey imports and regeneration details consult [lugar-real](../../lugar-real/SKILL.md) when available.
- Check `town-road.ts`, `town-turns.ts`, `town-corners.ts` and `town-walls.ts` together. Compare barrier endpoints across all loaded tiles. Test driveways and park openings against collision. Use `town-grade.ts`, `town-deck.ts` and `check-junction-grade.cjs` for unexpected wheel lift.
- Run `node tools/places/campos-town/check-world.cjs` from the repository root. It prepares the world and walls before heavy-vehicle checks. Running the full turn suite with only the reported tile loaded produces unrelated failures. Inspect the failing site before attributing a failure to the edit.

## Kerb smoothness

- Baseline before you edit: `node tools/places/campos-town/scan-kinks.cjs 0 --json` writes `tools/places/campos-town/out/kinks.json`. Copy it outside the project and compare by location afterwards.
- Inner kerbs on mid-block bends are opened in `town-cross-sections.ts` (`roundInnerKerbs`), which runs from `town-road.ts` on all runs, including context spans, before `TownCorners.add`. The disc radius, reach, maximum push, fade and blend constants sit at the top of that file. A larger disc rounds more but adds wiggles, so re-measure after any change.
- Junction returns and island noses are built in `town-corners.ts` `finish` and `bend`. `NOSE_REACH`, `NOSE_WIDTH` and `NOSE_TRIM` control nose rounding; `HAIRPIN_TRIM`, `HAIRPIN_WIDTH` and `HAIRPIN_REACH` recede the noses of long tapered hairpin islands. Junction returns run straight and then fillet with equal legs, so they no longer hook. Outward kerb spikes at through-junction nodes, where the Hermite curve turns sharply in its last metre and the lerped section tangent misses it, are still open. Changing the section tangent breaks the tile-seam edge match.
- Where a dual carriageway meets a wider avenue (Yamaguchi and Tamagushi into Avenida Doutor Januário Miraglia at 506,-494), `alignSplits` in `town-alignment.ts` eases each one-way half out to the avenue edge over 32 m. Without it the south kerb dents in an S and the island nose pinches. It also eases three parallel splits (-782,-1421; 4172,-3643; 4285,-3680) and skips `ENTRANCE_SPLIT`. Police routes pass through the original node via `pack.anchors`. It runs in the `TownPack` constructor, so the server's world build gets the same axes.
- Debug a specific nose by logging, for each trim attempt, which `bend` exit rejected it. Strip the logging before running `check-world`. A failed radius probe on a narrow fork means the paving reach is too short. It does not mean the cut is wrong.

## Cleaning the road graph

- `leftovers.py` runs last on the sampled roads in `build.py`, before terrain. It calls `twin_streets.py` (reviewed spare links, streets surveyed twice, small rings, medians) and `shared_forks.py`. `street_net.py` holds the graph and the easing of bends, slopes and folds. The reviewed list raises an error when the survey changes, so recheck the junction instead of deleting the entry.
- A moved junction keeps its survey id. A new junction on a sample needs a positive id, because the validator requires exactly two arms on negative ids.
- The street manifest is built before the cleaning, since a pair of one-way lanes can become one two-way street. Ways that lose all their edges must leave the manifest.
- A grass sliver inside a median opening came from the filling strip in `town-road.ts`, which tried only its narrowest width in Campos. It now tries the same widths as São Paulo.
- The build is deterministic. Before changing it, run it once on a copy and compare with the published pack. Then pickle the roads just before the terrain step and iterate on the graph alone, which takes seconds instead of minutes.
- `scan-kinks.cjs` and `check-paving.cjs` accept `SHARD=k/n`. Run the parts side by side and compare defects by location, not by count.
- `keepOffKerb` in `town-arc.ts` bows a junction turn away from the kerb. It touches only turns that crossed it, and only where the network has one ground level (`net.grade`), so São Paulo keeps its own curves.
- `BUS_FORK` in `leftovers.py` stays where the survey puts it. Moved, it cut the bus line between Comércio and Alameda.
- Reviewed links and the Júlio Ribeiro bend are named at the top of `twin_streets.py`. Add new one-way cases there.
- Joining two pieces of a street shifts every lot along it, and a shelter stands on its lot. Galerias moved 28 m onto a slope that is only accepted within 8 m of a line stop, so move the stop first and check the shelter after.
- Lots follow the streets, and shelters follow the lots. After any street change, compare the standing shelters with `BUS_STOPS` in `bus-line.ts`: a lost shelter leaves a stop without its queue, and a new one stands empty. Check that every stop marked `wide` still has a route at the bus radius.
- A stop is the nearest lane point in front of its shelter, in the lane's direction, and `metres` is the lane distance from the stop before it. When a shelter disappears, take a flat one on the way and measure that line again. Lines may have different lengths.
- A street can lose its cars to the turns at its end: a lane is only as open as its best exit. Links of about 20 m leave no room for a turn, so `trim` in `town-traffic.ts` keeps their lanes short.
- Lane ids are numbered from the pack, so a street change moves the ids in `tools/street-authority/campos.test.cjs`, `payload.contract.ts` and the backend's `street-observations.spec.ts`. The vehicle type comes from the id: pick a new id that gives the type the test needs.
- Lane smoothing can create the kink it should remove: a point held by the kerb stays while its neighbours cut in. `lane` in `town-traffic.ts` undoes such a move, but only in bends under `EASY_BEND_M`. Applied to every bend it cost trucks 14 km of streets. After any change there, compare the lanes each vehicle type gains and loses, not only the total.
- Rebuilding a bend renumbers its survey points. Checks that name a point in the middle of a street must accept a missing one or use its position.
- Hole and kerb scans that work tile by tile give false alarms within a few metres of a tile seam. Draw the spot with its neighbours before fixing anything.

## Lots, furniture and rendering

- Check `terraces.py`, `town-lots.ts`, `town-houses.ts` and `check-houses.cjs` for road-class exclusions, inaccessible frontages and fallback bias. Preserve anchors, reserve neighboring roads and inspect both sides of divided avenues. Use the optimized GLB catalog and existing instancing, collision, shadow and streaming paths.
- Compare proposed sites in `furniture-plan.ts` with accepted placements in `town-parks.ts`. Apply extra paving after slope and footprint rejection. Connect shelters to the sidewalk. Extend the occupied side just past shorter stalls. In `town-access.ts`, evaluate all candidate gates and retain the strongest overlap.
- For lot overlays, interpret both the paving identifier and signed distance used by `town-stone.ts`. Blue alone can include the transition beyond the paved area. Sample the full rotated footprint with the proper tile padding and color conversion. Verify both orientations and the untouched opposite side in `town-access.spec.ts`.
- Park paths can be drawn procedurally in `park-surfaces.ts` and absent from the lot mask. Confirm the final rendered surface. Coordinate hedge openings in `park-gardens.ts`. Inspect the gazebo service area, Chaves plaza and Capivari entrance from above and at driving height.
- Compare `building-shadows.ts` with `forest-shadows.ts`. Reuse cached shading and batches. Inspect vehicle shading in motion. Compare fixed player positions across camera modes to isolate culling, LOD and actual respawning. Avoid high-count shadow casters and geometry rebuilds on reset.
