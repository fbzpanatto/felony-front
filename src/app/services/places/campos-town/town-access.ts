import { squareAt, squareEntrance } from './neighborhood-squares';
import { capivariGateMargin } from './square-sites';
import { Color, MathUtils } from 'three';
import { RAIL_OFFSET, type RoadSection } from '../real-road/real-road';
import { acrossSeam, buildings, type Lot } from './town-lots';
import type { TownPack, TownTile } from './town-pack';
import { TOWN_TEXTURE_PAD } from './town-surface';

function maskRamp(tint: number) {
  const color = new Color(0, tint, 1);
  return Array.from({ length: 129 }, (_, i) => {
    color.r = i/128;
    return color.getStyle();
  });
}

const ramps = { plaza: maskRamp(.55), cabin: maskRamp(.015), stone: maskRamp(.23) };
function finish(lot: Lot) {
  if (buildings[lot.type].frontage === 'public') return 'plaza';
  return lot.type === 'cabana-triangular' ? 'cabin' : 'stone';
}

function entry(lot: Lot) {
  const { frontage } = buildings[lot.type];
  if (frontage === 'public') return Math.min(6, lot.size * .36);
  if (frontage === 'chapel') return 2.3;
  if (lot.type === 'cabana-triangular') return 1.05;
  if (lot.type === 'chale-alpino') return 1.35;
  return 2.05;
}

export function paintAccess(ctx: CanvasRenderingContext2D, tile: TownTile, lot: Lot, pack: TownPack, platformSide = 0, platformEnd = Infinity) {
  const { x, z, fx, fz, size, type } = lot;
  const { half, front, back, frontage } = buildings[type];
  const shop = frontage === 'public';
  const face = size * front, width = size * half, gate = entry(lot);
  const limit = lot.interior ? face + 5 : 23;
  let end = face;
  while (end < limit && pack.clearance(x+fx*end,z+fz*end,2) > 1.4) end += .5;
  const court = shop ? width + (platformSide ? 1 : .65) : frontage === 'chapel' ? width : gate;
  const apron = platformSide ? platformEnd : Math.min(face + (shop ? 3.5 : 2), end - 3);
  ctx.save();
  if (!platformSide) {
    ctx.setTransform(fz, -fx, fx, fz, x - tile.minX + TOWN_TEXTURE_PAD, z - tile.minZ + TOWN_TEXTURE_PAD);
    ctx.fillStyle = '#534f36';
    ctx.fillRect(-width-.35, -size*back-.35, width*2+.7, size*(front+back)+.7);
  }
  ctx.resetTransform();

  // Store signed distance in linear red on the shared sRGB mask. Blue identifies paving.
  const ramp = ramps[finish(lot)];
  const originX = x - tile.minX + TOWN_TEXTURE_PAD, originZ = z - tile.minZ + TOWN_TEXTURE_PAD;
  const center = (end+face)/2, radius = Math.ceil(Math.hypot(Math.max(court,4.3)+2, (end-face)/2+3));
  const left = Math.floor(originX + fx*center) - radius, top = Math.floor(originZ + fz*center) - radius;
  for (let j = top; j <= top+2*radius; j++) for (let i = left; i <= left+2*radius; i++) {
    const dx = i+.5-originX, dz = j+.5-originZ;
    const u = dx*fz - dz*fx, v = dx*fx + dz*fz;
    if (platformSide && u*platformSide <= 0) continue;
    const landing = Math.min(court-Math.abs(u), apron-v);
    let inside = Math.max(landing, gate-Math.abs(u));
    if (type === 'casa-serrana' || type === 'casa-araucaria') {
      inside = Math.max(inside, Math.min(u+4.3-2.25*MathUtils.smoothstep(v,face,9.5), -u, 9.5-v));
    }
    inside = Math.min(inside, v-face+.65, end-v);
    if (inside < -1.65) continue;
    ctx.fillStyle = ramp[Math.round(128 * MathUtils.clamp(.5 + inside/3, 0, 1))];
    ctx.fillRect(i,j,1,1);
  }
  ctx.restore();
}

export function paintSquare(ctx: CanvasRenderingContext2D, tile: TownTile) {
  const square = squareAt(tile);
  if (!square) return;
  const [x,,z,,fx,fz] = square.site;
  ctx.save();
  ctx.resetTransform();
  for (let i=-18; i<=18; i++) for (let j=-18; j<=18; j++) {
    const u = ((i+.5)*fz-(j+.5)*fx)/1000, v = ((i+.5)*fx+(j+.5)*fz)/1000;
    const margin = Math.max(6.25-Math.hypot(u,v), Math.min(1.85-Math.abs(u),v,15-v));
    if (margin < -1.65) continue;
    ctx.fillStyle = ramps.plaza[Math.round(128*MathUtils.clamp(.5+margin/3,0,1))];
    ctx.fillRect(x/100-tile.minX+TOWN_TEXTURE_PAD+i,z/100-tile.minZ+TOWN_TEXTURE_PAD+j,1,1);
  }
  ctx.restore();
}

// Index both sides of tile seams, even if the neighboring house has not streamed in.
export class TownAccess {
  private readonly cells = new Map<number, Lot[]>();
  readonly floor: (x: number, z: number) => number;

  constructor(tile: TownTile, floor: (x: number, z: number) => number) {
    this.floor = acrossSeam(tile, floor);
  }

  add(lot: Lot) {
    const x = lot.x + lot.fx*15, z = lot.z + lot.fz*15;
    for (let i = Math.floor((x-12)/16); i <= (x+12)/16; i++) {
      for (let j = Math.floor((z-12)/16); j <= (z+12)/16; j++) {
        const key = i*8192+j;
        const sites = this.cells.get(key) ?? [];
        sites.push(lot);
        this.cells.set(key, sites);
      }
    }
  }

  weight(s: RoadSection, side: -1 | 1, surface?: Color) {
    const d = side*(s.radius + RAIL_OFFSET);
    const x = s.p.x + s.tz*d, z = s.p.z - s.tx*d;
    const margin = Math.max(capivariGateMargin(x,z),squareEntrance(x,z));
    if (margin > -1.5) {
      surface?.setRGB(-1,.55,.5 + margin/3);
      return MathUtils.smoothstep(margin,-.9,.1);
    }
    const sites = this.cells.get(Math.floor(x/16)*8192 + Math.floor(z/16));
    if (!sites) return 0;
    let best = -Infinity;
    for (const lot of sites) {
      const { fx, fz } = lot;
      if (side*(s.tx*fz - s.tz*fx) < .72) continue;
      const u = x-lot.x, v = z-lot.z;
      const reach = u*fx + v*fz;
      if (reach < 12 || reach > 19) continue;
      const width = entry(lot);
      const margin = width - Math.abs(u*fz-v*fx);
      if (margin <= best) continue;
      best = margin;
      if (surface) {
        const kind = finish(lot);
        // Negative red marks stone access vertices. Blue reaches .5 at the gate boundary.
        surface.setRGB(-1, kind === 'plaza' ? .55 : kind === 'cabin' ? .015 : .23, .5 + margin/3);
      }
    }
    return MathUtils.smoothstep(best, -.9, .1);
  }
}

export function shadeFoundations(ctx: CanvasRenderingContext2D, tile: TownTile, lots: readonly Lot[]): void {
  ctx.save();
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = '#211e18';
  for (const { x, z, fx, fz, size, type } of lots) {
    const { half, front, back } = buildings[type];
    ctx.setTransform(fz, -fx, fx, fz, x - tile.minX + TOWN_TEXTURE_PAD, z - tile.minZ + TOWN_TEXTURE_PAD);
    for (let i = 0; i < 3; i++) {
      const border = .65 + i * .52;
      ctx.globalAlpha = .28 - i * .11;
      ctx.fillRect(-size*half-border, -size*back-border, size*half*2+2*border, size*(front+back)+2*border);
    }
  }
  ctx.restore();
}
