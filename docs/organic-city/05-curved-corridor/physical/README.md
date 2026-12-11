# Isolated curved corridor surface

This fixture assembles the approved at-grade corridor into four indexed Three.js meshes. Each centered cell owns one geometry and shares caller-owned materials. The patch spans 80 m across and runs from Z 960 to 1200 m. The first and last cell meshes end at the fixture boundaries and cover half of their 80 m cell length. `CityService` and the gameplay renderer have no dependency on it.

## Construction

- Asphalt, sidewalk, terrain and curb form separate material groups in each geometry. The approved convex top faces supply the 27.6 m asphalt and the raised sidewalk immediately beside it. The outer sidewalk edges supply the boundary of the remaining terrain to X ±40 m. The terrain meets the sidewalk at the same 0.2 m height. Upper surface normals point in +Y and the vertical curbs face the roadway.
- The patch is built as a terrain partition. It does not put a curved surface above any legacy asphalt or curb. In the center cut at Z 1080 m, a ray at X −12 m reaches only 0.2 m, the shared sidewalk/terrain boundary. At X +18 m both cell meshes report asphalt at 0 m. Shared edges may report several hits at the same height. At interior samples the vertical ray reports one surface.
- Clip seams use the original station and offset data. Positions use chunk-local Z, and planar UVs use world X/Z in metres. Curb UVs use continuous reference station plus the road's world origin and curb height. The preview controls the texture scales. It also draws faint ochre center lines and white dashes from canonical corridor coordinates without adding a duplicate pavement surface.
- The two straight collars retain the legacy support profile in their approaches. Their mesh widths and elevations also match the straight cross section at the fixture endpoints. The fixture contains neither junction mesh. Polygon joins into the retained intersections and replacement of live terrain, curb assets and conflicting frontage remain integration work.

## Reproduction

From the game root with Node 22+ and local Chrome, run the following. The script builds a temporary bundle, starts a loopback server for it, launches an isolated browser profile and cleans up that profile when it exits. `CHROME_BIN` selects the local browser executable. `FG_SWIFTSHADER=1` exercises the same WebGL2 checks through software rendering when hardware Vulkan is unavailable. The recorded author run used hardware Intel Vulkan.

```sh
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/curved-corridor/physical-replay.mjs /tmp/fg-05b-physical-evidence
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/services/city/curved-corridor-mesh.spec.ts \
  --include=src/app/models/curved-corridor.spec.ts
sha256sum -c docs/organic-city/05-curved-corridor/physical/source.sha256
```

The [browser record](webgl2.json) captures the initial physical raycast trace, one-cell eviction, full eviction and rebuild in a different order. The Chrome 158 Intel WebGL2 run at 1240 × 760 recorded 896 triangles and 16 draw calls with four meshes loaded. The renderer geometry count moved from 4 to 3 to 0 to 4. The query trace and the overview PNG matched on rebuild. Synthetic oblique curb probes hit both risers from the road. The height lookup describes the planned surface and remains available across eviction. Scene raycasts report physical residency. Chrome/Karma passed the 37 focused cases across this patch and upstream road contracts. Checks include positive winding, total top area, four material groups, exact seam coordinates/normals/UVs, straight collar profiles, 2,268 offset support rays, inward curb normals, lifecycle ownership and repeatable indexed buffers. The [legacy trace and orthogonal oracle](../../audit-followup/contracts/run-and-parity.md#frozen-orthogonal-oracle) reproduced.

The [overview](overview.png) and [central seam view](seam.png) use the repository's procedural pilot asphalt, paving and curb textures, warm daylight and an oblique camera. References 01 and 03 informed the asphalt contrast and road colors. Reference 02 remains the existing gameplay minimap target. References 07 and 08 informed the gradual bend. The widths follow the audited profile and 80 m ownership cells, informed by references 10 and 11. Brown fill is neutral fixture terrain. The renderer evidence shows static surface continuity only. Actual lots, traffic, police, signals, gameplay collision and streaming frame pacing require separate checks.
