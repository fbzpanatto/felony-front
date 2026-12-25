import * as THREE from 'three';
import { type Brush, dice, painted, repaint, shape } from './cabin-paint';
import type { CabinFrame } from './cabin-kit';
import { sheet } from './cabin-kit';

/** Health left when the glass gives a little more. */
export const CRACK_AT = [0.7, 0.45, 0.25] as const;
const NIGHT_GLARE = 0.2;

/** Tint band and hand-drawn glare, clear where the road is. */
function glare(c: Brush): void {
  c.clearRect(0, 0, 1024, 256);
  const band = c.createLinearGradient(0, 0, 0, 74);
  band.addColorStop(0, '#1b56a870');
  band.addColorStop(1, '#4aa5de00');
  c.fillStyle = band;
  c.fillRect(0, 0, 1024, 74);
  // The strokes die out at the horizon: the glare never lies on the road.
  for (const [x, w, a] of [[96, 46, '30'], [154, 14, '40'], [800, 74, '24'], [890, 18, '34']] as const) {
    const fade = c.createLinearGradient(0, 0, 0, 128);
    fade.addColorStop(0, '#eaf6ff' + a);
    fade.addColorStop(1, '#eaf6ff00');
    c.fillStyle = fade;
    c.beginPath();
    for (const [px, py] of [[x + 118, 0], [x + 118 + w, 0], [x + w, 256], [x, 256]]) c.lineTo(px, py);
    c.fill();
  }
}

/** One blow: a bright core, crooked rays and broken rings, inked on one side like the rest of the drawing. */
function star(c: Brush, x: number, y: number, reach: number, seed: number): void {
  const roll = dice(seed), rays = 11 + Math.round(roll() * 3);
  const spokes = Array.from({ length: rays }, (_, i) => {
    const a = (i + 0.7 * roll()) * Math.PI * 2 / rays, long = reach * (0.45 + 0.55 * roll() ** 1.4);
    return Array.from({ length: 6 }, (_, k): readonly [number, number] => {
      const d = long * k / 5, bend = a + (roll() - 0.5) * 0.24;
      return [x + d * Math.cos(bend), y + d * Math.sin(bend) * 0.72];
    });
  });
  const crack = (points: readonly (readonly [number, number])[], wide: number): void => {
    for (const [color, off, scale] of [['#0b1730a0', 1.6, 1.1], ['#eef8ffe8', 0, 0.8]] as const) for (let k = 1; k < points.length; k++) {
      c.strokeStyle = color;
      c.lineWidth = Math.max(0.8, wide * scale * (1 - k / (points.length + 1)));
      c.beginPath();
      c.moveTo(points[k - 1][0] + off, points[k - 1][1] + off);
      c.lineTo(points[k][0] + off, points[k][1] + off);
      c.stroke();
    }
  };
  for (const [i, spoke] of spokes.entries()) {
    crack(spoke, 4.2);
    const next = spokes[(i + 1) % rays];
    for (const k of [1, 2, 3]) if (roll() < 0.78 - 0.16 * k) crack([spoke[k], next[k]], 2.4);
    if (roll() < 0.5) shape(c, '#e6f5ff38', [spoke[1], spoke[2], next[2], next[1]]);
  }
  shape(c, '#f4fbffd8', Array.from({ length: 9 }, (_, i): [number, number] => {
    const a = i * Math.PI * 2 / 9, r = reach * (i % 2 ? 0.035 : 0.075);
    return [x + r * Math.cos(a), y + r * Math.sin(a)];
  }));
}

/** The first blows land in front of the passenger; only a wreck cracks in front of the driver, high and thin. */
const BLOWS = [[800, 176, 128, 41], [700, 74, 116, 7], [214, 40, 150, 23]] as const;

export function crackStage(health: number): number {
  return CRACK_AT.filter(limit => health < limit).length;
}

export function windscreen(): { meshes: THREE.Mesh[]; show(frame: Pick<CabinFrame, 'night' | 'health'>): void } {
  const pane = (): THREE.BufferGeometry => {
    const glass = sheet(8, 6, (u, v) => {
      const side = 1 - u * 2;
      return [side * THREE.MathUtils.lerp(0.53, 0.7, v), THREE.MathUtils.lerp(1.36, 0.985, v), THREE.MathUtils.lerp(0.12, 0.8, v) - 0.06 * side ** 2];
    });
    const uv = glass.getAttribute('uv');
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    return glass;
  };
  const film = (map: THREE.Texture): THREE.MeshBasicMaterial => new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, side: THREE.DoubleSide });
  const shine = film(painted(1024, 256, glare)), geometry = pane();
  let stage = 0;
  const blows = (c: Brush): void => {
    c.clearRect(0, 0, 1024, 256);
    for (const [x, y, reach, seed] of BLOWS.slice(0, stage)) star(c, x, y, reach, seed);
  };
  const map = painted(1024, 256, blows), broken = new THREE.Mesh(geometry, film(map));
  broken.name = 'cracks';
  broken.visible = false;
  return {
    meshes: [new THREE.Mesh(geometry, shine), broken],
    show: ({ night, health }) => {
      shine.color.setScalar(THREE.MathUtils.lerp(1, NIGHT_GLARE, night));
      broken.material.color.setScalar(THREE.MathUtils.lerp(1, 0.32, night));
      const now = crackStage(health);
      if (now === stage) return;
      stage = now;
      broken.visible = stage > 0;
      repaint(map, blows);
    },
  };
}
