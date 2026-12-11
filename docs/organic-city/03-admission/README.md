# Backend run start admission on the legacy world

The existing `POST /runs` accepts the old request and returns `{runId}`. Existing clients keep their origin. New starts through either protocol advance `runStartGeneration` for the authenticated user. The current generation is available in `GET /player/state`.

The development opt-in `RUN_START_V1=1` accepts `{admissionVersion: 1, requestId, expectedGeneration, mode?, vehicleInstanceId?}`. The server selects the legacy world and origin (0,0). Admission returns the run ID, committed generation, current state, world schema and origin. Retry with the same request UUID, generation and normalized vehicle and mode. A replay returns the existing row, including an ended state after a newer start. A different payload using the same key conflicts. A new key with a stale generation yields HTTP 409 and the current `runStartGeneration`. The client must treat that conflict as a rejected start intent.

Apply additive migration `1795699666843-RunStartAdmission` before a backend update. Keep opt-in turned off while any backend instance still runs older code. Disable the flag to stop new v1 admissions while retaining existing replays, history and generation accounting. The migration guards reverse operations once any run generation has been committed. Legacy rows keep their stored coordinates and have no generation retroactively assigned. Run history stores the idempotency binding, so retention changes must preserve it.

The wallet row serializes start, tick, end and run-associated deposit for the same user. A request with invalid ownership or stale generation sends no wallet debit, abandonment or new run. The flag is forced off in production. This increment exercises server admission only. Angular adoption, organic descriptors, settlement idempotency and geometry-dependent rewards belong to later work.

## Reproduction

From the game root run `python3 docs/organic-city/03-admission/run.py ../felony-backend` with Node dependencies and local MySQL Server installed. The fixture allocates its own ephemeral ports and creates its own authenticated account and database. It copies the source tree, applies migrations and starts the actual Express application. The test exercises duplicate, conflicting and concurrent requests, historical and current legacy starts, wallet forfeiture, stale run mutations and restart with the feature disabled. It uses only its disposable SQL data directory. The Node backend type check and unit suite are `npm run checar-tipos` and `npm test` from the backend root.

The [patch](backend.patch) isolates this increment against the existing working tree. From the backend root use `sha256sum --check ../game3d_v2/docs/organic-city/03-admission/backend-files.sha256` to identify the nine reviewed files.
