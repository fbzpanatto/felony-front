# Finding references, blueprint and reference preparation

Moved word for word from the car-rig skill. The headings below keep their original names, and SKILL.md refers to them by those names.

## Finding references

Do this before modeling whenever the user's photos do not cover all eight blueprint views.

1. **Pick the version** with **Input**, and search with `WebSearch` for it by exact model, generation and year. Use `WebFetch` or the browser to open the pages.
2. **Trust sources in this order:** the maker's press or media site and brochures, then Wikimedia Commons and encyclopedia articles, then dimensioned side, front, rear and top drawings, then owner registries and period road tests. Search terms that work: `<model> press kit`, `<model> brochure`, `<model> side view`, `<model> rear three quarter`, `<model> dimensions`, `<model> blueprint`.
3. **Reject** tuned or modified cars, the wrong trim or facelift, AI renders, game models and heavily distorted wide-angle shots. A stock car on a plain background is worth more than a beautiful photo. Also reject a photo where the frame cuts the car: its silhouette cannot be compared.
4. **Collect one image per view:** `front34`, `front`, `side34`, `side`, `rear34`, `rear`, `top34`, `top`. Add close shots of lamps, grille, pillars and wheels, and both states of anything that moves. Real top views are rare: a dimensioned plan drawing is enough.
5. **Store them locally** in `tools/car-preview/out/refs/<car>/`, named after the view, with a `sources.txt` listing the URL of each. That folder is git-ignored. References are study material: they never enter the repo, the game or a texture. Keep the downloaded originals under another name, such as `side34-src.jpg`, because `<view>.*` is the prepared file the blueprint reads, written by **Preparing references**.
6. **Report the gaps.** Say which views have no reference and what filled them.

Where to look, in practice:
- **Wikimedia Commons** answers fastest through its API, not the search page. List a model category with `https://commons.wikimedia.org/w/api.php?action=query&generator=categorymembers&gcmtitle=Category:<Model_Name>&gcmtype=file&gcmlimit=100&prop=imageinfo&iiprop=url&iiurlwidth=900&format=json` (try the generation category, such as `Category:Lotus_Esprit_S1`, and its subcategories), download the `thumburl`s with `curl -A "<descriptive user agent>"`, and pick from a contact sheet of thumbnails. Fetch the chosen ones again with `iiurlwidth=1600`. A sibling generation with the same body is fine for a silhouette; say so in `sources.txt`.
- **Dimensioned drawings** of most classic and modern cars are on `getoutlines.com` (search page `https://getoutlines.com/search?q=<model>`; each blueprint page links its image). They give `side`, `front`, `rear` and `top` on a plain background. Check a drawing before trusting it: its wheelbase / length ratio in pixels must match the published ratio within about 1%. Drawings of one car disagree with each other, so keep the one that passes.
- **Published data:** encyclopedia pages, period road tests, auction catalogs and tire specialists. Tire specialists list the original fitment by year, which is often the only source for tire size on an old car.

Numbers printed on any image follow **Which source decides**.

## Blueprint

The blueprint is the car in eight views on a white background: `front34`, `front`, `side34`, `side`, `rear34`, `rear`, `top34` and `top`. It is the working drawing of the car inside the game, and each view has to agree with its reference.

```bash
npm run car:blueprint -- <type> --color 0xRRGGBB --refs tools/car-preview/out/refs/<car>
```

The sheet lands in `tools/car-preview/out/<type>-blueprint.png`, with each render above its reference and the silhouette IoU per view. Without `--refs` it renders the eight views alone.

- Each reference has its own camera. Solve it first, as a wrong camera looks like a shape error, and save it in `cams.json` in the refs folder as `{ "side": "az_el_dist_fov_targetY" }`. Photos are taken close, so start three-quarter views near `dist` 10 and `fov` 32 and try a few `az` and `el` values. To score one camera, render that view alone with `npm run car:preview -- <type> --studio on --views bp-<view> --cam ...`, then run `python3 tools/car-preview/blueprint.py <type> <view> --refs <dir>`, which reuses the renders already on disk.
- Whiten any watermark and busy background first, or they count as silhouette. Light paint clips past the mask on the bench, so compare in a darker `--color`.
- Glass that faces the camera reflects the white studio and drops out of the render's mask, so `rear` and `top` IoU read low where the car has a large rear screen. Judge those views by eye as well.
- A full blueprint renders eight views at about ten seconds each. Run it in the background.
- Work the views in order: `side` for the silhouette, `front` and `rear` for width and stance, `top` for the plan and glass, then the three-quarter views for how surfaces meet.
- IoU compares silhouettes only. Lamps, pillars and panels are judged by eye, with the reference beside the render.

### Preparing references

`blueprint.py` stretches every reference to 1000 × 1000, only lines up the centers of the two silhouettes, and counts as car any pixel darker than 235. A raw photo or drawing gives a meaningless IoU: a line drawing is white inside, and a white car on a whitened background vanishes. `tools/car-preview/prep-refs.py` turns each raw source into `<view>.png`: a filled silhouette in a darkened copy of the image, on white, mirrored as asked and scaled to the width of the render of the same view. Describe the sources in `prep.json` in the refs folder:

```json
{
  "side": { "src": "side-drawing.png", "crop": [0, 0, 606, 166], "flip": true },
  "front34": { "src": "front34-src.jpg", "outline": [[40, 285], [45, 265], [170, 215]] }
}
```

- **Drawings** (any source without `outline`) are filled from their own lines. Use `crop` to cut one view out of a multi-view sheet.
- **Photos are traced by hand** in `outline`: resize the photo to 1000 px wide, draw a labeled 50 px grid on a copy, and read about thirty points around the car, tires included. Automatic cuts lose dark tires, glass and shadows on a dark ground.
- **Orientation.** The blueprint `side`, three-quarter and `top` renders show the nose on the left. Set `flip` on any source that does not.
- With a `prep.json` in the refs folder, `npm run car:blueprint` runs the preparation after rendering, so the scale always follows the current render and camera. To rescore without rendering again, run `python3 tools/car-preview/prep-refs.py <type> --refs <dir>` and then `blueprint.py` as above.

## Persistent review evidence

Downloaded originals remain ignored study material. At every handoff, preserve exact URLs, original image hashes, version/trim, camera solve and calibration metadata in `docs/vehicle-production/evidence/`. Copy only necessary project-owned renders there with checksums. Never version a downloaded photo or a comparison containing one without recorded redistribution rights. Follow the production handoff gates before advancing stages.
