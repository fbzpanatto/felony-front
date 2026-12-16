---
name: urbanismo
description: Design and verify playable streets, intersections, bus and truck clearance, lots, sidewalks, street furniture, parks and landscaping in a driving game. Use for urbanismo, loteamento, trechos confusos, largura de faixa, muretas, mobiliário na grama or empty neighborhoods. Excludes standalone asset modeling and vehicle tuning.
---

# Urban design for a driving game

Read this file directly from any agent or editor. No agent API, chat history or specific runtime is required. For Felony Grid, read [Campos implementation and checks](references/campos.md) for the lane minimum, sources and regression cases. Resolve the link relative to this file. Elsewhere use the target game's road profiles, vehicle physics and scene tools.

## Locate the problem

- Match the screenshot to the compass, minimap, heading, neighboring junctions, elevation and landmarks. Confirm with a render at the same heading. Record a stable node, road or world position. Treat red outlines as evidence of a concern. Verify the route before interpreting a sketch as a new centerline.
- Inspect both approaches, surrounding blocks and adjacent streamed sectors. Check whether the same placement or geometry rule fails elsewhere. Distinguish local defects from shared generator defects.
- When asked to verify, measure first. Keep a passing layout unless a separate change was requested. State uncertainty about location, coverage or active map.

## Make each street useful

- Trace the drive both ways. Identify homes, shops, services, landmarks and escape routes that depend on each leg. A loop can function as a dead end even when every node has multiple neighbors.
- Remove detours that serve no purpose. Connect facing ends where slope, clearance, property boundaries and protected features allow. Compare reachability before and after, including one-way traffic, GPS, minimap, pursuits and service entrances.
- Make the next decision visible at driving speed. Consolidate duplicate entrances, avoid sliver islands and allow long vehicles to finish one turn before the next. Open acute crossings, smooth reverse curves and use tangent transitions into hairpins. Preserve useful exits and distinctive mountain bends.
- Keep pavement, center and edge markings, traffic paths, wheel support and physical boundaries aligned to the revised geometry. Check inner and outer offsets for folds, clipped paint and lines cutting across curves.

## Prove vehicles fit

1. Derive the minimum from the governing profile. Measure the rendered lane through entry, apex, exit and tile seams. Include points between mesh samples. Report minimum distances to paint and collision separately. Exclude shoulders, gutters and sidewalks from lane width.
2. Check both directions with the longest and widest relevant vehicles. For bicycle steering, divide wheelbase by the tangent of maximum steering angle to estimate minimum low-speed radius. Account for speed-dependent steering during playtests.
3. Sweep the full body along a feasible path. Include corners, overhangs, rear off-tracking, opposing traffic and barriers. Verify the assigned side through gaps in paint. A center point or nominal width alone cannot prove clearance.
4. If width passes but steering fails, improve the approach, bend radius or local widening. Preserve vehicle dimensions and steering limits. Add a regression at the actual site and verify which routes the general suite visits.

## Keep surfaces and boundaries consistent

- Probe wheel heights, pitch and roll at several offsets and speeds. Blend shared pavement at grade. Keep vertically separated decks independent. Look for hidden curbs and drops where overlapping surfaces end.
- Match visible gutter depth and slope to tire support, gravity and grip. Keep tires grounded on flat asphalt. Avoid artificial lift or automatic steering into gutters.
- Trace barriers through corners, guardrail transitions and seams. Match visible ends to collision in position and height. Preserve intentional crossings and driveways. Test cars, pedestrians and pursuing officers separately. Where vaulting exists, require a reachable barrier and clear landing. Check hand contact before lateral movement and a continuous descent.

## Give each block a purpose

- Diagnose empty areas by road class, rejected placements and visibility at driving height. Protect landmarks, entrances, woodland, water and steep slopes. Favor shops, services and apartments on accessible corridors, varied homes on local streets and public space near destinations.
- Reuse installed models and placement pipelines. Try compact variants of the same use first. Inspect what survives slope, foundation, collision and visibility filters. Face entrances toward accessible sidewalks. Check every footprint corner on rendered terrain across tile boundaries.
- Connect squares, playgrounds and lookouts to pedestrian routes. Keep sight lines clear and leave room through gates and past kiosks. Shade seating, orient viewing equipment toward a view and face service counters toward customers.
- Pave full contact footprints for shelters, newsstands, market stalls, carts, bins, pumps and public services. Connect pads to paths. Check gate posts, maps, fountains, drinking stations, pergolas and tables beneath them. Preserve intentional lawn or play surfacing under standalone picnic tables and slides.
- Audit every instance of the affected class. Sample rotated interiors, edges and corners. Check canopy clearance separately. Extend paving only for accepted placements on the occupied side. Preserve opposite lawns, door access and gaps in hedges.

## Verify and hand off

Compare the same route, camera, lighting, traffic and warm-up before and after. Include dense and peripheral blocks, tile reloads and alternate cameras. Check stable vegetation, traffic spawning, shadows on moving vehicles, frame time and draw calls. Reuse batches and cached resources.

Report location, change or reason for keeping the layout, measured minima, vehicles, directions and limitations. Distinguish static measurements, simulated trajectories, live traffic and manual driving. Keep reusable regression checks in the project and temporary captures out of the skill.
