# A0 on the legacy road grid

The immutable development build used game branch `pilot` at `9984c39e4c4c67117b6029422680622ae030c7f5` plus the existing working tree. The road layout uses the current fixed seed `0x9E3779B1`. The physical host was an Intel Core i5-10300H with Intel UHD (CML GT2). Chrome 158.0.8127.36 ran headless. Three.js used WebGL2 through ANGLE and Vulkan. Chrome's Vulkan backend does not establish application WebGPU support.

## Reproduction

Run the following from the game root. Use separate terminals for the server, Chrome and Node. Use a unique temporary Chrome profile with no signed-in account. The page blocks external HTTPS and both loopback API origins during the replay. The fixture calls the existing guest game entry point without a vehicle ID to create the default sedan.

```sh
npm run verify -- --output-path=/tmp/fg-organic-a0-static
python3 -m http.server 4297 --bind 127.0.0.1 --directory /tmp/fg-organic-a0-static/browser
VK_DRIVER_FILES=/usr/share/vulkan/icd.d/intel_icd.json google-chrome --headless=new --enable-gpu --use-angle=vulkan --ignore-gpu-blocklist --no-first-run --no-default-browser-check --disable-background-networking --window-size=1440,900 --user-data-dir=/tmp/fg-organic-a0-intel-4296 --remote-debugging-address=127.0.0.1 --remote-debugging-port=9498 about:blank
FG_A0_CDP_PORT=9498 node docs/organic-city/a0/replay.mjs /tmp/fg-a0-reproduction
```

A single stationary reproduction accepts `--quick`. The additional drive, gameplay and pass-isolation sequence accepts `--supplement`. The output argument selects an evidence directory. The Node runner requires native WebSocket support (Node 22.23.4 was used). The first headless ANGLE/OpenGL attempt failed EGL initialization. Vulkan selected NVIDIA by default. The explicit ICD and the renderer recorded inside the running game identify the Intel capture.

| Frozen input | SHA-256 |
|---|---|
| `rg --files --hidden --no-ignore src -0 \| sort -z \| xargs -0 sha256sum -z \| sha256sum` around the build | `93457d5419bcfb4b114756a26682d9b3170d7174549319ebdadb0bf1f0024b17` |
| `main.js` served by the static server | `35466aa8efdcc59ca82c3bde1ac257f9fff394937b5010cf31ea95d31d345bab` |
| Sorted NUL-separated relative file names under built `browser/`, passed to `sha256sum -z`, then hashed together | `609b7a78b15eb0279cc11f0f8d0bf82c785e22281ea90f5cf7acca62db309c53` |

## Stationary sampling

All three windows used the same session after Karma finished. Set home to (0,0), select High manually, set the clock to 09:00, place the sedan in the existing inner lane on the Z axis at (3.45, -18) facing +Z, and wait 15 wall-clock seconds. The clock continues to advance. Its actual start and end values and actors are recorded in each JSON. The viewport was 1440 × 900 at DPR 1 with the built-in 0.75 Intel cap (1080 × 675 drawing buffer), shadows enabled, default isometric camera, live traffic, pedestrians and police. There were 44 traffic vehicles, two police units and 49 loaded chunks at the first sample setup. The scene is not actor-seeded. The three consecutive windows characterize an evolving simulation, not three independent cold launches.

| Window (180 animation intervals each) | p50 / p95 / p99 / max, ms | >50 ms | FPS | Mean city.update / gfx.render, ms per call |
|---|---|---:|---:|---|
| 1 | 33.4 / 100.0 / 133.3 / 266.7 | 41 | 21.5 | 0.04 / 19.77 |
| 2 | 33.4 / 66.7 / 116.7 / 116.7 | 26 | 25.5 | 0.01 / 19.16 |
| 3 | 33.3 / 50.0 / 50.1 / 83.4 | 4 | 33.6 | <0.005 / 13.60 |

The raw `gaps` are successive requestAnimationFrame timestamps. Percentiles use nearest rank. FPS equals sample count divided by total sampled seconds. Threshold counts use the unrounded intervals. The game's probe measures synchronous CPU wall time, including driver waits, and its windows may include a few frames bracketing the JavaScript observer. Span means above divide the sum of per-window totals by the total number of span calls. An earlier GTX trial overlapped Karma. Its timings are excluded. The fresh Intel results have no direct comparison to the plan's historical averages of 0.83 ms for city updates and 13.75 ms for rendering.

A separate reviewer ran the no-input command against the same build. A traffic interaction or other active-world physics moved the car 8.13 m during that replay. This is a moving sample, despite zero throttle input. A matched stationary acceptance trial must check displacement throughout the warm-up and measured interval. The three author windows retained the original position in every recorded snapshot.

The renderer reports draw and triangle counts and geometry/texture object counts. Chunk preparation and upload-related spans in the JSON are CPU work or instrumentation proxies. GPU execution time, exact uploaded bytes, VRAM, energy state and thermal conditions were not measured. Nothing here supports a packaging or FPS gain.

## Driving and gameplay

The first clean Intel attempt did not satisfy the runner's combined end-state/sample assertion after holding W for 360 intervals. Its individual failed predicate was not retained. The runner now saves a shortened sample if gameplay terminates and preserves the terminal state. The supplement used the same frozen build with normal collision and police damage enabled. The start clock and traffic schedule differ from the stationary run. During the 15-second warm-up, the car moved away from its starting coordinate before the throttle input.

| Evidence | Observed result and scope |
|---|---|
| `drive.json`, `drive.jpg` | W held for 360 intervals from (3.45, −0.86) to (0.83, 215.73). Final speed 33.87 m/s, HP 94.50, heat 1, still PLAYING. The trace crosses 80 m cell boundaries and the probe reports chunk builds. rAF p50/p95/p99/max were 33.3/50.0/66.7/100.0 ms. A separate Node diagnostic ran during this minute. Treat this drive as functional evidence. |
| `map.jpg`, `gps.jpg`, `gameplay.json` | M opened the map. A real pointer click selected “GPS para Oficina, 1.95 km.” The map closed, the target became `oficina:0:25` at (−10.3, 1966) and the HUD displayed GPS OFICINA and its directional marker. This proves service selection and display. The existing frontier mission in the HUD does not establish authenticated mission completion or a lane-following route. |
| `restart.json` | A real R keypress reset elapsed time, distance and vehicle speed. Home changed from the test origin (0,0) to (8,7) and state was PLAYING. The development branch of `rollSpawnOrigin` fixes the origin near the viaduct. No new world seed or varied topology follows from this restart. |
| `stationary-*.json`, `drive.json` | Runtime observations sampled all five distinct NS/EW signal color pairs at (0,0), including all-red and yellow in both directions. The samples do not establish precise phase duration. |
| `gameplay.json` | Additional staged heat 4 and a police report at the player position, then 420 rAF callbacks with W held. Dominant unit state progressed through patrol, chase and box-in. One pursuing unit moved from cell (1,−2) to (1,2). A reverse state and regrid timer were observed. An explicit obstructed-route recovery still needs a controlled obstacle test. |
| `gameplay.json` | Live civilian samples contain both signs of active turn, queued stationary vehicles, positive yield timers and a straight +Z path across a junction (vehicle `3e59az1hyzg`). Observations show these states occur, without establishing right-of-way correctness or collision-free clearance for every actor. |

The scripted setup records a fixed road seed, road origin, camera mode and initial hour. Traffic choices, physics interactions, the subsequent sun angle and browser cache temperature vary. The replay does not pin the complete RNG state or supply a matched cold/warm return, controlled high-speed seam delay, renderer-equivalent WebGPU path, 100 km² traversal, blocked police recovery fixture or server-authoritative mission test. This is a descriptive A0 and a set of regression fixtures. A1/B/C acceptance requires tighter control.

## Visual and pass isolation

Reference 01 and `intersection.jpg` share the oblique overhead camera, striped crossings, road paint, traffic-signal silhouettes and instrument HUD. The corner's storefront, tree scale and tiled roofs in the captures align with the vocabulary of reference 03. Reference 02 is a cropped circular minimap. The bottom-left compass and arrow remain readable in the game captures. The full-screen destination picker in `map.jpg` is a different UI. The fixture uses another block and asset combination, and the perf HUD covers part of the top-left controls. These are qualitative comparisons.

The dusk capture freezes the loop at the junction of cell (0,0) with the orthographic camera at (45.45, 50, 24), zoom 1 and local game hour 19.176. `composited.png` contains the Chrome page and HUD. `canvas-none.png` contains the directly rendered lossless game canvas, with every normal effect active. The four other lossless PNGs freeze the same camera and scene and disable a single factor. `effects.json` records pass executions, draw calls, shadow-map state, canvas styles and the center overlay stack. Each capture restores its setting before the next trial.

At buffer crop (614,294)–(794,504), inspect the pole on the corner beside the awning. A narrow shadow starts at the base and extends across the sidewalk. It remains with the composer bypassed and disappears with the conventional shadow map disabled. Nearby orange light pools diminish with the composer bypassed. The production canvas had no CSS filter or box shadow, opacity 1. Render, bloom and SMAA ran in the normal frame. Bypassing the composer ran none of those passes. Turning off bloom or SMAA removed only its respective pass. The HUD and navigation overlays appear only in the composed page. This tested pole does not reproduce the detached gray outline from reference 13. The reference's exact world coordinates, camera transform and object identity are unknown. Caster-only, receiver-only, contact/decal and multiple-sun-angle tests at the reported pole remain open. No cause or repair is certified.
