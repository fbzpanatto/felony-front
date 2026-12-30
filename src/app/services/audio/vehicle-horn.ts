import type { VehicleType } from '../../models/types';

const horns = {
  disc: { attack: 0.009, release: 0.045, rise: 0.014, harmonics: [0, 0.6, 0.32, 1, 0.24, 0.54, 0.17, 0.21] },
  snail: { attack: 0.018, release: 0.07, rise: 0.022, harmonics: [0, 1, 0.75, 0.51, 0.28, 0.13, 0.04] },
  trumpet: { attack: 0.025, release: 0.085, rise: 0.035, harmonics: [0, 0.72, 1, 0.82, 0.52, 0.33, 0.21, 0.09] },
  air: { attack: 0.055, release: 0.155, rise: 0.072, harmonics: [0, 1, 0.78, 0.61, 0.64, 0.51, 0.43, 0.27, 0.18, 0.11, 0.05] },
};

type HornKind = keyof typeof horns;
type Horn = readonly [kind: HornKind, low: number, high?: number];

const profiles: Record<VehicleType, Horn> = {
  sedan: ['snail', 400, 500],
  gol: ['disc', 420],
  chevette: ['disc', 440],
  taxi: ['snail', 380, 475],
  van: ['disc', 335, 410],
  pickup: ['snail', 340, 425],
  hatch: ['disc', 465],
  tofu86: ['disc', 390],
  kanjo: ['snail', 415, 510],
  apex: ['disc', 400, 490],
  powerrage: ['trumpet', 395, 500],
  ttrs: ['disc', 410, 510],
  ttrscup: ['disc', 455, 570],
  bavarian: ['snail', 410, 510],
  deora: ['trumpet', 430, 540],
  mach6: ['trumpet', 470, 590],
  esprit: ['disc', 420, 500],
  moto: ['disc', 510],
  superbike: ['disc', 540],
  ronin: ['snail', 390, 485],
  kaido: ['disc', 380, 480],
  kansainx: ['snail', 430, 535],
  delta: ['trumpet', 460, 580],
  escort: ['disc', 365, 445],
  dmc: ['snail', 370, 465],
  charger69: ['snail', 330, 415],
  muscle: ['snail', 350, 440],
  interceptor: ['snail', 360, 450],
  'interceptor-c5': ['snail', 395, 495],
  fuoco: ['trumpet', 520, 660],
  countach: ['trumpet', 490, 620],
  shogun: ['disc', 410, 490],
  truck: ['air', 220, 275],
  semi: ['air', 155, 195],
  bus: ['air', 275, 345],
  swat: ['air', 245, 310],
};

const waves = new WeakMap<BaseAudioContext, Partial<Record<HornKind, PeriodicWave>>>();

export function playVehicleHorn(master: GainNode, type: VehicleType, volume: number, duration: number): void {
  if (volume <= 0) return;
  const ctx = master.context;
  const [kind, low, high] = profiles[type];
  const { attack, release, rise, harmonics } = horns[kind];
  const cache = waves.get(ctx) ?? {};
  waves.set(ctx, cache);
  const wave = cache[kind] ??= ctx.createPeriodicWave(new Float32Array(harmonics.length), new Float32Array(harmonics));
  const start = ctx.currentTime;
  const end = start + duration;

  function sound(hz: number, delay: number, level: number): void {
    const osc = ctx.createOscillator();
    const amp = ctx.createGain();
    const at = start + delay;
    osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(hz * (1 - rise), at);
    osc.frequency.linearRampToValueAtTime(hz, at + attack);
    osc.frequency.setValueAtTime(hz, end);
    osc.frequency.linearRampToValueAtTime(hz * (1 - rise), end + release);
    amp.gain.setValueAtTime(0, at);
    amp.gain.linearRampToValueAtTime(level, at + attack);
    amp.gain.setValueAtTime(level, end);
    amp.gain.exponentialRampToValueAtTime(0.00001, end + release);
    osc.connect(amp).connect(master);
    osc.start(at);
    osc.stop(end + release);
  }

  sound(low, 0, volume * (high ? 0.54 : 0.78));
  if (high) sound(high, attack * 0.42, volume * 0.46);
}

export function playTrafficHorn(master: GainNode, dist: number, temper: number, type: VehicleType = 'sedan'): void {
  const duration = 0.35 - 0.2 * Math.min(1, Math.max(0, temper));
  playVehicleHorn(master, type, 0.22 * (1 - dist / 95), duration);
}
