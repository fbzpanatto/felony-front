# First curved corridor geometry

The pure Module 05B fixture models the straight legacy connection from world (0, 960) to (0, 1200) with a 7 m bow between two 30 m straight collars. It keeps the existing four-lane profile, direction-specific lane offsets and endpoint grid coordinates. [Feasibility and future consumer gates](feasibility.md).

## Geometry contract

`buildCurvedCorridor()` returns one level-0 edge. Canonical reference station increases toward +Z, using fixed Simpson integration intervals with exact collar joins. `sampleCorridorAt()` evaluates the piecewise-linear cross-section sweep. Travel poses from `sampleCorridorLane()` use the same reference station for both directions and reverse the tangent and signed curvature for the -Z lanes. This station measures centerline distance. An offset lane has its own traveled length. Each stable lane ID uses the edge ID, direction and profile lane index. The collared endpoint maps to the matching legacy grid node, cardinal direction and lane index.

`projectCorridorPoint()` inverts the sampled XZ sweep over the reserved strip with bounds checks and a fixed bisection limit. Nonfinite and outside points return `null`. The 27.6 m asphalt top is at Y 0. The ±16.6 m walking lines sit at Y 0.2, inside the ±19 m reservation. Point samples on the exact curb edge use asphalt height. Projection snaps lateral round-off within 1e-9 m at the curb and reservation boundary. Tangent and curvature give smooth interpolated guidance between stations. Surface outlines use straight chords between the same station samples.

`corridorCellFaces()` clips convex asphalt and sidewalk top polygons to the centered 80 m cells. This fixture fits strictly inside X column 0. Only the four Z rows emit faces. The two cells bordering a seam calculate the same intersection coordinates and station/offset attributes. Station and signed offset are available as metre-based texture coordinates. Each face belongs to its own cell. Faces have positive area in the (X, Z) plane. Three.js top-facing triangles would reverse that order to face +Y. The two top bands use separate elevations at the curb. Vertical curb faces and merges into the surviving straight junction surfaces need the physical integration pass.

At the Z 1080 m seam, X -12 m changes from asphalt to sidewalk while X 18 m changes from sidewalk to asphalt. The physical pass must replace the union of both footprints and reserve affected frontage before rebuilding. The regional portal check uses the neighboring dry plans near (-2, 1), where the canonical tangent is +X but travel into the west approach is -X. That check validates input orientation only. The pure curve query owns one fixed dry fixture and rejects unsupported cells, outside points and unknown lane IDs.

## Evidence

The sampled edge has 63 stations and a 3.948 m maximum interval. Its 240.721654728 m centerline differs by less than 0.000001 m from the dense 28,800-interval reference. Across 33,418 position checks at center, lane, road edge, walking and reservation offsets, the maximum error was 1.474 cm. Projected reference station and signed offset round-tripped within 1e-8 m. Clipped faces keep positive area and convexity, match the complete footprint area, have disjoint interiors and share exact seam vertices under shuffled rebuilds. Each oblique seam cuts the two reservation edges about 0.711 m apart in sampled station.

The [generated top view](overlay.svg) uses input references 01 and 02 for readable markings and navigation context, 07 and 08 for gradual bends, 10 for separate lane and roadway bands, and 11 to distinguish physical cell edges from the road graph. The widths follow the measured legacy profile. The diagram uses only generated data. It contrasts the straight and curved footprints and shows both directions across the three cell cuts. It is a geometry preview. Integrated render, parcel clearance, collision, vehicle motion, pedestrian access and streaming performance still need validation.

```sh
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/models/curved-corridor.spec.ts \
  --include=src/app/models/road-profile.spec.ts \
  --include=src/app/models/road-lanes.spec.ts \
  --include=src/app/services/traffic/orthogonal-road.spec.ts
node_modules/.bin/esbuild tools/curved-corridor/overlay.ts --bundle --platform=node --format=esm --outfile=/tmp/fg-05b-overlay.mjs
node /tmp/fg-05b-overlay.mjs >/tmp/fg-05b-overlay.svg
cmp docs/organic-city/05-curved-corridor/overlay.svg /tmp/fg-05b-overlay.svg
sha256sum -c docs/organic-city/05-curved-corridor/source.sha256
```

The [frozen orthogonal oracle and legacy trace](../audit-followup/contracts/run-and-parity.md#frozen-orthogonal-oracle) continue to pass. No game service imports this model. The fixture does not activate a curved world or change the existing run descriptor.
