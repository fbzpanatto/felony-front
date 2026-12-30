import { Plume } from './combustion';
import { hotSparks } from './hot-sparks';
import type { Particle } from './particle-fx';

export interface ImpactSite {
  x: number;
  z: number;
  floor: number;
  nx: number;
  nz: number;
  speed: number;
  slide: number;
  wall: boolean;
  soil?: boolean;
  /** Metal grinding along the wall: only a stream of sparks, spread over this many metres of the car's side. */
  grind?: number;
}

type Emit = (x: number, y: number, z: number, hex: number, groundY: number) => Particle;

const HOT = [0xfff3d0, 0xffd27a, 0xffa23c] as const;
const GRIND_RATE = .3;

function emitGrind({ x, z, floor, nx, nz, slide, grind = 0 }: ImpactSite, quality: number, emit: Emit): void {
  const pace = Math.abs(slide), wanted = quality * Math.min(9, 2 + pace * GRIND_RATE);
  const count = Math.floor(wanted + Math.random());
  for (let i = 0; i < count; i++) {
    const back = (Math.random() - .5) * grind;
    const p = emit(x - nz * back + nx * .05, .38 + Math.random() * .36, z + nx * back + nz * .05, HOT[Math.floor(Math.random() * HOT.length)], floor);
    // Left behind by the car at part of its speed, thrown off the wall and up.
    const carried = slide * (.2 + Math.random() * .5), away = .2 + Math.random() * Math.random() * (1.5 + pace * .1);
    p.vx = nx * away - nz * carried;
    p.vz = nz * away + nx * carried;
    p.vy = .2 + Math.random() * (1.2 + pace * .08);
    p.grav = -9.81;
    p.maxLife = p.life = .18 + Math.random() * .42;
    p.scale = .06 + Math.random() * .05;
    p.spin = 0;
    p.glow = 2.2;
    p.shape = 'spark';
  }
}

export function emitImpact(site: ImpactSite, quality: number, emit: Emit): void {
  if (site.grind !== undefined) {
    if (quality > 0 && hotSparks.level) hotSparks.scrape(site, quality);
    else if (quality > 0) emitGrind(site, quality, emit);
    return;
  }
  const { x, z, floor, nx, nz, speed, slide, wall, soil } = site;
  if (speed < 2 || quality <= 0) return;
  const energy = Math.min(1, speed / 28);
  const drift = Math.max(-12, Math.min(12, slide * .5));
  const fine = !soil && hotSparks.level > 0;
  if (fine) hotSparks.burst(site, quality);
  const sparks = soil || fine ? 0 : Math.round(quality * (wall ? 16 : 10) * energy);
  const chips = Math.round(quality * (soil ? energy * 22 : Math.max(0, energy - .28) * 13));
  for (let i = 0; i < sparks + chips; i++) {
    const hot = i < sparks;
    const hex = hot ? 0xffd691 : soil ? Math.random() < .4 ? 0x6d8a3c : 0x7a4e2c : Math.random() < .33 ? 0x979b9d : 0x353636;
    const p = emit(x, .32 + Math.random() * .26, z, hex, floor);
    const outward = (wall ? .15 + Math.random() : Math.random() * 2 - 1) * (1 + 4 * energy);
    const tangent = (Math.random() - .5) * (3 + 11 * energy) - drift * (.35 + Math.random() * .65);
    p.vx = nx * outward - nz * tangent;
    p.vz = nz * outward + nx * tangent;
    p.vy = Math.random() * (1 + energy * 4) - .65;
    p.grav = -9.81;
    p.maxLife = p.life = hot ? .09 + Math.random() * .2 : .65 + Math.random() * .7;
    p.scale = hot ? .012 + Math.random() * .014 : .045 + Math.random() * .125;
    p.spin = hot ? 0 : 8 + Math.random() * 15;
    p.shape = hot ? 'spark' : 'chip';
  }
  const dust = Math.round(quality * (1 + 3 * energy));
  for (let i = 0; i < dust; i++) {
    const p = emit(x, .32, z, soil ? 0xc9a77c : 0xaca69e, floor);
    p.plume = Plume.Dust;
    p.scale = .35 + .6 * energy;
    p.growth = 1.7 + energy;
    p.grav = 0;
    p.vy = .32 + Math.random() * .5;
    const trail = drift * Math.random() * .45;
    p.vx = nx * .55 + nz * trail + Math.random() - .5;
    p.vz = nz * .55 - nx * trail + Math.random() - .5;
    p.maxLife = p.life = .28 + Math.random() * .37;
  }
}
