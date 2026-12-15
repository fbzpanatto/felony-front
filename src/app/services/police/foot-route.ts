import * as THREE from 'three';
import { footObstacle, placeRoadPush } from '../game/place-support';
import { CityService } from '../city.service';

export type FootWorld = Pick<CityService, 'collideBuildings' | 'collideSignals' | 'isOnRoad'>;

export class FootRoute {
  private readonly point = new THREE.Vector2();
  private readonly normal = new THREE.Vector2();

  constructor(private readonly city: FootWorld) {}

  resolve(position: THREE.Vector3): void {
    this.point.set(position.x, position.z);
    for (let attempt = 0; attempt < 4; attempt++) {
      const building = this.city.collideBuildings(this.point, 0.6, this.normal);
      const signal = this.city.collideSignals(this.point, 0.6, this.normal);
      const barrier = placeRoadPush(this.point,.6,this.normal);
      if (!building && !signal && !barrier) break;
    }
    position.x = this.point.x;
    position.z = this.point.y;
  }

  visiblePastPole(ax: number, az: number, bx: number, bz: number): boolean {
    const length = Math.hypot(bx - ax, bz - az);
    if (!length) return false;
    const sideX = (bz - az) * 0.55 / length, sideZ = (ax - bx) * 0.55 / length;
    return this.clear(ax + sideX, az + sideZ, bx + sideX, bz + sideZ, 0.02)
      || this.clear(ax - sideX, az - sideZ, bx - sideX, bz - sideZ, 0.02);
  }

  clear(ax: number, az: number, bx: number, bz: number, bodyRadius = 0.6): boolean {
    const distance = Math.hypot(bx - ax, bz - az);
    const steps = Math.max(1, Math.ceil(distance / (bodyRadius < 0.6 ? 0.18 : 0.4)));
    for (let i = 0; i < steps; i++) {
      const t = (i + 0.5) / steps;
      this.point.set(ax + (bx - ax) * t, az + (bz - az) * t);
      // Cover the entire segment so a thin corner cannot fall between samples.
      const radius = bodyRadius + distance / steps / 2;
      if (footObstacle(this.point.x,this.point.y,radius,this.normal,true)
        || this.city.collideBuildings(this.point, radius, this.normal)
        || this.city.collideSignals(this.point, radius, this.normal)) return false;
    }
    return true;
  }

  find(ax: number, az: number, bx: number, bz: number): THREE.Vector2[] {
    if (this.clear(ax, az, bx, bz)) return [new THREE.Vector2(bx, bz)];
    const nodes = [{ x: ax, z: az, cost: 0, score: Math.hypot(bx - ax, bz - az), parent: -1 }];
    const open = [0];
    const visited = new Set<string>(['0,0']);
    let end = -1;
    for (let budget = 0; open.length && budget < 400; budget++) {
      let best = 0;
      for (let i = 1; i < open.length; i++) if (nodes[open[i]].score < nodes[open[best]].score) best = i;
      const index = open.splice(best, 1)[0];
      const node = nodes[index];
      if (Math.hypot(bx - node.x, bz - node.z) < 3 && this.clear(node.x, node.z, bx, bz)) {
        end = index;
        break;
      }
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
        if (!dx && !dz) continue;
        const x = node.x + dx * 1.5, z = node.z + dz * 1.5;
        const key = `${Math.round((x - ax) / 1.5)},${Math.round((z - az) / 1.5)}`;
        if (visited.has(key) || !this.clear(node.x, node.z, x, z)) continue;
        visited.add(key);
        const cost = node.cost + Math.hypot(dx, dz) * 1.5;
        nodes.push({ x, z, cost, score: cost + Math.hypot(bx - x, bz - z), parent: index });
        open.push(nodes.length - 1);
      }
    }
    if (end < 0) return [];
    const path = [new THREE.Vector2(bx, bz)];
    while (end > 0) {
      const node = nodes[end];
      path.push(new THREE.Vector2(node.x, node.z));
      end = node.parent;
    }
    return path.reverse();
  }
}
