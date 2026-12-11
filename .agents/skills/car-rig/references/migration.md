# Migrating a loft or procedural car

Loft (`stylized/loft/`) is legacy. A car moves to the passenger kit when the user asks to rebuild it; never extend loft for new work.

1. Treat the old model as the brief for livery and character (see Input in SKILL.md), and run the normal Workflow from the study step: references, official dimensions, build sheet.
2. Create `stylized/<car>/{dims,body,cabin,ends,wheel}.ts` and `stylized-<car>-car.ts`, copying the structure of `stylized-sedan-car.ts` and `stylized/sedan/`.
3. Keep the car's existing export names (rig, types list, arch layout) so the registry and importers do not change.
4. Register through `passengerRigModule` in `stylized/registry.ts`. The result must satisfy the `StylizedRigModule` contract in `stylized/types.ts`.
5. Popup headlamp cars (apex, esprit, fuoco, tofu86) stay in `setRigHeadlamps` in `stylized/registry.ts`. The passenger kit has no `setPopups`, so the migration adds it: `setPopups`, open and closed lamp meshes and `popupLens`, following the loft pattern in `stylized/loft/rig.ts` and `stylized/loft/materials.ts`. The car's spec counts the two extra popup meshes, as the fuoco spec does.
6. Leave the old loft files in place until nothing imports them. `stylized-platform.spec.ts` is loft-only, and `sedan/shape.ts` and `sedan/materials.ts` stay only because it still reads them. Remove a car from that spec's list when it migrates.
7. Re-render the other rigs if the kit changed, then run the Verify section.
