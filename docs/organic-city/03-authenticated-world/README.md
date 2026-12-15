# Authenticated development world admission

Use a development build with `?authenticatedPilot=1`, the standard generation settings, and an authenticated account. A development backend must accept `RUN_START_V1=1` and have the reviewed admission and descriptor migrations applied. This path uses the server's seed, run ID and home. The browser prepares the starting 3 by 3 neighborhood and renders the first frame before enabling the run's economy and exposing gameplay. Restart through R coalesces repeated presses, finishes the previous run, and waits for its close response before requesting another. A garage vehicle switch or recovery within the same world retains its run.

A rejected start or failed prewarm returns to the menu with a status message. Retry the same vehicle after an ambiguous start. The admission uses the original idempotency ID and generation. A definitive stale-generation rejection requires a new user action. A timed-out close leaves the page blocked from starting a successor because the backend lacks an idempotent settlement receipt. The menu explains the possible loss before reload. Server-side activity, frontier origins and roads retain legacy interpretation. The opt-in is inactive in production.

The fixture verifies stale login completion, duplicate close handling, ambiguous start retry and the state between accepted admission and activation. From the game root run `sha256sum --check docs/organic-city/03-authenticated-world/source.sha256` to verify this slice. The checkout-only Chrome test below isolates the same RunService, telemetria, API transport and guest identity specs.

```sh
focused=$(mktemp --suffix=.json)
node - "$focused" <<'JS'
const fs = require('node:fs');
const path = require('node:path');
fs.writeFileSync(process.argv[2], JSON.stringify({
  extends: path.resolve('tsconfig.spec.json'),
  compilerOptions: { typeRoots: [path.resolve('node_modules/@types')] },
  include: [
    'src/app/services/spec/run.service.spec.ts',
    'src/app/services/game/run-telemetry.spec.ts',
    'src/app/services/api/player-api-admission.spec.ts',
    'src/app/models/guest-world.spec.ts',
  ].map(file => path.resolve(file)),
}));
JS
npm test -- --watch=false --progress=false --browsers=ChromeHeadless \
  --reporters=dots --ts-config="$focused" \
  --include=src/app/services/spec/run.service.spec.ts \
  --include=src/app/services/game/run-telemetry.spec.ts \
  --include=src/app/services/api/player-api-admission.spec.ts \
  --include=src/app/models/guest-world.spec.ts
```

Chrome Headless passed [25 focused cases](focused-karma.log). The older run-service callback manifest identifies its own historical revision. The current manifest includes the overlapping files after integration.
