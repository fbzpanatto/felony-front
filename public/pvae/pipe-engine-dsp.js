import { vehicleAudio } from './vehicle-audio.js';
import { BLOCK, Blower, Noise, Pipe, Resonator, TURN, Turbine, Turbo, bounded, ramp } from './pipe-engine-parts.js';
import { Bank, Cylinder } from './pipe-engine-exhaust.js';

const RELEASE_SECONDS = 0.025;
const COLD_AIR = 345;
/** An upshift takes the drive away for a moment and the revs sink below the next gear. Then the driveline snaps back
 * and rocks a few times, `rock` times a second. `ember` is the fire left in the gap: the note goes dull, never silent. Measured on the M3 GTR lap, youtube.com/watch?v=FstXpvGzxZI. */
const SHIFT = { ember: 0.2, sink: 0.9, rock: 13, settle: 0.08, choke: 0.6, sway: 0.03 };

/** @typedef {{ rpm: number, load: number, gate: number, gear?: number, intake: number, exhaust: number, mechanical: number }} PipeControls */

/** Two throttle trumpets breathing from one airbox. */
class Induction {
  loss = [0, 0];

  /** @param {number} rate @param {import('./pipe-engine-voices.js').PipeEngine} spec */
  constructor(rate, spec) {
    this.spec = spec;
    this.trumpets = spec.trumpet.map((meters) => {
      const pipe = new Pipe(rate);
      pipe.fit(2 * meters / COLD_AIR * rate);
      return pipe;
    });
    this.airbox = spec.airbox.map(([hz, q]) => new Resonator(rate, hz, q));
    this.step = 1 - Math.exp(-TURN * 3800 / rate);
    this.gulp = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
  }

  /** @param {number} frames @param {number} head @param {readonly Bank[]} banks @param {number} opening @param {Noise} noise */
  run(frames, head, banks, opening, noise) {
    const { gulp, sound, step } = this;
    gulp.fill(0);
    sound.fill(0);
    for (let side = 0; side < 2; side++) {
      const pipe = this.trumpets[side];
      const { demand } = banks[side];
      let loss = this.loss[side];
      for (let i = 0; i < frames; i++) {
        loss += (pipe.exit(head + i) - loss) * step;
        const mouth = demand[i] * opening * (1 + 0.1 * noise.next() * demand[i]) - 0.45 * loss;
        pipe.line[(head + i) & pipe.mask] = mouth;
        gulp[i] += mouth;
      }
      this.loss[side] = loss;
    }
    for (let index = 0; index < this.airbox.length; index++) {
      this.airbox[index].add(gulp, sound, this.spec.airbox[index][2], frames);
    }
  }
}

/** Valves ticking and straight-cut teeth meshing, heard through the gearbox casing. */
class Drivetrain {
  mesh = 0;
  final = 0;
  shaft = 0;
  tick = 0;
  grit = 0;

  /** @param {number} rate @param {import('./pipe-engine-voices.js').Knock} [knock] */
  constructor(rate, knock) {
    this.tickDecay = Math.exp(-1 / (rate * (knock?.seconds ?? 0.0006)));
    this.valves = (knock?.tones ?? [[1950, 5], [3180, 6], [5200, 5]]).map(([hz, q]) => new Resonator(rate, hz, q));
    this.casing = [[720, 2], [1480, 2.6], [2650, 2.6]].map(([hz, q]) => new Resonator(rate, hz, q));
    this.rattle = new Float64Array(BLOCK);
    this.hum = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
  }

  /**
   * @param {number} frames @param {Float64Array} degrees @param {readonly Bank[]} banks
   * @param {{ teeth: number, finalStep: number, whine: number, rattle: number }} drive @param {Noise} noise
   */
  run(frames, degrees, banks, { teeth, finalStep, whine, rattle }, noise) {
    const { hum, sound } = this;
    const [{ wave: first }, { wave: second }] = banks;
    for (let i = 0; i < frames; i++) {
      this.tick *= this.tickDecay;
      this.rattle[i] = noise.next() * this.tick * rattle;
      this.grit += (noise.next() - this.grit) * 0.006;
      const turn = TURN * degrees[i] / 360;
      this.shaft = (this.shaft + turn) % TURN;
      this.mesh = (this.mesh + teeth * turn) % TURN;
      this.final = (this.final + finalStep) % TURN;
      // Teeth never mesh evenly: the shaft wobbles the note and every firing pulse leans on it.
      const wobble = Math.sin(this.shaft);
      const tooth = this.mesh + 0.55 * wobble + 9 * this.grit;
      const lean = (1 + 0.28 * wobble + 4 * this.grit) * (0.72 + 0.22 * Math.abs(first[i] + second[i]));
      const sine = Math.sin(tooth);
      hum[i] = whine * (lean * sine * (1.24 + Math.cos(tooth) - 0.96 * sine * sine)
        + 0.6 * (1 + 5 * this.grit) * Math.sin(this.final + 6 * this.grit + 0.4 * wobble));
      sound[i] = 0.12 * hum[i];
    }
    for (const mode of this.valves) mode.add(this.rattle, sound, 1, frames);
    for (const mode of this.casing) mode.add(hum, sound, 1, frames);
  }
}

/** Straight-cut gears after the gearbox: a chord that follows road speed, not revs, and swells as the shell rings. */
class GearChord {
  flutter = 0;

  /** @param {number} rate @param {import('./pipe-engine-voices.js').GearChord} spec */
  constructor(rate, spec) {
    this.rate = rate;
    this.spec = spec;
    this.partials = spec.partials.map(([ratio, gain], index) => ({ ratio, gain, sine: Math.sin(index), cosine: Math.cos(index), swell: 0, level: 0 }));
  }

  /** @param {number} frames @param {number} step radians per frame @param {number} level @param {Float64Array} output @param {Noise} noise */
  add(frames, step, level, output, noise) {
    const pace = frames / (this.rate * this.spec.swellSeconds);
    this.flutter += noise.gauss() * Math.sqrt(2 * pace) * this.spec.flutter - this.flutter * pace;
    for (const partial of this.partials) {
      partial.swell += noise.gauss() * Math.sqrt(2 * pace) * this.spec.swell - partial.swell * pace;
      const target = partial.gain * level * Math.exp(partial.swell);
      const rise = (target - partial.level) / frames;
      const angle = Math.min(2.6, step * partial.ratio * (1 + this.flutter));
      const turnSine = Math.sin(angle);
      const turnCosine = Math.cos(angle);
      let { sine, cosine, level: loud } = partial;
      for (let i = 0; i < frames; i++) {
        const next = sine * turnCosine + cosine * turnSine;
        cosine = cosine * turnCosine - sine * turnSine;
        sine = next;
        loud += rise;
        output[i] += loud * sine;
      }
      // Rounding would slowly grow or kill the spinning pair.
      const size = 1 / Math.hypot(sine, cosine);
      partial.sine = sine * size;
      partial.cosine = cosine * size;
      partial.level = loud;
    }
  }
}

/** What one ear gets: its own bank, the opposite one, the road under the car and the cabin ringing around it. */
class Ear {
  ground = 0;
  air = 0;
  still = 0;
  sway = 0;
  soft = 0;
  dull = 0;

  /** @param {number} rate @param {number} side @param {import('./pipe-engine-voices.js').PipeEngine['cabin']} cabin */
  constructor(rate, side, cabin) {
    this.cabin = cabin;
    const frames = (/** @type {number} */ seconds) => Math.round(rate * seconds);
    this.across = frames(0.00021);
    this.bounce = frames(0.00058 + 0.00009 * side);
    this.near = frames(0.0091 + 0.0017 * side);
    this.far = frames(0.0163 - 0.0021 * side);
    const pole = (/** @type {number} */ hz) => 1 - Math.exp(-TURN * hz / rate);
    this.groundStep = pole(2600);
    this.farStep = pole(1700);
    this.softStep = pole(cabin.trim[0]);
    this.dullStep = pole(cabin.trim[1]);
    this.stillStep = pole(cabin.floor);
    this.modes = cabin.modes.map(([hz, q]) => new Resonator(rate, hz * (1 + 0.06 * side), q));
    this.dry = new Float64Array(BLOCK);
    this.room = new Float64Array(BLOCK);
  }

  /**
   * @param {number} frames @param {number} head @param {Pipe} mine @param {Pipe} other
   * @param {Float64Array} centre @param {number} makeup @param {Float64Array} output
   */
  run(frames, head, mine, other, centre, makeup, output) {
    const { dry, room, cabin: { own, other: across, modes } } = this;
    let { ground, air, still, sway, soft, dull } = this;
    for (let i = 0; i < frames; i++) {
      const at = head + i;
      ground += (mine.line[(at - this.bounce) & mine.mask] - ground) * this.groundStep;
      air += (mine.line[(at - this.near) & mine.mask] + 0.8 * other.line[(at - this.far) & other.mask] - air) * this.farStep;
      const raw = own * mine.line[at & mine.mask] + across * other.line[(at - this.across) & other.mask]
        + centre[i] + 0.34 * ground + 0.13 * air;
      // Lifting off empties the pipes at once. Two stages keep that slow shove from thumping the speaker.
      still += (raw - still) * this.stillStep;
      sway += (raw - still - sway) * this.stillStep;
      dry[i] = room[i] = raw - still - sway;
    }
    for (let index = 0; index < modes.length; index++) this.modes[index].add(dry, room, modes[index][2], frames);
    for (let i = 0; i < frames; i++) {
      const loud = room[i] * makeup;
      soft += (loud / Math.sqrt(1 + 1.3 * loud * loud) - soft) * this.softStep;
      dull += (soft - dull) * this.dullStep;
      output[i] = dull;
    }
    this.ground = ground;
    this.air = air;
    this.still = still;
    this.sway = sway;
    this.soft = soft;
    this.dull = dull;
  }
}

/**
 * Engine voice built from moving air instead of a stored wave. Each exhaust valve sends its own
 * pressure pulse down its own pipe, and the pipes reflect, mix and tear it on the way out.
 */
export class PipeEngineDsp {
  phase = 0;
  cycles = 0;
  gate = 0;
  head = 0;
  load = 0;
  fire = 0;
  heat = 0.3;
  overrun = 0;
  wander = 0;
  wanderGoal = 0;
  wanderFrames = 0;
  cutFrames = 0;
  bark = 0;
  rocking = 1;
  strain = 0;
  /** 1 while a variable cam runs on its tall lobes. */
  wild = 0;
  fuel = 0;
  /** Strength of the loudest pop since the last look, 0 to about 1. The reader clears it. */
  popped = 0;
  gear = 0;
  chordSpeed = 0;
  chordHold = 0;
  chordGap = 0;
  chordClimb = 0;
  releaseRemaining = -1;
  releaseStart = 0;
  noise = new Noise(20011);
  degrees = new Float64Array(BLOCK);
  centre = new Float64Array(BLOCK);

  /** @param {number} sampleRate @param {import('./vehicle-audio.js').PipeVehicle} vehicle @param {import('./pipe-engine-voices.js').PipeEngine} [pipes] */
  constructor(sampleRate, vehicle, pipes = vehicleAudio[vehicle].pipes) {
    if (!Number.isFinite(sampleRate) || sampleRate < 8000 || sampleRate > 384000) {
      throw new RangeError('Unsupported pipe engine sample rate');
    }
    const { transmission } = vehicleAudio[vehicle];
    this.rate = sampleRate;
    // A block must stay shorter than the shortest pipe, even with its front running early.
    this.block = Math.min(BLOCK, Math.floor(sampleRate / 2300));
    this.spec = pipes;
    this.pace = pipes.pace ?? 1;
    this.idle = transmission.idleRpm;
    this.redline = transmission.redlineRpm;
    this.speeds = transmission.gearRedlineSpeedsMps;
    this.reverseSpeed = transmission.reverseRedlineSpeedMps;
    this.rpm = this.rpmLead = this.idle;
    this.cylinders = pipes.cylinders.map((cylinder) => new Cylinder(sampleRate, cylinder));
    this.banks = [0, 1].map((side) => new Bank(sampleRate, side, pipes, this.cylinders));
    this.heard = [new Pipe(sampleRate), new Pipe(sampleRate)];
    this.ears = [0, 1].map((side) => new Ear(sampleRate, side, pipes.cabin));
    this.ear = [new Float64Array(BLOCK), new Float64Array(BLOCK)];
    this.induction = new Induction(sampleRate, pipes);
    this.blower = pipes.blower && new Blower(sampleRate, pipes.blower);
    this.turbine = pipes.turbine && new Turbine(sampleRate, pipes.turbine);
    this.turbo = pipes.turbo && new Turbo(sampleRate, pipes.turbo);
    this.drivetrain = new Drivetrain(sampleRate, pipes.knock);
    this.shift = pipes.shift ?? { gap: 0.11, bark: 1 };
    this.chord = pipes.gears.chord && new GearChord(sampleRate, pipes.gears.chord);
    this.releaseFrames = Math.ceil(sampleRate * RELEASE_SECONDS);
    this.rpmStep = 1 - Math.exp(-TURN * 9 / sampleRate);
    this.charge = {
      fire: 0, throttle: 0, revs: 0, scatter: 0, jitter: 0, tear: 0, rise: 0, stray: 0,
      breath: pipes.burn.breath, strayStrength: pipes.overrun.strength, strayLate: pipes.overrun.late,
      blowdown: Math.exp(-1 / (sampleRate * 0.00115)),
      valveStep: 1 - Math.exp(-TURN * 9000 / sampleRate),
      steepness: pipes.steepness,
    };
  }

  /** @param {number} seconds @param {number} frames */
  glide(seconds, frames) {
    return 1 - Math.exp(-frames / (this.rate * seconds));
  }

  stop() {
    if (this.releaseRemaining >= 0) return;
    this.releaseRemaining = this.gate === 0 ? 0 : this.releaseFrames;
    this.releaseStart = this.gate;
  }

  /** @param {number} frames @param {number} load @param {number} gear */
  steer(frames, load, gear) {
    if (gear !== this.gear) {
      if (gear > this.gear && this.gear >= 0 && this.rpm > 0.4 * this.redline && this.load > 0.25) {
        this.cutFrames = Math.round(this.rate * this.shift.gap);
        this.bark = (0.4 + 0.8 * this.load) * this.shift.bark;
      }
      this.gear = gear;
      this.chordHold = 0.16 * this.rate;
    }
    if (this.load - load > 0.02 && this.rpm > 0.45 * this.redline && this.cutFrames <= 0) {
      this.fuel = Math.min(1, this.fuel + (this.load - load) * this.glide(0.03, frames) * 1.6);
    }
    this.fuel *= 1 - this.glide(load > 0.25 ? 0.08 : 0.7, frames);
    const cut = this.cutFrames > 0;
    const pull = cut ? 0 : load;
    this.load += (pull - this.load) * this.glide(cut ? 0.012 : load > this.load ? 0.02 : 0.03, frames);
    this.rocking = cut ? 0 : this.rocking + frames / this.rate;
    // The makeup gain below would lift the gap of a shift right back up, so it waits for the drive to return.
    if (this.rocking > SHIFT.settle) this.strain += (this.load - this.strain) * this.glide(0.012, frames);

    const { charge, spec: { burn, overrun, cam } } = this;
    if (cam) this.wild = ramp(cam.rpm - 120, cam.rpm + 120, this.rpm);
    const revs = this.rpm / this.redline;
    const lumpy = ramp(0.35, 0.12, revs);
    this.overrun = ramp(0.2, 0.32, revs) * ramp(0.1, 0.02, this.load);
    this.fuel = Math.max(this.fuel, overrun.linger * this.overrun);
    const filling = 0.72 + 0.34 * ramp(0.2, 0.75, revs) - 0.08 * ramp(0.92, 1, revs) + (cam ? cam.fire * this.wild : 0);
    const choke = 1 - SHIFT.choke * Math.exp(-this.rocking / SHIFT.settle) * Math.sin(Math.PI * SHIFT.rock * this.rocking) ** 2;
    // A closed throttle still burns enough to idle; at speed the injection stops and the engine only pumps.
    const fire = cut ? SHIFT.ember : choke * Math.max(this.load ** 0.8 * filling, 0.17 * (1 - this.overrun)) - overrun.pump * this.overrun;
    this.fire += (fire - this.fire) * this.glide(0.006, frames);
    this.heat += (0.15 + 0.6 * this.load + 0.3 * revs - this.heat) * this.glide(0.5, frames);
    if (cut) {
      this.cutFrames -= frames;
      if (this.cutFrames <= 0) {
        if (this.bark > 0) {
          this.banks[0].ignite(this.bark, this.noise);
          this.banks[1].ignite(this.bark * 0.8, this.noise);
        }
        if (load < 0.2) this.fuel = 1;
      }
    }
    this.wanderFrames -= frames;
    if (this.wanderFrames <= 0) {
      this.wanderFrames = this.rate * (0.07 + 0.09 * (1 + this.noise.next()));
      this.wanderGoal = this.noise.gauss() * (0.0014 + 0.013 * ramp(0.35, 0.1, revs));
    }
    this.wander += (this.wanderGoal - this.wander) * this.glide(0.08, frames);

    charge.fire = this.fire;
    charge.throttle = this.load;
    charge.revs = revs;
    charge.scatter = burn.scatter + 0.16 * Math.max(lumpy, 0.6 * this.overrun);
    charge.stray = overrun.stray * this.overrun;
    charge.jitter = burn.jitter + 3 * lumpy;
    charge.tear = 0.05 + 0.1 * this.load;
    const step = 6 * this.pace * this.rpm / this.rate;
    charge.rise = 1 / (Math.min(this.spec.valveSnap, 0.0006 * this.rate * step) + 0.00006 * this.rate * step);

    // Hot gas carries sound almost twice as fast as cold air, so the pipes sharpen as they heat up.
    const framesPerMeter = this.rate / (455 + 175 * this.heat);
    for (const cylinder of this.cylinders) cylinder.fit(framesPerMeter);
    const jet = 1100 + 2300 * revs * (0.4 + 0.6 * this.load);
    this.banks.forEach((bank, side) => {
      bank.fit(framesPerMeter);
      bank.jet.tune(jet * (1 + 0.13 * side));
    });
  }

  /** @param {number} frames @param {number} rpm */
  crank(frames, rpm) {
    const turn = 6 * this.pace * (1 + this.wander) / this.rate;
    for (let i = 0; i < frames; i++) {
      this.rpmLead += (rpm - this.rpmLead) * this.rpmStep;
      this.rpm += (this.rpmLead - this.rpm) * this.rpmStep;
      this.degrees[i] = this.rpm * turn;
      this.phase += this.degrees[i] / 720;
    }
    if (this.phase >= 1) {
      this.phase -= 1;
      this.cycles++;
    }
  }

  /** @param {number} frames @param {number} head */
  burn(frames, head) {
    const { banks, noise, spec: { overrun } } = this;
    for (const bank of banks) {
      bank.incoming.fill(0);
      bank.demand.fill(0);
    }
    for (const cylinder of this.cylinders) {
      const bank = banks[cylinder.bank];
      cylinder.run(frames, head, this.degrees, this.charge, noise, bank.incoming, bank.demand);
      if (!cylinder.fired) continue;
      this.drivetrain.tick += 0.95 + 0.5 * noise.next();
      if (this.fuel > 0.05 && this.load < 0.2 && Math.abs(noise.next()) < overrun.popChance * this.fuel) {
        const strength = (0.25 + noise.next() ** 2) * (0.4 + 0.6 * this.fuel);
        bank.ignite(overrun.pop * strength, noise);
        this.popped = Math.max(this.popped, strength);
      }
    }
  }

  /** @param {Float32Array} left @param {PipeControls} controls @param {Float32Array} [right] */
  process(left, controls, right) {
    const { spec, banks, heard, noise, centre, induction, drivetrain, redline } = this;
    const revving = bounded(controls.rpm, 500, redline, this.idle);
    const load = bounded(controls.load, 0, 1, 0);
    const gate = bounded(controls.gate, 0, 1, 0);
    const gear = Math.round(bounded(controls.gear ?? 0, -1, this.speeds.length - 1, 0));
    if (this.releaseRemaining === 0 || (gate === 0 && this.gate === 0)) {
      left.fill(0);
      right?.fill(0);
      return this.releaseRemaining !== 0;
    }
    this.steer(left.length, load, gear);

    const rpm = revving * (this.cutFrames > 0 ? SHIFT.sink
      : 1 + SHIFT.sway * Math.exp(-this.rocking / SHIFT.settle) * Math.sin(TURN * SHIFT.rock * this.rocking));
    const revs = this.rpm / redline;
    const throttle = this.load;
    const exhaustMix = spec.mix.exhaust * bounded(controls.exhaust, 0, 1, 0);
    const intakeMix = spec.mix.intake * bounded(controls.intake, 0, 1, 0) * (1 + (spec.cam?.intake ?? 0) * this.wild);
    const mechanicalMix = spec.mix.mechanical * bounded(controls.mechanical, 0, 1, 0);
    // Ears and microphones compress: without this a closed throttle would vanish behind the wind.
    const makeup = spec.mix.level / (spec.mix.closed * (0.025 + 0.04 * revs) + this.strain * (0.07 + 0.015 * revs));
    const roadSpeed = (gear < 0 ? this.reverseSpeed : this.speeds[gear]) * revs;
    const drive = {
      teeth: gear < 0 ? spec.gears.reverse : spec.gears.teeth[gear],
      finalStep: TURN * roadSpeed * spec.gears.finalTeethPerMeter / this.rate,
      whine: spec.gears.level * revs * (0.42 + 0.58 * throttle),
      rattle: spec.knock ? spec.knock.level * (0.55 + 0.45 * throttle) : 0.006 + 0.03 * revs,
    };
    // The gear changes at once but the revs take a moment to follow. The chord keeps its own climb until they do, or it would chirp.
    if (this.chordHold > 0) {
      this.chordHold -= left.length;
      this.chordSpeed += this.chordClimb;
      this.chordGap = this.chordSpeed - roadSpeed;
    } else {
      this.chordGap *= 1 - this.glide(0.04, left.length);
      const speed = roadSpeed + this.chordGap;
      this.chordClimb += (speed - this.chordSpeed - this.chordClimb) * this.glide(0.1, left.length);
      this.chordSpeed = speed;
    }
    const chordStep = TURN * this.chordSpeed * spec.gears.finalTeethPerMeter / this.rate;
    const coast = spec.gears.chord?.coast ?? 0;
    const chordLevel = Math.min(1, this.chordSpeed / 25) * (coast + (1 - coast) * throttle);
    const opening = 0.05 + 0.95 * throttle ** 1.2;

    for (let start = 0; start < left.length; start += this.block) {
      const frames = Math.min(this.block, left.length - start);
      const head = this.head;
      this.crank(frames, rpm);
      this.burn(frames, head);
      for (const bank of banks) bank.collect(frames, head, noise);
      for (let side = 0; side < 2; side++) {
        banks[side].release(frames, head, banks[1 - side].wave, 0.35 * revs * throttle, noise);
        const { line, mask } = heard[side];
        for (let i = 0; i < frames; i++) line[(head + i) & mask] = banks[side].sound[i] * exhaustMix;
      }
      induction.run(frames, head, banks, opening, noise);
      this.blower?.run(frames, this.degrees, banks, throttle, revs, noise);
      this.turbine?.run(frames, load, revs, noise);
      this.turbo?.run(frames, load, revs, noise);
      drivetrain.run(frames, this.degrees, banks, drive, noise);
      this.chord?.add(frames, chordStep, chordLevel, drivetrain.sound, noise);
      for (let i = 0; i < frames; i++) {
        const breath = induction.sound[i] + (this.blower?.sound[i] ?? 0) + (this.turbine?.sound[i] ?? 0) + (this.turbo?.sound[i] ?? 0);
        centre[i] = 1.16 * breath * intakeMix + drivetrain.sound[i] * mechanicalMix;
      }
      for (let side = 0; side < 2; side++) {
        this.ears[side].run(frames, head, heard[side], heard[1 - side], centre, makeup, this.ear[side]);
      }
      this.fade(left, right, start, frames, gate);
      this.head = (head + frames) & 0x3fffffff;
    }
    return this.releaseRemaining !== 0;
  }

  /** @param {Float32Array} left @param {Float32Array | undefined} right @param {number} start @param {number} frames @param {number} gate */
  fade(left, right, start, frames, gate) {
    const [first, second] = this.ear;
    const step = 1 / this.releaseFrames;
    for (let i = 0; i < frames; i++) {
      if (this.releaseRemaining >= 0) {
        this.releaseRemaining = Math.max(0, this.releaseRemaining - 1);
        this.gate = this.releaseStart * this.releaseRemaining / this.releaseFrames;
      } else {
        this.gate += Math.min(step, Math.max(-step, gate - this.gate));
      }
      left[start + i] = this.gate * (right ? first[i] : 0.5 * (first[i] + second[i]));
      if (right) right[start + i] = this.gate * second[i];
    }
  }
}
