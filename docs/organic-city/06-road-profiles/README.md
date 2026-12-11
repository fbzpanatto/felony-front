# Road profiles and directed lane contract

The profile catalog defines cross sections in metres. Each immutable version has its own ID. A road supplies the canonical centerline direction, endpoint IDs and tangents. The positive lateral axis follows the existing game convention `(tangent.z, -tangent.x)`. Two-way roads carry positive-offset lanes in the forward direction and negative-offset lanes in reverse. A local one-way road has one centered lane and chooses either canonical direction. Within each direction lane indices run from the center outward. The stable ID is `roadId:direction:index`. Keep the road ID and the canonical orientation stable inside the pinned world. Reversing only a graph traversal leaves the ID intact. Reversing the authored road orientation changes which world direction the lane ID denotes.

| Profile | Travel lanes | Median | Outer shoulders | Sidewalk per side | Carriageway / corridor | Speed |
| --- | --- | --- | --- | --- | --- | --- |
| `legacy-arterial-v1` | 4 × 6.9 m | — | — | 26.2 m legacy paved band | 27.6 / 80 m | 17 m/s |
| `local-one-way-v1` | 1 × 4 m | — | — | 2.2 m | 4 / 8.4 m | 8 m/s |
| `local-two-way-v1` | 2 × 3.8 m | — | — | 2.2 m | 7.6 / 12 m | 11 m/s |
| `boulevard-v1` | 4 × 4.5 m | 4 m planted | — | 3 m | 22 / 28 m | 17 m/s |
| `express-arterial-v1` | 6 × 4 m | 5 m barrier | 1.5 m per side | — | 32 / 32 m | 22 m/s |

Carriageway width is the full distance between road edges, including median and shoulders. Corridor width adds the two sidewalks. Sidewalk tops sit 0.2 m above the local road surface. The legacy bands reach the edge of the 80 m cells, with paths at ±16.6 m. They describe the existing paving extent. Dimensions for new profiles follow reference 10's corridor ranges. The narrowest proposed lane has 0.85 m total straight-line clearance beyond the 2.95 m bus and SWAT body width in `constants.ts`. Turn clearance and pursuit remain physical acceptance tests. The proposed speeds are gameplay inputs for the later pilot. Parking and cycle lanes would require dedicated cross sections and validation.

Local streets allow frontage access and marked crossings at junctions. The boulevard reserves median openings for designated signalized junctions and uses marked refuge crossings. The controlled-access express profile uses ramps and grade-separated pedestrian connections. New profile markings specify line patterns and directional arrows. Rendering applies the existing paint palette and signage. The legacy profile delegates markings and junction behavior to the existing game.

## Connection contract

Each lane carries explicit travel-direction tangents at its own endpoints. At a given node, publish only declared incoming-to-outgoing movements. Connector IDs encode the node and two lane IDs. The result retains the junction kind, opening and taper metadata, plus sorted predecessor and successor lists for each incident lane. A junction may omit a prohibited movement. A profile transition joins exactly two road sections, declares a positive taper length and provides continuity for every incident lane. Wrong-way links, same-road reversals, duplicate links, reverse through movements, crossings of lane mappings and undeclared merges or splits fail validation. An express approach accepts controlled links through ramps or a continuous profile transition.

The connector contract validates the declared topology and access policy. Junction geometry must classify the actual turns and median crossings from their paths and reject declarations that disagree. Modules 05/07 supply measured lane fit, physical taper length, median geometry, swept clearance and conflict zones before activation. Module 12 verifies live NPC routes, crossings, pursuit, infractions, signal timing and exemptions. Use the logical road IDs from the approved regional graph and bind the local profile orientation to its explicit edge direction in Module 05. Regional profile names still describe the planning hierarchy. Assigning widths to roads and portals belongs to that integration, where both sides of each shared portal must resolve the same versioned profile.

## Evidence

Reference 01 establishes the existing isometric arterial, curb and lane layout. The render hints in reference 10 set the hierarchy and median treatments. Its illustrative 16–22 m arterial corridor conflicts with the measured 27.6 m legacy carriageway, so parity uses the existing dimensions and exact 3.45 m and 10.35 m lane offsets. Reference 11 shows a continuous centerline crossing streaming boundaries. Profile calculation takes no cell coordinates. The fixed-cell adapter projects its shared cross section on the existing two cardinal axes. Scenic planting, markings, ramps and median gaps still require in-game visual checks. Current rendering and navigation use their existing production paths.

From the game root:

```sh
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/models/road-profile.spec.ts --include=src/app/models/road-lanes.spec.ts \
  --include=src/app/models/legacy-road-edge.spec.ts --include=src/app/models/regional-plan.spec.ts
sha256sum --check docs/organic-city/06-road-profiles/source.sha256
```

The commands in the [frozen orthogonal oracle](../audit-followup/contracts/run-and-parity.md#frozen-orthogonal-oracle) also apply. The exact trace fingerprint remains `ed5ee6a3659e617a89c4495aa663d67a955e2909e3447f336e066f51fb073ba3`. This package uses pure model tests and a legacy adapter comparison. Visual performance and gameplay validation require the later WebGL2 pilot.
