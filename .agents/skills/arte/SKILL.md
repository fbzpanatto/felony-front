---
name: arte
description: >-
  Apply Felony Grid's Anime art direction when creating, importing, revising or reviewing anything players see.
  Use for ARTE, visual briefs, places, scenery, vegetation, skies, lighting, reflections, assets, effects and UI.
  Skip changes with no visual impact.
---

# ARTE

Make every new frame feel like the same illustrated driving game. Give each place its own skyline, plants, architecture and landmarks. Tie them together with clear silhouettes, painted light and shadow, selective dark ink and atmospheric depth.

## Start with the game

- Identify the map, mode, camera and hour. Find the closest shipped scene or asset and trace its active rendering path. Use approved references for identity, proportions and local details. Use the game for the finish.
- For a new place, choose the defining landform, vegetation, built forms and focal landmark before placing props. Use the place pack, elevation, land cover and local references. If a species or style is uncertain, use a supported local silhouette and flag the assumption.
- Keep the relevant specialist skill in charge of geography, clearance, construction and asset preparation. Carry the same art direction into briefs, generation prompts, implementation and review. Keep nonvisual work out of scope.

## Compose for motion

- Frame the next bend or destination with nearby trees, walls and roofs. Leave openings for sight lines. Separate the playable road, the middle distance and the skyline by value. Keep traffic, pedestrians, signs and exits legible against each layer.
- Group detail into broad shapes. Show form through a readable shadow mass, a lit plane and selective highlights. Reserve the strongest local contrast for gameplay cues and landmarks. Reduce texture frequency, saturation and ink strength with distance.
- Follow [AnimeOutput](../../../src/app/services/graphics/anime-output.ts) for softened cel bands, deep navy contours at depth breaks, lighter internal strokes and protected lamp highlights. Avoid a uniform black stroke, photographic surface noise and a second full-screen cartoon filter.

## Paint the landscape

### Trees and ground cover

Choose species by region, altitude, moisture, exposure and land use. Change the mix across valleys, slopes, clearings and planted streets. Use stable variation in height, spacing, age, lean and hue. Let groups share a canopy rhythm with occasional gaps for sky and distant scenery.

| Setting | Reference in the game |
| --- | --- |
| Campos do Jordão and the SP-123 climb | Follow [mountainTrees](../../../src/app/services/places/campos-town/mountain-forest.ts) for the shift from broadleaf stands to pines and high, umbrella-shaped araucarias. |
| Haruna ("Akina") | Follow `harunaForest` in [place-forest](../../../src/app/services/places/campos-town/place-forest.ts): cedar blocks, golden larch and layered maples in November colors over leaf litter and black soil. |
| Serra do Rio do Rastro | Follow `rastroForest` in the same file: closed Atlantic forest with palms and purple tibouchina on dark basalt. Keep araucaria on the plateau rim. |
| Fafe and Minho | Follow `rallyTrees` in the same file for maritime pine and broadleaf. Keep the araucaria silhouette specific to its region. |
| Urban streets and parks | Select from [city flora](../../../src/app/services/city/flora.ts) and [park planting](../../../src/app/services/city/park-flora.ts). Use flowering ipê or jacaranda as local accents where appropriate. Keep intersections clear. |
| Race circuits | Follow [Interlagos](../../../src/app/services/challenges/circuit/circuit-trees.ts) for surveyed tree positions, track clearance and a continuous distant canopy. |

- Draw a recognizable tree in silhouette first. Taper the trunk, show the main branching pattern and anchor overlapping leaf clusters to boughs. Break the crown edge with uneven tufts and pockets of sky. Avoid identical spheres, cones and visible card edges.
- Give foliage a cool deep interior, mid-green masses and yellow-green sunlit tips. Vary by species and season. Ground the trunk with contact shade. Group grass, shrubs, flowers and bare soil along habitat edges. Keep leaf detail stable as the camera moves.
- Study [tree models](../../../src/app/services/places/campos-town/anime-trees.ts), [forest paint](../../../src/app/services/places/campos-town/anime-forest.ts) and [vegetation lighting](../../../src/app/services/graphics/vegetation-light.ts). Match the near silhouette, color and footing in the [distant atlas](../../../src/app/services/places/campos-town/anime-tree-atlas.ts). Preserve clearings at every detail level.

### Give each mountain its own identity

- Shared materials repeat one place everywhere. Before painting a second mountain, list what it inherits: tree rule, ground cover, meadow and rock paint, skyline, haze, hour, rails, pavement and signs. All of these made the three drift tracks look like Campos.
- Put a place's pigments in [serra-place](../../../src/app/services/graphics/serra-place.ts) and its planting in [road-places](../../../src/app/services/places/real-road/road-places.ts). `dressPlace` swaps shared uniforms when the stage enters or leaves the scene. Campos has weight 0, so its approved paint keeps the original math. Avoid a second set of materials.
- Choose one skyline, one ground color and one roadside object that nobody could confuse. Haruna has the hazy Kanto plain with city lights, autumn hills and orange mirrors. Rastro has a sea of cloud, emerald slopes and green lampposts over pale concrete.
- `serraRidges` paints the Campos skyline in the sky and hides the surveyed horizon behind it. Give a new place its own `SerraFog` horizon value and raise `chaseFar`, or the third-person view cuts the relief at 220 m.
- Build distant forest from the trees that stand by the road. [canopy-map](../../../src/app/services/places/campos-town/canopy-map.ts) prints the tree atlas into one closed canopy, and [place-relief](../../../src/app/services/places/campos-town/place-relief.ts) hangs it upright on the slopes and lights each crown. [canopy-trees](../../../src/app/services/challenges/mountain/canopy-trees.ts) plants real cards on top of it, so ridges end in crowns. The owner rejected procedural dots and ovals as ugly and artificial. Projected from above, they also stretch into scales on a slope.
- Give a place its leaves in [leaf-blades](../../../src/app/services/challenges/mountain/leaf-blades.ts), with pigments from that place's trees. [drifting-leaves](../../../src/app/services/challenges/mountain/drifting-leaves.ts) holds those in the air and [road-leaves](../../../src/app/services/challenges/mountain/road-leaves.ts) those a car lifts. Keep the ones in the air rare: the owner found a constant fall too much and prefers the ground. Traffic sweeps the lanes, so heap fallen leaves by the rails and leave only strays on the asphalt. [leaf-litter](../../../src/app/services/places/real-road/leaf-litter.ts) paints the same heaps on the shoulder to any distance, so the loose leaves grow out of paint instead of popping up. Draw them without depth, or the ink pass turns each small leaf black. Let fallen leaves receive the sun shadow and the headlights, or they glow in the shade and go black at night. Size the wake by the width the car sweeps along its travel, so a slide throws more than a straight pass. Hide any leaf under the body, or it shows in the cabin. Paint the outline, veins, rim and dry spots in the fragment shader with edges one pixel wide, and fade them to the plain pigment on small leaves, or they flicker. Build a maple from separate pointed lobes: one rounded formula for all five reads as a flower.
- Drape light pools on the road surface. A flat quad cuts off in a straight line on a graded road.
- Depth needs a hidden handoff. [far-view](../../../src/app/services/challenges/mountain/far-view.ts) turns the detailed ground into the far relief paint and grows printed trees in before the detail ends. Widen the detailed ring only together with that blend.
- `cast` is reserved in GLSL. A failed program removes the whole surface without stopping the game, so read the console after every shader edit.

### Sky, clouds and distance

- Build from a pale horizon through cyan into deeper blue. Group cumulus into uneven banks with clear sky between them. Shape cool blue undersides, stepped faces and warm ivory sunlit rims. At low sun, shift lit edges toward peach and shaded masses toward violet. Let the clouds recede at night.
- Follow [cloud shapes](../../../src/app/services/graphics/campos-clouds.ts) and [sky paint](../../../src/app/services/graphics/campos-scenery.ts) for seamless movement and sun-facing relief. Preserve a readable sun or moon. Match the fog to the horizon. Layer distant forms with progressively cooler, softer contrast and natural parallax.
- Use [SerraSky](../../../src/app/services/graphics/serra-sky.ts) and [Campos coverage](../../../src/app/services/graphics/campos-anime.ts) to distinguish sky coverage from town shading. Blend at region edges. Keep the actual local horizon and biome when borrowing a painting technique.

## Light and reflections

- Follow [DriveSky](../../../src/app/services/graphics/drive-sky.ts) and [sceneInk](../../../src/app/services/graphics/anime-light.ts). Use warm direct light, cool sky fill and colored shadows with visible detail. Deepen blue shadows at night. Let headlights, windows and street lamps create distinct pools of light. Preserve dark areas between sources.
- Share [cloud projection and visibility](../../../src/app/services/graphics/anime-reflection.ts) across sky, paint, glazing and water. Match the time, source direction, cover and occlusion. Interrupt reflections where terrain, buildings or canopy block the sky.
- Shape [bodywork and glass](../../../src/app/services/graphics/anime-coat.ts) with narrow horizon bands and restrained glints. Keep paint color and graphics readable. Break [water reflections](../../../src/app/services/graphics/water-surface.ts) into ripples, shoreline colors and short light streaks. Keep dry pavement, plaster and bark matte.
- In the hood view, the paint fills the bottom of the screen. Reflections tied only to the sky sit still on a straight and slide sideways in a turn, which misleads the driver. Anchor soft shapes to the world (`overheadInk`) so they stream back along the travel direction, and weaken them on dark paint.

### Choose how a surface reflects

A reflection has to convince, not be correct. Before picking a technique, list what must appear in it: the player, something off screen, something that moves. A missing player in a mirror is noticed at once; on a door handle nobody sees it.

A material only says that it reflects, never what. The game has no environment map, so `envMapIntensity` does nothing and high `metalness` with low `roughness` goes dark. The [GLB bench](../../../tools/glb-bench/bench.ts) does have one, so metal that shines there can die in the game: judge it with `env=0`. Give the shader something to show, or lower the metalness.

| Surface | Technique | Limit |
|---|---|---|
| Paint, glazing, water, trim | Sky, clouds and nearby lamps computed in the shader ([anime-reflection](../../../src/app/services/graphics/anime-reflection.ts), [reflected-lights](../../../src/app/services/graphics/reflected-lights.ts)). The default: it follows the clock and draws nothing twice | Shows light, never the shape of a car, building or player |
| Flat mirror the player reads | Second camera ([rear-view](../../../src/app/services/graphics/rear-view.ts), rules in [interior-carro](../interior-carro/SKILL.md#mirrors)) | Each mirror submits the scene again: five mirrors, six scenes. Draw only glass on screen, small, one per frame |
| Polished floor or mirror in a small closed room | Mirrored copy of the room and of whatever moves in it, seen through the surface as a window. Not used in the game yet | Needs empty space behind the surface, doubles that room, and every moving part needs its twin |
| Wet ground | Screen-space reflection over the shader sky. `SSRPass` is wired in the [post-processing service](../../../src/app/services/post-processing.service.ts) but switched off, and the game has no rain | Repeats only what is already on screen: it never shows the player's face, and it breaks at screen edges and behind objects. Always needs a fallback |
| Trailer or baked texture | Ray or path tracing, offline in Blender | WebGL cannot reach the ray tracing hardware, so never plan it for gameplay |

## Carry the look across the game

- **Streets and buildings.** Use local rooflines, real recesses, projecting trim and readable signs. Keep wear subordinate to lane markings. Compare [pavement](../../../src/app/services/places/real-road/pavement-finish.ts), [village surfaces](../../../src/app/services/places/campos-town/anime-village.ts) and [interior light](../../../src/app/services/interiors/room-light.ts) as applicable.
- **Vehicles and props.** Preserve approved proportions and material separation. Keep production views and albedo free of baked outlines, directional shadows and sky reflections. Judge the finished asset under the game's lighting.
- **Characters and effects.** Follow [character shading](../../../src/app/services/graphics/anime-character.ts) and [player artwork](../../../src/app/services/game/anime-player/paint.ts) for expressive silhouettes, face detail and grouped folds. Anchor [particles](../../../src/app/services/graphics/particle-fx.ts) to their source. Keep smoke, dust and sparks readable without hiding the route.
- **HUD, menus and illustrations.** Reuse the [menu](../../../src/app/styles/_menu-ui.scss) and [HUD](../../../src/app/styles/_hud-ui.scss) typography, dark panels, accent colors and state hierarchy. Apply the scene palette and ink to illustrations. Keep labels and instruments crisp over bright and dark scenery.

## Verify the result

- For rendering changes, follow [project constraints](../../../AGENTS.md) and the [post-processing service](../../../src/app/services/post-processing.service.ts). Preserve HDR alpha tags, shared depth, cached resources and the Natural, Pixel and disabled paths. Keep local changes scoped to the affected scene.
- Compare the changed view with the reference using the same camera, hour and quality. Confirm Anime is active. For world changes, drive the affected route at gameplay speed by day and night. Check low sun for lighting work, and both sides of streaming or detail transitions for landscape work.
- Look for duplicated ink, floating trees, flicker, sudden palette changes, mismatched reflections and obscured cues. For UI, test the affected states against gameplay. Run relevant checks and report what was visually confirmed and any unverified views. A build alone cannot establish visual consistency.
