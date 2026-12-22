import { Injectable } from '@angular/core';
import type { AudioService } from './audio.service';
import type { GraphicsService } from './graphics.service';
import { TyreEffects } from './challenges/tyre-effects';

@Injectable({ providedIn: 'root' })
export class TyreEffectsService {
  create(): TyreEffects { return new TyreEffects(); }

  landing(speed: number, audio: Pick<AudioService, 'gutter'>, graphics: Pick<GraphicsService, 'addShake'>): void {
    if (speed <= 1.5) return;
    audio.gutter(Math.min(1, speed / 8));
    graphics.addShake(Math.min(.3, .035 * speed));
  }
}
