---
name: lugar-real
description: >-
  Map a real Brazilian highway, serra or town centre into Felony Grid from real data, the way the Campos do Jordão serra (SP-123, DESAFIO DRIFT) and the SP-070 Guararema stretch were built: OpenStreetMap axis, DEM relief, real kilometres, UTM 23S, a per-tile data pack and the shared real-road module. Use whenever the owner names a real place, road, serra or town to put in the game ("lugar real", "rodovia", "serra", "cidade real", "mapear", "como fizemos a serra"), or asks to rebuild or extend a real place. Also use for screenshot-based reviews of mapped streets, junctions, markings, wheel contact and public spaces.
  Use for terrain streaming stalls around mapped tunnels and elevated roads.
  Load urbanismo with it for street layout, kerbs, junctions and lots.
---

# Lugar real

Read [ARTE](../arte/SKILL.md) before designing a place. Use local evidence for the skyline, vegetation and architecture. Apply the shared Anime finish across the route and its transitions.

Every real place uses the same technique. The owner chooses the place; the data comes from open sources; the game draws it with the shared systems. Plan: second-brain `1-projects/felony-grid/architecture/blockchain-plan-v4.1-final/20-real-places.md`. When a new place teaches a lesson, add it here in the same task.

For edits to existing roads as well as new imports, follow [street synchronization](../urbanismo/SKILL.md#synchronize-the-street-network-in-felony-grid). Check the regenerated place packs, physical barrier positions, lane connections and heights at tile seams against the server worker. Keep decorative data out of shared packs when it has no gameplay effect.

When checking map parity, preserve the public pack and its attribution. Check the worker projection in `tools/street-authority/street-manifest.cjs` and its contract tests. Treat road and feature names, credits and archive sizes as metadata. Keep both station distances and kilometer values in the worker for telemetry. Strip only the survey quality label from each highway mark in the worker copy. Keep `roadChunks` focused on span indexing. Generate signs in the client through `real-road/kilometer-signs.ts`, reusing the cached index for each set of chunks. Test ascending and descending carriageways. Sign frequency and quality labels must leave the worker byte-identical. A calibration change must change the version.

Keep SP-123 attribution in the public GeoJSON files. Exclude it and the corresponding file digests from the worker. For Campos, exclude the survey date, raw Overpass digest, unused road surface tags and decorative park and square fills. Preserve rivers, streams, water bodies, terrain and physical plaza access. If a driving rule starts using a surface tag, include it on both sides and test the contract. Compute site pitch in `sp070-sites-mesh.ts` from the correct carriageway. Use the same placement for booths and their arms. Test island width and pad height separately from model tilt.

Campos do Jordão, SP-070 and SP-123 use surveyed layouts. Verify them against their place packs and route coordinates. Changing the procedural city seed is not a map validation step. While Organic City remains connected, verify the SP-070 transition at `sp070ExitX`. When retiring it, replace the connector on the client and server together and check both carriageways. Keep local vegetation and texture variation independent of map selection.

For new places, road removals and geometry edits, follow [police connectivity checks](../urbanismo/SKILL.md#verify-police-connectivity-separately). Define directed access points in shared surveyed data and check reachability across region boundaries as sectors load. Inspect endpoint headings, height, width and physical clearance even when road IDs survive. The current Campos join uses road IDs and summit proximity. Verify the actual pursuit graph before assuming a new city joined automatically. Keep civilian restrictions distinct from physical barriers. Check worker parity independently and add a targeted cross-region replay for new access points.

## Rules

Include new surveyed regions in the build-time checks behind `npm run test:street-release`. Extend the atlas assembly and directed access tests in `tools/street-police/corridor.cjs`, the relevant physical probes and the pursuit replays. Test a broken join and both valid travel directions where allowed. The existing suite loads Campos, SP-123, Taubaté and SP-070 explicitly. A pack alone does not register a new region. See [urbanismo](../urbanismo/SKILL.md#verify-police-connectivity-separately).

- **Interpreted map:** the landmark stretch (serra, characteristic highway curves, town centre) is 1:1 real scale. Connectors between places are shortened to about 10–20 km and keep their character (carriageways, curves, tolls, services, landscape).
- **Sources:** OpenStreetMap (ODbL), Mapzen Terrain Tiles / AWS Open Data (Terrarium), DER-SP road layer (CC BY 4.0), IGC-SP orthophotos (DataGEO) for checks, and inside São Paulo city the PMSP LiDAR ([lidar-sao-paulo](references/lidar-sao-paulo.md)). **Never Google Maps data**, not even to look up a coordinate.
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
   - **Widening lanes:** a connector that spans a lane gain near a toll can be 190 m long and cross a dip. Take every height from the road itself. A straight line between its ends was 2.8 m off, and the server refuses a car 1.5 m off its lane.
   - **Heights:** `finish()` leaves `ys` at 0; fill them from the section heights, or `nearestOnPaths` loses the elevated road. Throw if `finish()` changes the point count.
   - **Far end:** use a U-turn only at a temporary highway terminus. When extending the road, preserve through successors, open the old end in mesh and collision, and verify a return route through the next place. Check both directions for dead-bound lanes.
   - **Residency:** keep every lane tile of the place resident in the atlas while the place is active (SP-070: ~543 paths), fed through the stream world's serial runner. Meshes keep their own KEEP/EVICT.
   - **Minimap:** mark the access point on the HUD minimap, clamped to the edge when off view (`street-minimap.ts` `drawExit`).
   - **Server authority.** Match the client’s `i:j:lane:bin` spawn keys in `tools/street-authority/world.ts`. Check `loadPlaces`, city exit ports, `lanesAt` and full asset paths in `PLACE_PACKS`. Rebuild the worker with `build-world.cjs` and test the generated artifact. Coordinate frontend and backend versions for release. A running worker must reload the new artifact.
   - **Moving traffic.** A car keeps its spawn key across tiles. Test a nearby car from beyond the initial tile neighborhood and a newly arrived target absent from the previous report. For `RUA_CARRO_NAO_CONFIRMADO`, inspect target observations and confirmation timing before changing reach. Preserve server checks for valid spawn, road continuity, travel time, height and proximity. See `tools/street-authority/highway.test.cjs`, `street-world-authority.spec.ts` and the backend’s `tests/street-traffic-ids.spec.ts`.
   - **São Paulo fixture ids.** Lane ids in a tile are numbered from the pack, so every SP pack rebuild moves the ids in `tools/street-authority/sao-paulo.test.cjs` and `test:street-contract` fails with `RUA_CARRO_ROTA`. Rebuild the worker (`build:street-world -- --local`), then send `inspectTraffic` for lanes `-9:9:<n>:0` at the fixture's position until one is accepted. The deck id must also reject the same car at y 19.3: several deck lanes still accept it 14 m below the deck, so take the first one that rejects it.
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
- A driver that brakes for a rail it would never touch has a prediction fault, not a rail fault. Read [a wall beside the route](../urbanismo/SKILL.md#a-wall-beside-the-route-is-not-on-the-route) before moving any rail.
- Rail caps (median noses, road ends) are short segments that the place collider pushes along their stored normal. The normal must be perpendicular to the segment, oriented by the side hint; the road direction as normal makes an invisible one-way wall that shoves cars up to 3 m (SP-070 city-end median cap). `sp070-pack.spec.ts` samples the join asphalt every 0.25 m to pin it.
- Far places sit kilometres from the render origin. BatchCuller planes live in render space and batch AABBs in world space, so shift the plane constants by `renderOrigin` (`batch-cull.ts` `readPlanes`); otherwise a far place's batches never draw (SP-070 station invisible).
- Where the city exit arm overlaps the first metres of the highway lead at the same height, give the real-road asphalt a `polygonOffset` so it wins the depth test (no z-fighting).
- Highway terrain: cap the median terrain to the road bed between paired carriageways (`medianCap` in `sp070-road.ts`); the DEM pokes through narrow medians.
- U-turn bulb rows carry the travel tangent: the last row at the exit mouth uses `+W.t`, the exit carriageway's own direction. With `-W.t` the rails of that stretch flip sides and a bar crosses the exit lanes in the mesh only, so collision probes miss it. `sp070-uturn.spec.ts` checks that rails within 60 m of each mouth stay within 20° of the road tangent, for two seeds.
- Service stations need decel/accel tapers with the right rail opened only along them (mesh and collision), plus a separator rail with noses between the tapers (`sp070-sites.ts` `separator`, `skipEdge`).
- Street traffic on place lanes: tag the edges with `PLACE_EDGE_PREFIX` (`placePath`) and the lane position with `laneSlot`. They give the fast lane on the left, heavies on the right, and portal-bound lanes still populated. When a ghost is promoted on a place lane, seat it on the deck (`rideStreetDeck` + `syncMesh`) before the first render, or it shows for one frame at y 0. Its promotion view test adds only `spec.hgt` to the margin and passes the height of the road: adding the height difference exceeds the spawn band and leaves climbs empty.
- `graphics.inView` tests at the camera focus height (`camFocus.y`) unless the caller gives a height, not y 1. Places sit far from y 0, and a fixed height hides cars on screen and shows cars off screen.
- The pedestrian collides with place rails from both sides (`placeRoadPush`, `collide(..., twoSided)`). Vehicles keep the one-sided push.
- For in-game checks, the dev menu (ng serve only) teleports to place test points derived from the live road (`sp070-dev-spots.ts`); add a row for every new place.
- Measure traffic before judging it, in every camera and not only from above. `node tools/street-police/campos.cjs --release --world --view-fill --cams 1,2,3,4 --kmh 40,120,200` drives the real roads with the game's own cameras and compares the cars on screen with the cars the road should carry. Add `--turn`, `--brake`, `--switch`, `--zooms` or `--police` for the other cases. A chase camera sees 212 m of road and no car may appear on screen, so new cars can only come from past that edge. Keep ghosts there (`seedAhead` finds the edge from the camera itself), test visibility at the height of the car's own road, and never pause spawning while the camera turns. Each of these three emptied the road at speed on its own. When comparing two versions, lock the clock, place the car with the tested camera already on, and skip the first 15 s: the hour changes the car limit (14 at 23h, 24 at 15h, 36 at 18h), and cars left over from the start or from another camera hide an empty road. A camera cut is the one moment when cars may appear in the picture, only on the road the last camera did not show (`fillView`). Run that fill in place of the normal `seedAhead` of the same tick, or the earlier seeding blocks it. Spec graphs without a roster seed differently from the game, so test a cut with a roster. At the start, spawn only after a frame was drawn, because the spawn camera is unknown before it.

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

## Dressing a surveyed mountain

- Real relief alone does not identify a place. Follow [Give each mountain its own identity](../arte/SKILL.md#give-each-mountain-its-own-identity) in the same task as the import. OSM tags such as `surface=concrete` and `lit=yes` on SC-390 supply visible evidence. Flag species or weather taken from assumption.
- Measure heights relative to the start line before placing lowland haze, cities or cloud. The far ring reports height from that origin.
- The streamed open world stays in the scene during a challenge, about 48 km from the drift mountains. `campos-scene.ts` hides its static roots while the stage is mounted and restores only those it hid. Any new stage seen by a camera with a long far plane needs the same. Check it by listing draws by distance, since nothing shows in the picture.
- Prove that a visual change leaves drift replays intact: bundle `tools/drift/worker.ts` from HEAD and from the working tree and compare the bytes. Equal bytes cover the road, rails, terrain, collisions and scoring. Keep visual imports out of `campos-route.ts` and the modules it uses.

## References

Complementary skill: load [urbanismo](../urbanismo/SKILL.md) as well for any work on the streets themselves (layout, junctions, kerbs, lots, frontage, vehicle clearance). This skill covers bringing the place in; urbanismo covers making its streets playable.

- [São Paulo city LiDAR](references/lidar-sao-paulo.md): Interlagos lessons (LAZ source, classes, intensity edges, venv).
- [São Paulo](references/sao-paulo.md): big-city lessons (DEM, grade separation, layers, merged avenues, portal, defect probes, islets). Read before touching the São Paulo pack or any dense city.
- [Terrain streaming near tunnels](references/tunnel-streaming.md): stalls near tunnel portals or slow teleports.
- [Kerbs](../urbanismo/references/kerbs.md) and [town streets](../urbanismo/references/town-streets.md) in urbanismo: kerb kinks, junction returns, island noses, bends, earthworks, frontage and street ends.
