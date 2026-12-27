---
name: urbanismo
description: Design and verify playable streets, intersections, bus and truck clearance, lots, sidewalks, street furniture, parks and landscaping in a driving game. Use for urbanismo, loteamento, trechos confusos, largura de faixa, muretas, mobiliário na grama or empty neighborhoods. Excludes standalone asset modeling and vehicle tuning. For a mapped real place (São Paulo, Campos, SP-070), load lugar-real with it.
---

# Urban design for a driving game

For Felony Grid streets, parks and landscaping, read [ARTE](../arte/SKILL.md) for the Anime palette, local planting and visibility from the driving camera.

Read this file directly from any agent or editor. No agent API, chat history or specific runtime is required. For Felony Grid, read [Campos implementation and checks](references/campos.md) for the lane minimum, sources and regression cases. Resolve the link relative to this file. Elsewhere use the target game's road profiles, vehicle physics and scene tools.

## Locate the problem

- Match the screenshot to the compass, minimap, heading, neighboring junctions, elevation and landmarks. Confirm with a render at the same heading. Record a stable node, road or world position. Treat red outlines as evidence of a concern. Verify the route before interpreting a sketch as a new centerline.
- Inspect both approaches, surrounding blocks and adjacent streamed sectors. Check whether the same placement or geometry rule fails elsewhere. Distinguish local defects from shared generator defects.
- When asked to verify, measure first. Keep a passing layout unless a separate change was requested. State uncertainty about location, coverage or active map.
- For clipped NPC headlights, check `traffic-headlights.ts` separately from the player asphalt shader. Sample both edges at every beam row on changing crossfall, share `ROAD_DEPTH` with the pavement and use `town-light-surface.ts` near Campos curbs. Keep depth testing and the drop guard. Verify coverage with the WebGL pixel test in `traffic-headlights.spec.ts` before changing road grades.

## Make each street useful

- Trace the drive both ways. Identify homes, shops, services, landmarks and escape routes that depend on each leg. A loop can function as a dead end even when every node has multiple neighbors.
- Remove detours that serve no purpose. Connect facing ends where slope, clearance, property boundaries and protected features allow. Compare reachability before and after, including one-way traffic, GPS, minimap, pursuits and service entrances.
- Make the next decision visible at driving speed. Consolidate duplicate entrances, avoid sliver islands and allow long vehicles to finish one turn before the next. Open acute crossings, smooth reverse curves and use tangent transitions into hairpins. Preserve useful exits and distinctive mountain bends.
- Keep pavement, center and edge markings, traffic paths, wheel support and physical boundaries aligned to the revised geometry. Check inner and outer offsets for folds, clipped paint and lines cutting across curves.

## Prove vehicles fit

1. Derive the minimum from the governing profile. Measure the rendered lane through entry, apex, exit and tile seams. Include points between mesh samples. Report minimum distances to paint and collision separately. Exclude shoulders, gutters and sidewalks from lane width.
2. Check both directions with the longest and widest relevant vehicles. For bicycle steering, divide wheelbase by the tangent of maximum steering angle to estimate minimum low-speed radius. Account for speed-dependent steering during playtests.
3. Sweep the full body along a feasible path. Include corners, overhangs, rear off-tracking, opposing traffic and barriers. Verify the assigned side through gaps in paint. A center point or nominal width alone cannot prove clearance.
4. Let long vehicles swing wide in a tight turn instead of changing their route. Measure the body's room along each tight connector and store a lateral swing towards the free side, at most 2 m (`swing` in `town-clearance.ts`). Apply it only between 30% and 70% of the turn, so both ends still meet the lane centres (`swingAt`). Prove it with the real-code sim `tools/street-traffic/heavy-turns.cjs`: buses and trucks, right and left turns, kerb touches and unfinished turns. Skip turns whose lanes run over decks, because a node sim has no deck surfaces.
5. If width passes but steering fails, improve the approach, bend radius or local widening. Preserve vehicle dimensions and steering limits. Add a regression at the actual site and verify which routes the general suite visits.

## Keep surfaces and boundaries consistent

- Probe wheel heights, pitch and roll at several offsets and speeds. Blend shared pavement at grade. Keep vertically separated decks independent. Look for hidden curbs and drops where overlapping surfaces end.
- Paint each lane line once. Where streets overlap (a merged avenue beside its own carriageways), the wider street's lane lines win and the narrower street drops its own lines inside them. Lane paths sit at lane centres, never on a dashed line. See [lugar-real](../lugar-real/references/sao-paulo.md).
- Match visible gutter depth and slope to tire support, gravity and grip. Keep tires grounded on flat asphalt. Avoid artificial lift or automatic steering into gutters.
- Trace barriers through corners, guardrail transitions and seams. Match visible ends to collision in position and height. Preserve intentional crossings and driveways. Test cars, pedestrians and pursuing officers separately. Where vaulting exists, require a reachable barrier and clear landing. Check hand contact before lateral movement and a continuous descent.

- Where roads stack or change level, end each wall's height band halfway to the lanes that pass over or under it, and take kerb heights from the wall's own street, never from the terrain. Check both failures: a wall that stops a car on another road, and a raised edge with nothing to stop one. See [levels, seams and walls](../lugar-real/references/sao-paulo.md#levels-seams-and-walls).
- Keep sidewalks and low walls fair too. A sidewalk is flat across at the height of its own kerb and never wider than the bend of that kerb allows. Change street widths gradually. Where a street goes on at another level, no corner, island nose or median strip may close its lanes. See [sidewalks and low walls](references/kerbs.md#sidewalks-and-low-walls) and [level changes](references/kerbs.md#level-changes).
- Kerbs must read as fair curves, with no kinks at junction mouths, dents along bends or needle islands. Measure them with a kerb scanner and plan-view plots before and after every geometry change, comparing defects by location. Round an inner kerb by opening it outward into the verge, never by smoothing or tilting the road normals: that sharpens the inside and cuts into the lanes on the outside. Leave kerbs owned by junction returns, hairpins and tile seams to the code that builds them. Give narrow fork islands a rounded nose that is paved out to the arms' lanes, choosing the cut by its gentlest turn rather than its width. When a dual carriageway meets a wider road, shift each half so its outer edge meets the wider road's edge before building kerbs; the kerb code cannot hide a step in the asphalt. Details and the traps that caught Campos are in [kerbs](references/kerbs.md) and [Campos](references/campos.md).
- Remove leftover islands in the street graph, not in the kerb code. Collapse a small triangle into one junction and straighten its arms into it. Open a leftover block by dropping one side only when every route keeps a way round and each end stays a junction or a near-straight bend. Check bare paving, kerb waves and the layout probe before and after, and attribute new defects to the changed nodes. See `islets.py` in [lugar-real](../lugar-real/references/sao-paulo.md). Shared forks, fingers, loops to nowhere, twin streets and small rings follow the same rule: see [leftovers of the survey](references/town-streets.md#leftovers-of-the-survey-at-game-width).

## Give each block a purpose

- Diagnose empty areas by road class, rejected placements and visibility at driving height. Protect landmarks, entrances, woodland, water and steep slopes. Favor shops, services and apartments on accessible corridors, varied homes on local streets and public space near destinations.
- Reuse installed models and placement pipelines. Try compact variants of the same use first. Inspect what survives slope, foundation, collision and visibility filters. Face entrances toward accessible sidewalks. Check every footprint corner on rendered terrain across tile boundaries.
- Connect squares, playgrounds and lookouts to pedestrian routes. Keep sight lines clear and leave room through gates and past kiosks. Shade seating, orient viewing equipment toward a view and face service counters toward customers.
- Pave full contact footprints for shelters, newsstands, market stalls, carts, bins, pumps and public services. Connect pads to paths. Check gate posts, maps, fountains, drinking stations, pergolas and tables beneath them. Preserve intentional lawn or play surfacing under standalone picnic tables and slides.
- Audit every instance of the affected class. Sample rotated interiors, edges and corners. Check canopy clearance separately. Extend paving only for accepted placements on the occupied side. Preserve opposite lawns, door access and gaps in hedges.

## Synchronize the street network in Felony Grid

### Verify police connectivity separately

Run `npm run test:street-release` for the deployment checks alone. The combined deploy and its local check run this automatically after the production build. It runs the street contract, directed atlas checks, corridor pursuits, physical world and surface checks, then sampled Campos pursuits with and without traffic. A regular Angular build does not run this suite. Police cars feel the gutter like the player, so a pursuit may brush a wall once at or below `WALL_IMPACT_MIN`, which deals no damage. A repeated or harder contact fails. After a physics change, replay the failing pursuit on the previous revision and isolate the change before touching the test.

In `tools/street-police/check-network.cjs`, check active lanes in both directions relative to the summit. Use indexed town paths and real atlas paths. Preserve internal junction exclusions and ghost handling. An outer widening can start without an incoming edge only beside a reachable parallel lane at the same level. Check the specific join before changing tolerances. Add a failing fixture for broken access and a drive case for affected intersections outside the existing sample.

Check each changed approach and exit in both the streamed atlas and the pursuit graph. Trace `pursuitNetwork` in `police/street/campos-navigation.ts` and the summit links in `places/campos-town/town-gps.ts`. A matching street worker can coexist with a missing client link. Preserve intentional differences between civilian and pursuit access. Verify both directions where allowed, vertical separation, turn radius, barriers and reachability after loading adjacent sectors. Compare a new graph revision with the active graph, since a previous graph can remain in use while ports are open.

Run `node tools/street-police/campos.cjs --world` and `node tools/street-police/campos.cjs --convoy --telemetry` for Campos changes. Add targeted coverage for any changed approach these probes miss. Match DEV unit IDs and times with exported JSON. Check available exits, selected successor, steering and brake limits before blaming tactics or geometry. Partial previews and direct pursuit do not establish a broken link.

### A wall beside the route is not on the route

A cruiser that brakes on an open bend often sees a wall it would never touch. Check these before moving a guardrail, a kerb or a lane:

- Predict only as far as the aim point. Past it the simulated car has nothing to steer for: it curls back or runs straight on, and meets the rail outside the bend or across the median. `StreetWallSight.speedLimit` stops there on place roads, because the lane's own corner limit already covers what comes next. A car that misses the aim by more than half its length still counts, since that is a real run-off. Long braking distances (vans, trucks, highway speeds) reach past the aim first, so a slow heavy unit shows the fault before a cruiser does.
- Judge a wall by the car's direction of travel, not by distance. A rail that runs along the lane is a neighbour; only the speed into it counts (`WALL_IMPACT_MIN`).
- Follow the lane when predicting a crash with other cars too. On a mountain bend, a straight line from the bonnet crosses the oncoming lane, and every oncoming car looks like a crash (`railView` in `traffic-conflict.ts`). Keep the plain straight check for the car directly ahead: skipping oncoming cars there too gained nothing over 24 chases and, for units aiming straight at the player, caused hard head-on crashes.
- Measure a passing gap across the road at the other car, not across the line of the bonnet. On a bend the straight line puts the car beside you in your way and the rail in front of you, so the cruiser refuses an opening that exists (`freeLane` and `roadOpen` in `street-passing.ts`). The crash forecast needs the same view during a pass: the strip from where the car is to the offset it steers for. Keep the full check for oncoming cars there, because the pass is still moving sideways.
- A lane in the graph is a piece of road, not the road. The map cuts a straight highway every few hundred metres, and anything that asks "is there room before the lane ends?" gives up at each cut. Join the next piece when the road goes on (`laneAhead` in `lane-ahead.ts`); stop at corners, U-turns and dead ends.
- On stacked roads, set the height before asking about walls. See [levels, seams and walls](../lugar-real/references/sao-paulo.md#levels-seams-and-walls).

To tell a false wall from a real one, run `node tools/street-police/campos.cjs --release --world --places campos,serra,sp070,sao-paulo --trace`. It drives a player with real traffic and charges each second a cruiser loses to the limit that held it. A `barreira` line with the position gives the spot. If the cruiser never comes near that wall, fix the prediction. If it does, fix the geometry.

One chase says little: the same build moves by 10 points or more between runs. Compare builds on the same seeds, at least 12 per place, and keep a change only when the gain is larger than twice its standard error. Watch `hits` (walls) and `headOn` (oncoming civil cars) as well, because less braking always looks faster. Crashes are rare, so they need far more chases than the time spent near the player: head-on hits on the serra looked doubled over 12 to 24 chases and came out equal over 68. Work out the difference per chase with its error before blaming a change or fixing it.

### A stopped player stands on a street, not in a lane

When police take the wrong exit although the street is drawn correctly, check which lane the route aims at before touching the map.

- The route target is one lane, and lanes are one-way. A player parked on the left side of a street is nearest to the lane that leaves it, so the route goes around the block or straight past the corner. Aim at both directions of the street when the player is stopped and nothing divides the pavement (`facingLane` in `pursuit-junction.ts`).
- Test corners with the cruisers 200 m or more behind and the player stopped on both sides of the street. Closer than about 150 m they see the player and drive straight in, which hides a wrong target.
- Where a street doubles back beside itself, the player looks "behind" the cruiser although the road ahead leads to them, and a U-turn goes back along the wrong street. The map often splits one such hairpin into two or more bends with a short lane between them, so follow the route to the target street instead of testing only the next connector (`followingReturn` in `pursuit-junction.ts`).
- `turnRadius` on a Campos connector also carries the tightest turn that follows it, a rule for buses. A gentle bend can read as too tight for a cruiser. Judging each turn by its own curve gave fewer wrong exits at a corner, but every moving chase it changed got worse, so it was left out.
- Test a stopped player with real traffic too. Empty streets hide the longest delays. A civil car that stops behind the player must get around: it backs up when it is too close, and it may start from the last metres of a junction. When it could do neither, it sealed the corner for good (`detourRoom` and `planDetour` in `street-traffic.ts`, `backUp` in `median-recovery.ts`).
- A reverse that waits for a car behind freezes both cars. Give the reverse up when someone arrives.
- More overtaking did not help cruisers reach a stopped player. Passes without sight of the player, inside junctions or from bumper contact made arrivals slower over 72 cases, so those limits stay in `street-passing.ts` and `team-bend-pass.ts`.
- Confirm a gain on seeds that were not used to find it. A 1.3 s gain on the tuning seeds was 0.3 s on new ones.
- `PLACE=campos-town node tools/places/sao-paulo/scan-network.cjs` and `scan-layout.cjs` run on Campos too.

### Verify server parity

Treat every map edit in either repository as a paired frontend and backend review. Map changes are welcome. Keep the same world references on both sides in the same task. Start from the current working trees so earlier changes are included. Check the actual generated worker against `../felony-backend/runtime/street-world.cjs` and its version against `src/app/services/game/street-version.ts`. Run `npm run test:street-contract` even for visual changes. Never copy a version string by hand or relax server validation to hide a mismatch.

When adding bus stops or passengers, separate the gameplay stop and lane anchors from the shelter mesh, queue and GLB playback. Check slope filtering at every stop, including Galerias. A missing shelter can leave a valid service target invisible. Before restoring one, check whether placement also registers a fence, paints access or changes traffic ordering. Keep visual batches outside the worker dependency graph. Verify waiting and boarding draw calls, distance culling and tile removal.

When baking GLB clips, sample each channel by its own timestamps. Channels may have different key counts. Reject non-finite morph data and check visible pixels during waiting, walking and the door step. An empty frame can still register a draw call.

For vehicle entry regressions, sample real traffic origins from the client lane graph on the affected approaches. Replay those observations through the backend worker at first sight and again after the confirmation interval. Assert the same ID, type, version and uninterrupted first-seen time. Keep a stale-origin rejection case in `tools/street-authority/campos.test.cjs`. Distinguish a world version mismatch from a rejected spawn origin or an already taken vehicle. Report worker checks separately from authenticated gameplay.

For every road edit, trace the affected geometry into the client and the authoritative worker in `tools/street-authority/world.ts`. Rounding a corner, changing a grade, moving a physical guardrail or changing lane links, spawn keys, access points or collision bounds requires matching data on both sides. Check the actual generated paths and collision inputs. A rebuild alone cannot fix a change implemented only in the client. Keep paint, lights, mesh detailing and camera settings outside the worker. For visual-only edits, compare the generated street version before and after and investigate any difference.

For a version audit, build a baseline with `node tools/street-authority/build-world.cjs <temporary-output.cjs>` in an isolated copy. Compare it with the local runtime, vary one input per build, then restore it and verify byte equality. Inspect the emitted worker for client-only methods retained on shared classes. The import guard alone cannot detect those. Move those calculations into client helpers and guard their imports in `tools/street-authority/build-world.cjs`. Cache visual indexes by the shared data they describe so tile reloads reuse them. Include a physical control such as lane width. Keep temporary probes outside the project.

Plan for retirement of Organic City and map seed switching. Treat surveyed routes as fixed geography. During migration, trace the SP-070 connector, collision bounds and traffic identity separately. Preserve client and server agreement on initial traffic stations, vehicle types and sticker IDs. Check the target route directly and avoid adding seed selection to surveyed places.

For decorative geometry, test both the drawing settings and the data that drives them. A color change can leave the version stable while editing the polygon used to fill it changes the worker. Trace every consumer before classifying a boundary as decorative. Preserve collision, terrain and access geometry.

After physical changes, run `npm run build:street-world -- --local` from the frontend, then `npm run test:street-contract`. Verify that `../felony-backend/runtime/street-world.cjs` exists. The test can pass against a temporary worker when the sibling is missing. Reload the local backend worker before live checks. Exercise the edited segment and its approaches, including vehicle entry and truck sticker collection where relevant. Check the actual refusal code before changing any validation. Report local and deployed status separately. Release both artifacts together only on an authorized deploy.

## Verify and hand off

Compare the same route, camera, lighting, traffic and warm-up before and after. Include dense and peripheral blocks, tile reloads and alternate cameras. Check stable vegetation, traffic spawning, shadows on moving vehicles, frame time and draw calls. Reuse batches and cached resources.

Report location, change or reason for keeping the layout, measured minima, vehicles, directions and limitations. Distinguish static measurements, simulated trajectories, live traffic and manual driving. Keep reusable regression checks in the project and temporary captures out of the skill.

## References

Complementary skill: for a mapped real place, load [lugar-real](../lugar-real/SKILL.md) as well. It covers bringing the place in (survey data, packs, structures, worker parity); this skill covers making its streets playable.

- [Kerbs](references/kerbs.md): kerb kinks, junction returns, island noses, inner-kerb rounding, fans on short bends, parting flares, folded sidewalks, tunnel and viaduct mouths. Read before changing kerb, corner or junction code.
- [Town streets](references/town-streets.md): layout review, bends and highway transitions, roadside earthworks, frontage and infill, street ends and barriers.
- [Campos](references/campos.md): the Campos do Jordão cases.
- [São Paulo](../lugar-real/references/sao-paulo.md): big-city lessons, defect probes and leftover islets.
