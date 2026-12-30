import { drivenAxle } from '../../models/drift-wheelspin';
import { clamp } from '../../models/utils';
import type { Vehicle } from '../../models/vehicle';

/** How fast each axle rubs over the road, m/s, and how much of that is the engine spinning the wheels. */
export interface TyreSlide {
  front: number;
  rear: number;
  spin: number;
  speed: number;
  side: number;
}

type SlidingCar = Pick<Vehicle, 'spec' | 'slipAngle' | 'steer' | 'drifting' | 'driftThrottle' | 'wheelspin' | 'rearLocked'> & { groundSpeed(): number };

/** Extra speed of a wheel fully lit up by the engine, m/s. */
const SPIN_MPS = 8;
/** Slide angle where the outer tyres carry all they can, rad. */
const LEANT = 0.35;
const LEVEL = 0.5;
const STALE = 0.25;

/** Writes the slide of this car into `out`, which is reused every frame. */
export function readSlide(car: SlidingCar, out: TyreSlide): TyreSlide {
  const { spec, slipAngle, steer } = car, speed = car.groundSpeed();
  const spin = clamp(Math.max(car.wheelspin, car.drifting ? car.driftThrottle : 0), 0, 1);
  const rub = (angle: number, front: boolean) => Math.hypot(speed * Math.sin(angle), drivenAxle(spec.drivetrain, front) ? SPIN_MPS * spin : 0);
  out.front = rub(slipAngle + steer, true);
  // Dragged straight by the handbrake, they rub about as fast as in a half-open slide.
  out.rear = car.rearLocked && !car.drifting ? Math.max(rub(slipAngle, false), speed / 2) : rub(slipAngle, false);
  out.spin = spin;
  out.speed = speed;
  out.side = clamp(slipAngle / LEANT, -1, 1);
  return out;
}

/** Tyres heard sliding on asphalt, simulated in public/pvae/tyre-squeal-dsp.js. Silent until its module has loaded. */
export class TyreSqueal {
  private node?: AudioWorkletNode;
  private params?: ReadonlyMap<string, AudioParam>;
  private sounding = false;

  constructor(private readonly ctx: BaseAudioContext, private readonly out: AudioNode) {
    void this.load();
  }

  get ready(): boolean {
    return !!this.node;
  }

  private async load(): Promise<void> {
    const { ctx } = this;
    if (!ctx.audioWorklet) return;
    try {
      await ctx.audioWorklet.addModule(new URL('pvae/tyre-squeal.js', document.baseURI).href);
      const node = new AudioWorkletNode(ctx, 'tyre-squeal', { numberOfInputs: 0, numberOfOutputs: 1, outputChannelCount: [2] });
      node.onprocessorerror = () => {
        node.disconnect();
        this.node = this.params = undefined;
      };
      const level = ctx.createGain();
      level.gain.value = LEVEL;
      node.connect(level).connect(this.out);
      this.node = node;
      this.params = node.parameters as ReadonlyMap<string, AudioParam>;
    } catch (error) {
      console.warn('Tyre squeal unavailable', error);
    }
  }

  private set(name: keyof TyreSlide | 'gate', value: number): void {
    this.params?.get(name)?.setValueAtTime(value, this.ctx.currentTime);
  }

  update(slide: TyreSlide): void {
    const gate = this.params?.get('gate');
    if (!gate) return;
    this.sounding = true;
    this.set('front', slide.front);
    this.set('rear', slide.rear);
    this.set('spin', slide.spin);
    this.set('speed', slide.speed);
    this.set('side', slide.side);
    const now = this.ctx.currentTime;
    gate.cancelScheduledValues(now);
    gate.setValueAtTime(1, now);
    // Release even if the browser stops sending frames while the tab is hidden.
    gate.setValueAtTime(0, now + STALE);
  }

  stop(): void {
    if (!this.sounding) return;
    this.sounding = false;
    this.params?.get('gate')?.cancelScheduledValues(this.ctx.currentTime);
    this.set('gate', 0);
  }
}
