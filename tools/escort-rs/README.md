# Escort RS Cosworth Group A (`escort`)

The game uses the Tripo-textured export as is:
`~/Desktop/Tripo_Models/New_Facet/ford-escort-rs-cosworth-car-facet-8k/tripo.glb`.

- `blender -b --python install_tripo.py -- <tripo.glb>` writes `public/assets/cars/escort/model.glb`: one mesh, UV gutters padded, rear-bumper seam smears repainted navy,
  texture 8K to 4K, material double sided.
- Wheels follow the taxi: `cutWheels` drops Tripo's baked tires at load and the procedural round wheels in
  `src/app/services/vehicles/stylized/escort/wheel.ts` (lathed tire, cream five-spoke) spin and steer in their place.
- The skin is fitted onto the wheel slots in `factory/wheels.ts` (`ESCORT_*`), in the esprit game scale.
- `./shot.sh <name> [query]` renders the installed GLB through the game rig path with the game lights
  (`view=sheet` for the turntable sheet, `view=cam&az=..&el=..&half=..` / `&fov=..` for one camera,
  `&with=esprit` to put a reference car beside it). The `escort-bench` launch config serves the same page.
