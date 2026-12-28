---
name: interior-carro
description: >-
  Build, revise or review a car interior for the driver view (key 5) in Felony Grid, with every lesson from the Bavarian pilot. Covers measuring the body, choosing the car's story, hand-painted surfaces, instruments, mirrors that reflect the real world, glass that flares with the real sun, moon and lamps, cracked glass, light inside the cabin, draw order and frame cost. Use whenever the user mentions "interior", "câmera de dentro do carro", "tecla 5", "painel do carro", "cabine", "cockpit", "volante", "retrovisor" or "para-brisa", wants another car to get its own interior, or says an interior looks generic, dark, cluttered or blocks the road. For the outside of the car use car-rig, and for a new GLB body use instalar-glb.
---

# Interior do carro

Read [ARTE](../arte/SKILL.md) first. The interior has to look like the painted world seen through its windows. Use [car-rig](../car-rig/SKILL.md) for the outside of the car and [otimizar](../otimizar/SKILL.md) for a performance request.

## What the owner decided

- Every car gets its own interior. Reuse the shared parts, never another car's dash or story.
- An accurate interior is not enough. The first Bavarian version copied the real car well and was rejected as "genérico demais": smooth single-color surfaces, stock dials and an FM radio could belong to any 3D car.
- Judge your own work as a critic before showing it. Compare it side by side with the street, the HUD and the workshop, and name what still looks like a stock 3D model.
- Driver hands were proposed and left out. Build them only on request.
- Mirrors reflect the real world. A painted picture behind the glass was refused as "apenas uma simples representação", and glass flush with its housing as "um adesivo".
- Light on the windscreen comes from the real sun, moon and lamps, never from fixed painted streaks.
- The Bavarian approval was provisional, with adjustments still to come. Ask before starting the next car.
- No real maker names, logos or colors laid out as a maker's logo.

## Where things live

Code sits in `src/app/services/`.

| Part | File |
|---|---|
| Example car: parts, then pictures | `vehicles/cockpit/bavarian.ts`, `vehicles/cockpit/bavarian-art.ts` |
| Which cars have an interior | `vehicles/cockpit/cabins.ts` |
| Shapes, light, draw order, `Cabin` and `CabinFrame` | `vehicles/cockpit/cabin-kit.ts` |
| Brushes, lettering, game colors | `vehicles/cockpit/cabin-paint.ts` |
| Dials, gear plate, digits, cell bars | `vehicles/cockpit/dials.ts` |
| Cluster, nitro and bodywork gauge | `vehicles/cockpit/instruments.ts` |
| Light on the windscreen, cracks | `vehicles/cockpit/windscreen.ts` |
| Mirror glass, its camera and its rim | `vehicles/cockpit/mirror.ts` |
| Draws the world into the mirrors | `graphics/rear-view.ts` |
| Mounts the cabin, moves the eye, rattles | `graphics/cockpit-camera.ts` (extends `hood-camera.ts`, key 4) |
| Place and lamps outside | `graphics/cabin-surroundings.ts` |
| Values the screen hands to the dash | `dashReadings`, `dashInView`, `engineDial` in `powertrain.service.ts` |

A car needs a mesh named `glb_glass`. Without it, or without an entry in `cabins.ts`, key 5 keeps the hood view.

Car space: x to the driver's left, y up from the road, z to the nose. `facing(at, yaw, tilt)` turns a part built toward +z to the driver.

## Build one

1. **Measure.** Run the bench with `--probe` (see [Check](#check)). Note the windscreen base and top, side glass, belt line, pillars, roof, rear glass, inner deck and the back face of the door mirror. Guessed numbers leave gaps and hide dials.
2. **Decide the story.** One sentence on who drives this car and what they did to it. The Bavarian is a stripped street racer, so it has bare doors, a cage, switches and a pull strap. Take the dash layout and the seat shape from the real car and the rest from the game.
3. **Seat the eye and block the view.** Place the eye, wheel, dash top, pillars and roof edge with plain shapes. Get the road open before adding any detail.
4. **Model** with the kit in `cabin-kit.ts`, nearest parts first in the bin. Split pictures from parts so each file stays under 500 lines.
5. **Paint** the sheet, then the instruments. **Set the mirrors** with `mirrorRim` and `mirror`.
6. **Connect** `update(frame)` and `dress(color)`, add the type to `cabins.ts` and extend `cockpit-camera.spec.ts`.
7. **Check** in the bench, then in the game, then criticize it and fix the worst points.

### Make the shared parts fit the second car

These shared files still carry Bavarian numbers. Turn each one into an argument when another car needs it, and confirm that the Bavarian pictures stay the same.

- `throughGlass` in `cabin-kit.ts`: side and end walls, belt line, middle pillar, windscreen pillar and mirror. Only the roof plate is an argument today.
- `cabinMaterial` and `paintDepth`: where the sky pool starts on the dash and the heights of the foot well shade.
- `windscreen.ts`: the pane follows the Bavarian glass.
- `instruments.ts`: dial ranges and the shift lights bent to fit its wheel rim.
- `CockpitCamera` looks for one glass mesh and one cabin at a time. `cabinView` and `cabinLamps` are shared by every cabin.

## Look

- Paint each large surface by hand on the car's sheet (`painted`, `strokes`, `CabinBin.paint`) with seams, bolts, scuffs and labels. Plain color is only for small trim and dark padding. A big empty dash top reads as unfinished, so give it slots, seams or the car's stripes.
- Carry the outside color and graphics onto the doors, pillars, roof skin, seat stripe and dash. `dress(color)` repaints all of them.
- Use the HUD's language: Russo One slanted lettering, lime arc and gear plate, white needle, red limit, the mountain mark on the hub. Labels are in Portuguese.
- Keep the darkest areas readable. Black foot wells and roof lining look like missing art.
- Add things that move with the driving: shift lights, ribbons that swing with the push of the car.

## View and readings

- The road comes first. Seat the eye far enough forward for the roof edge to leave the view. Hide the cage legs against the pillars, keep the driver's pillar thin and put no bar across the windscreen. In a left turn, the pillar covers the place the player is going to.
- Measure what the wheel rim hides. Dials and shift lights have to fit inside its opening, and the binnacle lip must not cut them. After moving the eye, check all of this again.
- Read every label in the picture from the driver's eye. The rim covers the left edge of the center stack, and only the near half of the glovebox is on screen.
- Light on the glass fades below the horizon, so the road stays readable against the sun.
- Show each reading once. While `dashInView` is on, the screen speedometer keeps only its alerts. A new instrument on the screen needs a place on the dash too.

## Mirrors

Each glass has its own camera, and `RearView` draws the scene again through it after the main picture.

- **Seat the glass.** Build the housing opening with `mirrorRim`: it stands proud, turns over a rounded lip and goes down past the glass. The glass sits several millimeters deep, with a dark pad behind it. The shader adds the shadow of the rim and the bright ground edge. Turn the door glass a little toward the driver.
- **Aim it as an adjusted mirror.** `aim` is where the driver's look goes after the glass, so the angle of the glass itself stays free. Show a thin strip of the car's own flank in the door mirrors, for scale. `view` is the width of the picture.
- **Open the view of the inside mirror.** `clear` skips the cage and seats next to the glass, and `drop` lowers the eye until the wing no longer covers the traffic. Compare a few pairs side by side with a car behind.
- **Check left and right.** A car on the left of the road has to be on the left of every glass.
- **What is off screen is not drawn.** Only glasses inside the driver's view cost anything, and they take turns, one a frame.
- **The world has to be kept behind the car.** `ChunkViewCull.hide` takes the mirror frustums, so callbacks that ask `intersectsBox` or `intersectsSphere` keep both sides. A callback that reads `frustum.planes` itself has to go through `frustum.behind` too, as `town-relief.ts` does. Anything with its own camera test, such as the pedestrians, is missing in the mirrors.
- The anime pass marks the finished picture with a negative alpha, so the main pass does not paint it twice.

## Light on the windscreen

- The pane is lit by the same directional light as the road and takes its shadow, so the glare goes out under a bridge, a tree or a tower and behind the hills. `clearOwnShadow` starts the lookup above the car.
- Glow, blades and wiper marks are centered on the real place of the sun, moon or lamp as seen from the driver's eye. The two sky bands slide with the heading.
- Lamps come from `cabinLamps`, the same list that lights the cabin: street lamps, incoming headlights and sirens.
- Check it facing the sun in the middle of the morning and of the afternoon, facing the moon, with a headlight coming the other way, and in full shade. With the sun behind the hills there should be no glare.

## Light and damage

- `cabinMaterial` lets the sun and up to four lamps in through the glass only. Patches need edges to be seen, so the pillars, belt and mirror cast shadows on them. The sun is lowered on purpose, or it would only reach the sills.
- Dark suede barely shows sunlight. Compare the same picture with the sun off, normal and very strong (`power` 0, unset, 20) to see where the light lands.
- Lamps light a surface almost only when it faces them. With a higher base, headlights from behind wash the whole dash grey.
- Cracks come in stages as the bodywork drops, first away from the driver's line to the road, and clear after a repair. Repaint only when the stage changes.
- After a blow the cabin rattles around a still eye. Reduced motion turns it off. The strength comes from `ParticleFx.shaking`.

## Traps

| What you see | Why | What to do |
|---|---|---|
| Nothing below the belt line, or the imported roof and pillars over the painted ones | The imported body has its own inner deck, roof lining and pillars | `drawAroundCabin` on every body mesh: the cabin is drawn first and marks its pixels, and the body skips them. Never cut or edit the GLB for this |
| Dark or colored slivers beside a pillar or along the roof bar | The body is only hidden where the cabin covers it, so any slit between two trims shows it | Close the slit with trim that shares the points of its neighbor. Find the part with `pick` (see [Check](#check)) instead of guessing |
| The front pillar looks bent | The pillar, the cage leg and the rubber each follow their own curve, so their angles change along the way in the driver's view | Look at the bare body (`bare`) and copy its wedge. Put every edge on one straight line in space, which is also straight from the seat, run the tube up the middle, and let the tops end above the roof skin |
| Glare or glass tint on top of the roof bar | The pane crosses the bar and passes in front of it | Keep the whole pane behind the bar and the pillars, and wide enough to reach under them |
| The mark set on a body material has no effect | `player-reflections` swaps the body material on each draw | `drawAroundCabin` sets the state in `onBeforeRender` and restores it after, so it follows any material |
| A dark notch hangs from the top of a door mirror | It is the tip of the car's own wing | Lower `aim` until it leaves the glass |
| Floor and seats vanish | `renderOrder` on a `Group` outranks every mesh outside it | Set the order on meshes only |
| Shadow of the car is rebuilt or wrong | A new child of `car.body`, or `visible` on the glass, changes the shadow proxy | Attach to `chassisPivot`, hide the glass with `layers`, keep `castShadow` off |
| Red, silver and lime look navy in the game | The bench is brighter than the game | Judge color in the game and keep the bounced daylight term |
| Interior black at noon | The car's own hull shades it | Keep the shifted shadow lookup in `cabinMaterial` |
| Black block or housing edge inside a mirror | The camera stands behind the glass and sees the housing | Raise `clear` |
| Mirror shows the cabin of the last frame, or feeds back | A glass drew itself while its picture was being written | `RearView` hides every glass during its pass |
| Hills or trees missing in a mirror | Something was culled for the main camera only | See the culling note in [Mirrors](#mirrors) |
| Glass film breaks the ink of the world behind it | Blending overwrote the material tag in the alpha | Keep the destination alpha with custom blending, as in `windscreen.ts` |
| Labels in a plain font | The sheet was painted before the font arrived | Use `painted`, which paints again when Russo One loads |
| White frames, or shader errors with empty logs on every material | The graphics card ran out of memory, often from other test browsers | Close only your own browser and use the integrated GPU |

## Frame cost

- Draw order is cabin, car, world (`CABIN_ORDER`, `SHELL_ORDER`). The body paint is the dearest material on screen, and most of it sits behind the dash and doors. Drawn first, the cabin spares it, and the world skips both. Drawing the car or the world before the cabin was clearly slower.
- `leave` has to undo `drawAroundCabin` on every mesh, or the car has holes in the outside views.
- The cabin uses a Lambert material on purpose. The PBR one was slower and looked less painted. Removing the brush, the edge light or the ink tag alone saved nothing above the noise.
- Skip light work on surfaces that face away from the sun.
- The mirror pass costs vertices, not pixels: its pictures are small, but the scene is submitted again. List what it draws by triangle count before shrinking the picture. Whole lists that hold only what is ahead, or trees smaller than a pixel in the glass, leave the pass through `skipInMirrors`. In Campos that halved its cost.
- A picture is no larger than its glass on screen (`WIDE` in `rear-view.ts` is a share of the screen's height). A fixed size wastes pixels when the game draws at a lower resolution.
- Half of the price of the mirrors is choosing what to keep, not drawing it. A test repeated for every small block of terrain has to stop at the row when only a mirror sees it (`Sight.mirrored` in `lod-terrain.ts`).
- The inside mirror shows only the roof skin, the rear pillars and the shelf. Keep those in their own small mesh and put everything else under `Cabin.front`, which `RearView` hides. Before the split, the mirror submitted the whole cabin again for about 300 visible triangles.
- Count corners as well as triangles. `solid` shares them through `shareCorners`; without it, every triangle brings three of its own. Pads and knobs have open backs (`openBack`), so turn their +z to the driver.
- To prove that a lighter cabin looks the same, take the same bench pictures before and after, including the far ends of the free look (`yaw` ±1.5, `pitch` -0.6 and 0.5), and compare them pixel by pixel. The bench repeats exactly.
- Its shadows, matrices and instance lists come from the main picture. Never let it update them again.
- Time three cases in turn, at the same spot: key 4, key 5 with the mirrors off, key 5. Throw the round away if another test starts in the middle, because key 4 moves too.
- On a busy machine, time the graphics card itself with `EXT_disjoint_timer_query_webgl2` around the main and the mirror pass. Simulations and builds barely move it, unlike the processor times. Another browser does, so time key 4 in the same round and compare against it, and freeze the page of the version that is waiting its turn.
- Compare key 4 and key 5 at the same spot by timing repeated `post.render` calls that end in `readPixels`. Frame intervals follow the display and hide the difference. Alternate the two views, and measure with no tests or other simulations running.
- The bench `--cost` compares two versions of an interior. It overstates the real price because its street is almost free to draw.
- Keep the cabin under the triangle cap in `cockpit-camera.spec.ts`.

## Check

Bench, a few seconds a run. It loads the real GLB under the game's light and anime pass:

```bash
node tools/cockpit-preview/shot.cjs bavarian
```

```bash
node tools/cockpit-preview/shot.cjs bavarian --probe
```

```bash
node tools/cockpit-preview/shot.cjs bavarian 'red={"color":"#c02020","yaw":0.45}' 'sun={"sun":[-0.8,0.5,0.3],"power":20}'
```

```bash
node tools/cockpit-preview/shot.cjs bavarian 'gap={"fov":14,"yaw":0.3,"pick":[[640,360]]}'
```

`pick` lists the parts under a pixel, nearest first, with their place in the car. A narrow `fov` on every corner of the glass, roof and mirrors shows defects that the full view hides.

Pictures land in `tools/cockpit-preview/out/`. Without names it takes front, both sides, a curve at low sun, a night chase and a wreck. The fields of `Shot` in `tools/cockpit-preview/bench.ts` list every option.

- Bench: check a dark, a light and a red paint, and zoom on labels with a small `fov`.
- Game: use a development build, where `window.__nh` starts a test drive, sets the hour (`setHour`) and the wanted level (`devSetWanted`, only once the state is `PLAYING`). See day, night, low sun, a wreck, a chase and one challenge. Then go through keys 1 to 5, leave the car and come back.
- When a chase does not form, place a patrol behind the car by hand, call `graphics.render` a few times and read the canvas in the same task, before the game moves it back. Say so in the report.
- Run the specs for `cockpit-camera`, `rear-view`, `cabin-surroundings`, `chunk-view-cull`, `hood-camera` and `speedometer`, then `npm run verify`.
- Report what was seen only in the bench, and what was not seen at all.

Write each new lesson here, in the section it belongs to. Keep values in the code and procedures in this file.
