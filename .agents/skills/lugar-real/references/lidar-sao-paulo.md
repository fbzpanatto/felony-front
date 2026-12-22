# São Paulo city LiDAR (Interlagos lessons)

Inside the São Paulo municipality, use the city LiDAR instead of Terrarium for terrain, edges and structure heights. Interlagos is the first place built from it (`tools/places/interlagos/`).

- **Source.** PMSP M3DC 2017 survey, about 10 points/m², EPSG:31983, coloured. Public S3 buckets: `laz-m3dc-pmsp` (one LAZ per 1:1000 sheet, `MDS_color_<sheet>.laz`, 25–40 MB) and `ept-m3dc-pmsp` (Entwine octree). Find sheets from `ept-m3dc-pmsp/ept-sources/list.json` (bounds per file). Licence is listed as GPL-3.0 on the AWS registry: credit it in the manifest and tell the owner, since derived packs inherit it.
- **Tooling.** LAZ needs `laspy[lazrs]`; keep it in a venv in `tools/places/.cache/venv`, never in the system Python. Read with `chunk_iterator`: loading all 80 M points at once killed the session.
- **Classes.** 2 ground and 20 paved ground (median 0.27 m above class 2) are both bare earth; 5 trees, 6 buildings, 19 low objects. Large roofs leave no ground beneath them: measure heights against a filled coarse ground, or the pit building reads as pavement.
- **Intensity beats colour on asphalt.** Average intensity separates race asphalt (8–16) from paint, grass and concrete, and ignores shade. Newer asphalt (pit exit) reaches 28.
- **OSM area polygons are not edges.** Interlagos `area:highway` gives 5 m where the asphalt is 10 m. Scan the edge along each normal on the LiDAR, require 1 m of off-asphalt before stopping (thin painted lines stay inside), then drop samples more than 1.2 m off the local median (tree shade, tyre marks) and smooth.
- **Trust the survey over limits.** Interlagos measures 43.4 m of relief, 13.6% grade into the S do Senna and 16% cross slope at turn 1. Set the build checks to the measured values, not to highway limits.
- **Start and finish lines differ** at Interlagos (OSM nodes 13826424125 and 13826424126, 60 m apart). Station 0 is the finish line.
- The OSM API refuses boxes over 50 000 nodes; split the venue into quarters. Overpass often returns 502.
- **Walls from the LiDAR are noisy.** Pick-up per station gives a saw-tooth wall. Run the same median rejection and smoothing on the wall offset as on the edge, then keep it at least 0.3 m beyond the painted edge, or the car hits an invisible wall on the asphalt.

## Circuit challenge (DESAFIO CIRCUITO)

- The circuit is an isolated challenge scene, separate from `ChallengeService` (drift and rally): `challenges/circuit/*` and `components/circuit/`. It reuses `DriftRun` physics through the narrow `RunRoute` type (`course`, `support`, `collide`), the Drift menu layout and the HUD styles.
- Build the circuit diagram and elevation profile from the same ordered stations as the simulation. Rotate the plan without mirroring it, preserve the aspect ratio and mark station zero as the finish. Close the elevation plot at the first station's height.
- Use `circuit-vehicles.ts` for both the menu and replay worker. Keep the Superbike exception scoped to Interlagos in the server's vehicle check. Race paints affect the preview and the spawned mesh only. Validate ranking changes with the full run in `tools/drift/circuit-record.ts` and a truncated replay.
- Prove the track drivable with a headless autopilot lap on the real code (`circuit-track.spec.ts`): no wall contact, lap valid, all inside limits. A node sim bundles the same code with esbuild and a `fetch` stub reading `public/`.
- `LapTimer` counts laps by signed distance along the loop, so reversing over the line cannot add a lap, and a jump over 30 m (cutting across) voids the lap.

### Look and barriers (circuit step 2 review)

- Never fill raster holes with `np.roll` neighbour sums: the roll wraps the far edge in and raises 50–70 m spikes along the grid border. Use a padded 3×3 sum (`raster.py` `box3`) and fail the build on cells far from their 7×7 median (`spikes`).
- Grass in the 2017 survey is dull and dry: classify by exclusion. Default ground cells to grass, call a cell paved only when its colour is neutral (saturation < 0.08) and soil only when strongly red-brown (saturation > 0.25). A loose "low saturation = paved" rule turned most lawns into concrete.
- Draw paved areas as a class texture on the venue ground sheet (second UV channel, `alphaTest`), not as square cells: cells read as a pixel mosaic from the chase camera. Do not paint building footprints on the ground; buildings come as meshes.
- `roadGroundMaterial` tints only the grass with the vertex colour, so paved areas need their own mesh or texture layer.
- Barriers from LiDAR hits must be one continuous fair line per side (`barriers.py`): first solid hit, circular median rejection, interpolation across gaps, Gaussian smoothing, a slope limit on how fast the line closes in, then an inner-bend cap `FOLD / |bend|` taken as the minimum over 21 stations of the raw curvature. Open the line only near the pit joins and fail the build on any folded segment. Expect the infield side to have no real barrier on long stretches.
- Level the wall top along each run (about 20 m average of the ground) and let only the foot follow the raw ground; a wall copying every ground sample reads as wavy.

### Interlagos track finish and clearance

- A fold check alone misses kinks. Check the change in heading of the rounded, exported polylines, including the closing segment. Compare the barriers, pit edges and asphalt edges in plan view. Fair the input before fitting the offsets. Preserve the surveyed chainage and finish anchor.
- Check both edges of the pit on each track normal. A nearest-centre sample can miss the lane on a bend and cut the wall across it. Require exactly two openings, one per join, and test the midpoints of barrier segments as well as their endpoints. Reject open-strip samples past the ends.
- Project paint in the deck shader using station and lateral distance. A horizontal start line sinks through banked asphalt. Space kerb stripes along each actual edge, and use the same height profile for wheel support and rendering.
- Fit vehicle pitch and bank to the rendered road triangles beneath the hubs. Sample the steered tyre footprint against the raised kerb mesh and damp only the body response. Keep signed world heights out of the city curb offset and replay inputs. Check the Senna S and the climb after Junção in both directions, plus a diagonal crossing with only one tyre on the kerb.
- Simulate corner loads in the fixed replay step with the same model wheel slots on the client and the worker. Subtract kerb rise before projecting gravity. Drive suspension impulses from height changes and joint crossings using the same cumulative edge distances as the stripe shader. Keep camera and audio out of the replay.
- Decode the venue surface grid in the Interlagos worker as well as the browser. Sample each tyre independently. The road and pit decks, raised kerbs and painted apron take priority over survey cells. Treat surveyed asphalt beyond the decks as paved runoff. Use the same apron widths for the mesh and the physics. Verify left and right split grip, recovery and a replay with an excursion since a clean racing line can miss every surface transition.
- Interlagos and Fafe share TyreContactService in Angular and TyrePhysics in the replay worker. Map each venue to Ground and use the same fixed-step tyre points for grip, suspension, sound and particles. Use the rendered height for imprints and spray. Keep the camera and sound out of replay state.
- Track pickup and cleaning by distance per tyre. Invalidate the previous point in flight. Keep compacted rally gravel separate from loose soil and apply the drivetrain gravel factor once. Test a split surface, reverse, a stationary car, landing, a dirty return to asphalt and restart.
- Check replay cost across complete races. Use the narrow track index for tyres and fall back to the full index outside its search radius. Skip pit and terrain queries where the main deck wins. Re-record Interlagos inputs after handling changes and run the matching local drift worker before testing the ranking.
- The shared road ground material already has a depth bias. A second sheet with a weaker bias can hide every surveyed paved patch. Sample the surface classes on the venue sheet itself. Check the compiled WebGL program in the game, including the shared terrain shader, and compare the pit straight and Senna S in the chase and overhead cameras.

### Interlagos city and paddock

- Keep the illustrated clouds and the fixed challenge light. Set both ridge weights to zero for a city horizon and restore the previous chase range on exit. With a short far plane the terrain clips before the projected tree cards and the crowns float over the sky.
- Use the venue survey for near geometry, the wider LiDAR grid for neighbouring roofs and trees, then the outer terrain tiles for distant OSM towers. Keep inferred levels, distant infill and temporary stands marked as interpretations in the manifest. Scenery stays out of the driving and replay inputs.
- Check long roof returns against the OSM footways. The crossing at the end of the straight is a footbridge with stairs, despite the stand-shaped return. The pit building and race control occupy separate footprints. Place gantry supports beyond the actual left and right barriers, since the centreline is asymmetric. Test upward clearance on both edges of both decks.
