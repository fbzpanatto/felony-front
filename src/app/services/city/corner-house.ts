import { SIDEWALK_H } from '../../models/city-levels';
import { trimTone } from '../graphics/architectural-wall-colors';
import { FLOOR_H, Faces, Placer, cached, doorSurround, windowBox, type ShopSink } from './building-kit';
import { bayCols, face, type Job } from './facade-core';
import type { Rect } from './geometry';
import { HOUSE_FLOOR_H, houseLook } from './house-body';
import type { BuildingStyle } from './styles/style';
import { streetDoor } from './styles/street-front';
import { houseEntry } from './house-entry';

type Point = readonly [x: number, z: number];
type Solid = (x: number, z: number, hw: number, hd: number) => void;

export function cornerHouse(sink: ShopSink, solid: Solid, rect: Rect, turn: number, floors: number, seed: number, style: BuildingStyle, rounded = false, reservationGeometry = false): void {
  const p = new Placer(sink, rect, true, 1, seed);
  const { w, d } = p;
  const [wall, , roof] = houseLook(seed, style);
  const trim = trimTone(wall);
  const height = floors * HOUSE_FLOOR_H, h = SIDEWALK_H + height;
  const job: Job = { p, h, floors, wall, trim, accent: trim, style, left: true, right: true, back: true, freeLeft: true, freeRight: true };
  const slope = Math.tan((90 - turn) * Math.PI / 180);
  const rear = -w / 2 + Math.max(0, -slope * d);
  const front = -w / 2 + Math.max(0, slope * d);
  const cut = 1.8;
  const sideZ = cut / Math.hypot(1, slope);
  const backLeft: Point = [rear, -d / 2];
  const frontLeft: Point = [front + cut, d / 2];
  const sideLeft: Point = [front - slope * sideZ, d / 2 - sideZ];
  const radius = (frontLeft[0] - sideLeft[0]) * Math.hypot(1, slope);
  const arc = rounded ? [0.13, 0.26, 0.74, 0.87].map((t): Point => {
    const theta = t * turn * Math.PI / 180;
    return [frontLeft[0] - radius * Math.sin(theta), frontLeft[1] - radius * (1 - Math.cos(theta))];
  }) : [];
  const corner = [frontLeft, ...arc, sideLeft];
  const ring: readonly Point[] = [backLeft, [w / 2, -d / 2], [w / 2, d / 2], ...corner];
  const cx = (Math.max(rear, front) + w / 2) / 2;
  const scale = (x: number, z: number): Point[] => ring.map(([u, v]) => [cx + (u - cx) * x, v * z]);
  const key = `corner-house-${w}-${d}-${turn}-${floors}-${rounded}`;
  const mass = (material: string, name: string, bottom: number, top: number, outline: readonly Point[], crown = outline): void => {
    const geometry = cached(`${key}-${name}`, () => {
      const f = new Faces();
      f.poly(crown.map(([x, z]) => [x, top, z] as const).reverse());
      f.poly(outline.map(([x, z]) => [x, bottom, z] as const));
      outline.forEach(([x, z], i) => {
        const j = (i + 1) % outline.length;
        f.poly([[x, bottom, z], [crown[i][0], top, crown[i][1]], [crown[j][0], top, crown[j][1]], [outline[j][0], bottom, outline[j][1]]]);
      });
      return f.build();
    });
    p.piece(material, geometry, 0, 0, 0, 1, 1, 1, 0, 1);
  };
  if (reservationGeometry) mass(trim, 'plinth', 0, SIDEWALK_H, scale(1.015, 1.015));
  mass('shopGlass', 'core', SIDEWALK_H, h, scale(0.82, 0.82));
  mass(trim, 'eaves', h, h + 0.15, scale(1.055, 1.055));
  mass(roof, 'roof', h + 0.15, h + 1.95, scale(1.05, 1.05), scale(0.25, 0.12));

  const windowFace = 3 + arc.length / 2;
  if (rounded) {
    const returns = cached(`${key}-returns`, () => {
      const f = new Faces();
      for (let i = 0; i < corner.length - 1; i++) {
        if (i + 3 === windowFace) continue;
        const [x, z] = corner[i], [bx, bz] = corner[i + 1];
        f.poly([[x, SIDEWALK_H, z], [x, h, z], [bx, h, bz], [bx, SIDEWALK_H, bz]]);
      }
      return f.build();
    });
    p.piece(wall, returns, 0, 0, 0, 1, 1, 1, 0, 1);
    if (floors > 1) {
      const band = cached(`${key}-arc-band`, () => {
        const f = new Faces();
        const reach = 0.04 / radius;
        const half = 0.035 * HOUSE_FLOOR_H / FLOOR_H;
        for (let i = 0; i < corner.length - 1; i++) {
          if (i + 3 === windowFace) continue;
          const [x, z] = corner[i], [bx, bz] = corner[i + 1];
          const dx = (x - frontLeft[0]) * reach, dz = (z - frontLeft[1] + radius) * reach;
          const ex = (bx - frontLeft[0]) * reach, ez = (bz - frontLeft[1] + radius) * reach;
          for (let floor = 1; floor < floors; floor++) {
            const y = SIDEWALK_H + floor * HOUSE_FLOOR_H;
            f.poly([[x + dx, y - half, z + dz], [x + dx, y + half, z + dz], [bx + ex, y + half, bz + ez], [bx + ex, y - half, bz + ez]]);
            f.poly([[x, y + half, z], [bx, y + half, bz], [bx + ex, y + half, bz + ez], [x + dx, y + half, z + dz]]);
            f.poly([[x + dx, y - half, z + dz], [bx + ex, y - half, bz + ez], [bx, y - half, bz], [x, y - half, z]]);
          }
        }
        return f.build();
      });
      p.piece(trim, band, 0, 0, 0, 1, 1, 1, 0, 1);
    }
  }
  const bay = 3, kind = 'tall';
  ring.forEach(([x, z], i) => {
    if (i >= 3 && i < ring.length - 1 && i !== windowFace) return;
    const [bx, bz] = ring[(i + 1) % ring.length];
    const span = Math.hypot(bx - x, bz - z);
    const u = (x + bx) / 2, v = (z + bz) / 2;
    const frontFace = i === 2;
    const cols = bayCols(span, bay);
    const skip = frontFace ? Math.floor(cols / 2) : -1;
    face(job, kind, bay, span, u, v, (bz - z) / span, (x - bx) / span, SIDEWALK_H, height, floors, true, skip);
    if (!frontFace) return;
    const opening = windowBox(kind, skip, cols, 0, floors);
    const width = opening.w * span;
    const doorU = u + opening.u * span;
    const openingH = floors === 1 ? height : HOUSE_FLOOR_H + opening.y0 * height;
    if (!reservationGeometry) {
      houseEntry(p, doorU, SIDEWALK_H, v, width, openingH, wall, trim, style.key);
      return;
    }
    const surround = doorSurround(width, openingH);
    if (!surround.boundingBox) surround.computeBoundingBox();
    const bounds = surround.boundingBox!;
    p.piece(wall, surround, doorU, SIDEWALK_H, v, width / (bounds.max.x - bounds.min.x), openingH / bounds.max.y, 1, 0, 1);
    streetDoor(job, doorU, v, trim);
  });

  const leftEdge = [backLeft, ...[...corner].reverse()];
  for (let section = 1; section < leftEdge.length; section++) {
    const [a, z0] = leftEdge[section - 1], [b, z1] = leftEdge[section];
    if (z1 - z0 < 1e-6) continue;
    const strips = Math.max(1, Math.ceil(Math.abs(b - a) / 0.5));
    const dz = (z1 - z0) / strips;
    for (let i = 0; i < strips; i++) {
      const left = a + (b - a) * (i + 0.5) / strips;
      solid(rect.x + (left + w / 2) / 2, rect.z + z0 + (i + 0.5) * dz, (w / 2 - left) / 2, dz / 2);
    }
  }
}
