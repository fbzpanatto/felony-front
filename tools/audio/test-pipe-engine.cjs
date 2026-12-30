'use strict';

const assert = require('node:assert/strict');

const defaults = { rpm: 6000, load: 1, gate: 1, gear: 3, intake: 1, exhaust: 1, mechanical: 1 };

function stats(signal) {
  let sum = 0;
  let energy = 0;
  let peak = 0;
  for (const sample of signal) {
    assert.ok(Number.isFinite(sample), 'nonfinite PCM');
    sum += sample;
    energy += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
  }
  return { peak, rms: Math.sqrt(energy / signal.length), dc: sum / signal.length };
}

function wavePower(signal, rate, hz) {
  let real = 0;
  let imag = 0;
  for (let index = 0; index < signal.length; index++) {
    const windowed = signal[index] * (0.5 - 0.5 * Math.cos(2 * Math.PI * index / signal.length));
    real += windowed * Math.cos(2 * Math.PI * hz / rate * index);
    imag += windowed * Math.sin(2 * Math.PI * hz / rate * index);
  }
  return (real * real + imag * imag) / signal.length ** 2;
}

/** Share of energy that moves faster than the ear's middle range, from the sample-to-sample slope. */
function brightness(signal, rate) {
  let slope = 0;
  let energy = 0;
  for (let index = 1; index < signal.length; index++) {
    slope += (signal[index] - signal[index - 1]) ** 2;
    energy += signal[index] ** 2;
  }
  return Math.sqrt(slope / energy) * rate / (2 * Math.PI);
}

/** Names on the command line check only those cars, so the suite can run in parts. */
async function main() {
  const { PipeEngineDsp } = await import('../../public/pvae/pipe-engine-dsp.js');
  const { vehicleAudio, pipeSound, popsExhaust } = await import('../../public/pvae/vehicle-audio.js');
  const chosen = process.argv.slice(2);
  const vehicles = Object.keys(vehicleAudio).filter((id) => !chosen.length || chosen.includes(id));
  assert.ok(vehicles.length > 0);
  const sounds = vehicles.flatMap((id) => [0, ...(vehicleAudio[id].trials ?? []).map((_, index) => index + 1)].map((trial) => [id, trial]));
  for (const [id, trial] of sounds) {
    const { transmission } = vehicleAudio[id];
    const pipes = pipeSound(id, trial);
    const vehicle = trial ? `${id} (trial ${trial})` : id;
    const { redlineRpm, idleRpm } = transmission, cruise = Math.min(6000, 0.9 * redlineRpm), turn = cruise * (pipes.pace ?? 1) / 60;
    assert.equal(pipes.gears.teeth.length, transmission.gearRedlineSpeedsMps.length, vehicle + ' teeth per gear');
    for (const rate of [44100, 48000]) {
      const play = (dsp, seconds, controls) => {
        const left = new Float32Array(Math.ceil(seconds * rate / 128) * 128);
        const right = new Float32Array(left.length);
        for (let at = 0; at < left.length; at += 128) {
          dsp.process(left.subarray(at, at + 128), { ...defaults, ...controls }, right.subarray(at, at + 128));
        }
        return { left, right };
      };
      const settled = (controls, engine = pipes) => {
        const dsp = new PipeEngineDsp(rate, id, engine);
        play(dsp, 0.6, controls);
        return { dsp, ...play(dsp, 1, controls) };
      };

      const firing = settled({ rpm: cruise, intake: 0, mechanical: 0 });
      const pulseHz = turn * pipes.cylinders.length / 2;
// Every note of a four-stroke is a multiple of half the crank speed. What lies between them is only noise.
      let notes = 0;
      let between = 0;
      for (let half = 1; half <= 2 * pipes.cylinders.length; half++) {
        notes += wavePower(firing.left, rate, turn * half / 2);
        between += wavePower(firing.left, rate, turn * (half / 2 + 0.23));
      }
      assert.ok(notes > 20 * between, `${vehicle} must sing on its firing order: ${notes / between}`);

      // A bank that fires unevenly leaves a strong note between the crank turns: the burble of a cross-plane V8.
      const bank = pipes.cylinders.filter(([, side]) => side === 0).map(([degrees]) => degrees);
      const gaps = new Set(bank.map((degrees, index) => ((bank[index + 1] ?? 720 + bank[0]) - degrees)));
      if (gaps.size > 1 && pipes.cylinders.length === 8) {
        let burble = 0;
        for (let half = 1; half < pipes.cylinders.length; half++) burble += wavePower(firing.left, rate, turn * half / 2);
        assert.ok(burble > 0.1 * wavePower(firing.left, rate, pulseHz), vehicle + ' uneven banks must burble');
      }

      // A perfect repeat is what makes an engine sound like a synthesizer, and pure noise is no engine at all.
      const cycle = 2 * rate / turn;
      let change = 0;
      let energy = 0;
      for (let index = Math.ceil(cycle); index < firing.left.length; index++) {
        change += (firing.left[index] - firing.left[index - Math.round(cycle)]) ** 2;
        energy += firing.left[index] ** 2;
      }
      assert.ok(change > 0.01 * energy && change < energy, vehicle + ' cycles must vary but stay related: ' + change / energy);

      // Straight-cut gears sing with road speed: the note stays put when the next gear drops the revs.
      if (pipes.gears.chord) {
        const { gears: { finalTeethPerMeter } } = pipes;
        const speeds = transmission.gearRedlineSpeedsMps;
        for (const gear of [3, 4]) {
          const sung = settled({ rpm: transmission.redlineRpm * 38 / speeds[gear], gear, exhaust: 0, intake: 0 });
          const note = 38 * finalTeethPerMeter;
          assert.ok(wavePower(sung.left, rate, note) > 30 * wavePower(sung.left, rate, note * 1.13), `${vehicle} gear note in gear ${gear}`);
        }
      }

      const redline = settled({ rpm: redlineRpm });
      const lifted = settled({ rpm: redlineRpm, load: 0, mechanical: 0 }, { ...pipes, overrun: { ...pipes.overrun, popChance: 0 } });
      const idle = settled({ rpm: idleRpm, load: 0, gear: 0 });
      for (const [name, { left, right }] of Object.entries({ redline, lifted, idle })) {
        for (const ear of [left, right]) {
          const { peak, rms, dc } = stats(ear);
          assert.ok(peak < 10 ** (-1 / 20) && rms > 0.02 && Math.abs(dc) < 0.015, `${vehicle} ${name} level ${peak} ${rms} ${dc}`);
        }
      }
      assert.ok(brightness(redline.left, rate) > 1.02 * brightness(lifted.left, rate), vehicle + ' throttle must tear the note open');
      assert.ok(stats(redline.left).rms > 1.35 * stats(lifted.left).rms, vehicle + ' throttle must be louder');

      const pipesOnly = { intake: 0, mechanical: 0 }, next = { ...pipesOnly, rpm: 0.8 * redlineRpm, gear: 2 };
      const { dsp } = settled({ ...pipesOnly, rpm: redlineRpm, gear: 1 });
      const before = stats(play(dsp, 0.05, { ...pipesOnly, rpm: redlineRpm, gear: 1 }).left).rms, { gap } = pipes.shift ?? { gap: 0.11 };
      play(dsp, 0.36 * gap, { ...next, load: 0.4 });
      const during = stats(play(dsp, 0.55 * gap, { ...next, load: 0.7 }).left).rms;
      play(dsp, 0.09 * gap, next);
      const after = stats(play(dsp, 0.12, next).left).rms;
      const [quiet, back] = (pipes.shift?.bark ?? 1) > 0.5 ? [0.6, 1.3] : [0.7, 1.05];
      assert.ok(during < quiet * before && during > 0.05 * before && after > back * during,
        `${vehicle} upshift must choke without going silent, then bark: ${before} ${during} ${after}`);

      // The crackle after a lift: bangs well above the burble under them, and none at all in a car that does not pop.
      const { dsp: hot } = settled({ rpm: 0.92 * redlineRpm });
      hot.popped = 0;
      const crackle = play(hot, 1, { rpm: 0.86 * redlineRpm, load: 0 }).left;
      const slices = [];
      for (let at = 0; at + 256 <= crackle.length; at += 256) {
        let slope = 0;
        for (let index = at + 1; index < at + 256; index++) slope = Math.max(slope, Math.abs(crackle[index] - crackle[index - 1]));
        slices.push(slope);
      }
      const calm = [...slices].sort((a, b) => a - b)[slices.length >> 1];
      const bangs = slices.filter((slope, index) => slope > 3 * calm && !(slices[index - 1] > 3 * calm)).length;
      if (popsExhaust(id)) assert.ok(bangs >= 2 && hot.popped > 0, `${vehicle} must crackle after a lift, heard ${bangs}`);
      else assert.equal(hot.popped, 0, vehicle + ' must not pop');

      dsp.stop();
      const tail = play(dsp, 0.06, {});
      assert.equal(stats(tail.left.subarray(Math.ceil(rate * 0.026))).peak, 0, vehicle + ' release');
      assert.equal(dsp.process(new Float32Array(128), defaults), false);

      const silent = new PipeEngineDsp(rate, id, pipes);
      assert.equal(stats(play(silent, 0.1, { rpm: Infinity, load: NaN, gate: NaN }).left).peak, 0, 'invalid gate should fail closed');
    }
    // Bluetooth headsets in call mode run the whole page this slowly.
    for (const rate of [8000, 16000, 96000, 192000]) {
      const dsp = new PipeEngineDsp(rate, id, pipes);
      const mono = new Float32Array(rate);
      for (let at = 0; at < rate; at += 128) dsp.process(mono.subarray(at, at + 128), { ...defaults, rpm: redlineRpm });
      const { peak, rms } = stats(mono.subarray(rate / 2));
      assert.ok(peak < 1 && rms > 0.02, `${vehicle} at ${rate} Hz: ${peak} ${rms}`);
    }
  }
  console.log('pipe engines ok:', sounds.map(([id, trial]) => trial ? `${id} (trial ${trial})` : id).join(', '));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
