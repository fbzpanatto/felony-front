---
name: sonorizacao
description: Create or tune Felony Grid player vehicle engine audio (sonorização), including procedural combustion, induction, virtual gearing and alignment with speedometer readings.
---

# Sonorização

## Configure the vehicle

Use the vehicle ID and stock top speed from src/app/models/constants.ts. Edit its single entry in public/pvae/vehicle-audio.js. Angular and the AudioWorklet read this same native JavaScript module. The catalog type checks every vehicle ID.

- Include transmission and timbre together. The transmission also drives the car: src/app/services/powertrain-physics.ts reads its ratios, idle and redline for engine braking and the manual gearbox, so changing them changes handling and invalidates the drift recordings (npm run record:drift).
- voice only labels the engine family. Set idle and redline RPM once in transmission. Both the gearbox and DSP consume them, and the worklet derives its RPM parameter ceiling from the catalog. The Charger retains its historical timbre.maxRpm override because its synthesis ceiling differs from its shift envelope.
- Set forward redline speeds in m/s, reverse speed, light/full upshift RPM, downshift RPM and shift duration/load cut. At full throttle, a forward upshift occurs near gear redline speed times full upshift RPM divided by redline RPM, scaled by the tuned-to-stock speed ratio. Make every intended gear reachable at stock speed.
- Shape timbre with firing angles over 720 degrees, collector groups, pulse strength and width, manifold delays, exhaust resonances, intake bands and induction. Reuse shared firing patterns where appropriate. For example, compare the Ronin turbo, the Bavarian mechanical gear whine and the naturally aspirated Tofu. Keep aerodynamic wind in its speed-driven audio layer.

## Trace a change

src/app/services/game/hud-publisher.ts sends ground speed magnitude to the speedometer and the simulated powertrain to audio. The two speeds can diverge during slides. Multiply m/s by 3.6 for a straight-line check in km/h.

src/app/services/audio/procedural-engine.ts sends rpm and load to the worklet. Powertrain steps the one VirtualTransmission of the car at the fixed tick; the physics, the dial (PowertrainService) and the engine voice only read it. VirtualTransmission owns upshifts, kickdown, coasting, reverse and load cuts for every vehicle. public/pvae/charger-engine.js passes the vehicle ID to the shared DSP in public/pvae/charger-dsp.js. Keep car-specific values in the catalog and change these consumers only for a new shared behavior.

## Route a new sound

src/app/services/audio.service.ts has two buses. Connect anything heard on the road (engine, tyres, sirens, horns, hits) to `world`. Connect music, menu blips and workshop sounds to `master`. Only `world` feeds the echo in src/app/services/audio/tunnel-echo.ts, so a road sound sent to `master` stays dry inside tunnels.

The echo follows `AudioState.tunnel`. The open world reads `TownWorld.inTunnel`, which uses the mountain route's `structure` and the São Paulo spans that got a roof in `tunnelLiner`. Mountain challenges read the route's `structure`. On the way out only the send closes, so the tail rings off instead of being cut.

## Verify

Run src/app/services/audio/virtual-transmission.spec.ts for launch, stock and tuned gear reachability, lift, power reapplication, reverse and downshift blips. It discovers procedural profiles from the catalog. Add a vehicle-specific assertion when a signature shift or sound needs one.

Render the DSP with node tools/audio/test-charger-dsp.cjs at 44.1 and 48 kHz. Check firing frequency, induction response, headroom and release. For a four-stroke piston engine, pulse frequency is RPM times cylinder count divided by 120. Use node tools/audio/test-charger-worklet.cjs to verify the native browser module chain. It checks the default voice live and renders each dedicated vehicle at its redline at both sample rates. For a refactor, compare deterministic PCM and gearbox traces on the same drive before and after. Report listening impressions separately from measurements.
