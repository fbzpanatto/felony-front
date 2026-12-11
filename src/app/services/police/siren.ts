import type { Vehicle } from '../../models/vehicle';
import { CONFIG } from '../../models/constants';

export function flashSiren(c: Vehicle, time: number, active: boolean, warn: boolean = false): void {
  if (!c.sirenR) return;
  if (!active) {
    c.sirenR.visible = false;
    c.sirenB!.visible = false;
    c.sirenGlow!.material.opacity = 0;
    return;
  }
  const on = (time * (warn ? CONFIG.COP_WARN_STROBE : 5)) % 1 > 0.5;
  c.sirenR.visible = on;
  c.sirenB!.visible = !on;
  c.sirenGlow!.material.color.setHex(warn ? (on ? 0xffffff : 0xff2b2b) : (on ? 0xff2b2b : 0x2f6bff));
  c.sirenGlow!.material.opacity = warn ? 0.95 : 0.55 + (on ? 0.25 : 0);
}
