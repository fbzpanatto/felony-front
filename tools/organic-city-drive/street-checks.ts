import { CONFIG } from '../../src/app/models/constants';
import { districtCellAt, type DistrictPoint } from '../../src/app/models/organic-district-geometry';
import { organicSurfaceContains, type DistrictElevationBoundary } from '../../src/app/models/organic-district-surfaces';
import type { StreetPlacement } from '../../src/app/models/organic-street-parcels';
import { measureOrganicDistrictNative, orientNativeColliders, type OrientedSolid } from '../../src/app/services/city/organic-district-native';
import type { OrganicDriveRuntime } from './runtime';

const MAX_DRIVE_TICKS = 600;
const MAX_OBB_CANDIDATES = 24;
const APPROACH_GAP = 6;
const APPROACH_SPEED = 10;
const OBB_TICKS = 90;
const MIN_DRIVE_DISTANCE = 40;
const EDGE_MARGIN = 10;
const SKEW_THRESHOLD = 0.2;
const ESCAPE_TICKS = 120;
const MIN_ESCAPE_DISTANCE = 2;
const GRAZE_ANGLE = Math.PI / 12;
const GRAZE_APPROACH_SPEED = 15;
const GRAZE_RUN_IN = 6;
const MIN_GRAZE_KEEP = 0.7;
const MAX_CURB_CANDIDATES = 24;
const MIN_CURB_LENGTH = 12;
const CURB_STANDOFF = 1.5;
const CURB_SLOW_FACTOR = 0.6;
const CURB_FAST_SPEED = 25;
const CURB_TICKS = 180;

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const keyFor = (point: DistrictPoint) => {
  const { i, j } = districtCellAt(point);
  return `${i},${j}`;
};

function toLocal(solid: OrientedSolid, point: DistrictPoint): { lx: number; lz: number } {
  const c = Math.cos(solid.yaw), s = Math.sin(solid.yaw);
  const dx = point.x - solid.x, dz = point.z - solid.z;
  return { lx: c * dx - s * dz, lz: s * dx + c * dz };
}

function solidsOf(placement: StreetPlacement): OrientedSolid[] {
  const asset = measureOrganicDistrictNative(placement.use, placement.seed);
  check(asset, `Native asset ${placement.id} could not be measured`);
  return orientNativeColliders(asset.colliders, { x: placement.xCm / 100, y: 0, z: placement.zCm / 100, yaw: placement.yaw });
}

export function makeStreetChecks(
  runtime: OrganicDriveRuntime,
  update: (dt: number) => void,
  render: () => { calls: number; triangles: number } | undefined,
  keys: Readonly<Record<string, boolean>>,
  device: object,
) {
  const dt = CONFIG.FIXED_DT;
  const spawnPose = runtime.spawnPose;
  const position = () => ({ x: runtime.player.pos.x, z: runtime.player.pos.y });
  const pump = (focus: DistrictPoint, until: () => boolean) => {
    for (let count = 1; count <= 600; count++) {
      runtime.streamAt(focus);
      if (until()) return count;
    }
    throw new Error(`Streaming did not settle at ${JSON.stringify(focus)}`);
  };
  const nearFrameEdge = () => {
    const { x, z } = position(), { extent } = runtime.source.physical;
    return Math.min(x - extent.minX, extent.maxX - x, z - extent.minZ, extent.maxZ - z) < EDGE_MARGIN;
  };
  const place = (point: DistrictPoint, angle: number, speed: number) => {
    const player = runtime.player;
    runtime.resetPlayer();
    player.pos.set(point.x, point.z);
    player.angle = angle;
    player.speed = speed;
    player.vel.set(Math.sin(angle) * speed, Math.cos(angle) * speed);
    player.push.set(0, 0);
  };

  const approach = (placement: StreetPlacement) => {
    const solids = solidsOf(placement);
    const body = solids.reduce((best, solid) => solid.hw * solid.hd > best.hw * best.hd ? solid : best);
    const front = { x: Math.sin(body.yaw), z: Math.cos(body.yaw) };
    const reach = body.hd + runtime.player.halfLen + APPROACH_GAP;
    const start = { x: body.x + front.x * reach, z: body.z + front.z * reach };
    if (runtime.readinessAt(start).outside) return 'start outside the frame';
    pump(start, () => runtime.readinessAt(start).ready);
    place(start, Math.atan2(-front.x, -front.z), APPROACH_SPEED);
    let ticks = 0;
    do {
      if (!runtime.step({ KeyW: true })) return `step stalled (${runtime.status}) at ${ticks}`;
      ticks++;
    } while (String(runtime.status) !== 'collision' && ticks < OBB_TICKS);
    if (String(runtime.status) !== 'collision') return 'no collision';
    const contact = position();
    check(solids.every(solid => {
      const { lx, lz } = toLocal(solid, contact);
      return Math.abs(lx) >= solid.hw || Math.abs(lz) >= solid.hd;
    }), `The sedan tunnelled into the oriented collider of ${placement.id}`);
    const { lx, lz } = toLocal(body, contact);
    const near = Math.abs(lx) < body.hw + runtime.player.radius && lz >= body.hd && lz <= body.hd + runtime.player.halfLen + runtime.player.radius + 0.5;
    return near ? { id: placement.id, yaw: placement.yaw, ticks, local: { lx, lz }, half: { hw: body.hw, hd: body.hd } }
      : `contact off the target face (lx ${lx.toFixed(2)}, lz ${lz.toFixed(2)}, hw ${body.hw}, hd ${body.hd})`;
  };

  const distanceFrom = (point: DistrictPoint) => Math.hypot(position().x - point.x, position().z - point.z);

  const hold = (pressed: Readonly<Record<string, boolean>>, ticks: number, label: string) => {
    for (let tick = 0; tick < ticks; tick++) check(runtime.step(pressed), `${label}: step stalled (${runtime.status}) at ${tick}`);
  };

  const unstick = (placement: StreetPlacement) => {
    const reverse = approach(placement);
    if (typeof reverse === 'string') return reverse;
    const contact = position();
    hold({ KeyS: true }, ESCAPE_TICKS, 'reverse');
    const reversed = distanceFrom(contact);
    check(reversed >= MIN_ESCAPE_DISTANCE, `Reverse stayed stuck at ${reversed.toFixed(2)} m on ${placement.id}`);
    return { reversed };
  };

  const graze = (placement: StreetPlacement) => {
    const body = solidsOf(placement).reduce((best, solid) => solid.hw * solid.hd > best.hw * best.hd ? solid : best);
    const front = { x: Math.sin(body.yaw), z: Math.cos(body.yaw) };
    const along = { x: Math.cos(body.yaw), z: -Math.sin(body.yaw) };
    const player = runtime.player;
    const gap = player.radius + GRAZE_RUN_IN * Math.sin(GRAZE_ANGLE);
    const lateral = -body.hw + player.radius;
    const start = {
      x: body.x + front.x * (body.hd + gap) + along.x * (lateral - GRAZE_RUN_IN * Math.cos(GRAZE_ANGLE)),
      z: body.z + front.z * (body.hd + gap) + along.z * (lateral - GRAZE_RUN_IN * Math.cos(GRAZE_ANGLE)),
    };
    if (runtime.readinessAt(start).outside) return 'start outside the frame';
    pump(start, () => runtime.readinessAt(start).ready);
    const heading = Math.atan2(
      Math.cos(GRAZE_ANGLE) * along.x - Math.sin(GRAZE_ANGLE) * front.x,
      Math.cos(GRAZE_ANGLE) * along.z - Math.sin(GRAZE_ANGLE) * front.z,
    );
    place(start, heading, GRAZE_APPROACH_SPEED);
    const toward = (Math.cos(heading) * -front.x - Math.sin(heading) * -front.z) > 0 ? 'KeyA' : 'KeyD';
    const pressed = { KeyW: true, [toward]: true };
    let ticks = 0;
    while (String(runtime.status) !== 'collision' && ticks < OBB_TICKS) {
      if (!runtime.step(pressed)) return `step stalled (${runtime.status}) at ${ticks}`;
      ticks++;
    }
    if (String(runtime.status) !== 'collision') return 'no collision';
    const entry = runtime.player.groundSpeed();
    let wallKept = runtime.wallRetention;
    let grassTicks = 0;
    for (let tick = 0; tick < ESCAPE_TICKS; tick++) {
      check(runtime.step(pressed), `graze: step stalled (${runtime.status}) at ${tick}`);
      wallKept *= runtime.wallRetention;
      if (runtime.onGrass) grassTicks++;
    }
    // A slide can end on grass. Measure the wall impulse separately from rolling drag.
    const kept = runtime.player.groundSpeed() / entry;
    check(wallKept >= MIN_GRAZE_KEEP, `Wall contacts at ${placement.id} kept ${(wallKept * 100).toFixed(1)}%`);
    if (!grassTicks) check(kept >= MIN_GRAZE_KEEP, `Grazing ${placement.id} kept ${(kept * 100).toFixed(0)}% of ${entry.toFixed(1)} m/s`);
    const touch = position();
    hold({ KeyW: true, [toward === 'KeyA' ? 'KeyD' : 'KeyA']: true }, ESCAPE_TICKS, 'steer away');
    const escaped = distanceFrom(touch);
    check(escaped >= MIN_ESCAPE_DISTANCE, `Steering away stayed stuck at ${escaped.toFixed(2)} m on ${placement.id}`);
    return { entry, kept, wallKept, grassTicks, escaped };
  };

  const firstClean = <T extends object>(candidates: readonly StreetPlacement[], run: (placement: StreetPlacement) => T | string, what: string) => {
    const misses: string[] = [];
    for (const [index, placement] of candidates.entries()) {
      const result = run(placement);
      if (typeof result !== 'string') return { ...result, tried: index + 1 };
      misses.push(`${placement.id}: ${result}`);
    }
    throw new Error(`No clean ${what} among ${candidates.length} placements: ${misses.join('; ')}`);
  };

  const curbLength = ({ start, end }: DistrictElevationBoundary) => Math.hypot(end.x - start.x, end.z - start.z);
  const isPavedCurb = (curb: DistrictElevationBoundary) => {
    const length = curbLength(curb);
    const hx = -(curb.end.z - curb.start.z) / length, hz = (curb.end.x - curb.start.x) / length;
    const mx = (curb.start.x + curb.end.x) / 2, mz = (curb.start.z + curb.end.z) / 2;
    const cell = districtCellAt({ x: mx, z: mz });
    const high = runtime.source.physical.cellSurfaces[`${cell.i},${cell.j}`]
      ?.find(surface => organicSurfaceContains(surface, mx + 0.5 * hx, mz + 0.5 * hz));
    const low = runtime.surfaceAt(mx - 0.5 * hx, mz - 0.5 * hz);
    return high?.kind === 'sidewalk' && high.finish === 'paving' && high.y === CONFIG.SIDEWALK_H && low?.isRoad === true;
  };

  const curbRun = (curb: DistrictElevationBoundary, speed: number, throttle: boolean) => {
    const length = curbLength(curb);
    const tx = (curb.end.x - curb.start.x) / length, tz = (curb.end.z - curb.start.z) / length;
    const hx = -tz, hz = tx;
    const dir = { x: Math.cos(GRAZE_ANGLE) * tx + Math.sin(GRAZE_ANGLE) * hx, z: Math.cos(GRAZE_ANGLE) * tz + Math.sin(GRAZE_ANGLE) * hz };
    const back = CURB_STANDOFF / Math.tan(GRAZE_ANGLE);
    const mx = (curb.start.x + curb.end.x) / 2, mz = (curb.start.z + curb.end.z) / 2;
    const start = { x: mx - CURB_STANDOFF * hx - back * tx, z: mz - CURB_STANDOFF * hz - back * tz };
    if (runtime.readinessAt(start).outside) return 'start outside the frame';
    pump(start, () => runtime.readinessAt(start).ready);
    if (runtime.surfaceAt(start.x, start.z)?.isRoad !== true) return 'start off the road';
    place(start, Math.atan2(dir.x, dir.z), speed);
    const hp = runtime.player.hp;
    for (let tick = 0; tick < CURB_TICKS; tick++) {
      const pressed: Record<string, boolean> = { KeyW: throttle || runtime.player.groundSpeed() < speed };
      if (!runtime.step(pressed)) return `step stalled (${runtime.status}) at ${tick}`;
      check(String(runtime.status) !== 'collision', 'The curb was treated as a wall');
      if (runtime.surfaceAt(position().x, position().z)?.y === CONFIG.SIDEWALK_H) {
        return { damage: hp - runtime.player.hp, y: CONFIG.SIDEWALK_H };
      }
    }
    return 'never climbed the curb';
  };

  return {
    spawn() {
      const updates = pump(spawnPose, () => runtime.readinessAt(spawnPose).ready);
      check(runtime.step({}) && runtime.visible, 'First ready tick did not drive');
      check(runtime.surfaceAt(spawnPose.x, spawnPose.z)?.isRoad === true, 'Street spawn is off the road');
      check(!runtime.state.isGameStarted(), 'Development drive opened a normal run');
      const viewport = render();
      check(viewport && viewport.calls > 1 && viewport.triangles > 100, 'The renderer did not draw the scene');
      return { device, seed: runtime.seed, cells: runtime.source.cells.size,
        placements: runtime.streetCity.parcels.placements.length, spawn: spawnPose, cell: districtCellAt(spawnPose), updates, viewport };
    },
    drive() {
      check(keys['KeyW'], 'Native throttle key did not reach the player controls');
      const startTick = runtime.ticks, startDistance = runtime.distance, startCell = keyFor(position());
      let topSpeed = 0, seams = 0, loops = 0, lastCell = startCell, impact: string | null = null;
      while (!impact && !nearFrameEdge() && runtime.ticks - startTick < MAX_DRIVE_TICKS && loops++ < 2 * MAX_DRIVE_TICKS) {
        update(dt);
        const status = String(runtime.status);
        check(status !== 'blocked' && status !== 'waiting', `Street drive stalled (${status}) at tick ${runtime.ticks - startTick}`);
        if (status === 'collision') impact = keyFor(position());
        topSpeed = Math.max(topSpeed, runtime.player.groundSpeed());
        const cell = keyFor(position());
        if (cell !== lastCell) seams++;
        lastCell = cell;
      }
      check(topSpeed > 10, 'Native throttle did not drive the sedan');
      const travelled = runtime.distance - startDistance;
      check(travelled > MIN_DRIVE_DISTANCE, `The street drive stopped after ${travelled} m (impact ${impact})`);
      return { ticks: runtime.ticks - startTick, distance: travelled, topSpeed, seams, impact, atEdge: nearFrameEdge(),
        startCell, endCell: keyFor(position()), end: position(), viewport: render() };
    },
    obb() {
      const candidates = runtime.streetCity.parcels.placements
        .filter(({ yaw }) => Math.abs(Math.sin(2 * yaw)) > SKEW_THRESHOLD).slice(0, MAX_OBB_CANDIDATES);
      check(candidates.length > 0, 'No skewed placement to approach');
      const misses: string[] = [];
      for (const [index, placement] of candidates.entries()) {
        const hit = approach(placement);
        if (typeof hit === 'string') {
          misses.push(`${placement.id}: ${hit}`);
          continue;
        }
        const escape = firstClean(candidates, unstick, 'unstick run');
        const grazing = firstClean(candidates, graze, 'graze run');
        return { ...hit, tried: index + 1, skewed: candidates.length, escape, graze: grazing };
      }
      throw new Error(`No clean oriented-collider approach among ${candidates.length} skewed placements: ${misses.join('; ')}`);
    },
    curb() {
      const candidates = runtime.source.physical.boundaries.filter(curb => curbLength(curb) >= MIN_CURB_LENGTH && isPavedCurb(curb))
        .sort((a, b) => curbLength(b) - curbLength(a)).slice(0, MAX_CURB_CANDIDATES);
      check(candidates.length > 0, 'No road to sidewalk curb to climb');
      const hitSpeed = CONFIG.CURB_HIT_SPEED;
      const fastSpeed = Math.min(CURB_FAST_SPEED, 0.9 * runtime.player.spec.maxSpeed);
      check(fastSpeed > hitSpeed * 1.1, `The sedan cannot exceed the curb hit speed (${fastSpeed.toFixed(1)} m/s)`);
      const misses: string[] = [];
      for (const curb of candidates) {
        const id = `${curb.start.x.toFixed(1)},${curb.start.z.toFixed(1)}`;
        const slow = curbRun(curb, CURB_SLOW_FACTOR * hitSpeed, false);
        if (typeof slow === 'string') { misses.push(`${id}: slow ${slow}`); continue; }
        const fast = curbRun(curb, fastSpeed, true);
        if (typeof fast === 'string') { misses.push(`${id}: fast ${fast}`); continue; }
        check(slow.damage === 0, `A slow curb climb cost ${slow.damage} hp at ${id}`);
        check(fast.damage === 0, `A fast curb climb cost ${fast.damage} hp at ${id}`);
        return { id, angle: GRAZE_ANGLE, slow: { hp: slow.damage, y: slow.y }, fast: { damage: fast.damage, y: fast.y } };
      }
      throw new Error(`No clean curb climb among ${candidates.length} curbs: ${misses.join('; ')}`);
    },
  };
}
