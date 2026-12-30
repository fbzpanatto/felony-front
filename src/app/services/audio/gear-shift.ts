/** Seconds the engine goes quiet while the gears change, and when the gas left in the pipe goes off. */
const GAP = .085, BANG_AT = .05;
/** The bang comes back from the walls around the car: delay, s, and level. */
const ECHOES = [[.021, .42], [.039, .27], [.066, .16]] as const;

export interface ShiftLevels { bang: number; clunk: number; cut: number }

/** A gear change that is felt: the engine drops out, the gearbox knocks and the exhaust coughs as the drive returns. It comes every few seconds, so it stays dull and under the engine: a sharp crack tires the ear. */
export class GearShift {
  private readonly echo: GainNode;
  private gear?: number;

  /** `engine` is the volume of the engine alone, which rests at 1. */
  constructor(private readonly ctx: BaseAudioContext, private readonly engine: AudioParam, private readonly out: AudioNode, private readonly noise: AudioBuffer) {
    this.echo = ctx.createGain();
    this.echo.connect(out);
    for (const [seconds, level] of ECHOES) {
      const delay = ctx.createDelay(.1), gain = ctx.createGain(), dull = ctx.createBiquadFilter();
      delay.delayTime.value = seconds;
      gain.gain.value = level;
      dull.type = 'lowpass';
      dull.frequency.value = 2400;
      this.echo.connect(delay).connect(dull).connect(gain).connect(out);
    }
  }

  /** Call once per frame with the gear in use. Returns +1 or -1 on the frame of a change. */
  update(gear: number | undefined, effort: number, set: ShiftLevels): number {
    const last = this.gear;
    this.gear = gear;
    if (gear === undefined || last === undefined || gear === last || gear < 0 || last < 0) return 0;
    const now = this.ctx.currentTime, up = gear > last, hard = .55 + .45 * effort;
    if (up) this.drop(now, set.cut, set.bang * hard);
    this.clunk(now, .5 * set.clunk * hard);
    this.clunk(now + GAP, (up ? 1 : .6) * set.clunk * hard);
    if (up) this.bang(now + BANG_AT, set.bang * hard);
    else {
      this.bang(now + .03, .32 * set.bang * hard);
      this.bang(now + .12, .26 * set.bang * hard);
    }
    return up ? 1 : -1;
  }

  forget(): void {
    this.gear = undefined;
  }

  /** Silence makes the bang: the engine leaves, and comes back harder than it left. */
  private drop(now: number, cut: number, bang: number): void {
    const { engine } = this;
    engine.cancelScheduledValues(now);
    engine.setTargetAtTime(1 - Math.min(.94, .86 * cut), now, .006);
    engine.setTargetAtTime(1 + Math.min(.8, .18 * bang), now + GAP, .01);
    engine.setTargetAtTime(1, now + GAP + .12, .08);
  }

  /** Steel on steel, with the weight of the car behind it. */
  private clunk(at: number, power: number): void {
    if (power < .02) return;
    for (const [from, to, length, level] of [[128, 54, .13, .42], [430, 260, .04, .12], [1870, 1790, .028, .015]]) {
      const tone = this.ctx.createOscillator(), gain = this.ctx.createGain();
      tone.type = from < 1000 ? 'sine' : 'triangle';
      tone.frequency.setValueAtTime(from * (.96 + .08 * Math.random()), at);
      tone.frequency.exponentialRampToValueAtTime(to, at + length);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(level * power, at + .005);
      gain.gain.exponentialRampToValueAtTime(.001, at + length);
      tone.connect(gain).connect(this.out);
      tone.start(at);
      tone.stop(at + length + .01);
      tone.onended = () => gain.disconnect();
    }
  }

  private bang(at: number, power: number): void {
    if (power < .02) return;
    const { ctx } = this, burst = ctx.createBufferSource(), tone = ctx.createBiquadFilter(), gain = ctx.createGain();
    burst.buffer = this.noise;
    tone.type = 'lowpass';
    tone.Q.value = .8;
    tone.frequency.setValueAtTime(1500, at);
    tone.frequency.exponentialRampToValueAtTime(200, at + .13);
    gain.gain.setValueAtTime(0, at);
    gain.gain.linearRampToValueAtTime(.7 * power, at + .007);
    gain.gain.exponentialRampToValueAtTime(.24 * power, at + .05);
    gain.gain.exponentialRampToValueAtTime(.001, at + .2);
    burst.connect(tone).connect(gain).connect(this.echo);
    burst.start(at, Math.random() * 1.6, .22);
    burst.onended = () => gain.disconnect();
  }
}
