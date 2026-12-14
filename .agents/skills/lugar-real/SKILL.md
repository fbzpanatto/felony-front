---
name: lugar-real
description: >-
  Map a real Brazilian highway, serra or town centre into Felony Grid from real data, the way the Campos do Jordão serra (SP-123, DESAFIO DRIFT) and the SP-070 Guararema stretch were built: OpenStreetMap axis, DEM relief, real kilometres, UTM 23S, a per-tile data pack and the shared real-road module. Use whenever the owner names a real place, road, serra or town to put in the game ("lugar real", "rodovia", "serra", "cidade real", "mapear", "como fizemos a serra"), or asks to rebuild or extend a real place.
---

# Lugar real

Every real place uses the same technique. The owner chooses the place; the data comes from open sources; the game draws it with the shared systems. Plan: second-brain `1-projects/felony-grid/architecture/blockchain-plan-v4.1-final/20-real-places.md`. When a new place teaches a lesson, add it here in the same task.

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
   On the second new place, move the generic parts of `sp070/build.py` into a shared `tools/places/` module and keep only the place config per folder.
5. **Shared road module:** feed `realRoad` (one per carriageway, westbound first, eastbound carving on top of its terrain), `roadChunks` per carriageway, `roadTile`, `roadLandscape`. See the traps below.
6. **World integration:** replace the place's corridor in `world-descriptor.ts` (bump `WORLD_VERSION`), stream its tiles, rails into WorldHit, support for player and police, open-ground quads hidden where the place draws terrain.
7. **Lanes:** both carriageways into the lane atlas so traffic, police, GPS and the minimap see them; join the city or the previous place at portal keys. SP-070 is the model (`places/sp070/sp070-lanes.ts`):
   - **City join:** pass the exit to `cutBoundaryStubs` through the perimeter `exits` option, so the avenue meets both carriageways as a signalled 4-way junction. Only the border tile changes; its neighbour along the perimeter changes only that junction's degree. Remove any temporary `pushOut` exit gap once the junction exists.
   - **Keys:** at the city join use the lane-graph portal keys the city ghosts already carry; `<place>|<carriageway>|<lane>|s<k>` keys only between the place's own tiles.
   - **Heights:** `finish()` leaves `ys` at 0; fill them from the section heights, or `nearestOnPaths` loses the elevated road. Throw if `finish()` changes the point count.
   - **Far end:** close it with a U-turn ("retorno") from the outbound lanes into the inbound start. A dead end makes the outbound carriageway dead-bound and empty.
   - **Residency:** keep every lane tile of the place resident in the atlas while the place is active (SP-070: ~543 paths), fed through the stream world's serial runner. Meshes keep their own KEEP/EVICT.
   - **Minimap:** mark the access point on the HUD minimap, clamped to the edge when off view (`street-minimap.ts` `drawExit`).
   - **Server authority:** the backend validates every traffic id the client reports (`tools/street-authority/world.ts` `validateTraffic`, bundled into `felony-backend/runtime/street-world.cjs` by `build-world.cjs`). It must build the place's lanes too, with the same `i:j:lane:bin` keys the client's `laneKey` gives, or every car on the place is refused (`RUA_CARRO_NAO_CONFIRMADO`): no steal, no truck sticker. SP-070 shipped traffic before this and no highway car could be stolen. Model: `loadPlaces` builds the place lanes once at worker start (city exit ports from `tile(seed, 0, -CITY_TILE_RADIUS)`), `lanesAt` answers city tiles first and place tiles after, and `build-world.cjs` embeds the pack as `SP070_PACK` behind a `fetch` shim in `world-worker.ts`. Add a fixture of real highway traffic to `felony-backend/tests/street-traffic-ids.spec.ts`. Deploy front and back together.
8. **Landmarks:** tolls, service stations, town buildings through the building-rig skill.
9. **Verify:** tsc, `npm run verify`, the place, world, stream, lane-graph and world-hit specs, the stream soak, and a headless drive through the place and back counting holds and frame spikes. The serra byte-identity spec (`places/real-road/serra-identity.spec.ts`) must keep passing.
   - Before touching city generation, hash every city tile (|i|,|j| <= 4) on HEAD and diff after the change.
   - The drive probe driver does not avoid cars, and heat 0 does not stop patrol cops or BUSTED. Driving legs with traffic on are only valid with police off; judge traffic from a parked watch at the junction (cars per carriageway, crossings, longest stop).
   - Trust frame numbers only at load average < 3; the machine is shared.
   - Steal and collect a car on the place against the real backend; a 409 there means the server does not know the place's lanes.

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
- The serra keeps its own data loader (`challenges/mountain/campos-*`) as a thin adapter; when it joins the open world (step 4b), move its data out of the bundle into a place pack.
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

## Town streets and highway transitions

- Use the Campos SP-123 descent as the reference for tight, driftable bends. A sharp bend can change heading by 90 degrees or more over its length. Avoid a single angular kink between two straight segments.
- Build the street graph first. At degree-two bends, fit a circular arc tangent to both legs before densifying, computing heights or splitting tiles. Limit each trim by both available straights, adjacent bends, the survey tolerance and the mapped perimeter. Keep the original node ID on the arc, preserve travel direction and protect intersection nodes, portals and hand-designed approaches. Keep tight hairpins. Where several streets meet, round the curb returns separately without moving the intersection. See `tools/places/campos-town/street_bends.py` and `roadBends` in `real-road.ts`.
- Give asphalt a continuous vertical profile. Smooth deck elevations along connected streets with distance-aware weights, pin the highway join, share one height per junction and reapply grade limits. Preserve long climbs and descents. Carry grade through sample boundaries. Blend the terrain into the deck beyond the pavement. Use that profile for rendering, wheel support, barriers and collision. See `street_profile.py` and `town-pack.ts`.
- Check lane counts in both directions along the entire approach. When a single playable axis represents both carriageways, preserve both directions through one-way survey fragments. At a real split, start from the lane centers, open the median gradually and continue the markings. Keep genuine urban one-way streets.
- Match the SP-123 and SP-070 finish across the join. Share grass texture scale and phase, asphalt colors, stripe widths, edge treatments and vegetation. Introduce urban curbs and sidewalks gradually. Avoid abrupt palette changes or untextured park fills at tile boundaries. Keep plants clear of roads, water, sight lines and reserved lots.
- Validate curvature, grade changes over a wheelbase, continuous lane width, reachability, seams and barrier clearance after rebuilding. In Organic City, load the surrounding tiles and drive both ways through the transition. Inspect tight bends, grades, intersections and tile crossings from the player's camera. Verify newly streamed tiles remain visible after moving away from the first loaded area.
- In the playable world, use the shared mountain pavement geometry and derive rail collision and wheel support from its cross sections. A road painted onto terrain is only a survey preview. Check both ends and the midpoint of each rail for interference with another street. Keep the highway portal open and route streets through the town.
- For Campos vegetation, use the DEM to vary the mix of open high ground, mixed woodland and araucarias. Treat the distribution as an artistic approximation. Reuse pilot trunk and leaf meshes, replace existing tree slots and compare triangles and draw calls per sector against the original placement. See `town-forest.ts` and `tools/places/campos-town/check-forest.cjs`.

## Playable street ends and roadside barriers

- Audit degree-one nodes after enforcing the approved world accesses. In Campos, the SP-123 portal is the only external access. Preserve its divided approach. Use the narrow two-way SP-123 profile as the minimum for ordinary through streets. Keep dedicated one-way ramps, separated carriageways and roundabouts where needed.
- Prefer an internal T junction or a connection between facing ends. Check the approach tangent, the crossing angle, terrain along the path, nearby intersections and the full road width. Respect rivers, railways, parks, barriers, private roads and the survey perimeter. Try a tangent curve when a straight connector fails. Tag gameplay links separately from source roads. See street_links.py and curved_links.py under tools/places/campos-town.
- In Campos, preserve useful through routes. Where a direct connection would cross a protected feature, shorten the branch and retry a safe curved connection. Recursively prune unresolved branches to the last genuine junction before rounding bends, profiling and tiling. Check exposed forks for folded pavement. Never add turnaround bulbs or end caps. See through_streets.py. The SP-123 portal must be the only degree-one node.
- At acute forks, level the shared pavement through the actual overlap. Measure grade along the rail arc. Try unequal trims and a rounded nose where space allows. Reject self-joins, folded offsets and rails inside a drivable lane. Build curb returns through TownCorners. Adjacent tiles must agree on trimming and emit each arc once.
- Rebuild from cached survey data. Run validate.py, check.cjs, check-world.cjs and check-forest.cjs. Check both lanes, round-trip access, wheelbase grade changes, terrain clearance, continuous passage through former street ends and the absence of internal dead ends. Compare unmatched rail endpoints across all loaded sectors, including height. Keep regression cases at actual problem intersections. Inspect the results in Organic City at driving height.

## Effects on elevated roads

- CityService.wheelSurface returns absolute heights for real places. Apply altitude once. Sample each wheel independently, align rubber marks with the local slope and emit drift smoke at the wheel contact height. Refresh the particle floor after vehicle support updates.
- Follow the player’s road elevation with the sun shadow camera during play and teleportation. Check the occupied vehicle on high and the contact shadow at lower tiers. Verify the existing nitro exhaust, particles, smoke and tire marks during an actual downhill and uphill drive, including after a floating origin change. See the [vehicle effects checks](../car-rig/SKILL.md#effects-on-graded-roads).

## Joining interpreted highways to a surveyed mountain

- Build each direction independently. If a directed route stops short, inspect the adjacent OSM nodes and ways. A missing ref can hide a valid one-way link. Cache the verified way and assert both endpoint IDs and direction before including it. The SP-123 example is way 878768892 in tools/places/taubate/build.py.
- Keep the turnouts inside the interchange. Split the inner lane for each branch and leave its through successor connected. Omit the outer bulb wall in both mesh and collision. End median rails before the decks converge and sweep vehicle-width probes along both lane centers through the whole taper.
- Pin position, heading and elevation at a shared tile edge. Give each side one terrain owner. Remove the challenge runout only on the connected side. Check the rendered cross sections after bend fitting and the actual grade on offset lanes. Reset kilometre numbering at a change of highway without interpolating intervening signs.
- Reuse the surveyed one-way circulation beyond the summit to close traffic. Pin the city exit tile for direct teleports outside the city so the lane builder can read its portal keys. Use the full asset path in the authority worker because different packs reuse manifest and tile names.
- Keep the challenge survey as byte-identical input to the public pack. Load it before constructing either the challenge or the open-world mountain. Use campos-fixture only in offline tools and specs. Compare city soak output against both an isolated HEAD and the original worktree when unrelated traffic edits are present.
- A ready road model does not mean the asphalt is visible. Before a long DEV teleport, finish the nearby mesh tiles, mount the site and refresh open ground. Check the first playable frame in Organic City.
