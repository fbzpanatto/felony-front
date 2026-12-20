import { ownsWalk, walkHeight } from './girardi-walk';
import { domingosTile, chavesTile, capivariTile, gazeboTile } from './park-surfaces';
import { TOWN_TEXTURE_PAD } from './town-surface';
import type * as THREE from 'three';
import { TILE_DEPTH_M as D, TILE_WIDTH_M as W } from '../../../models/world-descriptor';
import type { TownPack, TownTile } from './town-pack';

export function plantingArea(pack: TownPack, tile: TownTile, overlay: THREE.Texture) {
  const mask = document.createElement('canvas');
  mask.width = W / 4;
  mask.height = D / 4;
  const ctx = mask.getContext('2d')!;
  const image = overlay.image as HTMLCanvasElement;
  const pad = image.width * TOWN_TEXTURE_PAD / (W + 2 * TOWN_TEXTURE_PAD);
  ctx.drawImage(image, pad, pad, image.width - 2 * pad, image.height - 2 * pad, 0, 0, mask.width, mask.height);
  const pixels = ctx.getImageData(0, 0, mask.width, mask.height).data;
  const domingos = domingosTile(tile), chaves = chavesTile(tile), plaza = gazeboTile(tile), lake = capivariTile(tile);
  return (x: number, z: number, setback = 15) => {
    if (ownsWalk(tile) && walkHeight(x,z) !== undefined) return false;
    if (domingos && Math.abs(x-1069)<17 && Math.abs(z+2201)<17) return false;
    if (chaves && x>1976 && x<2051 && Math.abs(z+2474)<16) return false;
    if (plaza && Math.abs(x-1439)<21 && Math.abs(z+1116)<21) return false;
    if (lake && x>4188 && x<4250 && Math.abs(z+3597)<22) return false;
    if (pack.clearance(x, z, setback) < setback || pack.onTerrace(x,z)) return false;
    const i = Math.floor((x - tile.minX) / 4), j = Math.floor((z - tile.minZ) / 4);
    for (let v = Math.max(j - 1, 0); v <= Math.min(j + 1, mask.height - 1); v++) {
      for (let u = Math.max(i - 1, 0); u <= Math.min(i + 1, mask.width - 1); u++) {
        if (pixels[(u + v * mask.width) * 4 + 3]) return false;
      }
    }
    return true;
  };
}
