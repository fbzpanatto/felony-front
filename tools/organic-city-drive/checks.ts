import { CONFIG } from '../../src/app/models/constants';
import { districtCellAt, type DistrictPoint } from '../../src/app/models/organic-district-geometry';
import type { GraphicsService } from '../../src/app/services/graphics.service';
import type { OrganicDriveRuntime } from './runtime';

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

const keyFor = (point: DistrictPoint) => {
  const { i, j } = districtCellAt(point);
  return `${i},${j}`;
};

export function makeDriveChecks(
  runtime: OrganicDriveRuntime,
  update: (dt: number) => void,
  render: () => { calls: number; triangles: number } | undefined,
  keys: Readonly<Record<string, boolean>>,
  graphics: GraphicsService,
  device: object,
) {
  const spawn = runtime.parcels.recovery.point;
  const tangent = runtime.parcels.recovery.tangent;
  const seed = runtime.district.descriptor.recipe.seed;
  const district = runtime.district;
  const parcels = runtime.parcels;
  const dt = CONFIG.FIXED_DT;
  const position = () => ({ x: runtime.player.pos.x, z: runtime.player.pos.y });
  const samePoint = (a: DistrictPoint, b: DistrictPoint) => Math.hypot(a.x - b.x, a.z - b.z) < 1e-7;
  const pump = (focus: DistrictPoint, until: () => boolean) => {
    for (let count = 1; count <= 600; count++) {
      runtime.streamAt(focus);
      if (until()) return count;
    }
    throw new Error(`Streaming did not settle at ${JSON.stringify(focus)}`);
  };
  const settle = () => pump(spawn, () => runtime.readinessAt(spawn).ready);
  const westboundSeam = () => {
    const radius = runtime.footprintRadius;
    const first = (districtCellAt(spawn).i - 0.5) * CONFIG.CHUNK;
    for (let x = first; x > runtime.source.physical.extent.minX; x -= CONFIG.CHUNK) {
      const from = { x: x + radius + 0.15, z: spawn.z };
      const target = keyFor({ x: x - 1, z: spawn.z });
      if (runtime.source.ownerKeys(keyFor(from)).includes(target)) continue;
      if (runtime.surfaceAt(from.x, spawn.z)?.isRoad && runtime.surfaceAt(x - 1, spawn.z)?.isRoad) {
        return { from, target };
      }
    }
    throw new Error('No westbound road seam with independent current support');
  };
  const resources = () => [...runtime.city.chunks.values()]
    .flatMap(chunk => [...chunk.ownedGeos, ...chunk.ownedBatches.map(batch => batch.geometry)]);
  const observeDisposals = () => {
    const entries = new Map(resources().map(resource => [resource, 0]));
    for (const resource of entries.keys()) {
      resource.addEventListener('dispose', () => entries.set(resource, entries.get(resource)! + 1));
    }
    return () => ({ expected: entries.size, seen: [...entries.values()].filter(count => count > 0).length,
      repeated: [...entries.values()].filter(count => count > 1).length });
  };
  const signatures = () => [...runtime.city.chunks].sort(([a], [b]) => a.localeCompare(b)).map(([key, chunk]) => {
    let hash = 2166136261, bytes = 0;
    for (const batch of chunk.ownedBatches) {
      const arrays = Object.keys(batch.geometry.attributes).sort().map(name => batch.geometry.getAttribute(name).array);
      if (batch.geometry.index) arrays.push(batch.geometry.index.array);
      for (const data of arrays) {
        const view = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
        for (const value of view) hash = Math.imul(hash ^ value, 16777619);
        bytes += view.length;
      }
    }
    return [key, hash >>> 0, bytes, chunk.group.userData['solidos']];
  });
  const place = (point: DistrictPoint, angle: number, speed = 0, deltaVx = 0) => {
    const player = runtime.player;
    runtime.resetPlayer();
    player.pos.set(point.x, point.z);
    player.angle = angle;
    player.speed = speed;
    player.vel.set(Math.sin(angle) * speed, Math.cos(angle) * speed);
    if (deltaVx) player.applyImpulse(deltaVx * player.mass, 0);
  };
  const blockedBeforePhysics = (label: string) => {
    const before = position(), ticks = runtime.ticks;
    const player = runtime.player;
    const original = player.step;
    let calls = 0;
    player.step = (...args) => {
      calls++;
      return original.apply(player, args);
    };
    try {
      check(!runtime.step({ KeyW: true }) && !calls && runtime.ticks === ticks && samePoint(before, position()),
        `${label} advanced physics before readiness`);
    } finally {
      player.step = original;
    }
  };
  const firstTick = () => {
    blockedBeforePhysics('Unready spawn');
    check(!runtime.visible, 'Unready actor was visible');
    const updates = settle();
    const ticks = runtime.ticks;
    check(runtime.step({}) && runtime.ticks === ticks + 1 && runtime.visible, 'First ready tick did not drive');
    check(samePoint(position(), spawn), 'Spawn pose differs from pinned recovery anchor');
    check(Math.abs(runtime.player.angle - Math.atan2(tangent.x, tangent.z)) < 1e-8, 'Spawn heading differs from pinned recovery lane');
    check(runtime.surfaceAt(spawn.x, spawn.z)?.isRoad === true, 'Spawn is off the canonical road');
    return updates;
  };

  let beforeRecovery: { epoch: number; player: OrganicDriveRuntime['player']; ticks: number };
  let beforeRestart: { epoch: number; player: OrganicDriveRuntime['player']; chunks: ReturnType<typeof signatures> };

  return {
    spawn() {
      check(Object.isFrozen(district.descriptor) && Object.isFrozen(parcels.descriptor), 'The world descriptors are not frozen');
      const updates = firstTick();
      check(runtime.player.wheels.length === 4 && runtime.player.groundAt, 'Sedan does not use its four actual wheel contacts');
      const rig = runtime.player.suspension;
      check(rig?.contactDriven && rig.wheels.length === 4 && rig.wheels.every(w => w.normalForce > 0),
        'Organic City did not start the independent suspension');
      check(!runtime.state.isGameStarted(), 'Development drive opened a normal run');
      const viewport = render();
      check(viewport && viewport.calls > 1 && viewport.triangles > 100, 'The renderer did not draw the scene');
      return { device, seed, districtId: district.descriptor.id, occupancy: parcels.parcels.length,
        site: district.descriptor.region.coord, spawn, cell: districtCellAt(spawn), updates, viewport, firstTick: runtime.ticks };
    },
    driveSeam() {
      check(keys['KeyW'], 'Native throttle key did not reach the player controls');
      const startCell = keyFor(position());
      const startTick = runtime.ticks;
      const startDistance = runtime.distance;
      let topSpeed = 0;
      let afterCrossing = 0;
      let loaded = false;
      while (runtime.ticks - startTick < 300 && afterCrossing < 14) {
        update(dt);
        check(runtime.visible && runtime.status === 'ready', 'Normal road drive lost readiness or collided');
        topSpeed = Math.max(topSpeed, runtime.player.groundSpeed());
        loaded ||= runtime.player.suspension!.wheels.some(w => Math.abs(w.travel) > .001);
        if (keyFor(position()) !== startCell) afterCrossing++;
      }
      check(loaded, 'Organic City suspension did not respond to throttle');
      const end = position(), endCell = keyFor(end);
      check(afterCrossing === 14 && endCell !== startCell && topSpeed > 10 && runtime.distance > startDistance,
        'Native throttle did not drive the sedan through a road seam');
      const support = runtime.surfaceAt(end.x, end.z);
      check(support?.isRoad && support.y === 0, 'Seam drive left the canonical at-grade road');
      const viewport = render();
      return { startCell, endCell, end, ticks: runtime.ticks - startTick, distance: runtime.distance - startDistance,
        topSpeed, support, viewport };
    },
    safety() {
      check(tangent.x === -1 && tangent.z === 0, 'The hot-seam fixture requires its westbound recovery lane');
      const radius = runtime.footprintRadius;
      const { from, target } = westboundSeam();
      place(from, 0, 0, -100);
      const lateralReach = radius + runtime.player.vel.length() * dt;
      pump(from, () => runtime.readinessAt(from, lateralReach).ready);
      const incoming = runtime.city.chunks.get(target)!;
      graphics.scene.remove(incoming.group);
      check(runtime.readinessAt(from).ready, 'Fixture lost the current footprint before testing lookahead');
      check(runtime.readinessAt(from, lateralReach).missing.includes(target), 'Lateral push missed the detached seam');
      blockedBeforePhysics('100 m/s lateral push into unready seam');
      graphics.scene.add(incoming.group);
      check(runtime.step({}) && position().x < from.x - 0.8, 'Restored seam did not permit the lateral displacement');
      place(from, -Math.PI / 2, runtime.player.spec.maxSpeed);
      graphics.scene.remove(incoming.group);
      check(runtime.readinessAt(from).ready, 'Forward approach lost current support');
      check(runtime.readinessAt(from, radius + runtime.player.spec.maxSpeed * dt).missing.includes(target),
        'Forward approach missed the detached seam');
      blockedBeforePhysics('Forward high-speed seam');
      graphics.scene.add(incoming.group);
      let hotTicks = 0;
      while (keyFor(position()) !== target && hotTicks++ < 20) check(runtime.step({ KeyW: true }), 'Ready hot seam paused');
      check(keyFor(position()) === target, 'Forward high-speed seam did not cross after restoring support');

      const reference = [...runtime.source.cells].find(([key]) => runtime.source.ownerKeys(key).length);
      check(reference, 'No cross-cell ownership witness');
      const [referenceKey, ref] = reference;
      const ownerKey = runtime.source.ownerKeys(referenceKey)[0];
      const owner = runtime.source.cells.get(ownerKey)!;
      const focus = { x: (ref.i + 2 * Math.sign(ref.i - owner.i)) * CONFIG.CHUNK,
        z: (ref.j + 2 * Math.sign(ref.j - owner.j)) * CONFIG.CHUNK };
      const focusCell = districtCellAt(focus);
      const distance = Math.max(Math.abs(focusCell.i - owner.i), Math.abs(focusCell.j - owner.j));
      check(distance > 2, 'Owner was inside the ordinary visible window');
      const referencePoint = { x: ref.i * CONFIG.CHUNK, z: ref.j * CONFIG.CHUNK };
      pump(focus, () => runtime.readinessAt(referencePoint).ready && runtime.city.chunks.get(ownerKey)?.group.visible === true);
      place(referencePoint, 0);
      const mountedOwner = runtime.city.chunks.get(ownerKey)!;
      const referenceChunk = runtime.city.chunks.get(referenceKey)!;
      check(referenceChunk.group.parent === graphics.scene && mountedOwner.group.parent === graphics.scene, 'Required groups were unavailable');
      graphics.scene.remove(mountedOwner.group);
      const ownerReadiness = runtime.readinessAt(referencePoint);
      check(!ownerReadiness.ready && ownerReadiness.missing.includes(ownerKey), 'Detached out-of-window owner was considered ready');
      blockedBeforePhysics('Detached out-of-window owner');
      graphics.scene.add(mountedOwner.group);

      const edge = { x: runtime.source.physical.extent.minX + radius + 0.15, z: runtime.source.physical.extent.minZ + 8 };
      pump(edge, () => runtime.readinessAt(edge).ready);
      place(edge, -Math.PI / 2, runtime.player.spec.maxSpeed);
      check(runtime.step({ KeyW: true }) && String(runtime.status) === 'blocked' && runtime.readinessAt(position()).ready,
        'Driver entered unsupported terrain or treated it as streaming');
      const boundary = position();
      for (let tick = 0; tick < 90; tick++) check(runtime.step({ KeyS: true }), 'Edge preflight froze reverse-away');
      check(position().x > boundary.x + 0.5, 'Reverse did not retreat from the boundary');

      const boxes = parcels.parcels.flatMap(parcel => parcel.placement.colliders.map(box => ({ box, parcel })));
      const tire = runtime.player.groundAt;
      check(tire && tire(edge.x, edge.z) === 0 && runtime.surfaceAt(edge.x, edge.z)?.kind === 'base',
        'Flat grass got a different support elevation');
      const ramps = runtime.source.physical.surfaces.filter(surface => surface.grade);
      const ramp = ramps.map(({ bounds }) => ({ x: (bounds.minX + bounds.maxX) / 2, z: (bounds.minZ + bounds.maxZ) / 2 }))
        .map(point => ({ ...point, sample: runtime.surfaceAt(point.x, point.z) }))
        .find(point => point.sample && point.sample.y > 0 && point.sample.y < CONFIG.SIDEWALK_H);
      check(ramp?.sample && tire(ramp.x, ramp.z) === ramp.sample.y, 'Tire did not sample the canonical ramp elevation');
      const curb = runtime.source.physical.boundaries.flatMap(({ start, end }) => {
        if (start.z !== end.z || Math.abs(end.x - start.x) < 5) return [];
        const x = (start.x + end.x) / 2;
        return [-1, 1].map(direction => ({ x, z: start.z - direction * 0.15, endZ: start.z + direction * 0.8, direction }));
      }).find(candidate => runtime.surfaceAt(candidate.x, candidate.z)?.isRoad
        && runtime.surfaceAt(candidate.x, candidate.endZ)?.kind === 'sidewalk'
        && !boxes.some(({ box }) => candidate.x + radius > box.minX && candidate.x - radius < box.maxX
          && Math.max(candidate.z, candidate.endZ) + radius > box.minZ && Math.min(candidate.z, candidate.endZ) - radius < box.maxZ));
      check(curb, 'No clear road-to-sidewalk curb fixture');
      pump(curb, () => runtime.readinessAt(curb).ready);
      place(curb, curb.direction > 0 ? 0 : Math.PI, 27);
      check(runtime.step({ KeyW: true }) && String(runtime.status) === 'ready' && runtime.player.hp === runtime.player.maxHp
        && tire(position().x, position().z) === CONFIG.SIDEWALK_H, 'Curb entry did not retain support and full HP');
      const curbImpact = { pose: position(), damage: runtime.player.maxHp - runtime.player.hp };

      const witness = boxes.flatMap(({ box, parcel }) => {
        const z = (box.minZ + box.maxZ) / 2;
        return [-1, 1].map(direction => ({ box, parcel, direction, z,
          x: direction === 1 ? box.minX - radius - 0.25 : box.maxX + radius + 0.25 }));
      }).find(({ x, z, box }) => x - radius > runtime.source.physical.extent.minX && x + radius < runtime.source.physical.extent.maxX
        && z - radius > runtime.source.physical.extent.minZ && z + radius < runtime.source.physical.extent.maxZ
        && !boxes.some(other => other.box !== box && x + radius + 0.6 > other.box.minX && x - radius - 0.6 < other.box.maxX
          && z + radius > other.box.minZ && z - radius < other.box.maxZ));
      check(witness, 'No clear approach to a native collider');
      pump(witness, () => runtime.readinessAt(witness).ready);
      place(witness, witness.direction * Math.PI / 2, runtime.player.spec.maxSpeed, witness.direction * 35);
      let wallTicks = 0;
      while (String(runtime.status) !== 'collision' && wallTicks++ < 8) check(runtime.step({ KeyW: true }), 'Native wall approach paused');
      const contact = position();
      check(String(runtime.status) === 'collision' && (witness.direction === 1 ? contact.x < witness.box.minX : contact.x > witness.box.maxX),
        'The sedan tunneled through the loaded native collider');
      const colliderOwner = `${witness.parcel.placement.owner.i},${witness.parcel.placement.owner.j}`;
      check(runtime.city.chunks.get(colliderOwner)?.group.parent === graphics.scene, 'Collider owner was not resident');
      const face = witness.direction === 1 ? witness.box.minX : witness.box.maxX;
      const retreatStart = { x: face - witness.direction * (runtime.player.radius + 0.01), z: witness.z };
      place(retreatStart, 0, 9, -witness.direction * 3.6);
      runtime.player.steer = witness.direction * 0.36;
      const steering = witness.direction === 1 ? 'KeyA' : 'KeyD';
      check(runtime.step({ KeyW: true, [steering]: true }) && String(runtime.status) === 'ready'
        && witness.direction * (position().x - retreatStart.x) < -0.025 && witness.direction * runtime.player.angle > 0,
      'A clear steering retreat from a native wall was blocked or reflected toward it');
      const retreat = { start: retreatStart, end: position(), angle: runtime.player.angle };

      pump(district.descriptor.center, () => [...runtime.source.cells.keys()].every(key => runtime.city.chunks.has(key)));
      const previous = signatures();
      const old = [...runtime.city.chunks.values()];
      const disposal = observeDisposals();
      const extent = runtime.source.physical.extent;
      const away = { x: extent.maxX + 10 * CONFIG.CHUNK, z: extent.maxZ + 10 * CONFIG.CHUNK };
      pump(away, () => runtime.city.chunks.size === 0 && disposal().expected === disposal().seen);
      check(old.every(chunk => chunk.group.parent === null) && disposal().repeated === 0 && disposal().expected > 0,
        'Eviction did not detach and dispose the old resources exactly once');
      blockedBeforePhysics('Evicted current support');
      pump(district.descriptor.center, () => [...runtime.source.cells.keys()].every(key => runtime.city.chunks.has(key)));
      check(old.every(chunk => chunk.group.parent === null) && JSON.stringify(previous) === JSON.stringify(signatures()),
        'Remount changed owned geometry or reused a stale group');

      const oldEpoch = runtime.epoch;
      const oldGroups = [...runtime.city.chunks.values()];
      runtime.rebuild();
      check(runtime.epoch > oldEpoch, 'Rebuild did not invalidate the stale generation');
      check(!runtime.step({ KeyW: true }, oldEpoch), 'Stale generation advanced a tick after rebuild');
      blockedBeforePhysics('Unpublished rebuilt support');
      runtime.streamAt(away, oldEpoch);
      runtime.streamAt(district.descriptor.center);
      check(runtime.city.chunks.size === 0, 'Preparation published before assembly');
      const preparingEpoch = runtime.epoch;
      runtime.rebuild();
      runtime.streamAt(away, preparingEpoch);
      check(runtime.city.chunks.size === 0, 'Cancelled preparation published after a second rebuild');
      pump(district.descriptor.center, () => [...runtime.source.cells.keys()].every(key => runtime.city.chunks.has(key)));
      check(oldGroups.every(chunk => chunk.group.parent === null) && JSON.stringify(previous) === JSON.stringify(signatures()),
        'Force rebuild did not detach and exactly reconstruct the district');

      beforeRecovery = { epoch: runtime.epoch, player: runtime.player, ticks: runtime.ticks };
      pump(away, () => runtime.city.chunks.size === 0);
      return { hotSeam: { from, target, hotTicks }, owner: { focus, ownerKey, referenceKey, distance, missing: ownerReadiness.missing },
        boundary, reverse: true, support: { flatGrass: 0, ramp, curbImpact },
        nativeCollider: { owner: colliderOwner, obstacle: witness.box, contact, wallTicks, retreat },
        eviction: disposal(), exactReconstruction: true, rebuild: { before: oldEpoch, preparingEpoch, after: runtime.epoch } };
    },
    recovered() {
      check(runtime.epoch > beforeRecovery.epoch && runtime.district === district && runtime.parcels === parcels,
        'Recovery switched the world or kept the old generation');
      check(!runtime.step({}, beforeRecovery.epoch), 'Pre-recovery step published');
      blockedBeforePhysics('Unready recovery');
      const updates = settle();
      const prior = runtime.ticks;
      check(runtime.step({}) && runtime.ticks === prior + 1 && samePoint(position(), spawn) && runtime.player.speed === 0,
        'Recovery did not activate a stationary actor at the canonical spawn');
      check(runtime.ticks > beforeRecovery.ticks && runtime.player.hp === runtime.player.maxHp, 'Recovery did not reset the actor');
      pump(district.descriptor.center, () => [...runtime.source.cells.keys()].every(key => runtime.city.chunks.has(key)));
      beforeRestart = { player: runtime.player, epoch: runtime.epoch, chunks: signatures() };
      const url = new URL(location.href);
      url.searchParams.set('seed', 'ffffffffffffffffffffffffffffffff');
      history.replaceState(null, '', url);
      check(runtime.district.descriptor.recipe.seed === seed, 'URL changes hot-swapped the pinned descriptor');
      return { updates, epoch: runtime.epoch, pose: position(), seed, freshActor: runtime.player !== beforeRecovery.player };
    },
    restarted() {
      check(runtime.epoch > beforeRestart.epoch && runtime.player !== beforeRestart.player && runtime.ticks === 0
        && runtime.distance === 0 && runtime.district.descriptor.id === district.descriptor.id,
      'Pinned restart reused mutable state or selected a different world');
      check(!runtime.step({}, beforeRestart.epoch), 'Stale pre-restart tick ran');
      runtime.streamAt(spawn, beforeRestart.epoch);
      check(runtime.city.chunks.size === 0, 'Stale pre-restart stream published resources');
      const updates = firstTick();
      pump(district.descriptor.center, () => [...runtime.source.cells.keys()].every(key => runtime.city.chunks.has(key)));
      check(JSON.stringify(beforeRestart.chunks) === JSON.stringify(signatures()), 'Pinned restart did not reproduce geometry and colliders');
      return { updates, epoch: runtime.epoch, seed, pose: position(), exactReconstruction: true };
    },
  };
}
