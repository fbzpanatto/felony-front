import type { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';

export function flashSiren(c: Vehicle, time: number, active: boolean, warn: boolean = false): void {
  const { sirenR, sirenB, sirenGlow } = c;
  if (!sirenR || !sirenB || !sirenGlow) return;
  sirenGlow.visible = active;
  if (!active) {
    sirenR.visible = sirenB.visible = false;
    sirenGlow.material.opacity = 0;
    return;
  }
  const on = (time * (warn ? CONFIG.COP_WARN_STROBE : 5)) % 1 > 0.5;
  sirenR.visible = on;
  sirenB.visible = !on;
  const lens = on ? sirenR : sirenB;
  if (lens.geometry.hasAttribute('position')) {
    if (!lens.geometry.boundingBox) lens.geometry.computeBoundingBox();
    lens.geometry.boundingBox?.getCenter(sirenGlow.position);
    lens.updateMatrix();
    sirenGlow.position.applyMatrix4(lens.matrix);
  }
  sirenGlow.material.color.setHex(warn ? (on ? 0xffffff : 0xff2b2b) : (on ? 0xff2b2b : 0x2f6bff));
  sirenGlow.material.opacity = warn ? 0.95 : 0.78;
}
