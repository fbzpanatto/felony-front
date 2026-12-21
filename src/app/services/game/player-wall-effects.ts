import { markWallImpact } from './wall-damage';
import type { Vehicle } from '../../models/vehicle';
import type { AudioService } from '../audio.service';
import type { GraphicsService } from '../graphics.service';
import { FATAL_IMPACT, WALL_IMPACT_MIN } from './world-hit';

export function playerWallEffects(player: Vehicle, impact: number, graphics: GraphicsService, audio: AudioService): boolean {
  if (impact <= WALL_IMPACT_MIN) return false;

  if (impact > FATAL_IMPACT) graphics.addPopupOverlay(player.pos.x, player.roadY + 3.5, player.pos.y, 'IMPACTO FATAL', '#ff2b2b');
  const { x, z, floor, nx, nz } = markWallImpact(player, impact);
  graphics.impact({ x, z, floor, nx, nz, speed: impact, slide: player.vel.y * nx - player.vel.x * nz, wall: true });
  graphics.addShake(Math.min(1.1, impact * 0.09));
  audio.crash(impact / 18);
  return true;
}
