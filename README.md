---
name: game3d_v2-agent-skill
description: Primary entry point and "skill" for any AI agent interacting with the game3d_v2 project. Read this to understand the project architecture and gameplay mechanics.
---

# 🤖 AI Agent Entry Point: Game3d_v2

> **ATTENTION AI AGENT:** 
> Read this file entirely upon starting a new session in this repository. This file provides the core context for the project, mechanics, architecture, and references to specialized documentation. Do not attempt to modify the project's logic without understanding the mechanics and architecture outlined here.
> 
> **CRITICAL DIRECTIVE (User Rules):** Everything described here is meant to guide you through the project, but **always verify that what is written is actually implemented**. This ensures nothing slips through and that the documentation and the code stay 100% aligned. Do this check the first time you load the context. If you change something in the code, you must document it and fix the related `.md` file, **but only at the end of the chat session**, only when the programmer (user) says something like: *"vamos encerrar por hoje, atualize a documentação"* ("let's wrap up for today, update the documentation").


## 🎮 Project Overview & Core Game Concept

**Game3d_v2** is a browser-based 3D game built with Angular 18.2 and Three.js (r185).

The game is heavily inspired by the high-stakes police pursuits of *Need for Speed: Most Wanted*, but reinvented with a unique perspective and survival/roguelite-style progression.

### Core Mechanics & Gameplay Loops

*   **Camera & Perspective:** 
    *   **Isometric view.** Provides a clear view of the surroundings for tactical driving and evasion.
*   **Map & Environment:**
    *   **Infinite Conveyor-Belt Environment.** The map is endless and dynamically generated as the player drives, creating a continuous "run" rather than a static open world.
*   **Core Action (The Loop):**
    *   **Police Pursuits.** Intense, relentless police chases. Evasion and outmaneuvering law enforcement is the primary gameplay driver.
*   **Vehicle Mechanics (Grand Theft Auto style):**
    *   Players can **steal cars**, seamlessly **enter/exit vehicles**, and dynamically **switch between cars** during gameplay.
*   **Garage System (Safehouses) & CarDex:**
    *   Players can purchase garage slots which serve as physical safe havens to store and safeguard stolen vehicles (`StoredVehicle` instances). 
    *   The **Garage App** is used to manage these physical cars and apply upgrades (Frontier Points) to specific instances.
    *   The **CarDex** is a separate system acting as an encyclopedia that tracks the 30 base models (`#001` to `#030`) the player has unlocked/driven, displaying only factory-default specs.
*   **Progression & Territory:**
    *   **Border Checkpoints.** For every 1km driven further away from the player's starting point, a border checkpoint must be conquered, acting as milestones and escalating the difficulty or changing the environment.

---

## 🏗️ Architecture & Development (Angular + Three.js)

*   **Framework:** Angular 18.2 (`angular.json`, `package.json`).
*   **Language:** TypeScript 5.5 (`tsconfig.json`).
*   **3D Engine:** Three.js r185 (`package.json`).
*   **Dev Server:** Run `npm start` or `ng serve` to spin up the local environment.

> [!TIP]
> When modifying 3D scene objects, always verify memory management (disposing geometry/materials) to maintain performance in the infinite environment.

---

## 🔌 Backend ↔ Frontend Integration

The game has its own backend (`felony-backend`, sibling repository — Node 22 + Express 5 + MySQL + TypeORM schema-only, `synchronize: false` always). It is the **source of truth** for everything a player must not be able to tamper with through DevTools: balance, progression, business-rule catalogs and reward grants. The frontend keeps a full **offline mode**: without login (or without a server), the game runs as before, with no persistence.

### How the frontend connects to the API

*   `environments/*.ts` → `apiUrl`; `app.config.ts` → `provideHttpClient(withInterceptors([authInterceptor]))` + `APP_INITIALIZER` (catalog → session → hydration).
*   `services/api/auth-api.service.ts` and `services/api/player-api.service.ts` — plain HTTP (contracts in `services/api/api.types.ts`).
*   `interceptors/auth.interceptor.ts` — attaches the Bearer token; on a 401 outside `/auth` it does 1 refresh (httpOnly cookie `felony_rt`) and retries the request.
*   `services/auth.service.ts` — session (access token in memory only); `services/catalog.service.ts` — API catalog with an **offline fallback** to the local `CONFIG`; `services/player-sync.service.ts` — hydrates server progress on boot/login; `components/auth-panel/` — login/registration in the menu with an ONLINE/OFFLINE badge.

### ✅ Done (tested E2E: curl + headless Chrome via CDP, 2026-09-21)

**Phase 1 — Server-authoritative foundation:**
*   Full auth: register/login/refresh (rotation) /logout/me. Access JWT 15 min, opaque refresh token hashed in the database.
*   Catalogs seeded in the database (30 VehicleSpecs, CarDex, tires, 100 frontier missions generated from the primes, `game_rules`, normalized lookup tables) and served via `GET /catalog*` — the frontend `constants.ts` became a cache/fallback, not the source.
*   Wallet in **cents** with an **append-only ledger** (`wallet_transactions`, resulting balance per row, `FOR UPDATE` lock on every mutation). Vault deposit via the API.
*   Garage: store/discard/activate vehicle (ID generated by the server), upgrades with FP (cost/cap validated on the server, effective spec computed there), progressive slots, tires, properties with **spatial revalidation on the server**.

**Phase 2 — Runs & anti-cheat:**
*   Each match is a `game_run` (`POST /runs`, tick every ~5 s, `end`) — every in-game economic gain is tied to it in the ledger (`run_id`).
*   **Distance FP and frontier missions are granted by the server**: it computes the distance from home (the client never sends distance) and validates the **plausibility** of the movement against the vehicle's effective spec (teleporting earns no credit — the position anchor does not advance on an implausible tick; `suspicion` is counted on the run).
*   Economic events reported with clamps in `game_rules` (drift, wrong way, near miss, run-over) and the **bus computed on the server** (fare × boardings; combo with a strict sequence + minimum interval between stops).
*   **Update 2026-10-08 (pursuit balance):** run events now also include `speed` (high-speed bonus), `escape` (escape bounty, ledger `escape_earning`, rejected above $2,000 or within 10 s of the previous escape) and `takedown` (police takedown, fixed $75, ledger `takedown_earning`, rejected above $75 or above 16 per batch). Both count in the same per-run earnings budget. Frontend: `services/api/api.types.ts` (`ApiRunEvent`), `services/run.service.ts` (pending-cash add/subtract lists).
*   **5% vault bail computed on the server** when busted (the frontend shows an estimate and reconciles with the response).
*   Frontend: `services/run.service.ts` (runId, event queue, balance reconciliation without "flashing" the HUD via `pendenteCash`/`pendenteBanked`); hooks in `game-loop.service.ts` and in the `services/game/*` modules — events are enqueued by `economy.ts`, `wave-heat.ts` and `vehicle-collisions.ts` (open/close the run, tick in the loop, enqueue events, deposit with runId); `mission.service.concluirDoServidor()`; `garage.service.aplicarPfServidor()`.

### ⬜ To do (agreed order)

1.  **Phase 3 — Stripe (scaffold first, keys last)**: copy from the reference project (`calc/node-api`) the `stripe.service/controller/routes`, webhook idempotency (`stripe_webhook_events`) and the `Entitlement` concept — **with `expires_at` for the x2 potion** and **permanent for special cars**. The server will query the active entitlements when computing rewards.
2.  **Phase 4 — WebSocket/Multiplayer**: `socket.io` with the same JWT in the handshake; the run telemetry (5 s tick) is a natural candidate to move to the socket channel. Physics authority to be decided (hypothesis: server validates, client simulates).
3.  **Smaller pending items**: Google login (copy `google.service.ts` from the reference project); "dev mode" endpoint/flag (account with resources for testing); timing attack for email enumeration at login (compare against a dummy hash).

> [!IMPORTANT]
> **Phase 3 (Stripe) resume point** — the analysis of the `calc/node-api` reference is done (2026-09-21), **no line of code written yet**. When resuming:
> *   Patterns to copy from the reference: `stripeClient` only instantiated if there is a `secretKey` (`env.stripe.habilitado` degrades gracefully → 503); `resolvePriceId` accepts `price_` or `prod_`; **customerId NEVER comes from the request** (always from the database via the JWT); the webhook uses `registrarEventoSeNovo` (INSERT IGNORE) + `liberarRegistroDeEvento` (only on the failure path).
> *   ⚠️ felony-backend's `app.ts` **does not capture `rawBody`** in the `express.json()` `verify` — without it the webhook cannot validate the signature. Add it before handleWebhook.
> *   **Not a 1:1 copy**: calc sells a *subscription* (`mode: 'subscription'`); the game sells a **one-time payment** (`mode: 'payment'`). Store items = lookup table `store_items` (code, duration_min nullable, vehicle_type nullable) + seed `pocao_x2`; game entitlement: `user_id + item_id + origin ('stripe:<session_id>', unique) + granted_at + expires_at`; main webhook: `checkout.session.completed`.
> *   Hook to create: `entitlementsAtivos(userId)` queried by `run.service` when computing rewards. **Pending game-design decision: which earnings the x2 potion doubles** — do not apply a multiplier before deciding that.
> *   Dev servers: backend `:5000` (plain tsx, no watch — restart by PID after editing; log in `/tmp/felony-api.log`), frontend `:4200` (`npm start`).

### Accepted residual risks (documented in the backend README)

*   Drift/wrong way/near miss: value reported by the client (physics is not simulated on the server) — mitigated with per-event caps + an auditable ledger.
*   Bail depends on the reason reported by the client (an evasion yields no gain, it only avoids a loss).
*   Spatial validation of properties covers distances; "being on an avenue" is still client-only (the server does not know the procedural map).

---

## 📈 Performance & measurement (dev-only)

Everything here is measurement tooling. None of it ships to players, and none of it costs anything when disabled.

### In-game probe (`src/app/models/perf-probe.ts`)

Zero dependencies (imports neither Angular nor Three.js). Turn it on without rebuilding:

* open the game with `?perf` in the URL, or
* `localStorage.perf = '1'` and reload, or
* `perf.on()` in the browser console (`perf.off()`, `perf.report()`, `perf.reset()`, `perf.save()`).

While on, it draws an overlay (fps, cadence, loop work, jank, draw calls, live geometry/texture counts, per-subsystem cost) and logs a `console.table` every 5 s. To capture data, play and then run `perf.save()` — it downloads `perf-<timestamp>.json` with three parts:

| Part | Contents |
| :--- | :--- |
| `meta` | schema, timestamps, viewport/DPR, and a scene inventory: objects, lights, shadow casters, `BatchedMesh`/`InstancedMesh` counts, shader programs, drawing-buffer size **and the GL renderer string** (which GPU actually drew) |
| `windows` | one record per 5 s: real `fps`, frame cadence (`gap`), loop work (`work`), jank counters, draw calls, triangles, live geometries/textures, cost per subsystem |
| `slowFrames` | one record per frame whose cadence exceeded 16.7 ms, carrying the per-subsystem cost **of that specific frame** |

`gap` vs `work` is the distinction that matters: `gap` is the interval between frames (what the player feels as fps and stutter), `work` is what the game loop spent. When `work` fits the budget but `gap` does not, the loss is **outside** the loop — browser paint of the DOM HUD, GC, or rAF scheduling.

`perf.phases()` runs the resolution experiment by itself (20 s normal → 20 s at 15 % resolution → 20 s normal) and saves the JSON at the end.

### Headless harnesses (`tools/perf/`)

Scripts live in subfolders of `tools/perf/`: `benchmarks/` (session, drive, profile, micro, draws, programs, subs, marginal), `city/` (ab-*, verify-body-material, city-atlas), `audio/`, `probes/`, `traffic/`; `city.cjs` stays at the top. Node scripts that drive Chrome through the DevTools Protocol — no extra dependency, no extension. They open `http://localhost:4200/?perf`, optionally hold the accelerator key, and print the summary. Start the dev server first (`npm start`).

| Script | Question it answers |
| :--- | :--- |
| `session.cjs` | Baseline: fps, cadence, work, per-subsystem cost, draw calls, scene inventory |
| `drive.cjs` | Same, but driving for N seconds; prints the worst frames with per-subsystem cost and the time not covered by any timer (GC/HUD/browser) |
| `profile.cjs` | CPU profile (DevTools `Profiler`) ranked by self time — names the functions that eat the frame |
| `micro.cjs` | Splits the scene render: `updateMatrixWorld`, draw submissions, and the remainder (traversal/culling/sorting) |
| `draws.cjs` | Draw calls per frame, per material, with the material keys resolved |
| `programs.cjs` | Program switches, shader compiles, texture binds, matrix uploads per frame, and which material triggered each switch |
| `subs.cjs` | Whether the cost is per draw call or per instance (`multiDraw*` vs `drawElements*`) |
| `marginal.cjs` | Marginal cost per draw call, by hiding chunk groups in three steps |
| `ab-*.cjs` | A/B in a single session: the harness undoes a code change at runtime, measures, redoes it and measures again. `ab-batch-flags`, `ab-matrix-freeze`, `ab-chunk-visibility`, `ab-material-unify`, `ab-traffic-lights` |
| `verify-body-material.cjs` | Automated 1:1 check of the shared car-body material: undamaged vehicles share it, a damaged one clones it, the damage formula still matches exactly |
| `city.cjs` | Inventory of the scenario by material (batches/instances/vertices per chunk), instances per chunk with the quadrant builders, facade height, **the layer-overlap invariant** (building×tree, building×reserved surface, prop×facade, with the offending pieces named) and **occlusion of the player by real facade boxes** (camera→car ray against world-space AABBs, extracted vertex by vertex), frame cost (with `buildChunk` p95), and screenshots into `tools/perf/out/` |
| `ab-city-batches.cjs` | A/B of the cost per city batch and per instance: hides batches (or instances) at runtime with the car parked, so only visibility changes — that is the ceiling for consolidating material lots |
| `test-probe-*.cjs` | Headless tests for the probe itself |
| `test-engine-audio.cjs` | A/B of the player engine sound: runs the new model (`models/engine-audio.ts`) against the old engine transcribed from 533e9c6 over the same driving trace — per-frame note jumps, shift depth, frozen-state frames, throttle response, idle, determinism, allocation |
| `ab-engine-sound.cjs` | Same A/B but in the real game (headless Chrome): re-injects the old engine into the live audio graph, samples the automation that reaches the AudioParams, measures the real output RMS and the per-frame CPU cost, and records the audio of both phases into `tools/perf/out/` |

The probe tests need a CommonJS bundle of the probe:

```bash
npx esbuild src/app/models/perf-probe.ts --bundle --format=cjs --platform=node --outfile=tools/perf/probes/probe.cjs
node tools/perf/probes/test-probe-json.cjs
node tools/perf/probes/test-probe-gap-work.cjs
node tools/perf/probes/test-probe-phases.cjs
node tools/perf/probes/test-probe-basic.cjs
```

The engine-sound test needs a CommonJS bundle of the engine model (the browser A/B does not — it drives the real game):

```bash
npx esbuild src/app/models/engine-audio.ts --bundle --format=cjs --platform=node --outfile=tools/perf/audio/engine-audio.cjs
node --expose-gc tools/perf/audio/test-engine-audio.cjs     # pure model, 19 checks
node tools/perf/audio/ab-engine-sound.cjs [seconds]         # real game + recording in tools/perf/out/
```

Caveats: the scripts assume Chrome at `google-chrome` on Linux and set `__NV_PRIME_RENDER_OFFLOAD` / `__VK_LAYER_NV_optimus` so measurements land on the discrete GPU — adjust or drop those on other setups. They are diagnostic only; nothing in the game imports them. Each of them kills its own Chrome tree at the end (`pkill -f` on the profile directory): orphaned renderer/GPU Chromes keep burning CPU and once turned into a 4.4 to 8.2 ms variance on the same scene.

### What has been measured (and what was ruled out)

The frame budget at 60 fps is 16.7 ms. These numbers come from this machine.

| Finding | Evidence |
| :--- | :--- |
| City cost is **per batch**, not per triangle | hiding batches with the car parked (`ab-city-batches.cjs`): each `BatchedMesh` costs ~4 µs per frame in the Three.js path, plus ~0.1-0.3 µs per instance. With 1089 batches that was ~4-7 ms/frame |
| Consolidating materials pays off: 1089 → 398 batches | `city.cjs`: batches per chunk 15-26 → 6-9 (median 8), scene objects 2523 → ~1700, draws 253 → ~170-197, shadow-casting objects 657 → ~350, `post.scene` 6.8 → ~4.8-5.2 ms |
| Car occlusion: **0 blocked samples** — and the instrument that said so was blind | `city.cjs`: the test extracted the box with `b.geometry.boundingBox` (on a `BatchedMesh`, the union of every geometry in the buffer — 0.5 m) and filtered by semantic keys (`facade_`, `marble$`) that the consolidation no longer used: it measured against an EMPTY set. Fixed: per-instance box **vertex by vertex** (`getGeometryRangeAt` + positions), the same as the overlap invariant. The honest result is still **0 of 33 samples** — the per-quadrant height cap (5/11/26 m) and the slice-1 setback solve it. |
| Layer overlap invariant: **0 overlaps in 49 chunks** | `city.cjs`: 7,859 instances classified by layer (floor/building/furniture/tree/reserved surface) published by CityService in `batchMesh.userData.layers`; the harness counts building × tree, building × reserved surface and furniture × building. First measurement of slice 1: **612** (581 tree-in-building, 28 prop-in-facade, 3 building-in-court) |
| Detail inside a batch is free per frame; a new batch is not | `ab-city-batches.cjs` in the same session (slice 1): **6.87 µs per batch/frame** and **~0 µs per instance/frame**. Slice 1 added 1,182 instances with no measurable frame cost |
| Post-processing is negligible | full-screen passes cost **0.07 ms** (`post.scene` 10.83 ms of `gfx.render` 10.91 ms) |
| The cost is **not** pixels | shrinking the render target 45× (1304x703 → 195x105) moved the scene render from 8.78 ms to **8.81 ms** |
| The cost is **not** draw count or triangles | ~86 GL draws and ~21k triangles per frame; hiding every chunk saved ~6 ms while the draw count barely moved, and frame time correlates *negatively* with draw calls |
| The cost is **not** material count | forcing every city batch onto one material changed the render by **~0 ms** |
| The chunk treadmill is not the cause | `city.buildChunk` ≈ 1.2 ms, and in a 35 s drive only **1 of 400** slow frames involved a build or a dispose |
| The simulation is cheap | city + police + traffic = **1-3 ms** (a police chase costs 0.2 ms) |
| The render dominates | `post.scene` ≈ 7-13 ms, spent as CPU work inside the renderer's per-object path |
| GPU identity does not change it | the same scene render costs the same on the Intel UHD iGPU and on the GTX 1650 via PRIME offload — the bottleneck is CPU |
| On this laptop PRIME offload **hurts** | 60 fps on the iGPU vs ~42 fps offloaded: the cross-GPU copy lands outside the loop (~13 ms/frame vs ~3.7 ms) |

What came out of it: opaque batches without `perObjectFrustumCulled`/`sortObjects` (−1.4 ms), frozen chunk matrices (−0.7 ms), plus fixes that were about **fidelity rather than speed** (order-preserving array removals in city/police, livery geometry served from `geoCache` instead of leaking a `PlaneGeometry` per truck).

Still open, with measured ceilings: the per-draw CPU cost inside three's batched path. Instancing the traffic-light props measured ≈1.67 ms (high variance across phases); batching across chunks is estimated at 2-3 ms but needs capacity management for the `BatchedMesh` instances. Neither is implemented.
