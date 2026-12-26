# Surface contract and diagnosis

Start under `src/app/services`. Follow current call sites if paths moved.

## Locate the defect

1. Record map, mode, tile, layer, local and world XYZ, floating origin, previous contact, heading, speed, camera and loaded neighbors. Reproduce the same approach in both directions. Capture stationary and interpolated moving poses.
2. At the same instant and coordinates, compare the reachable rendered triangles with the queried surface, then compare axle or wheel contacts with body pose and effects. Exclude paint and decoration. On stacked roads isolate the intended deck before measuring. A ray from above all roads can hide a wrong-level result.
3. If geometry disagrees, inspect triangle splits, crown, widened strips, junction endpoints, transforms, index bounds and streaming. If samples agree but the car jumps, inspect support span, layer history, unavailable data, grade, suspension and interpolation. Check collision separately.
4. If only the effect disappears, reproduce on flat pavement and slopes at several angles. Inspect `graphics/road-depth.ts`, asphalt material, `vehicles/neon.ts` and tire marks. Check depth bias, render order and occlusion. Never lift the entire road or car to hide clipping. Recheck wheel clearance and true occlusion.

## Keep one owner per responsibility

- **Geometry.** Trace `places/real-road/{road-mesh,road-strip,road-surface-index,axle-support}.ts`. Use the same triangle positions, diagonals and transforms for rendering and contact. Smooth at generation. Keep shared math deterministic and usable without WebGL in workers and replay.
- **Map data.** Inspect `places/campos-town/{town-road,town-surface,town-world,town-stream}`, `places/real-road/real-road`, `places/sp070` and `places/taubate`. Keep coordinate conversion, connectivity, material, level selection and lifetime with the map. Retain support identity and grades. Distinguish unavailable data from a legitimate zero height. Preserve existing fallback behavior outside loaded decks.
- **Layer continuity.** Use prior level, connected entrances and previous contact. Test over and under the same crossing, including teleport and re-entry. Keep procedural paths in `city/river-contact` and `game/street-overpass-support` removable. Preserve live Organic City connections until retirement is authorized.
- **Vehicle contact.** Trace `city.service`, `game/{vehicle-support,place-support,player-driving}`, police, traffic, trailers and `challenges`. Preserve caller-specific wheelbase, half-length, articulation, banking and slope effects. Check remote actors near map boundaries. Avoid retuning grip, drift, scoring or suspension to hide geometry errors.
- **Effects.** Resolve ground at the rendered pose on the same layer. Sample the footprint across curves and tile edges. Keep visual offsets out of physics.
- **Runtime.** Reuse spatial bins and caller-owned storage. Release tile entries on eviction. Check reload and origin shifts. Avoid whole-world raycasts, duplicate permanent meshes and per-frame allocation. Reserve independent ray tests for offline validation.
- **Authority.** Trace `tools/street-authority`, `tools/drift` and sibling backend consumers. Keep validation and authoritative outcomes on the server. Check worker versions before attributing replay differences to physics.

## One height at a point

Lessons from São Paulo, where streets of one level overlap at different heights and a street can go on at another level. The files are in `places/campos-town`.

- **One function answers for everything.** Asphalt strips, junction discs, kerbs, low walls and sidewalks take their height from `TownGrade.at`, and wheel support reads the triangles built from it. A piece that works out its own height shows as a step, a floating kerb or a wheel in the asphalt.
- **Say which street asks.** Pass `near`, the height of the road's own centre line. Without it the answer is the plain blend of every street around the point, which bends a street towards its neighbour. With it, a street at another height lets go as soon as a kerb fits between the two (`street-blend.ts`).
- **A kerb laid out offline brings its height along.** In São Paulo a point marked as kept already has its final height, and `TownGrade` must not blend it again. Everything else still asks `TownGrade.at` with the street height as `near`.
- **Compare drawn heights.** To decide whether a kerb crosses another road, where a wall's height band ends or whether a tunnel has a roof, ask `TownPack.drawnLevel(x, z, y)` for the pavement drawn nearest to height `y`. A centre line can be well off the height drawn at the edge of its road.
- **A grid cannot hold a step.** Heights cached on a grid smear the edge between two streets. `TownGrade.at` returns the exact height wherever it leaves the plain blend.
- **At a level change both levels ask the same streets.** Each pack draws a part of the asphalt there. `TownPack.levels` gathers the streets of every level around the point, and `StreetBlend.letGo` keeps only those that run at the asked height, so both packs get one answer. An earlier version let one level draw the line and eased the other to it (`town-seams.ts`). It left steps beside the line, and nothing uses that file now.
- **A road of another level counts only while it runs at the asked height.** When every road counted, avenues folded for tens of metres beside each ramp. A road that passes over or under, or that has left with room for a kerb, has no say. Three other ideas failed. Each level alone left a step at every change. A blend window along the slope bent the deck. An avenue that kept its height up to its edge, with a wall inside the lane, left banks of earth.
- **Approved maps stay byte-identical.** Put new behaviour of a shared file behind an optional flag (`flatWalk`, `footed`) or `pack.campos`, then [prove it](verification.md#prove-that-other-maps-did-not-move).
- **Mind the cost.** The mesh asks for the height of every vertex. Allocating objects, or walking the streets twice per lookup, more than doubled the time to build a tile. `StreetBlend` reuses its buffers and `TownGrade` keeps recent answers.
