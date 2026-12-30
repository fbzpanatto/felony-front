/** Most frames rendered at a time. Every pipe is longer than this, so a block never needs its own echo. */
export const BLOCK = 16;
export const TURN = 2 * Math.PI;

/** @param {number} value @param {number} min @param {number} max @param {number} fallback */
export function bounded(value, min, max, fallback) {
  return Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** @param {number} from @param {number} to @param {number} value */
export function ramp(from, to, value) {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

export class Noise {
  /** @param {number} seed */
  constructor(seed) {
    this.seed = seed;
  }

  next() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) | 0;
    return this.seed / 0x80000000;
  }

  gauss() {
    return (this.next() + this.next() + this.next()) * 0.98;
  }
}

/** A pipe of moving air: write at the head, read any fractional delay behind it. */
export class Pipe {
  whole = 1;
  part = 0;

  /** @param {number} sampleRate */
  constructor(sampleRate) {
    this.line = new Float32Array(2 ** Math.ceil(Math.log2(sampleRate * 0.03)));
    this.mask = this.line.length - 1;
  }

  /** @param {number} frames */
  fit(frames) {
    this.whole = Math.floor(frames);
    this.part = frames - this.whole;
  }

  /** The wave that entered one pipe length ago. @param {number} head */
  exit(head) {
    const index = head - this.whole;
    const near = this.line[index & this.mask];
    return near + (this.line[(index - 1) & this.mask] - near) * this.part;
  }

  /**
   * Strong pressure travels faster than weak pressure: the front catches up and turns into a crack.
   * @param {number} head @param {number} steepness
   */
  crack(head, steepness) {
    const lead = Math.min(0.6, Math.max(-0.6, steepness * this.exit(head)));
    const position = head - (this.whole + this.part) * (1 - lead);
    const index = Math.floor(position);
    const near = this.line[index & this.mask];
    return near + (this.line[(index + 1) & this.mask] - near) * (position - index);
  }
}

export class Resonator {
  low = 0;
  band = 0;
  a1 = 0;
  a2 = 0;
  a3 = 0;

  /** @param {number} sampleRate @param {number} hz @param {number} q */
  constructor(sampleRate, hz, q) {
    this.rate = sampleRate;
    this.damping = 1 / q;
    this.tune(hz);
  }

  /** @param {number} hz */
  tune(hz) {
    const g = Math.tan(Math.PI * Math.min(0.45, hz / this.rate));
    this.a1 = 1 / (1 + g * (g + this.damping));
    this.a2 = g * this.a1;
    this.a3 = g * this.a2;
  }

  /** @param {Float64Array} input @param {Float64Array} output @param {number} gain @param {number} frames */
  add(input, output, gain, frames) {
    const { a1, a2, a3 } = this;
    const level = gain * this.damping;
    let { low, band } = this;
    for (let i = 0; i < frames; i++) {
      const rest = input[i] - low;
      const middle = a1 * band + a2 * rest;
      const bottom = low + a2 * band + a3 * rest;
      band = 2 * middle - band;
      low = 2 * bottom - low;
      output[i] += middle * level;
    }
    this.low = low;
    this.band = band;
  }
}

/** Roots blower on a belt: every rotor lobe hands a pocket of air to the engine, so the whine climbs with the revs.
 * The throttle loads it; off the throttle a bypass opens and only the empty rotors are left singing. */
export class Blower {
  turn = 0;
  slip = 0;
  boost = 0;

  /** @param {number} rate @param {import('./pipe-engine-voices.js').Blower} spec */
  constructor(rate, spec) {
    this.spec = spec;
    this.lag = 1 - Math.exp(-BLOCK / (rate * 0.05));
    this.scoop = spec.scoop.map(([hz, q]) => new Resonator(rate, hz, q));
    this.air = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
  }

  /** @param {number} frames @param {Float64Array} degrees @param {readonly { demand: Float64Array }[]} banks @param {number} throttle @param {number} revs @param {Noise} noise */
  run(frames, degrees, banks, throttle, revs, noise) {
    const { air, sound, spec: { ratio, lobes, bypass, hiss, uneven, partials, scoop } } = this;
    const [{ demand: first }, { demand: second }] = banks;
    this.boost += (bypass + (1 - bypass) * throttle - this.boost) * this.lag;
    const push = this.boost * revs ** 1.4;
    for (let i = 0; i < frames; i++) {
      // The belt slips and stretches a little, and no two lobes seal the same.
      this.slip += (noise.next() - this.slip) * 0.004;
      this.turn = (this.turn + degrees[i] / 360 * ratio) % 1;
      const rotor = TURN * this.turn;
      const lobe = lobes * rotor + 0.35 * Math.sin(rotor) + 14 * this.slip;
      let pulse = 0;
      for (let index = 0; index < partials.length; index++) pulse += partials[index] * Math.sin((index + 1) * lobe + index);
      const seal = 1 + uneven * (Math.sin(rotor) + 0.7 * Math.sin(2 * rotor + 1));
      // Each cylinder that breathes in pulls the boost down for a moment, so the whine trembles with the engine.
      const draw = 1 - 0.35 * Math.min(1, first[i] + second[i]);
      air[i] = push * draw * seal * (pulse + hiss * noise.next() * (1 + pulse));
      sound[i] = 0.3 * air[i];
    }
    for (let index = 0; index < scoop.length; index++) this.scoop[index].add(air, sound, scoop[index][2], frames);
  }
}

/** Exhaust turbocharger: it answers late, whistles through its blades and lets the trapped air out when the foot lifts. */
export class Turbo {
  spool = 0;
  settled = 0;
  sigh = 0;
  chop = 0;
  tremble = 0;
  phase = 0;

  /** @param {number} rate @param {import('./pipe-engine-voices.js').Turbo} spec */
  constructor(rate, spec) {
    this.rate = rate;
    this.spec = spec;
    this.rush = new Resonator(rate, spec.hz * 0.3, 0.7);
    this.vent = new Resonator(rate, spec.vent[0], 0.9);
    this.air = new Float64Array(BLOCK);
    this.freed = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
  }

  /** @param {number} frames @param {number} throttle @param {number} revs @param {Noise} noise */
  run(frames, throttle, revs, noise) {
    const { rate, air, freed, sound, spec: { hz, lag, whistle, hiss, vent, chop } } = this;
    const goal = ramp(0.12, 0.62, revs) * (0.15 + 0.85 * throttle);
    this.spool += (goal - this.spool) * (1 - Math.exp(-frames / (rate * (goal > this.spool ? lag : 0.45))));
    // Boost still in the pipes after the lift is what the valve has to throw away.
    const trapped = this.spool * Math.max(0, this.settled - throttle);
    this.settled += (throttle - this.settled) * (1 - Math.exp(-frames / (rate * 0.12)));
    this.sigh += (trapped - this.sigh) * (1 - Math.exp(-frames / (rate * (trapped > this.sigh ? 0.008 : 0.14))));
    this.chop = (this.chop + TURN * chop * (0.7 + 0.6 * this.sigh) * frames / rate) % TURN;
    const beat = chop > 0 ? Math.max(0, Math.sin(this.chop)) ** 2 : 0.6;
    this.tremble += (noise.next() - this.tremble) * 0.02;
    const { spool } = this;
    const step = TURN * hz * (0.3 + 0.7 * spool) * (1 + 0.1 * this.tremble) / rate;
    const blade = whistle * spool ** 2 * (0.3 + 0.7 * throttle) * (1 + 5 * this.tremble);
    const rush = hiss * spool ** 2 * throttle, out = vent[1] * this.sigh * beat;
    for (let i = 0; i < frames; i++) {
      this.phase += step;
      sound[i] = blade * Math.sin(this.phase);
      air[i] = rush * noise.next();
      freed[i] = out * noise.next();
    }
    this.phase %= TURN;
    this.rush.add(air, sound, 1, frames);
    this.vent.add(freed, sound, 1, frames);
  }
}

/** Jet turbine on its own shaft. It spools up after the throttle and coasts down after the lift, so its whistle
 * slides while the engine note jumps from gear to gear. */
export class Turbine {
  tremble = 0;
  gust = 0;
  snap = 0;
  thump = 0;
  chop = 0;
  /** Follows the throttle a moment late: above it the flame has just caught, below it the air has nowhere to go. */
  settled = 0;

  /** @param {number} rate @param {import('./pipe-engine-voices.js').Turbine} spec */
  constructor(rate, spec) {
    this.rate = rate;
    this.spec = spec;
    this.spool = spec.idle;
    this.phases = spec.whistle.map((_, index) => 1.7 * index);
    this.swells = spec.whistle.map(() => 0);
    this.roar = spec.roar.map(([hz, q]) => new Resonator(rate, hz, q));
    this.gasp = new Resonator(rate, spec.flutter[0], 1.1);
    this.air = new Float64Array(BLOCK);
    this.choked = new Float64Array(BLOCK);
    this.sound = new Float64Array(BLOCK);
  }

  /** @param {number} frames @param {number} throttle @param {number} revs @param {Noise} noise */
  run(frames, throttle, revs, noise) {
    const { rate, air, choked, sound, phases, swells, spec: { hz, idle, spoolUp, spoolDown, coast, whistle, roar, boom, crackle, flutter } } = this;
    const goal = idle + (1 - idle) * (0.35 * revs + 0.65 * throttle);
    this.spool += (goal - this.spool) * (1 - Math.exp(-frames / (rate * (goal > this.spool ? spoolUp : spoolDown))));
    this.settled += (throttle - this.settled) * (1 - Math.exp(-frames / (rate * 0.3)));
    const { spool } = this;
    const lit = Math.max(0, throttle - this.settled), stall = Math.max(0, this.settled - throttle);
    const push = spool ** 2 * (coast + (1 - coast) * throttle) + 2.2 * lit;
    const snaps = 90 * throttle / rate, die = Math.exp(-1 / (rate * 0.0005));
    const thumpStep = TURN * (44 + 40 * lit) / rate;
    // Air caught by the shut throttle beats back through the blades: quick at first, then slower.
    this.chop = (this.chop + TURN * (7 + 17 * stall) * frames / rate) % TURN;
    const gasp = flutter[1] * Math.min(1, 2 * stall) * Math.max(0, Math.sin(this.chop)) ** 2;
    for (let i = 0; i < frames; i++) {
      this.gust += (noise.next() - this.gust) * 0.003;
      air[i] = push * noise.next() * (1 + 9 * this.gust);
      // A hot jet tears the air: sharp pushes with no pull behind them.
      this.snap *= die;
      if (Math.abs(noise.next()) < snaps) this.snap += crackle * noise.next() ** 2;
      choked[i] = gasp * noise.next();
      this.thump += thumpStep;
      sound[i] = this.snap + boom * lit * Math.sin(this.thump);
    }
    this.thump %= TURN;
    this.tremble += (noise.next() - this.tremble) * 0.01;
    for (let index = 0; index < whistle.length; index++) {
      const [ratio, gain] = whistle[index];
      const note = hz * ratio * spool * (1 + 0.12 * this.tremble - 0.05 * Math.min(1, 2 * stall) * Math.sin(this.chop));
      if (note > 0.45 * rate) continue;
      // Blades never pass the same air twice, so every whistle swells and fades on its own.
      swells[index] += (noise.next() - swells[index]) * 0.02;
      const level = gain * spool ** 2 * (1 + 6 * swells[index]);
      const step = TURN * note / rate;
      for (let i = 0; i < frames; i++) sound[i] += level * Math.sin(phases[index] += step);
      phases[index] %= TURN;
    }
    for (let index = 0; index < roar.length; index++) this.roar[index].add(air, sound, roar[index][2], frames);
    this.gasp.add(choked, sound, 1, frames);
  }
}
