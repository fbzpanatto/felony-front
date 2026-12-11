# Seeded development settlement receipt

Send a UUID as `settlementId` to `POST /runs/:id/end` to use a replayable settlement. The key belongs to the authenticated user and the original run in the URL. Send the same effective payload for retries. The server validates and normalizes the request before hashing it. It requires both position coordinates when sending final telemetry. Unknown top-level fields in the new request fail validation.

The run, final telemetry, bail, cash forfeiture and receipt commit together. After an ambiguous response, the same ID and payload return the previously committed response. Its wallet is the historical snapshot from that commit. A different ID or payload receives `RUN_ENCERRAMENTO_CONFLITO`. A corrupt or inconsistent receipt receives `RUN_RECIBO_INCOMPATIVEL`. The server accepts a first versioned end only for an active run with a compatible seeded descriptor. Calls without an ID retain the previous semantics, including seeded runs still using the older frontend. A run previously closed without a receipt returns `RUN_INATIVA`.

Disabling `RUN_START_V1` blocks new versioned admissions. Previously admitted seeded runs can still finish and recover their receipts. Keep the additive migration applied during rollback. The SQL downgrade refuses to remove populated receipt history. Quiesce writers before any manual downgrade on an empty receipt history. [Backend patch](backend.patch) · [Source hashes](backend-files.sha256)

From the game root, with MySQL Server, Node and installed backend dependencies:

```sh
python3 docs/organic-city/03-run-settlement/run.py ../felony-backend
python3 docs/organic-city/03-admission/run.py ../felony-backend
python3 docs/organic-city/03-pinned-descriptor/run.py ../felony-backend
```

The settlement fixture uses a temporary database bound to loopback and the authenticated Express endpoint. It races three identical normalized requests, retries after advancing to a newer run and tests a rollback on a forced receipt-write failure after the ledger would have changed. Additional assertions cover input validation, old clients, mixed-end concurrency, historical rows, ownership, incompatible receipts, and a server restart with the admission flag disabled. The fixture applies its migrations only to the disposable instance. Angular recovery is a separate increment.
