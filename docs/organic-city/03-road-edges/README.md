# Legacy orthogonal road boundaries

`legacyRoadEdge(a, b)` returns a canonical ground seam for adjacent signed int32 chunk coordinates. The lower coordinate owns the seam and the second endpoint is one cell in positive X or Z. Both request orders yield the same record. The seam ID includes the legacy graph namespace, axis and owner coordinates. Directed lane IDs append direction and lane index. These IDs address the fixed legacy graph. Future seeded worlds need their own graph namespace and world identity.

The seam sits midway between the cell centers. Its road sample uses the existing 27.6 m ground road, four 6.9 m lanes, and vehicle offsets from `laneOffset`. Each nominal paved band measures 26.2 m between a road margin and the lateral chunk boundary. The pedestrian path samples sit 16.6 m from the centerline at the existing 0.2 m sidewalk top. The paving width describes the full legacy paved space, including land outside the walking line. A closed road seam carries `road: null`. This means the legacy road graph has no ground-level connection across that cut. Pedestrian access outside the road corridor and the independent viaduct overlay are outside the sample's scope.

This increment is a query contract. It allocates only when called and adds no work to the per-vehicle path. A regression test decomposes every actual traffic or police `advanceNode` result in the test grid into its unit seams. The frozen orthogonal oracle and legacy trace still exercise the previous complete topology and simulation fixtures. Geometry, traffic behavior and streaming retain their existing paths. Reference images 01–03 and 10–12 served as visual context. This package makes no browser visual or performance claim.

From the game root, run the focused Karma specification:

```sh
focused=$(mktemp --suffix=.json)
node - "$focused" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
fs.writeFileSync(process.argv[2], JSON.stringify({
  extends: path.resolve('tsconfig.spec.json'),
  compilerOptions: { typeRoots: [path.resolve('node_modules/@types')] },
  include: [path.resolve('src/app/models/legacy-road-edge.spec.ts')],
}));
JS
npm test -- --watch=false --progress=false --browsers=ChromeHeadless \
  --reporters=dots --ts-config="$focused" --include=src/app/models/legacy-road-edge.spec.ts
```

The [audit fixtures](../audit-followup/contracts/run-and-parity.md) provide the commands for the orthogonal oracle and the legacy trace comparison.
