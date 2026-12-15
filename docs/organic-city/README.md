# Street city

## Street police engine

The street city runs [StreetPolice](../../src/app/services/police/street/street-police.ts) in patrol, chase, search, and reverse modes. All cops share one [reverse-Dijkstra route field](../../src/app/services/police/street/street-route.ts) on the lane graph. It rebuilds every 0.5 s or when the target path changes. On the streamed lane atlas the rebuild runs in 2 ms slices per frame; in the meantime cops keep the previous field, or take a preferred exit when the graph has just changed. Cops pursue directly when they have [line of sight](../../src/app/services/police/street/street-sense.ts). Overtaking uses `freeLane`, a port of legacy `gapPlan`.

The engine reuses [WorldHit](../../src/app/services/game/world-hit.ts), [wave and heat handling](../../src/app/services/game/wave-heat.ts), legacy spawn rules, and [PoliceYield](../../src/app/services/traffic/police-yield.ts) for civilian traffic. [PIT](../../src/app/services/police/street/street-pit.ts) runs during chases above a minimum heat, and a [helicopter](../../src/app/services/police/street/street-heli.ts) joins once heat reaches the wave's helicopter threshold; it loses the player under the flyover deck. Roadblocks, box-in maneuvers and foot pursuit are not ported. Pedestrians were removed from the game.

From the repository root, run `node tools/street-police/soak.cjs`.

## Organic City preview and tools

Gameplay starts in [Campos do Jordão](../../src/app/services/places/campos-town/campos-world.ts). [Town buildings](../../src/app/services/places/campos-town/town-houses.ts) use GLB assets. The SP-070 toll plazas and fuel stations still use procedural geometry. The former Organic City generator remains available for offline tools and previews.

- **Descriptor:** [world-descriptor.ts](../../src/app/models/world-descriptor.ts) fixes the 100 km disc, the coast, the regions and the city tile box. `tileKind(i, j)` returns `street-city`, `open` or `sea`.
- **Tiles:** [organic-street-tile-city.ts](../../src/app/models/organic-street-tile-city.ts) builds one tile with a read-only halo of its neighbours. Ids come from position, and every road, junction, lot and collider that crosses a seam has a single owner tile. If a tile cannot be built, `plainStreetTileCity` gives a deterministic lawn instead.
- **Traffic, police and signals:** each tile ships its own lanes. [lane-atlas.ts](../../src/app/services/traffic/street/lane-atlas.ts) stitches them at the seams and bumps `version` on every change. Traffic, police, [signals](../../src/app/services/city/street-signals-hub.ts), GPS and the minimap resync on that version.
- **Floating origin:** [render-origin.ts](../../src/app/services/graphics/render-origin.ts) moves the render origin on a 4.8 km grid and shifts `scene.position` to match. It stays at (0, 0) while any city tile can be resident, because city wall shaders use world positions. Gameplay and physics stay in float64 world metres. Open and sea tiles get flat [ground quads](../../src/app/services/city/open-ground.ts); sea tiles and unloaded city tiles act as walls. The DEV menu has teleport buttons to 50 km and about 97 km.

Checks, run from the repository root:

- `node tools/street-traffic/soak.cjs 120 --stream` drives traffic and police over a 5 x 5 tile atlas while tiles load and unload.
- `.phase-notes/stage4-origin-probe.cjs` (local, not tracked) checks render precision and the coast wall at both teleport targets against a running dev server.

## Lessons from retiring procedural buildings

The original checkout rendered the parks in Campos even though Git ignored their GLBs. A clean worktree exposed the missing files. [Park placement](../../src/app/services/places/campos-town/town-parks.ts) builds URLs from model names at runtime, so a successful TypeScript build cannot prove the assets will ship.

- **Check the release from a clean worktree.** Keep concurrent tasks in separate worktrees. Record the base commit and compare the same routes in the same browser before updating a geometry fingerprint.
- **Follow dynamic asset paths.** Resolve park names and the [building catalog](../../src/app/services/places/campos-town/town-lots.ts), including each urban LOD. Check Git tracking and compare file contents against the production output. Scope ignore exceptions to the asset directory.
- **Separate preview and gameplay dependencies.** Keep [facade painters](../../tools/organic-city-drive/buildings/) and [wall map loading](../../tools/city-preview/facade-maps.ts) in the preview tools. Check production bundle inputs and copied assets separately. Shared ground materials, fuel stations, toll booths and bridge physics still have runtime consumers.
- **Verify server behavior independently.** The [street worker](../../tools/street-authority/world.ts) uses [collision bounds](../../tools/street-authority/collision-bounds.json) tied to the world seed. Compare movement and traffic decisions against the previous worker when changing those data. The [payload test](../../tools/street-authority/payload.contract.ts) captures serialized requests at the HTTP client and parses them with the backend schema. It does not exercise authentication or database writes.

## Rivers, bridges and the flyover

M3 infrastructure, steps 1–3 of plan 09. Everything is deterministic per world seed and needs no network between tiles: each tile derives the same records from the seed.

- **River:** [world-rivers.ts](../../src/app/models/world-rivers.ts) places one seeded river on a horizontal tile seam (z = ±180 m), about 2.4 km long. Water sits at y = -2.5 m. Two-way marginal avenues (road role `marginal`) run on both banks. No lot, face or dead end may sit in the corridor, and local streets stay clear of it.
- **Bridges:** every network edge that crosses the water becomes a bridge at full avenue width. [world-bridges.ts](../../src/app/models/world-bridges.ts) gives a cosine hump from the bank-head junction mouth to a 0.8 m crest on the seam, with a grade of at most 7.5%. Junctions stay flat, and both tiles agree at the seam. [street-river.ts](../../src/app/services/city/street-river.ts) draws the slab, the parapets with rounded corners that drop to the bank wall, and the bank walls. [organic-district-surfaces.ts](../../src/app/services/city/organic-district-surfaces.ts) lifts road, markings, curbs and sidewalks on a 2 m grid. Vehicles ride the deck through `rideStreetDeck`, sampled under both axles, and people on foot use `streetDeckY`.
- **Flyover:** [world-overpasses.ts](../../src/app/models/world-overpasses.ts) picks one tile per city (`flyoverTile(seed)`, among 12 ranked candidates, never on a river row). In that tile the N-S avenue flies over the E-W spine: 4.5 m clearance, 5.4 m crest, 7% grade, ramps of about 90 m.
  - **Under-crossing:** the ramps would close two exits of the central roundabout, so `stitchSpine` in [organic-street-region.ts](../../src/app/models/organic-street-region.ts) removes the roundabout. The spine passes straight under as a plain street with no junction, and no turn connects the two roads. The avenue becomes two `flyover` edges that end on dead-ends hidden inside the ramp bodies, and the lane graph joins them with level-1 connectors, so traffic crosses toe to toe. Cross streets that T into the ramps are carved out. Tiles without a flyover are byte-identical to the plain generator.
  - **Deck:** it spans only the spine carriageway and sidewalks plus a 1 m gap (`halfM`, about 15–19 m), on abutments with no pier.
  - **Levels:** lanes on the flyover have `level` 1 and per-point `ys`. A vehicle's `deckLevel` turns to 1 only inside the toe band; a car under the deck stays at ground level, and lane rebinding checks the level.
  - **Support and collision:** [street-overpass-support.ts](../../src/app/services/game/street-overpass-support.ts) handles the ride, the collision (parapets on level 1; ramp body and abutments on level 0), the walker blocking on foot (`streetOverpassBlocks`), the sight cut between levels used by street police (`flyoverLevelCut`) and the helicopter (`underStreetFlyover`), and tyre marks on the ramp (`streetOverpassY`).
  - **Drawing:** [street-overpass.ts](../../src/app/services/city/street-overpass.ts) draws ramps, deck, abutments and parapets; the ramp parapet starts where its collider starts (profile y = 0.3 m).
- **Minimap:** the minimap and compass rose turn with the camera, so map-up matches screen-up. The player arrow shows the car heading. Loaded flyovers are drawn as an amber band with an icon, which sticks to the rim when the flyover is out of view.

Known limits:

- The river and the marginal avenues end abruptly at the city edge; step 4 (highway and terrain) should continue them.
- A walker who leaves a car already inside the ramp band is not pushed out and can walk through the ramp body; the car cannot be left while on the flyover.
- Restart rebuilds the chunk meshes around home behind the loading screen (`Street spawn: ready in N ms` in the DEV console).

Checks:

- Specs: `world-rivers`, `organic-street-river`, `world-overpasses` (no roundabout or junction at the crossing, continuous spine, 4.5 m clearance over the spine band, level-1 continuity), `street-overpass-support`.
- `STREAM_SEED=deadbeef00000000000000000000000c node tools/street-traffic/soak.cjs 120 --stream`: this seed has a flyover inside the soak window, and the soak reports cars on the deck.
- `node tools/street-river/deck-probe.cjs` checks wheel and walker heights on a bridge.

## Real places: SP-070

The first real place is a stretch of the SP-070 (Ayrton Senna / Carvalho Pinto) near Guararema, built from real data the way the [lugar-real](../../.agents/skills/lugar-real/SKILL.md) skill describes. The skill is the standard for every new real place.

- **Data:** a per-tile pack in `public/assets/places/sp070/v<N>/`, built offline by `tools/places/sp070/build.py`. The game fetches it only near the place. Geometry comes from the shared [real-road](../../src/app/services/places/real-road/) module, which the DESAFIO DRIFT serra also uses.
- **City join:** the avenue at the exit X continues north across the perimeter road as a signalled 4-way junction in city tile (0,-4). The perimeter's `exits` option (`cutBoundaryStubs` in [organic-street-perimeter.ts](../../src/app/models/organic-street-perimeter.ts)) keeps the stub, so only that tile changes.
- **Lanes:** [sp070-lanes.ts](../../src/app/services/places/sp070/sp070-lanes.ts) puts both carriageways into the lane atlas, with heights, real speed limits, taper connectors and a U-turn at the far end. All lane tiles of the place stay resident while it is active. Traffic, police, GPS and the minimap see the highway like any city street.
- **Minimap:** an "SP-070" marker shows the exit; when the exit is out of view, the marker sticks to the minimap edge in its direction.

Checks:

- Specs: `places/**` (including `serra-identity`, which pins the serra byte for byte), `sp070-lanes`, `sp070-pack`, `lane-graph`, `world-hit`.
- `node tools/places/sp070-drive-probe.cjs` drives city → exit → highway → back against a dev server on port 4300, then watches the junction parked for 120 s. Its driver does not avoid cars or police, so trust the parked watch for traffic and use the driving legs only with police off.
