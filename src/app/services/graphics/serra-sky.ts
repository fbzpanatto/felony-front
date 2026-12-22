import { MathUtils, Scene, type Camera, type Mesh } from 'three';
import { SerraFog } from './campos-atmosphere';
import { CAMPOS_AXIS } from '../../models/campos-axis';
import { TAUBATE } from '../../models/world-descriptor';
import { animeCoat } from './anime-coat';
import { camposAnime } from './campos-anime';
import { camposClouds } from './campos-clouds';
import { highwaySkyWeight, valleyParallax } from './highway-sky';

const radius = 320;
const start = CAMPOS_AXIS.findIndex(p => p.z <= TAUBATE.z);

export function serraSkyWeight(x: number, z: number): number {
  if (z >= TAUBATE.z || start < 1) return 0;
  let nearest = radius * radius;
  for (let i = start; i < CAMPOS_AXIS.length; i++) {
    const a = CAMPOS_AXIS[i-1], b = CAMPOS_AXIS[i];
    if (z < Math.min(a.z,b.z)-radius || z > Math.max(a.z,b.z)+radius) continue;
    const dx = b.x-a.x, dz = b.z-a.z;
    const u = x-a.x, v = z-a.z;
    const t = MathUtils.clamp((u*dx+v*dz)/(dx*dx+dz*dz), 0, 1);
    nearest = Math.min(nearest, (u-t*dx)**2 + (v-t*dz)**2);
  }
  return (1 - MathUtils.smoothstep(Math.sqrt(nearest), 150, radius)) * MathUtils.smoothstep(TAUBATE.z-z, 0, 96);
}

export class SerraSky {
  private corridor = 0;
  city = false;
  valleyShift = 0;
  readonly ridges: { readonly value: number };
  readonly clouds: { readonly value: ReturnType<typeof camposClouds> | null };

  constructor() {
    const weight = this;
    this.ridges = { get value() { return animeCoat.value ? weight.corridor : 0; } };
    this.clouds = { get value() { return weight.value > 0 ? camposClouds() : null; } };
  }

  get value(): number {
    return animeCoat.value ? Math.max(camposAnime.value, this.city ? 1 : this.corridor) : 0;
  }

  prepare(camera: Camera, dome: Mesh, challenge: boolean, anime = true): number {
    const origin = dome.parent?.position;
    const x = camera.position.x - (origin?.x ?? 0), z = camera.position.z - (origin?.z ?? 0);
    const highway = anime && !challenge ? highwaySkyWeight(dome.parent, x, z) : 0;
    this.valleyShift = highway > 0 ? valleyParallax(z) : 0;
    const fog = dome.parent instanceof Scene ? dome.parent.fog : null;
    this.city = challenge && fog instanceof SerraFog && fog.horizon !== 'mountains';
    this.corridor = this.city ? 0 : challenge ? 1 : Math.max(highway, serraSkyWeight(x, z));
    return this.corridor;
  }
}
