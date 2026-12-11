# Organic City development drive and readiness gate

This package enables a solo stock sedan in a localhost development tool. The tool selects the accepted occupied recipe, pins the district and parcel descriptors, and mounts the existing CityService, ChunkStreaming and ChunkMesh pipeline. The World Generation and Occupancy reviews retain their original source seals and scope. The parallel third-person camera and muscle vehicle work are separate from this review.

## Run the drive

```sh
node tools/organic-city-drive/serve.mjs 4178
```

Open the URL printed by the tool. Use WASD or arrows to drive, Space for handbrake, Shift for boost, E for recovery and R for restart. The Angular application's default game entry remains Legacy. The tool uses no normal run admission, account or durable game state. At launch and full restart it chooses a fresh seed unless the URL explicitly sets `seed`. Recovery always keeps the same world. For the archived signed site, add `&fixture=signed&seed=0123456789abcdef0123456789abcdef`.

The motion adapter checks the current footprint and conservative fixed-step lookahead for mounted support, collider owners and transitive parcel references. It pauses before the physics step if required work is unavailable. Candidate position and yaw pass through the continuous collider sweep before publication. Base, road, ramp and curb support use the same plan as rendering. Tires classify traction from that plan separately from absolute support height. The recovery anchor supplies the pose, with mounted support and collision clearance checked before activation. The test injects unavailable chunks and a lateral impulse to exercise the boundary. It also drives normally with real browser keyboard events.

## Reproduce the evidence

Run from the game root with the lockfile dependencies installed and a recent Chrome. The default SwiftShader backend is real Chrome WebGL2 software rendering. The fixture replay records renderer, viewport, scene draw work, browser requests and persistence calls. Streaming update counts may vary with the local preparation budget. No frame-pacing result is asserted.

```sh
sha256sum --check docs/organic-city/14-playable-readiness/code.sha256
sha256sum --check docs/organic-city/14-playable-readiness/organic-browser-inputs.sha256
node tools/organic-city-drive/replay.mjs /tmp/fg-organic-drive
node_modules/.bin/esbuild tools/organic-city-drive/swept-box.test.ts --bundle --platform=node --format=cjs --outfile=/tmp/fg-sweep.cjs
node /tmp/fg-sweep.cjs
CHROME_BIN=google-chrome npm test -- --watch=false --browsers=ChromeHeadless --progress=false \
  --include=src/app/services/game/drive-controls.spec.ts \
  --include=src/app/services/game/player-driving.spec.ts \
  --include=src/app/models/vehicle-driving.spec.ts \
  --include=src/app/models/organic-district-surfaces.spec.ts \
  --include=src/app/services/city/organic-district-mount.spec.ts \
  --include=src/app/services/city/chunk-lifecycle.spec.ts \
  --include=src/app/services/traffic/orthogonal-road.spec.ts
```

[Legacy browser control](legacy/matched-player.json) compares the real default player input, physics and chunks across the pre-edit and reviewed sourced builds. The [archived orthogonal runner](../05-orthogonal-traffic/browser/replay.mjs) also runs on the final build. Its independent oracle still matches [the recorded bytes](legacy/orthogonal-oracle.json). Ambient runs can differ. The in-place orthogonal reference comparisons, staged signal/junction traversal and the fixed default-player trace provide the scoped equality checks.

To recreate the two matched application builds without changing the live worktree, use an isolated tree. Copy `angular.json`, the package files, `tsconfig*.json`, `src`, `public`, `tools/organic-city-drive` and the local dependencies into a temporary directory. Extract [the Legacy source overlay](legacy/source-overlay.tar.gz) in that directory. It restores only the unrelated vehicle files whose live inputs changed after the comparison builds. Check `legacy-app-after-inputs.sha256` from that directory, then build development with `npm run verify -- --output-path=/tmp/fg-legacy-after`. Reverse [the exact patch](patch.diff) in the same temporary tree, check `preimages.sha256` and build development to `/tmp/fg-legacy-before`. Run from the real game root:

```sh
bash tools/organic-city-drive/legacy-browser.sh \
  /tmp/fg-legacy-before/browser /tmp/fg-legacy-after/browser /tmp/fg-legacy-control
```

[Baseline manifest audit](baseline-worktree.json) records live matches, known successors and separate worktree drift. [Verification](verification.json) records the review and exact bundle provenance. [Organic replay](organic/replay.json) contains both fixtures and fresh-restart checks. The experiment stops at readiness, player surfaces and collision, spawn and recovery. Actor systems and release are separate gates.
