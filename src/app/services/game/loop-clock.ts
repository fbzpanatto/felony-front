import { signal } from '@angular/core';
import { GameStateService } from '../game-state.service';

export class LoopClock {
  lastNow = 0;
  accum = 0;
  paused = false;
  readonly telemetryPrompt = signal(false);

  showTelemetry(): void {
    this.paused = true;
    this.gameState.isPaused.set(true);
    this.telemetryPrompt.set(true);
  }

  constructor(private readonly gameState: Pick<GameStateService, 'isPaused' | 'toast'>) {}

  resync(): void {
    this.lastNow = performance.now();
    this.accum = 0;
  }

  pause(message: string): void {
    this.paused = true;
    this.gameState.isPaused.set(this.paused);
    this.gameState.toast(message, '#ffd23f');
    this.lastNow = performance.now();
  }

  resume(): void {
    this.paused = false;
    this.gameState.isPaused.set(false);
    this.gameState.toast('SEGUINDO', '#ffd23f');
    this.resync();
  }

  toggle(): void {
    this.paused = !this.paused;
    if (!this.paused) this.resync();
    this.gameState.isPaused.set(this.paused);
    this.gameState.toast(this.paused ? 'PAUSADO' : 'SEGUINDO', '#ffd23f');
  }

  clear(): void {
    this.telemetryPrompt.set(false);
    this.paused = false;
    this.gameState.isPaused.set(false);
  }
}
