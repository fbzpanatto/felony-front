---
name: lugar-real
description: >-
  Map a real Brazilian highway, serra or town centre into Felony Grid from real data, the way the Campos do Jordão serra (SP-123, DESAFIO DRIFT) and the SP-070 Guararema stretch were built: OpenStreetMap axis, DEM relief, real kilometres, UTM 23S, a per-tile data pack and the shared real-road module. Use whenever the owner names a real place, road, serra or town to put in the game ("lugar real", "rodovia", "serra", "cidade real", "mapear", "como fizemos a serra"), or asks to rebuild or extend a real place. Also use for screenshot-based reviews of mapped streets, junctions, markings, wheel contact and public spaces.
---

# Lugar real

Every real place uses the same technique. The owner chooses the place; the data comes from open sources; the game draws it with the shared systems. Plan: second-brain `1-projects/felony-grid/architecture/blockchain-plan-v4.1-final/20-real-places.md`. When a new place teaches a lesson, add it here in the same task.

For edits to existing roads as well as new imports, follow [street synchronization](../urbanismo/SKILL.md#synchronize-the-street-network-in-felony-grid). Check the regenerated place packs, physical barrier positions, lane connections and heights at tile seams against the server worker. Keep decorative data out of shared packs when it has no gameplay effect.

When checking map parity, preserve the public pack and its attribution. Check the worker projection in `tools/street-authority/street-manifest.cjs` and its contract tests. Treat road and feature names, credits and archive sizes as metadata. Keep both station distances and kilometer values in the worker for telemetry. Strip only the survey quality label from each highway mark in the worker copy. Keep `roadChunks` focused on span indexing. Generate signs in the client through `real-road/kilometer-signs.ts`, reusing the cached index for each set of chunks. Test ascending and descending carriageways. Sign frequency and quality labels must leave the worker byte-identical. A calibration change must change the version.

Keep SP-123 attribution in the public GeoJSON files. Exclude it and the corresponding file digests from the worker. For Campos, exclude the survey date, raw Overpass digest, unused road surface tags and decorative park and square fills. Preserve rivers, streams, water bodies, terrain and physical plaza access. If a driving rule starts using a surface tag, include it on both sides and test the contract. Compute site pitch in `sp070-sites-mesh.ts` from the correct carriageway. Use the same placement for booths and their arms. Test island width and pad height separately from model tilt.

Campos do Jordão, SP-070 and SP-123 use surveyed layouts. Verify them against their place packs and route coordinates. Changing the procedural city seed is not a map validation step. While Organic City remains connected, verify the SP-070 transition at `sp070ExitX`. When retiring it, replace the connector on the client and server together and check both carriageways. Keep local vegetation and texture variation independent of map selection.

## Rules

- **Interpreted map:** the landmark stretch (serra, characteristic highway curves, town centre) is 1:1 real scale. Connectors between places are shortened to about 10–20 km and keep their character (carriageways, curves, tolls, services, landscape).
- **Sources:** OpenStreetMap (ODbL), Mapzen Terrain Tiles / AWS Open Data (Terrarium), DER-SP road layer (CC BY 4.0), IGC-SP orthophotos (DataGEO) for checks. **Never Google Maps data**, not even to look up a coordinate.
- **Credits** go into the place manifest and must list every source the build used.
- **Shared systems only:** lanes on the lane graph and atlas, guardrails as WorldHit solids, vehicle height through the support/deck pattern, streaming through the world tile stream, geometry through `src/app/services/places/real-road/`. Never fork the serra or another place's code; generalise it.
- **Browser first:** place data lives in `public/assets/places/<id>/v<N>/`, fetched on demand near the place, never in the JS bundle. Report the gzip size per tile and in total.
- **Deterministic:** the same cache gives byte-identical output. The build runs offline from its cache; `--fetch` is the only path that touches the network.
- Brazilian right-hand traffic (`DRIVE_SIDE` in `road-profile.ts`). World axes: −z north, +x east, tiles 480×360 m centred at (480i, 360j).

## Steps

Stop after step 2 with a proposal of at most 12 lines for the owner, then do one step at a time, each ending with NEEDS_MANUAL_CHECK and the full test path.

1. **Pick the stretch.** Query Overpass by bbox for the road's `ref` (motorway/trunk ways), its `barrier=toll_booth` and `amenity=fuel` / `highway=services` nodes. Build the carriageway chain (Dijkstra over oneway ways) and measure chainage, curvature per 5 km and the POIs along it. Choose the most characteristic window and say why.
2. **Anchor the kilometres.** Prefer the DER-SP layer (`Rodovia`, `KmInicial`, `KmFinal`) as the serra does (`tools/campos-route/export.py` `anchor`, `clip`). Without it, anchor on a known POI (SP-070: the Itaquaquecetuba toll at km 32) and flag the marks `approx`.
3. **Proposal to the owner:** stretch (OSM ways, km range, why), real POIs inside it (or interpreted ones), how it joins the world (access point, heading), download estimate, and one gameplay question if the place has one (toll, checkpoint).
4. **Build tool** under `tools/places/<id>/build.py` (Python 3, PIL, numpy, stdlib; no QGIS needed), modelled on `tools/places/sp070/build.py`:
   - fetch with a generic User-Agent and backoff (Overpass returns 502/429 under load; the build retries 10/30/90/270 s);
   - cache raw responses in `tools/places/.cache/` (gitignored) and store their sha256 in the manifest;
   - UTM 23S (EPSG:31983, SIRGAS 2000/GRS80) with the Krüger series; check a round trip below 1 mm;
   - both carriageways, each in its own driving direction, cut at the same real km, resampled every 10 m;
   - sections `{fromIndex, lanes, travelLanes, structure, maxspeed}` from the way tags, and report lane-count fallbacks;
   - profile: DEM sample, interpolate across bridges and tunnels, slope clamp 0.12, Gaussian smoothing, end correction (copied from the serra, keep it identical);
   - placement on the interpreted map (rotation, offset, altitude offset to y 0 at the world join), recorded in the manifest;
   - per-tile JSON (terrain grid in dm with shared seam samples, axis pieces in integer cm) plus `manifest.json` (version, credits, sources, transform, axes, kmMarks, pois, tile sizes);
   - asserts that fail the build: POIs at their expected chainage, lengths, handedness, seams identical, full station coverage, no tile inside the city, gzip budget.
   Reuse `tools/places/shared/road.py` for projection, cached downloads, directed routing and elevation profiles. Keep survey exceptions and placement in the place builder. See `tools/places/taubate/build.py`.
5. **Shared road module:** feed `realRoad` (one per carriageway, westbound first, eastbound carving on top of its terrain), `roadChunks` per carriageway, `roadTile`, `roadLandscape`. See the traps below.
6. **World integration:** replace the place's corridor in `world-descriptor.ts` (bump `WORLD_VERSION`), stream its tiles, rails into WorldHit, support for player and police, open-ground quads hidden where the place draws terrain.
7. **Lanes:** both carriageways into the lane atlas so traffic, police, GPS and the minimap see them; join the city or the previous place at portal keys. SP-070 is the model (`places/sp070/sp070-lanes.ts`):
   - **City join:** pass the exit to `cutBoundaryStubs` through the perimeter `exits` option, so the avenue meets both carriageways as a signalled 4-way junction. Only the border tile changes; its neighbour along the perimeter changes only that junction's degree. Remove any temporary `pushOut` exit gap once the junction exists.
   - **Keys:** at the city join use the lane-graph portal keys the city ghosts already carry; `<place>|<carriageway>|<lane>|s<k>` keys only between the place's own tiles.
   - **Heights:** `finish()` leaves `ys` at 0; fill them from the section heights, or `nearestOnPaths` loses the elevated road. Throw if `finish()` changes the point count.
   - **Far end:** use a U-turn only at a temporary highway terminus. When extending the road, preserve through successors, open the old end in mesh and collision, and verify a return route through the next place. Check both directions for dead-bound lanes.
   - **Residency:** keep every lane tile of the place resident in the atlas while the place is active (SP-070: ~543 paths), fed through the stream world's serial runner. Meshes keep their own KEEP/EVICT.
   - **Minimap:** mark the access point on the HUD minimap, clamped to the edge when off view (`street-minimap.ts` `drawExit`).
   - **Server authority.** Match the client’s `i:j:lane:bin` spawn keys in `tools/street-authority/world.ts`. Check `loadPlaces`, city exit ports, `lanesAt` and full asset paths in `PLACE_PACKS`. Rebuild the worker with `build-world.cjs` and test the generated artifact. Coordinate frontend and backend versions for release. A running worker must reload the new artifact.
   - **Moving traffic.** A car keeps its spawn key across tiles. Test a nearby car from beyond the initial tile neighborhood and a newly arrived target absent from the previous report. For `RUA_CARRO_NAO_CONFIRMADO`, inspect target observations and confirmation timing before changing reach. Preserve server checks for valid spawn, road continuity, travel time, height and proximity. See `tools/street-authority/highway.test.cjs`, `street-world-authority.spec.ts` and the backend’s `tests/street-traffic-ids.spec.ts`.
   - **Signed-in check.** Drive the transition both ways in Organic City. Exit and enter a traveling vehicle after crossing tiles. Verify the server receipt. A teleport alone skips the travel history.
8. **Landmarks:** tolls, service stations, town buildings through the building-rig skill.
9. **Verify:** tsc, `npm run verify`, the place, world, stream, lane-graph and world-hit specs, the stream soak, and a headless drive through the place and back counting holds and frame spikes. The serra byte-identity spec (`places/real-road/serra-identity.spec.ts`) must keep passing.
   - Before touching city generation, hash every city tile (|i|,|j| <= 4) on HEAD and diff after the change.
   - The drive probe driver does not avoid cars, and heat 0 does not stop patrol cops or BUSTED. Driving legs with traffic on are only valid with police off; judge traffic from a parked watch at the junction (cars per carriageway, crossings, longest stop).
   - Trust frame numbers only at load average < 3; the machine is shared.
   - Steal and collect a car on the place against the real backend; for HTTP 409, inspect the response code and check map compatibility, lane coverage and observation timing.

## Traps

- Pair carriageways by their own chains; never assume the westbound way mirrors the eastbound one. Cut the second one by projecting the first one's cut points.
- Keep only POIs whose node is a vertex of the chosen chain; stale OSM booths sit beside the road (SP-070 had an old "Guararema 2" node 320 m before the real plaza).
- Check handedness after the rotation: driving north, the opposite carriageway is on the driver's left.
- Profiles are pinned to the raw DEM at each end, so two carriageways can end at different heights; correct the end that meets the world join to y 0 over a few hundred metres within the slope limit.
- `realRoad` samples the terrain 34–85 m to each side of every section at construction, so it needs terrain for the whole band before it runs; fetch the whole pack once near the place and stream only meshes and colliders.
- `realRoad` mutates the points array it gets; pass a copy. `roadBends().at` needs increasing distance. Telemetry needs at least two km marks. Sort km marks ascending by metres.
- Landscape seeds must be integer tile indices; `hash3` truncates fractions and neighbours would repeat.
- The coast seed in `world-descriptor.ts` is pinned to `world-v1/coast`; bumping `WORLD_VERSION` must not move the coast.
- Run the build without `python3 -I` (numpy lives in the user site-packages).
- The open world and DESAFIO DRIFT share the SP-123 survey via `challenges/mountain/campos-data.ts` and `public/assets/places/sp123/v1/`. Campos loads its town pack on approach through `town-loader.ts` and streams nearby meshes through `town-stream.ts`.
- Rail caps (median noses, road ends) are short segments that the place collider pushes along their stored normal. The normal must be perpendicular to the segment, oriented by the side hint; the road direction as normal makes an invisible one-way wall that shoves cars up to 3 m (SP-070 city-end median cap). `sp070-pack.spec.ts` samples the join asphalt every 0.25 m to pin it.
- Far places sit kilometres from the render origin. BatchCuller planes live in render space and batch AABBs in world space, so shift the plane constants by `renderOrigin` (`batch-cull.ts` `readPlanes`); otherwise a far place's batches never draw (SP-070 station invisible).
- Where the city exit arm overlaps the first metres of the highway lead at the same height, give the real-road asphalt a `polygonOffset` so it wins the depth test (no z-fighting).
- Highway terrain: cap the median terrain to the road bed between paired carriageways (`medianCap` in `sp070-road.ts`); the DEM pokes through narrow medians.
- U-turn bulb rows carry the travel tangent: the last row at the exit mouth uses `+W.t`, the exit carriageway's own direction. With `-W.t` the rails of that stretch flip sides and a bar crosses the exit lanes in the mesh only, so collision probes miss it. `sp070-uturn.spec.ts` checks that rails within 60 m of each mouth stay within 20° of the road tangent, for two seeds.
- Service stations need decel/accel tapers with the right rail opened only along them (mesh and collision), plus a separator rail with noses between the tapers (`sp070-sites.ts` `separator`, `skipEdge`).
- Street traffic on place lanes: tag the edges with `PLACE_EDGE_PREFIX` (`placePath`) and the lane position with `laneSlot`. They give the fast lane on the left, heavies on the right, and portal-bound lanes still populated. When a ghost is promoted on a place lane, seat it on the deck (`rideStreetDeck` + `syncMesh`) before the first render, or it shows for one frame at y 0. Its promotion view test also adds `spec.hgt + |Δy|` to the margin.
- `graphics.inView` tests at the camera focus height (`camFocus.y`), not y 1. Places sit far from y 0, and a fixed height hides cars on screen and shows cars off screen.
- The pedestrian collides with place rails from both sides (`placeRoadPush`, `collide(..., twoSided)`). Vehicles keep the one-sided push.
- For in-game checks, the dev menu (ng serve only) teleports to place test points derived from the live road (`sp070-dev-spots.ts`); add a row for every new place.
- Measure traffic density per player speed with `tools/street-traffic/sp070-flash.cjs` before judging highway traffic. It also counts flashes, pop-ins and removals in view.

## Street layout and public space review

- Review the surrounding blocks whenever adding or revising a mapped street. Use the survey as a starting point. Preserve the place's scale, landmarks and distinctive driving lines while adapting local geometry for play. Flag similar problems nearby before they reach playtesting.
- Trace each loop in both directions. A street can function as a dead end even when every node has multiple neighbors. If it doubles back without serving a destination, test a useful connection to a nearby road or remove the redundant leg. Preserve access to homes, shops and pursuit routes.
- Read the junction from the driver's approach. Consolidate closely spaced entrances where they serve the same traffic. Leave enough room between the avenue and the next decision for a long vehicle to finish turning. Remove unnecessary zigzags and narrow triangular islands. Check the result in the minimap, GPS and traffic graph.
- Give leftover blocks a purpose. Where the surrounding streets serve properties, consider a neighborhood square, shops or homes with frontage. Connect paths and driveways to actual sidewalks, keep junction sight lines clear and reserve planting space. If the block exists only because of a redundant road, simplify the road first. Preserve intentional open land and woodland.

## Town streets and highway transitions

- Use the Campos SP-123 descent as the reference for tight, driftable bends. A sharp bend can change heading by 90 degrees or more over its length. Avoid a single angular kink between two straight segments.
- Inspect the center stripes, lane dividers and edge lines together at the apex and both approaches. If the double yellow forms a corner inside rounded curbs, correct the street axis and regenerate the markings, traffic paths and pavement from the same sections. See `tools/places/campos-town/street_approaches.py`.
- Build the street graph first. At degree-two bends, fit a circular arc tangent to both legs before densifying, computing heights or splitting tiles. Limit each trim by both available straights, adjacent bends, the survey tolerance and the mapped perimeter. Keep the original node ID on the arc, preserve travel direction and protect intersection nodes, portals and hand-designed approaches. Keep tight hairpins. Where several streets meet, round the curb returns separately without moving the intersection. See `tools/places/campos-town/street_bends.py` and `roadBends` in `real-road.ts`.
- Give asphalt a continuous vertical profile. Smooth deck elevations along connected streets with distance-aware weights, pin the highway join, share one height per junction and reapply grade limits. Preserve long climbs and descents. Carry grade through sample boundaries. Blend the terrain into the deck beyond the pavement. Use that profile for rendering, wheel support, barriers and collision. See `street_profile.py` and `town-pack.ts`.
- Check lane counts in both directions along the entire approach. When a single playable axis represents both carriageways, preserve both directions through one-way survey fragments. At a real split, start from the lane centers, open the median gradually and continue the markings. Keep genuine urban one-way streets.
- Match the SP-123 and SP-070 finish across the join. Share grass texture scale and phase, asphalt colors, stripe widths, edge treatments and vegetation. Introduce urban curbs and sidewalks gradually. Avoid abrupt palette changes or untextured park fills at tile boundaries. Keep plants clear of roads, water, sight lines and reserved lots.
- Validate curvature, grade changes over a wheelbase, continuous lane width, reachability, seams and barrier clearance after rebuilding. In Organic City, load the surrounding tiles and drive both ways through the transition. Inspect tight bends, grades, intersections and tile crossings from the player's camera. Verify newly streamed tiles remain visible after moving away from the first loaded area. `ChunkViewCull` caches bounds per scene root. Give each streamed road tile its own root, detach it on eviction and disposal, and check visibility independently of shadow refreshes.
- In the playable world, use the shared mountain pavement geometry and derive rail collision and wheel support from its cross sections. A road painted onto terrain is only a survey preview. Check both ends and the midpoint of each rail for interference with another street. Keep the highway portal open and route streets through the town.
- For Campos vegetation, use the DEM to vary the mix of open high ground, mixed woodland and araucarias. Treat the distribution as an artistic approximation. Reuse pilot trunk and leaf meshes, replace existing tree slots and compare triangles and draw calls per sector against the original placement. See `town-forest.ts` and `tools/places/campos-town/check-forest.cjs`.

## Roadside earthworks

- Check the back and sides of each terrace against surrounding road decks, even when the survey looks level. Relocate or skip sites where the bank cannot fit. Smooth only the bank, with matching samples across tile boundaries. Compare actual rendered seam vertices and roadside slopes. Keep the original road grades during a terrain-only pass. Use `check-touge.cjs` to protect sustained descents and compare the same bends from both driving and overhead cameras.

- In Campos, compare the rendered shoulder with the actual terrain triangles on both sides. Where two roads leave too little room for a bank, constrain their relative elevations during the offline build. Keep the summit fixed, allow for the shorter inside of hairpins and exclude grade-separated crossings from cross-street constraints. Leave the survey grid and traffic graph intact. See `tools/places/campos-town/earthworks.py`.
- Deform the shared terrain vertices in place. Reuse the mountain material, UVs and soil shading. Sample the indexed surface for ground contacts and release tile references on eviction. Never layer lot meshes over grass to hide gaps.
- Read `TownTile.terraces` before placing buildings. Each anchor stores local X, Y and Z in centimeters, the frontage way ID and the direction toward it in thousandths. These are candidate sites. Check footprint corners, driveway grade, visible boundaries and rail clearance before placement. Reserve water, parks and squares. See `terraces.py`, `town-earthworks.ts`, `check-earthworks.cjs` and `check-bed.cjs`.

## Street frontage and infill

- Diagnose empty streets by road class and by what appears in the driving camera. In Campos, the original terrace pass excluded avenues. Adding more models to the catalog alone left entire commercial corridors empty.
- Preserve existing anchors, service entrances and landmarks. Run a separate infill pass on graded terrain after reserving both sides of nearby roads, private land, waterways, parks and railways. Account for divided avenues and their tapers. See `tools/places/campos-town/terraces.py`.
- Check the actual curb on the rendered road, including adjacent tiles. A lot facing a survey centerline can still meet a junction opening, parapet or steep bank. Reject inaccessible candidates during generation. See `filter-frontages.cjs` and `check-houses.cjs`.
- Match the existing optimized GLB catalog to the street. Cluster shops, services and apartments along accessible avenues. Vary homes on local streets and keep steep, wooded slopes open. Use compact alternatives of the same use before falling back to a house. Check the final model distribution after foundation fitting, since one fallback can dominate an otherwise varied plan.
- A spatial lookup can return several entrances on the same side of a bend. Use the strongest gate overlap, independent of insertion order. Returning the first candidate can leave a valid driveway behind a continuous curb. See `TownAccess.weight` and `town-access.spec.ts`.
- Test the full footprint against the rendered terrain. A clear center can hide a corner over the curb, and a level foundation in its owner tile can sink into the next tile. Sample the perimeter against each tile that renders it. Reduce the footprint or use a smaller model before changing the terrain. See `town-lots.ts` and `check-houses.cjs`.
- Compare the busiest block and a peripheral route at driving scale. Check building foundations, entrances, collision, vegetation, sight lines and LOD transitions. Verify that the road graph and original lot coordinates survived regeneration.

## Playable street ends and roadside barriers

- Before detailing a street, trace its purpose in a drive or pursuit. Identify the routes, landmarks and public spaces that must survive pruning. Compare reachability before and after edits. A connected graph can still lose an entire neighborhood. See second-brain `1-projects/felony-grid/features/campos-town.md` for Araponga and Capivari.
- Audit degree-one nodes after enforcing the approved world accesses. In Campos, the SP-123 portal is the only external access. Preserve its divided approach. Use the narrow two-way SP-123 profile as the minimum for ordinary through streets. Keep dedicated one-way ramps, separated carriageways and roundabouts where needed.
- Prefer an internal T junction or a connection between facing ends. Check the approach tangent, the crossing angle, terrain along the path, nearby intersections and the full road width. Respect rivers, railways, parks, barriers, private roads and the survey perimeter. Try a tangent curve when a straight connector fails. Tag gameplay links separately from source roads. See street_links.py and curved_links.py under tools/places/campos-town.
- In Campos, preserve useful through routes. Where a direct connection would cross a protected feature, shorten the branch and retry a safe curved connection. Recursively prune unresolved branches to the last genuine junction before rounding bends, profiling and tiling. Check exposed forks for folded pavement. Never add turnaround bulbs or end caps. See through_streets.py. The SP-123 portal must be the only degree-one node.
- At acute forks, level the shared pavement through the actual overlap. Measure grade along the rail arc. Try unequal trims and a rounded nose where space allows. Reject self-joins, folded offsets and rails inside a drivable lane. Build curb returns through TownCorners. Adjacent tiles must agree on trimming and emit each arc once.
- Probe wheel support across each approach and turn at several lateral offsets, including tile seams. At an at-grade overlap, choosing the highest strip can produce a sudden drop when it ends. Blend support across the common pavement and keep separate elevations independent. A wheel on asphalt must not pick up a hidden gutter or curb from another strip. Match the visible gutter depth and slope to tire contact. Recheck at low and driving speeds in both directions. See `town-deck.ts`, `gutter.spec.ts` and `tools/places/campos-town/check-junction-grade.cjs`.
- Rebuild from cached survey data. Run validate.py, check.cjs, check-world.cjs and check-forest.cjs. Check both lanes, round-trip access, wheelbase grade changes, terrain clearance, continuous passage through former street ends and the absence of internal dead ends. Compare unmatched rail endpoints across all loaded sectors, including height. Keep regression cases at actual problem intersections. Drive the changed junctions in both directions at player height in Organic City. Try a pursuit escape and check for accidental shortcuts through vegetation. Report automated checks, overhead views and actual driving separately. If the drive stalls, keep visual acceptance open.

## Effects on elevated roads

- Check the helicopter spotlight over a curb and a slope with `street-heli.spec.ts`. Keep the pavement offset in the client helper `campos-town/town-light-surface.ts`. Import `TownWorld` as a type there. Adding a display-only method to the shared class can change the entire worker bundle. The projection offset and opacity must leave the street version unchanged. Preserve `groundY`, grades and wheel support when fixing clipping.

- CityService.wheelSurface returns absolute heights for real places. Apply altitude once. Sample each wheel independently, align rubber marks with the local slope and emit drift smoke at the wheel contact height. Refresh the particle floor after vehicle support updates.
- Follow the player’s road elevation with the sun shadow camera during play and teleportation. Check moving vehicle shadows at every tier. Verify roadside crowns shade the body through the cached static pass in `graphics/canopy-shadow.ts`. Enable `canopyShadowMaterial` only during the static pass. A ground contact alone cannot darken the body. Verify the existing nitro exhaust, particles, smoke and tire marks during an actual downhill and uphill drive, including after a floating origin change. See the [vehicle effects checks](../car-rig/SKILL.md#effects-on-graded-roads).

## Joining interpreted highways to a surveyed mountain

- Build each direction independently. If a directed route stops short, inspect the adjacent OSM nodes and ways. A missing ref can hide a valid one-way link. Cache the verified way and assert both endpoint IDs and direction before including it. The SP-123 example is way 878768892 in tools/places/taubate/build.py.
- Keep the turnouts inside the interchange. Split the inner lane for each branch and leave its through successor connected. Omit the outer bulb wall in both mesh and collision. End median rails before the decks converge and sweep vehicle-width probes along both lane centers through the whole taper.
- Pin position, heading and elevation at a shared tile edge. Give each side one terrain owner. Remove the challenge runout only on the connected side. Check the rendered cross sections after bend fitting and the actual grade on offset lanes. Reset kilometre numbering at a change of highway without interpolating intervening signs.
- Reuse the surveyed one-way circulation beyond the summit to close traffic. Pin the city exit tile for direct teleports outside the city so the lane builder can read its portal keys. Use the full asset path in the authority worker because different packs reuse manifest and tile names.
- Keep the challenge survey as byte-identical input to the public pack. Load it before constructing either the challenge or the open-world mountain. Use campos-fixture only in offline tools and specs. Compare city soak output against both an isolated HEAD and the original worktree when unrelated traffic edits are present.
- Check visibility separately from physics and navigation. `ChunkViewCull` caches bounds by scene root. Give streamed road tiles independent roots and detach them on eviction and disposal. Drive across tile and render-origin boundaries in both directions. After a jump, verify the first playable frame, then watch traffic once the atlas has loaded.
- A ready road model does not mean the asphalt is visible. Before a long DEV teleport, finish the nearby mesh tiles, mount the site and refresh open ground. Check the first playable frame in Organic City.
