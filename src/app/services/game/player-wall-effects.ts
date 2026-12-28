import { richSparks } from './dev-trials';
import { markWallImpact, wallSite } from './wall-damage';
import type { Vehicle } from '../../models/vehicle';
import { WALL_CONTACT_TIME } from '../../models/vehicle-wall-response';
import type { AudioService } from '../audio.service';
import type { GraphicsService } from '../graphics.service';
import { FATAL_IMPACT, WALL_IMPACT_MIN } from './world-hit';

const SCRAPE_MIN = 4;
const SCRAPE_CHANCE = .22;

/** Call once per tick: bursts on a hit, then sparks (or dirt) for as long as the body drags along the wall. */
export function playerWallEffects(player: Vehicle, impact: number, graphics: GraphicsService, audio: AudioService, soil = false): boolean {
  if (richSparks() && !soil && scraping(player)) grind(player, graphics);
  if (impact <= WALL_IMPACT_MIN) {
    scrape(player, graphics, audio, soil);
    return false;
  }

  if (impact > FATAL_IMPACT) graphics.addPopupOverlay(player.pos.x, player.roadY + 3.5, player.pos.y, 'IMPACTO FATAL', '#ff2b2b');
  const { x, z, floor, nx, nz } = markWallImpact(player, impact);
  graphics.impact({ x, z, floor, nx, nz, speed: impact, slide: player.vel.y * nx - player.vel.x * nz, wall: true, soil });
  graphics.addShake(Math.min(1.1, impact * 0.09));
  audio.crash(impact / 18);
  return true;
}

/** True while the body drags along a wall. */
export function scraping(car: Vehicle): boolean {
  return car.contact >= WALL_CONTACT_TIME && car.groundSpeed() >= SCRAPE_MIN;
}

/** Flat against the wall the whole side grinds; nose or tail in, only that corner does. */
function grind(player: Vehicle, graphics: GraphicsService): void {
  const site = wallSite(player);
  const flat = 1 - Math.min(1, Math.abs(Math.sin(player.angle) * site.nx + Math.cos(player.angle) * site.nz) * 6);
  graphics.impact({ ...site, speed: player.groundSpeed(), slide: player.vel.y * site.nx - player.vel.x * site.nz, wall: true, grind: flat * player.halfLen });
}

function scrape(player: Vehicle, graphics: GraphicsService, audio: AudioService, soil: boolean): void {
  if (!scraping(player) || Math.random() > SCRAPE_CHANCE) return;
  const speed = player.groundSpeed();
  const site = wallSite(player);
  if (soil || !richSparks()) graphics.impact({ ...site, speed: Math.min(9, 3 + speed * .18), slide: player.vel.y * site.nx - player.vel.x * site.nz, wall: true, soil });
  graphics.addShake(.035);
  audio.scrape(Math.min(1, .25 + speed / 40), soil);
}
