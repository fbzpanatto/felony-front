# Seeded regional graph

`src/app/models/regional-plan.ts` provides a pure, bounded regional query contract. A region groups 8 × 8 centered 80 m chunks. Region (0,0) covers X/Z from −40 inclusive to 600 exclusive, and coordinates use floor division with that origin. Neither Three.js nor streaming participates in the calculation. Each request emits at most 25 nodes, 32 road edges, four shared portals, four district records, four destination anchors and one optional water reservation. No module-level plan or graph cache is retained. The diagonal test visits 17 regions spanning 10.24 km along each axis. This models a sparse traversal of a logical area exceeding 100 km².

## Contract

- The input is the canonical 32-character lowercase hexadecimal seed. The regional version has its own `region-plan-v1` namespace. Decision inputs are UTF-8 schema bytes, 16 seed bytes, one decision domain, then region X, region Z and choice slot as signed little-endian int32. FNV-1a runs with 32-bit arithmetic. The model accepts signed int32 region coordinates. Use the world descriptor and logical ID together when identifying data across pinned worlds. The current runtime prototype descriptor remains the legacy-world descriptor.
- The smaller neighboring coordinate owns a portal. Its ID, position, two-way arterial profile, ground elevation and tangent along positive world X or Z agree in both request orders. The adjacent approach centerline follows the tangent before its first bend. Offsets are selected from 274 to 370 m in 4 m steps so portals remain away from regional corners and from 80 m chunk corners. Neighbors can derive a shared record without generating each other's plans.
- A two-way arterial ring connects all approaches and district entrances. Regional variants add an X shortcut, a Z shortcut or four links through a central junction. A collector leads into each quadrant and may support a one-way loop in either direction. The loop returns to its own collector, so any landmark is reachable both ways at the directed road-node level. The constituent edges define full centerlines, with region ownership, endpoint IDs, direction and road hierarchy. Junction, lane movement and turn-radius rules belong to the geometry integration.
- District density samples a bilinearly interpolated field from a 1,920 m lattice. Land use follows density and river adjacency. The local collector indicates preferred frontage orientation. Every region has one access anchor per landmark kind (home, workshop, bank and police), with a seed-dependent permutation across its districts. A bounded Fisher–Yates shuffle mixes the upper 16 decision bits using an independent slot for each step. These are road attachment candidates. Building footprint, access side and exact playable spawn placement are deferred to parcel and navigation work. The regular four-sector skeleton is this first planning model's constraint.
- A seed-chosen row in each five-row group may reserve an east–west 20 m water corridor. The north approach crosses it in a straight segment and holds a 32 m lateral reservation on either side of the crossing center. The lowest supported row cannot publish a strip because its crossing would have no northern approach. Reservations stay inactive until Module 09 supplies a complete bridge with grade, geometry, safety and navigation validation. The graph at this stage is flat and fully connected.

## Evidence

The [overlay](overlay.svg) depicts logical plans on negative coordinates for two benchmark seeds. Fine lines are streaming cells and dashed lines are region boundaries. References 07–09 inform the mix of branch access and local connections. Reference 11 informs the independent cell/road layers. References 04–06 inform the corridor and protected crossing. The prototype reserves flat-centerline capacity only. Curved river banks, parallel marginal roads, ramps and overpasses remain Module 09 work. The road outlines omit graded surfaces, clearance and collision assertions, which belong to Modules 05/08/09/12. No existing game renderer, roads, physics, POIs or performance settings were modified by this package.

Tests exercise reverse and concurrent request orders, signed extremes, actual approach tangents, aliases at grid corners, structural road variation across four seeds, landmark attachment permutations, finite output bounds, directed reachability across 25 regions, planar centerlines with no sampled accidental crossings/overlaps and seam-continuous water reservations. Minimum straight component length is checked at over 36 m in the test sample. This is a planning sanity floor. Road geometry and vehicle traversability have separate acceptance criteria.

From the game root:

```sh
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots --include=src/app/models/regional-plan.spec.ts
node_modules/.bin/esbuild tools/regional-plan/overlay.ts --bundle --platform=node --format=esm --outfile=/tmp/felony-regional-overlay.mjs
node /tmp/felony-regional-overlay.mjs > /tmp/felony-regional-overlay.svg
cmp docs/organic-city/04-regional-planning/overlay.svg /tmp/felony-regional-overlay.svg
sha256sum --check docs/organic-city/04-regional-planning/source.sha256
```
