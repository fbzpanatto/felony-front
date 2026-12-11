import * as THREE from 'three';
import { CONFIG } from '../../src/app/models/constants';
import { mulberry32 } from '../../src/app/models/utils';
import type { Vehicle } from '../../src/app/models/vehicle';
import { applyIsoFrustum } from '../../src/app/services/graphics/scene-rig';
import type { StreetLaneGraph } from '../../src/app/services/traffic/street/lane-graph';
import { Ghost, MAIN_SEEDS, soakRun, type Built } from './soak-harness';

type Scenario = 'parked-P3' | 'parked-P4' | '50mps';
interface Pose { x: number; z: number; vx: number; vz: number; angle: number; path: number }

function parkingSpot(graph: StreetLaneGraph, rank: number): { x: number; z: number } {
  const eligible = graph.paths.filter(p => p.kind === 'lane' && p.rank === rank && !p.terminal && p.length > 30);
  const lane = eligible.sort((a, b) => Math.hypot(a.xs[0]!, a.zs[0]!) - Math.hypot(b.xs[0]!, b.zs[0]!))[0];
  if (!lane) throw new Error('Missing parking lane for P' + (rank + 1));
  const i = lane.cum.findIndex(s => s >= lane.length / 2);
  const t = (lane.length / 2 - lane.cum[i - 1]!) / (lane.cum[i]! - lane.cum[i - 1]!);
  return { x: THREE.MathUtils.lerp(lane.xs[i - 1]!, lane.xs[i]!, t), z: THREE.MathUtils.lerp(lane.zs[i - 1]!, lane.zs[i]!, t) };
}

function route(world: Built, player: Vehicle, seed: string, frames: number, scenario: Scenario): Pose[] {
  const moving = scenario === '50mps';
  const start = moving ? world.spawn : parkingSpot(world.graph, scenario === 'parked-P3' ? 2 : 3);
  const driver = new Ghost(world.graph, player, moving, start, 50);
  const poses: Pose[] = [];
  const saved = Math.random;
  try {
    Math.random = mulberry32(parseInt(seed.slice(0, 8), 16) ^ 2026);
    for (let f = 0; f < frames + 97; f++) {
      driver.advance(CONFIG.FIXED_DT);
      poses.push({ x: player.pos.x, z: player.pos.y, vx: player.vel.x, vz: player.vel.y, angle: player.angle, path: driver.pathId });
    }
  } finally { Math.random = saved; }
  return poses;
}

function isStraight(poses: readonly Pose[], f: number): boolean {
  const p = poses[f]!;
  for (let n = 4; n <= 96; n += 4) {
    const q = poses[f + n]!, dx = q.x - p.x, dz = q.z - p.z;
    if (Math.abs(dx * p.vz - dz * p.vx) / 50 > 5 || Math.abs((dx * p.vx + dz * p.vz) / 50 - n * 50 / 60) >= 4) return false;
  }
  return true;
}

export function distribution(seconds: number, maxZoom = false): void {
  if (seconds <= 10) throw new Error('Allow more than 10 seconds for warmup.');
  const zoom = maxZoom ? CONFIG.CAM_ISO_ZOOM_MAX : 1;
  for (const scenario of ['parked-P3', 'parked-P4', '50mps'] as const) {
    const visible = [0, 0], observed = [0, 0];
    let straight = 0, empty = 0, longest = 0, updateMs = 0, frames = 0;
    let switches = 0, carMinutes = 0, minimum = Infinity, violations = 0;
    for (const seed of MAIN_SEEDS) {
      let streak = 0;
      const lastChange = new Map<number, number>();
      soakRun(seed, scenario === '50mps' ? 'ghost' : 'dense', seconds, undefined, true, true, (world, player) => {
        const poses = route(world, player, seed, Math.round(seconds / CONFIG.FIXED_DT), scenario);
        const cam = new THREE.OrthographicCamera(-1, 1, 1, -1, -100, 2000);
        applyIsoFrustum(cam, (scenario === '50mps' ? CONFIG.CAM_ISO_D_FAST : CONFIG.CAM_ISO_D) * zoom, 16 / 9);
        const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), point = new THREE.Vector3();
        const offset = new THREE.Vector3(...CONFIG.CAM_ISO_OFFSET);
        let cx = poses[0]!.x, cz = poses[0]!.z, lx = 0, lz = 0;
        const focusK = 1 - Math.exp(-CONFIG.CAM_LERP * CONFIG.FIXED_DT), leadK = 1 - Math.exp(-2.5 * CONFIG.FIXED_DT);
        const inView = (x: number, z: number, margin: number): boolean => {
          point.set(x, 1, z);
          return frustum.planes.every(plane => plane.distanceToPoint(point) >= -margin);
        };
        return {
          inView,
          place(f) {
            const p = poses[f]!;
            player.pos.set(p.x, p.z); player.vel.set(p.vx, p.vz); player.angle = p.angle;
            lx += (p.vx * 0.6 - lx) * leadK; lz += (p.vz * 0.6 - lz) * leadK;
            cx += (p.x + lx - cx) * focusK; cz += (p.z + lz - cz) * focusK;
            cam.position.set(cx, 0, cz).add(offset); cam.lookAt(cx, 0, cz); cam.updateMatrixWorld();
            frustum.setFromProjectionMatrix(matrix.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
          },
          measure(traffic, cars, f, ms) {
            const records = traffic.populationRecords ?? [];
            for (const record of records) {
              const last = lastChange.get(record.id);
              if (!Number.isFinite(record.switchedAt) || last === record.switchedAt) continue;
              if (last !== undefined) {
                const interval = record.switchedAt - last;
                minimum = Math.min(minimum, interval);
                if (interval < 5 - 1e-7) violations++;
              }
              lastChange.set(record.id, record.switchedAt);
              if (f >= 600) switches++;
            }
            if (f < 600) return;
            carMinutes += records.length * CONFIG.FIXED_DT / 60;
            frames++; updateMs += ms;
            const p = poses[f]!, lane = world.graph.paths[p.path]!;
            if (lane.kind !== 'lane' || lane.rank < 2 || lane.rank > 3) { streak = 0; return; }
            const index = lane.rank - 2;
            observed[index]!++;
            for (const car of cars) if (car.alive && !car.isTrailer && inView(car.pos.x, car.pos.y, 0)) visible[index]!++;
            if (scenario !== '50mps' || !isStraight(poses, f)) { streak = 0; return; }
            straight++;
            if (cars.some(c => {
              const dx = c.pos.x - p.x, dz = c.pos.y - p.z, ahead = (dx * p.vx + dz * p.vz) / 50;
              return c.alive && ahead > 0 && ahead <= 80 && Math.abs(dx * p.vz - dz * p.vx) / 50 <= 8;
            })) { streak = 0; return; }
            empty++; longest = Math.max(longest, ++streak);
          },
        };
      });
    }
    if (violations > 0) throw new Error(scenario + ': population changed tier twice within five seconds');
    if (observed.every(count => count === 0) || (scenario === '50mps' && straight === 0)) {
      throw new Error(scenario + ': no usable arterial samples');
    }
    console.log(JSON.stringify({ scenario, zoom, visible: visible.map((v, i) => observed[i] ? v / observed[i]! : null), observed,
      emptySeconds: empty / 60, straightSeconds: straight / 60, longestSeconds: longest / 60, updateMs: updateMs / frames,
      switches, switchesPerCarMinute: carMinutes ? switches / carMinutes : null, minInterval: Number.isFinite(minimum) ? minimum : null, violations }));
  }
}
