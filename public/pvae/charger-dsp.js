import { vehicleAudio, hasProceduralAudio } from './vehicle-audio.js';

const TURN = 2 * Math.PI;
const TABLE_SIZE = 2048;
const TABLE_MASK = TABLE_SIZE - 1;
const MIN_RPM = 500;
const RELEASE_SECONDS = 0.025;

/** @type {Float32Array | undefined} */
let sineTable;

/** @type {Map<string, { sampleRate: number, soft: Float32Array[], hard: Float32Array[] }>} */
const cachedTables = new Map();

/** @typedef {{ rpm: number, load: number, gate: number, combustion: number, intake: number, exhaust: number, mechanical: number }} ChargerControls */

/** @param {number} value @param {number} min @param {number} max @param {number} fallback */
function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** @param {number} sampleRate @param {number} width @param {{ maxRpm: number, events: import('./vehicle-audio.js').Timbre['events'] }} profile */
function bankTables(sampleRate, width, profile) {
  const banks = [new Float32Array(TABLE_SIZE), new Float32Array(TABLE_SIZE)];
  const harmonicLimit = Math.min(96, Math.floor(0.4 * sampleRate / (profile.maxRpm / 120)));
  const weights = new Float64Array(harmonicLimit);
  let normalization = 0;
  for (let order = 1; order <= harmonicLimit; order++) {
    const scaled = TURN * order * width;
    const weight = Math.exp(-0.5 * scaled * scaled);
    weights[order - 1] = weight;
    normalization += weight;
  }

  for (let order = 1; order <= harmonicLimit; order++) {
    const weight = weights[order - 1] / normalization;
    const real = [0, 0];
    const imaginary = [0, 0];
    for (const [degrees, bank, strength] of profile.events) {
      const angle = TURN * order * degrees / 720;
      real[bank] += strength * Math.cos(angle) * weight;
      imaginary[bank] += strength * Math.sin(angle) * weight;
    }
    const step = TURN * order / TABLE_SIZE;
    const cosStep = Math.cos(step);
    const sinStep = Math.sin(step);
    let cos = 1;
    let sin = 0;
    for (let index = 0; index < TABLE_SIZE; index++) {
      banks[0][index] += real[0] * cos + imaginary[0] * sin;
      banks[1][index] += real[1] * cos + imaginary[1] * sin;
      const nextCos = cos * cosStep - sin * sinStep;
      sin = sin * cosStep + cos * sinStep;
      cos = nextCos;
    }
  }
  return banks;
}

/** @param {Float32Array} table @param {number} index @param {number} fraction */
function lookup(table, index, fraction) {
  return table[index] + (table[(index + 1) & TABLE_MASK] - table[index]) * fraction;
}

class BandPass {
  z1 = 0;
  z2 = 0;

  /** @param {number} sampleRate @param {number} hz @param {number} q */
  constructor(sampleRate, hz, q) {
    const angle = TURN * hz / sampleRate;
    const alpha = Math.sin(angle) / (2 * q);
    const invA0 = 1 / (1 + alpha);
    this.b0 = alpha * invA0;
    this.a1 = -2 * Math.cos(angle) * invA0;
    this.a2 = (1 - alpha) * invA0;
  }

  /** @param {number} input */
  next(input) {
    const output = this.b0 * input + this.z1;
    this.z1 = this.z2 - this.a1 * output;
    this.z2 = -this.b0 * input - this.a2 * output;
    return output;
  }

  clear() {
    this.z1 = 0;
    this.z2 = 0;
  }
}

class Manifold {
  index = 0;

  /** @param {number} sampleRate @param {number} seconds */
  constructor(sampleRate, seconds) {
    const frames = sampleRate * seconds;
    this.delay = Math.floor(frames);
    this.fraction = frames - this.delay;
    this.line = new Float32Array(this.delay + 2);
  }

  /** @param {number} input */
  next(input) {
    const size = this.line.length;
    this.line[this.index] = input;
    const near = (this.index + size - this.delay) % size;
    const far = near === 0 ? size - 1 : near - 1;
    const output = this.line[near] + (this.line[far] - this.line[near]) * this.fraction;
    this.index = (this.index + 1) % size;
    return output;
  }

  clear() {
    this.line.fill(0);
  }
}

/** @param {number} rate @param {number} pipeHz @param {number} gain @param {readonly (readonly [number, number])[]} tail */
function exhaustBurst(rate, pipeHz, gain, tail) {
  const decay = 0.95 / pipeHz;
  const duration = 9 * decay;
  const lastDelay = tail.at(-1)?.[0] ?? 0;
  const burst = new Float32Array(Math.ceil((lastDelay + duration) * rate));
  const pulses = [[0, 1], ...tail];
  const reflectionFrames = Math.round(rate / (2 * pipeHz));
  const edgeStep = 1 - Math.exp(-TURN * pipeHz * 14 / rate);
  let seed = 65537 + Math.round(pipeHz);
  for (const [delay, strength] of pulses) {
    const start = Math.round(delay * rate);
    const end = Math.min(burst.length, start + Math.ceil(duration * rate));
    let edge = 0;
    for (let i = start; i < end; i++) {
      const t = (i - start) / rate;
      const pressure = (1 - t / decay) * Math.exp(-t / decay);
      seed = (Math.imul(seed, 1664525) + 1013904223) | 0;
      edge += (seed / 0x80000000 - edge) * edgeStep;
      const crack = 1.15 * edge * Math.exp(-t * 330);
      burst[i] += gain * strength * (1 - Math.exp(-t * 8000)) * (pressure + crack);
    }
  }
  // An open pipe returns a weaker pressure wave with reversed polarity.
  for (let i = reflectionFrames; i < burst.length; i++) burst[i] -= 0.34 * burst[i - reflectionFrames];
  return burst;
}

class Turbine {
  phase = 0;
  seed = 12345;
  vent = 0;
  flutter = 0;
  armed = false;
  ventLevel = 0;
  filling = 0;

  /** @param {number} rate @param {readonly [number, number, number]} spec @param {Float32Array} sine */
  constructor(rate, [peakHz, ventGain, flutterHz], sine) {
    this.sine = sine;
    this.pitchStep = TABLE_SIZE * peakHz / rate;
    this.flutterStep = TABLE_SIZE * flutterHz / rate;
    this.ventGain = ventGain;
    this.decay = Math.exp(-1 / (rate * 0.096));
    this.attack = 1 - Math.exp(-1 / (rate * 0.006));
    this.air = new BandPass(rate, Math.min(rate * 0.38, peakHz * 1.25), 0.84);
  }

  clear() {
    this.armed = false;
    this.vent = 0;
    this.ventLevel = this.filling = 0;
    this.air.clear();
  }

  /** @param {number} load @param {number} spool */
  demand(load, spool) {
    if (load > 0.72 && spool > 0.32) this.armed = true;
    if (!this.armed || load > 0.6) return;
    this.armed = false;
    if (load > 0.12 || spool < 0.32) return;
    this.vent = spool * this.ventGain;
    this.flutter = 0;
  }

  /** @param {number} spool @param {number} target */
  next(spool, target) {
    const filling = Math.max(0, target - spool - 0.001) * spool;
    if (filling === 0 && this.filling < 1e-7 && this.vent < 1e-7 && this.ventLevel < 1e-7) return 0;
    this.filling += (filling - this.filling) * this.attack;
    this.ventLevel += (this.vent - this.ventLevel) * this.attack;
    this.phase += this.pitchStep * (0.26 + 0.74 * spool);
    if (this.phase >= TABLE_SIZE) this.phase -= TABLE_SIZE;
    const tone = lookup(this.sine, this.phase | 0, this.phase - (this.phase | 0));
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    const hiss = this.air.next(this.seed / 0x80000000);
    this.flutter += this.flutterStep * (0.55 + this.vent * 2);
    if (this.flutter >= TABLE_SIZE) this.flutter -= TABLE_SIZE;
    const relief = this.ventLevel * (0.72 + 0.28 * this.sine[this.flutter | 0]);
    this.vent *= this.decay;
    return this.filling * (0.15 * tone + 0.24 * hiss) + relief * hiss;
  }
}

export class ChargerDsp {
  phase = 0;
  cycles = 0;
  load = 0;
  spool = 0;
  gate = 0;
  dc = 0;
  bass = 0;
  manifoldLoad = 0;
  combustionMix = 1;
  intakeMix = 1;
  exhaustMix = 1;
  mechanicalMix = 1;
  releaseRemaining = -1;
  releaseStart = 0;
  loadedFrames = 0;
  popFrame = 0;
  popLevel = 0;
  popRate = 1;

  /** @param {number} sampleRate @param {string} [vehicle] */
  constructor(sampleRate, vehicle = 'charger69') {
    if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 384000) {
      throw new RangeError('Unsupported Charger DSP sample rate');
    }
    this.rate = sampleRate;
    const model = hasProceduralAudio(vehicle) ? vehicle : 'charger69';
    const { timbre, transmission } = vehicleAudio[model];
    const profile = this.profile = {
      ...timbre, idle: transmission.idleRpm,
      maxRpm: 'maxRpm' in timbre ? timbre.maxRpm : transmission.redlineRpm,
    };
    const [start, full] = 'boostRpm' in timbre ? timbre.boostRpm : [1800, 4800];
    this.boostStart = start;
    this.boostRange = full - start;
    if ('overrunPop' in timbre) {
      const { gain, tail } = timbre.overrunPop;
      this.overrunPop = exhaustBurst(sampleRate, timbre.pipes[0], gain, tail);
      this.popFrame = this.overrunPop.length;
    }
    this.rpm = profile.idle;
    this.gearMeshCycles = 'gearMeshCycles' in profile ? profile.gearMeshCycles : 0;
    this.sine = sineTable ??= Float32Array.from({ length: TABLE_SIZE }, (_, index) =>
      Math.sin(TURN * index / TABLE_SIZE));
    if (profile.supercharger || this.gearMeshCycles) this.whineWave = this.sine;
    this.turbineGain = 0;
    if ('turbine' in timbre) {
      this.turbine = new Turbine(sampleRate, timbre.turbine, this.sine);
      this.turbineGain = Math.sqrt(profile.turbo);
    }
    this.bassGain = 'bass' in timbre ? timbre.bass : 1;
    this.bassStep = 1 - Math.exp(-TURN * Math.min(155, profile.pipes[0]) / sampleRate);
    let tables = cachedTables.get(model);
    if (tables?.sampleRate !== sampleRate) {
      tables = { sampleRate, soft: bankTables(sampleRate, profile.softWidth, profile), hard: bankTables(sampleRate, profile.hardWidth, profile) };
      cachedTables.set(model, tables);
    }
    this.soft = tables.soft;
    this.hard = tables.hard;
    this.leftManifold = new Manifold(sampleRate, profile.delays[0]);
    this.rightManifold = new Manifold(sampleRate, profile.delays[1]);
    this.leftPipe = new BandPass(sampleRate, profile.pipes[0], 1.1);
    this.rightPipe = new BandPass(sampleRate, profile.pipes[1], 1.1);
    this.collector = new BandPass(sampleRate, profile.pipes[2], 1.45);
    this.intakeBody = new BandPass(sampleRate, profile.intake[0], 1);
    this.intakeAir = new BandPass(sampleRate, profile.intake[1], 0.76);
    this.mechanicalTone = new BandPass(sampleRate, 1710, 0.85);
    this.rpmStep = 1 - Math.exp(-1 / (sampleRate * 0.024));
    const [intakeRpm, intakeGain, decayMs] = profile.response;
    this.intakeRpm = intakeRpm;
    this.intakeGain = intakeGain;
    this.intakeRange = 1 / (profile.maxRpm * 0.16);
    this.manifoldStep = 1 - Math.exp(-1000 / (sampleRate * decayMs));
    this.loadStep = 1 - Math.exp(-1 / (sampleRate * 0.019));
    this.spoolStep = 1 - Math.exp(-1 / (sampleRate * 0.19));
    this.mixStep = 1 - Math.exp(-1 / (sampleRate * 0.009));
    this.gateStep = 1 / Math.ceil(sampleRate * RELEASE_SECONDS);
    this.releaseFrames = Math.ceil(sampleRate * RELEASE_SECONDS);
    this.dcStep = 1 - Math.exp(-TURN * 11 / sampleRate);
  }

  stop() {
    if (this.releaseRemaining >= 0) return;
    this.releaseRemaining = this.gate === 0 ? 0 : this.releaseFrames;
    this.releaseStart = this.gate;
  }

  clearSignal() {
    this.dc = 0;
    this.bass = 0;
    this.manifoldLoad = 0;
    this.turbine?.clear();
    this.spool = 0;
    this.leftManifold.clear();
    this.rightManifold.clear();
    this.leftPipe.clear();
    this.rightPipe.clear();
    this.collector.clear();
    this.intakeBody.clear();
    this.intakeAir.clear();
    this.mechanicalTone.clear();
  }

  /** @param {Float32Array} output @param {ChargerControls} controls */
  process(output, controls) {
    const profile = this.profile;
    const rpm = bounded(controls.rpm, MIN_RPM, profile.maxRpm, profile.idle);
    const load = bounded(controls.load, 0, 1, 0);
    const spoolTarget = profile.turbo * load * bounded((rpm - this.boostStart) / this.boostRange, 0, 1, 0);
    const gate = bounded(controls.gate, 0, 1, 0);
    const combustionMix = bounded(controls.combustion, 0, 1, 0);
    const intakeMix = bounded(controls.intake, 0, 1, 0);
    const exhaustMix = bounded(controls.exhaust, 0, 1, 0);
    const mechanicalMix = bounded(controls.mechanical, 0, 1, 0);

    const turbine = this.turbine;
    if (turbine && gate && this.releaseRemaining < 0) turbine.demand(load, this.spool);
    const pop = this.overrunPop;
    if (pop) {
      if (gate === 0 || this.releaseRemaining >= 0) {
        this.loadedFrames = 0;
        this.popFrame = pop.length;
      } else if (rpm >= profile.maxRpm * 0.65 && load >= 0.8) {
        this.loadedFrames += output.length;
      } else {
        if (this.loadedFrames >= this.rate * 0.2 && load <= 0.12 && rpm >= profile.maxRpm * 0.6) {
          this.popLevel = (0.55 + 0.45 * rpm / profile.maxRpm) * Math.min(1, 0.6 + this.loadedFrames / this.rate);
          this.popRate = 0.76 + 0.26 * rpm / profile.maxRpm + 0.17 * this.phase;
          this.popFrame = -Math.round(this.rate * (0.008 + 0.014 * this.phase));
        }
        this.loadedFrames = 0;
      }
    }

    let write = 0;
    for (; write < output.length; write++) {
      if (this.releaseRemaining === 0 || (gate === 0 && this.gate === 0)) break;
      if (this.releaseRemaining > 0) {
        this.releaseRemaining--;
        this.gate = this.releaseStart * this.releaseRemaining / this.releaseFrames;
      } else if (this.gate < gate) {
        this.gate = Math.min(this.gate + this.gateStep, gate);
      } else if (this.gate > gate) {
        this.gate = Math.max(this.gate - this.gateStep, gate);
      }

      this.rpm += (rpm - this.rpm) * this.rpmStep;
      this.load += (load - this.load) * this.loadStep;
      this.manifoldLoad += (this.load - this.manifoldLoad) * this.manifoldStep;
      const attack = Math.max(0, this.load - this.manifoldLoad);
      const lift = Math.max(0, this.manifoldLoad - this.load);
      this.spool += (spoolTarget - this.spool) * this.spoolStep;
      this.combustionMix += (combustionMix - this.combustionMix) * this.mixStep;
      this.intakeMix += (intakeMix - this.intakeMix) * this.mixStep;
      this.exhaustMix += (exhaustMix - this.exhaustMix) * this.mixStep;
      this.mechanicalMix += (mechanicalMix - this.mechanicalMix) * this.mixStep;

      const phaseIndex = this.phase * TABLE_SIZE;
      const index = Math.floor(phaseIndex);
      const fraction = phaseIndex - index;
      const softLeft = lookup(this.soft[0], index, fraction);
      const softRight = lookup(this.soft[1], index, fraction);
      const left = softLeft + this.load * (lookup(this.hard[0], index, fraction) - softLeft);
      const right = softRight + this.load * (lookup(this.hard[1], index, fraction) - softRight);
      const pulse = (left + right * profile.pulseBalance) * (0.58 + 0.42 * this.load);
      let afterfire = 0;
      if (pop && this.popFrame < pop.length) {
        if (this.popFrame >= 0) {
          const frame = Math.floor(this.popFrame);
          const next = pop[frame + 1] ?? 0;
          afterfire = (pop[frame] + (next - pop[frame]) * (this.popFrame - frame)) * this.popLevel;
        }
        this.popFrame += this.popRate;
      }
      const leftExhaust = this.leftManifold.next(left + afterfire);
      const rightExhaust = this.rightManifold.next(right + 0.72 * afterfire);
      const collector = leftExhaust + rightExhaust * profile.exhaustBalance;
      const exhaust = 0.36 * collector + 0.78 * this.leftPipe.next(leftExhaust)
        + 0.72 * this.rightPipe.next(rightExhaust) + 0.42 * this.collector.next(collector);

      this.bass += (exhaust - this.bass) * this.bassStep;
      const crankIndex = Math.floor(2 * phaseIndex);
      const crank = lookup(this.sine, crankIndex & TABLE_MASK, 2 * phaseIndex - crankIndex);
      const opening = Math.min(1, Math.max(0, (this.rpm - this.intakeRpm) * this.intakeRange + 0.5));
      const highCam = opening * opening * (3 - 2 * opening) * this.load;
      const body = this.bassGain * (0.46 * this.bass + 0.085 * crank * this.load)
        * (0.48 + 0.52 * this.load + 0.22 * this.spool + 0.54 * attack + 0.36 * lift);
      const throat = this.intakeBody.next(pulse);
      const air = this.intakeAir.next(pulse);
      const intake = throat * 0.52 + air * (0.035 * this.load + 0.22 * this.spool);
      const induction = this.intakeGain * ((0.26 * attack + 0.14 * highCam) * throat
        + (0.085 * attack + 0.075 * highCam) * air);
      const overrun = lift * (0.23 * this.bass + 0.075 * crank * this.rpm / profile.maxRpm);
      const mechanical = this.mechanicalTone.next(0.6 * pulse);
      let mix = 0.19 * pulse * this.combustionMix
        + ((0.38 + 0.24 * this.load) * exhaust + body + overrun) * this.exhaustMix
        + ((0.04 + 0.13 * this.load) * intake + induction) * this.intakeMix
        + (0.025 + 0.04 * this.rpm / profile.maxRpm) * mechanical * this.mechanicalMix;
      if (turbine) mix += turbine.next(this.spool / profile.turbo, spoolTarget / profile.turbo) * this.turbineGain * this.intakeMix;
      if (this.whineWave) {
        const tonePhase = phaseIndex * (this.gearMeshCycles || profile.blowerCycles);
        const toneIndex = Math.floor(tonePhase);
        const tone = lookup(this.whineWave, toneIndex & TABLE_MASK, tonePhase - toneIndex);
        if (this.gearMeshCycles) {
          const revs = Math.max(0, this.rpm - profile.idle) / (profile.maxRpm - profile.idle);
          mix += tone * revs * (0.045 + 0.15 * this.load) * this.mechanicalMix;
        } else {
          mix += tone * profile.supercharger * this.load * this.load * (this.rpm / profile.maxRpm) * this.intakeMix;
        }
      }
      const softened = mix / (1 + 0.75 * Math.abs(mix));
      this.dc += (softened - this.dc) * this.dcStep;
      output[write] = this.gate * (softened - this.dc);

      this.phase += this.rpm / (120 * this.rate);
      if (this.phase >= 1) {
        this.phase -= 1;
        this.cycles++;
      }
    }

    if (write < output.length) output.fill(0, write);
    if (this.gate === 0 && write > 0) this.clearSignal();
    return this.releaseRemaining !== 0;
  }
}
