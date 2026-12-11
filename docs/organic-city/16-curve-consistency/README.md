# Organic City 90-degree curve consistency

The owner-approved V3 captures remain in [the original archive](../15-driving-geometry/README.md). The owner reference with red lines points to the earlier T. This follow-up audited the four perimeter bends, whose road profiles and directed lane turn requirements are equivalent. The figures use the actual physical surface polygons. Each corner is translated to the origin and its two incident road axes are mapped to local positive X and Z, with winding corrected under reflection. The same sections are measured on the unsliced plan and on the union of the 80 m slices, including the default site corners B and C where a seam cuts across asphalt.

[Top-down overlay and width plot](normalized-curves.png) · [Per-corner numerical comparison](comparison.json) · [Matched WebGL2 before/after scans](#webgl2)

The shared Organic V3 bend generator put convex hulls of swept vehicles directly into the curb outline, then expanded them by a world-axis octagon for sidewalk. The approach edges had heading steps up to 12.96 degrees. The sampled normal sidewalk thickness ran from 2.200 m to 2.455 m. Equivalent contours matched within 0.000000001 m in both seeds with zero additional error from the chunk boundaries above that tolerance.

The revised elbow uses an angular centerline fillet. Its inner and outer bend radii follow from the centerline and independently constrained widths. It tests a conservative continuous sweep of the approved rigid envelopes with 0.01 m additional padding to select the width of each side. The same easing law and nominal widths apply to both approaches. The taper derivative is zero at both ends and the tangent of each circular rail agrees with the adjoining approach, giving G1 analytic joins. The actual tessellated straight-to-arc heading step measured at most 0.74 degrees. Sidewalks follow the rail normals with the 2.20 m nominal offset. The transitions are 9.50 m on each arm and use the nominal width outside that zone. The 1 cm widening threshold in the measurements detects 8.80 m of this transition. Chord approximation accounts for the small sampled radius and normal-offset ranges.

| Quantity | V3, all four | Revised, all four |
| --- | ---: | ---: |
| Mouth width | 7.600 m | 7.600 m |
| Maximum width | 10.172 m | 9.772 m |
| Inner radius across curve | 10.232–10.889 m | 10.609–10.614 m |
| Outer radius across curve | 19.500–20.407 m | 20.375–20.386 m |
| Sampled sidewalk normal offset | 2.200–2.455 m | 2.199–2.201 m |
| Largest sampled approach heading step | 12.96° | 1.93° |
| Clipping discontinuities in 1,241 sections per corner | 0 | 0 |

The geometry is shared by rendering, physical support and elevation boundaries. Existing lane trajectories and markings retain their coordinates. Junction-owned walking links are rebuilt on the physical sidewalk. Both site comparisons preserve the directed road/anchor graph, parcel placements and T layout digests. The diagonal control verifies widened geometry at a 120-degree turn under rotation and reflection. The live planner still generates the bounded cardinal pilot. Rotation differences in real design reservations require a later planner gate. Static envelope fit does not authorize dynamic heavy actors.

## WebGL2

| Corner | V3 | Revised | Draw calls | Submitted triangles before → after |
| --- | --- | --- | ---: | ---: |
| A | [Frame](before/corner-a.png) | [Frame](after/corner-a.png) | 56 | 21,209 → 21,186 |
| B | [Frame](before/corner-b.png) | [Frame](after/corner-b.png) | 59 | 45,767 → 45,414 |
| C | [Frame](before/corner-c.png) | [Frame](after/corner-c.png) | 55 | 32,015 → 32,040 |
| D | [Frame](before/corner-d.png) | [Frame](after/corner-d.png) | 52 | 27,494 → 27,174 |

Resident support triangles fell from 7,077 to 5,596 with matching camera, zoom and prepared cells. Counts are renderer workload and support geometry metrics. Hardware frame time was outside this check. The before browser inputs match the earlier frozen V3 archive. The after snapshot changes only the two Organic runtime geometry files. The live vehicle mix and two GLB loaders contain unrelated parallel edits. Both snapshots use the archived versions of those inputs. The [replay](replay/replay.json) exercises the normal development harness in WebGL2 through both sites.

## Reproduce

Use the prior [V3 archive instructions](../15-driving-geometry/README.md) and restore its frozen browser manifest in a scratch copy. Use the three V3 source files listed in [preimages.sha256](preimages.sha256). Apply [patch.diff](patch.diff) to a second copy, then verify [source.sha256](source.sha256) and [browser-inputs.sha256](browser-inputs.sha256) for the revised version.

Copy this folder's scripts to the same relative path in each scratch copy. Bundle `measure.ts` with the installed esbuild using `--bundle --platform=node --format=esm --outfile=/tmp/curves.mjs`. Run it once per copy and redirect stdout to its corresponding JSON input. Run `python3 compare.py before.json after.json .` from this folder to recheck the profiles and regenerate the SVG. Convert the SVG to PNG with ImageMagick or open it directly.

Start each snapshot with `node tools/organic-city-drive/serve.mjs 4178`. Run `FG_DRIVE_URL=http://127.0.0.1:4178/ node capture.mjs <output-directory>` from this folder. Run `node tools/organic-city-drive/replay.mjs <output-directory>` from the revised root. Focused specs cover the physical surface, the mounted city chunks and the driving harness sweep. Both application and spec TypeScript checks passed. [The prior archive](../15-driving-geometry/README.md) retains the Legacy golden evidence.

## Gate

Independent reviewer /root/readiness_review approved the exact [patch](patch.diff) and [source manifest](source.sha256). The reviewer checked the live files and reverse-applied preimages, reran the seven geometry specs, recalculated both normalized profiles and verified all eight frame hashes. The two-seed drive replay passed with zero browser errors. It emitted the existing Three.js soft-shadow deprecation warning. The drive/readiness code manifest still verifies. The prior V3 code manifest differs only at the three documented preimages of this Organic elbow successor.

The local movement work is parked. Owner visual approval covers the archived V3 scope. Review the revised elbow in the solo development harness before resuming the local sedan-and-pedestrian package.
