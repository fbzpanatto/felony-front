# Orthogonal traffic adapter

Independent reviewer `/root/ortho_gate` approved the scoped civilian traversal on the exact author manifest. Curved roads require a separate gate.

The development-only `orthogonalTraffic=1` URL query selects the adapter on entry to a playable run and at restart. The default and menu continue to use the legacy node query. The adapter accepts the existing 80 m road mask and follows one to three open seams to the same successor. Civilian intersection exit and congestion lookahead share the selected function. Police continue to use their original entry point. Signals, curbs, navigation UI, collision geometry and traffic state machines retain their existing sources.

## Source and independent probes

- [Author source manifest](author-source.sha256) covers the six review files. SHA-256 is `30d010e9ea9c8dd2d336e08ec5d3772d50895b451fe3cfbc78956e194cbf8874`.
- [Independent traversal probe](independent-traversal.ts) compares both reset-selected paths with an oracle based on the original seams. It exercised 154,487 queries per path, including 38,541 closed origins, 2,023 invalid directions, 11,778 multi-seam walks, 726 straight congestion checks and 150 T-stem checks. The original graph exposed no dead-end or cap-only stop in this sample. The [raw result](independent-traversal.json) contains the case counts and exact digest. The local copy differs from the reviewer's probe only in relative imports.
- Independent Chrome/Karma passed 18 focused specs. App and spec TypeScript checks, legacy trace and orthogonal oracle passed. The historic traffic mutation script reproduced the same five source-anchor failures as its reconstructed pre-slice input. Its two result streams had the same SHA-256 `59a58308ae59c7250d176d59e2ef84ec060cf7e2cb48f2d254132ba96f62eda7`.
- Development bundle SHA-256 is `dca5cd0a402ab05bbbf48c759c92f1b2f200a835b160e79c38d6f9185df96875` from source-tree digest `169df51ce5869acdcdebed23c6b4441d0af270a097a442164b2e9c9bfdc3458f`. The production build also passed, with main bundle SHA-256 `c5ce76e4f967ba050bf75cfba3f362e065b35f8e44f6b1b4fda3f9e0adb7d249`.

```sh
sha256sum -c docs/organic-city/05-orthogonal-traffic/author-source.sha256
node_modules/.bin/esbuild docs/organic-city/05-orthogonal-traffic/independent-traversal.ts --platform=node --format=esm --bundle --outfile=/tmp/fg-ortho-probe.mjs
node /tmp/fg-ortho-probe.mjs
```

## Matched browser observation

The [independent legacy run](browser/matched-legacy.json) and [coordinator adapter run](browser/matched-adapter.json) from separate Chrome launches match exactly after omitting the selected function name. The common digest is `46336367530296ad96041d6de28ca81597762c1a6a7b1c59f251059e6fb349eb`. Both produced 28 snapshots, 101 real queries and a post-intersection advance from cell (0, 1) to (0, 2). The player covered 166.55 m with traffic, pedestrians and police active. The [replay](browser/matched-replay.mjs) retained original runtime logic and substituted the stream budget clock and random streams during the controlled replay. Other full-world pairs diverged through ambient simulation and asynchronous presentation work. The cross-launch match is an observed result.

The [paired screenshots](browser/matched-intersection.jpg) retain the oblique camera, crossroads, signals, vehicle proportions and navigation HUD visible in plan references 01–03. A fading loading overlay covers part of the adapter frame. Reference 10 widths remain illustrative and references 11–12 describe planning/streaming separation. No art assets or geometry changed. Chrome 158 rendered through WebGL2 at High, 1440 × 900 page and 1080 × 675 drawing buffer on Intel UHD CML GT2. Frame pacing and FPS were outside the fixed-step replay.

## Controlled browser regression

The browser drove both branches with traffic, pedestrians, police, signals and city streaming active. The 101 legacy and 150 adapter queries each evaluated both functions against the same live inputs and compared the return and both coordinates. The selected function alone supplied the simulation result. The two ambient drives ended at different positions. A separate motorcycle fixture used the production traffic stepper and city signals at (0, 0). Both 1,200-tick traces matched exactly. The motorcycle stood at the red light and reached the expected successor (1, 0). The JavaScript serialization hashes to `8729f904592bba2e8cdf5ba1bf67dddb7292d742390d0a44570228b1c4418de3`. The [independent audit](independent-browser.json) records the first signal hold at tick 202 and the expected advance at tick 652.

The independent [native key replay](browser/independent-pin.mjs) kept the menu on the legacy branch. In play, removing the query left the active branch selected. An actual CDP R keypress opened a new run and selected the legacy path. The explicit fixture seed stayed pinned and the run ID and epoch changed. [Raw native key evidence](browser/independent-pin.json).

The [browser runner](browser/replay.mjs) uses fixed simulation steps, a deterministic budget clock for chunk updates, separate city and gameplay random streams and a staged initial camera. The one-motorcycle check has no neighbor actors by design and shares the same code paths used by the ambient check. The replay samples functional behavior, including new physical cell activity and branch selection, on the real WebGL2 renderer.

```sh
npm run verify -- --output-path=/tmp/fg-ortho-browser-build
bash docs/organic-city/05-orthogonal-traffic/browser/run.sh /tmp/fg-ortho-browser-build/browser
sha256sum -c docs/organic-city/05-orthogonal-traffic/browser.sha256
```

The [full Angular test result](full-karma.log) executed 736 specs. The same 18 titles as the original baseline failed. The recorded pilot regression is limited to orthogonal civilian traversal; curved roads and native streaming frame pacing require their own validation.
