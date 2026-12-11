import { CONFIG } from '../../models/constants';
import { Vehicle } from '../../models/vehicle';
import { isoHalfHeight } from '../graphics/scene-rig';

export class IsoViewTracker {
  private readonly h = Math.hypot(CONFIG.CAM_ISO_OFFSET[0], CONFIG.CAM_ISO_OFFSET[2]);
  private hx = CONFIG.CAM_ISO_OFFSET[0] / this.h;
  private hz = CONFIG.CAM_ISO_OFFSET[2] / this.h;
  private readonly sinE = CONFIG.CAM_ISO_OFFSET[1] / Math.hypot(this.h, CONFIG.CAM_ISO_OFFSET[1]);

  private fx = 0;
  private fz = 0;
  private yaw = 0;

  /** Acompanha a órbita da câmera (`GraphicsService.isoYaw`). */
  setYaw(yaw: number): void {
    if (yaw === this.yaw) return;
    this.yaw = yaw;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    this.hx = (CONFIG.CAM_ISO_OFFSET[0] * cos - CONFIG.CAM_ISO_OFFSET[2] * sin) / this.h;
    this.hz = (CONFIG.CAM_ISO_OFFSET[0] * sin + CONFIG.CAM_ISO_OFFSET[2] * cos) / this.h;
  }

  /** Foco adiantado da câmera, igual ao de `GraphicsService.updateCamera` (alvo do lerp). */
  focus(player: Vehicle): void {
    const pos = player.pos, vel = player.vel;
    const lead = Math.min(1, Math.hypot(vel.x, vel.y) / 45) * 0.35;
    this.fx = pos.x + vel.x * lead;
    this.fz = pos.y + vel.y * lead;
  }

  contains(x: number, z: number, margin: number): boolean {
    const dx = x - this.fx;
    const dz = z - this.fz;
    const aspect = window.innerWidth / Math.max(1, window.innerHeight);
    const halfH = isoHalfHeight(CONFIG.CAM_ISO_D_FAST * CONFIG.CAM_ISO_ZOOM_MAX, aspect);
    const halfW = halfH * aspect;
    const sx = Math.abs(dx * this.hz - dz * this.hx);
    const sy = Math.abs(dx * this.hx + dz * this.hz) * this.sinE;
    return sx <= halfW + margin && sy <= halfH + margin;
  }
}
