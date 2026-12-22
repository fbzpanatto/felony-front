---
name: building-rig
description: Build or refine any Felony Grid building, house or city construction in real geometry, and add new architectural styles (European, Italian, Portuguese, American, Parisian, Brazilian and others). Use whenever the user wants a new building type, a new house type, a whole regional style, more variety in the city, or changes to facades, windows, roofs, shopfronts, signs, rooftop props or district mixes, even if they only send a reference image or say "the city looks repetitive". For cars use car-rig instead.
---

# Building rig

Buildings in this game are real geometry, not boxes with painted facades. The old city read as primitives stacked on primitives with the detail painted on, the same flaw the cars once had. Everything here exists to keep that from coming back while the city grows in variety and in new styles.

Work as an architect who also ships a game: first decide what makes a building recognizable, then spend geometry only on what a player can read, and measure the cost.

## Art direction

Read [ARTE](../arte/SKILL.md) before designing a building. Match the local architecture to the game's Anime lighting, material response and street silhouettes.

Use approved images as the target when matching a specific building. For new work, use the four Porto Norte images in `~/Documents/Repositorios/pilot/referencias/imagens/` and the approved Edifício Central, Pão da Luz, Mercado Vila and Livros do Bairro as references for proportions, materials and detail. Adapt those principles to each building's use and regional architecture. The Porto Norte HTML pilot is the implementation reference.

- Judge the block as well as the building. Keep adjoining sidewalks, ground-floor scale and the material palette coherent. Vary the rhythm of openings, rooflines and setbacks. Use chamfered, curved and circular forms where the footprint supports them.
- Review a continuous route in the gameplay camera, at driving and pursuit speed by day and night. Check how corner silhouettes, shop windows and landmarks read as players approach and turn. The street view during play is the primary art review.

- Ground the architecture in real proportions and material response. Use doors, curb heights, storefront bays, joints and signs to establish scale beside the current production cars. Keep stone and plaster matte, give glazing and metal restrained reflections, and let roughness and subtle wear distinguish surfaces.
- Check a representative street with the Fuoco, Bavarian M, Kaidō GT or Charger 69 in frame. Use the gameplay camera and game lighting at day and night. Prioritize details players can read on a drive past, using existing material batches and the original geometry budget.
- The silhouette and the depth carry the detail: recessed windows, projecting sills, parapets, eaves, awnings, rooftop clutter. If a detail only exists as a color, it will look painted.
- The game has a dynamic clock, so a building must work at day, afternoon and night. Never tune a style for one hour. There is no rain, so nothing depends on wet reflections.
- Night comes from `windowGlow` (rooms lit by the pilot schedule), shop interiors, neon signs and the amber street light pools, not from new lights.
- Signs use invented glyphs and invented names. No real brands or logos.

- Compare an approved reference with an engine render at comparable angle and scale before checking the gameplay camera. Check the silhouette, structural rhythm, depth of recesses and material relationships in both views. Count triangles and instances against the same footprint and exposure. If the reference needs a tradeoff, spend the existing budget on the shapes that are most visible and report the remaining discrepancy.

## Standing decisions from the user

- Set building names directly on the facade or its structural frieze, in a color that belongs to the building. Keep only a small depth-buffer gap under the lettering. Omit separate projecting signboards, including on public buildings.

- No fire escapes until the user asks for them again.
- No balcony may project out from the facade (2026-11-23). The only balconies allowed are recessed ones inside the wall line, behind `recessedCore` (Indian haveli, residential recessed block). Never add slab-and-railing balconies on the outer face.
- No coloured ground flowers (2026-11-23): no flower beds, blossoms on shrubs, parterre or park bed fills. Trees (blossom trees included), grass and plain shrubs stay.
- An approved reference takes priority over the default Porto Norte look for form and finish. Match the main proportions, spacing and depth of openings, connected base and trim, and visible materials before spending geometry on accessories. Preserve the agreed geometry, instance, collision and performance limits.
- Keep what works. New types and styles are added beside the existing ones.
- No bare solid boxes: a plain slab or block with no deck, parapet, cap, door or vents reads as a scale model (maquette). Roofs get a deck and a parapet. Rooftop rooms use `plantRoom(job, u, v, ...)` (plinth, body, flashing cap, door, louvres). Nothing goes on top of it: the shophouse spec flags anything resting on it as hanging. `apartment` sits at its 14,000 triangle cap, so it keeps its simpler room.
- Without an approved reference specifying a different finish, trim follows the pilot: cornices, parapets, sills and frames read lighter than the wall, in warm beige to cream (`PILOT_TRIMS` in `facade-lookup.ts`). Recipes keep passing trim keys (`trimTone(wall)`, `job.trim`, `job.accent`); `pilotTones` resolves every trim key to a pilot tone at render time, so change the look there, never per recipe. `job.accent` still gives offices their body color through `officeJob`.
- Never run `git commit`. Propose the command and the user runs it.

## Where things live

| Purpose | File |
|---|---|
| Cached geometry, window shapes, roofs, rooftop props, `Placer` | `src/app/services/city/building-kit.ts` |
| Row planning, sizes and floors per type | `src/app/services/city/shophouse.ts` |
| Shared facade parts and the base recipes | `src/app/services/city/facade-parts.ts` |
| Style-neutral buildings (mall, hotel, stadium, factory...) | `src/app/services/city/zone-buildings.ts` |
| One file per regional style | `src/app/services/city/styles/` |
| Zones, style regions, green block hearts, open lot odds | `src/app/services/city/zones.ts` |
| Parks, gas stations, car lots | `src/app/services/city/parks.ts` |
| House bodies and house types | `src/app/services/city/house-body.ts` |
| House lots: setback, fence, garage, yard | `src/app/services/city/houses.ts` |
| Entry point from a lot, what a lot becomes | `blockBuilding` in `src/app/services/city/buildings.ts` |
| Colors and their pairings | `SHOP_*`, `WALLS_*`, `HOUSE_LOOKS*`, `PLATES_*` in `src/app/models/palette.ts` |
| Material lookup by key | `cityBatch` in `src/app/services/graphics/facade-lookup.ts` |
| Wall materials: pilot brick and plaster; roof decks | `src/app/services/graphics/wall-surface.ts` |
| Pilot colour retoning (walls, trims, roof decks) | `pilotTones` in `src/app/services/graphics/facade-lookup.ts` |
| Tree species, shrubs, hedges | `src/app/services/city/flora.ts` |
| Park and yard props, organic shapes, stands | `src/app/services/city/park-kit.ts` |
| Big park lots and the football ground (`Site` frame) | `src/app/services/city/landmarks.ts` |
| Courtyard contents | `src/app/services/city/courtyard.ts` |
| Perimeter block rule | `src/app/services/city/perimeter.ts` |
| Tests | `src/app/services/city/shophouse.spec.ts` |
| Isolated renders | `tools/city-preview/` |

The whole system sits behind the `shophouse` flag in `localStorage`. Setting it to `0` brings back the old city, which is useful for comparing cost.

## How a building is made

- `shopRow` receives a lot footprint, splits deep lots into two rows back to back, and `planRow` fills each row with buildings chosen from a district mix.
- `buildUnit` picks a wall and trim pair and runs the recipe for that type from `RECIPES`.
- A recipe works in the frame of `Placer`: `u` runs along the street, `v` points to the street, `y` is up. Coordinates are relative to the building center, so the same recipe works in all four orientations. Use `p.box` for loose boxes and `p.piece` for cached geometry, and pass the outward normal.
- Use `p.roll(salt)` and `p.pick(list, salt)` for every random choice. They are deterministic per building, which the city needs because chunks are rebuilt. Never call `Math.random` here. Reuse of a salt in one recipe makes two choices move together, so give each decision its own.
- Window frames, sills, heads and the floor band live in one `framePanel` in the trim color, so richer windows cost no extra instance. The core box is `shopGlass`, which the shader turns into glass with a soft reflection. Curtains use `curtainPanel`.
- Windows are real holes: the wall is built from piers and spandrels around them, and the dark core box behind shows through. `wallPanel`, `framePanel` and `panePanel` share the same `windowBox`, so a new window shape stays aligned across all three when it is added to `WINDOWS`.
- `face` is the shared way to dress one side: wall, frames, daytime lit panes and night panes.

A house follows the same idea through `houseBody`. It returns the door position, which `houses.ts` uses for the walkway. `houses.ts` still owns the plot, so keep lot rules there and body rules in `house-body.ts`.

## Rules that protect the game

**Collision.** The lot footprint is registered as solid. The visible body has to fill it, or the player hits an invisible wall. Only small things may leave it, up to `MAX_OVERHANG`, which the spec enforces.

**Height.** Respect `cap`. It keeps buildings near the camera side low enough not to hide the road, and it comes from the lot. Use `FLOORS` for the range of a type and let `planRow` fall back when the type does not fit.

**Instances are the real budget.** `CHUNK_INST_BUDGET` in `tools/perf/city.cjs` is 1000 per chunk. Today a building costs about 20 to 35 instances inside a row, up to about 60 with every side exposed, and a house about 30. Stay in that range. To do so:

- Merge repeated pieces into one cached geometry. Mullions, parapets and rooftop units already work this way. A loop of `p.box` calls is the usual cause of an overrun.
- Skip faces nobody can see. A side wall next to a neighbor of equal or greater height is not generated at all, and `left`, `right` and `back` carry that information. A back wall in a double row stays as a plain box, because the row behind may be shorter.
- Prefer flat faces built with `Faces` for custom shapes when hidden sides can be dropped.

**Draw calls.** Nearly everything lands in the single `solid` batch with a per-instance color, so a new color costs nothing. Add keys to `SHOP_SOLIDS` or `SHOP_SIGNS`, and they reach the batch through `SOLID_COLORS` and `NEON_COLORS`. Add a material only for something the solid batch cannot do, such as `windowGlow`, which is unlit and only visible at night.

**Geometry.** Build once and cache it through `cached` in `building-kit.ts`. Geometry is never rebuilt on reset and never disposed, as the project rules require. Custom geometry must be indexed with `position`, `normal` and `uv`, because it shares a `BatchedMesh` with boxes. `Faces` handles that and writes flat normals itself. Do not call `computeVertexNormals` on merged geometry.

**Geometry and texture optimization**

- Start with the shared generator. Trace the recipe through `Placer`, the geometry cache and the material lookup. Compare the same seed, lot, orientation, exposed sides, time and camera. Preserve collision, silhouette, visible thickness and the lighting schedule.
- In `src/app/services/city/building-kit/roofs.ts`, use one continuous polygon per planar slope in `gableRoof`, `shedRoof` and `hipRoof`. End a pointed slope with a triangle. Keep eaves, ridges, dormers and silhouette-defining curves. Let `graphics/roof-tile-surface.ts` paint tile rows. Repeated geometric steps can shimmer below pixel size. Check that the top of each cornice stays under the roof at its actual setback, including flush lots. See `house-body.ts` and `styles/european.ts`.
- In `building-kit/facade-details.ts`, build parapets and stepped caps from connected perimeters. Keep both exposed walls, the underside, top and projecting lip. Skip flush steps and internal contact faces. Verify outward winding, the hollow center and usable UVs on vertical faces.
- In `building-kit/openings.ts`, keep the masonry opening and recessed core. Give each room pane one outward quad at the original front depth. Preserve the deterministic room roll in UV.x and the vertical 2-to-3 range in UV.y. Check curtains, door skips and the night schedule. At an arch crown, use triangles wherever the top edge collapses.
- Keep projecting front sills and visible louvres. Use `framePanel`'s flat trim on suitable upper rear windows through `facade-core.ts`. Retain arched heads and ribbon layouts. Omit shutter backs hidden by a wall or backing plate. Check oblique views before removing any underside. Generate repeated bars together and reuse the cached geometry.
- For a flickering doorstep, compare the finished entrance with the plinth, parcel and path after applying the lot transform. In `house-entry.ts`, share the rise with the porch in `house-body.ts` and start the leaf at the sill. Stop the sill at the porch edge. Include porch presence in the frame cache key and close only the exposed riser. Test both configurations across styles in `house-entry.spec.ts`.
- Include the lot in depth checks. Use the placement transform to express the paving height in model space. Probe clipped edges and oblique sightlines because a roof can hide the center of an exposed plinth from a vertical ray. Keep visible plinths above lot paint and below the entry sill. The porch and sill should meet along one edge.
- Check buried solids for caps that extend beyond walls at paving height. The ground audit can skip trim materials. When paving covers the footprint, keep measurement-only bases in `reservationGeometry` and omit them from the finished mesh. See `corner-house.ts` and `organic-street-native.spec.ts`. Verify the affected variants directly, compare collision solids and inspect the seam in motion.
- Fit arch heads, lintels and rear doors to the same effective masonry span as the wall opening in `facade-core.ts`. Apply corner seams before scaling both the center and width. Same-material overlap can still flicker when UVs differ. Verify both street axes and directions.
- End ridge caps inside roof end faces. Separate overlapping caps on posts, fins, bands and mullions. Use the actual stand row depth for stadium supports. Check shop props and shelf backs even when pieces share a batch. Preserve deliberate additive overlays with depth writes disabled. Keep fixes in static placement or mesh dimensions without adding render passes.
- Separate depth conflicts from texture shimmer. Remove exposed overlapping faces first. For texture drift, check world coordinates, floating-origin changes, filtering and shadows. Use the scale-corrected vertex normal for roof projection in `graphics/wall-surface.ts`. Reconstructing the slope from derivatives of large world positions can rotate the pattern between frames. Check clay, slate and zinc, including nonuniform batched scales.
- Suggest small-scale relief through filtered color in the existing material. Fade fine tile contrast with pixel footprint. Keep the mipmapped grass texture and foliage color variation. Avoid derivative-based grass and leaf bump detail that changes as pixel groups move. Keep the existing sun and building silhouettes. Avoid new shadow casters, lights, overlays or render passes for surface detail.
- For a citywide audit, enumerate `BuildingType` in `styles/style.ts`, the shared recipes in `shophouse.ts` and `zone-buildings.ts`, and each style's own recipes in `styles/catalog.ts`. Exclude fallback shops when measuring unsupported combinations. Use each style's allowed house types and check both corner shapes. Exercise open and attached lots, reservation geometry, finished street facades, special storefronts, central office and commercial replacements separately.
- Sample `materializeOrganicDistrictNative` across supported zones, tiers, styles and seeds. Reject unsupported combinations from totals. Compare the same streamed chunks before and after. Report the shape and seed of expensive examples. Keep aggregate catalog costs separate from actual scene costs. Record counts for vegetation and structures separately in open lots. Include parks, courtyards, monuments, sports facilities, fuel stations, bridges and overpasses outside the shop catalog.
- Inspect indexed triangles within each cached mesh as well as repeated placements. Check for zero-area triangles at lathe poles, converging roof grids and gable ends. Check matching opposite caps where closed solids meet, duplicate corner posts in fence loops, and repeated ground quads across nested lot builders. Confirm exposure and winding before deleting faces. A shared material can hide a duplicate from a material-only overlap scan.
- Profile window frames, masonry, shutters and industrial glazing by component. Treat flatter side trim as a visual tradeoff. Compare side streets and corner views before extending rear-window simplifications. Preserve ribs on containers, railing silhouettes and landmark details readable in play. Check stacked and isolated units separately.
- Match the active map's setup in `organic-street-chunks.ts`. Reproduce `withPilotStyle`, including material remapping and flora selection. When identifying walls by their original key, match the original parts from `inspectOrganicArchitecture` to the finished placements in order. Check orientation and clearance on the finished geometry.
- Use `exteriorWallOnly` where a continuous opaque core covers every omitted wall back. Check recessed lobbies, rear doors and exposed corners separately. Preserve the opening returns and compare both reservation and street-lobby budgets. Keep front shutters detailed and space fewer slats across the same side panel. For skylight mullions, omit only the face against the glazing.
- Join silo shells and cone roofs at the same radius, height and angular seam. Keep exposed end caps. Embed open fountain supports in the bowls. End converging roof strips with triangles and discard degenerate pole indices without changing normals or UVs. Give each court one lawn and each fence corner one post. Preserve aisles, outer seat spans and floodlight coverage when grouping stadium details.
- Keep park planting geometry in `park-flora.ts` and hardscape in `park-kit.ts`. Space lily pads in the water plane, open submerged reed bases and cut hedge crossbars at the center strip. Omit buried faces. Share palm trunk rings across bends. Preserve cache keys, UVs, normals and collision footprints when moving generators.
- Choose cluster yaw independently of the leaf card spiral in `pilot-flora.ts` and `town-forest.ts`. Keep the tree position, random sequence, crown centers, color selection and shared near and distant models stable. Test narrow cypresses and layered araucarias. Use a static angle change without per-frame work or additional draw calls.
- For depth audits, project both triangles into one basis and measure the separation at every vertex of their clipped intersection. Plane offsets alone give false positives for slightly different normals. Use transformed vertices instead of stylized lighting normals. Include same-material triangles inside a merged mesh and both sides of cutout cards. Opposite opaque faces at soil contacts do not compete for the same view. Keep tiny grass seams in the failure set.
- Index each foliage card independently to preserve winding, alpha UVs and normals. Reducing repeated vertices saves buffer space. Removing overlapping clusters also reduces instances and overdraw. Keep deterministic cluster positions, check crown coverage and account for both flora paths in `pilot-flora.ts` and `flora.ts`.
- Trace a reported overlap to its source transforms. Material names such as `parkGravel` also cover median wall caps. In `median-wall.ts`, share the two inset points at each bend, limit miters on short segments, close exposed ends and keep collision boxes independent. Group faces per material in chunk-local coordinates and register generated geometry with the owning chunk. Count triangle and placement savings separately from GPU calls.
- Use `gableEnds` when the roof underside follows the masonry slope exactly. Keep `gablePrism` for exposed pediments and check nonmatching dormers, offsets and cross wings separately. Check multiple map seeds. The coplanar scan rounds normals and distances, so inspect actual slopes and compare faces within merged geometry as well as between placements. Record the area and depth thresholds. Compare serialized collision solids against the same baseline seed before attributing a geometry snapshot change to collision drift.
- In `organic-street-parcels.ts`, `replaceRowsWithVilla` compares the triangle and piece counts of a villa with three row houses. Optimizing either recipe can change which parcels qualify. Rebuild the region with native measurements before updating fixtures. Keep real villa cases on distinct blocks, check adjacent rows and sidewalk connections, and verify collider transforms independently of optional lot metadata. Confirm a changed geometry hash both in isolation and in the full suite.
- Measure indexed triangles per placed instance, zero-area faces, instances, renderer calls and shadow work separately. Count repeated cached meshes at every placement for triangle workload. A smaller mesh in a shared batch can leave draw calls unchanged. Separate night-only geometry from daytime savings. Report frame-time changes only when measured.
- Reuse the static city pass at every quality tier in `graphics/shadow-cache.ts`. Register stable roots with `STATIC_SHADOW` and mark edits to caster geometry dirty. Rebuild on root, light projection or map changes. Detail visibility and sky color alone should leave the cache intact.
- Keep large building and monument silhouettes in `city/batch-cull.ts`. Filter by layer and scaled dimensions once at registration. Preserve main-pass geometry and indirect draw IDs when masking shadow draws. Check both sun-facing and off-camera casters. Paint roof and window relief into filtered materials.
- Use shared ground contacts for trees (`pilotContact`) and people (`game/player-model.ts`). Keep tree crowns and trunks in the cached sun pass so they shade passing vehicles. Check material flags in `graphics/pilot-art.ts` and layer filters in `city/batch-cull.ts` together. Verify that the same car darkens as it enters shade and brightens on exit. Preserve the lightweight crown model in `city/pilot-flora.ts`. Keep poles, street furniture and tiny details out of the shadow pass. Use tagged `lightPool` and lens batches from `graphics/pilot-night.ts` for street lamps so breaking the pole hides its light. Reserve nearby area lights for station canopies, without shadow casting.
- Toggle `sun.castShadow` with `renderer.shadowMap.enabled` so receiver shaders switch correctly. Test low to medium to high and back in WebGL. Check `shadow-cache.spec.ts` and `batch-cull.spec.ts` for idle pass counts, depth copies, streaming and main-pass visibility. Measure frame time separately.
- Use `city/building-lod.ts` for smaller indexed models in the same opaque batch. Keep local axes, material attributes and openings consistent. Register the variant before `compactBuildingGeometry` and transfer its identity when packing vertices. Preserve the original geometry ID for collisions, raycasts, placement budgets and selection. Keep mapped UV transforms, transparency, breakables and night panes on their dedicated paths.
- Choose detail by projected pixels per metre with separate enter and exit thresholds. Orthographic zoom changes scale across the entire screen. For perspective, use the near side of the bounds in camera space. Test zoom out, threshold jitter, zoom in, camera cuts, origin changes and pooled chunks. Let rolling culling finish a full cycle after movement. Honor explicit visibility changes even while idle.
- For closed landmark shells, register a shadow envelope on a structural wall. Preserve setbacks, chamfers and roof volumes. Suppress covered parts only when the primary geometry is in that batch. Keep shadow ranges independent of visual detail. Restore both draw offsets and counts after the pass. Skip empty caster batches. Keep raycast geometry unchanged.
- Register static roots before adding them to the scene. In `graphics/chunk-view-cull.ts`, evict bounds on detach and rebase. Check streaming against the sun frustum, including off-camera casters. A far root outside that frustum and a toppled noncasting lamp should not redraw the city. Invalidate when editing a caster inside an existing root.
- Bake recess shading into shared vertex colors using local depth. Keep underside shading and the wall material selector intact. In `building-kit/placer.ts`, only strip deck edges surrounded by a parapet and base bottoms fully supported by the tier below. Keep exposed eaves, partial contacts and uncertain party walls. In `median-wall.ts`, merge only contiguous, forward, straight inner and outer runs without exposed ends. Keep each original collision segment.
- Keep the optional slab path in `building-kit/placer.ts` compatible with box-only consumers. Let `Buckets.slab` preserve tiled UVs. Resolve sealed faces only at batch upload, leaving parcel selection and bounds unchanged.
- Check distant index ranges for finite positions and positive triangle area across floors, bay counts and door gaps. Compare restored near ranges after zooming out and back. Measure the memory cost of alternates and avoid broad face searches at mount time when the sampled chunks show no savings.
- Validate the complete style catalog in `tools/city-preview/audit-architecture.ts` and mounted Organic City chunks separately. Compare geometry and serialized colliders independently before changing a snapshot. Measure near and far draw ranges, shadow work, extra buffer bytes and draw calls separately. Check day and night in WebGL. A software-rendered scene cannot establish game FPS.
- For a motion check, use the actual batched material, fixed light and an orthographic camera. Pan one screen pixel per frame along the camera's right axis. Align consecutive frames by that pixel and compare interior pixels on the same surface. Exclude silhouettes and animated content. Repeat near the origin, far away and across origin shifts. Isolate suspected shader effects one at a time. Verify the result on a moving route in Organic City by day and night. Report isolated checks separately from gameplay.

**One building, one language.** A facade treatment (fins, brise, shutters, arched heads, balconies) wraps every visible face through `eachFace`, and all faces share the same window kind. Applied to the front only, the two faces read as two buildings glued together. A portico, a shopfront or a sign is the exception, because those belong to one entrance. Fins sit between windows, so use `finPanel` with `bayCols` of the same bay as the wall.

**Roofs and neighbors.** Nothing leaves the building's width on a side that touches a neighbor, and the spec enforces it for every type that can sit in a row.

- `left` and `right` mean a side is exposed, which includes a shorter neighbor. `freeLeft` and `freeRight` mean no neighbor at all. Eaves, cornices and bands only reach past the wall on a free side, because a roof over a shorter neighbor still cuts into its roof.
- Use `eaveRect` and `band` for anything that projects, and `eachFace` for side panels. A plain `p.w + x` goes into the neighbor.
- An attached building runs its ridge along the street (`ridgeAlongStreet`). Ridges pointing at the street turn a row into V-shaped valleys.
- Never put a box inside a roof shell to fill it. The eave already closes the top, and the box pokes through the slopes as a square block or as long stripes.
- No crow-stepped gables. Bricks above the roof line were rejected.

**Rooftop details.** `flatRoof` adds a flashing ring and details from the style's `roofLife` list: planters, vents, walkway pads, chimney pots, laundry. They stay small and thin, and they live in a strip along the two edges far from the camera (`Placer.farEdges`), because low things behind the near parapet are never seen. Roof clutter keeps out of that strip, and the spec checks it.

**Scaling.** Panels are normalized and scaled by `p.piece`, so their thin parts scale too. Convert real sizes into panel fractions, as `framePanel` does, or quantize the fraction, as `parapet` does.

## Blocks must stay open

The player sees the city from above, so the middle of a block is part of the view. A full block of roofs reads as a carpet. Keep these rules:

- A chunk with no streets never holds buildings. `heartAt` always returns a park, a landmark or a pocket of open uses.
- Deep lots use a perimeter block: the row stays on the street, the back half becomes a courtyard, and a short wing closes the corner on a cross street. `opensYard` sets how often this happens per zone, and downtown keeps some dense rows for contrast.
- Rows may break with an alley. The lot footprint stays solid, so an alley always has a gate at the sidewalk.

## Big parks and landmarks

- Each park or landmark fills one street-less lot through `Site`, which works in `(u, v)` with a random quarter turn. The football ground stays fixed so its tall stands sit on the far sides and the near stands stay low.
- Landmark bodies are furniture for the lot identity tool: use `Site.block`, never `lot.footprint`, or the probe reports a building on top of a park.
- Give every paint in one lot the same class, or the probe reports two identities.
- Stack ground layers by height. `lot.paint` starts at `y = 0.53`, and geometry above it starts near `GROUND + 0.04`. Lines go at `GROUND + 0.1`.
- Football ground (`football` in `landmarks.ts`) and `buildStadium` follow the pilot: concrete terraces (`standConcrete`, `standGeo` with treads, stepped ends, bench rows with backrests split by aisles), brick back walls (`standBrick`) with a cream coping and gates, a sloped zinc roof (`shedRoof` in `euZinc`) with an oxblood fascia, a dark board with cream letters, olive pitch stripes, matte floodlight banks (`pitchLine`, not the emissive `signWhite`). Seat colours are the pilot's muted tones. The collision block covers every stand and its back wall.
- Trees come from `style.flora`, so a new style only lists its species. `Buckets.plant` takes a fixed species for a place that needs one, such as willows by a lake.

## Traps already paid for

- Every geometry in a `BatchedMesh` must be indexed. A single non-indexed piece throws inside chunk assembly, the frame is skipped and that chunk never appears. `cached` in `building-kit.ts` and `flora.ts` index what they store, so route new geometry through them.
- Importing `squares.ts` or `landmarks.ts` from `shophouse.spec.ts` pulls in Angular and makes the plain Node spec run exit silently. Keep pure rules in files like `perimeter.ts`.
- `style.key` is an atlas key such as `facade_16`, not a family name, and the painted family is `paint_*`. A check on those names silently matches nothing. This is why the old balcony pilot never ran.
- An unknown color key does not fail. `cityBatch` falls back to concrete without a word. The spec lists the known keys, so run it.
- `chunk-mesh.ts` reads materials with `graphics.mat[info.key]`. Searching for uses of `m['name']` finds nothing even when the material is in use. A material was once deleted as unused this way and the street lamps lost theirs. Trace `cityBatch` before removing one.
- A log placed before a condition does not prove the code after it ran. Only trust a feature once you have seen it on screen.
- The iso camera looks from `CAM_ISO_OFFSET`, so it only ever shows the `+x` and `+z` sides. Half of all buildings face away from it, which means backs and sides have to look finished too. `groundFaces` exists for that.
- The preview lights the scene with the Porto Norte daylight the game uses (`samplePilotDaylight`, fixed `PILOT_SUN_DIR`, ACES at `PILOT_EXPOSURE`) at the named hour (`day` 11, `afternoon` 15.5, `golden` 17.6, `night` 22, or a number), and colors pieces through `cityBatch`, so pilot tones apply. It has no post pass. `EXTRA="&light=legacy"` brings back the old fixed rig, `&fog=on` adds the pilot FogExp2.
- Unit-space repeats (slats, bars, ribs) stretch with the piece's scale. `latticeGeo()` has 11 fixed slats, so on a 20 m machiya front each slat became a 1 m plank that read as random doors and shutters over the windows. Pass the real width (`latticeGeo(width)` keeps a fixed slat pitch) and leave the door clear. Judge from a close street camera too, not only the iso view.
- `houseBody` silently re-rolls a requested `type` the style does not list, per unit seed. Row houses (`buildGeminados`) then got mixed types and hipped units, and two flush hips make an M roof with a valley at the party wall. Pick the row type from `ROW_TYPES` filtered by the style's `houseTypes`; keep hipped types (`hip`, `mansard`, `cross`) out of rows.
- `shopfront` (via `traditionalBody`) and `entrance` open the front face only. Any wall overlay that loops `eachFace` over the ground floor (timber, lattice) must skip the front face (`nv === 1`) or split around the opening, or it runs across the glazing and the door (fixed in `german.ts` fachwerk and `korean.ts` hanok).
- Fachwerk braces in `timberPanel` run from the post down and out to the sill (Λ, the "Mann" figure). A V that rises from the post reads upside down next to a real photo.
- German houses (`house-body.ts`) get no open shutters: the leaves land on the `timberPanel` posts and braces between windows. Any wall overlay that fills the piers between windows rules out open shutters on that face.
- The striped `awningGeo` hangs `AWNING_DROP` times its height scale below the mount. Scaled by its depth it reached about 1.7 m and hit the walking player's head. `awning()` now flattens it so the valance stays at or above `AWNING_CLEAR` (2.3 m), and the shophouse spec checks every style and type. Anything people walk under needs the same clearance.
- `Placer` turns front pieces by 180 degrees on half the lots, so a piece's local x can run along -u (`p.frontSign`). Any panel with an asymmetric column (the house door `skip`) must mirror that column, or the door lands in one bay and the open hole in another.
- `shellFaces` builds no front ground wall: `upperFaces` starts at `GROUND_H` and `groundFaces` covers sides and back only. A recipe without `shopfront`, `vitrine` or `entrance` must add its own front wall box, or the lit core shows around the doors (`logisticsCenter`).
- A canopy or slab goes in the wall band between the door head and the window sill (below `GROUND_H`), never across a window row. Dock doors reach the ground: a thin plate floating at dock height with no platform under it reads as a stray balcony. A raised dock needs a full platform, as `freightDepot` has.
- The core `shopGlass` box ends `WALL_T` (0.3 m) behind the facade. Anything meant to be seen through a shop window (glow plane, furniture) sits in that 0.3 m band, in front of the core; set 0.4 m back it is swallowed and the window shows the reflective core glass. Kit storefront `MI_FakeInterior` planes are dropped for the same reason: their atlas UVs hit the room-pane branch of the glow shader and are discarded by day.
- Place letters on a solid band clear of windows, arches, columns and canopies. With `entrance`, check the band between the canopy and `GROUND_H`; with a structural frieze, follow its face. Use a clear parapet face for rooftop lettering.
- One entrance gets one cover. `entrance` already builds a canopy, so a recipe that adds its own marquee, portico or awning calls `entrance(job, 0)`. `traditionalBody` already builds a `shopfront`: a hall that calls `entrance` passes `shop = false`, or the two ground floors overlap (old `rathaus` and `guildHall`).
- A balcony slab always carries its railing: every `balconyPanel` is paired with `apartmentRailings` of the same `cols`, `rows` and `continuous`, in the same frame and scale. Pass a lower `density` on long slabs (`slabBlock` uses 1) to stay inside the triangle cap. A grille or lattice patch alone on a wall is not a balcony.
- Units of one terrace share one roof color. A roof pick per unit leaves a dark patch in the middle of the row.
- Every flat top gets `roofCap(job, u, v, w, d, y)` (deck, low parapet, coping): setback tiers, penthouses, fly towers, crowns. A tier closed with one thin slab is the maquette look again. Small service rooms that cannot afford it keep plinth, flashing cap and door.
- Z-fighting comes from two colors sharing one plane, and it hides in round numbers. Known cases: a trim plate the exact size of the body (use `band` with a small reach), a pier or pilaster whose side lands on the building edge, a sign plate with the same thickness as the string course behind it, a door set 2 cm off a wall, roof pads at the flashing height, and a coping that shares height with the parapet face under it. Run `zfight.ts` (see Checks) after any facade change.
- The game camera is orthographic (iso, near -100 or -1200, far 2000, 24-bit depth), so depth is linear and resolves about 0.2 mm: a flicker on a building is never camera precision, it is two faces in the same plane. Same material counts too: wall shaders map by UV, so two wall pieces overlapping in one plane show two textures fighting. Every flat layer stack keeps 1.5 cm steps: `Lot.paint` raises a paint 1.5 cm over any overlapping paint of another key (same key shares its level), park ground pieces use `deck(n)` in `landmarks.ts`, road decals use `DRAIN_Y`/`POOL_Y` in `street-kit.ts`. Never place a new floor piece at a hand-picked 4 or 5 mm offset.
- A trim that projects only where it may (`band`, copings, corner posts) stops 2 cm short, inside the wall, on every other side. Flush with the wall face it z-fights; past the party line it overlaps the neighbor's identical trim.
- Walls that meet at a corner overlap in a `WALL_T` column. Without `openCorners`, each `wallPanel` keeps its end caps, and a cap lands exactly on the neighbour panel's outer face. `face()` and the party-wall boxes in `facade-core.ts` and `house-body.ts` shorten each wall by `CORNER_SEAM` (4 mm) per end so the cap sits inside the neighbour. A new full-width front piece (arcade, ledge, ground band) does the same: `p.w - 2 * CORNER_SEAM`, or it fights the side wall at both ends. A flat top at the exact height of the side wall top (`GROUND_H`) also fights; drop it by `CORNER_SEAM`.
- A machiya kōshi is a lattice fitted to each ground-floor window opening, a little proud of the wall (degōshi). Run as one fence from door to corner, it reads as a hoarding in front of the house.
- A cut (45°) street corner belongs to the whole mass, as in the pilot `marketBuilding`: upper walls get a diagonal face, and the string course, roof deck, parapet and coping follow the same chamfered footprint. Cutting only the shopfront leaves the upper box overhanging the corner door. `market-corner.ts` builds the chamfered prism and ring geometry (local x mirrored by `side * p.frontSign`) and reserves the cut square on the roof. In the preview, `row` items take a fourth field for the corner side (`cornerRestaurant:14:1:1`).
- Shutters are louvred leaves (stiles plus slanted slats in `shutterPanel`), not flat plates.
- A railing or lattice placed flat on the wall reads as a sticker over the windows. A recessed balcony needs its slab: reuse `balconyPanel` with `apartmentRailings` behind `recessedCore` instead of a bare `latticeGeo` band.
- Street city: a block face bounded only by roundabout edges is the island inside the ring. It must stay a park (grass, at most trees or a monument), never lots. `buildStreetParcels` skips lots on such faces. The 3×3 region merge produces islands large enough to take a building, and the owner flagged it with a real reference photo.

## Wall materials

Walls carry a material drawn in the shader, in world coordinates, so a brick has the same size on every building however a panel is stretched. To give a wall color a material, add its key to `BRICK_WALLS` or `PLASTER_WALLS` in `wall-surface.ts`; there are no other wall materials. The material travels in the alpha of the per-instance color, so it costs no draw call and no texture memory.

- Check masonry at street distance against the reference images. Brick has staggered courses and fine mortar joints. Plaster has low-contrast mineral grain. Both should resolve into a continuous surface from above.
- Wall colors are retoned once in `facade-lookup.ts` (`pilotTones`): brick keys take a pilot brick theme; plaster walls, trims and flat roof decks are pulled 80% toward the pilot plaster mains, cornice tones and gravel roof (`PILOT_PLASTERS`, `PILOT_TRIMS`, `PILOT_ROOF`). Palette entries stay as the style's intent; do not hand-tune them to compensate.
- Window glass has no daytime glow. At night, room panes (uv.y = 2 from `panePanel`) light by the pilot room schedule (`pilotRooms`) in `pilotWindowGlow`; anything else on `windowGlow` is a shop interior and brightens with occupancy.
- Judge every material at the game's camera, on a wall of that material, at day, afternoon and night.
- The pattern only applies to walls. Trims, frames, cornices and small pieces stay plain, and relief stays real geometry. The spec keeps trims out of `WALL_SURFACES`.
- No block quoins on corners. They were tried and rejected: they collide with windows, shutters and arches. Corners keep the plain post.
- Pitched roofs are retoned there too: `ROOF_TILE` keys pull toward the pilot terracotta (`PILOT_TILES`), and teal, green, copper and dark shingle roofs (`DARK_ROOFS`) toward the pilot grey. The pilot has no green or teal roofs; a new roof colour key goes into one of those two groups. `domeCopper` stays as the landmark dome colour.
- Awnings are plain pilot canvas, one colour per awning (`shopAwningRed`, `shopAwningTeal`, `shopAwningTan`), never stripes.
- Shop windows follow the pilot storefront: dark frames (`shopFrame`), a warm interior (`windowGlow`, amber by day, lit at night) and furniture behind the glass, never a pale flat pane. About two in three shops get an awning.
- The sign and the window agree. One roll per shop (`shopWord`) gives the word of the fascia, the parapet plate and the blade sign, and `shopInterior` picks the furniture from it (`SHOP_INTERIORS`: books for LIVROS, tables for CAFE/BAR/PIZZA/LANCHES, a counter for PADARIA, plants for FLORES, shelves of goods for MERCADO/FARMA). A building with one identity passes its fixed word (`signIndex('HOTEL')`, MERCADO on the supermarket, LIVROS on the library). An `entrance` is a lobby (desk and plant) and its sign comes from `lobbyWord`. Only OFICINA gets a rolling shutter. A new sign word that names a shop goes into `SHOP_WORDS` and `SHOP_INTERIORS` together.
- Roof decks shade flat faces only (membrane, gravel, pavers, standing seams; keys `6` to `9`). A style may still pick `roofDecks`, but `pilotTones` pulls every deck 80% toward the pilot gravel (`PILOT_ROOF`), so regional coatings are a hint, not a colour block.
- Shader names are compiled by the driver, so a type check proves nothing. `flat` is a reserved word in GLSL and turned the whole `solid` batch black. Render after every shader change.
- Set `wallSurface` to `0` in `localStorage` to compare without materials. In the preview, pass `0` as the eighth argument of `shot.cjs`.

## Map composition

The player reads the city from one fixed camera, and that drives where things go.

- **Filling a lot.** A building lot has one setback per street. `Lot.frontOf` gives only the sidewalk on a street toward the camera, and only what keeps the road visible on a street behind the building. Do not bring back one uniform setback: that left 61% of lot area as bare pavement.
- **Fronts face the camera.** On a corner lot the shopfront goes to the street the camera can see.
- **Low lots are the open lots.** The lots with `cap` 5 sit between the camera and the road, and the player only sees their backs. Parks, gardens, gas stations and car lots belong there, with odds per zone in `LOW_LOT_USES`.
- **Green hearts.** A chunk with no road is the middle of a big block and shows only roofs. `heartAt` turns some of them into a lake, a grove or a meadow, some only partly (`pocketUses`), and leaves the rest dense. Never green every big block.
- **Parks are shortcuts.** Open lots have no hedge, and trees stay off the cross paths, so a car can cut through. A street lot next to a heart can open as a garden so the heart is reachable.
- **Zones.** `zoneAt` derives the zone from the same district hashes that `programAt` and the house district use. Keep `programAt` as it is, other systems read it.

## Adding a building or house type

1. Read the reference and write down what makes it recognizable: massing, roof line, window rhythm, ground floor. Show this in a few lines. It is a report, not a question.
2. Add the type to `BuildingType` in `styles/style.ts`, to `SIZES` and `FLOORS` in `shophouse.ts`, to the recipes of a style or to `ZONE_RECIPES`, and to at least one style mix. For a house, add it to `HouseType`, `HOUSE_TYPES` and the switch in `houseBody`.
3. Write the recipe with existing kit pieces first. Add a new kit piece only when the shape is part of the identity.
4. Add it to `CATALOG` in `tools/city-preview/preview.ts` and to `TYPES` in the spec.
5. Run the checks below.

## Adding a whole style

Read `references/style-notes.md` for starting points on each regional style.

A style is a complete vocabulary, not a recolor. Cover all of these, and treat a style that only changes colors as unfinished:

- **Palette:** wall, trim and roof sets drawn from the place; `pilotTones` brings them into the pilot range, so pick by intent (brick or plaster, warm or cool), not by exact hex.
- **Windows:** proportion, frames, shutters, and arches when the style has them. Arched windows need a new panel, because `wallPanel` only cuts rectangles.
- **Roofs:** the line seen from the iso camera is the strongest cue a style has.
- **Ground floor:** shopfronts, arcades, stoops, entrances.
- **Facade relief:** cornices, string courses, pilasters, balconies, bay windows.
- **Rooftops:** `roofDecks` and `roofLife` with what is typical of the place.
- **Wall materials:** every wall in the palette is listed in `BRICK_WALLS` or `PLASTER_WALLS`, and the spec enforces it.
- **Street rhythm:** width of a building, attached or detached, height range.
- **Signs:** `glyphRow` draws strokes that read as Asian characters. A Latin-alphabet style needs its own invented lettering.
- **Placement:** which districts use it, and how styles meet at their edges.

The seam exists: `BuildingStyle` in `styles/style.ts` holds the walls, window choices, roofs, plates, sign lettering, a mix for every zone, fallback types, recipes and house looks. To add a style, write one file in `styles/` and add it to `STYLES` in `zones.ts`. `styleAt` picks the style per region, and neighboring regions never repeat a style as long as there are at least three. A type a style does not override uses the shared recipe, so a new style starts useful and grows.

Put each new style in its own file. Shared shapes go to `building-kit.ts`, and anything a style reuses from another style moves there too.

## Checks

Render first, because it takes seconds and the game takes minutes. Arguments are the times, seed, mode (`street`, `types` or `houses`) and zoom.

```bash
node tools/city-preview/shot.cjs afternoon,night 4 types 44
```

To see a style or the zone buildings, use `catalog` with the style and the set. The set is `zones` or a style name.

```bash
node tools/city-preview/shot.cjs afternoon 4 catalog 42 european european
```

To judge facades from the street side, use `row`: the listed `type:width:floors` items stand side by side and `cam` lowers the camera. This view is where signs over windows and stray slabs show up, so check every touched type in it.

```bash
SIZE=1600,760 EXTRA="&items=bank:18:3,library:22:2,theater:24:3&w=1600&h=760&cam=40,30,90" node tools/city-preview/shot.cjs afternoon 4 row 22 american
```

Images land in `tools/city-preview/out/`. Open them and compare side by side with the reference. Then look again as a critic: does it read as that place from the iso camera?

Run the focused geometry and facade specs. Include the relevant recipe suites when changing placement.

```bash
node tools/city-preview/spec.cjs building-kit rooftop shophouse cultural-buildings storefront-pilot street-architecture
```

Run the street audit below with `GROUND=1 CHUNKS=10000` and multiple explicit seeds. Check the chunk count against the generated map. This mode compares ground batches in world coordinates across chunk boundaries, including same-material faces. Review the material filter when adding a new ground finish. For regional roads, check both directions, junctions, bends, tile boundaries and changes in lane count separately. Inspect surface normals and depth across the intersection to distinguish an inclined crossing from a flat duplicate.

- Match intermediate vertices on shared slanted edges before conversion to Float32. Use `surface-seams.ts` during chunk generation, preserve the source elevation, winding, UVs and covered area, and compare collision fixtures independently. Keep paint and vertical faces out of the terrain split.
- After the geometry scan, compare consecutive driving frames at the same seed, hour, quality, resolution and camera angle. Track the same world strip to distinguish changing pixel coverage from depth conflicts. Low quality exposes thin diagonal lines because it skips SMAA. Inspect the road, curb and grass independently of traffic, HUD and shadows.
- For narrow markings use the opaque cross-section in `pilot-art.ts` (`stripeTexture`). The extra width holds the edge transition to asphalt. Derive UVs from the original strip before chunk and slope clipping. Keep the same convention on bridges. Check for halos and gaps in double lines and rerun the ground audit. Preserve the white bars and arrows. This avoids a full-screen pass, but covers more fragments on the painted strips.
- Repeat fast drives in both directions at daylight and after dark. Record actual canvas dimensions, speed, lane and camera scale. After a teleport, wait for the local chunk queue and owner dependencies before comparing paint. Run a separate cold approach to check streaming. A rectangular area of sky with traffic still visible points to missing ground, which a depth offset cannot repair.
- Test continuous streaming from the normal Organic City spawn with throttle and nitro. Leave the queue live. Do not move the player, assign velocity, manually drain the queue or prebuild the route. Record actual speed at cell crossings. If a collision ends the run, repeat with traffic and police disabled and label the isolated run. Select roads by world coordinates because lane indices can change as tiles stream.
- In `game-loop.service.ts`, physics can advance several steps per rendered frame while `city.update` runs once. In `city/streaming.ts`, preparation and assembly use separate frames. Track distance per frame, the current cell and visible cells ahead and to either side using `Math.round` with `CONFIG.CHUNK`. Check source membership, residency, group visibility and owner dependencies. Capture the same frames in WebGL. Count `CityService.holdsAt` separately because a missing cell ahead can be visible before the car reaches it. A nonempty build queue alone does not establish a visible gap.
- On the default Organic City riverside avenue heading west, a continuous night run at low quality crossed cell boundaries at highway speed with pending builds and visible pavement throughout. No streaming hold occurred. The daytime traffic run ended its acceleration in a collision. Keep the missing ground seen after a distant teleport as a separate reproduction case. Retest other routes and speeds before generalizing.
- Keep speed stress tests separate from normal driving. Label any injected starting velocity, disabled traffic, direct position change or software rendering. Use actual speed at each crossing. Compare a normal spawn with a jump followed by immediate departure and a fully settled approach. Save frames before and after a gap. An unavailable cell in the camera footprint needs visual confirmation. A clear path under the vehicle does not rule out missing pavement ahead.
- Distinguish a developer menu teleport from a diagnostic position change. Check the return value of `GameLoopService.devTeleport`. It accepts open land or a covered road. Direct placement on an urban street bypasses that check and the spawn wait in `awaitStreetSpawn`. For open land, inspect `OpenGround` and place coverage instead of requiring city chunks.
- In Organic City, log tile activation in `street-stream-world.ts`, source cell listing in `organic-street-chunks.ts`, then chunk mounting and visibility in `streaming.ts`. An active destination tile alone does not guarantee pavement. `ready` checks nearby tiles within the overhang margin before listing the cell. Preparation and assembly can still be pending after listing. Missing owner counts alone cannot establish whether the road is visible.
- On the default seed, rapid departure from normal spawn with an injected starting speed exposed missing pavement ahead on the westbound riverside avenue. The road reached the next cell a few frames later while the ground under the car stayed visible. The industrial road north of the river also showed gaps after direct placement. The night drive in the west kept the lane visible. Both urban jumps initially showed the sky with the destination tile active, then the source cell appeared, then the mesh. The open-land distance shortcuts showed grass immediately. Treat these as route-specific observations in software WebGL, not a universal speed threshold or GPU benchmark.
- At low resolution a single yellow center line can flicker even when a double line looks stable. In `graphics/pilot-art.ts`, widen the filtered transition and reduce peak linear intensity together. Keep the full width below the center spacing of the double line in both `organic-street-paint.ts` and `street-overpass.ts`. Compare column sums across the marking away from headlights. Verify non-paint geometry, seats and solids separately before refreshing a city snapshot.
- Check traffic at wheel level against dark asphalt. Use the shared soft footprint from `graphics/vehicle-contact.ts` on the existing vehicle plane. Keep texture coordinates and plane dimensions in sync, leave the outer edge transparent and retain depth testing without depth writes. A radial light sprite fades too early at the tires. Keep `graphics/shadow-cache.ts` responsible for hiding the contact when the active vehicle uses a dynamic proxy. Check transfers between cars and quality levels.
- Triangulate concave median caps through the reflex corner. Check both ends of stripe spans against the full edge marking width. Join arrowheads and shafts at a single edge.
- In town junctions keep gap fillers below the approaches, away from quantized road heights. Clip folded flat asphalt only at matching elevation, preserving slopes, rails and collision geometry. Reuse the existing batch and keep detection out of the frame loop.

Audit vegetation separately with `tools/city-preview/zfight-flora.ts`. It covers cached plants, tree and shrub variations, a town forest sample and a mountain bend. Repeat the street scan below with `FLORA=1` for vegetation and ground, then with `FLORA=1 FAR=1` for distant crowns. The street check compares triangles within each streamed chunk. Check boundary placements independently when a reported issue spans chunks.

```bash
node_modules/.bin/esbuild tools/city-preview/zfight-flora.ts --bundle --platform=node --log-level=error '--define:import.meta.url="file:///stub/"' --outfile=tools/city-preview/out/zfight-flora.cjs
node tools/city-preview/out/zfight-flora.cjs
```

Use `tools/city-preview/zfight-catalog.ts` for the near and distant models. Cover regional mixes, custom recipes, standalone landmarks, corner variants and house styles. Include programs absent from random mixes explicitly. The scan flags exposed pairs between distinct material keys within one millimeter. It samples visibility and cannot certify every camera path. Confirm the issue in motion and compare collision data before updating a geometry fingerprint.

```bash
node_modules/.bin/esbuild tools/city-preview/zfight-catalog.ts --bundle --platform=node --log-level=error '--define:import.meta.url="file:///stub/"' --outfile=tools/city-preview/out/zfight-catalog.cjs
node tools/city-preview/out/zfight-catalog.cjs
FAR=1 node tools/city-preview/out/zfight-catalog.cjs
```

Check exposed overlaps across building types and styles. Use `TYPE=palazzo` to narrow the scan and `DETAIL=1` for sample points. A gap threshold of 0.001 includes pairs within one millimeter. Inspect near misses at the intended zoom. Hidden pairs inside a closed volume may be harmless.

```bash
node_modules/.bin/esbuild tools/city-preview/zfight.ts --bundle --platform=node --format=cjs --log-level=error '--define:import.meta.url="file:///stub/"' --outfile=tools/city-preview/out/zfight.cjs && MAX_GAP=0.001 node tools/city-preview/out/zfight.cjs
```

Repeat on streamed Organic City chunks. `SAME=1` includes same-material overlaps. Keep `SEED` and `CHUNKS` consistent between runs. Compare unrelated findings against the baseline.

```bash
node_modules/.bin/esbuild tools/city-preview/zfight-street.ts --bundle --platform=node --format=cjs --log-level=error '--define:import.meta.url="file:///stub/"' --outfile=tools/city-preview/out/zfight-street.cjs && SAME=1 node tools/city-preview/out/zfight-street.cjs
```

Then run the project checks:

```bash
npm run verify
```

```bash
npm test -- --watch=false
```

Measure the city with the dev server running. Check `instâncias por chunk`, overlaps and house lot failures in the output. Set `CITY_URL` if the game is not on port 4200.

```bash
node tools/perf/city.cjs 8 6 my-style
```

Finally look at it in the real game, with the camera the player uses. Add `?perf` to the URL for the triangle and draw call overlay. The first click on `INICIAR JOGO` may only start the loading, so wait for the city and click again. To reach other districts, send `keydown` and `keyup` events with `KeyW` and `KeyD` to `window`.

Say plainly what was seen and what was not, by hour and by type. A type that was only rendered in the preview has not been checked in the game.

## Report

End with what was added, what was left out of the style and why, the worst chunk from the city probe, which types and hours were seen in the game, and the commit command for the user. Files with unrelated changes need `git add -p`, so say which ones.
