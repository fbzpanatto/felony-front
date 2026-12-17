import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownTile } from './town-pack';
import type { Terrace } from './town-earthworks';
export function capivariGateMargin(x: number, z: number) {
  return Math.abs(x-4246.5) < 1 ? 1.65 - Math.abs(z+3597) : -Infinity;
}

export const stops = [
  [200600,262,-132200,0,-992,-123],
  [487300,-995,-442600,0,-999,36],
  [183500,-138,-247600,0,28,-1000],
  [-135800,14224,-201900,0,974,-225],
] as const;

export const picnicSite: Terrace = [144900,3579,-194800,0,-866,500];
export const lookoutSite: Terrace = [258400,7493,-8400,0,-1000,0,28];
const sites: readonly Terrace[] = [...stops, picnicSite, lookoutSite];

export function squareSiteAt(tile: TownTile) {
  return sites.find(([x,,z]) => Math.abs(x/100-tile.i*W)<W/2 && Math.abs(z/100-tile.j*D)<D/2);
}
