---
name: sonorizacao
description: Create or tune Felony Grid player vehicle engine audio (sonorização), including procedural combustion, induction, virtual gearing and alignment with speedometer readings.
---

# Sonorização

## The engine model

Every vehicle uses one model, public/pvae/pipe-engine-dsp.js, which simulates the air. Each cylinder sends its own pressure pulse down its own pipe, through collector, silencer and tailpipe. A catalog entry in public/pvae/vehicle-audio.js names its voice in `pipes`. The voices live in public/pvae/pipe-engine-fours.js, -sixes.js, -eights.js, -work.js (motorcycles and diesels) and -voices.js (Bavarian, Deora II, Mach 6). The old stored-wave engine repeated one cycle exactly, sounded like a videogame, and was deleted.

The Bavarian carries three sounds while the owner chooses: `pipeSound` picks one by number and `bavarianSound` sets it (1, the M3 GTR with singing gears, is the default). Ask before deleting the losers.

What made the pipe model stop sounding synthetic, in order of effect:

1. Pressure-dependent speed inside the pipes (`Pipe.crack`, `steepness`). Strong pulses turn into shocks, so full throttle rasps and a closed throttle goes dull with no filter or extra layer. Without it the note is dull and the only brightness left is hiss.
2. Every burn differs a little in strength and timing (`scatter`, `jitter`), more at idle and on the overrun.
3. Noise is born where air moves fast and pulses with the flow. A constant hiss layer sounds like a fan.
4. Gear whine stays well below the exhaust, wobbles with the shaft and changes note per gear. A clean sine louder than the engine is the strongest videogame cue. When a recording shows loud straight-cut gears, use a chord of several partials that each swell and drop on their own (`gears.chord`), never one steady tone.
5. An upshift must stumble (`SHIFT` in pipe-engine-dsp.js). The drive leaves for about 0.11 s, the note goes 8 to 12 dB down and dull but never silent, the revs sink 10 percent under the next gear, and then the driveline snaps back and rocks about 13 times a second. A 0.05 s gap sounds like no gap at all. `makeup` raises the level when the throttle closes, so it must wait during a shift or it fills the gap right back up.
6. A closed throttle at speed is a rough burble, not a quiet copy of full throttle. Random stray burns (`overrun.stray`) blur the harmonics, with pops on top. The owner loves these pops and wants them obvious: a burst of a dozen bangs in the first second after a lift, each 3 to 6 times above the burble, then a few stragglers. Quiet the burble (`mix.closed`, `overrun.strength`) before raising `pop`, or the bangs drown.

## Match a recording

Ask the owner for a recording and measure it before tuning by guess. The first pipe version followed theory alone and came out far too bright, with no burble.

1. Measure in the page with Web Audio and keep only the numbers. Never save the recording or put any of it in the game, unless the owner asks for that recording itself, as with the thunder.
2. Track the revs from the half-orders, then average by rev range: third-octave levels, level of each half-order, and harmonic peaks against the floor between them. Measure full throttle, lift and shifts apart.
3. When revs climb fast, warp each window in time until the notes stand still before reading any level. Plain spectra smear every line above the first few.
4. Look for lines that keep their pitch across a gear change. They follow road speed: straight-cut gears after the gearbox (`gears.chord`), often as loud as the exhaust in a race car. Divide them by the revs to get one constant ratio per gear.
5. The strong orders reveal the crank. Orders 1.5, 2.5, 4, 5.5 and 6.5 mean a cross-plane V8 with banks heard apart. Order 2 far above the rest means a flat-plane V8 with one bank near the microphone. Orders 4 and 8 alone mean fully mixed banks.
6. Take the same measures from the DSP and let a random search move the pipe lengths, `mouth`, `cabin` and `burn` values inside physical limits. Fit lift afterwards with `overrun` alone, since it does not touch full throttle.
7. Keep loudness and kurtosis in the search score. Without them it hides errors by crushing the signal in the limiter.
8. An onboard recording is dark: above 1 kHz it falls by 6 to 7 dB per octave. The `cabin` values hold that colour. Its microphone also levels the volume, so keep the lift quieter in the game than in the recording.

Traps already hit:

- Remove slow pressure before the limiter, not after. Otherwise steady gas flow eats the headroom, high revs go quiet and every lift thumps.
- Never start a pulse with the valve already open (`late` below zero). It clicks at idle.
- Keep intake trumpet and airbox resonances apart from each other and from the firing note at cruise, or one note booms.
- `crossover` cancels the single-bank note. Low values make a flat-plane V8 sound like two four-cylinder engines, and high values erase the burble of a cross-plane one.
- After a shift the gear number changes at once and the revs lag. Let the gear chord keep its own climb for that moment, or it chirps.
- The race car and the recording may carry different engines. Follow the recording the owner chose and tell them.
- Render in blocks shorter than the shortest pipe. One large per-sample function cost about twice as much.
- .gitignore hides public/pvae except named files. A new module left out of the list never ships, and then no car has an engine sound.
- Catalog fields feed physics too: src/app/services/powertrain-physics.ts reads `transmission` and the `turbo` number of the entry. Keep both when only the sound changes, or the drift recordings stop matching.

## Configure the vehicle

Use the vehicle ID and stock top speed from src/app/models/constants.ts. Edit its single entry in public/pvae/vehicle-audio.js. Angular and the AudioWorklet read this same native JavaScript module. The catalog type checks every vehicle ID.

- The transmission also drives the car: src/app/services/powertrain-physics.ts reads its ratios, idle and redline for engine braking and the manual gearbox, so changing them changes handling and invalidates the drift recordings (npm run record:drift).
- voice only labels the engine family. Set idle and redline RPM once in transmission. Both the gearbox and DSP consume them, and the worklet derives its RPM parameter ceiling from the catalog.
- Set forward redline speeds in m/s, reverse speed, light/full upshift RPM, downshift RPM and shift duration/load cut. At full throttle, a forward upshift occurs near gear redline speed times full upshift RPM divided by redline RPM, scaled by the tuned-to-stock speed ratio. Make every intended gear reachable at stock speed.
- List the real firing order, bank and primary length of each cylinder, then secondary, tail and trumpet lengths in meters. Research the crank type and firing order before writing them.
- For a supercharged `pipes` car, add `blower` to the voice (`Blower` in public/pvae/pipe-engine-parts.js). Pitch is crank speed times `ratio` times `lobes`. Measure it: a supercharged Northstar whines at 13.3 times the crank, almost a pure tone, 5 to 10 dB under the whole sound at full throttle and about 20 dB under when lifted. A guess of 6 times the crank sounded like a second engine. The bypass valve closes the whine with the throttle, and each breath of a cylinder makes it tremble. The Deora II is the reference.
- For a car with a jet turbine, add `turbine` to the voice (`Turbine` in public/pvae/pipe-engine-parts.js). It has its own shaft: the whistle climbs for about a second under throttle and slides down after the lift, and it does not jump with the gears. In the Mach 6 recording (youtube.com/watch?v=bb1h0uBwzjw) the main line runs from 2000 to 2900 Hz, 15 to 20 dB under the whole sound, with companions at 0.77 and 2.45 times it and a wide roar up to 10 kHz. Shake the pitch by about half a percent, or it sounds like a synthesizer. Too much of the high companion makes the lift as bright as full throttle and fails the test.
- Compare the dial of the recording with the note that is heard. In that video the engine turns at half the dial. `pace` in the voice sets this ratio without touching the gearbox.
- The owner called the first Mach 6 voice very poor, although it matched its recording band by band. It was 6 dB quieter than the Bavarian to the ear (A-weighted), its note was an octave too low and nothing happened when the throttle moved. Before showing a voice, compare its A-weighted level with the Bavarian at full throttle and on the lift.
- What made the second version striking: `pace` 0.92, so the firing note climbs past 550 Hz; a cross-plane crank, whose uneven half turns fill the scream with close lines like the film car; and three turbine events. `boom` punches when the throttle opens, `crackle` tears the hot jet and `flutter` beats the air back after the lift. All three come from one follower of the throttle (`settled`), so each gear change also gets a small punch.
- Keep `boom` low. At 6 it took nearly all the energy below 80 Hz, which small speakers cannot play. At 1.7 the punch spreads up to 1000 Hz and sits about 5 dB over steady full throttle.
- With `pace` near 1 there are twice as many burns per second, so halve `popChance`. If the closed throttle stays loud, lower `overrun.pump` first: it feeds a boom near 125 Hz.
- When a search over the voice scores a held note, set the turbine's `spool` and `settled` to their resting values first. Otherwise each score has to wait two seconds of sound for them.
- Fit in two passes: full throttle first (pipes, cabin, roar), then the lift alone (`overrun`, `mix.closed`, whistles). A single score over third octaves throws the whistle away, so score its line on its own.
- Put the checks of test-pipe-engine.cjs in the search score from the start (firing note 15 dB over its neighbours, quiet shift gap, bangs after a lift). A fit made only from the recording failed three of them. If the shift gap stays loud, lower `overrun.linger`. If the bangs drown, raise `mix.closed` and lower `overrun.stray`.

## Fit a whole fleet

All 33 remaining engines were fitted in one session. What worked:

- Find the real engine first, and ask the owner when the car in the game mixes two. Firing order and crank come from the engine, never from the search: only pipe lengths, silencer, cabin and overrun move.
- One search score for every car: third octaves, the floor between the notes, the half-orders, loudness to the ear equal to the Bavarian, and lift 6 dB under full throttle. Four rounds of 55 s per car, five cars at a time. The first round gives most of the gain.
- Read the recording at several speeds and drop windows where the revs are uncertain. A stock car filmed from the cabin is dark; that is the car, not an error.
- The engine answers a command about 35 ms late. Shift the measurement by that much, or the high orders are read off their peak.
- Recordings level their own volume. After the fit, set `mix.closed` so that full throttle is at least 1.6 times the lift at redline.
- `turbo` adds spool, whistle, rushing air and the sigh or flutter after a lift (`chop` for cars without a blow-off valve). `cam` is VTEC. `knock` is diesel. `shift` sets how long an upshift cuts and how loud it returns: 0.05 s for a superbike, 0.25 s for a truck.
- A new module in public/pvae must match `pipe-engine-*.js` in .gitignore and join the list in tools/audio/test-charger-worklet.cjs.

## Trace a change

src/app/services/game/hud-publisher.ts sends ground speed magnitude to the speedometer and the simulated powertrain to audio. The two speeds can diverge during slides. Multiply m/s by 3.6 for a straight-line check in km/h.

src/app/services/audio/procedural-engine.ts sends rpm, load and gear to the worklet. Powertrain steps the one VirtualTransmission of the car at the fixed tick; the physics, the dial (PowertrainService) and the engine voice only read it. VirtualTransmission owns upshifts, kickdown, coasting, reverse and load cuts for every vehicle. public/pvae/charger-engine.js builds the voice from the vehicle ID and plays it in stereo. Keep car-specific values in the catalog and change these consumers only for a new shared behavior.

## Pops that spit fire

Every exhaust pop after a lift also throws fire from the real pipes of the car. The voice writes the strength of the pop in `popped`, the worklet posts it, and `ProceduralEngine` hands it to [afterfire.ts](../../../src/app/services/graphics/afterfire.ts). A car that gains `overrun.popChance` therefore gains the fire with no other change. The owner wants this on every car where it is realistic and does not need to be asked.

- A new engine model must write `popped` too, with about 1 for its strongest pop. Never draw extra random numbers for it, or the sound changes. Compare the samples before and after.
- `popsExhaust` in public/pvae/vehicle-audio.js tells which cars pop. The extra bangs of the drift trial only show fire on those.
- Give a pop only to a car that would do it: carburettors, race engines, anti-lag turbos and tuned exhausts. Leave it out of quiet family cars, trucks and electric cars.

## Tyres sliding on asphalt

`public/pvae/tyre-squeal-dsp.js` simulates the four tyres. `readSlide` in src/app/services/audio/tyre-squeal.ts turns the car into how fast each axle rubs over the road, and src/app/services/audio.service.ts feeds it while `skid` is true. It runs for every car, because one car alone would cost more code and the same processing. The `realTyres` switch of the DEV panel brings the old hiss back to compare.

The old sound was filtered noise at one level, and that is what read as arcade. The owner then rejected three versions: one with extra notes above the main one (too shrill), a quiet one 1 dB under the engine to the ear (barely heard), and one with a rubber roar and low groan at 11 dB over the engine (dirty, competing with the engine). The current one follows youtube.com/watch?v=JcHQV8nL2b0, the owner's main reference, a clean isolated screech:

1. It is a clean note near 1000 Hz. All tyres stay in one bunch, within about 10 percent of each other.
2. Between the partials there is almost nothing: 25 dB down at 1.4 kHz and 30 to 40 dB down below 700 Hz. Low rumble and wide noise are what the owner calls dirty. Strong cycle-to-cycle changes in level fill the lows too, so keep them near 10 percent.
3. The octave sits 7 to 8 dB under the note (`OCTAVE`) and the third partial about 15 dB under (`THIRD`). An octave as loud as the note sounds shrill.
4. The note never holds still. Level moves by 5 to 10 dB about 16 times a second, and pitch by about 5 percent.
5. Every slide starts about a quarter lower and climbs onto its note in a tenth of a second (`RISE`).
6. Loudness: slightly under the engine by level, which the ear hears as about 2 dB over it because the note sits where hearing is sharpest. Compare both with A-weighting on the same slide.

Traps already hit:

- `drifting` turns off for a moment when the car changes sides. Close the sound slowly and let the pitch climb, or every transition has a hole.
- A countersteered front wheel rolls almost freely. Use `slipAngle + steer` for the front axle, or it screams through a clean drift.
- Compare the tyre with the engine in the same band. The Bavarian is strong from 500 to 1000 Hz and hides a tyre that looks loud enough on its own.
- Freesound 614627, tagged as tyres, is a hot water bottle on tiles. Read the description before measuring.

Check with node tools/audio/test-tyre-squeal.cjs.

## Speed sounds and the engine in a drift

The published game plays them at their starting level. The DEV panel (Velocidade tab) has a slider for each, defined in src/app/services/game/speed-feel.ts. The owner tunes the levels by ear and sends the numbers back.

- src/app/services/audio/wind.ts: four layers of stereo noise with unrelated channels, shaken by slow random gusts. Noise above 2.5 kHz makes wind a hiss, so keep the weight between 150 Hz and 2.5 kHz. Target about -39 dBA at 60 km/h, -26 at 100 and level with the engine at 140 (measured on `world`). In a slide the wind gets louder and moves to the side that meets the air. A whistle through a very narrow filter loses most of its energy and needs a gain near 4.
- src/app/services/audio/passing.ts: predicts when a car passes and schedules the whoosh so its peak lands on that moment. Walls, rails and posts come from the `solid` lookup in `AudioState`.
- src/app/services/audio/drift-engine.ts: the owner felt the energy drop when a drift starts, because speed effects fade as the car slows. The engine now strains with angle and speed: more load and revs sent to the voice, plus level, low shelf, uneven clipping and exhaust bangs on `engineBus`. In a real slide the load is already full, so level and grit do most of the work: about 5 dB at full throttle and 7 dB at part throttle. Let the strain go slowly, or each change of side cuts the roar. The dial and the physics keep the real revs.
- Measure loudness with A-weighting on a tap of the bus while the game frame is frozen. Two game browsers at once fill the 4 GB of the GTX 1650 and lose the WebGL context, so run one at a time.

- src/app/services/audio/engine-scream.ts: the owner wants every engine to sound close to blowing up, whatever its power. A level follower drives each voice to the same strength before the distortion, so a weak hatchback screams as hard as a race car. What reads as "about to break": tearing distortion, a tremble at 40 to 70 Hz tied to the revs, and the limiter cutting and banging about 15 times a second. Keep the throat under 2 kHz: with more than half of the energy above 2.5 kHz it turns shrill and covers the tyres near 1 kHz.
- src/app/services/audio/gear-shift.ts: the owner asked for a gear change that hits, then found the first one tiring: a sharp crack 8 dB over the engine, repeated every few seconds. Keep it dull (little above 1.5 kHz, 5 to 7 ms of attack) and about 3 dB over the engine. The 85 ms drop of the engine is what makes a soft knock noticeable. Judge it in 20 ms steps, since an average over a second hides both the hole and the bang.

## Engine, nitro, rain and thunder

- One engine sound for every camera. The owner tried a version that coloured the engine by the place of the camera, called cameras 4 and 5 horrible and had it removed. Do not bring it back unless asked.
- src/app/services/audio/rain-sound.ts is noise shaped by levels measured on the recording the owner chose. The first version had single clicks for drops and only high noise, and the owner called it artificial and irritating. Real rain on a road is a wide, dark, steady roar with slow swells and no separate drops. Compare third-octave levels and the crest factor with the reference before asking anyone to listen.
- Read the licence of every recording before it goes near the project. The rain video forbids any reuse, so only numbers came out of it. Prefer CC0, and ask the owner before each download.
- src/app/services/audio/nitro-sound.ts follows a measured recording: a click and thump of the valve, a blast, then a hiss with two humps near 570 Hz and 3.2 kHz with a hole between them, no steady note, and a dull whomp when the valve shuts. One flat high hiss, as before, sounds like a spray can.
- src/app/services/audio/thunder.ts plays six recorded thunders cut from the one video the owner chose. The owner rejected two generated versions (physical pulses, then noise shaped by curves measured on recordings) and asked for the audio itself, untouched. So never filter, stretch, repitch or resynthesise it: distance only changes the volume, the wait (343 m/s) and which recording plays. Cut at the silences between events, not through a tail, and check that a cut does not catch the start of the next one. Only two sound at once and the oldest fades out, or frequent strikes turn into mush. The files stay packed in memory and are unpacked per strike. They ship with the game: the page of the video calls the effect free and without copyright, which is the uploader's own claim.
- To render these for listening, use an OfflineAudioContext and call `update` inside `ctx.suspend(t)`.

## Route a new sound

src/app/services/audio.service.ts has two buses. Connect anything heard on the road (engine, tyres, sirens, horns, hits) to `world`. Connect music, menu blips and workshop sounds to `master`. Only `world` feeds the echo in src/app/services/audio/tunnel-echo.ts, so a road sound sent to `master` stays dry inside tunnels.

The echo follows `AudioState.tunnel`. The open world reads `TownWorld.inTunnel`, which uses the mountain route's `structure` and the São Paulo spans that got a roof in `tunnelLiner`. Mountain challenges read the route's `structure`. On the way out only the send closes, so the tail rings off instead of being cut.

## Verify

Run src/app/services/audio/virtual-transmission.spec.ts for launch, stock and tuned gear reachability, lift, power reapplication, reverse and downshift blips. It discovers procedural profiles from the catalog. Add a vehicle-specific assertion when a signature shift or sound needs one.

Run node tools/audio/test-pipe-engine.cjs, with car names to check only those (all 36 take a while in one process, so split them). It requires notes on the firing order, cycles that vary but stay related, a brighter and louder note under throttle, the shift cut, pops only where the car has them, headroom and release. Check firing frequency, induction response, headroom and release. For a four-stroke piston engine, pulse frequency is RPM times cylinder count divided by 120. Use node tools/audio/test-charger-worklet.cjs to verify the native browser module chain. It checks the default voice live and renders each dedicated vehicle at its redline at both sample rates. For a refactor, compare deterministic PCM and gearbox traces on the same drive before and after. Report listening impressions separately from measurements.

For a new sound, render one drive (idle, full throttle through the gears, lift, cruise, kickdown, braking) before and after, look at both spectrograms and send both audio files to the owner. Straight, clean lines with black between them mean synthesizer. Nobody has approved a sound until the owner has heard it.
