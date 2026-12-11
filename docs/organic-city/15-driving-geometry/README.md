# Organic driving geometry correction

## Ground

The reported lines reproduced in WebGL2 around exposed residential and sports lots. The initial Organic planner assigned the whole lawn the elevation of its sidewalk. The physical surface builder emitted a vertical curb for that step, including the sides and rear of lawns with the same grass on both sides. The renderer drew that face as designed. Ground surfaces already use world-space UVs and partition each cell into non-overlapping support patches. The reproduced lines match the measured parcel elevation boundaries, with no debug layer at those coordinates.

Unpaved yards now use the common at-grade district surface. Raised paving covers only the measured foundations and the existing approaches on these lots. Trees are seated on grade. Intentional paved facilities retain their support and the court, buildings, routes and ownership retain their original horizontal layout. The support mesh, tire queries and curb collision witnesses use the same physical geometry.

## Junctions

The affected T contour was the outline of Organic turn sweep hulls, straights and separately expanded sidewalk pieces. That produced changes in slope near the three mouths and an uneven flare along the opposite edge. The intermediate rounded-envelope draft improved the open corners. The owner requested alignment from nominal road edges.

The final contour starts with the incident road axes and configured widths. Adjacent offset edges define a tangent circle. Each corner keeps its own preferred radius or grows only until the conservative swept footprint clears it. Opposite equal-width arms keep a common straight edge. In the pilot, the through road is 7.60 m wide and the stem is 4.00 m wide outside the returns. The far straight edge remains 3.80 m from the through centerline. Sidewalks use the same tangent planes offset by 2.20 m, and the physical support boundaries supply curbs. Existing pavement markings remain supported.

The outer turning movement now begins with a gentle arc, then continues on a tighter tangent arc to the original stem lane. Its reverse is used when the movement leaves the stem for the outer lane. The centerline endpoints, lane IDs and directed connections stay fixed. The largest rigid envelope retains 0.01 m clearance from the straight edge in the static proof. Its overhang can occupy the adjoining nominal approach before the junction mouth, while the swept bounds stay clear of the reserved crossing, ramp, stop-line and sidewalk space. Exterior walking and parcel access stay supported.

Both reported defects originated in new Organic geometry. The shared curb height and existing render infrastructure contributed inputs. Legacy roads, meshes and gameplay remain on their own code paths. Organic streaming clips the finished world into 80 m cells for publication and resource ownership.

The isolated run pins `organic-district-physical-v3` and the existing district and parcel identities in one immutable physical descriptor. V3 supersedes the previously reviewed movement geometry for this pilot while preserving the site and parcel seed identity. The existing road, occupancy and readiness evidence remains available at its original scope. The angular contour has a skew four-way proof. The bounded planner still supplies cardinal roads and rectangular reservations, and some native placement kits use quarter-turn poses and axis-aligned collision envelopes. Before a future consumer pins the standalone movement plan across builds, the movement layer needs its own schema identity. Current independent verification covers the canonical geometry and a solo driving harness. Dynamic clearance for heavy actors uses a later integration gate.

## Compare and reproduce

| View | Before | After |
| --- | --- | --- |
| Parcel and sports court | [PNG](before/parcel.png) | [PNG](after/parcel.png) |
| T and sidewalk approaches | [PNG](before/junction.png) | [PNG](after/junction.png) |

The captures use the same default site, orthographic framing, hour 11, High quality and 1488 × 690 viewport. Chrome uses SwiftShader WebGL2. The mount tests check non-overlap, total covered area and the rendered support elevation against the canonical query. Both drive fixtures exercise real keyboard input, curb impact, ramps, native walls and streaming seams. The surface checks also cover a third seed with the opposite one-way direction.

```sh
node tools/organic-city-drive/serve.mjs 4178
# In another terminal
node docs/organic-city/15-driving-geometry/capture.mjs /tmp/fg-geometry-after
node tools/organic-city-drive/replay.mjs /tmp/fg-geometry-drive
node_modules/.bin/esbuild docs/organic-city/15-driving-geometry/placement-probe.ts --bundle --platform=node --format=esm --outfile=/tmp/fg-placement-probe.mjs
node /tmp/fg-placement-probe.mjs
CHROME_BIN=google-chrome npm test -- --watch=false --browsers=ChromeHeadless --progress=false \
  --include=src/app/models/organic-district.spec.ts \
  --include=src/app/models/organic-district-surfaces.spec.ts \
  --include=src/app/models/organic-district-parcels.spec.ts \
  --include=src/app/services/city/organic-district-native.spec.ts \
  --include=src/app/services/city/organic-district-mount.spec.ts
```

For an exact paired build, extract [the frozen vehicle input](checks/vehicle-input-overlay.tar.gz) into the temporary tree. It records a single shared GLB loader whose live version changed in parallel. To reconstruct the before implementation, reverse [the exact patch](patch.diff) in a temporary copy and verify [the preimages](preimages.sha256). Use the current capture script against that copy's server. Current bundle dependencies are covered by [the browser input manifest](browser-inputs.sha256). The [verification record](verification.json) includes source seals, relevant runtime regressions and rendering workload. Frame time and hardware GPU performance remain separate measurements.
