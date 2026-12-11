import { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';
import { laneOffset } from '../../models/drive-math';
import type { ConsolidatedScan } from './sensors';

/**
 * T06 — corte vertical dos sensores: dois veículos só são conflito de via quando
 * a diferença de elevação de apoio é menor que isto (o maior contato possível é
 * caminhão × carro ≈ 2,85 m — ver `verticalOverlap` em vehicle-collisions.ts).
 * Um carro no tabuleiro (9,5 m) e outro na avenida embaixo deixam de se ver como
 * obstáculo; na rampa de saída, que desce sobre a faixa da coletora, o conflito
 * aparece quando a diferença cai abaixo do portão — a tempo de seguir/ceder.
 */
export const VERT_GATE = 3.0;

export type FrontScan = Pick<ConsolidatedScan, 'gap' | 'reach' | 'blocker'>;

export function recordFrontGap(scan: FrontScan, car: Vehicle, other: Vehicle, forward: number, lateral: number): void {
  if (forward <= 0 || forward > scan.reach + car.halfLen || lateral > (car.spec.wid + other.spec.wid) * 0.55 + 0.6) return;
  const gap = forward - (car.halfLen + other.halfLen + 1);
  if (gap < scan.gap) {
    scan.gap = gap;
    scan.blocker = other;
  }
}

export function scanVehicleGaps(buf: readonly Vehicle[], t: Vehicle, result: ConsolidatedScan, fx: number, fz: number): void {
  const rx = fz, rz = -fx;
  const offLeft  = laneOffset(t.dir, 0);
  const offRight = laneOffset(t.dir, 1);
  const cur      = laneOffset(t.dir, t.lane);
  const oxLeft  = t.pos.x + (offLeft.x  - cur.x);
  const ozLeft  = t.pos.y + (offLeft.z  - cur.z);
  const oxRight = t.pos.x + (offRight.x - cur.x);
  const ozRight = t.pos.y + (offRight.z - cur.z);

  // 2. Processamento local (CPU barata, sem closures)
  for (const o of buf) {
    if (o === t || o === t.trailer) continue;
    // T06: separados em altura (tabuleiro × rua embaixo) não são conflito físico.
    if (Math.abs(o.roadY - t.roadY) > VERT_GATE) continue;

    const dx = o.pos.x - t.pos.x, dz = o.pos.y - t.pos.y;
    const fwd = dx * fx + dz * fz;
    const lat = Math.abs(dx * rx + dz * rz);

    recordFrontGap(result, t, o, fwd, lat);

    // Gap traseiro (traseira do carro)
    const back = -fwd;
    if (back > 0 && back <= 22 && lat <= (t.spec.wid + o.spec.wid) * 0.6 + 0.5) {
      const clear = back - (t.halfLen + o.halfLen + 1.0);
      if (clear < result.rearGap) {
        result.rearGap = clear;
      }
    }

    // Gap na faixa da esquerda (lane 0) — origem já calculada antes do laço
    const dxLeft = o.pos.x - oxLeft, dzLeft = o.pos.y - ozLeft;
    const fwdLeft = dxLeft * fx + dzLeft * fz;
    const latLeft = Math.abs(dxLeft * rx + dzLeft * rz);

    if (latLeft <= (t.spec.wid + o.spec.wid) * 0.55 + 0.4 && fwdLeft <= 40) {
      if (fwdLeft < 0) {
        if (fwdLeft > -(t.halfLen + o.halfLen + 6) && Math.abs(o.speed) > Math.abs(t.speed) - 2) {
          result.laneGapLeft = -1;
        }
      } else {
        const clear = fwdLeft - (t.halfLen + o.halfLen + 1.0);
        if (clear < result.laneGapLeft) {
          result.laneGapLeft = clear;
        }
      }
    }

    // Gap na faixa da direita (lane 1)
    const dxRight = o.pos.x - oxRight, dzRight = o.pos.y - ozRight;
    const fwdRight = dxRight * fx + dzRight * fz;
    const latRight = Math.abs(dxRight * rx + dzRight * rz);

    if (latRight <= (t.spec.wid + o.spec.wid) * 0.55 + 0.4 && fwdRight <= 40) {
      if (fwdRight < 0) {
        if (fwdRight > -(t.halfLen + o.halfLen + 6) && Math.abs(o.speed) > Math.abs(t.speed) - 2) {
          result.laneGapRight = -1;
        }
      } else {
        const clear = fwdRight - (t.halfLen + o.halfLen + 1.0);
        if (clear < result.laneGapRight) {
          result.laneGapRight = clear;
        }
      }
    }
  }
}
