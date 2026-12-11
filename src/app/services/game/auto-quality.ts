import { CONFIG } from '../../models/constants';
import { QualityLevel } from '../../models/types';
import { GameStateService } from '../game-state.service';
import { GraphicsService } from '../graphics.service';

/** Ordem dos presets: o índice é o que o auto-ajuste sobe/desce. */
export const QUALITY_LEVELS: readonly QualityLevel[] = ['low', 'medium', 'high'];

/** Preferência das Configurações; sem ela o boot fica em LOW (performance). */
const QUALITY_PREF_KEY = 'game_quality';

export class AutoQuality {
  private fpsAccum = 0;
  private fpsFrames = 0;
  private idx = 0;
  private cooldown = 0;
  private goodSamples = 0;
  private slowFrames = 0;

  constructor(
    private readonly gameState: Pick<GameStateService, 'fps' | 'quality' | 'toast'>,
    private readonly graphics: Pick<GraphicsService, 'setQuality'>,
  ) {}

  /** Aplica a qualidade salva nas Configurações — ou LOW, o padrão de boot. */
  restore(): void {
    const saved = this.savedLevel();
    if (!saved) {
      this.idx = 0;
      this.gameState.quality.set('LOW');
      return;
    }
    this.apply(QUALITY_LEVELS.indexOf(saved), saved);
  }

  /** Escolha manual (atalhos 1/2/3 ou Configurações): desliga o auto-ajuste. */
  setLevel(idx: number, level: QualityLevel): void {
    this.cooldown = 9999; // Disable auto-quality for a long time if user manually overrides
    this.apply(idx, level);
  }

  setManual(idx: number, level: QualityLevel, message: string): void {
    this.setLevel(idx, level);
    this.gameState.toast(message, '#2ff3ff');
  }

  private apply(idx: number, level: QualityLevel): void {
    this.idx = idx;
    this.graphics.setQuality(level);
    this.gameState.quality.set(level.toUpperCase());
    try {
      localStorage.setItem(QUALITY_PREF_KEY, level);
    } catch {}
  }

  private savedLevel(): QualityLevel | null {
    try {
      const stored = localStorage.getItem(QUALITY_PREF_KEY);
      return QUALITY_LEVELS.find((l) => l === stored) ?? null;
    } catch {
      return null;
    }
  }

  track(dt: number, elapsed: number): void {
    this.fpsAccum += dt;
    this.fpsFrames++;
    if (dt > 0.022) this.slowFrames++;
    if (this.cooldown > 0) this.cooldown -= dt;
    if (this.fpsAccum < 0.5) return;
    if (elapsed < 3) { this.fpsAccum = 0; this.fpsFrames = 0; return; }

    const fps = this.fpsFrames / this.fpsAccum;
    const slowRatio = this.slowFrames / this.fpsFrames;
    this.fpsAccum = 0;
    this.fpsFrames = 0;
    this.slowFrames = 0;
    this.gameState.fps.set(Math.round(fps));

    if (!CONFIG.AUTO_QUALITY || this.cooldown > 0) return;

    let next = this.idx;

    if (slowRatio > 0.25) {
      next = Math.max(0, this.idx - 1);
      this.goodSamples = 0;
    } else if (slowRatio < 0.05) {
      this.goodSamples++;
      if (this.goodSamples >= 12) next = Math.min(QUALITY_LEVELS.length - 1, this.idx + 1);
    } else {
      this.goodSamples = 0;
    }

    if (next === this.idx) return;

    this.goodSamples = 0;
    this.cooldown = next < this.idx ? 25 : 10;
    this.idx = next;
    this.graphics.setQuality(QUALITY_LEVELS[next]);
    this.gameState.quality.set(QUALITY_LEVELS[next].toUpperCase());
  }
}
