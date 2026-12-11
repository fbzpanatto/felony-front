# Detached road-first parcel planner

`buildCorridorParcelPlan()` in the [model](../../../../src/app/models/corridor-parcels.ts) converts the approved curved road and its [approach and sidewalk reservation](../../07-corridor-reservation/README.md) into two roadside strips. It preserves the level, profile and eligible frontage derived from the road. Each strip starts at the outside sidewalk line and extends along world X. Eight bins per side divide canonical centerline station. A bin uses all sampled frontage vertices to inscribe a cardinal rectangle with a positive gap to adjacent slots and to the road. IDs derive from the corridor, side and bin. Geometry and identity have no dependency on the streaming grid.

| Detached input | Unit and supported values | Effect |
| --- | --- | --- |
| `seed` | 32 lowercase hexadecimal characters | Resolves ties among equally central eligible workshop slots by deterministic rank. |
| `reservation` | [Module 07 recipe](../../07-corridor-reservation/README.md), including distances in metres | Derives approach exclusions, eligible frontage, sidewalk and curb. The fixture passes actual crossing and stop extents. |
| `blockDepth` | Metres, greater than 0 and at most 24, with positive represented depth | Sets the lateral planning strip depth. The feasible baseline uses 24 m. |
| `frontSetback` | Metres, 3.9 through 24 inclusive | Sets the street-facing empty margin. The 3.9 m baseline matches the audited building-kit walk allowance. |

The output descriptor copies and freezes the validated input and its reservation. A new margin or seed produces a new descriptor. It cannot revise an active run. Ordinary envelopes use the 12 × 10 m feasibility witness, the workshop uses 16 × 12 m, and both reserve a conservative 1.9 m assembly overhang. Back and end clearances are 1 m. Empty, valid lots remain intentional open space when the ordinary envelope cannot fit.

A required workshop has its own stable program ID. The planner tests both sides and selects one eligible lot by centrality and seeded tie-break. The 1.8 m grade-level strip connects the same-side sidewalk center to the exterior forecourt, short of the allowed workshop envelope. Both forecourt vertices reuse the station of their matching sidewalk edge. The static vehicle anchor uses the same-side outer directed lane. A conservative world-axis box around the turned sedan must fit inside that lane and slot. The planner reports explicit rejection when the program cannot fit with both accesses. The anchor has no service entitlement and the workshop retains its closed facade.

The [probe](probe.ts) invokes the actual `Lot.buildable`, footprint and procedural workshop generator for both road sides and two detached margin recipes. Each workshop assembly emits 39 parts and two road-facing shutters. The minimum measured clearance to a lot edge was 2.845 m, to the walkway end 3.717 m, and from a projected sedan corner to its lane boundary 2.332 m. The unit tests check disjoint parcels, clearance within each road-derived strip, both approach directions, copied inputs, distinct seeded selection, invalid or infeasible inputs, and area/identity invariance under reversed cuts across three lattice origins. Actual collision registration, moving vehicle access, lighting, asset realization and eviction are later gates.

References 01–03 show the legible road, walk and frontage layers in the game. References 07–08 inform curved fronts and differentiated building placement. References 10–11 inform the profile and ownership boundary. The model uses audited dimensions. The scope has no visual change, City Lab feature, runtime consumer or new service authorization.

```sh
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/models/corridor-parcels.spec.ts \
  --include=src/app/models/corridor-reservation.spec.ts \
  --include=src/app/models/curved-corridor.spec.ts \
  --include=src/app/models/road-profile.spec.ts \
  --include=src/app/models/road-lanes.spec.ts \
  --include=src/app/models/legacy-road-edge.spec.ts \
  --include=src/app/models/regional-plan.spec.ts \
  --include=src/app/services/traffic/orthogonal-road.spec.ts
fg_scratch=$(mktemp -d)
node_modules/.bin/esbuild docs/organic-city/08-road-first-frontage/planner/probe.ts \
  --bundle --platform=node --format=esm --outfile="$fg_scratch/probe.mjs"
node "$fg_scratch/probe.mjs" > "$fg_scratch/probe.json"
cmp docs/organic-city/08-road-first-frontage/planner/probe.json "$fg_scratch/probe.json"
sha256sum -c docs/organic-city/08-road-first-frontage/planner/source.sha256
```

Legacy verification reuses the [orthogonal oracle and frozen trace](../../audit-followup/contracts/run-and-parity.md#frozen-orthogonal-oracle).
