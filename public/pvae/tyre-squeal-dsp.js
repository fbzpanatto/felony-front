import { bounded, Noise, ramp, Resonator, TURN } from './pipe-engine-parts.js';

/** @typedef {{ front: number, rear: number, spin: number, speed: number, side: number, gate: number }} SlideControls */

/** A tyre barely rubbing sings a little higher than one dragged sideways, Hz. */
const LIGHT_HZ = 1090;
const HARD_HZ = 965;
/** Rolling tyre circumference, m. */
const LAP_M = 2;

/** `second` is the other note of the same tyre. All of them stay in one narrow bunch, with silence around it. */
const TYRES = [
  { rear: true, pan: -0.6, tune: 1, second: 1.08 },
  { rear: true, pan: 0.6, tune: 1.05, second: 0.9 },
  { rear: false, pan: -0.35, tune: 1.11, second: 0.93 },
  { rear: false, pan: 0.35, tune: 0.95, second: 1.05 },
];
/** How loud the octave and the third partial are against the note itself. More than this sounds shrill. */
const OCTAVE = 0.42;
const THIRD = 0.2;
/** Every slide starts lower and climbs onto its note as the tread loads up: how much lower, and for how long, s. */
const RISE = 0.24;
const RISE_S = 0.05;

/** Random walk that always comes back to zero, with unit spread. */
class Drift {
  value = 0;

  /** @param {number} step seconds between updates @param {number} memory seconds */
  constructor(step, memory) {
    this.pull = 1 - Math.exp(-step / memory);
    this.kick = Math.sqrt(1 - (1 - this.pull) ** 2);
  }

  /** @param {Noise} noise */
  next(noise) {
    this.value += this.kick * noise.gauss() * 1.02 - this.pull * this.value;
    return this.value;
  }
}

/** One note of one tyre: tread blocks that stick, stretch and snap back. No two snaps are alike. */
class Snap {
  phase = 0;
  uneven = 1;
  strength = 1;
  level = 0;
  octave = OCTAVE;

  /** @param {number} step @param {number} ratio @param {number} share @param {Noise} noise */
  constructor(step, ratio, share, noise) {
    this.ratio = ratio;
    this.share = share;
    this.noise = noise;
    this.phase = noise.next() * 0.5 + 0.5;
    this.hold = new Drift(step, 0.45);
    this.shiver = new Drift(step, 0.022);
    this.bend = new Drift(step, 0.07);
    this.colour = new Drift(step, 0.06);
  }

  /**
   * @param {Float64Array} out @param {number} frames @param {number} hz @param {number} rate
   * @param {number} level @param {number} loose how badly the note wanders, 0 to 1 @param {number} edge
   */
  add(out, frames, hz, rate, level, loose, edge) {
    const { noise } = this;
    const swell = (3.6 + 2.6 * loose) * this.hold.next(noise) + 5 * this.shiver.next(noise);
    const target = level * this.share * Math.min(2.2, Math.exp(0.115 * swell));
    const pace = hz * this.ratio * (1 + (0.045 + 0.05 * loose) * this.bend.next(noise)) / rate;
    const octave = OCTAVE * Math.max(0.3, 1 + 0.45 * this.colour.next(noise));
    const rise = (target - this.level) / frames, tilt = (octave - this.octave) / frames;
    let { phase, uneven, strength, level: gain, octave: second } = this;
    for (let i = 0; i < frames; i++) {
      phase += pace * uneven;
      if (phase >= 1) {
        phase -= 1;
        uneven = 1 + (0.016 + 0.018 * loose) * noise.gauss();
        strength = 1 + 0.1 * noise.gauss();
      }
      gain += rise;
      second += tilt;
      const s = Math.sin(TURN * phase), c = Math.cos(TURN * phase), s2 = 2 * s * c, c2 = 1 - 2 * s * s;
      out[i] += gain * strength * (s + second * s2 + edge * (THIRD * (s2 * c + c2 * s) + 0.1 * s2 * c2));
    }
    this.phase = phase;
    this.uneven = uneven;
    this.strength = strength;
    this.level = target;
    this.octave = octave;
  }
}

class Tyre {
  lap = 0;
  rub = 0;
  fresh = 1;

  /** @param {number} rate @param {number} step @param {typeof TYRES[number]} setup @param {number} seed */
  constructor(rate, step, setup, seed) {
    this.setup = setup;
    this.noise = new Noise(seed);
    this.lap = this.noise.next();
    this.notes = [new Snap(step, 1, 1, this.noise), new Snap(step, setup.second, 0.5, this.noise)];
    this.gusts = new Drift(step, 0.03);
    this.left = Math.cos((setup.pan + 1) * Math.PI / 4);
    this.right = Math.sin((setup.pan + 1) * Math.PI / 4);
    this.roar = new Resonator(rate, HARD_HZ, 7);
  }
}

/**
 * Tyres sliding on asphalt, each one on its own: the notes of its snapping tread and a breath of torn rubber right on
 * them. Nothing below and little between the partials, as in youtube.com/watch?v=JcHQV8nL2b0, the owner's reference.
 */
export class TyreSquealDsp {
  heat = 0;
  level = 0;
  spin = 0;
  quiet = true;

  /** @param {number} sampleRate @param {number} [seed] */
  constructor(sampleRate, seed = 7331) {
    this.rate = sampleRate;
    this.tyres = TYRES.map((setup, index) => new Tyre(sampleRate, 128 / sampleRate, setup, seed + index * 7919));
    this.tone = new Float64Array(128);
    this.torn = new Float64Array(128);
    this.sides = [new Float64Array(128), new Float64Array(128)];
  }

  /** @param {Float32Array} left @param {Float32Array} right @param {SlideControls} controls */
  process(left, right, controls) {
    const frames = left.length, time = frames / this.rate;
    const gate = bounded(controls.gate, 0, 1, 0);
    left.fill(0);
    right.fill(0);
    if (!gate && this.quiet) return;
    const speed = bounded(controls.speed, 0, 120, 0), side = bounded(controls.side, -1, 1, 0);
    this.level += (gate - this.level) * (1 - Math.exp(-time / (gate > this.level ? 0.018 : 0.14)));
    this.spin += (bounded(controls.spin, 0, 1, 0) - this.spin) * (1 - Math.exp(-time / 0.08));
    const [outLeft, outRight] = this.sides;
    outLeft.fill(0);
    outRight.fill(0);

    let worn = 0;
    for (const tyre of this.tyres) {
      const { setup, noise } = tyre;
      // A tyre that grips again squeaks upwards on its way out, as it does on its way in.
      const target = gate * bounded(setup.rear ? controls.rear : controls.front, 0, 40, 0);
      tyre.rub += (target - tyre.rub) * (1 - Math.exp(-time / (gate ? 0.06 : 0.12)));
      tyre.fresh += ((target > 1.5 ? 0 : 1) - tyre.fresh) * (1 - Math.exp(-time / RISE_S));
      const { rub } = tyre, spin = setup.rear ? this.spin : 0;
      worn = Math.max(worn, ramp(5, 16, rub) * (0.35 + 0.65 * spin));
      // The outer tyres carry the car: louder, and a little lower.
      const load = 1 + 0.32 * side * Math.sign(setup.pan);
      const loud = this.level * load * ramp(0.3, 5, rub) * (setup.rear ? 1 : 0.7);
      const hz = (LIGHT_HZ + (HARD_HZ - LIGHT_HZ) * ramp(0.5, 8, rub)) * setup.tune * (1.03 - 0.03 * load) * (1 - 0.04 * this.heat) * (1 - RISE * tyre.fresh);
      const loose = Math.min(1, 0.55 * spin + 0.35 * ramp(9, 22, rub));
      const sung = loud * (1 - 0.42 * this.heat) * (1 - 0.3 * loose);
      const torn = loud * (0.3 + 0.1 * loose);

      tyre.lap = (tyre.lap + speed * (1 + 0.5 * spin) * time / LAP_M) % 1;
      const beat = 1 + 0.2 * Math.sin(TURN * tyre.lap);
      this.tone.fill(0);
      for (const note of tyre.notes) note.add(this.tone, frames, hz, this.rate, sung * beat, loose, 0.6 + 0.4 * ramp(3, 14, rub));

      const gust = torn * beat * Math.max(0.2, 1 + 0.3 * tyre.gusts.next(noise));
      const { tone, torn: rubber } = this, { left: toLeft, right: toRight } = tyre;
      for (let i = 0; i < frames; i++) {
        // Rubber tears off as the blocks let go, so its breath pulses with the note.
        rubber[i] = noise.next() * gust * (1 + Math.min(1.6, Math.abs(tone[i]) * 2.4));
        tone[i] = tone[i] * 0.5 + rubber[i] * 0.004;
      }
      tyre.roar.tune(hz);
      tyre.roar.add(rubber, tone, 1.6, frames);
      for (let i = 0; i < frames; i++) {
        outLeft[i] += tone[i] * toLeft;
        outRight[i] += tone[i] * toRight;
      }
    }
    this.heat += (worn * gate - this.heat) * (1 - Math.exp(-time / (worn * gate > this.heat ? 1.8 : 3.5)));

    let peak = 0;
    for (let i = 0; i < frames; i++) {
      left[i] = Math.tanh(outLeft[i] * 0.34);
      right[i] = Math.tanh(outRight[i] * 0.34);
      peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
    }
    this.quiet = !gate && this.level < 0.001 && peak < 0.0001;
  }
}
