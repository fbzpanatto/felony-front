# Shared visual quality standard

Follow the canonical [car-rig skill](../../.agents/skills/car-rig/SKILL.md) for modeling and verification. The Claude entry point links to the same source. Preserve the vehicle family's rig contracts and visual identity. Use the skill's relevant workflow for new rigs, existing rigs or shared helpers.

| Stage | Evidence for human review |
| --- | --- |
| 1. Silhouette and proportions | Compare the bare shape, stance, axle and tire scale, roof, hood and tail against the correct reference version. Use aligned side views and comparable front, rear and three-quarter views. Record dimensions, deliberate game-scale differences and reference gaps. |
| 2. Surface geometry and topology | Show clean highlights across panels, coherent cross-sections, blended arches and closed transitions. Use same-camera comparisons, silver or light paint, and close views. Check winding, normals, envelope, and wheel clearance through steering. |
| 3. Components, details, and materials | Review recognizable parts on both sides, flush glazing and pillars, panel depth, fitted lamps, bumpers, wheels, and material response. Check applicable lit and unlit states, near views and matching left/right details. |
| 4. In-game validation and production integration | Check the actual game from the isometric camera, driving and on foot (the only camera since 2026-11-23), plus a city context shot. Compare finish with the pilot reference car under equivalent conditions. Verify applicable registration, lights, animation, caching and collision contracts. Report scoped tests, build, regressions and measured cost with its scope. |

Each stage needs explicit human approval tied to a revision and the evidence reviewed. Record visual observations separately from automated checks.

## Pilot reference car benchmark

The Porto Norte pilot is the art direction ([Art direction](../art-direction.md)). The pilot reference car (source `.phase-notes/pilot-src/reference-car.js`) is the artistic benchmark and the build model for every new or visually revised procedural vehicle: surfaces, edge treatment, flat-shaded materials, lamp and fascia fit, wheels, and readability in the city. Preserve each vehicle's own silhouette, proportions and parts.

Compare against the reference car and, for the city context, against the pilot HTML at the same hour: same pilot daylight, exposure, shadows and screen size. Label bench comparisons as previews and record what was compared, what differs and which views remain missing.

The earlier procedural bus benchmark and its [archived capture](evidence/bus/2026-11-11/capture.md) are retired; the bus is an existing rig, not the reference.
