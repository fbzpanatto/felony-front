import { MathUtils, Vector4, type Group, type Object3D, type Vector3 } from 'three';
import { CAMPOS_TOP as top } from '../../models/world-descriptor';
import { pilotNightUniforms } from './pilot-night';

export interface LightSite {
  x: number; y: number; z: number;
  // seed: integer part = facade storeys, fraction = room seed.
  lamp: boolean; shop: boolean; seed: number;
  fx: number; fz: number; half: number;
}

const limit = 6;
const tiles = new WeakMap<Object3D, Set<LightSite[]>>();
export function registerLights(root: Group, sites: LightSite[]): void {
  if (!sites.length) return;
  let active: Set<LightSite[]> | undefined;
  root.addEventListener('added', () => {
    const scene = root.parent!;
    active = tiles.get(scene);
    if (!active) tiles.set(scene, active = new Set());
    active.add(sites);
  });
  root.addEventListener('removed', () => active?.delete(sites));
}

class LightList {
  readonly count = { value: 0 };
  readonly sources = { value: Array.from({length: limit}, () => new Vector4()) };
  readonly facing = { value: Array.from({length: limit}, () => new Vector4()) };
  private readonly distances = new Float32Array(limit);

  add(site: LightSite, d: number, power: number, anime = false, height = site.y): void {
    let slot = this.count.value;
    if (slot === limit && d >= this.distances[limit-1]) return;
    const points = this.sources.value, facing = this.facing.value;
    while (slot && d < this.distances[slot-1]) {
      if (slot < limit) {
        this.distances[slot] = this.distances[slot-1];
        points[slot].copy(points[slot-1]);
        facing[slot].copy(facing[slot-1]);
      }
      slot--;
    }
    this.distances[slot] = d;
    points[slot].set(site.x,height,site.z,site.lamp ? -power : power);
    facing[slot].set(site.fx,site.fz,site.half,anime && site.shop ? -site.seed : site.seed);
    if (this.count.value < limit) this.count.value++;
  }
}

export const shore = new LightList(), windows = new LightList();
export const lightDeclarations = `
  uniform vec4 villageLights[${limit}];
  uniform vec4 villageFacing[${limit}];
  uniform int villageCount;
`;

function reflectFacade(site: LightSite, rooms: number, street: number, near: number, lake: number): void {
  const floors = Math.floor(site.seed) + 1;
  const shop = site.shop ? MathUtils.smoothstep(rooms, .04, .28) : 0;
  let total = 0, moment = 0;
  for (let floor = 0; floor < floors; floor++) {
    const pick = (site.seed + .618 * floor) % 1;
    const room = MathUtils.smoothstep(rooms * .87 + .055, pick - .10, pick + .10);
    const lit = floor === 0 ? MathUtils.lerp(room, 1, shop) : room;
    total += lit;
    moment += floor * lit;
  }
  if (!total) return;
  if (near <= 56**2) windows.add(site, near, street, true);
  // One lake streak per facade, centred on the illuminated floors.
  if (lake <= 122**2) shore.add(site, lake, street * total / floors, false, site.y + 3.2 * moment / total);
}

export function updateReflectedLights(scene: Object3D, focus: Vector3, anime = false): void {
  shore.count.value = windows.count.value = 0;
  const active = tiles.get(scene);
  const street = MathUtils.smoothstep(pilotNightUniforms.uStreet.value,.09,.83);
  if (!street || !active?.size) return;
  const x = focus.x-top.x, z = focus.z-top.z;
  const rooms = pilotNightUniforms.uRooms.value;
  for (const sites of active) for (const site of sites) {
    const near = (site.x-x)**2 + (site.z-z)**2;
    const lake = (site.x-4175)**2 + (site.z+3597)**2;
    if (near > 56**2 && lake > 122**2) continue;
    if (anime && !site.lamp) {
      reflectFacade(site, rooms, street, near, lake);
      continue;
    }
    const seed = site.seed % 1, occupied = MathUtils.smoothstep(rooms*.87+.055,seed-.10,seed+.10);
    const intensity = site.lamp ? 1 : site.shop ? .21 + .79*MathUtils.smoothstep(rooms,.04,.28) : occupied;
    const power = street * intensity;
    if (power > .001 && lake <= 122**2) shore.add(site,lake,power);
    if (near <= 56**2 && power > .001) windows.add(site,near,power);
  }
}
