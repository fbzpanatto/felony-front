---
name: sonorizacao
description: Create or tune Felony Grid player vehicle engine audio (sonorização), including procedural combustion, induction, virtual gearing and alignment with speedometer readings.
---

# Sonorização

## Configure the vehicle

Use the vehicle ID and stock top speed from src/app/models/constants.ts. Edit its single entry in public/pvae/vehicle-audio.js. Angular and the AudioWorklet read this same native JavaScript module. The catalog type checks every vehicle ID.

- Choose the fallback engine family with voice. Shared fallback presets live in src/app/models/engine-audio.ts. A voice-only entry uses the original synthesizer until a dedicated profile is ready.
- For a dedicated sound, include transmission and timbre together. Their presence enables the procedural path automatically. Set idle and redline RPM once in transmission. Both the gearbox and DSP consume them, and the worklet derives its RPM parameter ceiling from the catalog. The Charger retains its historical timbre.maxRpm override because its synthesis ceiling differs from its shift envelope.
- Set forward redline speeds in m/s, reverse speed, light/full upshift RPM, downshift RPM and shift duration/load cut. At full throttle, a forward upshift occurs near gear redline speed times full upshift RPM divided by redline RPM, scaled by the tuned-to-stock speed ratio. Make every intended gear reachable at stock speed.
- Shape timbre with firing angles over 720 degrees, collector groups, pulse strength and width, manifold delays, exhaust resonances, intake bands and induction. Reuse shared firing patterns where appropriate. For example, compare the Ronin turbo, the Bavarian mechanical gear whine and the naturally aspirated Tofu. Keep aerodynamic wind in its speed-driven audio layer.

## Trace a change

src/app/services/game/hud-publisher.ts sends ground speed magnitude to the speedometer and signed longitudinal speed, accelerator, brake and tuning ratio to audio. The two speeds can diverge during slides. Multiply m/s by 3.6 for a straight-line check in km/h.

src/app/services/audio/procedural-engine.ts dispatches pedal demand and the catalog transmission profile. VirtualTransmission owns upshifts, kickdown, coasting, reverse and load cuts for every dedicated vehicle. public/pvae/charger-engine.js passes the vehicle ID to the shared DSP in public/pvae/charger-dsp.js. The audio service crossfades from the fallback when ready. Keep car-specific values in the catalog and change these consumers only for a new shared behavior.

## Verify

Run src/app/services/audio/virtual-transmission.spec.ts for launch, stock and tuned gear reachability, lift, power reapplication, reverse and downshift blips. It discovers procedural profiles from the catalog. Add a vehicle-specific assertion when a signature shift or sound needs one.

Render the DSP with node tools/audio/test-charger-dsp.cjs at 44.1 and 48 kHz. Check firing frequency, induction response, headroom and release. For a four-stroke piston engine, pulse frequency is RPM times cylinder count divided by 120. Use node tools/audio/test-charger-worklet.cjs to verify the native browser module chain. It checks the default voice live and renders each dedicated vehicle at its redline at both sample rates. For a refactor, compare deterministic PCM and gearbox traces on the same drive before and after. Report listening impressions separately from measurements.
