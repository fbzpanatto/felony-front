# Dense occupied frontage preview

`dense-v1` fills more of the existing buildable envelopes and caps the preview at three floors. The deterministic cadence varies tiled colonial shops, stepped flats, low shopfronts and apartments. One native stone-edged bed per ordinary parcel uses compact Ficus trees or grouped shrubs sized to fit the available frontage. The bed sits beside a clear 1.8 m opening through the frontage strip. The selected `legacy-arterial-v1` profile has no median.

[Paired day and night comparison](comparison-isometric.jpg)

| Same camera and time | Baseline | Dense, 0 m margin | Dense, 2 m margin |
| --- | --- | --- | --- |
| Isometric, 11:00 | [0 m](../captures/m0-h11-isometric.png) · [2 m](../captures/m2-h11-isometric.png) | [PNG](captures/m0-h11-isometric.png) | [PNG](captures/m2-h11-isometric.png) |
| Isometric, 22:00 | [0 m](../captures/m0-h22-isometric.png) · [2 m](../captures/m2-h22-isometric.png) | [PNG](captures/m0-h22-isometric.png) | [PNG](captures/m2-h22-isometric.png) |
| Opposite isometric, 11:00 | [0 m](baseline/m0-h11-isometric-rotated.png) · [2 m](baseline/m2-h11-isometric-rotated.png) | [PNG](captures/m0-h11-isometric-rotated.png) | [PNG](captures/m2-h11-isometric-rotated.png) |
| Opposite isometric, 22:00 | [0 m](baseline/m0-h22-isometric-rotated.png) · [2 m](baseline/m2-h22-isometric-rotated.png) | [PNG](captures/m0-h22-isometric-rotated.png) | [PNG](captures/m2-h22-isometric-rotated.png) |
| Street, 11:00 | [0 m](../captures/m0-h11-street.png) · [2 m](../captures/m2-h11-street.png) | [PNG](captures/m0-h11-street.png) | [PNG](captures/m2-h11-street.png) |
| Street, 22:00 | [0 m](../captures/m0-h22-street.png) · [2 m](../captures/m2-h22-street.png) | [PNG](captures/m0-h22-street.png) | [PNG](captures/m2-h22-street.png) |
| Top, 11:00 | [0 m](../captures/m0-h11-top.png) · [2 m](../captures/m2-h11-top.png) | [PNG](captures/m0-h11-top.png) | [PNG](captures/m2-h11-top.png) |
| Top, 22:00 | [0 m](../captures/m0-h22-top.png) · [2 m](../captures/m2-h22-top.png) | [PNG](captures/m0-h22-top.png) | [PNG](captures/m2-h22-top.png) |

## Measured comparisons

Each row compares the same road, world seed, workshop, lights, benches, camera, time and WebGL2 device. Visible gap is the axial separation between adjoining assembly bounds on the same side of the road. Frontage coverage divides ordinary visual widths by ordinary parcel widths. Footprint coverage divides ordinary static collider areas by buildable envelope areas. Heights include the tallest roof part and exclude the workshop.

| Margin | Median gap | Frontage coverage | Footprint coverage | Median height | Warm day isometric calls | Warm day isometric triangles |
| --- | --- | --- | --- | --- | --- | --- |
| 0 m | 9.463 → 7.030 m | 55.9 → 69.8% | 33.4 → 45.7% | 8.600 → 9.178 m | 218 → 251 | 76,766 → 99,824 |
| 2 m | 9.037 → 6.776 m | 57.2 → 69.8% | 34.3 → 45.7% | 8.600 → 9.163 m | 244 → 262 | 78,734 → 101,696 |

Each variant has three one-floor, six two-floor and six three-floor ordinary buildings. The dense visible height range is 7.54–13.42 m. Minimum visual clearance to the planned buildable envelope is 1.383 m across the two margins. The workshop geometry, vehicle anchor, walk approach, road and pad seam signatures, original street fixtures and building ownership match their paired controls. Each dense scene verifies 208 ground samples, 17 exact seams, partial owner retention and two exact evict-and-rebuild cycles, including the isometric PNG hash. Twelve archived baseline PNG hashes also match the new baseline replays.

## Visual comparison and scope

The shorter facade gaps and larger masonry fronts make the avenue read as a more continuous neighborhood from both camera directions. Tiled roofs, stepped rooflines, soil-filled stone beds, existing signs and the day/night window and lamp system follow the Felony Grid facades and materials. The street camera shows the centerline and pavement continuously through the bend. The four-floor native modernist trial produced visible lattice shimmer at street distance. The final three-floor apartment keeps an urban accent and removes that lattice from this recipe. The existing-city references 01 and 03 inform the street and building proportions. References 07–08 inform the continuity expected of an organically planned neighborhood. References 02 and 10–11 describe minimap context, profile distinctions and slicing. The four building-rig art references inform the visible masonry, foliage and height transitions. The far-edge slab, rectangular facade envelopes, closed workshop exterior and road ends remain visible boundaries of the isolated fixture. This evidence covers one seed and two margins, with gameplay, production collision registration, adjacent neighborhoods, integrated navigation and performance acceptance reserved for their corresponding gates. Render counts quantify added work in a fixed preview. Frame pacing and full-game cost are unmeasured.

## Reproduce

Run from the repository root using the same Chrome and Intel WebGL2 environment.

```sh
FG_OCCUPIED_INTEL=1 FG_OCCUPIED_ROTATED=1 VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/curved-corridor/occupied-replay.mjs /tmp/fg-occupied-baseline
FG_OCCUPIED_INTEL=1 FG_OCCUPIED_DENSITY=1 VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/curved-corridor/occupied-replay.mjs /tmp/fg-occupied-density
evidence=docs/organic-city/08-road-first-frontage/occupied-preview/density
node "$evidence/compare.mjs" "$evidence" /tmp/fg-occupied-baseline /tmp/fg-occupied-density
sha256sum -c "$evidence/source.sha256"
```

The [baseline replay](baseline/webgl2.json), [dense replay](captures/webgl2.json), and [paired measurements](comparison.json) record the evidence. Omitting both visual flags selects the original recipe and camera set. The new seal supersedes the three modified preview tool entries in the earlier occupied-preview source seal. The previous README, raw capture set and seal remain available as the record of that reviewed checkpoint.
