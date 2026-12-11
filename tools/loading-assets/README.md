# Loading screen validation

The splash in `src/index.html` covers Angular bootstrap. The Angular loading
screen shows the current stage and reports numerical progress during vehicle
prewarm. The menu or HUD mounts when initialization finishes. Load failures
keep the overlay visible and offer a retry.

Run the focused tests and start the local game from the repository root:

```sh
npm test -- --watch=false --browsers=ChromeHeadless \
  --include=src/app/components/loading-screen/loading-screen.component.spec.ts \
  --include=src/app/app.component.spec.ts
npm start -- --host 127.0.0.1 --port 4319
```

With the server running, verify loading in Chromium:

```sh
node tools/loading-assets/validate.cjs
```

The harness checks that the loading screen has no images, fits the viewport,
keeps progress below 100% until ready, and respects reduced motion. It also
covers the transition from the menu into gameplay and recovery after a load
failure. It saves captures and `results.json` to
`/tmp/felony-loading-validation`. Set `LOADING_CAPTURE_DIR` or `LOADING_URL` to
override the output directory or server URL.
