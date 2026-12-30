import { BLOCK, Pipe, Resonator } from './pipe-engine-parts.js';

const CYCLE = 720;
// Degrees after the exhaust valve opens.
const EXHAUST_OPEN = 275;
const INTAKE_START = 212;
const INTAKE_OPEN = 282;
const PRIMARY_LOSS = 0.985;
const END_REFLECTION = 0.86;

/**
 * What every cylinder shares during one block.
 * @typedef {{ fire: number, throttle: number, revs: number, scatter: number, breath: number, jitter: number, tear: number,
 * stray: number, strayStrength: number, strayLate: number, blowdown: number, rise: number, valveStep: number, steepness: number }} Charge
 */

/** One cylinder and its own exhaust pipe. The valve sends a pressure pulse, and hears what the pipe returns. */
export class Cylinder {
  pressure = 0;
  breath = 1;
  late = 0;
  loss = 0;
  fired = false;

  /** @param {number} rate @param {readonly [degrees: number, bank: 0 | 1, meters: number]} spec */
  constructor(rate, [degrees, bank, meters]) {
    this.angle = (CYCLE - degrees) % CYCLE;
    this.bank = bank;
    this.meters = meters;
    this.out = new Pipe(rate);
    this.back = new Pipe(rate);
    this.wave = new Float64Array(BLOCK);
  }

  /** @param {number} frames */
  fit(frames) {
    this.out.fit(this.meters * frames);
    this.back.fit(this.meters * frames);
  }

  /**
   * @param {number} frames @param {number} head @param {Float64Array} degrees @param {Charge} charge
   * @param {import('./pipe-engine-parts.js').Noise} noise @param {Float64Array} incoming @param {Float64Array} demand
   */
  run(frames, head, degrees, charge, noise, incoming, demand) {
    const { out, back, wave } = this;
    const { valveStep, steepness, blowdown, rise, tear } = charge;
    const stroked = (0.05 + 0.2 * charge.revs) * (0.4 + 0.6 * charge.throttle);
    let { angle, pressure, breath, late, loss } = this;
    this.fired = false;
    for (let i = 0; i < frames; i++) {
      angle += degrees[i];
      if (angle >= CYCLE) {
        angle -= CYCLE;
        // No two burns are equal. Without this scatter the ear hears a synthesizer.
        pressure = 1.55 * charge.fire * (1 + charge.scatter * noise.gauss());
        breath = 1 + charge.breath * noise.gauss();
        // A negative delay would open the valve on a pulse already under way: an audible click.
        late = 5 + charge.jitter * noise.gauss();
        if (charge.stray > 0 && Math.abs(noise.next()) < charge.stray) {
          pressure += 1.55 * charge.strayStrength * Math.abs(noise.next());
          late += charge.strayLate * noise.gauss();
        }
        late = Math.max(0, late);
        this.fired = true;
      }
      const open = angle - late;
      let source = 0;
      let reflection = 0.95;
      if (open > 0 && open < EXHAUST_OPEN) {
        const burst = (open * rise) ** 2;
        const stroke = open / EXHAUST_OPEN;
        const lift = 4 * stroke * (1 - stroke);
        pressure *= blowdown;
        source = pressure * burst / (1 + burst) + stroked * lift * lift * breath;
        source += noise.next() * tear * source * lift;
        reflection -= 0.45 * lift;
      }
      loss += (back.exit(head + i) - loss) * valveStep;
      out.line[(head + i) & out.mask] = source + reflection * loss;
      const arriving = out.crack(head + i, steepness);
      wave[i] = arriving;
      incoming[i] += arriving;

      const suck = angle - INTAKE_START;
      if (suck > 0 && suck < INTAKE_OPEN) {
        // The valve shuts on moving air, so the gulp ends more sharply than it starts.
        const stroke = (suck / INTAKE_OPEN) ** 2;
        demand[i] += 4 * stroke * (1 - stroke) * breath;
      }
    }
    this.angle = angle;
    this.pressure = pressure;
    this.breath = breath;
    this.late = late;
    this.loss = loss;
  }
}

/** One bank after the primaries: collector, secondary pipe, silencer, tailpipe and open end. */
export class Bank {
  turbulence = 0;
  silencerOut = 0;
  silencerBack = 0;
  end = 0;
  radiated = 0;
  body = 0;
  pop = 0;
  popAge = 0;
  popRise = 1;
  popTail = 0;
  popDecay = 0;

  /** @param {number} rate @param {number} index @param {import('./pipe-engine-voices.js').PipeEngine} spec @param {readonly Cylinder[]} cylinders */
  constructor(rate, index, spec, cylinders) {
    this.rate = rate;
    this.spec = spec;
    this.cylinders = cylinders.filter((cylinder) => cylinder.bank === index);
    this.secondaryMeters = spec.secondary[index] * 1.06;
    this.tailMeters = spec.tail[index] * 1.14;
    this.secondaryOut = new Pipe(rate);
    this.secondaryBack = new Pipe(rate);
    this.tailOut = new Pipe(rate);
    this.tailBack = new Pipe(rate);
    this.jet = new Resonator(rate, 1800, 0.5);
    this.incoming = new Float64Array(BLOCK);
    this.demand = new Float64Array(BLOCK);
    this.joint = new Float64Array(BLOCK);
    this.wave = new Float64Array(BLOCK);
    this.hiss = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
    this.silencerStep = this.pole(spec.silencer[0]);
    this.endStep = this.pole(spec.mouth.reflect);
    this.radiationStep = this.pole(spec.mouth.radiate);
    this.bodyStep = this.pole(spec.mouth.body);
  }

  /** @param {number} hz */
  pole(hz) {
    return 1 - Math.exp(-2 * Math.PI * hz / this.rate);
  }

  /** @param {number} frames */
  fit(frames) {
    this.secondaryOut.fit(this.secondaryMeters * frames);
    this.secondaryBack.fit(this.secondaryMeters * frames);
    this.tailOut.fit(this.tailMeters * frames);
    this.tailBack.fit(this.tailMeters * frames);
  }

  /** Unburnt fuel lights up in the collector. @param {number} strength @param {import('./pipe-engine-parts.js').Noise} noise */
  ignite(strength, noise) {
    this.pop = strength;
    this.popAge = 0;
    this.popRise = this.rate * (0.00016 + 0.00022 * Math.abs(noise.next()));
    this.popTail = 1;
    this.popDecay = Math.exp(-1 / (this.rate * this.spec.overrun.popSeconds * (0.4 + Math.abs(noise.next()))));
  }

  /** @param {number} frames @param {number} head @param {import('./pipe-engine-parts.js').Noise} noise */
  collect(frames, head, noise) {
    const { incoming, joint, wave, secondaryBack, secondaryOut } = this;
    const { area, turbulence, steepness } = this.spec;
    const share = 2 / (this.cylinders.length + area);
    for (let i = 0; i < frames; i++) {
      const back = secondaryBack.exit(head + i);
      const pressure = share * (incoming[i] + area * back);
      joint[i] = pressure;
      this.turbulence += (noise.next() - this.turbulence) * 0.4;
      let sent = pressure - back;
      if (this.pop > 0) {
        const age = this.popAge++ / this.popRise;
        this.popTail *= this.popDecay;
        sent += this.pop * (2.4 * age * Math.exp(1 - age) + this.spec.overrun.popHiss * this.turbulence * this.popTail);
        if (this.popTail < 0.001) this.pop = 0;
      }
      const surge = (pressure - 2 * back) ** 2;
      secondaryOut.line[(head + i) & secondaryOut.mask] = sent + turbulence * this.turbulence * surge / (1 + surge);
      wave[i] = secondaryOut.crack(head + i, steepness);
    }
    for (const { back, wave: sent } of this.cylinders) {
      for (let i = 0; i < frames; i++) back.line[(head + i) & back.mask] = (joint[i] - sent[i]) * PRIMARY_LOSS;
    }
  }

  /**
   * @param {number} frames @param {number} head @param {Float64Array} other wave of the opposite bank
   * @param {number} draught steady gas speed @param {import('./pipe-engine-parts.js').Noise} noise
   */
  release(frames, head, other, draught, noise) {
    const { wave, hiss, sound, tailOut, tailBack, secondaryBack, silencerStep, endStep, radiationStep, bodyStep } = this;
    const { crossover, silencer, jet, mouth: { bass } } = this.spec;
    let { silencerOut, silencerBack, end, radiated, body } = this;
    for (let i = 0; i < frames; i++) {
      const at = head + i;
      const through = wave[i] + (other[i] - wave[i]) * crossover;
      silencerOut += (through - silencerOut) * silencerStep;
      silencerBack += (tailBack.exit(at) - silencerBack) * silencerStep;
      secondaryBack.line[at & secondaryBack.mask] = 0.9 * silencerBack - 0.12 * silencerOut;
      tailOut.line[at & tailOut.mask] = silencerOut + (through - silencerOut) * silencer[1];
      const leaving = tailOut.exit(at);
      end += (leaving - end) * endStep;
      tailBack.line[at & tailBack.mask] = -END_REFLECTION * end;
      const flow = leaving + END_REFLECTION * end;
      radiated += (flow - radiated) * radiationStep;
      body += (flow - body) * bodyStep;
      const speed = Math.abs(flow) + draught;
      hiss[i] = noise.next() * speed * speed / (1 + speed);
      sound[i] = flow - radiated + bass * body;
    }
    this.jet.add(hiss, sound, jet, frames);
    this.silencerOut = silencerOut;
    this.silencerBack = silencerBack;
    this.end = end;
    this.radiated = radiated;
    this.body = body;
  }
}
