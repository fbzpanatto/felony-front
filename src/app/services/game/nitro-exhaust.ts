import * as THREE from 'three';
import { renderOrigin } from '../graphics/render-origin';
import { VehicleType } from '../../models/types';
import { MOTO_EXHAUST_NAME } from '../vehicles/stylized/moto/glb';
import { CAR_REARS, type Exhaust } from '../vehicles/car-rears';
import { jetDirection } from '../vehicles/exhaust-pipes';
import type { Vehicle } from '../../models/vehicle';
import type { GraphicsService } from '../graphics.service';
import { nitroFloor } from '../graphics/nitro-fire';
import { realNitro, realRears } from './dev-trials';

const EXHAUST_TIPS: Partial<Record<VehicleType, readonly (readonly [number, number, number])[]>> = {
  charger69: [[0.6, 0.28, -2.5], [-0.6, 0.28, -2.5]],
  bavarian: [[0.51, 0.2, -2.48], [-0.51, 0.2, -2.48]],
  kaido: [[0.4, 0.25, -2.54], [-0.4, 0.25, -2.54]],
  delta: [[0.58, 0.25, -2.12]],
  escort: [[0.62, 0.25, -2.35]],
};
/** Pipe whose lip is as wide as the root of the flame, m. */
const PIPE = 0.085;

const tip = new THREE.Vector3();
const exhaustDirection = new THREE.Vector3();

export function fireNitroExhaust(player: Vehicle, graphics: GraphicsService): void {
  nitroFloor.value = player.roadY;
  if (player.spec.cls === 'bike') {
    const exhaust = player.body.getObjectByName(MOTO_EXHAUST_NAME);
    if (!exhaust) return;
    const w = exhaust.getWorldPosition(tip);
    const direction = exhaustDirection.set(0, 0, -1).transformDirection(exhaust.matrixWorld);
    graphics.nitroJet(exhaust, 0, 0, 0, 0);
    if (!realNitro()) graphics.nitroSmoke(w.x + renderOrigin.x, w.y, w.z + renderOrigin.z, direction, player.speed, .55);
    return;
  }
  if (realRears()) {
    firePipes(player, graphics);
    return;
  }
  const tips = EXHAUST_TIPS[player.type] ?? [[0, 0.45, -(player.halfLen + 0.25)]];
  player.mesh.updateMatrixWorld();
  tips.forEach(([x, y, z], slot) => {
    graphics.nitroJet(player.mesh, x, y, z, slot);
    const w = player.mesh.localToWorld(tip.set(x, y, z));
    const direction = exhaustDirection.set(0, 0, -1).transformDirection(player.mesh.matrixWorld);
    if (!realNitro()) graphics.nitroSmoke(w.x + renderOrigin.x, w.y, w.z + renderOrigin.z, direction, player.speed);
  });
}

/** A body kit brings its own pipes. */
export function exhaustOf({ body, type }: Pick<Vehicle, 'body' | 'type'>): Exhaust {
  const kit = body.children.find(part => part.userData['exhaust'])?.userData['exhaust'] as Exhaust | undefined;
  return kit ?? CAR_REARS[type].exhaust;
}

/** The flame hangs on the body, which leans over the wheels, so it never leaves the pipe. */
function firePipes(player: Vehicle, graphics: GraphicsService): void {
  const { body, speed } = player, exhaust = exhaustOf(player);
  body.updateWorldMatrix(true, false);
  exhaust.tips.forEach((mouth, slot) => {
    const [x, y, z, r] = mouth;
    const size = THREE.MathUtils.clamp(r / PIPE, 0.5, 0.9);
    const direction = jetDirection(exhaust, mouth, exhaustDirection);
    graphics.nitroJet(body, x, y, z, slot, direction, size);
    // Gas that burns this hot leaves no smoke.
    if (realNitro()) return;
    const w = body.localToWorld(tip.set(x, y, z));
    direction.transformDirection(body.matrixWorld);
    graphics.nitroSmoke(w.x + renderOrigin.x, w.y, w.z + renderOrigin.z, direction, speed, Math.min(1, 1.3 * size));
  });
}
