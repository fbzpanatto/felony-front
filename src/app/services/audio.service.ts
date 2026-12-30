import { Injectable, effect, inject, signal } from '@angular/core';
import { CONFIG } from '../models/constants';
import { GameStateService } from './game-state.service';
import { clamp } from '../models/utils';
import type { Vehicle } from '../models/vehicle';
import type { VehicleType } from '../models/types';
import { loadMusicSamples, musicStepSeconds, playMusicStep } from './audio/music';
import { ProceduralEngine, supportsProceduralEngine, type ProceduralEngineTelemetry } from './audio/procedural-engine';
import { NitroSound } from './audio/nitro-sound';
import { bavarianSound, realNitro, realTyres } from './game/dev-trials';
import { afterfire } from './graphics/afterfire';
import { PursuitAmbience } from './audio/pursuit-ambience';
import { loopedNoise, makeNoise, playBlip, playCrash, playGutter, playKerb, playExplosion, playNitroBurst, playScrape, playTapeSnap, playWhoosh } from './audio/sfx';
import { playTrafficHorn, playVehicleHorn } from './audio/vehicle-horn';
import { RallyCrowd, type CrowdSound } from './audio/rally-crowd';
import type { Powertrain } from './powertrain-physics';
import { PowertrainService } from './powertrain.service';
import { TunnelEcho } from './audio/tunnel-echo';
import type { Solid } from './audio/passing';
import { SpeedSound } from './audio/speed-sound';
import { TyreNoise, type TyreSound } from './audio/tyre-noise';
import { feelOn } from './game/speed-feel';
import { readSlide, TyreSqueal, type TyreSlide } from './audio/tyre-squeal';

export interface AudioState {
  speed: number;
  driving: boolean;
  copDist: number;
  copPan: number;
  heliDist: number;
  heliPan: number;
  heat: number;

  skid: boolean;
  boosting?: boolean;
  tunnel?: boolean;
  /** Where walls, rails and posts stand, for the air they throw back. */
  solid?: Solid;
  proceduralEngine?: ProceduralEngineTelemetry;
}

/** Volume do barramento mestre — teto de tudo que sai para as caixas. */
const MASTER_VOLUME = 0.34;
const SOUND_PREF_KEY = 'game_sound_enabled';
const MUSIC_PREF_KEY = 'game_music_enabled';

@Injectable({
  providedIn: 'root'
})
export class AudioService {
  private readonly gameState = inject(GameStateService);
  private proceduralEngine: ProceduralEngine | undefined;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  /** Everything heard on the road. Music and menu blips go straight to the master, so they never echo. */
  private world: GainNode | null = null;
  private echo?: TunnelEcho;
  private ready = false;
  private sirenOsc!: OscillatorNode;
  private sirenGain!: GainNode;
  private sirenPan!: StereoPannerNode;
  private ambience: PursuitAmbience | null = null;
  private skidGain!: GainNode;
  private skidFilter!: BiquadFilterNode;
  private noiseBuf!: AudioBuffer;
  private tyres?: TyreNoise;
  private squeal?: TyreSqueal;
  private readonly slide: TyreSlide = { front: 0, rear: 0, spin: 0, speed: 0, side: 0 };
  private crowd?: RallyCrowd;
  private loadingCrowd = false;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicGain!: GainNode;
  private musicSamples: AudioBuffer | null = null;
  /** Som do jogo inteiro (motor, sirene, efeitos e trilha) — Configurações. */
  public soundEnabled = signal<boolean>(this.loadPreference(SOUND_PREF_KEY, true));
  /** Só a trilha sonora; independe do mestre estar ligado. */
  public musicEnabled = signal<boolean>(this.loadPreference(MUSIC_PREF_KEY, true));
  private intensity = 0;
  private boostGain!: GainNode;
  private wasBoosting = false;
  private nitro?: NitroSound;
  private speedSound?: SpeedSound;
  private engineBus!: GainNode;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  
  private lastRevs = -1;
  private lastSirenWant = -1;
  private lastSirenCyc = false;
  private lastSkid = false;
  private lastBoosting = false;
  /** Último estado de pausa aplicado aos laços contínuos (sirene, motor, pneu...). */
  private pausado = false;

  constructor() {
    // PAUSA = SILÊNCIO NOS LOOPS CONTÍNUOS.
    //
    // O `update()` só roda dentro do `playFrame`, então pausar parava de reescrever
    // `sirenGain`/`sirenOsc.frequency` — mas o oscilador continua vivo. O resultado era
    // exatamente a sirene presa numa nota só (e o motor/pneu congelados no último ganho).
    // Aqui os laços caem para zero em ~30 ms; no resume, os caches abaixo são invalidados
    // para o primeiro `update()` reaplicar o valor real, sem esperar o alvo mudar.
    effect(() => this.aplicarPausa(this.gameState.isPaused()));
  }

  /**
   * Abafa/restaura os loops contínuos. NÃO mexe na música: a trilha é um passo
   * separado e continua durante a pausa (comportamento já existente).
   */
  aplicarPausa(pausado: boolean): void {
    if (pausado) this.stopRoadSounds();
    if (pausado === this.pausado) return;
    this.pausado = pausado;

    // Invalida os caches condicionais ANTES de sair por falta de contexto: se a
    // pausa acontecer antes do primeiro gesto (áudio ainda não iniciado), o
    // próximo update precisa escrever os valores assim mesmo.
    this.lastSkid = false;
    this.lastRevs = -1;
    this.lastBoosting = false;

    if (!this.ready || !this.ctx) return;

    const t = this.ctx.currentTime;
    const tau = 0.03; // 30 ms: rápido o bastante para não arrastar a nota, suave o bastante para não estalar
    this.silencePursuit();
    this.skidGain.gain.setTargetAtTime(0, t, tau);
    this.squeal?.stop();
    this.boostGain.gain.setTargetAtTime(0, t, tau);
    this.windGain.gain.setTargetAtTime(0, t, tau);
    this.nitro?.hush(tau);
    this.speedSound?.hush();
    this.proceduralEngine?.stop();
  }

  silencePursuit(): void {
    this.lastSirenWant = 0;
    if (!this.ready || !this.ctx) return;
    this.sirenGain.gain.setTargetAtTime(0, this.ctx.currentTime, 0.03);
    this.ambience?.mute();
  }

  private loadPreference(key: string, fallback: boolean): boolean {
    try {
      const stored = localStorage.getItem(key);
      return stored !== null ? stored === 'true' : fallback;
    } catch {
      return fallback;
    }
  }

  /**
   * Liga/desliga TODO o áudio pelo barramento mestre. Diferente de
   * `setMusicEnabled`: aqui motor, sirene, efeitos e trilha silenciam juntos.
   */
  public setSoundEnabled(enabled: boolean) {
    if (!enabled) this.stopRoadSounds();
    this.soundEnabled.set(enabled);
    try {
      localStorage.setItem(SOUND_PREF_KEY, String(enabled));
    } catch {}

    if (enabled && !this.ready) {
      this.init();
      this.resume();
      return;
    }
    if (this.ready && this.ctx && this.master) {
      this.master.gain.setTargetAtTime(enabled ? MASTER_VOLUME : 0, this.ctx.currentTime, 0.05);
    }
  }

  public setMusicEnabled(enabled: boolean) {
    this.musicEnabled.set(enabled);
    try {
      localStorage.setItem(MUSIC_PREF_KEY, String(enabled));
    } catch {}

    if (enabled && !this.ready) {
      this.init();
      this.resume();
    } else if (this.ready && this.ctx && this.musicGain) {
      const t = this.ctx.currentTime;
      this.musicGain.gain.setTargetAtTime(enabled ? 0.9 : 0, t, 0.05);
    }
  }

  public toggleMusic(): boolean {
    const next = !this.musicEnabled();
    this.setMusicEnabled(next);
    return next;
  }

  init() {
    if (this.ctx) return;
    try {
      const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.soundEnabled() ? MASTER_VOLUME : 0;
      this.master.connect(this.ctx.destination);
      this.world = this.ctx.createGain();
      this.world.connect(this.master);
      this.echo = new TunnelEcho(this.ctx, this.world, this.master);

      this.noiseBuf = makeNoise(this.ctx);

      this.engineBus = this.ctx.createGain();
      this.engineBus.connect(this.world);
      this.proceduralEngine = new ProceduralEngine(this.ctx, this.engineBus, power => afterfire.pop(power));

      this.sirenGain = this.ctx.createGain(); this.sirenGain.gain.value = 0;
      this.sirenOsc = this.ctx.createOscillator(); this.sirenOsc.type = 'triangle';
      this.sirenPan = this.ctx.createStereoPanner();
      this.sirenOsc.connect(this.sirenGain); this.sirenGain.connect(this.sirenPan); this.sirenPan.connect(this.world);
      this.sirenOsc.start();

      ({ filter: this.skidFilter, gain: this.skidGain } =
        loopedNoise(this.ctx, this.noiseBuf, 'bandpass', 2600, this.world, 1.4));

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled() ? 0.9 : 0;
      this.musicGain.connect(this.master);

      // Som sibilante de jato de ar/nitro
      ({ gain: this.boostGain } =
        loopedNoise(this.ctx, this.noiseBuf, 'highpass', 3500, this.world));
      ({ filter: this.windFilter, gain: this.windGain } = loopedNoise(this.ctx, this.noiseBuf, 'lowpass', 400, this.world, 0.8));

      this.ambience = new PursuitAmbience(this.ctx, this.world, this.noiseBuf);
      this.ready = true;
      void loadMusicSamples(this.ctx).then(samples => { this.musicSamples = samples; }, () => {});
      this.startMusic();
    } catch (e) {
      this.ctx = null;
    }
  }

  resume() {
    if (this.ctx && this.ctx.state === 'suspended') {
      const p = this.ctx.resume();
      if (p && p.catch) p.catch(() => {});
    }
  }

  private canPlay(): boolean {
    return this.ready && this.soundEnabled() && !!this.ctx && this.ctx.state === 'running';
  }

  blip(type: string) {
    if (!this.canPlay()) return;
    playBlip(this.ctx!, this.master!, type);
  }

  playStickerReward(albumComplete: boolean): void {
    if (!this.soundEnabled()) return;
    this.init();
    const ctx = this.ctx;
    if (!ctx) return;
    const sound = albumComplete ? 'sticker-album-complete' : 'sticker';
    if (ctx.state === 'running') {
      this.blip(sound);
      return;
    }
    void ctx.resume().then(() => this.blip(sound)).catch(() => undefined);
  }

  horn(dist: number, temper: number, type: VehicleType) {
    if (!this.canPlay()) return;
    playTrafficHorn(this.world!, dist, temper, type);
  }

  workshopTool(): void {
    if (!this.canPlay() || !this.ctx || !this.master) return;
    const ctx = this.ctx;
    for (const offset of [0, 0.055, 0.11, 0.165, 0.54, 0.595, 0.65, 0.705, 0.76]) {
      const start = ctx.currentTime + offset;
      const source = ctx.createBufferSource();
      source.buffer = this.noiseBuf;
      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.value = offset < 0.5 ? 1750 : 1250;
      filter.Q.value = 3;
      const gain = ctx.createGain();
      gain.gain.setValueAtTime(0.48, start);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.052);
      source.connect(filter).connect(gain).connect(this.master);
      source.start(start);
      source.stop(start + 0.055);
    }
  }

  gutter(power: number) {
    if (this.canPlay()) playGutter(this.ctx!, this.world!, this.noiseBuf, power);
  }

  tapeSnap(power: number, side: number) {
    if (this.canPlay()) playTapeSnap(this.ctx!, this.world!, this.noiseBuf, power, side);
  }

  scrape(power: number, soil: boolean) {
    if (this.canPlay()) playScrape(this.ctx!, this.world!, this.noiseBuf, power, soil);
  }

  kerb(power: number, side: number, front: boolean) {
    if (this.canPlay()) playKerb(this.ctx!, this.world!, this.noiseBuf, power, side, front);
  }

  stopRoadSounds(): void {
    this.tyres?.stop();
    this.crowd?.stop();
  }

  prepareCrowd(): void {
    if (this.crowd || this.loadingCrowd || !this.ctx || !this.world) return;
    this.loadingCrowd = true;
    void RallyCrowd.load(this.ctx, this.world)
      .then(crowd => { this.crowd = crowd; })
      .catch(error => console.warn('Fafe crowd unavailable', error))
      .finally(() => { this.loadingCrowd = false; });
  }

  rallyCrowd(sound: CrowdSound): void {
    if (!this.canPlay() || this.pausado) return this.crowd?.stop();
    this.crowd?.update(sound);
  }

  tyreNoise(wheels: readonly TyreSound[], speed: number): void {
    if (!wheels.length || !this.canPlay() || this.pausado) return this.tyres?.stop();
    if (!this.tyres && !wheels.some(w => w.intensity)) return;
    (this.tyres ??= new TyreNoise(this.ctx!, this.world!)).update(wheels, speed);
  }

  crash(power: number) {
    if (!this.canPlay()) return;
    playCrash(this.ctx!, this.world!, this.noiseBuf, power);
  }

  whoosh(power: number) {
    if (!this.canPlay() || feelOn()) return;
    playWhoosh(this.ctx!, this.world!, this.noiseBuf, power);
  }

  explosion() {
    if (!this.canPlay()) return;
    playExplosion(this.ctx!, this.world!, this.noiseBuf);
  }

  private readonly instruments = inject(PowertrainService);
  private blown = false;
  private readonly engineTelemetry: ProceduralEngineTelemetry = {
    id: '', vehicle: 'charger69', rpm: 0, load: 0, gear: 0, trial: 0, simulationSeconds: 0,
  };

  vehicleTelemetry(player: Vehicle, powertrain: Powertrain, elapsed: number): ProceduralEngineTelemetry | undefined {
    readSlide(player, this.slide);
    this.instruments.handbrake.set(!player.rearLocked ? 0 : Math.abs(player.speed) < .3 && powertrain.mount(player).load > .2 ? 2 : 1);
    if (!player.alive || !supportsProceduralEngine(player.type)) {
      this.instruments.show();
      this.instruments.life.set(undefined);
      return undefined;
    }
    const sample = this.engineTelemetry;
    sample.id = player.id;
    sample.vehicle = player.type;
    sample.simulationSeconds = elapsed;
    const transmission = powertrain.mount(player);
    this.instruments.life.set(powertrain.wears ? player.engineLife : undefined);
    if (powertrain.broken && !this.blown) this.explosion();
    this.blown = powertrain.broken > 0;
    sample.rpm = transmission.rpm;
    sample.load = transmission.load;
    sample.gear = transmission.gear ?? 0;
    sample.trial = bavarianSound();
    this.instruments.show(transmission);
    return sample;
  }

  update(dt: number, s: AudioState) {
    if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    const engine = s.driving && !this.pausado && this.soundEnabled() ? s.proceduralEngine : undefined;
    const feeling = feelOn();
    if (feeling) this.speedSound ??= new SpeedSound(this.ctx, this.world!, this.master!, this.noiseBuf, this.engineBus);
    const heard = feeling ? this.speedSound!.engine(dt, engine, this.instruments.redline()) : engine;
    this.proceduralEngine?.update(heard ?? null, t);
    const revs = engine ? clamp(engine.rpm / Math.max(1, this.instruments.redline()), 0, 1) : 0;

    this.echo?.set(!!s.tunnel);

    const near = s.copDist;
    const sirenAllowed = s.heat >= 1;
    const want = (sirenAllowed && near < 120) ? Math.max(0, 0.077 * (1 - near / 120)) : 0;
    if ((want === 0) !== (this.lastSirenWant === 0) || Math.abs(want - this.lastSirenWant) > 0.01) {
      this.sirenGain.gain.setTargetAtTime(want, t, 0.12);
      this.lastSirenWant = want;
    }

    this.sirenPan.pan.setTargetAtTime(s.copPan * 0.8, t, 0.1);
    this.ambience?.update(dt, { heliDist: s.heliDist, heliPan: s.heliPan, driving: !!s.driving, heat01: s.heat / CONFIG.HEAT_MAX });

    const cyc = (Date.now() % 900) > 450;
    if (cyc !== this.lastSirenCyc) {
      this.sirenOsc.frequency.setTargetAtTime(cyc ? 880 : 640, t, 0.04);
      this.lastSirenCyc = cyc;
    }

    if (realTyres()) this.squeal ??= new TyreSqueal(this.ctx, this.world!);
    const simulated = realTyres() && !!this.squeal?.ready;
    if (simulated && s.skid) this.squeal!.update(this.slide);
    else this.squeal?.stop();
    const hiss = s.skid && !simulated;
    if (hiss !== this.lastSkid || Math.abs(revs - this.lastRevs) > 0.015) {
      this.skidGain.gain.setTargetAtTime(hiss ? 0.16 : 0, t, 0.05);
      this.skidFilter.frequency.setTargetAtTime(1800 + revs * 2200, t, 0.1);
      this.lastSkid = hiss;
      this.lastRevs = revs;
    }

    const real = realNitro();
    if (real) this.nitro ??= new NitroSound(this.ctx, this.world!, this.noiseBuf);
    this.nitro?.update(real && !!s.boosting);
    if (s.boosting && !this.wasBoosting && !real) {
      // Pssht! Explosão inicial da válvula do nitro (Fast & Furious style)
      playNitroBurst(this.ctx, this.world!, this.noiseBuf);
    }
    this.wasBoosting = !!s.boosting;
    if (s.boosting !== this.lastBoosting) {
      this.boostGain.gain.setTargetAtTime(s.boosting && !real ? 0.34 : 0, t, 0.05);
      this.lastBoosting = !!s.boosting;
    }

    if (feeling) this.speedSound!.update(dt, !!s.tunnel, s.solid);
    else this.speedSound?.hush();
    const wind = s.driving && !feeling ? Math.min(1, Math.max(0, (Math.abs(s.speed) - 10) / 45)) : 0;
    this.windGain.gain.setTargetAtTime(wind * wind * 0.22 + (s.boosting && !feeling ? 0.0425 : 0), t, 0.15);
    this.windFilter.frequency.setTargetAtTime(350 + wind * 1600, t, 0.15);

    this.intensity += (clamp(s.heat / CONFIG.HEAT_MAX, 0, 1) - this.intensity) * Math.min(1, dt * 1.5);
  }

  private startMusic() {
    if (!this.ready) return;
    if (this.musicTimer) clearInterval(this.musicTimer);

    let step = 0;
    let nextNote = 0;
    this.musicTimer = setInterval(() => {
      const ctx = this.ctx;
      if (!ctx || !this.canPlay() || !this.musicEnabled()) {
        nextNote = 0;
        return;
      }
      const now = ctx.currentTime;
      if (nextNote < now) nextNote = now + 0.02;
      while (nextNote < now + 0.1) {
        playMusicStep(ctx, this.musicGain, this.musicSamples, step, this.intensity, nextNote);
        step++;
        nextNote += musicStepSeconds(this.intensity);
      }
    }, 25);
  }

  playHorn(type: VehicleType) {
    if (!this.ctx || !this.world) return;
    playVehicleHorn(this.world, type, 0.72, 0.26);
  }
}
