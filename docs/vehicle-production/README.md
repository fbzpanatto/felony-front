# Vehicle production

Open the relevant repository instructions ([AGENTS.md](../../AGENTS.md) or [CLAUDE.md](../../CLAUDE.md)) and the [handoff protocol](handoff.md). Use this tracker to find the vehicle's record. The record owns the approval history and evidence. Keep its tracker row in sync at handoff.

The roster follows [VehicleType](../../src/app/models/types.ts) and [VEHICLE_SPECS](../../src/app/models/street-config.ts). Bench-only prototypes have their own rows. **Unassessed** means this tracker has no verified stage record for that vehicle. Create a record from the [status template](vehicle-template.md) when production work starts.

| ID | Current stage | Approval status | Record |
| --- | --- | --- | --- |
| `sedan` | Installed GLB | Black Civic EG coupe with smoked glass and large, thin five-point star rims, awaiting review | [Installed model](../../public/assets/cars/sedan/model.glb) |
| `hatch` | Finished vehicle | Installed GLB wheel arches, door reflections, rear indicators and optional workshop kits awaiting review | [Status](vehicles/hatch.md) |
| `delta` | Installed GLB | Lancia Delta Integrale with fixed REPSOLTO rally livery and white procedural rally wheels, awaiting review | [Installed model](../../public/assets/cars/delta/model.glb) |
| `chevette` | Installed GLB | Blue rear-wheel-drive compact with steel wheels, awaiting review | [Installed model](../../public/assets/cars/chevette/model.glb) |
| `gol` | Installed GLB | Blue two-door street hatch, awaiting review | [Installed model](../../public/assets/cars/gol/model.glb) |
| `powerrage` | Installed GLB | White sports coupe with fixed gold, blue and black graphics, awaiting review | [Installed model](../../public/assets/cars/powerrage/model.glb) |
| `ttrs` | Installed GLB | TT RS coupe with four factory finishes, awaiting review | [Installed model](../../public/assets/cars/ttrs/model.glb) |
| `ttrscup` | Installed GLB | TT RS Cup with wide fenders, race aero and fixed #37 livery, awaiting review | [Installed model](../../public/assets/cars/ttrscup/model.glb) |
| `escort` | Installed GLB | Vau Rally RS with fixed MARTINHO rally livery, awaiting review | [Installed model](../../public/assets/cars/escort/model.glb) |
| `muscle` | — | Unassessed | — |
| `taxi` | — | Unassessed | — |
| `pickup` | — | Unassessed | — |
| `kaido` | — | Unassessed | — |
| `fuoco` | — | Unassessed | — |
| `ronin` | Installed GLB | Wheel arches and lamp masks awaiting review, procedural prototype retired | [Status](vehicles/ronin.md) |
| `shogun` | — | Unassessed | — |
| `charger69` | — | Unassessed | — |
| `tofu86` | 4 — AWAITING REVIEW | Wheel fit, Panda livery and rear lamps awaiting review | [Status](vehicles/tofu86.md) |
| `countach` | — | Unassessed | — |
| `dmc` | — | Unassessed | — |
| `esprit` | Installed GLB | S15 coupe with the blue and orange Mona Lisa livery, procedural five-spoke wheels and smoked glass, awaiting review | [Installed model](../../public/assets/cars/esprit/model.glb) |
| `kanjo` | — | Green Z33 GT-wing coupe with purple and silver dragon graphics, bronze wheels and smoked glass | [Installed model](../../public/assets/cars/kanjo/model.glb) |
| `apex` | Installed GLB, recessed tail panel | Finish approved, wheel fit and front indicators awaiting review | [Status](vehicles/apex.md) |
| `bavarian` | — | Unassessed | — |
| `kansainx` | — | White and red tuner coupe, procedural five-spoke wheels | [Installed model](../../public/assets/cars/kansainx/model.glb) |
| `van` | 3 — APPROVED | Installed GLB arches, headlights, indicators and traffic logos awaiting review | [Status](vehicles/van.md) |
| `truck` | 4 — AWAITING REVIEW | Shared GLB cab fitted to the existing cargo box | [Status](vehicles/truck.md) |
| `semi` | Installed GLB | Tractor and fifth wheel fitted to the detachable trailer, awaiting review | [Cab and chassis](vehicles/truck.md#shared-tractor-and-box-truck-cab) |
| `bus` | — | Unassessed | — (former benchmark, retired for the [pilot reference car](visual-standard.md#pilot-reference-car-benchmark)) |
| `interceptor` | Installed GLB | White Patrol SUV with the navy and teal checkered Patrulha de San Paolo livery, procedural wheels, smoked glass and a red-blue light bar, awaiting review | [Installed model](../../public/assets/cars/interceptor/model.glb) |
| `swat` | — | Unassessed | — |
| `moto` | — | Unassessed | — |
| `superbike` | Installed GLB | Racing motorcycle with a fixed fairing, four workshop colors and five theft-exclusive racing designs on a shared atlas, awaiting review | [Installed model](../../public/assets/cars/superbike/model.glb) |

## Roster discrepancy

The production union and specification keys define the current roster. The earlier plan for 33 vehicles remains unresolved until an authoritative roster is supplied. Do not invent identifiers or treat variants/liveries as extra types.

## Preservation and validation

The [preservation inventory](preservation-plan.json) lists exact proposed file groups, dependencies, excluded local artifacts, and missing evidence. Groups A to C and the reviewed preview patch are committed (`3f3275a`, `4084644`); groups D and E are a historical pre-commit record. Group C prototype files are archived at commit `43fba02`. Run `node tools/vehicle-production/validate.cjs` to validate local links, canonical skill synchronization, evidence hashes, roster and the committed source baseline. This is documentation-level validation, not a clean-checkout application test. Files become durable in Git only after an explicitly authorized preservation commit.
