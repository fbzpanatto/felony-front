# Passenger kit

API by name, under `src/app/services/vehicles/stylized/`. Read the code for signatures; they change. `stylized/compact89/` is the worked example for new cars; the sedan (`stylized-sedan-car.ts`, `stylized/sedan/`) shows the older slab pattern.

## passenger/

- `shell.ts`: `roundedSlab` (rounded-edge body slab), `addBodySides`, `addSkirt`.
- `glass.ts`: `glassLayers`, `offsetOutline`, `addSideWindow`, `addPillar`, `crownedRows`, `addCurvedPane`.
- `draw.ts`: `sidePanel`, `sidePlane`, `sidePolygon`, `rakedBox`, `rakedPlane`, `freeSpans`.
- `materials.ts`: `C` (trim and paint colors), `GLASS_TINT`, `BACKING`, `passengerMaterials`.
- `rig.ts`: `PassengerAssets`, `passengerRigBuilder`, `passengerRigModule` (turns a builder into a `StylizedRigModule` for the registry).

## kit.ts

`PartBin`, `addCarve` with the carve owner argument, `cubicSamples`, `quadSamples`, `profileTopAt`, `loftSurface`, `orientLoft`, `conformPatch`, `roundCorners`, `mergeAll`, `weatherGeometry`.

## arches.ts

`wheelArches`, `cutArches`, `archOutlineInset`.

## compact89 patterns to copy

- `compact89/dims.ts`: official measurements scaled once to game length, the axle stations, wheel slots, and `capReach` for how far each end face reaches.
- `compact89/surface.ts`: the body as functions. `bodyTop`, `bodyBottom` and `shoulderY` give the side profile, `sideX` the half width at any station and height (with `straightSwell` keeping the flank straight from each arch to the corner), `crown` the roll across the top, `endReach` how far each end face reaches at any width and height (plan sweep, lean and a constant corner depth), `capPoint` the end cap surface itself, and `endOffset` with `shapeEndSections` the carve that tucks the ends. `sideNormal` gives exact normals on both sides of the shoulder crease.
- `compact89/body.ts`: grids sampled from those functions with `surfaceGrid`, end caps built from `capPoint` that turn the corner, a grid row on every crease, lamp bands cut with `cutOpenings`, and a front cap that stops `HOOD_BEVEL` below the hood so the lid strip forms a bevel.
- `compact89/fenders.ts`: arch openings, wells, a low rounded lip around each arch above the rub strip, and `setSideNormals`.
- `compact89/cabin.ts`: one side map for both panes, `pane` (hole, rubber, glass, backing and reveal walls), the belt gap, the roof and glass patches cut from one canopy function, `halfWidth` that puts the cabin base just inside the body's top edge, and `GLASS_LEAN` for the side glass angle and its normals.
- `compact89/details.ts`: `faceMap` and `flankMap` to place parts on the body, `solid` inlays, `overlay` for lit lenses, `bandPocket`, the bumper bands with their own section, `BELT`, `BELT_OUT`, `BELT_YS` and `beltDip` for the one box-section rub strip shared by both bumpers and the flanks, the flat front valance set back behind it, `recess` with `cutOpenings` for real pockets (fog lamps, plate, intake, hatch pressing), lens blocks separated by grooves, `cornerLens` for one lens that runs from the end face around the corner onto the flank (front indicators and tail lamps), and `FinalBin` for parts built in final coordinates.
- `compact89/prototype.ts`: `passengerRigBuilder` assets and the bench entry point.
- `passenger/surface.ts` (`samples`, `surfaceGrid`, `surfacePolygon`), `passenger/groove.ts` (`addGroove`, `roundPath`) and `passenger/fascia.ts` (`cutOpenings`, `circle`) are the shared helpers it uses.

## Sedan patterns to copy

- `sedan/body.ts`: `capGeometry`, `capPlanZ`, `crownCarve`, `matchSlabNormals` (matches slab edge normals to the cap ring so the seam shades smoothly). Removed 2026-11-23 as dead code; recover it from git history.
- `sedan/cabin.ts`: `addCabin`, `tumblehomeCarve`, with the cabin built from `addSideWindow`, `addPillar` and `addCurvedPane`. Removed 2026-11-23 as dead code; recover it from git history.
- `sedan/ends.ts`: the `LIFT` constant for parts standing on the body. Removed 2026-11-23 as dead code; recover it from git history.

## Traps

- The cap seam must be a vertex of the body profile. Otherwise the cap ring and the slab chord differ and a lip returns.
- The cabin slab is not hit by the body's crown carve: pass the crown carve as owner when adding the cabin, so it skips that carve.
- Flank vertices of `roundedSlab` keep an exact side normal. Do not recompute them.
- Never call `computeVertexNormals` after a merge. Fix normals at the source, guarded by `stylized-normals.spec.ts`.
- `cutArches` needs the profile's first edge, point 0 to point 1, to be the bottom edge running rear to front.
- Keep `curveSegments` and `bevelSegments` of extruded parts as the kit sets them.
- Arch overlays start inside the outline with `archOutlineInset`.
