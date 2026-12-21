import { airObstruction } from './air-sight';
import type { PilotRadio } from './pilot-radio';
import { lightSurfaceY } from '../../places/campos-town/town-light-surface';
import * as THREE from 'three';
import { CONFIG } from '../../../models/constants';
import type { WaveEscalation } from '../../../models/escalation';
import { TAU } from '../../../models/utils';
import { ROAD_DEPTH } from '../../graphics/road-depth';
import { groundLightMask } from '../../graphics/ground-light';
import { SEARCHLIGHT_COLOR, SEARCHLIGHT_RADIUS } from '../../graphics/searchlight';
import { underStreetFlyover } from '../../game/street-overpass-support';
import type { TownPlace } from '../../places/campos-town/town-place';
import type { GraphicsService } from '../../graphics.service';
import type { PoliceContext } from '../model';
import type { SenseCity, StreetSense } from './street-sense';

interface Heli {
  readonly group: THREE.Group;
  mainRotor: THREE.Object3D;
  tailRotor?: THREE.Object3D;
  readonly spot: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly pos: THREE.Vector2;
  readonly vel: THREE.Vector2;
  hiddenT: number;
  airT: number;
  lock: boolean;
}

const probe = new THREE.Vector2();
const probeNormal = new THREE.Vector2();

export class StreetHeli {
  private heli: Heli | null = null;
  private cd = 0;
  private spotGeometry?: THREE.PlaneGeometry;

  constructor(
    private readonly graphics: Pick<GraphicsService, 'geo' | 'mat' | 'tex' | 'searchlight'>,
    private readonly city: SenseCity & { town?: TownPlace | null },
    private readonly scene: THREE.Scene,
    private readonly roll: () => number = Math.random,
    private readonly model?: Promise<THREE.Group | null>,
  ) {}

  get pos(): THREE.Vector2 | null { return this.heli?.pos ?? null; }
  get altitude(): number | undefined { return this.heli?.group.position.y; }
  hasLock(): boolean { return this.heli?.lock === true; }

  // Campos sits near y=1000, so the flight height is over the ground, never an absolute y.
  private baseY(x: number, z: number): number {
    const surface = this.city.wheelSurface(x, z);
    return surface.absoluteY ? surface.y : 0;
  }

  private projectSpot({ pos, spot }: Heli, base: number): void {
    // Keep the grid on the road and slide the glow between two-metre samples.
    const x = Math.round(pos.x / 2) * 2, z = Math.round(pos.y / 2) * 2;
    const vertices = spot.geometry.getAttribute('position');
    const uv = spot.geometry.getAttribute('uv');
    const moved = !spot.visible || x !== spot.position.x || z !== spot.position.z;
    for (let i = 0; i < vertices.count; i++) {
      const wx = x + vertices.getX(i), wz = z + vertices.getZ(i);
      uv.setXY(i, .5 + (wx - pos.x) / (2 * SEARCHLIGHT_RADIUS), .5 - (wz - pos.y) / (2 * SEARCHLIGHT_RADIUS));
      if (moved) {
        const world = this.city.town?.at(wx, wz);
        const y = (world && lightSurfaceY(world, wx, wz)) ?? this.baseY(wx, wz);
        vertices.setY(i, y - base);
      }
    }
    uv.needsUpdate = true;
    if (!moved) return;
    spot.visible = true;
    spot.position.set(x, base + .09, z);
    vertices.needsUpdate = true;
    spot.geometry.computeBoundingSphere();
  }

  reset(): void {
    this.remove();
    this.cd = 0;
  }

  tick(dt: number, ctx: PoliceContext, heat: number, sense: StreetSense, esc: WaveEscalation, groundSight = false, radio?: PilotRadio): void {
    if (this.cd > 0) this.cd -= dt;
    if (!this.heli && heat >= esc.heliHeat && this.cd <= 0 && sense.anchorAge <= CONFIG.HELI_RECALL_FRESH) {
      this.heli = this.make(sense.anchor.x, sense.anchor.y);
    }
    const h = this.heli;
    if (!h) return;
    const p = ctx.player;
    if (radio) {
      radio.obstruction = heat < 1 ? 'fim da perseguição' : airObstruction(this.city, h.pos, h.group.position.y, p, !!ctx.hidden);
      h.lock = radio.obstruction === null;
    } else {
      h.lock = heat >= 1 && ctx.hidden !== true && !underStreetFlyover(p) && this.sees(h, p.pos.x, p.pos.y);
    }
    if (h.lock) {
      h.hiddenT = 0;
      if (!radio && !groundSight) sense.observe(p, dt, ctx.onFoot === true);
    } else h.hiddenT += dt;
    h.airT += dt;
    if (h.hiddenT > esc.heliLose || h.airT > CONFIG.HELI_AIR_TIME || heat < 1) {
      if (radio && h.airT > CONFIG.HELI_AIR_TIME) radio.obstruction = 'autonomia';
      this.remove();
      this.cd = CONFIG.HELI_RETURN_CD;
      return;
    }
    const tx = h.lock ? p.pos.x : sense.anchor.x, tz = h.lock ? p.pos.y : sense.anchor.y;
    const ex = tx - h.pos.x, ez = tz - h.pos.y, ed = Math.hypot(ex, ez);
    const want = Math.min(CONFIG.HELI_SPEED, ed * CONFIG.HELI_ARRIVE_GAIN);
    let dvx = (ed > 1e-3 ? ex / ed * want : 0) - h.vel.x;
    let dvz = (ed > 1e-3 ? ez / ed * want : 0) - h.vel.y;
    const dv = Math.hypot(dvx, dvz), maxDv = CONFIG.HELI_ACCEL * dt;
    if (dv > maxDv) { dvx *= maxDv / dv; dvz *= maxDv / dv; }
    h.vel.x += dvx;
    h.vel.y += dvz;
    h.pos.x += h.vel.x * dt;
    h.pos.y += h.vel.y * dt;
    const base = this.baseY(h.pos.x, h.pos.y);
    h.group.position.set(h.pos.x, base + CONFIG.HELI_HEIGHT, h.pos.y);
    h.group.rotation.y += dt * 0.5;
    h.mainRotor.rotation.y += dt * 34;
    if (h.tailRotor) h.tailRotor.rotation.x += dt * 120;
    this.projectSpot(h, base);
    h.spot.material.opacity = 0.35 + Math.sin(ctx.time * 3) * 0.08;
    this.graphics.searchlight.update(h.group.position, h.lock ? h.spot.material.opacity : 0);
  }

  private sees(h: Heli, x: number, z: number): boolean {
    const dx = h.pos.x - x, dz = h.pos.y - z;
    const d = Math.hypot(dx, dz);
    if (d > CONFIG.HELI_VIEW_RANGE) return false;
    const reach = d * CONFIG.HELI_OCCLUDE_H / CONFIG.HELI_HEIGHT;
    for (let s = CONFIG.HELI_OCCLUDE_STEP; s < reach; s += CONFIG.HELI_OCCLUDE_STEP) {
      const px = x + dx / d * s, pz = z + dz / d * s;
      if (this.city.isOnRoad(px, pz, 0)) continue;
      if (this.city.collideBuildings(probe.set(px, pz), 0.1, probeNormal) !== null) return false;
    }
    return true;
  }

  private make(x: number, z: number): Heli {
    const { geo, mat, tex } = this.graphics;
    const group = new THREE.Group();
    const fallback = new THREE.Group();
    const mainRotor = new THREE.Group();
    group.add(fallback);
    fallback.add(mainRotor);
    mainRotor.position.y = 1.6;
    const part = (material: THREE.Material, sx: number, sy: number, sz: number, px = 0, py = 0, pz = 0, parent = fallback): void => {
      const mesh = new THREE.Mesh(geo['box'], material);
      mesh.scale.set(sx, sy, sz);
      mesh.position.set(px, py, pz);
      parent.add(mesh);
    };
    part(mat['dark']!, 2.6, 2.0, 6.5);
    part(mat['dark']!, 0.7, 0.7, 5, 0, 0, -5.2);
    part(mat['neonRed']!, 0.5, 0.4, 0.5, 0, -1.2, 3);
    part(mat['metal']!, 15, 0.14, 1, 0, 0, 0, mainRotor);
    part(mat['metal']!, 1, 0.14, 15, 0, 0, 0, mainRotor);
    this.spotGeometry ??= new THREE.PlaneGeometry(28, 28, 14, 14).rotateX(-Math.PI / 2);
    const spot = new THREE.Mesh(this.spotGeometry, new THREE.MeshBasicMaterial({
      ...ROAD_DEPTH,
      ...groundLightMask,
      map: tex['glow'], color: SEARCHLIGHT_COLOR, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false,
    }));
    spot.visible = false;
    this.scene.add(spot, group);
    const a = this.roll() * TAU;
    const pos = new THREE.Vector2(x + Math.cos(a) * CONFIG.HELI_SPAWN_DIST, z + Math.sin(a) * CONFIG.HELI_SPAWN_DIST);
    group.position.set(pos.x, this.baseY(pos.x, pos.y) + CONFIG.HELI_HEIGHT, pos.y);
    const heli: Heli = { group, mainRotor, spot, pos, vel: new THREE.Vector2(), hiddenT: 0, airT: 0, lock: false };
    void this.model?.then(template => {
      if (!template || this.heli !== heli) return;
      const model = template.clone();
      const main = model.getObjectByName('MainRotor');
      const tail = model.getObjectByName('TailRotor');
      if (!main || !tail) return;
      main.rotation.y = heli.mainRotor.rotation.y;
      heli.mainRotor = main;
      heli.tailRotor = tail;
      fallback.removeFromParent();
      group.add(model);
    });
    return heli;
  }

  private remove(): void {
    const h = this.heli;
    if (!h) return;
    this.scene.remove(h.group, h.spot);
    this.graphics.searchlight.clear();
    h.spot.material.dispose();
    this.heli = null;
  }
}
