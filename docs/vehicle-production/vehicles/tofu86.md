# tofu86

## Current handoff

The Panda GLB now has black pop-up headlamp lids matching the hood. The four solid finishes retain their body-colored lids. The local bench captured both lamp states and the full repaint cycle in `2026-12-21-lids`. The app type check and pop-up tests passed. Stage 4 awaits human review.

## Earlier hood handoff

The 2026-12-21 [Panda hood revision](../evidence/tofu86/2026-12-21-hood/capture.json) extends black paint to both panel seams when the GLB livery loads. The headlamp lids remain white. The TypeScript app check and the four-color repaint and restore check passed. Stage 4 awaits human review of the [hood](../evidence/tofu86/2026-12-21-hood/hood.png).

## Earlier Panda handoff

On 2026-12-21 the user requested the Panda livery and more detailed rear lamps. The special has a black hood, graphite rims and Japanese lettering on the right door. The four solid paints retain their original wheels. Existing vehicles without a saved paint still load in white. The revised rear lenses share the original body UVs and support braking, indicators and reverse. Wheel fit is unchanged.

Stage 4 awaits human review. The [local captures](../evidence/tofu86/2026-12-21-panda/capture.json) cover the previous model, paint changes, lamp states, Organic City and the workshop.

## Earlier wheel adjustment

On 2026-12-20 the user requested a wheel fit and proportion adjustment on the installed GLB. The axle positions and tire radius now align the body with the catalog. Both arches were reshaped while preserving the trim and paint options. Stage 4 still awaits human review. Local evidence `2026-12-20-wheel-arches` includes the bench comparison, steering views, Organic City drive and source hashes.

## Earlier integration handoff

- Updated 2026-11-15 on base revision 513c6e7 with uncommitted scoped integration.
- Stage 4 implementation complete, awaiting human visual review. Production-ready status is not claimed.
- User authorized replacing the procedural tofu86 with the corrected external asset: “aplique o modelo no jogo agora, substituia o tofu86 procedural que existe no jogo hoje.”
- Source is the corrected v2 GLB, rebuilt from the downloaded FBX and its matching UV texture after the first projected texture was rejected.
- The production registry now builds the GLB body and original spinning wheels, with independent front steering pivots. The existing suspension contract is preserved.
- The factory preloads the asset before traffic warmup. GPU geometry, textures and materials are shared across instances and resets. Old procedural door decals are removed.
- Render scale follows the current catalog dimensions without changing the vehicle physics or catalog.
- Brake and front indicator overlays follow textured triangles. Fixed front auxiliary lenses and rear reversing lenses support the existing light controls. Pop-up headlamp animation remains unavailable in this asset.
- Next action is human review in the running game. No further modeling stage is approved.

## Approval history

| Stage | Status | Human decision, date and source | Evidence |
| --- | --- | --- | --- |
| External asset integration | Authorized | 2026-11-15, explicit user request quoted above | Corrected v2 GLB |
| Panda livery and rear lamps | Awaiting review | 2026-12-21, user requested this revision | [Comparison and lamp states](../evidence/tofu86/2026-12-21-panda/capture.json) |
| Full black hood | Awaiting review | 2026-12-21, user requested the special GLB finish only | [Paint comparison](../evidence/tofu86/2026-12-21-hood/paints.png) |
| Black headlamp lids | Awaiting review | 2026-12-21, user requested matching lids on the special finish only | Local captures `2026-12-21-lids` |
| In-game appearance | Awaiting review | No final visual approval yet | [Bench captures](../evidence/tofu86/2026-11-15-glb/capture.json) |

## Implementation and validation

- Asset: [model.glb](../../../public/assets/cars/tofu86/model.glb).
- Adapter: `stylized/tofu/glb.ts` (removed in 6638dd5; GLB skins are retired, the pilot Escort construction replaces them).
- Integration touches the rig registry, factory warmup, decals and preview renderer.
- The GLB is explicitly allowed by .gitignore so future authorized commits can include it.
- npm run verify passed.
- Focused Jasmine suite passed three tests covering the actual GLB, embedded texture, lamp geometry, shared caches, independent wheel transforms and suspension.
- Body and wheel geometry totals 20,316 triangles before lamp overlays. Visible draw calls depend on light state.
- Bench front, rear and side captures use game lighting with steering enabled. Full-city performance and the approved bus comparison remain unverified.
- The [capture metadata](../evidence/tofu86/2026-11-15-glb/capture.json) records source fingerprints, settings and screenshots.
