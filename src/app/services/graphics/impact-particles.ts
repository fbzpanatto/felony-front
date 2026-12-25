import { Plume } from './combustion';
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
}

type Emit = (x: number, y: number, z: number, hex: number, groundY: number) => Particle;

export function emitImpact(site: ImpactSite, quality: number, emit: Emit): void {
  const { x, z, floor, nx, nz, speed, slide, wall, soil } = site;
  if (speed < 2 || quality <= 0) return;
  const energy = Math.min(1, speed / 28);
  const drift = Math.max(-12, Math.min(12, slide * .5));
  const sparks = soil ? 0 : Math.round(quality * (wall ? 16 : 10) * energy);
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
