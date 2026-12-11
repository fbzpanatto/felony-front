# Hatch

## Current handoff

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
