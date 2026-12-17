'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const defaults = { rpm: 900, load: 0, gate: 1, combustion: 1, intake: 1, exhaust: 1, mechanical: 1 };
const blockSizes = [1, 23, 64, 127, 333, 512];
const steadySeconds = 2.5;
const blownV8s = [
  { vehicle: 'pickup', redline: 6800, blowerOrder: 18 },
  { vehicle: 'muscle', redline: 7400, blowerOrder: 21 },
];

function feed(dsp, output, controls, blocks = [128]) {
  let offset = 0;
  let block = 0;
  while (offset < output.length) {
    const end = Math.min(offset + blocks[block++ % blocks.length], output.length);
    dsp.process(output.subarray(offset, end), controls);
    offset = end;
  }
}

function stats(signal) {
  let sum = 0;
  let energy = 0;
  let peak = 0;
  let maxStep = 0;
  let previous = signal[0] ?? 0;
  for (const sample of signal) {
    assert.ok(Number.isFinite(sample), 'nonfinite PCM');
    sum += sample;
    energy += sample * sample;
    peak = Math.max(peak, Math.abs(sample));
    maxStep = Math.max(maxStep, Math.abs(sample - previous));
    previous = sample;
  }
  return { peak, rms: Math.sqrt(energy / signal.length), dc: sum / signal.length, maxStep };
}

function wavePower(signal, rate, hz) {
  const angle = 2 * Math.PI * hz / rate;
  const windowStep = 2 * Math.PI / signal.length;
  let real = 0;
  let imag = 0;
  for (let index = 0; index < signal.length; index++) {
    const windowed = signal[index] * (0.5 - 0.5 * Math.cos(windowStep * index));
    real += windowed * Math.cos(angle * index);
    imag += windowed * Math.sin(angle * index);
  }
  return (real * real + imag * imag) / signal.length ** 2;
}

function harmonics(signal, rate, fundamental, first, last) {
  let power = 0;
  for (let order = first; order <= last; order++) power += wavePower(signal, rate, order * fundamental);
  return power;
}

function writeWav(filename, sampleRate, signal, peakTarget) {
  const gain = peakTarget === undefined ? 1 : peakTarget / stats(signal).peak;
  const pcm = Buffer.alloc(44 + 2 * signal.length);
  pcm.write('RIFF');
  pcm.writeUInt32LE(pcm.length - 8, 4);
  pcm.write('WAVEfmt ', 8);
  pcm.writeUInt32LE(16, 16);
  pcm.writeUInt16LE(1, 20);
  pcm.writeUInt16LE(1, 22);
  pcm.writeUInt32LE(sampleRate, 24);
  pcm.writeUInt32LE(sampleRate * 2, 28);
  pcm.writeUInt16LE(2, 32);
  pcm.writeUInt16LE(16, 34);
  pcm.write('data', 36);
  pcm.writeUInt32LE(pcm.length - 44, 40);
  for (let index = 0; index < signal.length; index++) {
    pcm.writeInt16LE(Math.round(32767 * gain * signal[index]), 44 + 2 * index);
  }
  fs.writeFileSync(filename, pcm);
}

function excerpt(ChargerDsp, rate) {
  const dsp = new ChargerDsp(rate);
  const signal = new Float32Array(rate * 13);
  const controls = { ...defaults };
  const piece = (start, end, fromRpm, toRpm, fromLoad, toLoad, gate) => {
    controls.gate = gate;
    const firstFrame = Math.round(start * rate);
    const lastFrame = Math.round(end * rate);
    for (let write = firstFrame; write < lastFrame; write += 128) {
      const fraction = (write - firstFrame) / (lastFrame - firstFrame);
      controls.rpm = fromRpm + (toRpm - fromRpm) * fraction;
      controls.load = fromLoad + (toLoad - fromLoad) * fraction;
      dsp.process(signal.subarray(write, Math.min(write + 128, lastFrame)), controls);
    }
  };

  piece(0, 2.4, 900, 900, 0.02, 0.02, 1);
  piece(2.4, 2.8, 900, 900, 0.02, 0.02, 0);
  piece(2.8, 3.3, 900, 1000, 0.12, 0.3, 1);
  piece(3.3, 7.4, 1000, 4700, 0.3, 0.90, 1);
  piece(7.4, 8.2, 4700, 4700, 0.90, 0.90, 1);
  piece(8.2, 11.5, 4700, 900, 0.07, 0, 1);
  piece(11.5, 12.6, 900, 900, 0, 0, 1);
  piece(12.6, 13, 900, 900, 0, 0, 0);
  return signal;
}

async function main() {
  const { ChargerDsp } = await import('../../public/pvae/charger-dsp.js');
  const { vehicleAudio } = await import('../../public/pvae/vehicle-audio.js');
  const results = [];
  for (const sampleRate of [44100, 48000]) {
    const steady = (params, blocks) => {
      const dsp = new ChargerDsp(sampleRate);
      const output = new Float32Array(steadySeconds * sampleRate);
      feed(dsp, output, { ...defaults, ...params }, blocks);
      return output.subarray(sampleRate / 2);
    };

    const cadence = [];
    for (const rpm of [900, 3000]) {
      const dsp = new ChargerDsp(sampleRate);
      const warm = new Float32Array(sampleRate);
      const signal = new Float32Array(sampleRate * 2);
      const controls = { ...defaults, rpm, intake: 0, exhaust: 0, mechanical: 0 };
      feed(dsp, warm, controls);
      const from = (dsp.cycles + dsp.phase) * 8;
      feed(dsp, signal, controls, blockSizes);
      const eventRateHz = (dsp.cycles + dsp.phase) * 4 - from / 2;
      const actualPulseHz = rpm * 8 / 120;
      const expectedPower = wavePower(signal, sampleRate, actualPulseHz);
      assert.ok(Math.abs(eventRateHz / actualPulseHz - 1) < 0.02);
      assert.ok(expectedPower > 50 * Math.max(
        wavePower(signal, sampleRate, actualPulseHz - 1.5),
        wavePower(signal, sampleRate, actualPulseHz + 1.5),
      ), 'aggregate frequency peak missing');
      cadence.push({ rpm, eventRateHz, actualPulseHz, power: expectedPower });
    }

    const light = steady({ rpm: 3000, load: 0.08 });
    const heavy = steady({ rpm: 3000, load: 0.92 });
    const highShare = (pcm) => harmonics(pcm, sampleRate, 25, 18, 64) / harmonics(pcm, sampleRate, 25, 1, 64);
    const character = { light: stats(light), heavy: stats(heavy), lightHighShare: highShare(light), heavyHighShare: highShare(heavy) };
    assert.ok(character.heavyHighShare > 1.25 * character.lightHighShare, 'load must brighten spectrum at same RPM');
    assert.ok(character.heavy.rms > character.light.rms, 'load must increase output at same RPM');
    assert.deepEqual(heavy, steady({ rpm: 3000, load: 0.92 }, blockSizes), 'variable blocks changed render');
    assert.deepEqual(heavy, steady({ rpm: 3000, load: 0.92 }), 'seeded renders differed');

    const layers = Object.fromEntries(['combustion', 'intake', 'exhaust', 'mechanical'].map((layer) => {
      const solo = { combustion: 0, intake: 0, exhaust: 0, mechanical: 0, [layer]: 1 };
      return [layer, stats(steady({ rpm: 2300, load: 0.73, ...solo })).rms];
    }));
    for (const rms of Object.values(layers)) assert.ok(rms > 0.001, 'empty solo layer');
    assert.ok(stats(steady({ combustion: 0, intake: 0, exhaust: 0, mechanical: 0 })).peak < 1e-9);

    const dsp = new ChargerDsp(sampleRate);
    const hardTable = dsp.hard[0];
    const bandLimit = Math.min(96, Math.floor(0.4 * sampleRate / (7500 / 120)));
    const cutoffLeak = harmonics(hardTable, hardTable.length, 1, bandLimit + 2, 500)
      / harmonics(hardTable, hardTable.length, 1, 1, bandLimit);
    assert.ok(cutoffLeak < 1e-10, 'combustion table is not bandlimited');

    const limiter = new Float32Array(sampleRate * 30);
    feed(dsp, limiter, { ...defaults, rpm: 7500, load: 1 }, blockSizes);
    const redline = stats(limiter);
    assert.ok(redline.peak < 10 ** (-1 / 20), 'failed peak headroom');
    assert.ok(Math.abs(redline.dc) < 0.001, 'output carries DC');
    assert.ok(stats(limiter.subarray(-sampleRate)).rms > 0.02, 'long redline became silent');
    assert.ok(redline.maxStep < 0.13, 'audible sample discontinuity at redline');

    const release = new Float32Array(Math.ceil(sampleRate * 0.060));
    dsp.stop();
    assert.equal(dsp.process(release, { ...defaults, rpm: 7500, load: 1 }), false);
    assert.equal(stats(release.subarray(Math.ceil(sampleRate * 0.025))).peak, 0, 'stop exceeded release bound');
    assert.ok(Math.abs(release[0] - limiter.at(-1)) < 0.13, 'stop introduced a discontinuity');

    const ramp = excerpt(ChargerDsp, sampleRate);
    const rampStats = stats(ramp);
    assert.ok(rampStats.maxStep < 0.13 && rampStats.peak < 10 ** (-1 / 20));
    assert.equal(stats(ramp.subarray(Math.ceil(sampleRate * 12.65))).peak, 0, 'gate off did not settle at zero');
    const invalid = new Float32Array(32);
    new ChargerDsp(sampleRate).process(invalid, { ...defaults, rpm: Infinity, load: NaN, gate: NaN });
    assert.equal(stats(invalid).peak, 0, 'invalid gate should fail closed');

    const kaido = new ChargerDsp(sampleRate, 'kaido');
    const inlineSix = new Float32Array(sampleRate * 2);
    const combustion = { ...defaults, rpm: 3000, intake: 0, exhaust: 0, mechanical: 0 };
    feed(kaido, inlineSix, combustion, blockSizes);
    const settled = inlineSix.subarray(sampleRate);
    const inlineSixPower = wavePower(settled, sampleRate, 150);
    assert.ok(inlineSixPower > 50 * wavePower(settled, sampleRate, 200), 'expected six-cylinder cadence at 150 Hz');

    const kaidoRedline = new Float32Array(sampleRate * 3);
    feed(kaido, kaidoRedline, { ...defaults, rpm: 8200, load: 1 }, blockSizes);
    assert.ok(kaido.rpm > 8199 && kaido.spool > 0.8);
    const kaidoStats = stats(kaidoRedline.subarray(sampleRate));
    assert.ok(kaidoStats.peak < 10 ** (-1 / 20) && Math.abs(kaidoStats.dc) < 0.001);
    assert.ok(kaidoStats.rms > 0.02);
    feed(kaido, new Float32Array(sampleRate), { ...defaults, rpm: 8200, load: 0 }, blockSizes);
    assert.ok(kaido.spool < 0.01, 'turbo air should decay after lift-off');
    kaido.stop();
    assert.equal(kaido.process(release, defaults), false);
    assert.equal(stats(release.subarray(Math.ceil(sampleRate * 0.025))).peak, 0);

    const ronin = new ChargerDsp(sampleRate, 'ronin');
    feed(ronin, inlineSix, combustion, blockSizes);
    assert.ok(wavePower(settled, sampleRate, 150) > 50 * wavePower(settled, sampleRate, 200));
    feed(ronin, inlineSix, { ...defaults, rpm: 7000, load: 1 }, blockSizes);
    const roninStats = stats(settled);
    assert.ok(ronin.spool > 0.95 && roninStats.rms > 0.02 && roninStats.peak < 10 ** (-1 / 20));
    feed(ronin, inlineSix, { ...defaults, rpm: 3000, load: 0 }, blockSizes);
    assert.ok(ronin.spool < 0.01);
    ronin.stop();
    assert.equal(ronin.process(release, defaults), false);
    assert.equal(stats(release.subarray(Math.ceil(sampleRate * 0.025))).peak, 0);

    for (const [vehicle, idle, redline, turbo, pulseHz] of [
      ['gol', 850, 6300, 0, 100], ['interceptor-c5', 800, 6400, 0, 200], ['escort', 900, 6900, 0.98, 100],
      ['tofu86', 1250, 11000, 0, 100], ['bavarian', 1050, 8200, 0, 200], ['apex', 950, 8000, 0.88, 100], ['kanjo', 700, 6600, 0, 150],
      ['esprit', 900, 8100, 0.96, 150], ['kansainx', 800, 8000, 0, 150],
    ]) {
      const engine = new ChargerDsp(sampleRate, vehicle);
      assert.equal(engine.rpm, idle, vehicle);
      feed(engine, inlineSix, combustion, blockSizes);
      const otherCadence = pulseHz === 150 ? 200 : 150;
      assert.ok(wavePower(settled, sampleRate, pulseHz) > 50 * wavePower(settled, sampleRate, otherCadence), vehicle);
      feed(engine, inlineSix, { ...defaults, rpm: redline, load: 1 }, blockSizes);
      const signal = stats(settled);
      assert.ok(engine.rpm > redline - 1 && Math.abs(engine.spool - turbo) < 0.001, vehicle);
      assert.ok(signal.rms > 0.02 && signal.peak < 10 ** (-1 / 20), vehicle);
      feed(engine, inlineSix, { ...defaults, rpm: 3000, load: 0 }, blockSizes);
      assert.ok(engine.spool < 0.01, vehicle);
      engine.stop();
      assert.equal(engine.process(release, defaults), false);
      assert.equal(stats(release.subarray(Math.ceil(sampleRate * 0.025))).peak, 0);
    }

    for (const [vehicle, entry] of Object.entries(vehicleAudio)) {
      const engine = new ChargerDsp(sampleRate, vehicle);
      assert.equal(!!engine.turbine, entry.timbre.turbo > 0, vehicle);
      if (engine.turbine) {
        const boosted = new ChargerDsp(sampleRate, vehicle);
        const baseline = new ChargerDsp(sampleRate, vehicle);
        baseline.turbine = undefined;
        const actual = new Float32Array(Math.floor(sampleRate * 0.4));
        const dry = new Float32Array(actual.length);
        const difference = (load, rpm = entry.transmission.redlineRpm) => {
          const controls = { ...defaults, rpm, load };
          feed(boosted, actual, controls, blockSizes);
          feed(baseline, dry, controls, blockSizes);
          return stats(actual.map((x, i) => x - dry[i])).rms;
        };
        assert.equal(difference(1, entry.transmission.idleRpm), 0, vehicle + ' idle boost');
        assert.equal(difference(0), 0, vehicle + ' unpressurized lift');
        assert.ok(difference(1) > 0.004, vehicle + ' spool');
        difference(0.4);
        assert.equal(boosted.turbine.vent, 0, vehicle + ' shift cut');
        difference(1);
        const relief = difference(0);
        if (entry.voice === 'diesel') assert.ok(relief < 0.001, vehicle + ' diesel lift');
        else assert.ok(relief > 0.008, vehicle + ' vent');
        difference(0);
        assert.ok(difference(0) < 0.0001, vehicle + ' vent decay');
      }
      if (entry.voice === 'diesel') {
        const { idleRpm, upshiftRpm } = entry.transmission;
        feed(engine, inlineSix, { ...defaults, rpm: idleRpm, load: 1 }, blockSizes);
        assert.equal(engine.spool, 0, vehicle);
        feed(engine, inlineSix, { ...defaults, rpm: upshiftRpm[1], load: 1 }, blockSizes);
        assert.ok(Math.abs(engine.spool - entry.timbre.turbo) < 0.001, vehicle);
        feed(engine, inlineSix, { ...defaults, rpm: upshiftRpm[1], load: 0 }, blockSizes);
        assert.ok(engine.spool < 0.01, vehicle);
      }
      if (!entry.timbre?.overrunPop) {
        assert.equal(engine.overrunPop, undefined, vehicle);
        continue;
      }
      const reference = new ChargerDsp(sampleRate, vehicle);
      reference.overrunPop = undefined;
      const renderDifference = (seconds, rpmFraction, load, gate = 1) => {
        const controls = { ...defaults, rpm: entry.transmission.redlineRpm * rpmFraction, load, gate };
        const actual = new Float32Array(Math.ceil(seconds * sampleRate));
        const dry = new Float32Array(actual.length);
        feed(engine, actual, controls, blockSizes);
        feed(reference, dry, controls, blockSizes);
        assert.ok(stats(actual).peak < 10 ** (-1 / 20), vehicle);
        return actual.map((value, index) => value - dry[index]);
      };
      renderDifference(0.3, 0.4, 1);
      assert.equal(stats(renderDifference(0.12, 0.4, 0)).peak, 0);
      renderDifference(0.1, 0.85, 1);
      assert.equal(stats(renderDifference(0.12, 0.85, 0)).peak, 0);
      renderDifference(0.3, 0.85, 1);
      assert.equal(stats(renderDifference(0.12, 0.7, 0.4)).peak, 0, 'virtual torque cut');
      assert.equal(stats(renderDifference(0.12, 0.7, 0)).peak, 0, 'gradual lift');
      renderDifference(0.3, 0.85, 1);
      const lift = renderDifference(0.5, 0.85, 0);
      assert.ok(stats(lift.subarray(0, sampleRate / 20)).peak > 0.1, vehicle + ' exhaust pop');
      for (const [delay] of entry.timbre.overrunPop.tail) {
        const tail = lift.subarray(Math.ceil(delay * sampleRate), Math.ceil((delay + 0.04) * sampleRate));
        assert.ok(stats(tail).peak > 0.025, vehicle + ' exhaust tail');
      }
      assert.ok(stats(lift.subarray(Math.floor(sampleRate * 0.35))).peak < 1e-6, 'quiet overrun');
      renderDifference(0.3, 0.85, 1);
      assert.ok(stats(renderDifference(0.12, 0.85, 0, 0)).peak < 1e-6, 'mute without pop');
    }

    const bavarian = new ChargerDsp(sampleRate, 'bavarian');
    const gearbox = { ...defaults, rpm: 4500, combustion: 0, intake: 0, exhaust: 0 };
    feed(bavarian, inlineSix, { ...gearbox, load: 1 }, blockSizes);
    const meshHz = gearbox.rpm * 19 / 60;
    const loadedMesh = wavePower(settled, sampleRate, meshHz);
    feed(bavarian, inlineSix, { ...gearbox, load: 0 }, blockSizes);
    const coastingMesh = wavePower(settled, sampleRate, meshHz);
    assert.ok(loadedMesh > 6 * coastingMesh && coastingMesh > 20 * wavePower(settled, sampleRate, meshHz + 25));

    for (const [vehicle, entry] of Object.entries(vehicleAudio)) {
      if (!entry.transmission) continue;
      const rpm = entry.transmission.redlineRpm >= 6000 ? 6000 : 1800;
      const cycleFrames = sampleRate * 120 / rpm;
      for (const load of [0, 0.4, 1]) {
        const engine = new ChargerDsp(sampleRate, vehicle);
        const signal = new Float32Array(sampleRate * 2);
        feed(engine, signal, { ...defaults, rpm, load }, blockSizes);
        let residual = 0;
        let energy = 0;
        for (let i = Math.floor(sampleRate * 1.5); i < signal.length; i++) {
          residual += (signal[i] - signal[i - cycleFrames]) ** 2;
          energy += signal[i] ** 2;
        }
        assert.ok(energy > 0 && residual < energy * 1e-7, vehicle + ' steady engine has broadband noise');
      }
    }

    const blownStats = {};
    for (const { vehicle, redline, blowerOrder } of blownV8s) {
      const dsp = new ChargerDsp(sampleRate, vehicle);
      const pcm = new Float32Array(sampleRate * 2);
      feed(dsp, pcm, { ...combustion, load: 0.8 }, blockSizes);
      const settled = pcm.subarray(sampleRate);
      const v8Power = wavePower(settled, sampleRate, 200);
      assert.ok(v8Power > 50 * wavePower(settled, sampleRate, 150), vehicle + ' V8 cadence');

      const blower = { ...defaults, rpm: 3600, combustion: 0, exhaust: 0, mechanical: 0 };
      const whineHz = blower.rpm * blowerOrder / 60;
      feed(dsp, pcm, { ...blower, load: 1 }, blockSizes);
      const loadedWhine = wavePower(settled, sampleRate, whineHz);
      feed(dsp, pcm, { ...blower, load: 0 }, blockSizes);
      assert.ok(loadedWhine > 6 * wavePower(settled, sampleRate, whineHz), vehicle + ' whine should fade after lift');

      feed(dsp, pcm, { ...defaults, rpm: redline, load: 1 }, blockSizes);
      const engineStats = stats(settled);
      assert.ok(dsp.rpm > redline - 1 && dsp.spool === 0);
      assert.ok(engineStats.rms > 0.02 && engineStats.peak < 10 ** (-1 / 20) && Math.abs(engineStats.dc) < 0.001);
      dsp.stop();
      assert.equal(dsp.process(release, defaults), false);
      assert.equal(stats(release.subarray(Math.ceil(sampleRate * 0.025))).peak, 0);
      blownStats[vehicle] = { v8Power, loadedWhine, ...engineStats };
    }

    results.push({ sampleRate, cadence, character, layers, cutoffLeak, redline, ramp: rampStats,
      kaido: { inlineSixPower, ...kaidoStats }, ronin: roninStats, ...blownStats });
    if (sampleRate === 48000 && process.argv[2]) {
      const outputDir = process.argv[2];
      fs.mkdirSync(outputDir, { recursive: true });
      writeWav(path.join(outputDir, 'charger-g2-raw-48k.wav'), sampleRate, ramp);
      writeWav(path.join(outputDir, 'charger-g2-listening-48k.wav'), sampleRate, ramp, 10 ** (-8 / 20));
    }
  }
  const lowRate = 8000;
  for (const { vehicle, redline, blowerOrder } of blownV8s) {
    const dsp = new ChargerDsp(lowRate, vehicle);
    const pcm = new Float32Array(lowRate * 2);
    feed(dsp, pcm, { ...defaults, rpm: redline, load: 1, combustion: 0, exhaust: 0, mechanical: 0 }, blockSizes);
    const settled = pcm.subarray(lowRate);
    const whineHz = redline * blowerOrder / 60;
    assert.ok(wavePower(settled, lowRate, whineHz) > 100 * wavePower(settled, lowRate, lowRate - 2 * whineHz),
      vehicle + ' whine should not generate a folded second harmonic at the minimum sample rate');
  }
  console.log(JSON.stringify({ tests: 'T03–T06', results }, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
