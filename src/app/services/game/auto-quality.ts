import { QualityLevel } from '../../models/types';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';

export type QualityChoice = QualityLevel | 'auto';

export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

/** Nível escolhido à mão nas Configurações; sem ele a qualidade é automática. */
const MANUAL_KEY = 'game_quality';
/** O que o automático já provou nesta máquina: [nível, teto]. */
const PROVEN_KEY = 'game_quality_auto';

const WINDOW_S = 0.5;
const SLOW_FRAME_S = 0.022;
/** Shares of slow frames: about 55 FPS keeps a higher level, under 52 FPS asks for a lower one. */
const SMOOTH_SHARE = 0.1;
const SLOW_SHARE = 0.15;
const STEADY_WINDOWS = 20;
const SLOW_WINDOWS = 8;
const TRIAL_S = 5;
/** New shadow map, effects and city detail load right after a change; their cost stays out of the measurement. */
const SETTLE_S = 2;
const REST_S = 60;

/**
 * Finds the best level that runs smoothly. Every change is a trial: a higher level stays only if it is still smooth,
 * a lower one only if it really makes frames faster, because where the CPU is the limit it would just look worse.
 */
export class AutoQuality {
  private idx = 0;
  private ceiling = QUALITY_LEVELS.length - 1;
  private wait = SETTLE_S;
  private trial: { from: number; frame: number } | null = null;
  private steady = 0;
  private readonly window = { time: 0, frames: 0, slow: 0 };
  private readonly sample = { time: 0, frames: 0, slow: 0, windows: 0 };

  constructor(
    private readonly gameState: Pick<GameStateService, 'fps' | 'quality' | 'qualityAuto'>,
    private readonly graphics: Pick<GraphicsService, 'setQuality'>,
  ) {}

  restore(): void {
    const manual = QUALITY_LEVELS.findIndex(level => level === this.read(MANUAL_KEY));
    this.gameState.qualityAuto.set(manual < 0);
    if (manual >= 0) return this.show(manual);
    const [level, ceiling] = (this.read(PROVEN_KEY) ?? '').split(',').map(Number);
    if (QUALITY_LEVELS[ceiling] && QUALITY_LEVELS[level] && level <= ceiling) {
      this.ceiling = ceiling;
      return this.show(level);
    }
    this.show(0);
  }

  /** Escolha nas Configurações. Voltar ao automático esquece os testes antigos e parte do nível atual. */
  choose(choice: QualityChoice): void {
    const auto = choice === 'auto';
    this.gameState.qualityAuto.set(auto);
    if (auto) {
      if (this.trial) this.show(this.trial.from);
      this.ceiling = QUALITY_LEVELS.length - 1;
      this.write(MANUAL_KEY, null);
      this.write(PROVEN_KEY, null);
    } else {
      this.write(MANUAL_KEY, choice);
      this.show(QUALITY_LEVELS.indexOf(choice));
    }
    this.restart(SETTLE_S);
  }

  /** `calm`: a first change to a higher level can stall for a quarter of a second, so it never starts in a chase or a timed run. */
  track(dt: number, calm: boolean): void {
    const w = this.window;
    w.time += dt;
    w.frames++;
    if (dt > SLOW_FRAME_S) w.slow++;
    if (w.time < WINDOW_S) return;
    const { time, frames, slow } = w;
    w.time = w.frames = w.slow = 0;
    this.gameState.fps.set(Math.round(frames / time));

    if (!this.gameState.qualityAuto()) return;
    if (this.wait > 0) {
      this.wait -= time;
      return;
    }
    const s = this.sample;
    if (this.trial) {
      s.time += time; s.frames += frames; s.slow += slow;
      if (s.time >= TRIAL_S) this.judge(this.trial);
      return;
    }
    this.steady = slow < frames * 0.05 ? this.steady + 1 : 0;
    if (slow <= frames * SLOW_SHARE) {
      s.time = s.frames = s.windows = 0;
    } else {
      s.time += time; s.frames += frames; s.windows++;
    }
    if (this.idx > 0 && s.windows >= SLOW_WINDOWS) this.attempt(0, s.time / s.frames);
    else if (calm && this.idx < this.ceiling && this.steady >= STEADY_WINDOWS) this.attempt(this.idx + 1, 0);
  }

  private attempt(level: number, frame: number): void {
    this.trial = { from: this.idx, frame };
    this.show(level);
    this.restart(SETTLE_S, this.trial);
  }

  private judge({ from, frame }: { from: number; frame: number }): void {
    const { time, frames, slow } = this.sample;
    const raised = this.idx > from;
    const kept = raised ? slow < frames * SMOOTH_SHARE : time / frames < frame * 0.9;
    if (raised && !kept) this.ceiling = from;
    if (!raised && kept) this.ceiling = from - 1;
    if (!kept) this.show(from);
    this.write(PROVEN_KEY, `${this.idx},${this.ceiling}`);
    this.restart(kept ? 0 : REST_S);
  }

  private restart(wait: number, trial: typeof this.trial = null): void {
    this.trial = trial;
    this.wait = wait;
    this.steady = 0;
    Object.assign(this.window, { time: 0, frames: 0, slow: 0 });
    Object.assign(this.sample, { time: 0, frames: 0, slow: 0, windows: 0 });
  }

  /** `quality` sai em caixa alta — é o que o streaming da cidade lê. */
  private show(idx: number): void {
    this.idx = idx;
    this.graphics.setQuality(QUALITY_LEVELS[idx]);
    this.gameState.quality.set(QUALITY_LEVELS[idx].toUpperCase());
  }

  private read(key: string): string | null {
    try {
      return localStorage.getItem(key);
    } catch {
      return null;
    }
  }

  private write(key: string, value: string | null): void {
    try {
      if (value === null) localStorage.removeItem(key);
      else localStorage.setItem(key, value);
    } catch {}
  }
}
