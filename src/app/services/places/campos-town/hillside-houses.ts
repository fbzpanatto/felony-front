import { Color, type MeshStandardMaterial } from 'three';
import { hash2 } from '../../../models/utils';
import type { Lot } from './town-lots';

export const hillside = 'casa-de-encosta' as const;
export const upperStorey = 'casa-de-encosta-superior';
export const storeyHeight = .475;

const paint = [0xf4bd79, 0x88beb5, 0xe79979, 0xf9dfae, 0x99b8cd, 0xb5ca98, 0xe8b3a2, 0xebe1c8]
  .map(hex => new Color(hex));

export function storeys({ x, z }: Lot): number {
  const roll = hash2(Math.round(x * 100) + 391, Math.round(z * 100));
  return roll < .41 ? 1 : roll < .86 ? 2 : 3;
}

export function facade({ x, z }: Lot, floor: number): Color {
  const u = Math.round(x * 100), v = Math.round(z * 100);
  const index = Math.floor(hash2(u, v + 231) * paint.length);
  const contrast = floor > 0 && hash2(u + 9, v) < .42;
  const color = paint[(index + (contrast ? 3 : 0)) % paint.length].clone();
  const finish = hash2(u - 83, v);
  // The integer part selects a wall atlas cell. All palette reds are below 1.
  color.r += finish < .53 ? 0 : finish < .8 ? 1 : 2;
  return color;
}

export function hillsideMaterial(material: MeshStandardMaterial): void {
  material.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <color_vertex>', `
      #include <color_vertex>
      #if defined(USE_INSTANCING_COLOR) && defined(USE_MAP)
        if (uv.y < 192.0 / 1024.0) {
          vMapUv.x += floor(instanceColor.r) * (336.0 / 1024.0);
          vColor.r = fract(instanceColor.r);
        } else {
          vColor.rgb = vec3(1.0);
        }
      #endif
    `);
  };
}
