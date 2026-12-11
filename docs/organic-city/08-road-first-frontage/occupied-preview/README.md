# Detached occupied road-first preview

The preview uses the game's procedural LATIN building recipes, façade and pavement materials, lamp geometry, bench geometry, Ficus and shrubs. It places 16 buildings in each approved road-first plan, including one workshop with an exterior forecourt. Both plans use the same road and seed. A 2 m frontage margin changes the downstream lots and access without moving the road. The workshop façade is closed and the static exterior approach does not register a service.

## Reference views

The day and night images use fixed cameras on Intel UHD, Chrome 158, WebGL2, 1240 × 760 at DPR 1. Compare the tighter isometric views with the actual [orthogonal site](../../05-curved-corridor/site-audit/legacy-site.jpg) and plan references 01 and 03. At street level, low tiled roofs, signage, the double centerline and curb form a consistent Felony Grid streetscape. The game materials and frontage detail are readable at this distance. Amber lamp pools and lit windows carry the night view. The detached frontage is lower and more evenly spaced than the legacy site. The open sky at the road ends and lateral cut mark the fixture boundary. Adjacent blocks and junctions are outside the fixture.

| View | Margin 0 m | Margin 2 m |
| --- | --- | --- |
| Isometric day | [PNG](captures/m0-h11-isometric.png) | [PNG](captures/m2-h11-isometric.png) |
| Isometric night | [PNG](captures/m0-h22-isometric.png) | [PNG](captures/m2-h22-isometric.png) |
| Street day | [PNG](captures/m0-h11-street.png) | [PNG](captures/m2-h11-street.png) |
| Street night | [PNG](captures/m0-h22-street.png) | [PNG](captures/m2-h22-street.png) |
| Top day | [PNG](captures/m0-h11-top.png) | [PNG](captures/m2-h11-top.png) |
| Top night | [PNG](captures/m0-h22-top.png) | [PNG](captures/m2-h22-top.png) |

## Reproduce

```sh
FG_OCCUPIED_INTEL=1 VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json \
  node tools/curved-corridor/occupied-replay.mjs /tmp/fg-occupied-rebuild
sha256sum -c docs/organic-city/08-road-first-frontage/occupied-preview/source.sha256
```

The [raw replay](captures/webgl2.json) records cameras, source bundle, in-game image input hashes, descriptors, materials, static collision bounds, access and checks. Each variant verifies 17 seam signatures, more than 200 surface rays, partial owner retention and two complete cold-to-warm mesh rebuilds. The coordinator reproduced all 12 PNGs and the raw JSON byte for byte. Warm isometric frames used 218 and 244 draw calls and 76,766 and 78,734 triangles. Geometry counts went from 160 and 170 to zero and returned after matched warm-up. These are detached fixture counts. Chrome reports the existing Three.js soft shadow map fallback to PCF. The direct preview omits game post-processing, moving traffic, service logic and frame pacing measurements. The approved City Lab capture remains separate.
