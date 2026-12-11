# Detached parcel finish

`parcel-finish-v1` uses the approved dense-frontage buildings and the native commercial district kit. Residential vestibules and stepped flats get lawn pockets and a darker entrance path. Retail fronts get the native courtyard paving. Six residential beds per margin retain some planted frontage. The public sidewalk and the workshop keep their original geometry, surface and measured access. Both margins have shallow rear residual space below the court threshold. Ordinary parcels have pedestrian exterior links. Marked parking requires a separate verified vehicle connector.

[Matched comparison at the same day, night and top camera settings](comparison.jpg)

| View | 0 m margin | 2 m margin |
| --- | --- | --- |
| Isometric 11:00 / 22:00 | [Day](captures/m0-h11-isometric.png) · [Night](captures/m0-h22-isometric.png) | [Day](captures/m2-h11-isometric.png) · [Night](captures/m2-h22-isometric.png) |
| Opposite isometric 11:00 / 22:00 | [Day](captures/m0-h11-isometric-rotated.png) · [Night](captures/m0-h22-isometric-rotated.png) | [Day](captures/m2-h11-isometric-rotated.png) · [Night](captures/m2-h22-isometric-rotated.png) |
| Street 11:00 / 22:00 | [Day](captures/m0-h11-street.png) · [Night](captures/m0-h22-street.png) | [Day](captures/m2-h11-street.png) · [Night](captures/m2-h22-street.png) |
| Top 11:00 / 22:00 | [Day](captures/m0-h11-top.png) · [Night](captures/m0-h22-top.png) | [Day](captures/m2-h11-top.png) · [Night](captures/m2-h22-top.png) |

## Parcel and approach checks

The midpoint station supplies the tangent yaw relative to the existing frontage axis. The mixed policy considers envelope fit, a clear exterior approach, and 2° residential and 4° paved-front yaw thresholds. It uses cardinal placement for shallow angles and supports cardinal fallback where a tangent fails. One rigid pose applies to the emitted geometry and all four corners of the original body collider. The world-axis bound encloses those corners for broad-phase checks. Visual clearance measures every transformed source vertex, including canopy and roof geometry.

Each 1.8 m approach joins the public sidewalk centre, reaches the emitted principal bay's exterior and stops 5 cm before its foremost low sill. The maximum native sill projection beyond the nominal body front is 24 cm. The painted patches use the native 3 cm lift. Private grass and paving remain inside the parcel and have disjoint interiors. The public support plane is still 0.20 m above asphalt. The approach measure certifies exterior access to a glazed or shuttered bay. Walkable interiors, doors, ordinary vehicle connectors, and dynamic navigation and collision remain distinct integration gates.

| Margin | Applied tangent / cardinal | Maximum applied yaw | Cardinal minimum visual / body clearance | Tangent and mixed minimum visual / body clearance | Valid cardinal / tangent approaches |
| --- | --- | --- | --- | --- | --- |
| 0 m | 11 / 4 | 7.345° | 1.396 / 2.000 m | 1.192 / 1.666 m | 15 / 15 |
| 2 m | 11 / 4 | 7.286° | 1.383 / 1.993 m | 1.181 / 1.642 m | 15 / 15 |

The 0 m fixture has slightly more visual and body clearance than the 2 m fixture. Both pass the same detached fit and access gates. These measurements leave the gameplay margin decision open. Both retain 16 buildings including the exact workshop, the same body dimensions, floors, vertical extents, ownership references, lamps and benches. Each verifies 334 ground samples, 17 exact seams, partial owner retention and two complete eviction/rebuild cycles with exact warm pixels. The new bundle reproduces the 16 archived PNG hashes and serialized scene records for each of the baseline and dense-v1 controls. Updated bundled input provenance supersedes the three modified detached preview entries in their historical source seals.

## Visual and render comparison

The actual game textures, low skyline and existing night system match the dense control. The native lawn and tan paving identify different ground-floor uses in the top view. Right and left isometric views show the changing orientation through the middle of the curve and cardinal facades towards the ends. The front parcels use the transitions in reference 03. References 01 and 07–08 inform the relationship between paving, setbacks and the curved street. References 10–11 describe the road profile and logical lot slicing. The Porto Norte references guide the separation of pale sidewalks, private paving and functional green areas. The hard far edge and standalone corridor ends still identify the fixture limit.

| Margin | Warm day isometric draws, dense → refined | Warm day isometric triangles, dense → refined |
| --- | --- | --- |
| 0 m | 251 → 172 | 99,824 → 94,910 |
| 2 m | 262 → 172 | 101,696 → 95,174 |

The preview replaces repeated plant assemblies with thin, batched surfaces. The figures count render work for a fixed Intel WebGL2 camera and seed. Full-game frame time remains unmeasured.

## Reproduce

```sh
export FG_OCCUPIED_INTEL=1 VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json
FG_OCCUPIED_ROTATED=1 node tools/curved-corridor/occupied-replay.mjs /tmp/fg-parcel-baseline
FG_OCCUPIED_DENSITY=1 node tools/curved-corridor/occupied-replay.mjs /tmp/fg-parcel-dense
FG_OCCUPIED_PARCEL_FINISH=1 node tools/curved-corridor/occupied-replay.mjs /tmp/fg-parcel-finish
evidence=docs/organic-city/08-road-first-frontage/occupied-preview/parcel-finish
node "$evidence/compare.mjs" "$evidence" /tmp/fg-parcel-finish /tmp/fg-parcel-dense /tmp/fg-parcel-baseline
sha256sum -c "$evidence/source.sha256"
```

[Raw replay](captures/webgl2.json) · [Measurements by camera and margin](comparison.json) · [Exact source and artifact hashes](source.sha256)
