# Organic City nominal elbow geometry

The product owner visually rejected the widening in patch 67a43037. Its approved technical evidence remains in the [preceding archive](../16-curve-consistency/README.md). The successor replaces widening with a circular centerline fillet. The pilot uses a 15.00 m centerline radius, 11.20 m and 18.80 m asphalt edge radii, and 9.00 m and 21.00 m outer sidewalk edge radii. The same section normals drive the road markings. Curbs come from the existing boundaries between physical surfaces. The straight approaches meet the circle tangentially.

[Normalized top-down overlay](normalized-curves.png) · [Two-seed numerical comparison](comparison.json) · [Readiness and road-seam replay](replay/replay.json)

The largest measured asphalt width on the widened baseline was 9.772 m. The new analytic width is 7.60 m throughout the curve. The tessellated contour measured 7.599–7.600 m, and the sidewalk normal offset measured 2.1997–2.2002 m. All 1,241 sections per corner compare with zero gaps across chunk slices, including the signed site. A 120-degree diagonal control with a 17 m radius verifies rotation and reflection outside the cardinal pilot.

The previous offset lane sweeps needed up to 0.324 m more space than the nominal profile. The elbow lane paths now follow the same center as the asphalt arches, at 13.10 m and 16.90 m. Both directions keep their lane and movement IDs, endpoints and tangents. Dense sampling found a minimum 0.482 m from the padded static sedan envelope to the analytic curb, with every sampled pose supported by the actual asphalt. An independent estimate with an extra 0.25 m on both semi-dimensions still found about 0.20 m clearance. The district lists sedan-only static elbow qualification. Heavy dynamic behavior remains gated. Organic physical V5 pins the revised surface and elbow trajectory set. The hashes in the comparison verify that road topology, access anchors, protected crossing reservations, native parcel occupancy and T geometry match on both seeds. Legacy uses the preceding drive and orthogonal evidence, whose relevant paths are outside this patch.

## Matched WebGL2 views

| Site | Widened top-down | Nominal top-down | Widened at mid-turn | Nominal at mid-turn |
| --- | --- | --- | --- | --- |
| Default | [Before](before/default-top.png) | [After](after/default-top.png) | [Before](before/default-drive.png) | [After](after/default-drive.png) |
| Signed | [Before](before/signed-top.png) | [After](after/signed-top.png) | [Before](before/signed-drive.png) | [After](after/signed-drive.png) |

Only the canonical Organic elbow change differs across the frozen browser inputs. The paired driver follows the same nominal outer lane on both builds with the existing sedan step, physical collision and support queries. It completed 414 fixed ticks per site, with at most 0.116 m tracking error and no damage. The default turn exercised a footprint spanning a chunk seam. The signed seed also passed the separate readiness and road-seam replay. The driver exists only in the evidence script.

## Reproduce

Use [the archived widened snapshot](../16-curve-consistency/README.md) as the before implementation. Verify [the preimages](preimages.sha256) and use [the exact patch](patch.diff) to build the after copy. Verify [the revised source](source.sha256) and [browser inputs](browser-inputs.sha256). Preserve the existing frozen vehicle rendering inputs in both copies.

Use the measurement and plot procedure from the previous archive with this folder's measure.ts and compare.py in the same relative location. Start each scratch copy with `node tools/organic-city-drive/serve.mjs 4178` and point `FG_DRIVE_URL` at it when running `node capture.mjs <output-directory>`. Run `node tools/organic-city-drive/replay.mjs <output-directory>` from the revised root for the readiness and seam replay. The focused evidence covers Organic district path and infrastructure, the physical junction surface, mounted chunks, and swept collision.

Independent reviewer /root/nominal_elbow_review approved the exact patch and source. Owner visual acceptance of V5 is pending. Local movement remains parked at this gate.
