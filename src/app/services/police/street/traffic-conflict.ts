import type { Vehicle } from '../../../models/vehicle';
import { VERT_GATE } from '../../traffic/scan-passes';
import { FORECAST_HORIZON, FORECAST_STEP } from '../../traffic/street/traffic-forecast';
import type { PoliceContext } from '../model';

export class TrafficConflict {
  private until = -Infinity;
  private cap = Infinity;
  private passing?: Vehicle;

  reset(): void { this.until = -Infinity; }

  speedLimit(car: Vehicle, neighbors: readonly Vehicle[], ctx: PoliceContext, want: number, passing?: Vehicle): number {
    if (!ctx.traffic?.forecast || want <= 0 || car.speed < 0) return Infinity;
    if (ctx.time < this.until && passing === this.passing) return this.cap;
    this.passing = passing;
    this.until = ctx.time + 0.1;
    this.cap = Infinity;
    const fx = Math.sin(car.angle), fz = Math.cos(car.angle);
    const speed = Math.max(car.speed, Math.min(want, car.speed + car.spec.accel * 0.5));
    for (const other of neighbors) {
      if (other.role !== 'traffic' || !other.alive || Math.abs(other.roadY - car.roadY) > VERT_GATE) continue;
      const x = other.pos.x - car.pos.x, z = other.pos.y - car.pos.y;
      const ahead = x * fx + z * fz;
      const side = x * fz - z * fx;
      const width = (car.spec.wid + other.spec.wid) / 2;
      // The swept bend already checked this parallel car. A straight projection cuts across its lane.
      if (other === passing && Math.abs(side) > width + 0.3 && Math.cos(car.angle - other.angle) > 0.65) continue;
      if (ahead <= 0 || Math.abs(side) <= width || Math.abs(side) > other.speed * FORECAST_HORIZON + other.halfLen + width) continue;
      const route = ctx.traffic.forecast(other, ctx.time);
      if (!route) continue;
      let previous = side;
      for (let t = FORECAST_STEP; t <= FORECAST_HORIZON; t += FORECAST_STEP) {
        const dx = route.dx(t), dz = route.dz(t);
        const lateral = side + dx * fz - dz * fx;
        const crossing = previous * lateral <= 0;
        const closing = Math.abs(previous) - Math.abs(lateral);
        previous = lateral;
        if (!crossing && (closing <= 0.05 || Math.abs(lateral) > car.spec.wid / 2 + other.halfLen)) continue;
        const gap = ahead + dx * fx + dz * fz - car.halfLen - other.spec.wid / 2;
        if (gap > speed * t || gap + car.spec.len + other.spec.wid < car.speed * (t - FORECAST_STEP)) continue;
        this.cap = Math.min(this.cap, Math.max(0, gap - 0.5) / (t + FORECAST_STEP));
        break;
      }
    }
    return this.cap;
  }
}
