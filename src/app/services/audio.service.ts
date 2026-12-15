import { Injectable, effect, inject, signal } from '@angular/core';
import { CONFIG } from '../models/constants';
import { GameStateService } from './game-state.service';
import {
  ENGINE_BREATH_GAIN,
  ENGINE_HZ_MAX,
  ENGINE_HZ_MIN,
  ENGINE_VOICES,
  ENGINE_VOICE_BY_TYPE,
  maxSpeedOf,
  makeEngineSample,
  resetEngineSample,
  sampleEngine,
  voiceOf,
  type EngineVoice,
} from '../models/engine-audio';
import { clamp } from '../models/utils';
import type { Vehicle } from '../models/vehicle';
import type { VehicleControls } from '../models/vehicle-physics';
import type { VehicleType } from '../models/types';
import { loadMusicSamples, musicStepSeconds, playMusicStep } from './audio/music';
import { ProceduralEngine, supportsProceduralEngine, type ProceduralEngineTelemetry } from './audio/procedural-engine';
import { PursuitAmbience } from './audio/pursuit-ambience';
import { playBlip, playCrash, playGutter, playExplosion, playNitroBurst, playPlayerHorn, playTrafficHorn, playWhoosh } from './audio/sfx';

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
  vType?: string;
  /** Acelerador, 0..1. É o que diz ao motor a diferença entre acelerar e aliviar. */
  throttle?: number;
  proceduralEngine?: ProceduralEngineTelemetry;
}

// Suavização curta aplicada pelo serviço por cima da curva do modelo: a *forma*
// do som vem toda de `models/engine-audio.ts`; aqui só se absorve o jitter do
// quadro para o AudioParam não receber degraus.
const TAU_PITCH = 0.012;
const TAU_FILTER = 0.02;
const TAU_GAIN = 0.025;
/** Volume do barramento mestre — teto de tudo que sai para as caixas. */
const MASTER_VOLUME = 0.34;
const SOUND_PREF_KEY = 'game_sound_enabled';
const MUSIC_PREF_KEY = 'game_music_enabled';

@Injectable({
  providedIn: 'root'
})
export class AudioService {
  gutter(power: number) {
    if (this.canPlay()) playGutter(this.ctx!, this.master!, this.noiseBuf, power);
  }

  private readonly gameState = inject(GameStateService);
  public readonly proceduralEngineEnabled = typeof window !== 'undefined';
  private proceduralEngine: ProceduralEngine | undefined;
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private ready = false;
  private engA!: OscillatorNode;
  private engB!: OscillatorNode;
  private engC!: OscillatorNode;
  private engBGain!: GainNode;
  private engCGain!: GainNode;
  private engGain!: GainNode;
  private engFilter!: BiquadFilterNode;
  private engPeak!: BiquadFilterNode;
  private inductFilter!: BiquadFilterNode;
  private inductGain!: GainNode;
  private engine = makeEngineSample();
  private engineVoice: EngineVoice = ENGINE_VOICES.i4;
  private sirenOsc!: OscillatorNode;
  private sirenGain!: GainNode;
  private sirenPan!: StereoPannerNode;
  private ambience: PursuitAmbience | null = null;
  private skidSrc!: AudioBufferSourceNode;
  private skidGain!: GainNode;
  private skidFilter!: BiquadFilterNode;
  private noiseBuf!: AudioBuffer;
  private musicTimer: ReturnType<typeof setInterval> | null = null;
  private musicGain!: GainNode;
  private musicSamples: AudioBuffer | null = null;
  /** Som do jogo inteiro (motor, sirene, efeitos e trilha) — Configurações. */
  public soundEnabled = signal<boolean>(this.loadPreference(SOUND_PREF_KEY, true));
  /** Só a trilha sonora; independe do mestre estar ligado. */
  public musicEnabled = signal<boolean>(this.loadPreference(MUSIC_PREF_KEY, true));
  private intensity = 0;
  private boostSrc!: AudioBufferSourceNode;
  private boostGain!: GainNode;
  private boostFilter!: BiquadFilterNode;
  private wasBoosting = false;
  private windGain!: GainNode;
  private windFilter!: BiquadFilterNode;
  
  private lastRevs = -1;
  private lastVType = '';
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
    this.boostGain.gain.setTargetAtTime(0, t, tau);
    this.windGain.gain.setTargetAtTime(0, t, tau);
    this.engGain.gain.setTargetAtTime(0, t, tau);
    this.inductGain.gain.setTargetAtTime(0, t, tau);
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

  private makeNoise(): AudioBuffer {
    if (!this.ctx) throw new Error('AudioContext not initialized');
    const len = this.ctx.sampleRate * 2;
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  private loopedNoise(type: BiquadFilterType, freq: number, out: AudioNode, q?: number) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = freq;
    if (q !== undefined) filter.Q.value = q;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter); filter.connect(gain); gain.connect(out);
    src.start();
    return { src, filter, gain };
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

      this.noiseBuf = this.makeNoise();

      // Motor do jogador: fundamental + harmônico (o que dá a "ordem" do motor)
      // + um parcial desafinado em uníssono, cujo batimento é o que dá vida;
      // tudo passa por um passa-baixa e por uma ressonância que acompanha a nota.
      // Os valores estáticos vêm da voz do motor (seedEngineVoice), não daqui.
      this.engFilter = this.ctx.createBiquadFilter();
      this.engFilter.type = 'lowpass';
      this.engFilter.frequency.value = 900;
      this.engPeak = this.ctx.createBiquadFilter();
      this.engPeak.type = 'peaking';
      this.engPeak.frequency.value = 120;
      this.engPeak.Q.value = 0.9;
      this.engGain = this.ctx.createGain();
      this.engGain.gain.value = 0;
      this.engFilter.connect(this.engPeak);
      this.engPeak.connect(this.engGain);
      this.engGain.connect(this.master);

      this.engA = this.ctx.createOscillator(); this.engA.type = 'sawtooth';
      this.engB = this.ctx.createOscillator(); this.engB.type = 'sawtooth';
      this.engC = this.ctx.createOscillator(); this.engC.type = 'sawtooth';
      this.engBGain = this.ctx.createGain();
      this.engCGain = this.ctx.createGain();
      this.engA.connect(this.engFilter);
      this.engB.connect(this.engBGain); this.engBGain.connect(this.engFilter);
      this.engC.connect(this.engCGain); this.engCGain.connect(this.engFilter);
      this.engA.start(); this.engB.start(); this.engC.start();

      this.inductFilter = this.ctx.createBiquadFilter();
      this.inductFilter.type = 'bandpass';
      this.inductFilter.Q.value = 0.7;
      this.inductGain = this.ctx.createGain();
      this.inductGain.gain.value = 0;
      this.engA.connect(this.inductFilter).connect(this.inductGain).connect(this.engGain);

      this.sirenGain = this.ctx.createGain(); this.sirenGain.gain.value = 0;
      this.sirenOsc = this.ctx.createOscillator(); this.sirenOsc.type = 'triangle';
      this.sirenPan = this.ctx.createStereoPanner();
      this.sirenOsc.connect(this.sirenGain); this.sirenGain.connect(this.sirenPan); this.sirenPan.connect(this.master);
      this.sirenOsc.start();

      ({ src: this.skidSrc, filter: this.skidFilter, gain: this.skidGain } =
        this.loopedNoise('bandpass', 2600, this.master, 1.4));

      this.musicGain = this.ctx.createGain();
      this.musicGain.gain.value = this.musicEnabled() ? 0.9 : 0;
      this.musicGain.connect(this.master);

      // Som sibilante de jato de ar/nitro
      ({ src: this.boostSrc, filter: this.boostFilter, gain: this.boostGain } =
        this.loopedNoise('highpass', 3500, this.master));
      ({ filter: this.windFilter, gain: this.windGain } = this.loopedNoise('lowpass', 400, this.master, 0.8));

      this.ambience = new PursuitAmbience(this.ctx, this.master, this.noiseBuf);
      this.ready = true;
      this.seedEngineVoice(ENGINE_VOICES.i4);
      void loadMusicSamples(this.ctx).then(samples => { this.musicSamples = samples; }, () => {});
      this.startMusic();
    } catch (e) {
      this.ctx = null;
    }
  }

  /**
   * Aplica os valores estáticos de uma voz de motor ao grafo (forma de onda do
   * harmônico, misturas, desafinação, ressonância). Chamado na inicialização e a
   * cada troca de veículo — os valores por quadro vêm de `sampleEngine`.
   */
  private seedEngineVoice(voice: EngineVoice) {
    this.engineVoice = voice;
    if (!this.ready) return;
    this.engB.type = voice.waveB;
    this.engC.detune.value = voice.detuneC;
    this.engBGain.gain.value = voice.mixB;
    this.engCGain.gain.value = voice.mixC;
    this.engPeak.gain.value = voice.peakDb;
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

  horn(dist: number, temper: number) {
    if (!this.canPlay()) return;
    if (dist > 95) return;
    playTrafficHorn(this.ctx!, this.master!, dist, temper);
  }

  crash(power: number) {
    if (!this.canPlay()) return;
    playCrash(this.ctx!, this.master!, this.noiseBuf, power);
  }

  whoosh(power: number) {
    if (!this.canPlay()) return;
    playWhoosh(this.ctx!, this.master!, this.noiseBuf, power);
  }

  explosion() {
    if (!this.canPlay()) return;
    playExplosion(this.ctx!, this.master!, this.noiseBuf);
  }

  private readonly engineTelemetry: ProceduralEngineTelemetry = {
    id: '', vehicle: 'charger69', speed: 0, forwardSpeedScale: 1, simulationSeconds: 0, throttle: 0, brake: 0, braking: false,
  };

  vehicleTelemetry(player: Vehicle, input: VehicleControls, elapsed: number): ProceduralEngineTelemetry | undefined {
    if (!this.proceduralEngineEnabled || !player.alive || !supportsProceduralEngine(player.type)) return undefined;
    const sample = this.engineTelemetry;
    sample.id = player.id;
    sample.vehicle = player.type;
    sample.speed = player.speed;
    sample.forwardSpeedScale = player.spec.maxSpeed / CONFIG.VEHICLES[player.type].maxSpeed;
    sample.simulationSeconds = elapsed;
    sample.throttle = input.throttle;
    sample.brake = input.brake;
    sample.braking = player.braking;
    return sample;
  }

  update(dt: number, s: AudioState) {
    if (!this.ready || !this.ctx || this.ctx.state !== 'running') return;
    const t = this.ctx.currentTime;
    // --- motor do jogador ----------------------------------------------------
    // A voz é re-semeada quando o carro muda: os valores estáticos (forma de onda,
    // misturas, ressonância) e o estado do motor voltam ao ponto de partida, para
    // trocar de veículo não dar estalo.
    const type: VehicleType = s.vType && s.vType in ENGINE_VOICE_BY_TYPE
      ? (s.vType as VehicleType)
      : 'sedan';
    if (type !== this.lastVType) {
      this.seedEngineVoice(voiceOf(type));
      resetEngineSample(this.engine, this.engineVoice);
      this.lastVType = type;
    }

    // Todo quadro, sem deadband: a rotação continua move a nota mesmo em
    // velocidade constante. (O portão `rpmDelta > 0.015` de antes só atualizava o
    // motor quando a velocidade variava mais de 0,9 m/s — em cruzeiro o som
    // congelava no meio de um deslizamento.) A forma da curva vem do modelo puro;
    // aqui só se escreve no grafo.
    const e = sampleEngine(this.engineVoice, maxSpeedOf(type), dt, s.speed, s.throttle ?? 0, !!s.driving, this.engine);
    const voice = this.engineVoice;
    const f0 = clamp(e.f0, ENGINE_HZ_MIN, ENGINE_HZ_MAX);
    this.engA.frequency.setTargetAtTime(f0, t, TAU_PITCH);
    this.engB.frequency.setTargetAtTime(clamp(f0 * voice.ratioB, ENGINE_HZ_MIN, ENGINE_HZ_MAX), t, TAU_PITCH);
    this.engC.frequency.setTargetAtTime(clamp(f0 * voice.ratioC, ENGINE_HZ_MIN, ENGINE_HZ_MAX), t, TAU_PITCH);
    this.engFilter.frequency.setTargetAtTime(e.cutoff, t, TAU_FILTER);
    this.engPeak.frequency.setTargetAtTime(e.peakHz, t, TAU_FILTER);
    const candidate = this.proceduralEngineEnabled && s.driving && !this.pausado && this.soundEnabled()
      ? s.proceduralEngine ?? null : null;
    if (candidate && this.master) this.proceduralEngine ??= new ProceduralEngine(this.ctx, this.master, this.engGain.gain);
    if (!this.proceduralEngine?.update(candidate, t)) this.engGain.gain.setTargetAtTime(e.gain, t, TAU_GAIN);
    this.inductFilter.frequency.setTargetAtTime(e.breathHz, t, TAU_FILTER);
    this.inductGain.gain.setTargetAtTime(e.breath * ENGINE_BREATH_GAIN, t, TAU_GAIN);

    // A rotação do motor também é a referência dos pneus: cantada de pneu sobe com giro.
    const revs = e.revs;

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

    if (s.skid !== this.lastSkid || Math.abs(revs - this.lastRevs) > 0.015) {
      this.skidGain.gain.setTargetAtTime(s.skid ? 0.16 : 0, t, 0.05);
      this.skidFilter.frequency.setTargetAtTime(1800 + revs * 2200, t, 0.1);
      this.lastSkid = !!s.skid;
      this.lastRevs = revs;
    }

    if (s.boosting && !this.wasBoosting) {
      // Pssht! Explosão inicial da válvula do nitro (Fast & Furious style)
      playNitroBurst(this.ctx, this.master!, this.noiseBuf);
    }
    this.wasBoosting = !!s.boosting;
    if (s.boosting !== this.lastBoosting) {
      this.boostGain.gain.setTargetAtTime(s.boosting ? 0.34 : 0, t, 0.05);
      this.lastBoosting = !!s.boosting;
    }

    const wind = s.driving ? Math.min(1, Math.max(0, (Math.abs(s.speed) - 10) / 45)) : 0;
    this.windGain.gain.setTargetAtTime(wind * wind * 0.22 + (s.boosting ? 0.0425 : 0), t, 0.15);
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

  playHorn() {
    if (!this.ctx || !this.master) return;
    playPlayerHorn(this.ctx, this.master);
  }
}
