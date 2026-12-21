# Hatch

## Current handoff

2026-12-21 — Awaiting review of the workshop paint correction. All three kits now use the relative paint brightness sampled from the Hatch atlas. The factory model, kit geometry, trim and other vehicles are unchanged. Review the [paint comparison](../evidence/hatch/2026-12-21-kit-paint/paint.png), [garage views](../evidence/hatch/2026-12-21-kit-paint/garage.png) and [capture record](../evidence/hatch/2026-12-21-kit-paint/capture.json).

2026-12-21 — Changes requested for the color of the optional workshop kits. The user requested narrower arches and a new lower intake for all three levels. Street uses a single narrow opening, Sport adds round fog lights, and Extreme uses a hexagonal grille and brake ducts. The stock GLB is unchanged. The [garage views](../evidence/hatch/2026-12-21-workshop/garage.png), [front comparison](../evidence/hatch/2026-12-21-workshop/front.png) and [capture record](../evidence/hatch/2026-12-21-workshop/capture.json) cover the earlier revision.

2026-12-21 — Awaiting review. Rear indicator bounds exclude the hatch panel on each side. Local evidence `2026-12-21-indicators` covers left and right signals separately.

2026-12-21 — Awaiting review. The door normals now blend more evenly across the side panels. Positions, panel edges and texture coordinates are unchanged. Local evidence `2026-12-21-surfaces` includes paired bench views and source hashes.

On 2026-12-20 the user requested a wheel fit and proportion pass on the installed GLB. The new axle positions and tire radius align the body with the catalog. The arch openings were reshaped locally. The glass, pillars and paint maps are unchanged. The installed model supersedes the procedural revision below.

Awaiting human review of the [installed Hatch](../../../public/assets/cars/hatch/model.glb). Local evidence `2026-12-20-wheel-arches` includes both profiles, steering, the source fingerprint and the Organic City drive. The vehicle tests and verification build passed.

## Previous reference review

The reference is the magenta five-door hatch in the sibling repository at `pilot/carros/hatch`. The user permits other paint colors. Use `03_lateral_esquerda.png` as the authoritative side profile and mirror the geometry on the right. Compare the other camera angles using the [reference-image workflow](../handoff.md#reference-image-workflow).

| Gate | Status | Decision |
| --- | --- | --- |
| Proportions | Reviewed by agents | Neutral studio comparison, November 21, 2026 |
| Finished vehicle | In progress | Single human review at completion |

The user requested a single review of the finished vehicle and flagged the angle and shape of the center pillar between the side windows.

The reviewer found a low roof at equal body length. The first revision raised the upper body and narrowed the roof. The next revision raised the windshield base and moved it forward to meet the side glass and hood. The vehicle keeps its production wheel slots and physical specification. The visual roof now sits above the nominal specification height.

The original camera settings are unknown. The reviewer estimated comparable camera poses.

The measured left-side roof height at 54% of the visible vehicle length went from 0.335 to 0.387 times the length. The left reference measures 0.384.

The [capture manifest](../evidence/hatch/2026-11-21-proportions/capture.json) identifies the working revision, reference hashes, nine neutral renders and camera settings. The production rig was rendered on the bench.

The proportions revision passed the development build, all 13 tests in the hatch rig spec, the hatch roof light mount and the production handoff validator. The separate sedan case in the civilian siren spec failed its roof clearance assertion (0.2136 measured, 0.03 expected).
