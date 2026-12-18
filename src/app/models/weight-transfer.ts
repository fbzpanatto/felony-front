import type { SuspensionTuning } from './suspension-tuning';
import { clamp } from './utils';

export class WeightTransfer {
  private pitchLoad = 0;
  private rollLoad = 0;

  get frontShift(): number { return this.pitchLoad; }

  get lateralLoad(): number { return Math.abs(this.rollLoad) / 0.32; }

  axleGrip(balance = 0): number {
    return 1 + balance * this.lateralLoad;
  }

  get cornerGrip(): number {
    return 1 - 0.6 * this.rollLoad ** 2;
  }

  reset(): void {
    this.pitchLoad = this.rollLoad = 0;
  }

  step(dt: number, longitudinal: number, lateral: number, height: number, wheelbase: number, width: number, tuning?: SuspensionTuning): void {
    // Estimate center of mass and track from the catalog's outer dimensions.
    const lever = 0.38 * height * (tuning?.heightScale ?? 1) / 9.81;
    const front = clamp(-longitudinal * lever / wheelbase, -0.14, 0.14);
    const outside = clamp(lateral * lever / (width * 0.85), -0.32, 0.32);
    this.pitchLoad += (front - this.pitchLoad) * (1 - Math.exp(-dt / (tuning?.pitchTime ?? 0.16)));
    this.rollLoad += (outside - this.rollLoad) * (1 - Math.exp(-dt / (tuning?.rollTime ?? 0.2)));
  }
}
