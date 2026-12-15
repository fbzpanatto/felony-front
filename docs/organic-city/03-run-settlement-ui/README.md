# Angular recovery for a seeded settlement

With the authenticated WebGL2 development pilot enabled, the browser keeps the original run ID, settlement UUID and final request in memory. If the response is lost, the menu offers **Iniciar** to repeat the same request before a successor can open. Presses during an outstanding request share that request. The transport checks the receipt state and amounts before starting the successor.

The same run and authenticated session must still own a receipt to accept it. The game-over display also checks its world epoch. Menu recovery fetches the current server wallet before opening the next run. A definitive client-error response blocks successor admission in the current page. An ordinary reload follows server admission rules for an abandoned run. The old closing protocol stays available for unseeded runs.

From the game root:

```sh
sha256sum -c docs/organic-city/03-run-settlement-ui/source.sha256
npx tsc -p tsconfig.app.json --noEmit
npm test -- --watch=false --progress=false --browsers=ChromeHeadless --reporters=dots \
  --include=src/app/services/spec/run.service.spec.ts \
  --include=src/app/services/game/run-telemetry.spec.ts \
  --include=src/app/services/api/player-api-admission.spec.ts \
  --include=src/app/models/guest-world.spec.ts
```

The focused tests cover request immutability and coalescing, valid and incompatible receipts, verdicts after a relogin, the terminal rejection gate and the original end contract.
