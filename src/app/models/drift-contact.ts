const SCRAPE_LIMIT = 0.12;
const CONTACT_GAP = 0.06;
const IMPACT_SPEED = 2;
const HARD_IMPACT_SPEED = 12;

export const CONTACT_RECOVERY = 0.3;
export const HARD_RECOVERY = 0.6;

export class DriftContact {
  private gap = Infinity;
  private duration = 0;
  private lock = 0;

  get blocked(): boolean { return this.lock > 0; }

  reset(): void {
    this.gap = Infinity;
    this.duration = this.lock = 0;
  }

  step(dt: number): void {
    this.lock = Math.max(0, this.lock - dt);
    this.gap += dt;
  }

  hit(speed: number): 'hard' | 'cut' | 'scrape' {
    this.duration = this.gap <= CONTACT_GAP ? this.duration + this.gap : 0;
    this.gap = 0;
    if (speed > HARD_IMPACT_SPEED) {
      this.lock = HARD_RECOVERY;
      return 'hard';
    }
    if (speed <= IMPACT_SPEED && this.duration < SCRAPE_LIMIT && !this.blocked) return 'scrape';
    this.lock = Math.max(this.lock, CONTACT_RECOVERY);
    return 'cut';
  }
}
