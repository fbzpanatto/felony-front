# Detached corridor reservation

The bounded Module 07 contract describes one level-0 arterial with the two straight mouths of the [sealed corridor](../05-curved-corridor/README.md). It derives station polygons and paths from `buildCurvedCorridor()` and `sampleCorridorAt()`. The [fixture](reservation-probe.ts) passes the existing `CROSSWALK` and `STOP_BAR` extents from `signal-lamp-geometry.ts`. The game still owns and renders its legacy markings and signals.

- Distances, positions, widths, heights and margins are in metres. Centerline station increases from `(0, 960)` toward `(0, 1200)` regardless of lane travel. At the far mouth, the same node-local distances convert back to reversed canonical station ranges. Each mouth owns its junction-side approach envelope, crosswalk band, inbound half-width stop envelope and combined frontage exclusion. These are reservation envelopes, rather than dimensions for painted stripes or a full cross/T intersection.
- The 27.6 m carriageway sits at Y 0. Each usable sidewalk spans from the curb to the ±19 m corridor edge, with the walk center at ±16.6 m and Y 0.2. The 38 m reservation derives from the sealed curve and serves a different purpose from the 80 m legacy pavement width and streaming cells. Curb and walk paths share the curve's station cuts, while the logical owner IDs derive from the road, end node and side.
- Frontage starts after each 30 m protected collar. A 0 m symmetric margin leaves station `[30, 210.7216547281941]` on each side. An independent 2 m descriptor leaves `[32, 208.7216547281941]`, maintaining the pavement and walks. The input margin must be finite, nonnegative and leave positive frontage. Crosswalk and stop extents must be strictly ordered, finite and fit both collars. The bands and their gap must stay strictly ordered in sampled world Z at both mouths. Frontage edges and walk paths must each retain a positive sampled world Z span on both sides. These checks reject spans lost to floating-point rounding without adding a physical clearance rule. Descriptors capture and freeze their own extents.

References 01 and 03 show zebra crossings and sidewalks as distinct from the travel lanes, and 02 illustrates the later minimap requirement. References 07–08 show curved corridors serving adaptable frontage, 10 separates profiles from alignment and 11 separates road ownership from cell slicing. The model takes dimensions from the game contracts and sealed geometry. It produces no visual capture, real signal controller, pedestrian route, parcel or runtime integration.

## Reproduce

```sh
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/models/corridor-reservation.spec.ts \
  --include=src/app/models/curved-corridor.spec.ts \
  --include=src/app/models/road-profile.spec.ts \
  --include=src/app/models/road-lanes.spec.ts \
  --include=src/app/models/legacy-road-edge.spec.ts \
  --include=src/app/models/regional-plan.spec.ts \
  --include=src/app/services/traffic/orthogonal-road.spec.ts
scratch=$(mktemp -d)
node_modules/.bin/esbuild docs/organic-city/07-corridor-reservation/reservation-probe.ts \
  --bundle --platform=node --format=esm --outfile="$scratch/reservation.mjs"
node "$scratch/reservation.mjs" >"$scratch/reservation.json"
cmp docs/organic-city/07-corridor-reservation/reservation-probe.json "$scratch/reservation.json"
sha256sum -c docs/organic-city/07-corridor-reservation/source.sha256
```

The [probe output](reservation-probe.json) records the actual mouth ranges, side intervals and outer-edge coordinates at all three cell seams. The spec compares both neighboring cells against the global frontage boundaries under shuffled reads. Legacy parity uses the [frozen trace and orthogonal oracle](../audit-followup/contracts/run-and-parity.md#frozen-orthogonal-oracle).

The focused Karma run passed 40/40 on Chrome Headless 158 with a loopback host bind. It includes tiny positive spans and gaps that collapse at world coordinates, a far-mouth-only collapse and a short representable interval. App and spec TypeScript checks passed. The legacy trace matched byte for byte (`ed5ee6a3659e617a89c4495aa663d67a955e2909e3447f336e066f51fb073ba3`), the orthogonal oracle passed and all six prior source manifests verified.
