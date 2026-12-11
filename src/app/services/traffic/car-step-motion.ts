import { GraphicsService } from '../graphics.service';
import { VehicleFactoryService } from '../vehicle-factory.service';
import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { perfBegin, perfEnd } from '../../models/perf-probe';
import { angleDamp, clamp } from '../../models/utils';
import { turnKind } from '../../models/drive-math';

export interface AimPoint { x: number; z: number }

/**
 * Direção ao longo da via: amortecedor de ângulo + teto de G lateral, com a mira
 * vinda da linha amostrada da via.
 */
export function steerViaduct(t: Vehicle, dt: number, aim: AimPoint, grip = 1): void {
  const desired = Math.atan2(aim.x - t.pos.x, aim.z - t.pos.y);
  t.angle = steeredHeading(t.angle, desired, t.speed, t.spec.maxLateralG * grip, dt);
}

export function steeredHeading(angle: number, desired: number, speed: number, lateralG: number, dt: number): number {
  const speedRatio = clamp(Math.abs(speed) / 2, 0, 1);
  if (speedRatio <= 0.001) return angle;
  const delta = angleDamp(angle, desired, 4.6, dt) - angle;
  const maxDelta = lateralG * 9.81 / Math.max(4, Math.abs(speed)) * dt;
  return angle + clamp(Math.atan2(Math.sin(delta), Math.cos(delta)), -maxDelta, maxDelta) * speedRatio;
}

// Sombra de ônibus com o sol a 14° (~14 m) + meio comprimento.
const CAR_VIEW_MARGIN = 20;

export function syncTrailerVisuals(
  tr: Vehicle, dt: number, graphics: GraphicsService, vehicleFactory: VehicleFactoryService,
): void {
  if (!tr.mesh) return;
  const onScreen = graphics.inView(tr.pos.x, tr.pos.y, CAR_VIEW_MARGIN);
  if (tr.mesh.visible !== onScreen) tr.mesh.visible = onScreen;
  if (!onScreen) return;
  const start = perfBegin();
  tr.syncMesh(vehicleFactory.lampMatTail, vehicleFactory.lampMatBrake, dt);
  perfEnd('traffic.vehicleVisuals', start);
}

export function syncVisuals(
  t: Vehicle, dt: number, time: number, turning: boolean,
  nextDir: readonly number[], toNode: number, half: number,
  graphics: GraphicsService, vehicleFactory: VehicleFactoryService,
): void {
  // A malha fora da câmera fica ESCONDIDA, e isso também tira o carro do passe de sombra.
  // Congelar sem esconder deixava um carro "fantasma" parado no último ponto sincronizado.
  const onScreen = graphics.inView(t.pos.x, t.pos.y, CAR_VIEW_MARGIN);
  if (t.mesh && t.mesh.visible !== onScreen) t.mesh.visible = onScreen;
  if (!onScreen) return;
  const start = perfBegin();
  t.syncMesh(vehicleFactory.lampMatTail, vehicleFactory.lampMatBrake, dt);
  t.drawEffects(graphics);
  let blinkerDir = 0;
  if (turning && toNode < half + 35) {
    blinkerDir = turnKind(t.dir, nextDir);
  }
  if (t.wantLane >= 0 && t.lane !== t.wantLane) {
    blinkerDir = t.wantLane < t.lane ? 1 : -1;
  }
  if (t.blinkerL && t.blinkerR) {
    const blinkOn = (time % CONFIG.TRAFFIC_BLINK_PERIOD) > CONFIG.TRAFFIC_BLINK_PERIOD / 2;
    const hazard = t.shakenT > 0;
    t.blinkerR.visible = (hazard || blinkerDir === 1) && blinkOn;
    t.blinkerL.visible = (hazard || blinkerDir === -1) && blinkOn;
  }
  perfEnd('traffic.vehicleVisuals', start);
}
