'use strict';

const assert = require('node:assert/strict');

const slide = { front: 3, rear: 10, spin: 0, speed: 15, side: 0, gate: 1 };

const energy = (signal) => signal.reduce((sum, sample) => sum + sample * sample, 0) / signal.length;

/** Mean power at one pitch over the whole sound. */
function power(signal, rate, hz) {
  let total = 0;
  for (let at = 0; at + 2048 <= signal.length; at += 2048) {
    let real = 0, imag = 0;
    for (let i = 0; i < 2048; i++) {
      const windowed = signal[at + i] * (0.5 - 0.5 * Math.cos(2 * Math.PI * i / 2048));
      real += windowed * Math.cos(2 * Math.PI * hz / rate * i);
      imag += windowed * Math.sin(2 * Math.PI * hz / rate * i);
    }
    total += real * real + imag * imag;
  }
  return total;
}

function note(signal, rate) {
  let best = 0, loudest = 0;
  for (let hz = 600; hz < 1900; hz += 10) {
    const loud = power(signal, rate, hz);
    if (loud > loudest) [best, loudest] = [hz, loud];
  }
  return best;
}

async function main() {
  const { TyreSquealDsp } = await import('../../public/pvae/tyre-squeal-dsp.js');
  for (const rate of [44100, 48000]) {
    const play = (dsp, seconds, controls) => {
      const left = new Float32Array(Math.ceil(seconds * rate / 128) * 128), right = new Float32Array(left.length);
      for (let at = 0; at < left.length; at += 128) {
        dsp.process(left.subarray(at, at + 128), right.subarray(at, at + 128), { ...slide, ...controls });
      }
      assert.ok(left.every(Number.isFinite) && right.every(Number.isFinite), 'nonfinite PCM');
      return { left, right };
    };
    const settled = (controls) => {
      const dsp = new TyreSquealDsp(rate);
      play(dsp, 0.4, controls);
      return play(dsp, 1.5, controls);
    };

    assert.equal(energy(play(new TyreSquealDsp(rate), 0.2, { gate: 0 }).left), 0, 'silent before any slide');

    const hard = settled({}), light = settled({ front: 0.5, rear: 1.6 });
    const deep = note(hard.left, rate);
    assert.ok(deep > 850 && deep < 1100, `a hard slide sings near 970 Hz, got ${deep}`);
    for (const hz of [350, 550, 1450]) {
      const dirt = power(hard.left, rate, hz) / power(hard.left, rate, deep);
      assert.ok(dirt < 0.02, `the note stands clean, but ${hz} Hz holds ${dirt} of it`);
    }
    assert.ok(Math.sqrt(energy(hard.left)) > 0.1, 'a hard slide is well heard');
    assert.ok(energy(hard.left) > energy(light.left) * 3, 'a hard slide is louder');
    const octave = power(hard.left, rate, deep * 2) / power(hard.left, rate, deep);
    assert.ok(octave < 0.5, `the octave stays under the note, or the tyre sounds shrill: ${octave}`);
    assert.ok(Math.max(...hard.left.map(Math.abs)) < 0.99, 'headroom');

    const beats = [];
    for (let at = 0; at + 1024 <= hard.left.length; at += 1024) beats.push(Math.sqrt(energy(hard.left.subarray(at, at + 1024))));
    const mean = beats.reduce((a, b) => a + b) / beats.length;
    const spread = Math.sqrt(beats.reduce((sum, beat) => sum + (beat - mean) ** 2, 0) / beats.length) / mean;
    assert.ok(spread > 0.12, `a real tyre never holds one level, got ${spread}`);

    const leaning = settled({ side: 1 });
    assert.ok(energy(leaning.right) > energy(leaning.left) * 1.3, 'the outer tyres are louder');

    const dsp = new TyreSquealDsp(rate);
    play(dsp, 1, {});
    play(dsp, 1.5, { gate: 0 });
    assert.equal(energy(play(dsp, 0.1, { gate: 0 }).left), 0, 'silent again after the slide');
  }
  console.log('tyre squeal ok');
}

main();
