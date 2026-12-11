import * as THREE from 'three';
import { appearancePools, pickAppearance } from '../../models/appearance-rarity';
import { MURAL_ART, MURAL_GRID } from '../graphics/mural-art';
import { cached, WALL_T } from './building-kit';
import { GROUND_H, type Job } from './facade-core';

const muralPools = appearancePools(MURAL_GRID ** 2);

export function muralWall(job: Job, side: -1 | 1): void {
  const { p, h, wall } = job;
  const edge = side * p.w / 2;
  p.box(wall, edge - side * WALL_T / 2, h / 2, 0, WALL_T, h, p.d);
  const tile = pickAppearance(muralPools, p.roll(254));
  const art = cached(`street-mural-${tile}`, () => {
    const plane = new THREE.PlaneGeometry();
    const uv = plane.attributes['uv'];
    const x = tile % MURAL_GRID;
    const y = MURAL_GRID - 1 - Math.floor(tile / MURAL_GRID);
    for (let i = 0; i < uv.count; i++) {
      uv.setXY(i, (x + 0.014 + uv.getX(i) * 0.972) / MURAL_GRID, (y + 0.014 + uv.getY(i) * 0.972) / MURAL_GRID);
    }
    return plane;
  });
  const height = Math.min(h - GROUND_H - 1.25, (p.d - 1.6) * 1.5);
  p.piece(MURAL_ART, art, edge + side * 0.012, (h + GROUND_H) / 2, 0, height * 2 / 3, height, 1, side, 0);
}
