import * as THREE from 'three';
import { renderOrigin } from '../graphics/render-origin';
import { VehicleType } from '../../models/types';
import { MOTO_EXHAUST_NAME } from '../vehicles/stylized/moto/glb';
import type { Vehicle } from '../../models/vehicle';
import type { GraphicsService } from '../graphics.service';

const EXHAUST_TIPS: Partial<Record<VehicleType, readonly (readonly [number, number, number])[]>> = {
  charger69: [[0.6, 0.28, -2.5], [-0.6, 0.28, -2.5]],
  bavarian: [[0.51, 0.2, -2.48], [-0.51, 0.2, -2.48]],
  kaido: [[0.4, 0.25, -2.54], [-0.4, 0.25, -2.54]],
  delta: [[0.58, 0.25, -2.12]],
  escort: [[0.62, 0.25, -2.35]],
};

const tip = new THREE.Vector3();
const exhaustDirection = new THREE.Vector3();

export function fireNitroExhaust(player: Vehicle, graphics: GraphicsService): void {
  if (player.spec.cls === 'bike') {
    const exhaust = player.body.getObjectByName(MOTO_EXHAUST_NAME);
    if (!exhaust) return;
    const w = exhaust.getWorldPosition(tip);
    const direction = exhaustDirection.set(0, 0, -1).transformDirection(exhaust.matrixWorld);
    graphics.nitroJet(exhaust, 0, 0, 0, 0);
    graphics.nitroSmoke(w.x + renderOrigin.x, w.y, w.z + renderOrigin.z, direction, player.speed, .55);
    return;
  }
  const tips = EXHAUST_TIPS[player.type] ?? [[0, 0.45, -(player.halfLen + 0.25)]];
  player.mesh.updateMatrixWorld();
  tips.forEach(([x, y, z], slot) => {
    graphics.nitroJet(player.mesh, x, y, z, slot);
    const w = player.mesh.localToWorld(tip.set(x, y, z));
    const direction = exhaustDirection.set(0, 0, -1).transformDirection(player.mesh.matrixWorld);
    graphics.nitroSmoke(w.x + renderOrigin.x, w.y, w.z + renderOrigin.z, direction, player.speed);
  });
}
