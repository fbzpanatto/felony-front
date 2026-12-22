---
name: vistas-tripo
description: >-
  Write the image prompt and checklist for the four orthographic reference views (front, rear, left, right) of a Felony Grid vehicle, in the clean stylized look of the muscle, taxi and sedan GLBs, so the Tripo multiview model comes out ready for the instalar-glb pipeline. Also reviews views the user already generated before they go to Tripo, and gives the Tripo settings. Use when the user wants to draw, generate or check the initial views of a car or motorcycle for Tripo, says "vistas", "desenho inicial", "4 vistas" or "vistas-tripo".
---

# Vistas Tripo

The four views are the start of a GLB vehicle: image model → four PNGs → Tripo multiview → GLB → [instalar-glb](../instalar-glb/SKILL.md). Every rule below removes a problem that otherwise has to be fixed at install. When a new problem in a Tripo model traces back to the drawing, add the rule here in the same task.

## From source views to game paint

Read [ARTE](../arte/SKILL.md) for the target in-game look. Keep the source views neutral so the renderer supplies Anime contours, lighting and reflections.

Follow the [vehicle art direction](../car-rig/SKILL.md#vehicle-art-direction). For sports liveries, use Lancia Delta, Escort, Bavarian, Kaido, Nissan 350Z and Flower Esprit as finish references. Keep the user’s intended graphics, hood finish and glass tint in the installation brief. The four source views describe the shape in clean, uniform paint. Apply graphics after UV placement so they stay aligned across panels.

Keep rim lips neutral unless the user explicitly requests colored lips. Record that request for the final wheel material. Keep source rims pale silver. A wing needs visible supports and a clear gap above the deck in the relevant views. Leave the deck evenly lit beneath it.

## Steps

1. Use the supplied vehicle description and photos. Ask only for missing details needed to identify the vehicle. Keep the target proportions and use medium blue `#2E74B5` for the source body in both fixed and selectable paint modes.
2. Fill the prompt template (section 3) and give it to the user in one block, plus the per-view lines.
3. When the user sends the generated views, check them against section 4 and say which view breaks which rule. Don't send views with a broken rule to Tripo.
4. Give the Tripo settings (section 5).

Every file of a vehicle lives in `output/veiculos-glb/<type>/` (user, 2026-11-23): the four views, their zip and the generated drafts in `vistas/` (older rounds in `vistas/antigas-<date>/`), the user's Tripo exports in `tripo/` (see [instalar-glb](../instalar-glb/SKILL.md) for `tripo/` and `historico/`). Never leave views or zips in `output/imagegen/`, the scratchpad or the Desktop; when the user sends files from elsewhere, copy them there.

## 1. Look

Before drafting a car prompt, open the existing [Bavarian views](../../../output/veiculos-glb/bavarian/vistas/), [Charger views](../../../output/veiculos-glb/charger69/vistas/geradas/), [Kaido views](../../../output/veiculos-glb/kaido/vistas/) and [Vaux (Ford Escort Cosworth) views](../../../output/veiculos-glb/escort/vistas/). Select the closest reference for the requested angle and attach it as the rendering style reference. Use the requested vehicle for proportions, silhouette and lamp layout. Keep the medium blue paint specified below.

Match the broad panels, opaque glass and simple blocks of lens colour visible in those images. Bavarian and Charger use separate flat grey discs for paired round headlights. Kaido uses one flat grey face per housing. Vaux uses flat rectangular headlights above separate round fog lights. Follow the target car's layout with the same flat finish.

- Real proportions, slightly chunky: wide stance, wheels filling the arches, a little extra tire sidewall.
- Smooth simplified surfaces with soft rounded edges; a few clear crease lines and panel gaps; no small detail (no badges, no stitching, no grille mesh, no bolts, no text).
- One uniform satin paint, clean and slightly saturated.
- Simple chunky parts: mirrors, bumpers, spoiler as solid readable shapes.
- Flat, evenly lit colour: the image is an albedo, not a photo.

## 2. Rules the pipeline depends on

| Rule | Why |
|---|---|
| Flat even light, no highlights, no reflections, no gradients, no shading on the paint, no shadow on or under the car | Tripo bakes any light into the texture; in game it stacks with the scene light (the "delight" fix) |
| Uniform body color without stripes, decals, two-tone paint or logos | Bake the final design on the fitted GLB so graphics and paint masks align with the UVs |
| Medium saturated blue `#2E74B5`, uniform, with thin darker panel gaps; never white or grey. Headlamps pale neutral off-white, rims pale silver | White and then light grey were both rejected: panels and volumes vanish and the car shows no light on its body (350z, user, 2026-12-04). Blue is far from the red and amber lamps, so the hue mask separates it, and the Bavarian (`baseColor` 0x246caa, `shaderPaint`) already takes other colours in game, including yellow and black. Install with a saturated `baseColor`, no `neutralPaint`; check the paint mask on the variants |
| Windows opaque, uniform dark neutral grey (about 25–30% grey), no interior, no reflections, no tint colour | The glass split finds dark neutral texels; a light or tinted windshield is missed (charger, sedan) |
| Black window frames and a visible black B pillar between side windows | Low-poly meshes merge the panes; the pillar survives only as texture |
| Windows a different value from the paint: a dark car still has clearly lighter or darker glass | Black paint and dark glass can't be told apart (charger roof became glass) |
| Wheels fully visible, round, with a clear dark gap between tire and arch; tires dark graphite, rims simple pale silver with few spokes | Tires must be loose parts touching the ground to be cut or rounded; lumpy wheels are replaced at install |
| Lights off and flat: headlamps pale off-white, tail lamps flat red, indicators amber; simple shapes flush with the body, no glow, no lens depth | Baked glow doubles with game lamps |
| Extra parts (roof gear, spoiler, mirrors, intakes) in black, graphite or chrome, not body colour, unless they are body panels | Parts in paint colour get recoloured with the body |
| Pop-up headlamps drawn closed, each lid outlined by a clear dark panel gap | The game raises a textured copy of the lid cut along that outline (instalar-glb §11b); open lids become thin parts welded to the hood |
| No wipers, antennas, driver, plates text, brand marks | Thin parts break the mesh; no real brand marks |
| No license plate recess or plate panel at all, front or rear: plain body colour there | Tripo fills an empty dark plate panel with scribbled fake text that has to be repainted at install (fuoco, 2026-11-23) |
| Bumpers and lips end at the sill line: no splitter or front lip lower than the side skirts | Tripo exaggerates a low lip into a nose that dives below the sill (hatch, 2026-11-30) |
| No outlines, contour lines or line art: a flat-coloured 3D look, not a cartoon drawing | Black ink lines get baked into the texture as painted seams (first BMW-inspired sheet, 2026-11-22) |
| Lamps as one or two simple flat shapes each (no slatted, chevron or multi-cell lenses, no LED strips); vents and intakes as plain solid black openings (no louvres or slats); no door handle or fine panel lines | Tripo cannot resolve detail that small: the muscle 9112 headlamps, chevron tails, louvred vents and door outlines came out as blurry smears that a repaint script could not rescue (2026-11-27) |
| Generic grille and lamp shapes, never a brand's signature (twin kidney, three-pointed star, prancing horse) | "no grille emblem" still produced a BMW twin-kidney grille; name the generic shape instead |
| Transparent background when the generator supports it, pure white otherwise; no floor, no ground shadow, nothing else in the frame | Clean silhouette for Tripo |
| Four separate images, same canvas size, the car filling about 80% of the width in the side views and the same pixel height in all four | A 2×2 sheet drew the front and rear views about 30% larger than the side views |

Motorcycles: same rules, plus no rider, kickstand up, both wheels on the ground line, spoked or simple rims with a thick round tire, fork and handlebar clearly separate from the tank.

## 3. Prompt template

For cars with exposed headlights, use the [Kaido front view](../../../output/veiculos-glb/kaido/vistas/01_front.png) as the headlight finish reference. Attach it when generating views with visible headlights. Keep the target car's lamp silhouette.

Give one block per vehicle; the user runs it once per view, at the highest quality the generator offers. Don't use a 2×2 sheet: the cells come out at different scales.

```text
Orthographic <VIEW> view of a <VEHICLE: make-like description, body style, era>, stylized clean game-ready 3D car style, real proportions slightly chunky with a wide stance and wheels filling the arches. Smooth simplified surfaces, soft rounded edges, a few clear panel lines, no small details. Flat-coloured 3D look, no outlines, no contour lines, no line art. One uniform satin medium blue paint (hex #2E74B5) over the whole body, with thin darker panel gaps, no stripes, no decals, no logos, no badges, no text. Flat even lighting like an albedo texture: no highlights, no reflections, no gradients, no shading, no shadows. Windows opaque uniform dark neutral grey with black frames and a black pillar between the side windows, no interior visible. Each exposed headlight is a single opaque matte pale neutral off-white patch, flush with the body, with a thin perimeter seam. Use the same flat fill around the corner in profile. No lens depth, recess, projector, reflector, bulb, highlight or inner shadow. Keep pop-up lids closed where fitted. Tail lights flat red, indicators amber, all switched off and flush with the body. Round wheels with dark graphite tires, simple pale silver rims with neutral lips, visible dark gap between tire and wheel arch. Mirrors, bumper trim and a plain generic black grille in black (no brand-shaped grille). If fitted, show the wing on distinct supports with a clear gap and clean body paint beneath it. Keep window seals continuous at the doors and bumper corners joined to the wheel arches. No wipers, no antenna, no license plate and no plate recess, no people. Camera perfectly orthographic and level, car centred, whole car in frame with margin, transparent background (pure white if transparency is not available), no floor, no ground shadow.
```

Per view (`<VIEW>` and one extra line):

| File | View | Extra line |
|---|---|---|
| `01_front.png` | front | `Camera centred on the front, looking straight at the nose.` |
| `02_rear.png` | rear | `Camera centred on the rear, looking straight at the tail.` |
| `03_left.png` | left side | `Full left profile, the front of the car points to the LEFT of the image.` |
| `04_right.png` | right side | `Full right profile, the front of the car points to the RIGHT of the image.` |

For a car with a broad, smooth rear bumper, append this to the rear prompt only: `Below the flush tail lamps, shape the body-coloured bumper with one broad, shallow step. Show its narrow upper ledge turning around both corners into the quarter panels. Keep the side-profile silhouette and flat lighting.` On the Civic G10 sedan, this ledge remained visible in the untextured Tripo mesh.

To repaint views already generated in white or grey instead of redoing them, edit each one: `Same image, repaint only the body, mirrors and bumpers in flat medium blue (#2E74B5). Headlights stay a paler off-white. Keep everything else identical, no shading, no highlights.`

A rear that reads flat (350z, 2026-12-04: white wing on white body, no trunk seam, plain black diffuser block) needs the depth drawn as shapes, not shading: black wing, outlined trunk lid with a ducktail lip, tail lamps wrapping into the quarter panels, flared rear haunches, the shallow bumper step, and a recessed diffuser with a few thick vertical fins.

When the generator returns a 2×2 sheet anyway, split it instead of regenerating (m3gtr, 2026-11-22): the sheet can already carry alpha (a WebP that looks white has alpha 0 behind the cars; faint grey smudges are alpha below 0.5). Cut each quadrant to its alpha > 0.5 bounding box, spread car colours a few pixels into the transparent border so resampling leaves no halo, scale the side views to fill ~80% of a 1600×900 canvas and scale front and rear to the same car height, put every bounding-box bottom on one ground line, save RGBA PNGs and zip them in `output/veiculos-glb/<type>/vistas/` (the vehicle's folder, see instalar-glb). Blender's Python has numpy; the system Python does not. Upscaled sheet cells are soft: separate high-resolution views stay better. A sheet can also come as a strip of side views plus front/rear cells and a top view (r34): find the views by alpha row and column runs, drop the top view (Tripo multiview has no slot for it), and when all cells already share the same car height use one scale factor for all four instead of matching heights. Separate views also come at different scales (escort cosworth, 2026-11-23: front and rear 54% taller than the sides), so normalise them the same way. A view can come opaque with a fake checkerboard painted in as "transparency": don't key it out (white stripes on the roof edge leak into it); mirror the opposite side view instead, since the body is symmetric.

A sheet can also draw divider lines and a ground line under each car (cunha coupe, 2026-12-05): crop each quadrant inside the dividers and above the ground line before taking the bounding box. The system Python has PIL (no numpy), enough for the split: threshold alpha at 0.5 and resize in `RGBa` mode.

After the first view, attach it to the following requests and add: `Same car, same scale, same colour and details as the attached image.`

## 4. Check before Tripo

Open each generated image beside the corresponding reference angle. Compare panel shading, glass, lights and level of detail before accepting the view.

- No outlines or line art; no brand-shaped grille or emblem.
- Same car in all four: proportions, wheels, lights, colour, details. Wheel size and ground line match between left and right; car height matches across all four.
- Orthographic and level: no perspective (both side wheels the same size, no visible roof in side views, no visible sides in front/rear).
- Left view nose on the left, right view nose on the right.
- No highlights, reflections, gradients or shadows on paint or glass; background clean.
- Glass dark neutral grey, frames and B pillar visible; glass clearly different in value from the paint.
- One body color with consistent trim, pale silver rims and neutral lips. No logos or text. Check for continuous seals, clean bumper returns and a clean rear deck under any wing. Reject dark patches or baked shadows around the mounts.
- Compare exposed headlights against the Kaido reference in the front and both side views. Regenerate any view with visible optics or shading that suggests lens depth.
- Wheels round, separated from the arches; lights flat and off.
- Rear bumper: at thumbnail size, check that the upper ledge and both corner returns are visible below the lamps. If the bumper reads as a flat panel or a painted stripe, regenerate the rear view with a clearer step.

Report each failure with the view and the fix (regenerate that view with the failing rule repeated in the prompt).

## 5. Tripo settings

- Input: multiview with the four images (front, rear, left, right in their slots).
- Mesh: Smart mesh, quad, about 4,000–6,000 polygons for a car (below ~3,000 the panes and pillar merge and tires facet); the top of the range for a motorcycle.
- UV: Smart UV.
- Texture on, PBR off, 4K working source, **remove lighting on**. Export final base, finish, livery and masks at 1024 × 1024 during installation.
- Export GLB. Hand off the views, source model and paint brief to [instalar-glb](../instalar-glb/SKILL.md#mandatory-car-texture-standard). Identify the fixed design or four-color palette, factory color, permanent graphics and any requested wheel accents.
